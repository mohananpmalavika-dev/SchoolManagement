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

## Repeat the checks

Use a migrated disposable database whose name ends in `_test` or `_qa`. Configure `API_URL=http://127.0.0.1:15439` before building the web app. Start the completed web build on a local port, then run these commands sequentially from the repository root:

```powershell
$env:UI_BASE_URL = 'http://127.0.0.1:3194'
$env:UI_PROXY_BACKEND_PORT = '15439'
pnpm.cmd test:workflow:coverage
node scripts/test-workspace-access.mjs --policy-only
pnpm.cmd test:ui:all

# Set SCHOOL_TEST_DATABASE_URL to the disposable database first.
$env:SCHOOL_UI_BASE_URL = $env:UI_BASE_URL
pnpm.cmd test:e2e
pnpm.cmd test:db:school
```

The proxy fixture and the real school E2E harness both use backend port 15439; run them sequentially. `UI_SUITES` selects comma-separated runner suite names. The additional guided modes are `finance-flow-ui` and `hrms-flow-ui`. See [the E2E setup](../tests/e2e/README.md) for the web server and database requirements, and [deployment acceptance](DEPLOYMENT_ACCEPTANCE.md) for hosted/provider acceptance that remains separate.
