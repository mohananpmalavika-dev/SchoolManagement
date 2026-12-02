import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.UI_BASE_URL || 'http://localhost:3147';
const output = new URL('../qa/workflow-hub/', import.meta.url);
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
let programme = 'STANDARD',
  failBook = false,
  mark = null,
  published = false;
const books = [],
  cards = [],
  reads = [];
const secondId = 'a99953a5-462a-4129-a3ab-32d5c0bdef31';
const termId = 'c99953a5-462a-4129-a3ab-32d5c0bdef31';
const examId = 'e99953a5-462a-4129-a3ab-32d5c0bdef31';
const children = [
  {
    id: studentId,
    firstName: 'Anu',
    lastName: 'Student',
    name: 'Anu Student',
    admissionNumber: '100',
    currentClass: { name: 'Class 1 A' },
  },
  {
    id: secondId,
    firstName: 'Binu',
    lastName: 'Student',
    name: 'Binu Student',
    admissionNumber: '101',
    currentClass: { name: 'Class 1 A' },
  },
];
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  serviceWorkers: 'block',
  acceptDownloads: true,
});
await context.addInitScript(() => localStorage.setItem('accessToken', 'school-flow-fixture'));
await context.route('**/api/**', async (route) => {
  const url = new URL(route.request().url()),
    path = url.pathname.replace(/^\/api\/v1/, '');
  reads.push(path);
  const ok = (data) => route.fulfill({ json: { success: true, data } });
  if (path === '/auth/me')
    return ok({ id: 'test-user', tenantId: 'tenant-a', role, firstName: 'Test', lastName: 'User' });
  if (path === '/preschool/navigation') return ok({ programme });
  if (path === '/operations/options')
    return ok({
      staff: [],
      routes: [],
      schools: [],
      classes: [],
      subjects: [],
      students: children,
      entries: [],
    });
  if (path === '/academic-rollover/options')
    return ok({ years: [], classes: [], streams: [], students: [], history: [] });
  if (path === '/workspace/classes')
    return ok([{ id: classId, name: 'Class 1 A', educationLevel: 'PRIMARY', studentCount: 2 }]);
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

  if (path === '/workspace/children') return ok(children);
  if (path.startsWith('/workspace/student/')) {
    const child = children.find((row) => path.endsWith(row.id));
    return ok({
      student: child,
      invoices: [],
      payments: [],
      attendance: [],
      grades: [],
      reportCards: [],
      events: [],
      attendanceSummary: { totalDays: 0, presentCount: 0, attendanceRate: 0 },
    });
  }
  if (path.startsWith('/operations/learning/'))
    return ok({
      assignments: [
        {
          id: 'work',
          title: 'Shared classwork',
          description: 'Work for the selected child',
          subject: 'English',
          dueDate: '2026-12-10',
          maxMarks: 100,
        },
      ],
      materials: [],
    });
  if (path === '/workspace/terms') return ok([{ id: termId, name: 'Term 1' }]);
  if (path === '/workspace/students')
    return ok(children.map((child) => ({ ...child, currentClassId: classId, status: 'ACTIVE' })));
  if (path === '/library/overview') return ok({books,loans:[],reservations:[],students:[],policy:{dailyFine:0,graceDays:0,fineCap:0,loanDays:14,renewalDays:14,maxRenewals:1,holdDays:3}});
  if (path === '/workspace/books') {
    if (route.request().method() === 'POST') {
      const data = route.request().postDataJSON().data;
      writes.push({ path, data });
      if (failBook)
        return route.fulfill({ status: 409, json: { message: 'Duplicate book reference' } });
      books.push({ id: 'book-1', ...data, available: data.quantity });
      return ok(books.at(-1));
    }
    return ok(books);
  }
  if (path === '/workspace/examinations')
    return ok([
      {
        id: examId,
        name: 'Term assessment',
        className: 'Class 1 A',
        isPublished: published,
        subjects: [{ subjectId, subject: { name: 'English' }, totalMarks: 100 }],
      },
    ]);
  if (path === '/workspace/examinations/' + examId + '/publish') {
    published = true;
    writes.push({ path });
    return ok({});
  }
  if (path === '/workspace/gradebook') {
    if (route.request().method() === 'POST') {
      const data = route.request().postDataJSON();
      mark = data.records[0].score;
      writes.push({ path, data });
      return ok({ saved: 1 });
    }
    return ok({
      totalMarks: 100,
      isPublished: published,
      rows: [
        {
          id: studentId,
          name: 'Anu Student',
          admissionNumber: '100',
          score: mark ?? '',
          version: mark === null ? null : '2026-12-02T00:00:00.000Z',
        },
      ],
    });
  }
  if (path === '/workspace/report-cards') {
    if (route.request().method() === 'POST') {
      const data = route.request().postDataJSON().data;
      writes.push({ path, data });
      cards.push({
        id: 'card-1',
        ...data,
        studentName: 'Anu Student',
        termName: 'Term 1',
        term: { name: 'Term 1' },
        averagePercentage: mark || 0,
        overallGrade: 'B',
        status: 'DRAFT',
      });
      return ok(cards.at(-1));
    }
    return ok(cards);
  }
  if (path === '/workspace/report-cards/card-1/publish') {
    cards[0].status = 'PUBLISHED';
    writes.push({ path });
    return ok(cards[0]);
  }
  if (path === '/students/me')
    return ok({
      firstName: 'Anu',
      lastName: 'Student',
      class: { name: 'Class 1 A' },
      school: 'Test school',
      admissionNumber: '100',
    });
  if (path === '/students/me/grades')
    return ok({
      overallAverage: published ? mark : null,
      recentAssessments: published
        ? [
            {
              id: 'grade-1',
              subject: 'English',
              exam: 'Term assessment',
              score: mark,
              total: 100,
              grade: 'B',
            },
          ]
        : [],
    });
  if (path === '/students/me/report-cards')
    return ok({ reportCards: cards.filter((card) => card.status === 'PUBLISHED') });
  if (path === '/students/me/timetable') return ok({ schedule: [] });
  if (path === '/preschool/options')
    return route.fulfill({
      status: 503,
      json: { message: 'Care records temporarily unavailable' },
    });
  return ok([]);
});
const page = await context.newPage();
page.setDefaultTimeout(90000);
page.setDefaultNavigationTimeout(180000);
page.on('pageerror', (error) => errors.push(error.message));

