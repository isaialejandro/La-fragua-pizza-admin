# ADR-0009: Three environments, one artifact, and a QA that does not exist most of the time

- **Status:** Accepted
- **Date:** 2026-12-08
- **Slice:** 0.5 (new), supersedes the "collapse to two environments" line in the plan's §8
- **Amends:** ADR-0005 (gives its pipeline a concrete shape on path A), ADR-0006
  (names the data volume, settles TLS, corrects the cost figure)

## Context

Slice 0 is complete and has never been deployed. The delivery strategy to date
is two ADRs and one plan paragraph; there is no `infra/`, no registry push, no
deploy workflow, no reverse proxy, no backup, and no environment between a
laptop and production.

That last point is the one that matters. The plan said to "collapse to two
environments (`staging`, `prod`)" on the grounds that "a year-round dev
environment costs more than production does for an 8-week business". The
arithmetic is right and the conclusion was half-finished: it argues against a
*year-round* environment, not against a testing environment. The missing idea
is that an environment does not have to exist year-round to exist.

Two properties of this business decide the design:

1. **It trades a few weeks a year.** Anything always-on is paying rent for 44
   weeks of nothing.
2. **ADR-0006 already names the failure mode:** "a seasonal restart that finds
   a broken environment", with the mitigation "rehearse one full down/up cycle
   before the season". A rehearsal that depends on remembering to rehearse is
   not a mitigation.

## Decision

### Three environments

| | `local` | `qa` | `prod` |
|---|---|---|---|
| Purpose | write code | prove a release; rehearse the cold start | serve the shop |
| Where | laptop, docker compose | AWS, **created on demand and destroyed after** | AWS, one `t4g.small` |
| Lifetime | always | hours | in-season; stopped or frozen otherwise |
| Settings | `config.settings.local` | `config.settings.qa` | `config.settings.prod` |
| Hostname | `localhost:5173` | `lafragua-qa.duckdns.org` | `lafragua.duckdns.org` |
| `DEBUG` | `True` | **`False`** | `False` |
| Data | synthetic seed | **synthetic seed only — never production data** | real |
| Serving | Vite + `runserver` | the prod image: Caddy + gunicorn | the prod image: Caddy + gunicorn |
| Deployed by | `make dev` | push to `develop` | tag `v*` plus a manual dispatch |
| Cost | $0 | ≈$0.02/h — about $0.50 per release | ≈$12/mo in season, ≈$3.50 off |

**QA is ephemeral, and that is the point, not a compromise.** Building it from
the same OpenTofu as production, on every release, means the seasonal cold-start
path is exercised continuously instead of once a year from memory. The rehearsal
stops being a calendar reminder and becomes the deploy pipeline.

`qa` runs with `DEBUG = False`. A testing environment with debug on tests a
program that will never run in production.

### Hostname and region (decided 2026-12-08)

**Region: everything in `mx-central-1`** (Mexico, Central) — compute, the
database and the S3 buckets. ADR-0006 put receipts in Mexico for residency
because they are fiscal documents carrying RFCs; putting the database that holds
what was *extracted* from them in another country would have kept the letter of
that decision and lost its point. Latency from the shop is lower too, and there
is one region to reason about instead of two.

Third-party price aggregators put `t4g.small` in `mx-central-1` at roughly
**$0.018–0.021/hour** against about $0.0168 in `us-east-1` — 10–25% more, not
the "roughly double" some summaries claim. AWS's own price list is the authority
and gets checked before the first `apply`. 261 instance types are listed as
available in the region, `t4g.nano` through `t4g.2xlarge` among them.

**Hostname: a free dynamic-DNS subdomain** — `lafragua.duckdns.org` and
`lafragua-qa.duckdns.org`. $0 rather than ~$18/year, and Caddy still obtains a
real Let's Encrypt certificate, so HTTPS, `Secure` cookies and HSTS behave
exactly as they would on an owned domain.

This is only safe because of a property that had to be checked rather than
assumed. **`duckdns.org` is on the Public Suffix List** — verified by fetching
`publicsuffix.org/list/public_suffix_list.dat` and finding it at line 13230,
submitted by DuckDNS themselves. Three consequences, all load-bearing:

