# Deployment acceptance — 1 December 2026

This is the current release gate. Current product scope is Indian schools and preschools, INR, Asia/Kolkata, and configurable CBSE/CISCE/state-board workflows. Historic Kenya/M-Pesa/CBC plans are retained as earlier design history. They do not establish current board compliance, a live provider connection or commercial production acceptance.

**Production acceptance is pending.** Local implementation, local test results, deployed service reachability and actual provider/device acceptance are different evidence. No percentage score substitutes for these checks. [School release readiness](SCHOOL_PRODUCTION_READINESS.md) records dated implementation checks; [Government reporting](GOVERNMENT_REPORTING.md) describes current mappings and manual submission limits.

The [3 December release audit](END_TO_END_AUDIT_20261203.md) records the latest storage/compliance repairs, test-command and CI fixes, dependency audit and fresh local verification. Its dated evidence supersedes older counts below; hosted/provider/device acceptance remains pending.

The [2 December continuation audit](END_TO_END_AUDIT_20261202.md) records fresh local database/migration checks, institution and Transfer Certificate fixes, complete menu inventory and the expanded browser suite. Its isolated production-build results supplement the dated evidence below; hosted/provider acceptance remains pending.

## 1 December production hardening

Release scope is the existing web application and installable mobile PWA. Production startup now rejects the camera HTTP testing flag, exact-origin recovery/CORS validation prevents credential-bearing or path-based origins, and authentication/encryption secrets must be independent. Recovery email requires encrypted SMTP. Cookie-authenticated mutations check the configured browser Origin or Referer rather than trusting a supplied Host header. Browser/provider API clients without session cookies retain their existing authentication and signature requirements.

PWA registration and update polling are shared across shell components and notification setup. Updates wait for explicit user acceptance or closure of old windows; the app no longer opens competing native confirmation dialogs. The Reload action waits for worker activation, preserves the existing form while waiting and reports an activation failure. Existing opted-in push devices retry their account binding when connectivity returns. An isolated Chromium lifecycle check exercises actual service workers rather than an API fixture.

CI now enables the current seven-test browser/database gate, verifies finance database transactions and the newer browser suites, and includes PWA update, offline-queue and push-worker checks. HR calendar fixtures use an explicit November 2026 business clock while reporting their actual execution time. Finance reconciliation includes the real database-generated posting dates. Database browser harnesses use HttpOnly cookies so they can verify the production authentication mode; the current proxy suite does not seed bearer tokens in browser storage.

Run `pnpm verify:production:config .env.production` before starting the production Compose deployment. Missing/sample settings, mismatched hostname, unsafe database password characters, disabled backups and invalid runtime settings fail this command. It prints setting names and outcomes only. Configuration validity is separate from connectivity, private storage enforcement, secret-file custody and real provider/device acceptance. The example file deliberately fails until actual settings are supplied.

### Local evidence from this review

The initial full API run executed 67 suites and 1,061 tests with zero skips: 1,058 passed and three failed in the school/compliance browser harnesses. The failures were corrected by using production-mode HttpOnly cookies, forwarding compliance requests to its actual test API and scoping browser operations to their fixture records. The targeted preschool/compliance rerun passed; the final school suite passed all 45 Jest tests, including seven current browser workflows with zero skipped, unexpected or flaky results. These are separate runs, not a fabricated single passing full-suite report. Raw reports remain in ignored `qa/production-readiness-*.json`; hosted CI still needs to execute the final revision.

Another coding session was confirmed active during verification. Additional backend and receipt UI edits appeared, including WhatsApp, SMS/DLT, backups, distributed throttling, fees, HR, certificates and operations. Those edits were preserved. Duplicate operational-email methods, a missing settings audit actor and a nullable pending-payment receipt number were corrected; the audit actor comes from the authenticated request and credential encryption has regression coverage. Earlier bundles, UI, full API and database evidence may predate these concurrent edits and must not be presented as sign-off for their final combined state. A clean full CI run of the completed working tree remains required.

The preceding combined `pnpm type-check` run failed in the concurrently added `apps/web/src/components/FeeReceiptModal.tsx:73`: a `string | Date` argument was passed to a function requiring `string` (`TS2345`). The parallel session then normalized the date before formatting. The fresh combined `pnpm type-check` passed all eight tasks, and web `eslint src --quiet` passed with zero errors. Production builds and the full CI gate still need to run on the completed combined tree after concurrent work finishes.

