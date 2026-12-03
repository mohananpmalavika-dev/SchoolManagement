# End-to-end release audit — 3 December 2026

Production acceptance remains pending. This review repairs the existing application and verifies its current scope locally. It does not establish hosted service operation, payment settlement, government API access or physical-device delivery.

## Follow-up repairs and current verification

The follow-up fixes account isolation and stale React effects across the family, institution, meeting, preschool, transport, call and shared-board screens. Switching authenticated accounts remounts private workspace state, child preferences are scoped to the authenticated account, and delayed profile requests cannot replace a newer login or restore a signed-out user. The legacy admin navigation now uses the shared server logout rather than only clearing obsolete local-storage keys. Institution record searches reload when edited/cleared and cancel obsolete requests. Request cleanup, board memoization and timer callbacks retain their current state instead of stale render values.

Frontend lint now passes with **zero errors and zero warnings**, and its command rejects new warnings. This preserves documented full-page redirects when credentials expire or change so cached private state is discarded. QR codes remain unoptimized images; static branding uses the image component with explicit dimensions. The API's existing explicit-`any` advisory backlog remains separate; it has not been hidden or converted into a claimed warning-free API.

The completed `.next-fix-all-20261203` production web build passed compilation, TypeScript and packaging. The actual React provider/child hook passed ten Chromium isolation assertions with mocked authentication transport, including private-draft reset and delayed profile responses after login/logout. All fifteen compliance PostgreSQL tests now pass on this newest build, including the complete approval → export → manual receipt → accepted-outcome browser workflow. The earlier pending compliance-screen check below is therefore resolved.

These follow-up browser runs read compiled HTML/assets through a bounded, read-only Playwright fixture and forward API requests to the authenticated database harness. They start no Next listener and **do not replace the actual Next rewrite/HTTPS deployment gate**. The normal `test:e2e` command still requires the real Next server. Static fixture reads enforce directory containment and reject traversal; their checks run in CI. The isolated account test also runs in CI.

The final changed-screen run passed **14/14 suites**: preschool, school fees/records, chat, meetings, teacher AI, durable modules, school payment settings, push settings, workspace access, daily school flow, workflow hub, institutions and account layout. The institution regression now exercises changing and clearing the record search without another button click. The earlier sign-in smoke also passed all fifteen account roles. The combined TypeScript check passed all eight tasks and the refreshed production dependency audit reports zero known vulnerabilities.

The final API TypeScript check and production bundle also passed after the harness/configuration changes; Webpack completed successfully. Generated Next type/configuration files were restored and the isolated QA PostgreSQL service was stopped after the database/browser runs. No deployment acceptance result is inferred from that cleanup.

The fresh full unit run executed all 78 suites / 1,090 tests with zero skips: 1,089 passed and one invitation-activation test exceeded Jest's default five-second deadline while performing real bcrypt work. Its timeout is now bounded at 30 seconds for that individual test; the production hash cost, actual comparison and all assertions remain in place. The corrected invitation suite passed all five tests with zero skips (`qa/fix-all-invitation-final.json`); the activation case completed in about two seconds on that rerun. All 1,090 unit cases therefore have passing evidence across these separate runs. The original full-run report is retained as `qa/fix-all-unit-final.json` and is not a single clean passing run. A fresh complete CI pass remains required.

The live-collaboration command also no longer converts a missing browser URL into the string `"undefined"`. It validates disposable database and loopback browser inputs, supports the explicit static-build mode and forwards Jest/report arguments. Two runner regressions verify missing/unsafe settings and argument forwarding without contacting a database. The deprecated Jest transformer option moved to the API TypeScript configuration without changing isolated test compilation. All 51 focused storage, submission and authentication tests passed with that configuration. The root database-reset shortcut now selects the actual `@krypton/database` package; no database reset was executed.

The refreshed API lint run covered 385 files with zero errors and 1,681 explicit-`any` advisories. Credential migration progress now uses the existing server logger; the six console warnings were removed. New collaboration failure diagnostics account for the additional type advisories. This is an advisory typing backlog, not a warning-free API claim.

All five collaboration PostgreSQL/browser tests now pass with the newest build. The browser scenario verifies bidirectional drawings, remote theme changes, received audio RTP and decoded video, synthetic screen transmission, mobile layout, stopped tracks and deletion of the empty call. Its old asynchronous `waitForFunction` predicate could accept a Promise before media arrived; the corrected bounded poll requires actual received-media statistics in both browsers. The PWA update test had the same readiness issue and now requires an actual waiting worker before consent; its lifecycle rerun passed. Static fixture teardown now tolerates a route already handled during context closure, with a regression check. Early timeout, transient board-join server-error and teardown failures are retained separately; they are not passing evidence or a capacity baseline.

Across the separate runs recorded here, the 58 school, 15 compliance, five collaboration and seven preschool integration scenarios have passing evidence (85 total). The newest compliance/collaboration browser runs use the explicit static-page fixture; the earlier 16-school-workflow run used the real Next rewrite. The refreshed full Next/HTTPS deployment gate still remains pending.

