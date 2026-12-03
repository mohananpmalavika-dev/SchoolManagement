# Krypton School ERP

A multi-tenant education management platform with school/preschool flows and configurable tuition, college and polytechnic facilities.

Current scope is India (CBSE, CISCE and state boards), INR and Asia/Kolkata. The repository includes older Kenya-oriented designs and M-Pesa/CBC code; those do not establish current Indian board certification or a supported live Kenyan deployment.

The application has implemented school workflows and local verification evidence. **Live production acceptance remains unverified.** Read [School release readiness](docs/SCHOOL_PRODUCTION_READINESS.md) and [deployment acceptance](docs/DEPLOYMENT_ACCEPTANCE.md) before enabling a school. Historical completion percentages and test counts describe dated snapshots only.

## Application and development

- `apps/web`: Next.js school, staff, family and platform workspaces.
- `apps/api`: NestJS authenticated, tenant-scoped services.
- `packages/database`: Prisma schema, tenant filtering and PostgreSQL migrations.
- `packages/types`, `packages/utils`: shared types and utilities.

Use the Node/pnpm versions declared in [package.json](package.json). Install with `pnpm install --frozen-lockfile`, configure local settings using `.env.example` and the application examples, and run `pnpm dev`. Keep real credentials in ignored local environment files or a deployment secret store.

For existing deployments, back up the database, review the migration chain, then use `pnpm db:deploy` and `pnpm db:generate`. Do not reconcile a live database with `db:push`. The deployment topology and operations procedures are in [ops/RUNBOOK.md](ops/RUNBOOK.md) and `docker-compose.production.yml`.

## Current workflow references

| Area | Setup and limitations |
| --- | --- |
| Guided school / family / student flows and MIS | [Flow setup and behavior](docs/SCHOOL_FLOW_AND_MIS.md), [coverage audit](docs/SCHOOL_FLOW_COVERAGE_AUDIT.md) |
| School and preschool | [School readiness](docs/SCHOOL_PRODUCTION_READINESS.md), [Preschool implementation](docs/PRESCHOOL_IMPLEMENTATION.md) |
| Admissions and account invitations | [Admission portal access](docs/ADMISSION_PORTAL_ACCESS.md) |
| Academic year rollover | [Year-end promotion](docs/ACADEMIC_YEAR_ROLLOVER.md) |
| Government reporting | [Reviewed mappings, manual submissions and direct API dependencies](docs/GOVERNMENT_REPORTING.md) |
| Calls and push | [Live collaboration](docs/LIVE_COLLABORATION.md), [Web Push](docs/BACKGROUND_PUSH_NOTIFICATIONS.md) |
| Deployment and provider acceptance | [Current acceptance record](docs/DEPLOYMENT_ACCEPTANCE.md) |

The finance workspace connects invoices, receipts, credit notes, recorded refunds, balanced journals, expenses, reconciliation and payroll accounting. Bank transfers, actual provider refunds and statutory remittances require the corresponding external process. A successful local test does not verify a provider transaction, device delivery or production recovery.

## Verification

The mobile release is the installable web PWA. `pnpm test:pwa:updates` checks the real browser service-worker lifecycle: one shared registration, an update waiting while a form is open, and explicit activation without an automatic reload. `pnpm verify:production:config .env.production` checks the required deployment settings without printing secret values; it does not certify live delivery.

`pnpm test:e2e` runs the current Playwright release checks against an isolated PostgreSQL school harness and a local web server. Follow [the E2E instructions](tests/e2e/README.md); the command rejects an absent or unsafe test database. It covers admissions, substitutions, check-in, PTM and transport through the Next proxy, plus authentication/tenant denial and retired-route contracts.

`pnpm test:db:school` exercises the wider authenticated school database suite. Browser fixture suites remain available under `test:ui:*`; their mock provider/API results are separate from real database evidence. `pnpm verify:live:preflight` performs read-only deployment checks and records missing inputs without printing secrets. It deliberately exits nonzero while acceptance remains pending.

The [3 December release audit](docs/END_TO_END_AUDIT_20261203.md) records storage/compliance repairs, executable unit/integration commands, current verification evidence and the remaining production acceptance dependencies. The [2 December audit](docs/END_TO_END_AUDIT_20261202.md) retains institution, library and campus implementation details.

## Documentation status

[Deployment acceptance](docs/DEPLOYMENT_ACCEPTANCE.md) identifies the current release gates and historical report policy. Earlier project claims are retained for traceability with superseded notices. The [previous README](docs/history/README_BEFORE_20261127.md) is historical, including its Kenya targets and 100% completion claims. Swagger, when a local API is running, is available at `/api/docs`; API paths use `/api/v1`.

## Multi-institution extension

Play school, school, tuition, arts/science college, professional college and polytechnic profiles now share the existing school flows, with additional academic and campus facilities. See [institution capabilities and verification boundaries](docs/INSTITUTION_CAPABILITIES.md).