| Check | Local result and boundary |
| --- | --- |
| Production bundles, types and lint | API and web builds passed for the reviewed changes; the web build generated 146 pages. The final combined type check passed all eight tasks and web lint passed with zero errors. The completed combined tree still needs its final CI build and checks. |
| Focused API regressions | Initial security scope: 36 passing tests for startup settings, trusted proxy throttling, request origins and encrypted email transport. Expanded scope: 80 test cases across ten suites have passing evidence from the focused run plus the corrected SMS fixture rerun. Provider calls are mocked; this does not verify delivery. |
| HR transactions | 339 authenticated HTTP assertions across 23 groups passed against isolated PostgreSQL; November business-calendar clock recorded separately from execution time. |
| Finance transactions | 80 authenticated HTTP assertions across nine groups passed against isolated PostgreSQL, including real posting dates. |
| Migrations and recovery | Migration replay and historical data preservation passed; encrypted backup authentication and exact fixture restore into a different empty database passed. This is separate from offsite production recovery acceptance. |
| PWA, offline and worker push | Actual Chromium update lifecycle, 11 offline queue/isolation checks and six push-worker checks passed. Live push delivery and physical mobile devices remain unverified. |
| Operator configuration | Eight operation/configuration tests and production Compose inheritance/isolation checks passed. The unconfigured example file correctly fails validation. |
| Production dependencies | Audit reported no known vulnerabilities. |

Browser fixture corrections retain authentication and role checks, supply the actual school programme/roster response contracts and use current class/campus form labels. All 20 functional UI suite scopes have passing evidence across the initial pass (14 passed), the production-build rerun (five further scopes passed) and the final redesign rerun (one passed). The first pass and its failures are preserved under ignored `qa/production-readiness-ui-initial`; subsequent scopes are in `qa/production-readiness-ui-rerun` and `qa/functionality`. HR's 19 UI checks and finance's five UI checks also passed against the rebuilt app. These suites use API/browser capability fixtures, apart from the explicit real HTTP proxy check; database persistence has its separate evidence above. Physical Android/iOS installation, real provider delivery and a single final hosted CI pass remain pending.

## Deployment inputs and verification

Copy `.env.production.example` into an ignored deployment file or populate a secret store. Configure the actual HTTPS origin and TLS contact, independent session/encryption secrets, PostgreSQL, password-protected Redis, recovery email, private media storage and offsite backups. Optional services need their corresponding provider settings before enabling them. Per-school payment credentials are managed in **Fees → School payment accounts**; environment Razorpay credentials only support legacy outstanding orders.

No live endpoints or authorized verification tokens were provided for this review. The read-only preflight has no configured live web/API/gateway URL or private-storage QA inputs. Earlier loopback connectivity results describe their dated workspace runs; they do not certify a deployment. This work uses a separate generated PostgreSQL test cluster and never migrates school data. Absence of live inputs here does not prove that an unrelated deployment is absent.

1. Copy `.env.live-verification.example` to ignored `.env.live-verification.local`.
2. Set `LIVE_WEB_URL` and `LIVE_API_BASE_URL` (including `/api/v1`). Set `LIVE_DEPLOYMENT_ENV_FILE` if the presence inventory should read a deployment file other than `.env.production`.
3. Supply short-lived, dedicated QA school tokens and an existing non-sensitive media ID in that local file. Never put tokens or provider secrets in documentation, chat, or committed files.
4. Run `pnpm verify:live:preflight`. Evidence is written to ignored `qa/live-verification/preflight.json`. Only configuration names/presence states and bounded HTTP outcomes are recorded. A present value is **unverified**. Missing/sample settings, unavailable endpoints and outstanding acceptance keep the result nonzero.
5. Follow [the operations runbook](../ops/RUNBOOK.md) for migration, private storage, backup/recovery and deployment. Review the deployed `/health/ready` database and Redis checks; a local adapter test does not verify deployed Redis.

The preflight performs no provider transactions, sends no messages, uploads no objects and restores no databases. Complete payment capture/webhook/receipt and settlement evidence, approved-recipient messaging delivery, private object signed/unsigned access and expiry, offsite restore rehearsal, and required device/network checks separately. Record the deployment revision, time, operator and evidence location for each acceptance result. No actual refund, payroll transfer or official government submission is initiated by these checks.

## Browser failures and the current gate

The root `test-results/.last-run.json` contains 34 failed IDs from the historical October API suite. Saved error contexts show `Cannot POST /api/auth/register` (404). The old helper omits `/v1`, expects obsolete token envelopes, assumes arbitrary privileged public registration, and uses invented class IDs. Some old test bodies contain no assertions. Changing only the URL cannot make that suite a valid release gate.

