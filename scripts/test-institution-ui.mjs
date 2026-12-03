import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const {
  institutionTypes,
  institutionResources,
  defaultGradeBands,
} = require('../packages/types/dist/institution.js');
const base = process.env.UI_BASE_URL || 'http://localhost:3147';
const output = new URL('../qa/institution/', import.meta.url);
await mkdir(output, { recursive: true });
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  serviceWorkers: 'block',
  acceptDownloads: true,
});
await context.addInitScript(() => localStorage.setItem('accessToken', 'institution-test-fixture'));
let role = 'PRINCIPAL',
  failSave = false,
  failPersonal = false,
  profile = {
    types: ['SCHOOL'],
    gradeBands: defaultGradeBands,
    gradingConfirmed: false,
    version: 0,
  };
let sequence = 0;
const records = [],
  writes = [],
  errors = [],
  checks = [];
const names = {
  departments: 'Engineering',
  programmes: 'BTech Engineering',
  batches: '2027 Intake',
  courses: 'Applied Mechanics',
  offerings: 'Mechanics Semester 1',
  registrations: 'Anu course registration',
  sessions: 'Mechanics practical',
  results: 'Semester result',
};
const selected = {};
const studentId = 'student-a',
  staffId = 'staff-a';
const students = [
  { id: studentId, name: 'Anu Student · 001', firstName: 'Anu', lastName: 'Student' },
];
const transcript = {
  studentId,
  batchId: 'batch',
  studentName: 'Anu Student · 001',
  programme: 'BTech Engineering',
  batch: '2027 Intake',
  attemptedCredits: 4,
  earnedCredits: 4,
  cgpa: 9,
  backlogs: 0,
  semesters: [{ semester: 1, sgpa: 9, attemptedCredits: 4, earnedCredits: 4, backlogs: 0 }],
  courses: [
    {
      resultId: 'result',
      courseName: 'Applied Mechanics',
      attempt: 1,
      percentage: 85,
      grade: 'A+',
      earnedCredits: 4,
      credits: 4,
    },
  ],
};
await context.route('**/api/**', async (route) => {
  const request = route.request(),
    url = new URL(request.url()),
    path = url.pathname.replace(/^\/api\/v1/, '');
  const ok = (data) => route.fulfill({ json: { success: true, data } });
  if (path === '/auth/me')
    return ok({ id: 'user', tenantId: 'tenant-a', role, firstName: 'Test', lastName: 'User' });
  if (path === '/preschool/navigation')
    return ok({ programme: profile.types.includes('PLAY_SCHOOL') ? 'COMBINED' : 'STANDARD' });
  if (path === '/institutions/profile') {
    if (request.method() === 'POST') {
      const { data } = request.postDataJSON();
      writes.push({ path, data });
      profile = { ...data, version: profile.version + 1 };
    }
    return ok(profile);
  }
  if (path === '/institutions/options')
    return ok({
      ...Object.fromEntries(
        Object.keys(institutionResources).map((kind) => [
          kind,
          records.filter(
            (row) => row.kind === kind && ['ACTIVE', 'COMPLETED'].includes(row.status)
          ),
        ])
      ),
      students,
      staff: [{ id: staffId, name: 'Teacher One' }],
      classes: [{ id: 'class-a', name: 'Engineering cohort classroom' }],
    });
  if (path.startsWith('/institutions/choices/')) {
    const source = path.split('/').pop();
    return ok(
      source === 'students'
        ? students
        : source === 'staff'
          ? [{ id: staffId, name: 'Teacher One' }]
          : records.filter((row) => row.kind === source && row.status === 'ACTIVE')
    );
  }
  if (path === '/institutions/mis')
    return ok({
      generatedAt: new Date().toISOString(),
      attendance: { recorded: 1, present: 1, absent: 0, excused: 0 },
      hostel: { beds: 10, occupied: 1 },
      training: { completedHours: 120, requiredHours: 240 },
      placement: { offers: 1, joined: 0 },
      transcripts: records.some((row) => row.kind === 'results' && row.status === 'ACTIVE')
        ? [transcript]
        : [],
      counts: Object.entries(institutionResources).map(([kind, config]) => ({
        kind,
        title: config.title,
        draft: records.filter((row) => row.kind === kind && row.status === 'DRAFT').length,
        active: records.filter((row) => row.kind === kind && row.status === 'ACTIVE').length,
        completed: 0,
      })),
    });
  if (path === '/institutions/personal') {
    if (failPersonal)
      return route.fulfill({
        status: 503,
        json: { message: 'Institution records temporarily unavailable' },
      });
    return ok({
      students,
      studentId,
      records: records.filter((row) => row.studentId === studentId && row.status === 'ACTIVE'),
      transcripts: records.some((row) => row.kind === 'results' && row.status === 'ACTIVE')
        ? [transcript]
        : [],
      opportunities: [],
      sessions: records.filter((row) => row.kind === 'sessions' && row.status === 'ACTIVE'),
    });
  }
  if (path.startsWith('/institutions/records/')) {
    const [, , , kind, id, action] = path.split('/');
    if (request.method() === 'GET') {
      const search = (url.searchParams.get('search') || '').toLowerCase();
      return ok({ items: records.filter((row) => row.kind === kind &&
        (!search || [row.name, row.code].some(value => String(value).toLowerCase().includes(search)))), nextCursor: null });
    }
    const body = request.postDataJSON();
    writes.push({ path, body });
    if (!id) {
      if (failSave)
        return route.fulfill({
          status: 409,
          json: { message: 'Reference already exists. Your input is preserved.' },
        });
      const row = {
        ...body.data,
        id: 'record-' + ++sequence,
        kind,
        version: 1,
        status: 'DRAFT',
        code: kind + sequence,
        studentId: body.data.data.studentId,
        updatedAt: new Date().toISOString(),
      };
      records.push(row);
      selected[kind] = row.id;
      return ok(row);
    }
    const row = records.find((row) => row.id === id);
    assert(row, path);
    assert.equal(body.version, row.version);
    row.version++;
    if (action === 'admit') {
      row.status = 'COMPLETED';
      row.studentId = 'new-student';
      return ok(row);
    }
    row.status =
      action === 'activate' || action === 'publish'
        ? 'ACTIVE'
        : action === 'complete'
          ? 'COMPLETED'
          : 'CANCELLED';
    if (action === 'publish')
      row.data.snapshot = {
        percentage: 85,
        grade: 'A+',
        credits: 4,
        earnedCredits: 4,
        passed: true,
      };
    return ok(row);
  }
  return ok([]);
});
const page = await context.newPage();
page.setDefaultTimeout(90000);
page.setDefaultNavigationTimeout(180000);
page.on('pageerror', (error) => errors.push(error.message));
const workspace = () => page.locator('.institution-workspace');
async function facility(kind) {
  await page.getByLabel('Facility', { exact: true }).selectOption(kind);
  await workspace()
    .getByRole('heading', { name: institutionResources[kind].title, exact: true })
    .waitFor();
  await page.getByRole('button', { name: 'Add record', exact: true }).waitFor();
}
async function create(kind, data, { retry = false } = {}) {
  await facility(kind);
  await page.getByRole('button', { name: 'Add record', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Record name (optional)', { exact: true }).fill(names[kind] || kind);
  for (const field of institutionResources[kind].fields) {
    if (!(field.key in data)) continue;
    const input = dialog.locator('#institution-' + field.key);
    if (kind === 'registrations' && field.key === 'studentId') {
      await dialog.getByRole('searchbox', { name: 'Find Student', exact: true }).fill('Anu');
      await dialog
        .locator('#institution-studentId')
        .locator('..')
        .getByRole('button', { name: 'Find', exact: true })
        .click();
      await dialog
        .getByRole('button', { name: 'Save record', exact: true })
        .waitFor({ state: 'visible' });
    }
    if (field.ref || field.options) await input.selectOption(String(data[field.key]));
    else await input.fill(String(data[field.key]));
  }
  if (retry) {
    failSave = true;
    await dialog.getByRole('button', { name: 'Save record', exact: true }).click();
    await dialog.getByRole('alert').filter({ hasText: 'input is preserved' }).waitFor();
    assert.equal(await dialog.locator('#institution-credits').inputValue(), '4');
    failSave = false;
  }
  await dialog.getByRole('button', { name: 'Save record', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  await workspace()
    .getByRole('heading', { name: names[kind] || kind, exact: true })
    .waitFor();
  await workspace()
    .getByRole('button', {
      name: kind === 'results' ? 'Publish result' : 'Activate record',
      exact: true,
    })
    .click();
  await workspace()
    .getByRole('status')
    .filter({ hasText: kind === 'results' ? 'Result published.' : 'Record activated.' })
    .waitFor();
}
try {
  await page.goto(base + '/school/flow?task=school-institution');
  await workspace().getByRole('heading', { name: 'Institution workspace', exact: true }).waitFor();
  for (const label of Object.values(institutionTypes))
    await page.getByLabel(label, { exact: true }).check();
  await page
    .getByLabel('I reviewed the grading policy for this institution.', { exact: true })
    .check();
  await page.getByRole('button', { name: 'Save institution settings', exact: true }).click();
  await page.getByRole('status').filter({ hasText: 'Institution settings saved.' }).waitFor();
  assert.equal(profile.types.length, 6);
  assert(profile.gradingConfirmed);
  assert.equal(await page.getByLabel('Facility', { exact: true }).locator('option').count(), 28);
  checks.push(
    'All six institution types enable their 28 facilities within the connected school flow; grading settings save with a version'
  );
  await create('departments', {});
  const recordSearch = page.getByRole('searchbox', { name: 'Search records', exact: true });
  await recordSearch.fill('No matching department');
  await workspace().getByRole('heading', { name: 'No records here yet', exact: true }).waitFor();
  await recordSearch.fill('Engineering');
  await workspace().getByRole('heading', { name: 'Engineering', exact: true }).waitFor();
  await recordSearch.fill('');
  await workspace().getByRole('heading', { name: 'Engineering', exact: true }).waitFor();
  checks.push('Changing or clearing the record search reloads the filtered list without requiring another button click');
  await create('programmes', {
    institutionType: 'PROFESSIONAL',
    departmentId: selected.departments,
    award: 'BTech',
    semesters: 8,
  });
  await create('batches', {
    programmeId: selected.programmes,
    classId: 'class-a',
    capacity: 40,
    startDate: '2027-01-01',
    endDate: '2031-01-01',
  });
  await create(
    'courses',
    {
      credits: 4,
      internalMax: 20,
      externalMax: 60,
      practicalMax: 20,
      passPercent: 40,
      externalPassPercent: 40,
      practicalPassPercent: 40,
    },
    { retry: true }
  );
  checks.push(
    'Department, programme, linked cohort and course records save and activate; rejected course saves retain all marks and credit input for retry'
  );
  await create('offerings', {
    courseId: selected.courses,
    batchId: selected.batches,
    semester: 1,
    teacherId: staffId,
    capacity: 40,
  });
  await create('registrations', {
    studentId,
    offeringId: selected.offerings,
    joinedOn: '2027-01-01',
  });
  await create('sessions', {
    offeringId: selected.offerings,
    sessionType: 'LAB',
    startsAt: '2027-01-02T10:00',
    endsAt: '2027-01-02T11:00',
    room: 'Lab A',
  });
  const sessionWrite = writes.find((row) => row.path === '/institutions/records/sessions').body.data
    .data;
  assert(/Z$/.test(sessionWrite.startsAt));
  await create('session-attendance', {
    offeringId: selected.offerings,
    studentId,
    sessionId: selected.sessions,
    attendance: 'PRESENT',
  });
  checks.push(
    'Offering registration, laboratory session and attendance reuse saved choices; local session times are sent with an explicit timezone'
  );
  await create('results', {
    offeringId: selected.offerings,
    studentId,
    attempt: 1,
    internal: 18,
    external: 50,
    practical: 17,
    assessedOn: '2027-01-02',
  });
  await workspace().getByText('85% · Grade A+ · 4 / 4 credits · Passed', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Institution MIS', exact: true }).click();
  await workspace().getByRole('cell', { name: 'Anu Student · 001', exact: true }).waitFor();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export credit progress CSV', exact: true }).click();
  assert.equal((await download).suggestedFilename(), 'institution-progress.csv');
  checks.push('Published component marks appear in institution credit MIS and export as CSV');
  await create('intakes', {
    batchId: selected.batches,
    firstName: 'Adult',
    lastName: 'Learner',
    dateOfBirth: '2000-01-01',
    gender: 'OTHER',
    admissionNumber: 'COL-2027-1',
    email: 'learner@example.com',
  });
  page.once('dialog', (dialog) => dialog.accept());
  await workspace().getByRole('button', { name: 'Enrol applicant', exact: true }).click();
  await workspace().getByRole('status').filter({ hasText: 'Student enrolled.' }).waitFor();
  assert(records.find((row) => row.kind === 'intakes').studentId === 'new-student');
  checks.push(
    'Direct college / tuition intake enrols an applicant without mandatory guardian details; student choice search works within the registration form'
  );
  await page.screenshot({
    path: new URL('staff-desktop.png', output).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    fullPage: true,
  });
  role = 'STUDENT';
  await page.goto(base + '/student/flow?task=student-institution');
  await workspace().getByRole('heading', { name: 'My institution journey', exact: true }).waitFor();
  await workspace().getByRole('cell', { name: 'Applied Mechanics', exact: true }).waitFor();
  assert.equal(
    await workspace().getByText('Institution types & grading policy', { exact: true }).count(),
    0
  );
  assert.equal(
    await workspace().getByRole('button', { name: 'Add record', exact: true }).count(),
    0
  );
  checks.push(
    'Student flow displays the same published course/SGPA/CGPA and campus records without staff controls'
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.screenshot({
    path: new URL('student-mobile.png', output).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    fullPage: true,
  });
  checks.push('Student institution journey fits a 390px viewport without page overflow');
  role = 'PARENT';
  failPersonal = true;
  await page.goto(base + '/dashboard/institution');
  await page
    .getByRole('alert')
    .filter({ hasText: 'Institution records temporarily unavailable' })
    .waitFor();
  failPersonal = false;
  await workspace().getByRole('button', { name: 'Try again', exact: true }).click();
  await workspace().getByRole('cell', { name: 'Applied Mechanics', exact: true }).waitFor();
  checks.push(
    'Family institution records recover from API failure and display published progress for the linked student'
  );
  role = 'TEACHER';
  await page.goto(base + '/teacher/institution');
  await workspace().getByRole('heading', { name: 'Institution workspace', exact: true }).waitFor();
  await page.getByLabel('Facility', { exact: true }).waitFor();
  const allowed = await page
    .getByLabel('Facility', { exact: true })
    .locator('option')
    .evaluateAll((options) => options.map((option) => option.value));
  assert(allowed.includes('results') && allowed.includes('practical-logbooks'));
  assert(!allowed.includes('hostel-rooms') && !allowed.includes('scholarships'));
  checks.push(
    'Teacher workspace exposes course teaching facilities while omitting institution settings, hostels and scholarship administration'
  );
  assert.deepEqual(errors, []);
  await writeFile(
    new URL('results.json', output),
    JSON.stringify({ passed: checks.length, checks, writes: writes.length }, null, 2)
  );
  console.log(JSON.stringify({ passed: checks.length, checks }, null, 2));
} catch (error) {
  console.error(
    (
      await workspace()
        .innerText()
        .catch(() => '')
    ).slice(-6000)
  );
  await page.screenshot({
    path: new URL('failure.png', output).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
    fullPage: true,
  });
  throw error;
} finally {
  await browser.close();
}
