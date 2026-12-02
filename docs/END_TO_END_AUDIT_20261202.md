# End-to-end continuation audit — 2 December 2026

This review checks the existing implementation and the multi-institution extension. It does not establish hosted production acceptance, external payment settlement, provider delivery or official board/university submission.

## Changes

- Fixed institution staff queries that used a nonexistent `Staff.deletedAt` field. Assigned offerings, teacher choices and course references now use active teaching staff. Fixed family record queries that used a nonexistent `Guardian.deletedAt` field. Student soft-deletion and tenant checks remain in place.
- Made Transfer Certificate issuance atomic under concurrent requests. Only one request can transition a student to `TRANSFERRED` and issue its certificate. The transition, transport removal, certificate and audit events share a transaction. Clearance overrides accept actual booleans; a string such as `"false"` cannot bypass the dues check.
- Moved the shared classroom board into a native modal dialog so the desktop sidebar cannot intercept board controls. The board now receives browser focus containment and Escape dismissal. Fixed the student-selection hook's memoization dependencies and a reserved local variable name so the web lint gate can pass.
- Updated the school database harness to register the MIS service and institution controller/service. Added real PostgreSQL/HTTP tests for institution setup, registration, result publication, student/family access, publication locks, tenant denial, fresh-connection persistence and concurrent Transfer Certificate issuance.
- Added the new HR statutory preset/ECR endpoints to the exhaustive role-policy test. Updated certificate fixtures to enforce the current one-transfer rule. Added suspended-teacher regression coverage.
- Expanded `test:ui:all` from 20 to 32 suites. It now includes workspace authorization, daily school flow, the connected workflow hub, institutions, finance, HRMS, compliance, account layout, brands and public pages. Finance and HRMS run both directly and inside the guided flow.
- Browser checks now accommodate the current compact sidebar and the configured cookie/bearer authentication mode. Current database E2E success assertions target the workspace's status message, avoiding the brand switcher's separate accessibility announcement.
- The browser runner writes results after every suite, clears previous results before starting, records the revision/dirty-tree state, execution timestamps and selected suites, and identifies fixture evidence. `UI_REPORT_DIR` can preserve separate runs. All suites receive the same `UI_BASE_URL`; its default is `http://localhost:3147`.

## Menu and continuation coverage

The production browser navigation audit passed 26 checks across 20 role/programme cases. All 137 page routes were accounted for: 112 menu/account destinations and 25 reviewed entry points, aliases, redirects or private/token links. There were no unclassified pages needing a new menu item.

The workflow registry passed 2,805 assertions across 42 role/programme combinations and 110 unique permitted destinations. The separate authorization policy check passed 815 assertions. Role-specific school, teacher, family and student journeys retain the existing deep links, back/reload behavior, selection carry-over and unsaved-edit protection.

## Verification evidence

| Check | Result / boundary |
| --- | --- |
| Fresh database deployment | All 28 migrations applied to a new disposable PostgreSQL database; existing school databases were not changed. |
| School HTTP/database workflows | 45 passed; the two browser-dependent tests run separately. Includes the two new institution/transfer scenarios. |
| Finance database suite | Nine groups / 80 authenticated HTTP assertions passed. |
| HRMS database suite | 23 groups / 339 authenticated HTTP assertions passed. |
| Compliance database suite | 14 passed; browser scenario verified separately by its UI suite. |
| Backup and recovery | Three checks passed using real `pg_dump`/`psql`, authenticated encryption and a different empty restore database. |
| API tests | Initial full run: 71 passing suites and two failing suites. Both failures were corrected; focused HR, certificate, transfer and institution reruns passed. This is separate-run evidence, not a claimed single clean full CI execution. |
| TypeScript and build | Combined type check, API build and web type check passed; production web build generated 159 pages. Web lint has zero errors (existing advisory warnings remain). |
| PWA/offline/auth | Actual Chromium service-worker update lifecycle, 11 IndexedDB/offline scenarios, 14 refresh checks and six push-worker checks passed. |
| Operator configuration | Production configuration, configuration inventory and Compose inheritance/network-isolation checks passed with fixtures. |
| Production browser suites | Initial expanded run: 31/32 passed. The account-layout test assumed that the enlarged menu must not scroll; it now verifies that its last link is actually reachable and its five-check rerun passed. All 32 suite scopes therefore have passing evidence across these separate runs. Initial output remains in `qa/end-to-end-release/`; account rerun output is `qa/professional-account/results.json`. |
| Browser → API → PostgreSQL | All seven current tests passed against the production web build, authenticated API and PostgreSQL; the enclosing harness independently checked database postconditions. Report: `qa/e2e-current/results.json`. |
| Final changed UI checks | Chat, daily school flow, connected workflow hub, institution and account suites passed 5/5 against the rebuilt production server (`qa/end-to-end-final/`). |
| Live board, audio/video and screen sharing | All five authenticated PostgreSQL/live browser tests passed after the board fix, including modal layering, Escape dismissal, focus return, bidirectional drawings, native WebRTC audio/video, screen tracks and call cleanup. The final focus-return adjustment was checked on the local development server after the production-build UI checks. Synthetic media and loopback networking do not verify physical devices or deployed TURN. |

