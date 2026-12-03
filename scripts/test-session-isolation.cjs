const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const { createRequire } = require('node:module');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..');
const apiRequire = createRequire(path.join(root, 'apps/api/package.json'));
const webpack = createRequire(apiRequire.resolve('@nestjs/cli/package.json'))('webpack');
const mocks = path.join(root, 'tests/browser/session-isolation-mocks.ts');
const output = path.join(root, 'qa/session-isolation');

(async () => {
  await fs.mkdir(output, { recursive: true });
  await new Promise((resolve, reject) => webpack({
    mode: 'development', devtool: false, context: root,
    entry: path.join(root, 'tests/browser/session-isolation.tsx'),
    output: { path: output, filename: 'session.js' },
    plugins: [new webpack.DefinePlugin({ 'process.env.NEXT_PUBLIC_AUTH_STORAGE': JSON.stringify('cookie') })],
    resolve: {
      extensions: ['.tsx', '.ts', '.js'],
      modules: ['node_modules', path.join(root, 'apps/web/node_modules'), path.join(root, 'node_modules')],
      alias: {
        '@/lib/api-client$': mocks, 'next/navigation$': mocks,
        '@/lib/pwa$': mocks, '@/lib/push-notifications$': mocks,
        '@/lib/offline-queue$': mocks, './offline-queue$': mocks,
        '@': path.join(root, 'apps/web/src'),
      },
    },
    module: { rules: [{ test: /\.tsx?$/, exclude: /node_modules/,
      use: path.join(__dirname, 'test-react-loader.cjs') }] },
  }, (error, stats) => {
    if (error || stats.hasErrors()) reject(error || new Error(stats.toString({ all: false, errors: true })));
    else resolve();
  }));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('http://127.0.0.1:3199/**', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><div id="root"></div>',
    }));
    await page.goto('http://127.0.0.1:3199');
    await page.addScriptTag({ content: await fs.readFile(path.join(output, 'session.js'), 'utf8') });
    const user = id => ({ id, tenantId: 'school-' + id, role: 'PARENT', firstName: id, lastName: 'Test', email: id + '@example.test' });
    await page.waitForFunction(() => window.sessionFixture.requests.length === 1);
    await page.evaluate(account => window.sessionFixture.requests.shift()({ data: account }), user('a'));
    await page.waitForFunction(() => document.querySelector('#user').textContent === 'a');
    await page.evaluate(() => window.sessionFixture.setStudent('child-a'));
    await page.locator('#draft').fill('Private school A draft');
    await page.waitForFunction(() => document.querySelector('#student').textContent === 'child-a');

    // Keep A's profile request in flight while a new authenticated account enters.
    await page.evaluate(() => { void window.sessionFixture.auth.refreshUser(); });
    await page.evaluate(async account => {
      window.sessionFixture.nextUser = account;
      await window.sessionFixture.auth.login(account.email, 'fixture-password');
    }, user('b'));
    await page.waitForFunction(() => document.querySelector('#user').textContent === 'b');
    assert.equal(await page.locator('#student').textContent(), '');
    assert.equal(await page.locator('#draft').inputValue(), '');
    await page.evaluate(account => window.sessionFixture.requests.shift()({ data: account }), user('a'));
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
    assert.equal(await page.locator('#user').textContent(), 'b');
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('user')).id), 'b');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('school-child:school-a:a')), 'child-a');

    await page.evaluate(() => window.sessionFixture.setStudent('child-b'));
    await page.locator('#draft').fill('Private school B draft');
    await page.evaluate(() => { void window.sessionFixture.auth.refreshUser(); });
    await page.evaluate(() => window.sessionFixture.auth.logout());
    await page.waitForFunction(() => document.querySelector('#user').textContent === 'signed-out');
    await page.evaluate(account => window.sessionFixture.requests.shift()({ data: account }), user('b'));
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
    assert.equal(await page.locator('#user').textContent(), 'signed-out');
    assert.equal(await page.locator('#student').textContent(), '');
    assert.equal(await page.locator('#draft').inputValue(), '');
    assert.equal(await page.evaluate(() => localStorage.getItem('user')), null);
    assert.deepEqual(errors, []);
    await fs.writeFile(path.join(output, 'results.json'), JSON.stringify({
      passed: 10, checks: ['Account change resets private component state', 'Child choices remain account scoped',
        'Late profile responses cannot replace a newer login or restore a signed-out user'],
      evidence: 'Actual React provider/hook in Chromium; authentication transport is mocked.', errors,
    }, null, 2));
    console.log('PASS 10 React account/child/draft isolation assertions; no web listener started.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
