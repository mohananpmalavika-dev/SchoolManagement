import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const validDatabase = 'postgresql://fixture@127.0.0.1/disposable_test';
const run = (settings, args = []) => {
  const env = { ...process.env };
  for (const key of ['SCHOOL_TEST_DATABASE_URL', 'LIVE_UI_BASE_URL', 'UI_BASE_URL', 'LIVE_UI_BUILD_DIR']) delete env[key];
  return spawnSync(process.execPath, ['scripts/test-live-collaboration.mjs', ...args], {
    cwd, env: { ...env, ...settings }, encoding: 'utf8', timeout: 60000,
  });
};

test('live runner rejects missing/unsafe database and browser inputs before starting tests', () => {
  for (const value of ['', 'postgresql://localhost/school', 'https://localhost/disposable_test']) {
    const result = run({ SCHOOL_TEST_DATABASE_URL: value });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /disposable PostgreSQL/);
  }
  for (const value of ['', 'undefined', 'https://remote.example.test', 'http://user:secret@localhost/', 'http://localhost/school']) {
    const result = run({ SCHOOL_TEST_DATABASE_URL: validDatabase, LIVE_UI_BASE_URL: value });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /loopback web origin/);
  }
});

test('static build mode works without a browser URL and forwards Jest arguments', () => {
  const result = run({ SCHOOL_TEST_DATABASE_URL: validDatabase, LIVE_UI_BUILD_DIR: '.next-fixture' }, ['--listTests']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /live-collaboration\.integration\.spec\.ts/);
  assert.doesNotMatch(result.stderr, /Invalid URL|Can't reach database/);
});