1. **Cookie isolation holds.** No other DuckDNS user can set a
   `Domain=.duckdns.org` cookie, because browsers refuse cookies on a public
   suffix. Were it *not* listed, any stranger with a DuckDNS subdomain could
   plant a cookie our app would receive — session fixation and CSRF-cookie
   shadowing from a hostname we do not control. That one line in a text file is
   the difference between this being a thrifty choice and a reckless one.
2. **Let's Encrypt rate limits are per registered domain**, and Let's Encrypt
   uses the PSL to decide what that means, so our name gets its own budget
   instead of sharing one with every DuckDNS user.
3. **HSTS preload is declined** — `SECURE_HSTS_PRELOAD = False`, asserted by a
   test so nobody "fixes" it. Submitting a public-suffix subdomain to the
   browser preload list is inappropriate and practically irreversible: removal
   takes months to reach browsers, which would strand us if the hostname
   changes. HSTS itself still applies on every response.

**The off-season "cerrado por temporada" page is dropped.** DuckDNS publishes
A/AAAA records (and TXT, for DNS-01 challenges) but not CNAME, so the hostname
cannot point at a CloudFront distribution, which has no stable IP. It turns out
not to matter: this is an internal back-office tool with no public audience, so
the page answered a question nobody asks. Off-season the record is cleared and
the name resolves to nothing — tier 2 of the off switch loses a step and gains
nothing to maintain.

### One artifact, promoted by digest

The frontend is **built into the backend image**. One image is one release.

This follows from ADR-0008: generating the TypeScript client from the committed
contract is pointless if the deployed client and the deployed API come from
different commits. A single artifact makes that skew unrepresentable rather than
merely unlikely. The alternative — S3 + CloudFront for the SPA — adds a second
deploy path and a skew window to save about $0.50 a month.

```
feature/*  --PR-->  develop  ------>  release/x.y  ---->  main + tag vX.Y.Z
              CI gates          build ONCE -> GHCR              deploy the
         static/test/contract/fe   digest recorded             SAME digest
                                        |                           |
                              deploy digest -> qa           backup -> migrate
                              migrate -> smoke -> E2E       -> deploy -> /readyz/
                                        |                    -> rollback on fail
                                   destroy qa
```

Nothing is ever rebuilt for an environment. `build` happens once, on merge to
`develop`; every later step names a `sha256:` digest.

### Promotion gates

**local → qa:** the five CI jobs green · migration linter clean · `schema.yml`
and `schema.d.ts` current.

**qa → prod:** the QA deploy succeeded · smoke and E2E green against QA · a
**restore rehearsal** passed · a fresh pre-deploy backup exists.

The restore rehearsal is deliberately separate from QA's own data:

- **Restore rehearsal** — production's last dump is restored into a throwaway
  container *inside the production account*, `migrate` runs against it, the
  result is asserted, the container is destroyed. It never serves traffic and no
  person reads it. This tests the backup and the migration against real data
  shape on every release. A backup that has never been restored is a hypothesis.
- **QA functional data** — synthetic seed only.

That split exists because receipts carry RFCs and Slice 4 adds customers.
Copying production personal data into a weaker, shorter-lived environment would
be a privacy decision disguised as a convenience, and LFPDPPP is the reason not
to make it casually.

### Deploys reach the box over SSM, not SSH

GitHub Actions assumes an OIDC role and calls **SSM Run Command**; the instance
pulls the digest, runs `migrate` as a one-shot container, then replaces the
service, and the workflow polls `/readyz/` and reverts to the previous digest on
failure. No inbound port 22, no key material anywhere, and SSM Run Command is
free.

