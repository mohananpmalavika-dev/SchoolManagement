# School release readiness — dated implementation evidence

Current release gates, scope and deployment inputs are maintained in [Deployment acceptance — 27 November 2026](DEPLOYMENT_ACCEPTANCE.md). Earlier dated results below are retained as evidence for their stated scope; they are not live production sign-off.

## 20 November follow-up: durable school modules

### Finance follow-up — 26 November 2026

The school finance workspace now uses tenant-scoped PostgreSQL records. New fee invoices and verified receipts post balanced journals in the same transaction as their balances. Credit notes reduce unpaid debt and fee income; recording a completed refund reduces net paid fees and reopens debt. A refunded charge that is also waived needs a credit note. Family totals subtract credits and refunds rather than counting concessions as collected money.

Payroll approval accrues gross salary expense, net salary payable and deductions payable for the payroll period. Bank details require a different manager's review of the current revision before exporting a generic bank CSV. Recording a confirmed full-batch bank payment clears net salary payable and marks the run/payslips paid. Bank transfers, provider refunds and statutory remittances are performed externally; these endpoints do not initiate transfers or call a provider refund API. Match each bank's upload template before using the generic CSV.

Expenses support draft review, posting and audited voids. Manual journals support reversals; posted headers and lines cannot be edited, deleted or appended to. Bank statements accept signed transaction amounts, allow matching only to the same school/account/period/amount, and require all bank entries plus opening and closing balances to agree before closing. Closed bank periods reject backdated bank movements. Incorrect open statement imports can be cancelled, retaining their audit history, and replaced under a new reference.

Before enabling the workspace in an existing deployment, run `pnpm db:deploy` and `pnpm db:generate`, restart the API, then use **Import existing billing & payroll**. Importing again does not duplicate postings. Import before the first bank closure; legacy refunded receipts without an auditable refund amount require review. Normal receipts/refunds use the default cash or school-bank ledger; additional bank ledgers can be created for expenses, journals and payroll. Amounts are integer paise, with a maximum of 2,147,483,647 per journal line. Finance lists show bounded recent records; the ledger supports date/account filters and pagination.

Verification commands: `pnpm test:db:finance` requires `FINANCE_TEST_DATABASE_URL` pointing to a migrated disposable database ending in `_test`; `pnpm test:ui:finance` uses `UI_BASE_URL` (default `http://localhost:3192`). The database suite exercises real Nest authentication, validation, role guards, tenant scoping, concurrent adjustments, immutable balanced postings, payroll and reconciliation. Browser checks use mocked API responses for forms, error recovery, role controls and mobile layout. Immutable financial fixtures remain in the disposable test database.

The mounted school pages use authenticated database services. The unused browser-local admission, finance/payroll, substitution, smart-attendance, PTM, transport and portfolio clients and their preview component trees have now been removed. The separate in-memory AdmissionsModule and public sample TransportModule have also been removed from the API application. A preview-contract test suite has been replaced by real PostgreSQL workflow coverage.

| Workflow | Supported saved implementation |
|---|---|
| Admissions | Staff `/operations/admissions`; public applications and private tracking through `/school-public` |
| Payroll | `/hrms` preparation and independent approval; `/finance` salary accrual, verified employee bank details, bank CSV export and confirmed payment recording; paid payslips remain accessible |
| Fees and finance | `/school/finance` and `/finance` connect fee invoices/receipts, credit notes, completed refunds, journal entries, expense posting, trial balance and bank statement reconciliation |
| Substitution | `/operations/substitutions`, using actual timetable entries and active staff with conflict checks |
| Smart attendance | `/check-in` signed rotating classroom codes, `/operations/absences` family requests and HR staff punching |
| PTM | `/bookings` and `/parent-portal/bookings`, saved availability, reservations, confirmation and meeting notes/provider links |
| Transport | `/operations-transport` with saved vehicles/routes/stops, assignments, trips, passenger state and location reports |
| Portfolio | `/operations/portfolio` school-recorded achievements and evidence, scoped to assigned classes or linked families |

