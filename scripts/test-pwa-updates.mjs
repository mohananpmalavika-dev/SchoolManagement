import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { chromium } from 'playwright';

const worker = await readFile(new URL('../apps/web/public/sw.js', import.meta.url), 'utf8');
const library = ts.transpileModule(await readFile(new URL('../apps/web/src/lib/pwa.ts', import.meta.url), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText;
let version = 1;
const server = createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.url === '/sw.js') {
    res.setHeader('Content-Type', 'text/javascript');
    res.end(worker + `\n// test deployment ${version}`);
  } else {
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><input id="draft" value=""><p>Isolated PWA lifecycle test</p>');
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  const origin = `http://127.0.0.1:${server.address().port}`;
  await page.goto(origin);
  await page.addScriptTag({ content: `(() => { const exports = {}; ${library}\nwindow.pwa = exports; })();` });
  assert.equal(await page.evaluate(async () => {
    let intervals = 0;
    const original = window.setInterval;
    window.setInterval = (...args) => { intervals++; return original(...args); };
    const registrations = await Promise.all([window.pwa.registerServiceWorker(), window.pwa.registerServiceWorker(), window.pwa.registerServiceWorker()]);
    window.setInterval = original;
    await navigator.serviceWorker.ready;
    return intervals === 1 && registrations.every(registration => registration === registrations[0]);
  }), true, 'Shell components must share a registration and update timer');
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.locator('#draft').fill('Unsubmitted school form');
  let navigations = 0;
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++; });
  version++;
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
  // An asynchronous waitForFunction predicate is a truthy Promise even when
  // its resolved value is false. Require the actual waiting worker instead.
  const waitingDeadline = Date.now() + 30000;
  let waiting = false;
  while (Date.now() < waitingDeadline) {
    waiting = await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
    if (waiting) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.equal(waiting, true, 'The replacement worker must be waiting before update consent');
  assert.equal(navigations, 0);
  assert.equal(await page.locator('#draft').inputValue(), 'Unsubmitted school form');
  assert.equal(await page.evaluate(async () => {
    await window.pwa.activateServiceWorkerUpdate();
    return !(await navigator.serviceWorker.getRegistration()).waiting;
  }), true, 'Explicit update action must activate the waiting version');
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  assert.equal(navigations, 0, 'The shared registration utility must never reload a form automatically');
  assert.equal(await page.locator('#draft').inputValue(), 'Unsubmitted school form');
  assert.equal(await page.evaluate(() => window.pwa.unregisterServiceWorker()), true);
  console.log('PASS PWA registration is shared; updates wait, preserve unsaved forms and activate only on explicit acceptance.');
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
}