Development browser runs were replaced by the completed production build after concurrent build/type-file changes caused hot reloads and timeouts. Keep those initial failures separate from the release run. API fixture browser checks do not prove database persistence; the explicit PostgreSQL suites above provide that evidence.

The final focus-return adjustment passed web TypeScript and lint checks. Temporary web servers and the isolated PostgreSQL server were stopped after verification; the disposable database files and ignored QA evidence remain available locally.

## Homework notebook submission continuation

The saved school assignment workflow now supports JPG/PNG photos and PDFs, with up to five files of 5 MB each. Students can submit files, text or both from **Student → Assignments**, reopen saved files after a reload, and edit ungraded work while retaining or removing existing attachments. **Teacher/School → Learning → Student submissions** opens the same saved files and records marks and feedback, which the student sees after reloading. The existing Learning and Assignments menu entries lead to these screens.

Migration `20261202020000_assignment_submission_files` adds attachment metadata to existing submissions with an empty-array default. Files use the existing private S3-compatible storage service. Only server-created attachment IDs and metadata enter a saved submission; object keys are excluded from student, review and original homework-detail responses. Opening a file checks the tenant and student ownership or assigned teacher class before issuing a five-minute signed URL. Graded work is locked, and serializable transactions plus version checks reject stale notebook revisions and grading of a changed submission. Failed saves clean up newly uploaded objects; removing files deletes their stored objects after the database update succeeds.

Deployment requires applying the migration, regenerating Prisma and configuring the existing private S3 service. Missing storage returns an explicit upload-unavailable error while text work remains supported. The Next request-buffer setting accommodates the full multipart upload. Real deployed bucket privacy and provider connectivity still require environment acceptance; local tests use a storage adapter and loopback file server.

The optimized web production build completed with 159 pages. The workflow/menu coverage command also passed all 2,805 assertions across 42 role/programme combinations.

Continuation verification: 62 focused submission/student/scope tests and the real WorkspaceModule provider-composition test passed. The composition check caught a missing module-local StorageService provider; it is now registered and resolves with the actual notebook controller/service. Four selected authenticated PostgreSQL workflows passed, including concurrent revision versus grading, notebook persistence, original family access and chat-storage regression. The notebook workflow passed again after adding the original homework-detail metadata check. All eight current browser workflows then passed with zero skips, failures or retries, and the enclosing harness verified persisted notebook marks, feedback and two attachments. API/web TypeScript, changed-screen lint and the API production build passed. Earlier development browser attempts timed out; one retained Next process had an `EPIPE` output error after its original tool session ended. Restarting the local server with file-redirected output produced the passing eight-test run.

## Advanced library continuation

**School → Library** now contains the catalog, physical copies/barcodes, book loans, reservation queue, fines/receipts and loan/fine policy. **Student → My library** shows that student's loans, renewals, reservation/cancellation and receipts. The guided school/student workflow opens the same circulation screen. Existing resources still link to the dedicated student library.

