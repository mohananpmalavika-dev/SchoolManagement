import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.UI_BASE_URL || 'http://localhost:3147';
const output = new URL('../qa/school-flow/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const errors = [],
  writes = [],
  checks = [];
const classId = 'f99953a5-462a-4129-a3ab-32d5c0bdef31';
const subjectId = 'd99953a5-462a-4129-a3ab-32d5c0bdef31';
const studentId = 'b99953a5-462a-4129-a3ab-32d5c0bdef31';
let role = 'PRINCIPAL',
  failReport = false;
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  serviceWorkers: 'block',
  acceptDownloads: true,
});
await context.addInitScript(() => localStorage.setItem('accessToken', 'school-flow-fixture'));
await context.route('**/api/**', async (route) => {
  const url = new URL(route.request().url()),
    path = url.pathname.replace(/^\/api\/v1/, '');
  const ok = (data) => route.fulfill({ json: { success: true, data } });
  if (path === '/auth/me')
    return ok({ id: 'test-user', tenantId: 'tenant-a', role, firstName: 'Test', lastName: 'User' });
  if (path === '/preschool/navigation') return ok({ programme: 'STANDARD' });
  if (path === '/operations/options')
    return ok({
      staff: [],
      routes: [],
      schools: [],
      classes: [],
      subjects: [],
      students: [],
      entries: [],
    });
  if (path === '/academic-rollover/options')
    return ok({ years: [], classes: [], streams: [], students: [], history: [] });
  if (path === '/workspace/classes') return ok([{ id: classId, name: 'Class 1 A' }]);
  if (path === '/workspace/subjects') return ok([{ id: subjectId, name: 'English' }]);
  if (path === '/workspace/register') {
    if (route.request().method() === 'POST') {
      writes.push({ path, data: route.request().postDataJSON() });
      return ok({ saved: 1 });
    }
    assert.equal(url.searchParams.get('classId'), classId);
    return ok([
      { id: studentId, name: 'Anu Student', admissionNumber: '100', status: '', version: null },
    ]);
  }
  if (path === '/workspace/assignments' && route.request().method() === 'POST') {
    writes.push({ path, data: route.request().postDataJSON().data });
    return ok({ id: 'assignment-1' });
  }
  if (path === '/workspace/mis') {
    if (failReport)
      return route.fulfill({ status: 503, json: { message: 'Report temporarily unavailable' } });
    const finance = ['PRINCIPAL', 'PARENT'].includes(role);
    const students = Array.from({ length: role === 'PRINCIPAL' ? 25 : 1 }, (_, index) => ({
      id: 'row-' + index,
      name: index === 0 ? 'Anu Student' : 'Student ' + index,
      admissionNumber: '100' + index,
      className: 'Class 1 A',
      recordedDays: index === 2 ? 0 : 3,
      attendanceRate: index === 2 ? null : 66.7,
      assessmentCount: 1,
      averageScore: 35,
      balance: finance ? 50000 : undefined,
      overdue: finance ? 50000 : undefined,
      attention: 'Attendance below 75%',
      needsAttention: true,
    }));
    return ok({
      period: {
        from: url.searchParams.get('from') || '2026-11-02',
        to: url.searchParams.get('to') || '2026-12-01',
      },
      generatedAt: '2026-12-01T12:00:00Z',
      scope:
        role === 'PRINCIPAL'
          ? 'school'
          : role === 'PARENT'
            ? 'linked children'
            : role === 'STUDENT'
              ? 'my records'
              : 'assigned classes',
      finance,
      classes: ['PRINCIPAL', 'TEACHER'].includes(role) ? [{ id: classId, name: 'Class 1 A' }] : [],
      students,
      parents:
        role === 'PRINCIPAL'
          ? [
              {
                id: 'parent-1',
                guardian: 'Parent One',
                student: 'Anu Student',
                className: 'Class 1 A',
                portal: 'Not linked',
                updates: 'Enabled',
                followUp: 'Link parent portal account',
              },
            ]
          : [],
      teachers: ['PRINCIPAL', 'TEACHER'].includes(role)
        ? [
            {
              id: 'teacher-1',
              name: 'Teacher One',
              classes: 1,
              subjects: 1,
              weeklyPeriods: 6,
              weeklyHours: 4,
              followUp: 'Timetable assigned',
            },
          ]
        : [],
      summary: {
        students: students.length,
        needsAttention: students.length,
        attendanceRate: 66.7,
        missingAttendance: 1,
        ...(finance ? { balance: 50000, overdue: 50000 } : {}),
      },
    });
  }
  return ok([]);
});
const page = await context.newPage();
page.setDefaultTimeout(90000);
page.setDefaultNavigationTimeout(180000);
page.on('pageerror', (error) => errors.push(error.message));
try {
  await page.goto(base + '/school/flow');
  await page.getByRole('heading', { name: 'School flow', exact: true }).waitFor();
  await page.getByLabel('Attendance for Anu Student').waitFor();
  assert.equal(await page.getByLabel('Class for this flow').inputValue(), classId);
  assert.equal(await page.getByLabel('Class', { exact: true }).isVisible(), false);
  await page.getByRole('button', { name: 'Mark all present' }).click();
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('button', { name: 'Continue to learning' }).click();
  await page.getByLabel('Attendance for Anu Student').waitFor();
  await page.getByRole('button', { name: 'Save register', exact: true }).click();
  await page.getByText('1 records saved successfully.').waitFor();
  assert.equal(writes[0].data.classId, classId);
  assert.equal(writes[0].data.records[0].status, 'PRESENT');
  assert.deepEqual(writes[0].data.expectedVersions, { [studentId]: null });
  checks.push(
    'Class context carries to attendance; unsaved navigation is guarded; saved writes preserve concurrency versions'
  );
  await page.getByRole('button', { name: 'Continue to learning' }).click();
  await page.getByLabel('Assignment title').fill('Read chapter one');
  await page.getByLabel('Instructions').fill('Read the story and write three sentences.');
  await page.getByRole('button', { name: 'Save classwork' }).click();
  await page.getByRole('status').filter({ hasText: 'Classwork saved.' }).waitFor();
  const assignment = writes.find((row) => row.path === '/workspace/assignments').data;
  assert.equal(assignment.classId, classId);
  assert.equal(assignment.subjectId, subjectId);
  assert.equal(assignment.maxMarks, 100);
  checks.push(
    'Classwork uses shared class, single-subject default and default marks; only title and instructions need typing'
  );
  await page.getByRole('button', { name: 'Continue to review' }).click();
  await page.getByRole('heading', { name: 'School MIS reports', exact: true }).waitFor();
  await page.getByRole('cell', { name: 'Anu Student', exact: true }).waitFor();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: new URL('school-flow-desktop.png', output).pathname.replace(/^\/(.:)/, '$1'),
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Parent connections', exact: true }).click();
  await page.getByRole('cell', { name: 'Link parent portal account', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Teacher workload', exact: true }).click();
  await page.getByRole('cell', { name: 'Teacher One', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Student progress', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByText('25 records \u00b7 Page 2 of 2', { exact: true }).waitFor();
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  let csv = '';
  for await (const chunk of stream) csv += chunk.toString();
  assert.equal(csv.trim().split('\r\n').length, 26);
  assert(csv.includes('Outstanding now (INR)'));
  assert(csv.includes('"500.00"'));
  checks.push(
    'Student, parent, and teacher report tabs work; CSV exports all 25 matching rows in rupees beyond current pagination'
  );
  await page.getByLabel('Search this report').fill('Anu Student');
  await page.getByText('1 records \u00b7 Page 1 of 1', { exact: true }).waitFor();
  failReport = true;
  await page.getByRole('button', { name: 'Refresh', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'Report temporarily unavailable' }).waitFor();
  assert.equal(
    await page.getByRole('button', { name: 'Export CSV', exact: true }).isDisabled(),
    true
  );
  failReport = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await page.getByRole('cell', { name: 'Anu Student', exact: true }).waitFor();
  checks.push('Search and failed-report retry work; stale report export is disabled');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/school/flow');
  await page.getByLabel('Attendance for Anu Student').waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({
    path: new URL('school-flow-mobile.png', output).pathname.replace(/^\/(.:)/, '$1'),
    fullPage: true,
  });
  const statusBounds = await page.getByLabel('Attendance for Anu Student').boundingBox();
  assert(statusBounds && statusBounds.x + statusBounds.width <= 390);
  checks.push('Daily flow fits a 390px mobile viewport with attendance controls visible');
  await page.getByRole('button', { name: 'Prepare the school', exact: false }).click();
  await page.getByRole('heading', { name: 'Academic years', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Welcome & enrol', exact: false }).click();
  await page.getByRole('heading', { name: 'Admissions', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Connect services', exact: false }).click();
  await page.getByRole('heading', { name: 'Invoices', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Review & support', exact: false }).click();
  await page.getByRole('heading', { name: 'School MIS reports', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Close the year', exact: false }).click();
  await page.getByLabel('Current task', { exact: true }).selectOption('school-academics-promotion');
  await page
    .getByRole('heading', { name: /promotion/i })
    .last()
    .waitFor();
  assert.equal(new URL(page.url()).pathname, '/school/flow');
  await page.getByRole('button', { name: 'Run the school day', exact: false }).click();
  await page.getByLabel('Attendance for Anu Student').waitFor();
  checks.push(
    'Setup, admissions, fees, MIS, year-end, and daily work open inside the same flow route'
  );

  for (const [nextRole, route, title] of [
    ['TEACHER', '/teacher/reports', 'School MIS reports'],
    ['PARENT', '/dashboard/reports', 'My progress reports'],
    ['STUDENT', '/student/reports', 'My progress reports'],
  ]) {
    role = nextRole;
    await page.goto(base + route);
    await page.getByRole('heading', { name: title, exact: true }).waitFor();
    await page.getByRole('cell', { name: 'Anu Student', exact: true }).waitFor();
    assert.equal(
      await page.getByRole('button', { name: 'Parent connections', exact: true }).count(),
      0
    );
    if (nextRole !== 'TEACHER')
      assert.equal(
        await page.getByRole('button', { name: 'Teacher workload', exact: true }).count(),
        0
      );
    if (nextRole !== 'PARENT')
      assert.equal(
        await page.getByRole('columnheader', { name: 'Outstanding now', exact: true }).count(),
        0
      );
  }
  checks.push('Teacher, family, and student report routes show their appropriate report controls');
  assert.deepEqual(errors, []);
  await writeFile(
    new URL('results.json', output),
    JSON.stringify({ checks, errors, writes }, null, 2)
  );
  console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));
} finally {
  await browser.close();
}
