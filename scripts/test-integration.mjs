import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// Never let the integration command succeed by skipping unconfigured databases.
const env = { ...process.env };
for (const name of ['SCHOOL_TEST_DATABASE_URL', 'PRESCHOOL_TEST_DATABASE_URL', 'COMPLIANCE_TEST_DATABASE_URL']) {
  env[name] ||= env.SCHOOL_TEST_DATABASE_URL;
  let valid = false;
  try {
    const url = new URL(env[name]);
    valid = ['postgresql:', 'postgres:'].includes(url.protocol) && /(_test|_qa)$/.test(url.pathname.slice(1));
  } catch {}
  if (!valid) throw new Error(`Set ${name} (or SCHOOL_TEST_DATABASE_URL) to a migrated disposable PostgreSQL _test/_qa database.`);
}
const api = new URL('../apps/api/', import.meta.url);
const require = createRequire(new URL('package.json', api));
const child = spawn(process.execPath, [
  require.resolve('jest/bin/jest'), '--runInBand', '--testTimeout=30000',
  '--testPathPattern=\\.integration\\.spec\\.ts$', ...process.argv.slice(2),
], { cwd: fileURLToPath(api), env, stdio: 'inherit' });
child.once('error', error => { console.error(error.message); process.exitCode = 1; });
child.once('exit', code => { process.exitCode = code ?? 1; });
