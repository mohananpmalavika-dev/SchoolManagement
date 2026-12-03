# Current Playwright verification

`pnpm test:e2e` runs sixteen current tests against a real local Next.js server and an authenticated Nest/PostgreSQL harness. It checks admission create/accept/reload, substitution save/reload, student check-in/closed-code rejection, teacher availability/family PTM/confirmation, transport passenger/trip completion, notebook photo/PDF submission through teacher review and marks/feedback, library copy labels/renewal/reservation/fine collection, and configured university rules through transfer approval, eligibility, document issuance, printing and revocation. Campus scenarios cover bulk directory import previews/errors/duplicates, visitor and family gate-pass approvals, clinic/medicine/vaccination/incident records, purchase approval/order/stock receipts, alumni reunion/donation receipts, and mess enrolment/consumption/billing/collections. It also checks authentication/tenant denial and retired preview contracts. The harness independently verifies PostgreSQL rows after the browser run.

Use a migrated disposable database ending in `_test` or `_qa`. Never supply a live school database. Apply all migrations and generate Prisma before running.

Start the local web server in a separate terminal:

```powershell
$env:API_URL = 'http://127.0.0.1:15439'
$env:NEXT_PUBLIC_API_URL = ''
# Optional: isolate Next build files from an existing server.
$env:WEB_BUILD_DIR = '.next-e2e'
pnpm --filter @krypton/web dev --port 3194
```

For production-build verification, use the same environment variables, build first, then start the standalone output instead:

```powershell
pnpm --filter @krypton/web build
Copy-Item apps/web/public apps/web/.next-e2e/standalone/apps/web -Recurse -Force
Copy-Item apps/web/.next-e2e/static apps/web/.next-e2e/standalone/apps/web/.next-e2e -Recurse -Force
$env:HOSTNAME = '127.0.0.1'
$env:PORT = '3194'
node apps/web/.next-e2e/standalone/apps/web/server.js
```

Open `/login` once and wait for it to load before starting the harness, particularly after a cold build.

The runner checks that the login page's JavaScript and CSS are available before creating test fixtures. Copy standalone assets before starting the server; restart it after replacing those assets. Set `SCHOOL_TEST_LOG_ERRORS=true` when diagnosing an unexpected API failure to include Nest error stacks in the harness output.

Then, from the repository root:

```powershell
$env:SCHOOL_TEST_DATABASE_URL = '<migrated disposable PostgreSQL URL ending in _test or _qa>'
$env:SCHOOL_UI_BASE_URL = 'http://localhost:3194'
pnpm test:e2e
pnpm test:e2e:report
```

The harness binds the test API to loopback port 15439, seeds isolated tenants/accounts/records and issues short-lived test JWTs. The browser uses the actual Next `/api/v1` rewrite. No browser API mock responses are used. Notebook bytes use an in-memory storage adapter and a loopback HTTP file server with expiring file links; the test opens the uploaded image and compares downloaded photo/PDF bytes. The session Redis and email adapters are also local test doubles. This run does not validate deployed S3 bucket privacy, Redis, real login/MFA/email delivery, provider payments or GPS devices. Those have separate verification requirements in [deployment acceptance](../../docs/DEPLOYMENT_ACCEPTANCE.md).

Options such as `pnpm test:e2e -- --grep transport` pass to Playwright, but the database postconditions require the full sixteen-test workflow run for a passing release gate. Use the complete command for acceptance. The wider `pnpm test:db:school` suite runs authenticated API/database security and concurrency checks independently; `node scripts/test-school-workflows.mjs --testNamePattern 'campus '` selects the campus API/database checks, including XLSX import and concurrent stock/billing/payment requests.

Current results: `test-results/current/.last-run.json`, `qa/e2e-current/results.json`, and `qa/e2e-current/report`. A failed browser run fails the enclosing database test. Stop your own web/database test services when finished; Next may regenerate its local type references for your chosen build directory.

The three October suites at this directory's root are historical and retained for diagnosis under `playwright.historical.config.ts`. They use obsolete endpoints, public privileged registration assumptions, fabricated classes and some assertion-free placeholders. Their original 34-failure artifact is not current verification and has not been deleted or marked passed. Current tests live in `current/` and are the default configuration. Do not run historical tests against a live environment.

## Read-only production-page fixtures

When a Next listener is unavailable, selected UI/API checks can read a completed production build through Playwright interception. This verifies the actual compiled screen and its authenticated API behavior but does not verify Next rewrites, HTTP response headers, server redirects or deployed HTTPS. It never substitutes for `pnpm test:e2e`.

```powershell
# Build first, using WEB_BUILD_DIR if desired.
$env:UI_STATIC_BUILD_DIR = '.next-e2e'
$env:UI_BASE_URL = 'http://127.0.0.1:3198'
$env:UI_SUITES = 'institution-ui,school-flow-ui,workflow-hub-ui'
pnpm.cmd test:ui:all

# These use real authenticated PostgreSQL APIs. Set the safe test database URLs first.
$env:COMPLIANCE_UI_BUILD_DIR = '.next-e2e'
pnpm.cmd test:db:compliance
$env:LIVE_UI_BUILD_DIR = '.next-e2e'
pnpm.cmd test:db:live
pnpm.cmd test:session:isolation
```

The static UI runner requires an explicit suite selection and refuses `api-proxy`, which needs a running Next server. It blocks service workers, reads only the selected build's static/server-page files and public assets, and retains each suite's existing API handling. Dynamic server-only pages require a real server. Reports identify static-build evidence separately.