Evidence: `qa/fix-all-build.log`, `qa/fix-all-api-build-final.log`, `qa/fix-all-api-types-final.log`, `qa/fix-all-web-lint-final.json`, `qa/fix-all-api-lint-final.json`, `qa/session-isolation/results.json`, `qa/fix-all-compliance-final.json`, `qa/fix-all-live-final.json`, `qa/live-collaboration/results.json`, `qa/fix-all-pwa-final.log`, `qa/fix-all-static-final.log`, `qa/fix-all-ui-smoke/`, `qa/fix-all-ui-final/`, `qa/fix-all-types.log`, `qa/fix-all-unit-config.json`, `qa/fix-all-unit-final.json`, `qa/fix-all-invitation-final.json`, `qa/fix-all-dependency-audit.json` and `qa/fix-all-live-runner.log`. Older results are preserved in the following dated tables.

## Repairs

- Implemented the unfinished private-storage file listing with tenant prefixes, all result pages and invalid-pagination detection. Unconfigured storage now reports an error instead of silently returning an empty list. Upload callers cannot override tenant/checksum metadata, including differently cased metadata names.
- Fixed manual compliance submission's time field to accept seconds. Browser validation previously prevented recording a receipt when a second-resolution time was entered. The real-database browser scenario checks native field validity before submitting.
- Made `pnpm test:unit` execute the API unit suites. Made `pnpm test:integration` execute all four integration suites and reject missing or unsafe disposable database settings instead of succeeding without tests.
- Cleared API lint errors through import ordering, unused-binding cleanup and small syntax corrections. Tenant/access validation calls remain executed. Secret, answer and private object-key stripping retain their original destructuring keys. CI now runs lint for both applications; advisory warnings remain.
- Included API/proxy and public browser build settings in Turbo's build cache key. Database/browser test tasks no longer reuse cached execution results.
- Updated the library browser fixture to the current overview and return endpoints. Restored student class placements after chat revocation tests and included legitimately imported guardians in directory expectations. Browser mess enrolment uses a separate meal slot so a complete combined run preserves the real overlap constraint.
- Scoped the browser accounting postcondition to its actual three receipt IDs. A tenant-wide count incorrectly included four receipts created by preceding API scenarios; each browser receipt still requires its own saved journal.
- Patched ExcelJS's transitive UUID dependency to 11.1.1. The refreshed production dependency audit reports zero known vulnerabilities.
- Added a deadline and direct stderr failure output to the HR database harness so a failed HTTP operation cannot leave verification waiting indefinitely or hide its diagnostic.

## Verification evidence

Reports and logs below are local, ignored QA artifacts. Early failures are retained separately; they must not be presented as a passing single run.

| Check | Evidence |
| --- | --- |
| Initial complete API/database/browser run | 1,172 passed, three failed, zero skipped across 82 suites. Two failures came from school notebook/browser fixtures, one from the compliance time field. `qa/release-20261203-api.json`. |
| Integration rerun | All four integration suites executed: 83 passed, one failed tenant-wide receipt-count postcondition and one skipped compliance browser check. The 16 actual Playwright scenarios passed. Compliance API, preschool and collaboration suites passed. The corrected school-suite rerun is recorded separately below. `qa/release-20261203-integration-final.json`. |
| Corrected school rerun | All 58 school integration tests passed, zero skipped, including all 16 browser workflows and independent receipt/journal, notebook and library database postconditions. `qa/release-20261203-school-final.json`. Together with the other three suites above, all 84 executable integration scenarios have passing evidence across separate runs; the one compliance browser check remains pending. |
| Production bundles | Full monorepo production build passed all five tasks. Final API and refreshed web builds also completed successfully; the web build includes the compliance field change. `qa/release-20261203-api-build-final.log`, `qa/release-20261203-build-final.log`. |
| Unit suites | Final `pnpm test:unit -- --runInBand` executed 78 suites / 1,090 tests, all passed with zero skips. `qa/release-20261203-unit-final.log`. |
| Current browser/database gate | All 16 Playwright workflows passed with zero skipped, unexpected or flaky results against the existing production web build and refreshed API source. Includes authentication/foreign-school denial, campus services, notebook files/review, library circulation and transcript/degree issuance. `qa/e2e-current/results.json`, `test-results/current/.last-run.json`. |
| Types and lint | Final combined TypeScript check passed all eight tasks. Final root lint passed: API has zero errors and 1,681 advisory warnings; web has zero errors and 26 advisory warnings. `qa/release-20261203-types-final.log`, `qa/release-20261203-lint-final.log`. |
| Browser API-fixture suites | Initial 33-suite run passed 32. Corrected library fixture rerun passed. `qa/release-20261203-ui/` and `qa/release-20261203-ui-corrected/`. These checks do not establish database persistence. |
| Navigation and authorization | 3,111 workflow assertions across 42 role/programme combinations and 123 permitted destinations; 861 workspace policy assertions. |
| Finance database workflows | Nine groups and 80 authenticated HTTP assertions passed against isolated PostgreSQL. `qa/release-20261203-finance.log`. |
| HR database workflows | Final rerun passed all 23 groups and 339 authenticated HTTP assertions, including leave, payroll, recruitment, joining and concurrent exit completion. `qa/release-20261203-hrms-final.log`. The earlier partial run is retained separately. |
| Migrations and recovery | All 33 migrations deployed to a fresh disposable database. Historical migration replay preserved legacy records and library state. Three encrypted backup/authentication/restore checks passed using a different empty database. `qa/release-20261203-migrations.log`, `qa/release-20261203-backup.log`. |
| Offline, push worker and auth refresh | 11 IndexedDB/offline checks, six push-worker checks and 14 refresh checks passed. These do not verify physical-device notification delivery. |
| Operator configuration | Operator/config tests, configuration inventory and production Compose inheritance/isolation checks passed. |
| Production dependencies | Zero reported vulnerabilities after the UUID patch; `qa/release-20261203-dependencies-patched.json`. |
| Compliance native field regression | Chromium reproduced rejection of a second-resolution time with the original default minute step, then accepted it with the source's corrected `step="1"`. This isolated browser check does not replace the full compliance-screen workflow. `qa/release-20261203-compliance-time-native.log`. |

