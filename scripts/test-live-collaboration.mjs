import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
let database;
try { database = new URL(process.env.SCHOOL_TEST_DATABASE_URL); } catch {}
if (!database || !['postgresql:', 'postgres:'].includes(database.protocol) ||
    !/(_test|_qa)$/.test(database.pathname.slice(1)))
  throw new Error('Set SCHOOL_TEST_DATABASE_URL to a migrated disposable PostgreSQL _test or _qa database.');
const origin = process.env.LIVE_UI_BASE_URL || process.env.UI_BASE_URL ||
  (process.env.LIVE_UI_BUILD_DIR ? 'http://127.0.0.1:3198' : '');
let web;
try { web = new URL(origin); } catch {}
if (!web || !['127.0.0.1', 'localhost', '[::1]'].includes(web.hostname) ||
    !['http:', 'https:'].includes(web.protocol) || web.username || web.password ||
    web.pathname !== '/' || web.search || web.hash)
  throw new Error('Set LIVE_UI_BASE_URL to a loopback web origin or LIVE_UI_BUILD_DIR to a completed local build.');
const env = { ...process.env, LIVE_UI_BASE_URL: web.origin };
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const child = spawn(
  process.execPath,
  [
    require.resolve('jest/bin/jest'),
    '--runInBand',
    'live-collaboration.integration.spec',
    '--detectOpenHandles',
    ...process.argv.slice(2),
  ],
  {
    cwd: fileURLToPath(new URL('../apps/api/', import.meta.url)),
    stdio: 'inherit',
    env,
  }
);
child.once('error', error => { console.error(error.message); process.exitCode = 1; });
child.once('exit', code => { process.exitCode = code ?? 1; });
