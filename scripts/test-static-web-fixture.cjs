const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, writeFile, rm } = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { staticResponse, installStaticWebFixture } = require('./static-web-fixture.cjs');

test('static browser fixture reads production HTML/assets, retains API interception and rejects unsafe reads', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'krypton-static-'));
  const options = { buildDir: path.join(root, 'build'), publicDir: path.join(root, 'public') };
  try {
    await mkdir(path.join(options.buildDir, 'server/app/school'), { recursive: true });
    await mkdir(path.join(options.buildDir, 'static/chunks'), { recursive: true });
    await mkdir(options.publicDir);
    await writeFile(path.join(options.buildDir, 'BUILD_ID'), 'fixture-build');
    await writeFile(path.join(options.buildDir, 'server/app/school/compliance.html'), '<h1>Compliance</h1>');
    await writeFile(path.join(options.buildDir, 'static/chunks/app.js'), 'window.app = true;');
    await writeFile(path.join(options.publicDir, 'icon.png'), 'fixture-image');
    const get = url => staticResponse(options, 'http://127.0.0.1:3198' + url);
    assert.match((await get('/school/compliance')).body.toString(), /Compliance/);
    assert.equal((await get('/_next/static/chunks/app.js')).contentType, 'text/javascript; charset=utf-8');
    assert.equal((await get('/_next/image?url=%2Ficon.png&w=64')).body.toString(), 'fixture-image');
    assert.equal(await get('/api/v1/auth/me'), null);
    assert.equal(await staticResponse(options, 'http://localhost/api/v1/auth/login', 'POST'), null);
    assert.equal((await get('/school/missing')).status, 404);
    assert.equal((await staticResponse(options, 'http://localhost/school/compliance', 'POST')).status, 405);
    assert.equal((await staticResponse(options, 'http://localhost/school/compliance', 'HEAD')).body, '');
    await assert.rejects(get('/_next/static/%2e%2e%2fBUILD_ID'), /Unsafe/);
    await assert.rejects(get('/_next/static/%5cBUILD_ID'), /Unsafe/);
    await assert.rejects(installStaticWebFixture({}, { ...options, origin: 'https://school.example.test' }), /loopback/);
    const calls = [];
    await installStaticWebFixture({ route: async (...args) => calls.push(args) }, { ...options, origin: 'http://127.0.0.1:3198' });
    assert.equal(calls[0][0], 'http://127.0.0.1:3198/**');
    // A context can close after fulfillment started; aborting an already
    // handled route must not reject a completed browser suite.
    await assert.doesNotReject(calls[0][1]({
      request: () => ({ url: () => 'http://127.0.0.1:3198/school/compliance', method: () => 'GET' }),
      fulfill: async () => { throw new Error('Target context closed'); },
      abort: async () => { throw new Error('Route is already handled'); },
    }));
  } finally {
    // Only this test-created absolute temporary directory is removed.
    assert.ok(root.startsWith(path.join(os.tmpdir(), 'krypton-static-')));
    await rm(root, { recursive: true, force: true });
  }
});