These paths are relative to `/api/v1`. Old `/api/admissions`, `/api/substitution`, `/api/smart-attendance`, `/api/ptm` and `/api/transport` preview handlers return **410 Gone**, including dynamic ID paths. API rewrites run in the fallback phase so they cannot bypass those handlers. Direct obsolete backend routes are no longer registered. Clients must use the supported contracts; preview payloads are not silently converted or reported as saved.

Unknown attendance codes cannot select a fabricated student. Concurrent classroom scans use an atomic insert with duplicate suppression, preserving existing teacher corrections. Absence requests reject reversed ranges and timestamp values where calendar dates are required.

Browser-local preview records are not imported automatically. They remain in the old browser storage for review; they are not authoritative school records. Demo-only concession/dunning automation, generated badge/portfolio histories, simulated GPS/geofence verification and fake substitution notifications are not supported by this release. The supported workflows above remain available; removal of preview screens does not establish parity with their simulated features.

Verification uses a disposable PostgreSQL database and an optimized web build. `pnpm test:db:school` now checks fresh service/database connections for admission, portfolio, absence, substitution and PTM persistence, concurrent reservations/scans, role/family denial, billing and transport workflows. `pnpm test:ui:durable-modules` seeds old browser records and fails API reads across all eight modules: errors remain visible and none of those storage keys is read or written. This browser regression is included in `test:ui:all`. `test:ui:proxy` also checks retired URLs return 410 and the current API preserves JSON, queries and credentials.

Completed locally for this follow-up: 44 school PostgreSQL/HTTP workflows passed, including browser-created records, reload and family access against the real test database. Optimized-build checks passed: 8 module storage/failure scenarios, 10 HR scenarios, 6 payment scenarios, 3 PTM scenarios and 4 HTTP routing checks. API and web production builds passed. Browser fixture scenarios check UI behavior; they do not certify payment-provider, messaging or GPS delivery in a deployed school.

The broader API regression run passed 724 tests in 51 suites, with 22 environment-dependent tests skipped. It used `--runInBand --testTimeout=30000` and a 4 GB Node heap; an earlier concurrent-build run exceeded the default five-second password-reset test timeout. The final result is recorded in ignored `qa/durable-modules/api-results.json`; browser and HTTP evidence is under `qa/durable-modules`, `qa/functionality-real-browser`, `qa/hrms-repair`, `qa/meetings`, `qa/proxy` and `qa/school-payments`.

