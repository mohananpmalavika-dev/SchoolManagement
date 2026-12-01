import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const base = process.env.UI_BASE_URL || 'http://localhost:3112';
const output = new URL('../qa/multibrand/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [], checks = [];
const preferences = { Krypton: 'krypton', Aster: 'aster', Verdant: 'verdant', Sol: 'sol' };
const overview = { students: 1248, staff: 86, classes: 6, balance: 24800000, examinations: 8, schools: 14, subscriptions: 12, attendanceTotal: 1170, attendanceRate: 96, weekly: [], events: [], activities: [], recentSchools: [] };

async function open(role, path, authenticated = true) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, serviceWorkers: 'block' });
  const user = { id: 'brand-qa', tenantId: 'brand-school', firstName: 'Amara', lastName: 'Mwangi', role, email: 'qa@example.test' };
  await context.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '/api');
    const ok = data => route.fulfill({ json: { success: true, data } });
    if (path === '/api/auth/me') return authenticated ? ok(user) : route.fulfill({ status: 401, json: { message: 'Sign in required' } });
    if (path === '/api/preschool/navigation') return ok({ programme: 'STANDARD' });
    if (path.endsWith('/overview')) return ok(overview);
    if (path === '/api/workspace/children') return ok([]);
    if (path === '/api/students/me') return ok({ firstName: 'Amara', lastName: 'Mwangi', class: { name: 'Grade 5' }, school: 'QA school' });
    if (path === '/api/students/me/dashboard') return ok({ attendance: { attendanceRate: 96, totalDays: 100 }, todaySchedule: [], pendingAssignments: [], recentGrades: [], announcements: [] });
    if (path === '/api/auth/mfa/status') return ok({ enabled: false, required: false });
    if (path === '/api/teacher-ai/options') return ok({ classes: [], terms: [], status: { configured: false } });
    if (path === '/api/teacher-ai/at-risk') return ok({ students: [], summary: { highRisk: 0, incompleteData: 0 } });
    return ok([]);
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base + path, { timeout: 120000 });
  await page.getByRole('button', { name: 'Choose brand appearance', exact: true }).waitFor();
  return { context, page };
}

async function choose(page, name) {
  await page.getByRole('button', { name: 'Choose brand appearance', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Brand appearance', exact: true });
  await dialog.getByRole('button', { name: new RegExp('^' + name) }).click();
  await assert.doesNotReject(() => page.locator(`.brand-experience[data-brand="${preferences[name]}"]`).waitFor());
  assert.equal(await dialog.isVisible(), false);
}

async function noOverflow(page, label) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, label + ' should fit viewport');
}