const taskPicker = () => page.getByLabel('Current task', { exact: true });
const mod = () => page.locator('.workflow-module');
async function openTask(id, title) {
  await taskPicker().selectOption(id);
  await mod().getByRole('heading', { name: title, exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/school/flow');
}
try {
  await page.setViewportSize({ width: 850, height: 1000 });
  await page.goto(base + '/school/flow?task=school-library');
  await mod().getByRole('heading', { name: 'Book catalog', exact: true }).waitFor();
  await mod().getByRole('button', { name: /^Add / }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Title', { exact: false }).fill('Flow library book');
  await dialog.getByLabel('Quantity', { exact: false }).fill('2');
  failBook = true;
  await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Duplicate book reference' }).waitFor();
  assert.equal(
    await dialog.getByLabel('Title', { exact: false }).inputValue(),
    'Flow library book'
  );
  failBook = false;
  await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'View Flow library book', exact: true }).waitFor();
  assert.equal(books[0].quantity, 2);
  checks.push(
    'Library records save from the flow; rejected saves preserve input and a retry refreshes saved records'
  );

  await openTask('school-timetable-preview', 'Automatic timetable planner');
  await mod().getByLabel('Classroom', { exact: true }).fill('Draft room');
  page.once('dialog', (dialog) => dialog.dismiss());
  await taskPicker().selectOption('school-fees');
  assert.equal(await mod().getByLabel('Classroom', { exact: true }).inputValue(), 'Draft room');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.goBack();
  await page.waitForFunction(
    () => new URL(location.href).searchParams.get('task') === 'school-timetable-preview'
  );
  assert.equal(await mod().getByLabel('Classroom', { exact: true }).inputValue(), 'Draft room');
  page.once('dialog', (dialog) => dialog.accept());
  await openTask('school-grades', 'Gradebook');
  await mod().getByLabel('Marks for Anu Student').fill('72');
  await mod().getByRole('button', { name: 'Save marks', exact: true }).click();
  await mod().getByText('1 records saved successfully.').waitFor();
  const marks = writes.find((row) => row.path === '/workspace/gradebook').data;
  assert.equal(marks.records[0].score, 72);
  assert.deepEqual(marks.expectedVersions, { [studentId]: null });
  checks.push(
    'Task switches and browser Back protect an unsaved timetable plan; gradebook saves carry version checks'
  );

  await openTask('school-examinations', 'Examinations');
  await mod().getByRole('button', { name: 'Publish', exact: true }).click();
  await mod().getByRole('status').filter({ hasText: 'Publish completed.' }).waitFor();
  assert(published);
  await openTask('school-report-cards', 'Report cards');
  await mod().getByRole('button', { name: /^Add / }).click();
  await dialog.getByLabel('Student', { exact: false }).selectOption(studentId);
  await dialog.getByLabel('Term', { exact: false }).selectOption(termId);
  await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await mod().getByRole('button', { name: 'Publish', exact: true }).click();
  await mod().getByText('published', { exact: true }).waitFor();
  assert.equal(cards[0].status, 'PUBLISHED');
  checks.push(
    'Examination publication and report-card generation/publication work inside the close-year flow'
  );

  role = 'STUDENT';
  await page.goto(base + '/student/flow?task=student-grades');
  await page.getByRole('heading', { name: 'Student flow', exact: true }).waitFor();
  await page.getByRole('cell', { name: '72 / 100', exact: true }).waitFor();
  await taskPicker().selectOption('student-report-cards');
  await mod().getByText('Term 1', { exact: true }).waitFor();
  assert.equal(await taskPicker().locator('option[value="school-finance"]').count(), 0);
  checks.push('Students reach the same published marks and report cards through their scoped flow');

  await page.goto(base + '/student/flow?task=student-check-in&code=fixture-code');
  await mod().getByLabel('Classroom code', { exact: true }).waitFor();
  assert.equal(
    await mod().getByLabel('Classroom code', { exact: true }).inputValue(),
    'fixture-code'
  );
  await page.waitForFunction(() => !new URL(location.href).searchParams.has('code'));
  assert.equal(new URL(page.url()).searchParams.get('task'), 'student-check-in');
  checks.push(
    'Classroom QR code consumption preserves the selected flow task while removing the code from the URL'
  );

  role = 'PARENT';
  await page.goto(base + '/dashboard/flow?task=dashboard-attendance');
  await page.getByRole('heading', { name: 'Family flow', exact: true }).waitFor();
  await mod().getByLabel('Viewing your child', { exact: true }).selectOption(secondId);
  await taskPicker().selectOption('dashboard-lms');
  await mod()
    .getByRole('heading', { name: 'Homework & learning resources', exact: true })
    .waitFor();
  assert.equal(await mod().getByLabel('Your child', { exact: true }).inputValue(), secondId);
  await mod().getByText('Shared classwork', { exact: true }).waitFor();
  assert(reads.includes('/operations/learning/' + secondId));
  await taskPicker().selectOption('parent-absence');
  await mod().getByRole('button', { name: 'Add record', exact: true }).click();
  assert.equal(await dialog.getByLabel('Student', { exact: false }).inputValue(), secondId);
  await dialog.getByRole('button', { name: /Close/ }).click();
  checks.push(
    'A validated family child selection carries from attendance to homework and absence requests'
  );
  await page.evaluate(() =>
    sessionStorage.setItem('school-child:tenant-a:test-user', 'foreign-child')
  );
  await page.goto(base + '/dashboard/flow?task=dashboard-attendance');
  await mod().getByLabel('Viewing your child', { exact: true }).waitFor();
  assert.equal(
    await mod().getByLabel('Viewing your child', { exact: true }).inputValue(),
    studentId
  );
  assert(!reads.includes('/workspace/student/foreign-child'));
  checks.push(
    'A remembered child ID is revalidated against the authorized family list before any record request'
  );
  const before = reads.filter((path) => path.startsWith('/finance/')).length;
  await page.goto(base + '/dashboard/flow?task=school-finance');
  await page.getByRole('heading', { name: 'This step is not available', exact: true }).waitFor();
  assert.equal(reads.filter((path) => path.startsWith('/finance/')).length, before);
  checks.push('Forged task queries cannot mount a school finance workspace for a parent');

  role = 'TEACHER';
  await page.goto(base + '/teacher/flow?task=teacher-learning');
  await mod().getByRole('heading', { name: 'Assignments', exact: true }).waitFor();
  assert(reads.includes('/workspace/assignments'));
  assert(!/SAMPLE_NOTEBOOK|Rahul Sharma|Sample data/.test(await mod().innerText()));
  checks.push(
    'Teacher learning opens the authenticated assignment/submission/resource workspace rather than the retired sample store'
  );

  role = 'PARENT';
  programme = 'PRESCHOOL';
  await page.goto(base + '/dashboard/flow?task=dashboard-preschool-section-daily&section=daily');
  await page.getByRole('heading', { name: 'Family flow', exact: true }).waitFor();
  await page
    .getByRole('alert')
    .filter({ hasText: 'Care records temporarily unavailable' })
    .waitFor();
  assert.equal(new URL(page.url()).pathname, '/dashboard/flow');
  assert.equal(await taskPicker().locator('option[value="daily"]').count(), 0);
  assert.equal(
    await taskPicker().locator('option[value="dashboard-preschool-section-reports"]').count(),
    0
  );
  await page.screenshot({
    path: new URL('family-preschool.png', output).pathname.replace(/^\/(.:)/, '$1'),
    fullPage: true,
  });
  checks.push(
    'Preschool families retain their flow route, see their permitted care sections, and can recover from API failures'
  );
  assert.equal(
    await page
      .getByRole('heading', { name: 'This workspace could not be opened', exact: true })
      .count(),
    0
  );
  assert.deepEqual(errors, []);
  await writeFile(
    new URL('results.json', output),
    JSON.stringify({ checks, writes, errors }, null, 2)
  );
  console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));
} catch (error) {
  await page.screenshot({
    path: new URL('failure.png', output).pathname.replace(/^\/(.:)/, '$1'),
    fullPage: true,
  });
  console.error((await page.locator('.workflow-module').innerText()).slice(0, 1500));
  throw error;
} finally {
  await browser.close();
}
