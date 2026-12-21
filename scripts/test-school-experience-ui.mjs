import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.UI_BASE_URL || 'http://127.0.0.1:3105';
const output = new URL('../qa/school-experience/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const checks = [];
const errors = [];
async function record(name, run) {
  await run();
  checks.push(name);
}
async function screenshot(page, name) {
  await page.evaluate(() => {
    document.activeElement?.blur();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });
  await page.screenshot({
    path: new URL(name + '.png', output).pathname.replace(/^\/(\w:)/, '$1'),
    fullPage: true,
  });
}
async function noOverflow(page) {
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'Page must fit the screen'
  );
}
async function contextFor(role, viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  if (role) await context.addInitScript(() => localStorage.setItem('accessToken', 'design-check'));
  const user = {
    id: 'design-user',
    tenantId: 'design-school',
    firstName: 'Asha',
    lastName: 'Sharma',
    email: 'asha@example.test',
    role,
  };
  await context.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '/api');
    const ok = (data) => route.fulfill({ json: { success: true, data } });
    if (path === '/api/auth/me')
      return role ? ok(user) : route.fulfill({ status: 401, json: { message: 'Please sign in.' } });
    if (path === '/api/auth/refresh')
      return route.fulfill({ status: 401, json: { message: 'Please sign in.' } });
    if (path === '/api/preschool/navigation') return ok({ programme: 'STANDARD' });
    if (path === '/api/teacher-ai/options')
      return ok({ status: { configured: false }, classes: [], subjects: [] });
    if (path === '/api/teacher-ai/at-risk')
      return ok({ students: [], generatedAt: '2026-12-21', summary: {} });
    if (path.endsWith('/overview'))
      return ok({
        students: 1248,
        staff: 86,
        classes: 6,
        balance: 24800000,
        examinations: 8,
        schools: 14,
        subscriptions: 12,
        attendanceTotal: 1170,
        attendanceRate: 96,
        weekly: [0, 1, 2, 3, 4].map((i) => ({
          date: '2026-12-' + (14 + i),
          rate: 92 + i,
          total: 1100,
        })),
        events: [
          {
            id: 'event-1',
            title: 'Meet the new families',
            location: 'School hall',
            startDate: '2026-12-22',
          },
        ],
        activities: [
          {
            id: 'activity-1',
            action: 'STUDENT_CREATED',
            entityType: 'Student',
            createdAt: '2026-12-21',
          },
        ],
        recentSchools: [],
      });
    if (path === '/api/workspace/children')
      return ok([
        {
          id: 'child-1',
          firstName: 'Anya',
          lastName: 'Sharma',
          currentClass: { name: 'Class 5A' },
        },
      ]);
    if (path === '/api/workspace/student/child-1')
      return ok({
        student: { firstName: 'Anya', lastName: 'Sharma', currentClass: { name: 'Class 5A' } },
        invoices: [],
        payments: [],
        attendance: [],
        grades: [],
        reportCards: [],
        events: [],
        attendanceSummary: { totalDays: 0, attendanceRate: 0 },
      });
    if (path === '/api/students/me')
      return ok({
        firstName: 'Anya',
        lastName: 'Sharma',
        class: { name: 'Class 5A' },
        school: 'Example School',
      });
    if (path === '/api/students/me/dashboard')
      return ok({
        attendance: { attendanceRate: 96, totalDays: 100 },
        todaySchedule: [],
        pendingAssignments: [],
        recentGrades: [],
        announcements: [],
      });
    if (path === '/api/workspace/students')
      return ok([
        {
          id: 'student-1',
          firstName: 'Anya',
          lastName: 'Sharma',
          admissionNumber: 'ADM-001',
          className: 'Class 5A',
          status: 'ACTIVE',
        },
      ]);
    return ok([]);
  });
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(90000);
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page };
}
try {
  const { context, page } = await contextFor(null);
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('.home-personas button').first().waitFor();
  await record('Homepage is public, has one main heading and fits desktop', async () => {
    assert.equal(await page.locator('h1').count(), 1);
    assert.match(await page.locator('h1').innerText(), /Make room for/);
    await noOverflow(page);
    assert.ok(
      await page.locator('.hero-preview-wrap .school-preview-content').evaluate((content) => {
        const heading = content.querySelector('h3');
        const welcome = content.querySelector('.preview-welcome');
        return (
          getComputedStyle(content).display === 'block' &&
          welcome.offsetTop > heading.offsetTop + heading.offsetHeight
        );
      }),
      'The preview must follow a readable vertical layout'
    );
  });
  await record('Role previews update their description and example', async () => {
    for (const [role, title] of [
      ['Teachers', 'Your teaching day'],
      ['Families', 'Your family’s school day'],
      ['School leaders', 'Your school, at a glance'],
    ]) {
      await page.getByRole('button', { name: role, exact: true }).click();
      assert.equal(
        await page.getByRole('button', { name: role, exact: true }).getAttribute('aria-pressed'),
        'true'
      );
      assert.equal(await page.locator('.home-day-visual h3').innerText(), title);
    }
  });
  await record('Questions expand and contact actions open an addressed email', async () => {
    await page.getByText('Can our preschool use it too?', { exact: true }).click();
    assert.equal(await page.locator('details[open]').count(), 1);
    const contacts = await page
      .locator('a[href^="mailto:"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    assert.ok(
      contacts.length >= 4 &&
        contacts.every((link) => link.startsWith('mailto:service@omsystemandservice.in?subject='))
    );
    assert.equal((await page.locator('a[href="/login"]').count()) >= 2, true);
  });
  await screenshot(page, 'home-desktop');
  await record('Homepage fits phones and menu links close the menu', async () => {
    for (const width of [360, 390, 768]) {
      await page.setViewportSize({ width, height: 844 });
      await noOverflow(page);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Open menu', exact: true }).click();
    assert.equal(
      await page
        .getByRole('button', { name: 'Close menu', exact: true })
        .getAttribute('aria-expanded'),
      'true'
    );
    await page.keyboard.press('Escape');
    assert.equal(
      await page
        .getByRole('button', { name: 'Open menu', exact: true })
        .getAttribute('aria-expanded'),
      'false'
    );
    await page.getByRole('button', { name: 'Open menu', exact: true }).click();
    await page.locator('#home-navigation').getByRole('link', { name: 'A day, simplified' }).click();
    assert.equal(
      await page
        .getByRole('button', { name: 'Open menu', exact: true })
        .getAttribute('aria-expanded'),
      'false'
    );
    await screenshot(page, 'home-mobile');
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/login', { waitUntil: 'networkidle' });
  await page.getByLabel('Email address', { exact: true }).waitFor();
  await record('Sign-in preserves labels, password controls and recovery', async () => {
    await page.getByLabel('Password', { exact: true }).fill('example-password');
    await page.getByRole('button', { name: 'Show password', exact: true }).click();
    assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('type'), 'text');
    await page.getByRole('button', { name: 'Hide password', exact: true }).click();
    assert.equal(
      await page.getByLabel('Password', { exact: true }).getAttribute('type'),
      'password'
    );
    assert.equal(
      await page.getByRole('link', { name: 'Forgot your password?' }).getAttribute('href'),
      '/forgot-password'
    );
    await noOverflow(page);
  });
  await screenshot(page, 'login-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await noOverflow(page);
  await screenshot(page, 'login-mobile');
  await context.close();
  for (const [role, path, title] of [
    ['SCHOOL_ADMIN', '/school/dashboard', 'School overview'],
    ['TEACHER', '/teacher/dashboard', 'Your teaching day'],
    ['SUPER_ADMIN', '/admin/dashboard', 'Platform overview'],
    ['PARENT', '/dashboard', null],
    ['STUDENT', '/student/dashboard', null],
  ]) {
    const { context: workspace, page: screen } = await contextFor(role);
    await screen.goto(base + path, { waitUntil: 'networkidle' });
    await screen.locator('.page-heading h1').waitFor();
    await record(role + ' has its school pages and fits desktop and mobile', async () => {
      if (title) assert.equal(await screen.locator('.page-heading h1').innerText(), title);
      await noOverflow(screen);
      assert.doesNotMatch(
        await screen.locator('.sidebar').innerText(),
        /ERP|HRMS|MIS reports|YOUR ECOSYSTEM/
      );
      await screenshot(screen, role.toLowerCase() + '-desktop');
      await screen.setViewportSize({ width: 390, height: 844 });
      await noOverflow(screen);
      await screen.getByRole('button', { name: 'Open navigation', exact: true }).click();
      await screen.locator('.sidebar.is-open').waitFor();
      await screen.keyboard.press('Escape');
      await screen.waitForFunction(
        () => document.querySelector('.sidebar').getBoundingClientRect().right <= 0
      );
      assert.equal(
        await screen
          .getByRole('button', { name: 'Open navigation', exact: true })
          .getAttribute('aria-expanded'),
        'false'
      );
      await screenshot(screen, role.toLowerCase() + '-mobile');
    });
    await workspace.close();
  }
  assert.deepEqual(errors, [], 'No uncaught browser errors');
  checks.push('No uncaught browser errors');
  console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));
} finally {
  await writeFile(new URL('results.json', output), JSON.stringify({ checks, errors }, null, 2));
  await browser.close();
}
