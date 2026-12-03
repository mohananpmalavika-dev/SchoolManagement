// Optional bounded browser fixture for UI scripts that already mock their APIs.
// This reads an explicit completed build; it never starts a web server.
const path = require('node:path');
const { installStaticWebFixture } = require('./static-web-fixture.cjs');
const { chromium } = require('playwright');
const name = process.env.UI_STATIC_BUILD_DIR;
if (!name || !/^\.next[-\w]*$/.test(name)) throw new Error('UI_STATIC_BUILD_DIR must name a local .next build directory');
const web = path.resolve(__dirname, '../apps/web');
const options = {
  buildDir: path.join(web, name), publicDir: path.join(web, 'public'),
  origin: process.env.UI_BASE_URL || 'http://127.0.0.1:3198',
};
const launch = chromium.launch.bind(chromium);
chromium.launch = async (...args) => {
  const browser = await launch(...args);
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (contextOptions = {}) => {
    const context = await newContext({ ...contextOptions, serviceWorkers: 'block' });
    await installStaticWebFixture(context, options);
    return context;
  };
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...pageArgs) => {
    const page = await newPage(...pageArgs);
    await installStaticWebFixture(page.context(), options);
    return page;
  };
  return browser;
};