try {
  const { context, page } = await open('SCHOOL_ADMIN', '/school/dashboard');
  await page.getByRole('heading', { name: 'School overview', exact: true }).waitFor();
  for (const [name, id] of Object.entries(preferences)) {
    await choose(page, name);
    assert.equal(await page.evaluate(() => localStorage.getItem('krypton:visual-brand')), id);
    assert.equal(await page.locator('.sidebar .brand').innerText(), name + '\nEDUCATION OS');
    const accent = await page.locator('.workspace').evaluate(element => getComputedStyle(element).getPropertyValue('--accent').trim());
    const buttonColor = await page.locator('.nav-link.active').evaluate(element => getComputedStyle(element).backgroundColor);
    assert.ok(accent.startsWith('#'));
    assert.ok(buttonColor.startsWith('rgb('));
    await noOverflow(page, name + ' desktop');
    await page.screenshot({ path: fileURLToPath(new URL(id + '-desktop.png', output)), fullPage: true, animations: "disabled" });
  }
  checks.push('All four brands update identity and workspace styles without navigation or permission changes');
  await page.reload();
  await page.locator('.brand-experience[data-brand="sol"]').waitFor();
  const second = await context.newPage();
  await second.goto(base + '/school/dashboard');
  await second.locator('.brand-experience[data-brand="sol"]').waitFor();
  await choose(page, 'Aster');
  await second.locator('.brand-experience[data-brand="aster"]').waitFor();
  await second.close();
  checks.push('Brand preference persists after reload and synchronizes between browser tabs');

  await page.getByRole('button', { name: 'Choose brand appearance', exact: true }).focus();
  await page.keyboard.press('Enter');
  await page.getByRole('dialog', { name: 'Brand appearance', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button', { name: 'Choose brand appearance', exact: true }).evaluate(element => element === document.activeElement), true);
  checks.push('Brand dialog supports keyboard opening, Escape dismissal, and focus restoration');

  for (const width of [320, 390, 768, 1099, 1100, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await noOverflow(page, 'Dashboard at ' + width);
    if (width < 1100) {
      await page.getByRole('button', { name: 'Open navigation', exact: true }).click();
      await page.locator('.sidebar.is-open').waitFor();
      const sidebar = page.getByRole('dialog', { name: 'Main navigation', exact: true });
      assert.equal(await sidebar.isVisible(), true);
      await page.keyboard.press('Escape');
      await page.locator('.sidebar').waitFor({ state: 'hidden' });
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: fileURLToPath(new URL('school-mobile.png', output)), fullPage: true, animations: "disabled" });
  checks.push('Responsive dashboard and modal navigation fit 320, 390, 768, 1099, 1100, and 1440 pixel viewports');
  await context.close();

  for (const [role, path, name] of [
    ['SUPER_ADMIN', '/admin/dashboard', 'platform'], ['TEACHER', '/teacher/dashboard', 'teacher'],
    ['PARENT', '/dashboard', 'family'], ['STUDENT', '/student/dashboard', 'student'],
  ]) {
    const view = await open(role, path);
    await choose(view.page, 'Verdant');
    await noOverflow(view.page, name + ' desktop');
    await view.page.screenshot({ path: fileURLToPath(new URL(name + '-desktop.png', output)), fullPage: true, animations: "disabled" });
    await view.page.setViewportSize({ width: 390, height: 844 });
    await noOverflow(view.page, name + ' mobile');
    await view.context.close();
  }
  checks.push('Platform, school, teacher, family, and student shells support brand switching on desktop and mobile');

  const login = await open('SCHOOL_ADMIN', '/login', false);
  for (const name of Object.keys(preferences)) {
    await choose(login.page, name);
    await noOverflow(login.page, name + ' sign-in');
  }
  await choose(login.page, 'Krypton');
  await login.page.screenshot({ path: fileURLToPath(new URL('login-desktop.png', output)), fullPage: true, animations: "disabled" });
  for (const width of [320, 390, 768]) {
    await login.page.setViewportSize({ width, height: 844 });
    await noOverflow(login.page, 'Sign-in at ' + width);
  }
  await login.page.setViewportSize({ width: 390, height: 844 });
  await login.page.screenshot({ path: fileURLToPath(new URL('login-mobile.png', output)), fullPage: true, animations: "disabled" });
  await login.page.emulateMedia({ reducedMotion: 'reduce' });
  await login.page.getByRole('button', { name: 'Choose brand appearance', exact: true }).click();
  await noOverflow(login.page, 'Brand dialog mobile');
  await login.page.screenshot({ path: fileURLToPath(new URL('brand-picker-mobile.png', output)), fullPage: true, animations: "disabled" });
  await login.page.keyboard.press('Escape');
  await login.page.evaluate(() => localStorage.setItem('krypton:visual-brand', 'invalid-brand'));
  await login.page.reload();
  await login.page.locator('.brand-experience[data-brand="krypton"]').waitFor();
  await login.context.close();
  checks.push('Sign-in and brand picker are responsive; invalid saved preferences recover to Krypton');
  assert.deepEqual(errors, []);
  const result = { passed: checks.length, checks, errors, fixture: 'Mocked API responses. No live school records changed.' };
  await writeFile(new URL('results.json', output), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
} finally { await browser.close(); }
