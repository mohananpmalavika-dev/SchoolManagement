const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const ts = require('typescript');
const axios = createRequire(path.resolve(__dirname, '../apps/web/package.json'))('axios');

function fixture({ mode, production = true, blocked = false, failRefresh = false, retryFails = false, wrapped = true } = {}) {
  const storage = new Map([['accessToken', 'old-access'], ['refreshToken', 'old-refresh']]);
  const redirects = [], refreshCalls = [], requests = [];
  let storageReads = 0;
  const window = {
    location: { pathname: '/school/dashboard', assign: url => redirects.push(url) },
    get localStorage() {
      storageReads++;
      if (blocked) throw new Error('Storage access denied');
      return {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      };
    },
  };
  const env = { NODE_ENV: production ? 'production' : 'development', NEXT_PUBLIC_AUTH_STORAGE: mode };
  function load(relativePath, imports = {}) {
    const source = fs.readFileSync(path.resolve(__dirname, '../apps/web/src/lib', relativePath), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true },
    });
    const module = { exports: {} };
    vm.runInNewContext(outputText, {
      module, exports: module.exports, require: name => {
        assert.ok(name in imports, `Unexpected import: ${name}`);
        return imports[name];
      },
      window, navigator: {}, process: { env },
    }, { filename: relativePath });
    return module.exports;
  }
  const offlineQueue = load('offline-queue.ts');
  const session = load('session.ts', { './offline-queue': offlineQueue });
  const { apiClient } = load('api-client.ts', {
    './session': session,
    './offline-queue': offlineQueue,
    axios: {
      create: options => axios.create(options),
      post: async (url, body, options) => {
        refreshCalls.push({ url, body, options });
        if (failRefresh) throw new Error('Refresh expired');
        const data = { accessToken: 'new-access', refreshToken: 'new-refresh' };
        return { data: wrapped ? { success: true, data } : data };
      },
    },
  });
  apiClient.defaults.adapter = async config => {
    requests.push({ ...config, headers: { ...config.headers } });
    if (!config._retry || retryFails) {
      throw new axios.AxiosError('Expired', 'ERR_BAD_REQUEST', config, undefined, {
        status: 401, data: { message: 'Expired' }, config, headers: {}, statusText: 'Unauthorized',
      });
    }
    return { status: 200, data: { success: true, data: { ok: true } }, config, headers: {}, statusText: 'OK' };
  };
  return { apiClient, session, storage, redirects, refreshCalls, requests, reads: () => storageReads };
}

(async () => {
  let checks = 0;
  for (const options of [
    {}, { mode: 'cookie', production: false }, { blocked: true },
  ]) {
    const f = fixture(options);
    const response = await f.apiClient.get('/auth/me');
    assert.equal(response.data.ok, true);
    assert.equal(f.refreshCalls.length, 1);
    assert.equal(f.refreshCalls[0].url, '/api/v1/auth/refresh');
    assert.equal(Object.keys(f.refreshCalls[0].body).length, 0);
    assert.equal(f.refreshCalls[0].options.withCredentials, true);
    assert.equal(f.reads(), 0, 'Cookie refresh must not access localStorage, even with stale tokens');
    assert.ok(f.requests.every(req => req.withCredentials && !req.headers.Authorization));
    assert.equal(f.redirects.length, 0);
    checks++;
  }

  for (const options of [{ mode: 'localStorage' }, { production: false, wrapped: false }]) {
    const f = fixture(options);
    await f.apiClient.get('/auth/me');
    assert.equal(f.refreshCalls[0].body.refreshToken, 'old-refresh');
    assert.equal(f.requests[0].headers.Authorization, 'Bearer old-access');
    assert.equal(f.requests[1].headers.Authorization, 'Bearer new-access');
    assert.equal(f.storage.get('accessToken'), 'new-access');
    assert.equal(f.storage.get('refreshToken'), 'new-refresh');
    checks++;
  }

  const concurrent = fixture();
  await Promise.all([concurrent.apiClient.get('/auth/me'), concurrent.apiClient.get('/workspace/children')]);
  assert.equal(concurrent.refreshCalls.length, 1, 'Concurrent 401s must share one refresh');
  assert.equal(concurrent.requests.length, 4);
  checks++;

  for (const url of ['/auth/login', '/auth/refresh', '/auth/mfa/verify-login', '/auth/password-reset/request']) {
    const f = fixture();
    await assert.rejects(f.apiClient.post(url, {}));
    assert.equal(f.refreshCalls.length, 0, `${url} must not trigger automatic refresh`);
    checks++;
  }

  for (const blocked of [false, true]) {
    const f = fixture({ blocked, failRefresh: true });
    await assert.rejects(f.apiClient.get('/auth/me'));
    assert.equal(f.refreshCalls.length, 1);
    assert.equal(f.redirects[0], '/login');
    if (!blocked) assert.equal(f.storage.size, 0);
    checks++;
  }

  const invalid = fixture({ retryFails: true });
  await assert.rejects(invalid.apiClient.get('/auth/me'));
  assert.equal(invalid.refreshCalls.length, 1, 'A retried 401 must not loop');
  checks++;

  const unavailable = fixture({ blocked: true });
  assert.doesNotThrow(() => unavailable.session.writeSessionItem('user', '{}'));
  assert.doesNotThrow(() => unavailable.session.clearSession());
  assert.equal(unavailable.session.readSessionItem('user'), null);
  checks++;
  console.log(`Passed ${checks} auth refresh checks (isolated Axios adapter; no live server required).`);
})().catch(error => { console.error(error); process.exitCode = 1; });
