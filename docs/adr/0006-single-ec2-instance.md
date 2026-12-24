# ADR-0006: A single EC2 instance, with the off switch as a first-class feature

- **Status:** Accepted
- **Date:** 2026-12-07
- **Slice:** 0 (decision), 7 (hardening)

## Context

The pizzeria operates **only some weeks per year**. For the rest, the system
should cost as close to nothing as possible while losing no data.

Three paths were costed:

| Path | In-season / mo | Off-season / mo | Annual |
|---|---|---|---|
| A. Single EC2 | ~$10 | ~$1 | **~$56** |
| B. ECS Fargate + Aurora Serverless v2 | ~$25 | ~$6 | ~$170 |
| C. EKS Auto Mode | $117+ | $90+ | ~$1,100 |

Path C is disqualified by arithmetic: the **EKS control plane is $73/month per
cluster with no node dimension**, so scaling to zero nodes does not stop it,
and with an ALB the idle floor is roughly $90/month. Paying $1,100 a year to
orchestrate an application that serves a handful of people for a few weeks is
not a trade-off, it is a mistake.

## Decision

**Path A: one EC2 instance** running Docker — Django under gunicorn, plus
Postgres 18, plus the Procrastinate worker.

Receipt images go to **S3 in `mx-central-1`** (Querétaro, GA since
2025-01-14), for data residency: receipts are fiscal documents containing RFCs.
Content-addressed keys `receipts/{yyyy}/{mm}/{dd}/{sha256}.jpg`,
`file_overwrite=False`, presigned GETs only (60–300 s), and **Object Lock in
GOVERNANCE mode** — not COMPLIANCE, under which not even the root user can
delete and the only escape is closing the AWS account.

Infrastructure is OpenTofu, and **the IaC is the off switch**. Three tiers:

1. **Nightly** — stop the instance.
2. **Between seasons** — also destroy the ALB and any Elastic IP; point DNS at
   a static S3 + CloudFront "cerrado por temporada" page. CloudFront now has a
   $0 Free plan with 1M requests.
3. **Deep freeze** — `pg_dump` to S3 *and* an EBS snapshot, then destroy
   everything but the state bucket, the data bucket, the hosted zone and the
   SSM parameters.

**Every shutdown is guarded by a backup that must succeed first.**

Cost control, in order of reliability:

- **Two action-enabled AWS Budgets are free.** One at the in-season figure
  applying a Deny policy to block new provisioning; one off-season hard budget
  (~$10/month) that stops the instances. Budgets update roughly three times a
  day, so this is a smoke alarm with an 8–12 hour fuse — the real control is
  architectural.
- Retention set on **every** CloudWatch log group. The default is never-expire
  at $0.03/GB-month, forever. Container Insights is avoided.

Observability is **Grafana Cloud's free tier ($0)** — 10k series, 50 GB logs,
3 users. Amazon Managed Grafana is $9/month minimum even with zero logins (one
Editor licence is mandatory per workspace), and Managed Prometheus's collector
is $29.20/month always-on. Self-hosting the trio wants 2–4 GB of RAM, doubling
the hosting bill in order to monitor it.

The free tier retains 14 days, so **year-over-year business comparisons must
live in Postgres**, not in a metrics backend. The immutable `RecipeVersion` and
`business_date` design already supports that.

CI/CD is **GitHub Actions** with **GHCR** as the registry (storage and
bandwidth currently free). Jenkins was considered and dropped.

## Consequences

**Good.** ~$56/year. One machine to reason about. The off switch is a tested
code path rather than a wiki page.

**Bad.** No managed database failover; recovery is restore-from-snapshot, and
the RPO is the backup interval. For a business whose downtime costs nothing
out of season, that is the right trade — but it must be *rehearsed*. A full
down/up cycle gets exercised before each season, because the failure mode this
architecture invites is a seasonal restart that finds a broken environment.

**Watch out.** Two GitHub-specific traps:

- The repository was created recently, so it emits the **new immutable subject
  format** for OIDC: `repo:ORG@<id>/REPO@<id>:...`. A trust policy copied from
  an older tutorial fails as an **opaque STS denial**. This also applies to
  renames and transfers after 2026-07-15, and the IDs cannot be stripped.
- Condition on `environment:prod`, never a `StringLike` wildcard, and **never
  use `ForAllValues:` in an Allow statement** — it evaluates true when a claim
  is absent or misspelled, so a typo silently becomes "allow".
- **GitHub Free cannot use Environments on private repositories.** This repo is
  private, so required reviewers would need Pro or Team.

## Alternatives rejected

- **Path B (Fargate + Aurora Serverless v2).** Genuinely nicer operationally
  and the natural upgrade if a second location appears. Triples the bill for
  capabilities this business does not use.
- **Path C (EKS).** See the control-plane arithmetic above.
- **A Kubernetes deployment circuit breaker.** On ECS, deployment rollback is
  one flag: `deploymentCircuitBreaker={enable=true,rollback=true}`. On
  Kubernetes there is **no automatic rollback** — the documentation says
  Kubernetes "takes no action on a stalled Deployment other than to report a
  status condition" — and matching that one flag means installing Argo Rollouts
  or Flagger.
- **An application-level resilience breaker.** A Django + Postgres monolith has
  no internal service hops. `pybreaker` if a payment or SMS provider ever
  appears.

## Implemented by

- `docker-compose.yml` (local parity)
- `infra/` — OpenTofu (Slice 7)