This is ADR-0005's `build → push → migration-lint → migrate → update → health
gate` with path A's concrete verbs, and it supplies the rollback that ADR-0005
could only describe for ECS. **Rollback is code-only.** A migration is not
rolled back; expand/contract is what makes the previous image safe to run
against the new schema, which is why that discipline is a release rule and not a
style preference.

### Secrets

SSM Parameter Store, Standard tier (free), under `/lafragua/{env}/*`. Each
instance profile may read only its own prefix. The box renders `.env` from SSM
at boot. GitHub holds no application secrets at all — only two role ARNs.

### OIDC trust, concretely

Two roles. `develop` assumes the QA role; a `v*` tag assumes the prod role.
Conditions pin the full immutable subject (`repo:OWNER@<id>/REPO@<id>:ref:...`).
`StringLike` appears only on the tag suffix, never on the repository, never on
the whole subject, and **never `ForAllValues:`** — it is true when a claim is
absent, so a typo becomes an allow.

The plan's `environment:prod` condition is **not usable**: GitHub Free cannot use
Environments on private repositories. Branch and tag refs are the claim we have.
Required reviewers are also theatre on a one-developer repository — the owner
would approve their own pull request. The real gates are the automated ones
above.

### Release identity

Tags `vX.Y.Z` are the only release identity. CI stamps the image with the tag
and the short SHA as OCI labels. The running version is readable from the boot
log line and from an authenticated endpoint — **not** from `/healthz/`, which
stays unauthenticated and deliberately dumb (ADR-0006), and should not advertise
a version to the internet. `CHANGELOG.md` is generated from the conventional
commits already in use.

### Parity

`docker-compose.prod.yml` runs the production image, Caddy, gunicorn and the
built static files **on the laptop** (`make prod-local`). Without it, the first
execution of the real serving path would be in production. The same file is what
CI runs E2E against, so the path is exercised three times before it is trusted.

## Consequences

**Good.** The cold start is rehearsed on every release. One artifact cannot
disagree with itself. The restore is tested rather than assumed. QA costs roughly
$10 a year instead of $230. Deploys leave no key material and no open SSH port.

**Bad.** Ephemeral QA cannot hold long-lived manual test state — each release
starts from seed. That is acceptable here and would not be on a team.
Creating QA costs 3–5 minutes of wall-clock per release.

**Honest about this one.** Path A is still one replica. A deploy is a
replacement with 20–40 s of downtime (ADR-0005), and a rollback is another one.
For a shop that is closed when nobody is deploying, that is free; believing it
is zero-downtime is the only expensive part.

**Cost correction.** ADR-0006's ≈$56/year omitted the hostname that makes the
instance reachable — the figure was not wrong about EC2, it was incomplete about
TLS. With a free dynamic-DNS name and `mx-central-1` pricing, all-in is
**≈$72/year**: ~$24 in season (stopped overnight), ~$35 off season (EBS retained,
compute stopped), ~$3 S3, ~$10 ephemeral QA, and $0 for DNS, GHCR, Actions and
Grafana Cloud. The per-hour figures are third-party estimates pending a check
against AWS's own price list.

**TLS is settled: Caddy on the instance**, not an ALB. §8 listed an ALB at
$16.43/mo as an idle trap while ADR-0006's off-switch said to destroy one, which
could not both be true. An ALB would add more than a third of the annual budget
to terminate TLS for a handful of users. Caddy gets a certificate itself, serves
the SPA with its history fallback, proxies `/api`, and costs nothing.

## Alternatives rejected

- **An always-on staging box.** ≈$230/year to idle for 44 weeks. This is the
  thing the plan was right to refuse.
- **QA as a second compose project on the production instance.** $0 and tempting.
  Rejected: a QA deploy could exhaust memory on the box serving the shop, and a
  shared kernel and disk make "destroy QA" a risk to production. The isolation is
  worth $10 a year.
- **SPA on S3 + CloudFront.** Two deploy paths, a version-skew window, and a
  cache invalidation step, to save ~$0.50/month on a single-instance deployment.
  Revisit if the SPA ever outgrows the box or needs edge latency.
- **`migrate` in the deploy container's entrypoint.** See ADR-0005.
- **Deploying over SSH from Actions.** Needs a long-lived key in GitHub and an
  open port 22. SSM is free and needs neither.
- **GitHub Pro for Environments and required reviewers.** $48/year — most of the
  infrastructure budget — to gate a solo developer against themselves.

## Implemented by

- `infra/` — OpenTofu, split state: `data/` and `compute/` (Slice 0.5)
- `.github/workflows/cd.yml` — build-once, deploy to QA, promote to prod
- `docker-compose.prod.yml`, `Caddyfile`
- `backend/config/settings/qa.py`
- `docs/DELIVERY.md` — the runbook