The subsequent [HR security follow-up](HRMS_REPAIR_STATUS.md#security-follow-up--20-november-2026) adds explicit school binding, independent financial approval, privacy allowlists, corrected-attendance protection and leave cancellation. Its 70 focused tests and 12 browser fixture scenarios passed. The upgraded signed-JWT PostgreSQL HR suite remains unverified because automatic approval review could not start the disposable database; the earlier database results above do not validate those later changes.

No live deployment or live-data migration was performed. Apply the existing migration chain (including the HR offer-linking migration), rebuild and deploy both applications together, and complete the deployment-specific acceptance checks below.

## Earlier release record

Follow-up verification and fixes are recorded in [the school flow audit](SCHOOL_FLOW_AUDIT.md), including the real HTTP proxy correction, staff/admission/preschool access fixes, durable chat attachments and teaching workflow regressions.

This is the current release record for the school module and its preschool extension. Earlier completion percentages, Kenyan deployment instructions and “all features verified” statements in historical reports are not production certification.

The connected school workflows have been hardened and tested locally. This repository has **not** been deployed to or certified against a live school environment. Online payment acceptance, messaging delivery, private object storage, phone GPS and a CCTV provider require deployment-specific acceptance before enabling those services.

## Changes in this release

- Menus expose the preschool care, activities, INKY, development, photos, cameras, reports and setup sections directly, according to account role and school programme. Section URLs survive reload/back navigation. Transport setup and student assignments, receptionist admissions and the family portfolio have menu entries. Operational staff retain their own home in preschool mode. Teachers no longer receive the inaccessible management analytics link. Mobile drawers restore focus to their opener and close after navigation.
- Original attendance, student, guardian, homework, examination, invoice/payment and timetable APIs enforce object-level family/class permissions. Restricted collection APIs require an explicit linked student or assigned class. Teachers receive a limited staff directory. School payment credentials are omitted from workspace responses.
- Tenant middleware preserves existing guardian/account predicates when adding a tenant condition. Compound unique lookups work after conversion to scoped queries. Chat models and their child records are tenant filtered.
- Student admission accepts date-only form values, rejects impossible dates and duplicate admission numbers, validates stream/class consistency, and saves class allocation and enrollment history together. Repeated allocation does not duplicate history.
- Invoice generation serializes concurrent billing for the same pupil. Payment retries are idempotent, concurrent payments cannot overpay, and cancellation cannot race a payment into a cancelled paid invoice. Monetary amounts are integer paise.
- Parent fees open actual Razorpay Checkout or a locally generated UPI QR/app link. No UPI collect request is claimed. Unconfigured methods are shown as unavailable. A pending transfer does not change the paid balance.
- Razorpay checkout verification checks the signature and fetches the provider payment to confirm the captured state, order, currency and amount. Gateway completion and ledger allocation commit together. Transient ledger failures roll back and can be retried. Captured payments that cannot be allocated remain visible for school reconciliation. Direct UPI receipts require a staff bank-statement check.
- Razorpay webhooks require an HMAC signature over the exact received request bytes. URL tokens do not authorize settlement. The complete provider envelope passes validation, and signed deliveries and tampered bytes are exercised through the real HTTP endpoint.
- Published report cards save an assessment snapshot and recompute their aggregate from published results. Later assessments cannot rewrite an issued report. Published assessments and report cards are locked against ordinary edits. Older published cards without snapshots retain their historical stored aggregates.
- Absent counts are no longer doubled. In-app absence, shared activity, wellbeing and meeting notifications are durable and retry-safe. Notification flags are set after an inbox message is saved. External SMS/email delivery is a separate operation.
- Chat checks membership before private reads, sends and reactions, validates same-school participants and reply targets, serializes reactions and direct-conversation creation, and returns recent bounded history. Class conversations use current student/guardian/staff assignments; stale membership does not retain access after a transfer. AI lesson shares can only target their selected class conversation.
- Built-in chat video/voice calls and screen sharing use authenticated WebRTC sessions (four participants). The shared board supports twenty members, ordered finished strokes and own-only undo. [Setup, limits and test evidence](LIVE_COLLABORATION.md) include the mandatory production TURN relay. Saved PTM appointments still use their configured provider link.
- Legacy QR tokens sign successfully, use server scan time, and bind student scans and session metadata to the authenticated actor. The primary classroom check-in workspace continues to use its rotating code workflow.
- New database backups use authenticated AES-256-GCM. Existing CBC archives remain readable for recovery. Verification and restore remove temporary plaintext files, including on failure.
- Government API samples no longer invent APAAR/PEN numbers, candidate numbers, board results or datesheets. Unsupported official operations return HTTP 501 and are not auto-scheduled. Integration responses omit encrypted credentials. Reviewed compliance reports and exports remain available for manual submission.

## Database rollout

Back up the deployed database, retain the encryption keys securely, then apply migrations using `pnpm db:deploy`. Do not use `db:push` to reconcile a production installation.

This release adds:

1. `202611170003_school_delivery_keys`: optional unique tenant/event keys for family inbox retry protection.
2. `202611170004_school_report_snapshots`: optional assessment snapshot on report cards.
3. `202611180001_live_collaboration`: expiring, tenant/channel-scoped call signaling and shared board state.

The preceding preschool and additive India-alignment migrations must also be present. All migrations are replayed in order by the disposable migration test. Installations originally created with `db:push` need an inspected baseline before `migrate deploy`; do not mark migrations applied without checking their objects. No production database was changed during this work.

## Verification commands and evidence

Completed locally on 17 November 2026 after the dependency update:

| Check | Result |
|---|---|
| API tests | 36 suites, 463 tests passed; no failures, skips or detected open handles. Includes real PostgreSQL school and preschool integration tests. |
| Production builds | API build and Next.js 16.4.6 optimized build passed; all 129 pages generated. |
| Type checking and lint | API type check and web build type check passed. Web lint: 0 errors, 32 existing warnings. |
| Browser workflows | 15 general school checks, 6 payment checks, 6 preschool checks and 21 navigation checks passed against optimized builds, using API/provider fixtures. Navigation covers all 15 account roles and standard/preschool/combined modes, direct section URLs, back/reload, valid route files and mobile focus/overflow behavior. Payment and navigation screens visually inspected. |
| Production dependency audit | 0 known vulnerabilities at all reported severity levels. Lockfile updated for the patched dependencies. |
| Migration replay | All 9 migrations replayed successfully with historical-data preservation checks. |
| Recovery rehearsal | Encrypted backup creation, authenticated archive verification and exact fixture restoration into a different empty database passed. |

Use a separate migrated database whose name ends in `_test` or `_qa` for database tests. Never point these tests at school records.

```powershell
pnpm --filter @krypton/api type-check
pnpm --filter @krypton/web type-check
pnpm --filter @krypton/api build
pnpm --filter @krypton/web build
pnpm --filter @krypton/web lint
pnpm --filter @krypton/api test -- --runInBand --detectOpenHandles

$env:SCHOOL_TEST_DATABASE_URL = '<disposable database URL ending in _test or _qa>'
pnpm test:db:school

$env:PRESCHOOL_TEST_DATABASE_URL = $env:SCHOOL_TEST_DATABASE_URL
pnpm --filter @krypton/api test -- --runInBand preschool.integration.spec

$env:UI_BASE_URL = 'http://127.0.0.1:3102'
pnpm test:ui
pnpm test:ui:school-payments
pnpm test:ui:preschool
pnpm test:ui:navigation
```

`test:db:school` fails if its test URL is missing; it cannot silently pass by skipping database tests. The school suite uses real PostgreSQL and authenticated HTTP. It tests admission, attendance, family/class denial, publication, invoice/payment races, webhook rollback/retry, notifications, private chat and transfer-based revocation. Its QR metadata uses a test Redis adapter; it does not certify a production Redis deployment. The browser suites use mock API/provider responses and verify UI behavior independently of live delivery.

The backup rehearsal (`pnpm test:db:school-backup`) requires two different **empty** databases ending in `_test`, `SCHOOL_BACKUP_TEST_URL`, `SCHOOL_BACKUP_RESTORE_DATABASE`, and PostgreSQL client binaries on PATH. It exercises the actual backup, archive verification and restore service, comparing recovered fixture rows. It rejects nonempty targets before running a restore. The migration replay (`pnpm test:db:preschool-migrations`) likewise requires an empty disposable database through `PRESCHOOL_MIGRATION_TEST_URL` and checks historical records are preserved.

Local evidence is written under ignored `qa/`: `school-all-results.json`, `school-workflows-results.json`, `school-payments/results.json`, `school-backup-results.json`, `preschool/` and `redesign/`. CI includes school and preschool database tests, payment and preschool browser checks, migration replay, backup recovery and dependency audit. Historical unit suites include preview fixtures and conditionally executed backup checks; their passing assertions alone are not evidence of live integration delivery.

The configured CI workflow was not executed in this local session. A full application startup/smoke run with real Redis is still required in CI or staging; the local authenticated school suite constructs the relevant Nest modules against real PostgreSQL. The smoke script now uses the Indian demo seed accounts, classes, admission numbers and payment endpoints.

## Go-live requirements

Use the [production operations runbook](../ops/RUNBOOK.md) for HTTPS, first administrator, independent key custody, off-site backup, isolated restore commands, monthly rehearsals and monitoring. Core readiness remains separate from authenticated `/api/v1/ops/health`. Verify now enables all conditional integration suites/browser cases and rejects skipped tests; a hosted run and retained artifact are still required for CI sign-off.

| Capability | What remains environment-dependent |
|---|---|
| Hosting and account recovery | Real HTTPS origin, independent secrets, SMTP delivery, production PostgreSQL/Redis health, initial administrator setup and monitoring. Use the production Compose example and test access revocation/account recovery on the deployed domain. |
| Razorpay | Real merchant keys, captured-payment policy and signed webhook setup; test authorized-but-not-captured, failure, capture, retries and reconciliation in the merchant's sandbox before live use. Environment credentials currently represent one deployment merchant account; independent per-school merchant settlement needs a dedicated credential/settlement integration. |
| Direct UPI | Set the school's real `SCHOOL_UPI_VPA` and `SCHOOL_MERCHANT_NAME`. There is no default demo payee. Direct UPI is manually reconciled from the school's bank statement. Separate school payees require separate deployment configuration until per-school merchant setup is added. |
| Photos and documents | Private S3-compatible bucket, HTTPS signed access, deployed upload tests, retention and off-site recovery. A public bucket cannot be certified private by application tests. |
| SMS / WhatsApp / email | Working provider credentials, approved sender/templates and real delivery checks. Legacy WhatsApp settings/scheduler code is not mounted as a supported production configuration workflow. |
| Background Web Push | [Implemented for browsers/PWAs](BACKGROUND_PUSH_NOTIFICATIONS.md), using durable inbox logs, subscriptions and an API worker. Deploy the push migration, configure stable VAPID keys, serve HTTPS and complete real-device acceptance with the app closed. Provider acceptance alone does not establish device receipt. |
| Driver-phone GPS | HTTPS and real phone permission/location testing. The driver keeps the trip page open; mobile operating systems may suspend background browser GPS. ETA is a labelled straight-line estimate, not traffic routing. |
| CCTV | Provider is undecided. Connect and validate the secure gateway contract in [PRESCHOOL_IMPLEMENTATION.md](PRESCHOOL_IMPLEMENTATION.md), including class mapping, consent, expiry and failure behavior. |
| Government submissions | Configure current versioned portal layouts in Government reporting → Portal mappings and obtain separate-manager review. Mapped exports validate required fields and retain exact revision evidence. Authorized direct API contracts/access, unsupported official data and actual portal submission remain external; no official identifiers or acceptance are simulated. See [Government reporting](GOVERNMENT_REPORTING.md). |
| Built-in calls and shared board | Apply the live collaboration migration, configure HTTPS and a coturn-compatible TURN shared secret/URLs, then verify calling and screen sharing across separate networks and supported mobile browsers. The local two-browser test uses synthetic devices with real media transport; it does not certify a deployed relay. [Operational details](LIVE_COLLABORATION.md). |
| AI assistance | Built-in templates are labelled and teacher-reviewed. External generation needs a configured provider and school acceptance. AI suggestions do not automatically publish official assessment decisions. |
| Disaster recovery | Rehearse the real production backup and restore to an isolated environment, retain encryption keys separately, configure off-site storage and monitor failures. The local fixture restore does not replace that rehearsal. |

Razorpay integration behavior follows the provider's [Standard Checkout integration documentation](https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/integration-steps), [webhook validation requirements](https://razorpay.com/docs/webhooks/validate-test) and [payment event envelopes](https://razorpay.com/docs/webhooks/payments). Live acceptance remains a merchant/environment test.
