const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../apps/web/src/lib/offline-queue.ts'), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 } }).outputText;
const script = `(() => { const exports = {}; ${compiled}\nwindow.queue = exports; })();`;

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.route('https://offline.test/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body>Offline queue test</body></html>' }));
  try {
    const page = await context.newPage(); await page.goto('https://offline.test/'); await page.addScriptTag({ content: script });
    const checks = await page.evaluate(async () => {
      const q = window.queue, checks = [];
      const user = { id: 'teacher-a', tenantId: 'school-a', role: 'TEACHER' };
      const body = { classId: 'class-a', date: '2026-11-25', expectedVersions: { 'student-a': null }, records: [{ studentId: 'student-a', status: 'PRESENT' }] };
      const ensure = (value, message) => { if (!value) throw new Error(message); };
      ensure(await q.prepareQueuedWrite('/workspace/register', 'post', body) === null, 'No queue identity may be inferred from localStorage');
      q.setQueueIdentity(user);
      for (const url of ['/workspace/pay', '/auth/login', '/payments-gateway/capture', '/operations/admissions/id/admit']) ensure(await q.prepareQueuedWrite(url, 'post', { password: 'not-stored' }) === null, 'Unsupported actions must not queue');
      ensure(await q.prepareQueuedWrite('/workspace/register', 'post', { records: [] }) === null, 'Academic writes need baseline versions');
      const first = await q.prepareQueuedWrite('/workspace/register', 'post', body);
      ensure(first && first.status === 'sending', 'Persist before attempting the request');
      await q.writeFailed(first);
      const duplicate = await q.prepareQueuedWrite('/workspace/register', 'post', body);
      ensure(duplicate.id === first.id, 'Repeated Save must reuse the same command ID');
      ensure((await q.listQueuedWrites(user)).length === 1, 'Do not duplicate pending writes');
      ensure(!JSON.stringify(first).includes('Bearer') && !JSON.stringify(first).includes('accessToken'), 'Never persist credentials');
      checks.push('Eligible authenticated writes persist before dispatch and repeated Save reuses one command');
      q.setQueueIdentity({ ...user, id: 'teacher-b' });
      ensure((await q.listQueuedWrites({ ...user, id: 'teacher-b' })).length === 0, 'Account partition');
      let sent = 0; await q.replayQueuedWrites({ ...user, id: 'teacher-b' }, async () => { sent++; });
      ensure(sent === 0, 'Other accounts must never replay these writes');
      ensure((await q.listQueuedWrites({ ...user, tenantId: 'school-b' })).length === 0, 'Tenant partition');
      checks.push('Account and tenant switches cannot read or replay another queue');
      q.setQueueIdentity(user);
      await q.replayQueuedWrites(user, async row => { ensure(q.offlineHeaders(row)['X-Offline-User-ID'] === user.id, 'Replay identity header'); sent++; });
      ensure(sent === 1 && !(await q.listQueuedWrites(user)).length, 'Success removes the confirmed write');
      checks.push('Successful reconciliation removes only confirmed writes');
      for (const url of ['/workspace/gradebook', '/workspace/payments', '/operations/admissions']) {
        const data = url.endsWith('gradebook') ? { expectedVersions: {}, records: [] } : { data: { reference: 'saved-' + url } };
        const row = await q.prepareQueuedWrite(url, 'post', data); ensure(row, 'Workflow support: ' + url); await q.writeFailed(row);
      }
      await q.replayQueuedWrites(user, async () => { throw { response: { status: 409, data: { message: 'Changed elsewhere' } } }; });
      ensure((await q.listQueuedWrites(user)).every(row => row.status === 'review'), 'Conflicts are held for review');
      let retries = 0; await q.replayQueuedWrites(user, async () => { retries++; }); ensure(retries === 0, 'Conflicts must not loop');
      let blocked = false;
      try { await q.prepareQueuedWrite('/operations/admissions', 'post', { data: { reference: 'saved-/operations/admissions' } }); }
      catch (error) { blocked = /already awaiting review/.test(error.message); }
      ensure(blocked, 'An online Save must not bypass review by falling back to an untracked request');
      for (const row of await q.listQueuedWrites(user)) await q.removeQueuedWrite(row.id);
      checks.push('Marks, manual fees and admission applications queue; conflicts stop automatic replay');
      const expired = await q.prepareQueuedWrite('/operations/admissions', 'post', { data: { firstName: 'Old' } });
      await q.putQueuedWrite({ ...expired, status: 'pending', createdAt: Date.now() - 8 * 86400000 });
      await q.replayQueuedWrites(user, async () => { throw new Error('Expired write replayed'); });
      ensure((await q.listQueuedWrites(user))[0].status === 'review', 'Expired writes need review');
      await q.removeQueuedWrite(expired.id);
      checks.push('Writes older than seven days require review');
      const recover = await q.prepareQueuedWrite('/operations/admissions', 'post', { data: { firstName: 'Recover' } });
      await q.putQueuedWrite({ ...recover, status: 'sending', updatedAt: Date.now() - 120000 });
      checks.push('Prepared interrupted write for reload recovery');
      return checks;
    });
    await page.reload(); await page.addScriptTag({ content: script });
    const recovered = await page.evaluate(async () => {
      const user = { id: 'teacher-a', tenantId: 'school-a', role: 'TEACHER' }, q = window.queue;
      if (q.getQueueIdentity()) throw new Error('Reload must require a freshly authenticated identity');
      q.setQueueIdentity(user); let count = 0;
      await q.replayQueuedWrites(user, async () => { count++; });
      return { count, remaining: (await q.listQueuedWrites(user)).length };
    });
    assert.deepEqual(recovered, { count: 1, remaining: 0 });
    checks.push('Reload recovers interrupted writes only after identity is established again');
    const results = await page.evaluate(async () => {
      const q = window.queue, user = q.getQueueIdentity();
      const row = await q.prepareQueuedWrite('/workspace/payments', 'post', { data: { reference: 'network-test' } });
      await q.writeFailed(row); let calls = 0;
      await q.replayQueuedWrites(user, async () => { calls++; throw new Error('Offline'); });
      const remaining = await q.listQueuedWrites(user);
      return { calls, status: remaining[0].status };
    });
    assert.deepEqual(results, { calls: 1, status: 'pending' });
    checks.push('Network failure retains the write for authenticated retry');
    const other = await context.newPage(); await other.goto('https://offline.test/'); await other.addScriptTag({ content: script });
    const concurrentPreparations = await Promise.all([page, other].map(tab => tab.evaluate(async () => {
      const q = window.queue;
      q.setQueueIdentity({ id: 'teacher-a', tenantId: 'school-a', role: 'TEACHER' });
      return Promise.all(Array.from({ length: 10 }, async () => (await q.prepareQueuedWrite('/operations/admissions', 'post', { data: { firstName: 'Concurrent save' } })).id));
    })));
    assert.equal(new Set(concurrentPreparations.flat()).size, 1, 'Concurrent Save across tabs must reserve one command ID');
    await page.evaluate(async id => { await window.queue.removeQueuedWrite(id); }, concurrentPreparations[0][0]);
    checks.push('Concurrent queue creation across tabs reuses one durable command ID');
    await page.evaluate(async () => {
      const q = window.queue; window.replaying = q.replayQueuedWrites(q.getQueueIdentity(), () => new Promise(resolve => { window.release = resolve; }));
    });
    await page.waitForFunction(() => !!window.release);
    const duplicateSends = await other.evaluate(async () => {
      const q = window.queue, user = { id: 'teacher-a', tenantId: 'school-a', role: 'TEACHER' }; q.setQueueIdentity(user); let sends = 0;
      await q.replayQueuedWrites(user, async () => { sends++; }); return sends;
    });
    assert.equal(duplicateSends, 0);
    await page.evaluate(async () => { window.release(); await window.replaying; });
    checks.push('IndexedDB claims prevent simultaneous tab replay');
    const axiosDirectory = path.dirname(require.resolve('axios/package.json', { paths: [path.join(__dirname, '../apps/web')] }));
    await page.addScriptTag({ path: path.join(axiosDirectory, 'dist/axios.min.js') });
    for (const [name, filename] of [['session', 'session.ts'], ['client', 'api-client.ts']]) {
      const source = fs.readFileSync(path.join(__dirname, '../apps/web/src/lib', filename), 'utf8');
      const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText;
      await page.evaluate(({ name, code }) => {
        window.modules ||= { './offline-queue': window.queue, axios: window.axios };
        const exports = {};
        new Function('exports', 'require', 'process', code)(exports, key => window.modules[key], { env: { NODE_ENV: 'production' } });
        window.modules[name === 'session' ? './session' : './api-client'] = exports;
      }, { name, code });
    }
    await context.setOffline(true);
    const offlineSave = await page.evaluate(async () => {
      const user = { id: 'teacher-a', tenantId: 'school-a', role: 'TEACHER' }; window.queue.setQueueIdentity(user);
      try { await window.modules['./api-client'].apiClient.post('/workspace/register', { classId: 'class-a', date: '2026-11-25', expectedVersions: { 'student-a': null }, records: [{ studentId: 'student-a', status: 'PRESENT' }] }); }
      catch (error) { return { queued: error.queued, rows: (await window.queue.listQueuedWrites(user)).length }; }
      throw new Error('Offline save incorrectly claimed server success');
    });
    assert.deepEqual(offlineSave, { queued: true, rows: 1 });
    await context.setOffline(false);
    const requests = [];
    await page.route('**/api/v1/workspace/register', route => {
      requests.push(route.request().headers());
      return route.fulfill({ json: { success: true, data: { saved: 1 } } });
    });
    const remaining = await page.evaluate(async () => {
      const q = window.queue, api = window.modules['./api-client'].apiClient, user = q.getQueueIdentity();
      await q.replayQueuedWrites(user, async row => { await api.post(row.path, JSON.parse(row.body), { headers: q.offlineHeaders(row) }); });
      return (await q.listQueuedWrites(user)).length;
    });
    assert.equal(remaining, 0); assert.equal(requests.length, 1);
    assert.equal(requests[0]['x-offline-user-id'], 'teacher-a');
    assert.equal(requests[0]['x-offline-tenant-id'], 'school-a');
    assert.ok(requests[0]['x-offline-command-id']);
    checks.push('Actual Axios client saves immediately while offline and replays the same bound command after reconnect');
    console.log(JSON.stringify({ checks, persistence: 'Real Chromium IndexedDB; no live API or external providers contacted' }, null, 2));
  } finally { await context.close(); await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
