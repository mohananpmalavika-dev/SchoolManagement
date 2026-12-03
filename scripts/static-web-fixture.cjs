// Read-only Playwright fixture for prerendered production pages. No web listener
// is started. API routes remain owned by the authenticated database test.
const { readFile, realpath } = require('node:fs/promises');
const path = require('node:path');

const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.rsc': 'text/x-component', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp',
};

function within(root, relative) {
  if (relative.includes('\\') || relative.includes('\0') || relative.split('/').includes('..'))
    throw new Error('Unsafe static fixture path');
  const target = path.resolve(root, relative);
  if (!target.startsWith(root + path.sep)) throw new Error('Unsafe static fixture path');
  return target;
}

async function staticResponse({ buildDir, publicDir }, rawUrl, method = 'GET') {
  const url = new URL(rawUrl);
  const pathname = decodeURIComponent(url.pathname);
  if (pathname.startsWith('/api/')) return null;
  if (!['GET', 'HEAD'].includes(method)) return { status: 405, body: '' };
  let root, relative;
  if (pathname.startsWith('/_next/static/')) {
    root = path.resolve(buildDir, 'static');
    relative = pathname.slice('/_next/static/'.length);
  } else {
    // Public images need no optimizer for a read-only browser fixture.
    const asset = pathname === '/_next/image' ? url.searchParams.get('url') : pathname;
    if (!asset || !asset.startsWith('/') || asset.startsWith('//'))
      return { status: 404, body: '' };
    if (path.extname(asset)) {
      root = path.resolve(publicDir);
      relative = asset.slice(1);
    } else {
      root = path.resolve(buildDir, 'server/app');
      relative = (pathname.replace(/^\/+|\/+$/g, '') || 'index') +
        (url.searchParams.has('_rsc') ? '.rsc' : '.html');
    }
  }
  try {
    const target = within(root, relative);
    // A symlink inside an asset directory must not expose files outside it.
    const [actualRoot, actualTarget] = await Promise.all([realpath(root), realpath(target)]);
    if (!actualTarget.startsWith(actualRoot + path.sep)) throw new Error('Unsafe static fixture link');
    return {
      status: 200,
      contentType: contentTypes[path.extname(target)] || 'application/octet-stream',
      headers: { 'Cache-Control': 'no-store' },
      body: method === 'HEAD' ? '' : await readFile(actualTarget),
    };
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return { status: 404, body: '' };
    throw error;
  }
}

async function installStaticWebFixture(context, options) {
  const origin = new URL(options.origin);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname) ||
      origin.protocol !== 'http:' || origin.pathname !== '/' || origin.search ||
      origin.hash || origin.username || origin.password)
    throw new Error('Static browser fixtures require a loopback HTTP origin');
  await readFile(path.join(options.buildDir, 'BUILD_ID'));
  await context.route(origin.origin + '/**', async route => {
    try {
      const response = await staticResponse(options, route.request().url(), route.request().method());
      if (response) await route.fulfill(response);
      else await route.fallback();
    } catch {
      // Closing a context can cancel a fulfill/fallback that already handled
      // its route. Do not turn that teardown race into an unhandled rejection.
      await route.abort('blockedbyclient').catch(() => undefined);
    }
  });
}

module.exports = { staticResponse, installStaticWebFixture };
