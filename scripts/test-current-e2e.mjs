import { spawn } from 'node:child_process';

const database = process.env.SCHOOL_TEST_DATABASE_URL;
if (!database || !/(_test|_qa)$/.test(new URL(database).pathname.slice(1)))
  throw new Error(
    'Set SCHOOL_TEST_DATABASE_URL to a migrated disposable _test/_qa database. Never use a live school database.'
  );
const web = new URL(process.env.SCHOOL_UI_BASE_URL || 'http://localhost:3194');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(web.hostname))
  throw new Error(
    'The current browser harness requires a local web server with API_URL=http://127.0.0.1:15439'
  );
try {
  const response = await fetch(new URL('/login', web), { signal: AbortSignal.timeout(15000), redirect: 'error' });
  await response.body?.cancel();
  if (!response.ok) throw new Error();
} catch {
  throw new Error('Start the local Next web server with API_URL=http://127.0.0.1:15439 before running test:e2e. See tests/e2e/README.md.');
}
const child = spawn(
  process.execPath,
  ['scripts/test-school-workflows.mjs', '--testNamePattern', 'runs current Playwright'],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      RUN_CURRENT_E2E: 'true',
      SCHOOL_UI_BASE_URL: web.origin,
      SCHOOL_E2E_ARGS: JSON.stringify(process.argv.slice(2)),
    },
  }
);
child.once('error', (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.once('exit', (code) => {
  process.exitCode = code ?? 1;
});
