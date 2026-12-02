import { test, expect, type Browser, type Page } from '@playwright/test';

test.beforeAll(() => {
  if (!process.env.SCHOOL_E2E_FIXTURE)
    throw new Error('Use pnpm test:e2e with SCHOOL_TEST_DATABASE_URL and SCHOOL_UI_BASE_URL. Fixtures must come from the disposable authenticated school harness.');
});
const fixture = JSON.parse(process.env.SCHOOL_E2E_FIXTURE || '{}');

async function actor(browser: Browser, role: string) {
  const context = await browser.newContext({
    serviceWorkers: 'block',
    baseURL: process.env.SCHOOL_UI_BASE_URL,
  });
  await context.addCookies([{ name: 'accessToken', value: fixture.tokens[role], url: process.env.SCHOOL_UI_BASE_URL!, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage();
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (/^\/api\/(admissions|transport|ptm|substitution|smart-attendance)(\/|$)/.test(path))
      throw new Error('Current workspace called retired preview API: ' + path);
  });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return { context, page, errors };
}
async function get(page: Page, path: string, role = 'principal') {
  const response = await page.request.get('/api/v1' + path, {
    headers: { Authorization: 'Bearer ' + fixture.tokens[role] },
  });
  expect(response.ok(), path).toBeTruthy();
  const body = await response.json();
  return body.success === true ? body.data : body;
}

test('current proxy authenticates the actor and denies invalid and foreign-school access', async ({
  request,
}) => {
  const me = await request.get('/api/v1/auth/me', {
    headers: { Authorization: 'Bearer ' + fixture.tokens.principal },
  });
  expect(me.status()).toBe(200);
  expect((await me.json()).role).toBe('PRINCIPAL');
  expect(
    (
      await request.get('/api/v1/operations/options', {
        headers: { Authorization: 'Bearer invalid-token' },
      })
    ).status()
  ).toBe(401);
  const foreign = await request.get('/api/v1/workspace/student/' + fixture.child, {
    headers: { Authorization: 'Bearer ' + fixture.tokens.outsider },
  });
  expect([403, 404]).toContain(foreign.status());
  expect(
    (
      await request.get('/api/v1/operations/admissions', {
        headers: { Authorization: 'Bearer ' + fixture.tokens.parent },
      })
    ).status()
  ).toBe(403);
});

test('retired preview routes return 410 with replacement contracts', async ({ request }) => {
  for (const [path, method] of [
    ['admissions', 'GET'],
    ['admissions/old-id/admit', 'POST'],
    ['transport/routes', 'GET'],
    ['ptm/slots', 'GET'],
    ['substitution/assignments', 'GET'],
    ['smart-attendance/qr-scan', 'POST'],
  ]) {
    const response = await request.fetch('/api/' + path, { method });
    expect(response.status(), path).toBe(410);
    expect((await response.json()).replacement).toContain('/api/v1/');
  }
});

test('admissions create, accept and reload the same durable application', async ({ browser }) => {
  const { context, page, errors } = await actor(browser, 'principal');
  try {
    await page.goto('/school/admissions');
    await page.getByRole('button', { name: 'Add record', exact: true }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('School', { exact: false }).selectOption(fixture.school);
    for (const [label, value] of Object.entries({
      'Student first name': 'Browser',
      'Student last name': 'Applicant',
      'Date of birth': '2020-02-01',
      'Grade requested': 'Class 1',
      'Guardian name': 'Browser Parent',
      'Guardian email': 'browser-parent@example.test',
      'Guardian phone': '9847012345',
    }))
      await form.getByLabel(label, { exact: false }).fill(value);
    await form.getByLabel('Gender', { exact: false }).selectOption('FEMALE');
    await form.getByRole('button', { name: /Save/ }).click();
    await expect(form).not.toBeVisible();
    const application = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Browser Applicant', exact: true }) });
    await application.getByRole('button', { name: 'Accept application', exact: true }).click();
    await expect(application.getByRole('button', { name: 'Enroll student', exact: true })).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Browser Applicant', exact: true })
    ).toBeVisible();
    const rows = await get(page, '/operations/admissions');
    expect(rows.find((row: any) => row.firstName === 'Browser').stage).toBe('ACCEPTED');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('substitution assignment saves the chosen lesson and cover teacher after reload', async ({
  browser,
}) => {
  const { context, page, errors } = await actor(browser, 'principal');
  try {
    await page.goto('/school/substitution');
    await page.getByRole('button', { name: 'Add record', exact: true }).click();
    const form = page.getByRole('dialog');
    await form.getByLabel('Lesson', { exact: false }).selectOption(fixture.entry);
    await form.getByLabel('Cover teacher', { exact: false }).selectOption(fixture.coverStaff);
    await form.getByLabel('Cover date', { exact: false }).fill(fixture.monday);
    await form.getByLabel('Instructions', { exact: true }).fill('Browser verified cover');
    await form.getByRole('button', { name: /Save/ }).click();
    await expect(form).not.toBeVisible();
    await page.reload();
    await expect(page.getByText('Browser verified cover', { exact: false })).toBeVisible();
    const saved = (await get(page, '/operations/substitutions')).find(
      (row: any) => row.notes === 'Browser verified cover'
    );
    expect(saved).toMatchObject({ timetableEntryId: fixture.entry, teacherId: fixture.coverStaff });
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('classroom check-in opens, saves student attendance and rejects a closed code', async ({
  browser,
}) => {
  const teacher = await actor(browser, 'teacher');
  const pupil = await actor(browser, 'student');
  try {
    await teacher.page.goto('/teacher/smart-attendance');
    await teacher.page.getByLabel('Class', { exact: true }).selectOption(fixture.classId);
    const response = teacher.page.waitForResponse(
      (r) => r.url().endsWith('/api/v1/check-in/sessions') && r.request().method() === 'POST'
    );
    await teacher.page.getByRole('button', { name: 'Open check-in', exact: true }).click();
    let session = await (await response).json();
    await pupil.page.goto('/student/check-in?code=' + encodeURIComponent(session.token));
    await expect(pupil.page.getByLabel('Classroom code', { exact: true })).toBeVisible();
    // Loading a new page can cross the 30-second rotation. Scan the current code,
    // with enough lifetime for the real HTTP write, rather than a stale captured QR.
    await expect.poll(async () => {
      session = await get(teacher.page, '/check-in/sessions/' + session.id, 'teacher');
      return new Date(session.expiresAt).getTime() - Date.now();
    }, { timeout: 15000 }).toBeGreaterThan(10000);
    await pupil.page.getByLabel('Classroom code', { exact: true }).fill(session.token);
    await pupil.page.getByRole('button', { name: 'Save check-in', exact: true }).click();
    await expect(pupil.page.getByRole('main').getByRole('status')).toContainText('Check-in saved');
    const attendance = await get(teacher.page, '/workspace/student/' + fixture.child);
    expect(attendance.attendance.some((row: any) => row.status === 'PRESENT')).toBeTruthy();
    await teacher.page.getByRole('button', { name: 'Close check-in', exact: true }).click();
    await expect(
      teacher.page.getByRole('button', { name: 'Open check-in', exact: true })
    ).toBeVisible();
    await pupil.page.getByLabel('Classroom code', { exact: true }).fill(session.token);
    await pupil.page.getByRole('button', { name: 'Save check-in', exact: true }).click();
    await expect(pupil.page.getByRole('alert').filter({ hasText: 'Check-in session has ended' })).toBeVisible();
    expect([...teacher.errors, ...pupil.errors]).toEqual([]);
  } finally {
    await teacher.context.close();
    await pupil.context.close();
  }
});

test('PTM availability, family reservation and teacher confirmation persist across accounts', async ({
  browser,
}) => {
  const teacher = await actor(browser, 'teacher');
  const family = await actor(browser, 'parent');
  try {
    await teacher.page.goto('/teacher/ptm');
    await teacher.page.getByLabel('Day', { exact: true }).selectOption('1');
    await teacher.page.getByRole('button', { name: 'Publish availability', exact: true }).click();
    await expect(teacher.page.getByRole('main').getByRole('status')).toContainText('availability has been saved');
    await family.page.goto('/dashboard/ptm');
    await family.page.getByLabel('Teacher', { exact: true }).selectOption(fixture.staff);
    await family.page.getByLabel('Meeting date', { exact: true }).fill(fixture.monday);
    await family.page.getByLabel('Available time', { exact: true }).selectOption('15:00-15:30');
    await family.page.getByLabel('Topic', { exact: true }).fill('Browser learning review');
    await family.page.getByRole('button', { name: 'Request meeting', exact: true }).click();
    await expect(family.page.getByRole('main').getByRole('status')).toContainText('Meeting requested');
    await teacher.page.reload();
    await teacher.page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await expect(teacher.page.getByText('confirmed', { exact: true })).toBeVisible();
    await family.page.reload();
    await expect(family.page.getByText('confirmed', { exact: true })).toBeVisible();
    expect(
      (await get(family.page, '/bookings', 'parent')).find(
        (row: any) => row.topic === 'Browser learning review'
      ).status
    ).toBe('CONFIRMED');
    expect([...teacher.errors, ...family.errors]).toEqual([]);
  } finally {
    await teacher.context.close();
    await family.context.close();
  }
});

test('transport starts a saved route and persists passenger and completed trip state', async ({
  browser,
}) => {
  const { context, page, errors } = await actor(browser, 'principal');
  try {
    await page.goto('/school/transport');
    const route = page.locator('section.panel').filter({ has: page.getByRole('heading', { name: fixture.routeName, exact: true }) });
    await route.getByRole('button', { name: 'Start pickup trip', exact: true }).click();
    await page.getByRole('button', { name: 'Boarded', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Dropped off', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Dropped off', exact: true }).click();
    await page.getByRole('button', { name: 'Complete trip', exact: true }).click();
    await expect(page.getByRole('main').getByRole('status')).toContainText('Trip completed');
    await page.reload();
    await expect(
      route.getByRole('button', { name: 'Start pickup trip', exact: true })
    ).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
