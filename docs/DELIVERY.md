# Delivery — local, qa, prod

How code gets from an editor to the shop. The decision and its reasoning are in
[ADR-0009](adr/0009-three-environments-ephemeral-qa.md); this is the operational
half. Day-to-day local work is [DEV.md](DEV.md).

## The three environments

| | `local` | `qa` | `prod` |
|---|---|---|---|
| Where | your machine | AWS, **on demand** | AWS, one `t4g.small` |
| Lives for | always | one release | the season |
| `DEBUG` | on | **off** | off |
| Data | seed | seed | real |
| Serves the SPA | Vite | Caddy, from the image | Caddy, from the image |
| Reached at | `localhost:5173` | `lafragua-qa.duckdns.org` | `lafragua.duckdns.org` |
| Cost | $0 | ~$0.50/release | ~$12/mo · ~$3.50 off-season |

All of it in `mx-central-1`, database included — ADR-0009 explains why the
database follows the receipts into Mexico instead of sitting in a cheaper
region, and why a free dynamic-DNS hostname is safe here.

`qa` does not exist between releases. That is deliberate: see ADR-0009.

---

## The pipeline

```
feature/*  --PR-->  develop  ------>  release/x.y  ---->  main + tag vX.Y.Z
              CI               build ONCE -> GHCR              deploy the
                                 digest recorded              SAME digest
                                       |                            |
                             deploy -> qa, migrate,         backup, migrate,
                             smoke, E2E, destroy            deploy, health gate
```

One image per release, frontend baked in. Nothing is rebuilt per environment —
every step after `build` names a `sha256:` digest.

### Gates

**To reach qa**

- [ ] five CI jobs green (static · test · contract · image · frontend)
- [ ] `lintmigrations` clean
- [ ] `schema.yml` and `schema.d.ts` current (`make api-client` leaves no diff)

**To reach prod**

- [ ] the qa deploy succeeded and smoke + E2E passed against it
- [ ] the **restore rehearsal** passed (below)
- [ ] a pre-deploy backup exists, taken after the last write
- [ ] the change is expand/contract-safe, or you accept that rollback is
      code-only (ADR-0005)

---

## Releasing

```bash
# 1. cut the release branch from develop
git switch develop && git pull
git switch -c release/0.2

# 2. version + changelog, then merge to main
#    (CHANGELOG.md is generated from the conventional commits)
git switch main && git merge --no-ff release/0.2
git tag -a v0.2.0 -m "Inventory ledger"
git push origin main --follow-tags
```

The tag is what triggers production. Pushing `main` without a tag deploys
nothing — which is the intended safety property, not an oversight.

### Rolling back

```bash
gh workflow run cd.yml -f environment=prod -f digest=sha256:<previous>
```

The previous digest is in the deploy run's summary and in
`/lafragua/prod/previous_digest` in SSM.

**A rollback does not undo a migration.** Expand/contract is what makes the
previous image safe against the new schema. If a release broke that rule, the
recovery is restore-from-backup, not rollback — know which one you are in before
you start.

---

## Backups and the restore rehearsal

| | |
|---|---|
| Schedule | nightly `pg_dump` to S3, plus one immediately before every migration |
| Retention | 7 daily · 4 weekly · 12 monthly, then Glacier IR |
| RPO | 24 h off-season · 1 h in-season (take a manual dump after a heavy day) |
| RTO | ~1 h — restore into a fresh instance from the same OpenTofu |

Every production release restores the last dump into a throwaway container in
the production account, runs `migrate` against it, asserts success, and destroys
it. No person reads the data and it never serves traffic.

This is why the backup is trustworthy: it is restored every release rather than
on the day it is needed. It also catches the migration that only fails against
real data shape — the class of failure a seeded database cannot show you.

Production data is **never** copied into `qa`. Receipts carry RFCs and Slice 4
adds customers; moving that into a weaker environment is a privacy decision, and
LFPDPPP is the reason not to make it by accident.

---

## Secrets

SSM Parameter Store, Standard tier, free:

```
/lafragua/prod/django_secret_key      SecureString
/lafragua/prod/postgres_password      SecureString
/lafragua/prod/anthropic_api_key      SecureString
/lafragua/prod/django_admin_path      SecureString   # obscurity, kept with the secrets
/lafragua/qa/...                      separate values, separate prefix
```

Each instance profile reads only its own prefix. The box renders `.env` from SSM
at boot; nothing is baked into the image. GitHub stores no application secrets —
only the two role ARNs.

Rotation: write the new parameter, restart the service. `DJANGO_SECRET_KEY`
rotation invalidates sessions, so do it between shifts.

---

## Seasonal operations

ADR-0006's off switch, with the tier to use when:

| Situation | Action | Monthly |
|---|---|---|
| Overnight, in season | stop the instance | ~$4 |
| Between seasons | also release the Elastic IP and clear the DNS record | ~$3.50 |
| Deep freeze | `pg_dump` **and** an EBS snapshot, then destroy all but state bucket, data bucket, hosted zone and SSM | ~$1 |

**Every shutdown is gated on a backup that succeeded.** The tooling refuses
otherwise; do not work around it.

### Opening the season

```bash
cd infra/compute && tofu apply          # data state is untouched
# then: deploy the last production digest, and watch /readyz/
```

The reason this is not frightening is that the same code path ran on every
release as the QA bring-up.

---

## Cost, honestly

All in `mx-central-1`. The per-hour figures are third-party estimates until
they are checked against AWS's own price list.

| | Annual |
|---|---|
| EC2 `t4g.small`, in season, stopped overnight (~2 months) | ~$24 |
| EBS retained while the instance is stopped (~10 months) | ~$35 |
| S3 — receipts, backups, OpenTofu state | ~$3 |
| QA, ~20 ephemeral releases a year | ~$10 |
| DNS — free dynamic-DNS subdomain | $0 |
| GHCR · Actions · Grafana Cloud free tier | $0 |
| **Total** | **~$72** |

ADR-0006's $56 counted the instance and not the hostname that makes it
reachable. `mx-central-1` costs 10–25% more per hour than a US region; the free
hostname more than covers the difference.

Two action-enabled AWS Budgets stay in place (free): one in-season cap that
denies new provisioning, one off-season cap that stops instances. They update
about three times a day, so they are a smoke alarm with an 8–12 hour fuse — the
architecture is the real control.

Everything is tagged `Environment=qa|prod` so the bill can be read per
environment. Without the tags you cannot tell what QA costs, and an untagged
cost is an unmanaged one.