Every copy has a school-unique accession and barcode. Labels render printable Code 128 symbols using [JsBarcode](https://github.com/lindell/JsBarcode); the issue form accepts a barcode typed or entered by a keyboard-style scanner. Staff can relabel available copies, add physical copies and withdraw available copies. Existing catalog quantity edits add or withdraw actual copies and cannot remove a loaned, held or lost copy. Original issue/return endpoints use the same circulation service, so old screens cannot bypass copy state or reservations.

Reservations allocate available copies in creation order. Unavailable titles queue requests; returning or adding a copy makes the next reservation ready. Ready holds have a collection deadline, and expired holds are released/reassigned when the library is opened or a circulation action runs. Issue checks hold ownership, and fulfilling/cancelling a reservation is persisted. Renewals reject stale versions, overdue/returned loans, exhausted limits and another student's active reservation. Student ownership and tenant checks apply independently of the UI.

The school sets daily fines, grace days, a cap, loan/renewal periods, maximum renewals and hold duration. The initial daily fine is zero. Each loan snapshots its fine policy so later rate changes do not rewrite existing charges. Overdue days use Asia/Kolkata calendar dates; the due day is free. Fine estimates update from saved dates, and return finalizes the amount. Staff can collect full or partial confirmed cash/UPI/bank payments, print a saved numbered receipt and reopen it from the student/staff loan history. Collection and its balanced cash/bank-to-library-income journal commit together. Retry keys prevent duplicate collection; confirmed payment references are unique per school/method. UPI/bank entry records money already received and does not initiate a provider transfer.

Deploy migrations `20261202030000_library_circulation` and `20261202040000_library_payment_reference`, regenerate Prisma and deploy API/web together. The first migration creates physical copies and links existing active/lost loans while reconciling stock; returned history and existing fine amounts remain saved. New tenant-filter registrations cover all library tables. A rollback-only migration fixture verified active/lost-copy preservation on inconsistent legacy quantity. Physical label printing/scanner acceptance and actual bank/UPI settlement remain environment checks.

Continuation verification: all nine current browser → API → PostgreSQL workflows passed in one final run, with zero skips, failures or retries; the enclosing database harness verified the saved circulation, fine receipt and notebook postconditions. The dedicated library fixture UI suite passed at 320, 390, 768 and 1440 px, including completed Code 128 print windows and paise-preserving receipts. The guided workflow suite passed all ten checks, and the student navigation check passed with the dedicated **My library** destination. Workflow coverage now passes 2,814 assertions across 42 role/programme combinations and 111 workspaces; authorization policy passes 816 assertions. Five focused API suites passed 60 tests. Full replay of all 31 migrations on a fresh disposable database preserved the seeded legacy active/lost loans and returned fine history. Earlier development browser failures exposed print-window loading and mobile grid overflow; both were corrected before the final passing run. These scoped checks do not claim a fresh execution of every project UI suite.

The final two selected library HTTP/PostgreSQL tests passed again after allowing catalog edits at zero copies. They cover concurrent issues/repeated returns, FIFO holds, ownership/tenant denial, renewal limits, partial/duplicate collection, balanced journals and closed-accounting-period rollback. The refreshed interface fixture suite passed all 15 checks after correcting its unsubmitted-assignment fixture; changed-screen lint, Prisma generation, the database package build, API TypeScript and the API production build passed. The library UI suite is included in the runner's current 33 scopes; this continuation reran the affected scopes rather than all 33.

The final optimized web production build passed TypeScript and generated all 159 pages. The nine-workflow browser run used the development server before this production build; it is separate evidence, not a claim that the new build was rerun through every browser suite. Temporary local test web/API/PostgreSQL services were stopped, and generated Next type/config changes were restored.

## Repeat the checks

Use a migrated disposable database whose name ends in `_test` or `_qa`. Configure `API_URL=http://127.0.0.1:15439` before building the web app. Start the completed web build on a local port, then run these commands sequentially from the repository root:

```powershell
$env:UI_BASE_URL = 'http://127.0.0.1:3194'
$env:UI_PROXY_BACKEND_PORT = '15439'
pnpm.cmd test:workflow:coverage
node scripts/test-workspace-access.mjs --policy-only
pnpm.cmd test:ui:library
pnpm.cmd test:ui:all

# Set SCHOOL_TEST_DATABASE_URL to the disposable database first.
$env:SCHOOL_UI_BASE_URL = $env:UI_BASE_URL
pnpm.cmd test:e2e
pnpm.cmd test:db:school
```

The proxy fixture and the real school E2E harness both use backend port 15439; run them sequentially. `UI_SUITES` selects comma-separated runner suite names. The additional guided modes are `finance-flow-ui` and `hrms-flow-ui`. See [the E2E setup](../tests/e2e/README.md) for the web server and database requirements, and [deployment acceptance](DEPLOYMENT_ACCEPTANCE.md) for hosted/provider acceptance that remains separate.