Those files and the original failed artifact are retained. `playwright.historical.config.ts` makes the historical scope explicit. The default `playwright.config.ts` selects the current tests in `tests/e2e/current`; `pnpm test:e2e` starts them from the authenticated school database harness. There are no empty placeholder tests in the current suite. Authentication uses short-lived test-issued JWTs; real login/MFA/email delivery is outside this suite and remains covered by its separate auth checks and live acceptance.

The current tests cover authentication and tenant denial, six retired-route contracts, and successful admission, substitution, classroom check-in, PTM and transport operations through the **actual Next rewrite → Nest controller → PostgreSQL** path. Requests are not fulfilled with browser API mocks. The harness provides a test Redis adapter for QR session metadata and a test email adapter; PostgreSQL stores the school records. This does not certify a deployed Redis instance or email delivery. The harness checks the saved database rows after the browser run.

Current output goes to `test-results/current/.last-run.json` and `qa/e2e-current/results.json`, with an HTML report under `qa/e2e-current/report`. A passing current run does not rewrite or reclassify the historical 34 failures. Follow [the E2E run instructions](../tests/e2e/README.md).

### Evidence reviewed on 27 November 2026

| Evidence | Result and boundary |
| --- | --- |
| Historical `test-results/.last-run.json` | 34 failed IDs retained; historical contracts, not the current browser gate. |
| Saved `qa/e2e-current/results.json` | Seven passed, zero skipped/unexpected/flaky; run started `2026-11-26T19:43:19.125Z`. This predates the portal metadata change below. |
| Fresh portal/certificate regression | 41 tests passed: the actual saved controller metadata, authentication, school binding, platform selection, preview blocking and public certificate verification. HTTP certificate tests use local database adapters. |
| Fresh Next routing and UI checks | Four real HTTP proxy/retirement checks, eight browser API-failure/storage-isolation scenarios and three PTM browser scenarios passed against a local Next development server. API fixtures are used; these are not database persistence tests. |
| Full browser/database rerun after the guard change | Blocked: no `SCHOOL_TEST_DATABASE_URL` is configured and the local Docker engine is unavailable. The saved seven-test result is dated evidence, not a rerun of this revision. |

The fresh fixture outputs are under `qa/proxy`, `qa/durable-modules` and `qa/meetings`. Preserve both Playwright `.last-run.json` files. A saved `passed` status alone does not establish freshness, the code revision tested, database persistence or live acceptance.

## Portal authorization

`PortalScopeGuard` now reads explicit `@PortalScope` metadata instead of comparing controller names from removed implementations. `OperationsController` (including admissions and substitutions), `SavedTransportController`, `CheckInController`, `BookingsController`, `ParentPortalController` and `CertificatesController` declare school scope. After JWT authentication, they require an authenticated user and a bound school; ordinary accounts must match that school. Verified platform administrators can select a school. These checks apply in development and production.

Public application/tracking endpoints remain public, and the explicit public certificate-verification method remains available without a session. Saved services retain their role, assigned-class and linked-family record checks. Future preview controllers or methods must declare `@PortalScope('preview')`; production rejects that metadata even if the controller is renamed or public. New saved portal controllers must declare school scope. The authenticated PostgreSQL/browser harness now installs the same portal guard so the next full run exercises it.

## Retired HTTP routes

| Preview API returning 410 | Mounted UI and durable replacement under `/api/v1` |
| --- | --- |
| `/api/admissions/**` | `/school/admissions` → `/operations/admissions`; public applications use `/school-public` |
| `/api/substitution/**` | `/school/substitution` → `/operations/substitutions` |
| `/api/smart-attendance/**` | School/teacher check-in → `/check-in`; family absence → `/operations/absences`; staff attendance → `/hrms` |
| `/api/ptm/**` | School/teacher/family PTM → `/bookings`, `/parent-portal/bookings` |
| `/api/transport/**` | School/family transport → `/operations-transport`, with saved assignments |

410 is deliberate: preview payloads and browser-only state are not silently converted to saved records. Current UI must never call these preview APIs. The routing tests verify both the 410 responses and their replacement guidance; workflow tests fail on any preview request.

## Documentation precedence

Use this record for release gates and the dated school/module records for tested behavior. Root readiness/scorecard/gap/status reports and the earlier capability matrix now carry superseded notices. The parent-engagement overview, older setup/deployment guides and earlier accessibility/security audits also carry historical notices. The old README is preserved in [history](history/README_BEFORE_20261127.md); its completion percentages and Kenya-oriented pricing/localization are not current product claims. [Historical documentation policy](history/README.md) explains how to read those snapshots. Historical documents remain useful for traceability, not as instructions to enable unverified services.