During the earlier run, the execution tool's automatic approval review rejected foreground and hidden-background startup of the refreshed loopback web server, returning “blocked by policy” without a more specific reason. That integration rerun used the then-running production web build and omitted the compliance browser environment; its skipped scenario was not counted as passing. The follow-up above resolves the compliance-screen verification with a read-only production-page fixture while retaining the Next server/deployment boundary.

After the last harness-only correction, focused lint passed for both modified integration files. The temporary web and isolated PostgreSQL services were stopped after verification. Generated Next/TypeScript files were restored; ignored database files and QA evidence are retained locally.

## Missing functionality and acceptance dependencies

| Area | Current boundary / required completion |
| --- | --- |
| Hosted deployment | No `LIVE_WEB_URL` or `LIVE_API_BASE_URL` was supplied. Validate the completed build, HTTPS, real Redis, SMTP, private storage, secrets and operator health on the intended hosting environment. |
| Government APIs | Reviewed exports, approval, manual portal receipt and outcome tracking are implemented. Automatic official submission/settings remain explicitly unavailable until an authorized provider adapter and official credentials/specification are supplied. See [government reporting](GOVERNMENT_REPORTING.md). |
| Payments and accounting | Local invoices, receipts, journals, recorded refunds and reconciliation are tested. Provider transaction/webhook/settlement evidence remains pending. Actual bank transfers, provider refunds and statutory remittances require the external process described in [deployment acceptance](DEPLOYMENT_ACCEPTANCE.md). |
| Messaging | Provider adapters do not establish delivery. Verify approved QA recipients, provider delivery status and actual inbox/device receipt. |
| Private files | Local storage-adapter tests verify access logic and uploaded bytes. Verify deployed bucket privacy, foreign-school denial and rejection of an expired original signed URL. |
| Recovery | Disposable local restore passed. Production acceptance requires downloading an actual offsite archive, restoring to an isolated empty target, comparing reviewed data and measuring RPO/RTO. |
| Mobile/cameras/calls | Real Android/iPhone push, camera feed identity/expiry/revocation, phone GPS under network/sleep changes and independent-network TURN calls remain unverified. |
| Campus extensions | Current procurement/mess workflows are documented in [the campus continuation](END_TO_END_AUDIT_20261202.md). Multi-line purchase returns/tax, kitchen ingredient stock, prepaid meal subscriptions and provider refunds are separate functionality; current successful local tests do not complete those extensions. |
| Capacity | This review does not establish production throughput, concurrent-user limits or a deployment-specific performance baseline. |

The read-only preflight correctly reports four blocked, five deferred and four pending acceptance checks in `qa/live-verification/preflight.json`. These are concrete remaining gates, so a “100% production ready” claim would be unsupported.

## Repeatable local commands

Use a migrated, disposable PostgreSQL database ending in `_test` or `_qa`; never use a school production database. Build/start the web server with `API_URL=http://127.0.0.1:15439` and set all three browser URLs to that local origin. Run database/browser harnesses sequentially because they use fixed local ports.

```powershell
pnpm.cmd build
pnpm.cmd type-check
pnpm.cmd lint
pnpm.cmd test:unit -- --runInBand
# Set SCHOOL_TEST_DATABASE_URL; other integration database URLs default to it.
pnpm.cmd test:integration
# Set SCHOOL_UI_BASE_URL for the completed local web build.
pnpm.cmd test:e2e
pnpm.cmd audit --prod
pnpm.cmd verify:live:preflight
```
