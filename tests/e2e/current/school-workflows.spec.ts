import { test, expect, type Browser, type Page } from '@playwright/test';
import { institutionResources } from '../../../packages/types/src/institution';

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

test('notebook files persist through student editing, private teacher review and marks feedback', async ({ browser }) => {
  const student = await actor(browser, 'student');
  const teacher = await actor(browser, 'teacher');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB1kAAAAASUVORK5CYII=', 'base64');
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
  const files = [{ name: 'Notebook page.png', mimeType: 'image/png', buffer: png }, { name: 'Notebook.pdf', mimeType: 'application/pdf', buffer: pdf }];
  try {
    await student.page.goto('/student/assignments');
    const task = student.page.locator('.assignment-row').filter({ hasText: 'Browser notebook review' });
    await task.getByRole('button', { name: 'Submit work', exact: true }).click();
    const dialog = student.page.getByRole('dialog');
    await dialog.getByLabel('Notebook photos or PDF', { exact: true }).setInputFiles({ name: 'Too large.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) });
    await expect(dialog.getByRole('alert')).toContainText('up to 5 MB');
    await expect(dialog.getByRole('button', { name: 'Submit assignment' })).toBeDisabled();
    await dialog.getByLabel('Notebook photos or PDF', { exact: true }).setInputFiles(files);
    await dialog.getByRole('button', { name: 'Remove Notebook.pdf', exact: true }).click();
    await dialog.getByLabel('Notebook photos or PDF', { exact: true }).setInputFiles(files[1]);
    await dialog.getByRole('button', { name: 'Submit assignment' }).click();
    await expect(dialog).not.toBeVisible();
    await student.page.reload();
    const submitted = student.page.locator('.activity-row').filter({ has: student.page.getByText('Browser notebook review', { exact: true }) });
    await expect(submitted.getByRole('button', { name: 'Open Notebook.pdf', exact: true })).toBeVisible();
    await submitted.getByRole('button', { name: 'Edit submission', exact: true }).click();
    await dialog.getByLabel('Your work', { exact: true }).fill('My notebook explanation');
    await expect(dialog.getByText('Notebook.pdf (saved)', { exact: true })).toBeVisible();
    await dialog.getByRole('button', { name: 'Submit assignment' }).click();
    await expect(dialog).not.toBeVisible();
    await teacher.page.goto('/teacher/learning');
    await teacher.page.getByRole('button', { name: 'Student submissions', exact: true }).click();
    const review = teacher.page.locator('section.panel').filter({ has: teacher.page.getByRole('heading', { name: 'Browser notebook review', exact: true }) });
    await expect(review.getByText('My notebook explanation', { exact: true })).toBeVisible();
    const popupPromise = teacher.context.waitForEvent('page');
    await review.getByRole('button', { name: 'Open Notebook page.png', exact: true }).click();
    const preview = await popupPromise;
    await preview.waitForURL(url => url.searchParams.get('signed') === 'fixture');
    const image = await preview.request.get(preview.url());
    expect(image.status()).toBe(200);expect(image.headers()['content-type']).toBe('image/png');expect(await image.body()).toEqual(png);
    await preview.close();
    const rows = await get(teacher.page, '/workspace/submissions', 'teacher');
    const saved = rows.find((row: any) => row.assignmentTitle === 'Browser notebook review');
    expect(saved.attachments).toHaveLength(2);expect(saved.attachments[0].key).toBeUndefined();
    const pdfLink = await get(teacher.page, `/workspace/assignment-files/${saved.id}/${saved.attachments.find((file: any) => file.mimeType === 'application/pdf').id}`, 'teacher');
    expect(await (await teacher.page.request.get(pdfLink.url)).body()).toEqual(pdf);
    await review.getByLabel('Marks (out of 20)', { exact: true }).fill('17');
    await review.getByLabel('Feedback', { exact: true }).fill('Notebook reviewed in browser');
    await review.getByRole('button', { name: 'Save marks & feedback', exact: true }).click();
    await expect(teacher.page.getByRole('main').getByRole('status')).toContainText('Marks and feedback saved');
    await teacher.page.reload();
    await teacher.page.getByRole('button', { name: 'Student submissions', exact: true }).click();
    await expect(review.getByLabel('Marks (out of 20)', { exact: true })).toHaveValue('17');
    await student.page.reload();
    await expect(submitted.getByText('Notebook reviewed in browser', { exact: true })).toBeVisible();
    await expect(submitted.getByText('17 / 20 marks', { exact: true })).toBeVisible();
    await expect(submitted.getByRole('button', { name: 'Edit submission' })).toHaveCount(0);
    await expect(submitted.getByRole('button', { name: 'Open Notebook.pdf', exact: true })).toBeVisible();
    expect([...student.errors, ...teacher.errors]).toEqual([]);
  } finally { await student.context.close(); await teacher.context.close(); }
});

test('library copy labels, renewals, reservations and fine receipts survive reload across accounts', async ({ browser }) => {
  test.setTimeout(120000);
  const staff = await actor(browser, 'principal'), student = await actor(browser, 'student');
  try {
    await staff.page.goto('/school/library');
    await staff.page.getByRole('button',{name:'Add record',exact:true}).click();
    const form=staff.page.getByRole('dialog');
    await form.getByLabel('Title',{exact:false}).fill('Browser circulation book');
    await form.getByLabel('Quantity',{exact:false}).fill('1');
    await form.getByRole('button',{name:'Create record',exact:true}).click();await expect(form).not.toBeVisible();
    await staff.page.getByRole('button',{name:'Copies & barcodes',exact:true}).click();
    const copy=staff.page.getByRole('row').filter({hasText:'Browser circulation book'});
    await copy.getByRole('button',{name:'Relabel',exact:true}).click();
    await form.getByLabel('Accession number',{exact:true}).fill('BROWSER-ACC-001');
    await form.getByLabel('Barcode value',{exact:true}).fill('BROWSER-LIB-001');
    await form.getByRole('button',{name:'Save library record',exact:true}).click();await expect(form).not.toBeVisible();
    const labelPopup=staff.context.waitForEvent('page');await copy.getByRole('button',{name:'Print barcode',exact:true}).click();
    const label=await labelPopup;await expect(label.locator('svg')).toBeVisible();expect(await label.locator('svg rect').count()).toBeGreaterThan(10);await label.close();
    await copy.getByRole('button',{name:'Issue copy',exact:true}).click();
    await form.getByLabel('Student borrower',{exact:true}).selectOption(fixture.child);
    await form.getByRole('button',{name:'Save library record',exact:true}).click();await expect(form).not.toBeVisible();
    await student.page.goto('/student/library');
    const own=student.page.getByRole('row').filter({hasText:'Browser circulation book'});
    await own.getByRole('button',{name:'Renew',exact:true}).click();await expect(own).toContainText('1 renewal(s)');
    await student.page.reload();await expect(own).toContainText('BROWSER-ACC-001');await expect(own).toContainText('1 renewal(s)');
    await staff.page.getByRole('button',{name:'Reservations',exact:true}).click();
    await staff.page.getByRole('button',{name:'Reserve book',exact:true}).click();
    const catalog=await get(staff.page,'/library/overview');const book=catalog.books.find((row:any)=>row.title==='Browser circulation book');
    await form.getByLabel('Book',{exact:true}).selectOption(book.id);
    await form.getByLabel('Student borrower',{exact:true}).selectOption(fixture.otherChild);
    await form.getByRole('button',{name:'Save library record',exact:true}).click();await expect(form).not.toBeVisible();
    await staff.page.getByRole('button',{name:'Book loans',exact:true}).click();
    const loan=staff.page.getByRole('row').filter({hasText:'Browser circulation book'});
    await loan.getByRole('button',{name:'Return',exact:true}).click();await expect(loan).toContainText('returned');
    const fine=staff.page.getByRole('row').filter({hasText:'Browser overdue library fixture'});
    await fine.getByRole('button',{name:'Return',exact:true}).click();await expect(fine).toContainText('returned');
    await staff.page.getByRole('button',{name:'Reservations',exact:true}).click();
    const held=staff.page.getByRole('row').filter({hasText:'Browser circulation book'});await expect(held).toContainText('ready');
    await staff.page.reload();await staff.page.getByRole('button',{name:'Reservations',exact:true}).click();await expect(held).toContainText('BROWSER-ACC-001');
    await staff.page.getByRole('button',{name:'Fines & receipts',exact:true}).click();
    const fineCard=staff.page.locator('.activity-row').filter({hasText:'Browser overdue library fixture'});
    await fineCard.getByRole('button',{name:'Collect fine',exact:true}).click();
    await expect(form.getByLabel('Amount received (₹)',{exact:true})).toHaveValue('5.00');
    await form.getByRole('button',{name:'Save fine receipt',exact:true}).click();await expect(form).not.toBeVisible();
    await expect(fineCard.getByRole('button',{name:/Receipt/})).toBeVisible();
    await staff.page.reload();await staff.page.getByRole('button',{name:'Fines & receipts',exact:true}).click();
    const receiptPopup=staff.context.waitForEvent('page');await fineCard.getByRole('button',{name:/Receipt/}).click();
    const receipt=await receiptPopup;await expect(receipt.getByRole('heading',{name:'Library fine receipt',exact:true})).toBeVisible();await expect(receipt.getByText(/Receipt: LF-/)).toBeVisible();await receipt.close();
    await student.page.reload();const paid=student.page.getByRole('row').filter({hasText:'Browser overdue library fixture'});await expect(paid.getByRole('button',{name:/Receipt/})).toBeVisible();
    await student.page.getByRole('button',{name:'Reserve books',exact:true}).click();
    await student.page.getByRole('button',{name:'Reserve Browser circulation book',exact:true}).click();
    await student.page.getByRole('dialog').getByRole('button',{name:'Save library record',exact:true}).click();await expect(student.page.getByRole('dialog')).not.toBeVisible();
    await student.page.getByRole('button',{name:'My reservations',exact:true}).click();
    const waiting=student.page.getByRole('row').filter({hasText:'Browser circulation book'});await expect(waiting).toContainText('waiting');
    await waiting.getByRole('button',{name:'Cancel reservation',exact:true}).click();await expect(waiting).toContainText('cancelled');
    await staff.page.screenshot({path:'qa/e2e-current/library-fine-receipts.png',fullPage:true});
    await student.page.setViewportSize({width:390,height:844});
    await student.page.waitForFunction(()=>{const navigation=document.querySelector('[aria-label="Main navigation"]');return !navigation||navigation.getBoundingClientRect().right<=1;});
    await expect.poll(()=>student.page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    await student.page.getByRole('button',{name:'My reservations',exact:true}).scrollIntoViewIfNeeded();
    await student.page.screenshot({path:'qa/e2e-current/library-student-mobile.png',fullPage:true});
    expect([...staff.errors,...student.errors]).toEqual([]);
  } finally { await staff.context.close();await student.context.close(); }
});

test('configured university rules connect reviewed credit transfers to eligibility and saved transcript/degree issuance', async ({ browser }) => {
  test.setTimeout(300000);
  const staff = await actor(browser, 'principal'), student = await actor(browser, 'student');
  const post = async (path: string, data: any) => {
    const response = await staff.page.request.post('/api/v1' + path, { headers: { Authorization: 'Bearer ' + fixture.tokens.principal }, data });
    expect(response.status(), await response.text()).toBe(201);
    const body = await response.json(); return body.success === true ? body.data : body;
  };
  const active = async (kind: string, data: any, name = 'Browser academic setup ' + kind) => {
    const draft = await post('/institutions/records/' + kind, { data: { name, data } });
    return post(`/institutions/records/${kind}/${draft.id}/activate`, { version: draft.version });
  };
  const facility = (kind: string) => staff.page.getByLabel('Facility', { exact: true }).selectOption(kind);
  const create = async (kind: string, name: string, data: any, code?: string) => {
    await facility(kind); await staff.page.getByRole('button', { name: 'Add record', exact: true }).click();
    const form = staff.page.getByRole('dialog');
    await form.getByLabel('Record name (optional)', { exact: true }).fill(name);
    if (code) await form.getByLabel('Reference / document number (optional)', { exact: true }).fill(code);
    for (const field of institutionResources[kind].fields) {
      if (data[field.key] === undefined) continue;
      const input = form.getByLabel(field.label + (field.optional ? '' : ' *'), { exact: true });
      if (field.ref || field.options) await input.selectOption(String(data[field.key]));
      else await input.fill(String(data[field.key]));
    }
    const savedResponse = staff.page.waitForResponse(response => response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/institutions/records/' + kind);
    await form.getByRole('button', { name: 'Save record', exact: true }).click();
    const saved = await savedResponse; expect(saved.status(), await saved.text()).toBe(201); await expect(form).not.toBeVisible({ timeout: 15000 });
    return staff.page.getByRole('article').filter({ has: staff.page.getByRole('heading', { name, exact: true }) });
  };
  try {
    const profile = await get(staff.page, '/institutions/profile');
    await post('/institutions/profile', { data: { types: ['SCHOOL', 'PROFESSIONAL'], gradeBands: profile.gradeBands, gradingConfirmed: true, version: profile.version } });
    const programme = await active('programmes', { institutionType: 'PROFESSIONAL', award: 'BTech', semesters: 8 });
    const batch = await active('batches', { programmeId: programme.id, capacity: 10, startDate: '2025-01-01', endDate: '2029-12-31' });
    const rules = { credits: 4, internalMax: 20, externalMax: 60, practicalMax: 20, passPercent: 40, externalPassPercent: 40, practicalPassPercent: 40 };
    const course = await active('courses', rules), second = await active('courses', { ...rules, credits: 2 });
    const offering = await active('offerings', { courseId: course.id, batchId: batch.id, semester: 1, teacherId: fixture.staff, capacity: 10 });
    const target = await active('offerings', { courseId: second.id, batchId: batch.id, semester: 2, teacherId: fixture.staff, capacity: 10 });
    await active('cohort-enrolments', { studentId: fixture.child, batchId: batch.id, joinedOn: '2025-01-01' });
    await active('registrations', { studentId: fixture.child, offeringId: offering.id, joinedOn: '2025-01-01' });
    const result = await post('/institutions/records/results', { data: { name: 'Browser published credit result', data: { studentId: fixture.child, offeringId: offering.id, attempt: 1, internal: 18, external: 50, practical: 17, assessedOn: '2026-01-01' } } });
    await post(`/institutions/records/results/${result.id}/publish`, { version: result.version });
    await staff.page.goto('/school/institution');
    const policy = { batchId: batch.id, university: 'Configured University', regulation: '2025 reviewed regulations', regulationUrl: 'https://example.test/university-rules', approvalReference: 'COUNCIL-25', awardTitle: 'Bachelor of Technology', signatory: 'Registrar, Configured University', minimumCredits: 6, minimumInstitutionCredits: 4, minimumCgpa: 7, maximumTransferCredits: 2, minimumTransferGradePoints: 5, transferGpa: 'EXCLUDE', mandatoryCourseCodes: course.code, minimumStudyDays: 0, maximumStudyDays: 15000, minimumAttendancePercent: 0, minimumInternshipHours: 0, projectRequired: 'NO', review: 'REVIEWED' };
    const regulation = await create('academic-regulations', 'Browser university regulations', policy);
    await regulation.getByRole('button', { name: 'Activate rules', exact: true }).click(); await expect(regulation).toContainText('active');
    const completedOn = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const awardData = { studentId: fixture.child, batchId: batch.id, documentType: 'DEGREE', completedOn, approvalReference: 'AWARD-REGISTER-25', review: 'REVIEWED' };
    let degree = await create('credentials', 'Browser degree', awardData, 'UNI-DEGREE-001');
    await degree.getByRole('button', { name: 'Check degree eligibility', exact: true }).click();
    await expect(staff.page.getByRole('heading', { name: 'Degree eligibility: Requirements pending', exact: true })).toBeVisible();
    await degree.getByRole('button', { name: 'Issue document', exact: true }).click();
    await expect(staff.page.getByRole('alert').filter({ hasText: 'Degree eligibility failed' })).toBeVisible();
    const transfer = await create('credit-transfers', 'Browser credit transfer', { studentId: fixture.child, offeringId: target.id, sourceInstitution: 'External University', sourceCourseCode: 'EXT-101', sourceCourseTitle: 'Approved equivalent course', sourceCredits: 2, sourceGrade: 'A', gradePoints: 6, completedOn: '2025-01-01', evidenceUrl: 'https://example.test/source-transcript', approvalReference: 'EQUIVALENCE-101' });
    await transfer.getByRole('button', { name: 'Approve transfer', exact: true }).click(); await expect(transfer).toContainText('Approved 2 credits');
    await staff.page.reload(); await facility('credentials');
    degree = staff.page.getByRole('article').filter({ has: staff.page.getByRole('heading', { name: 'Browser degree', exact: true }) });
    await degree.getByRole('button', { name: 'Check degree eligibility', exact: true }).click();
    await expect(staff.page.getByRole('heading', { name: 'Degree eligibility: Eligible', exact: true })).toBeVisible();
    await degree.getByRole('button', { name: 'Issue document', exact: true }).click();
    await expect(degree.getByRole('button', { name: 'Open issued document', exact: true })).toBeVisible();
    const transcript = await create('credentials', 'Browser official transcript', { ...awardData, documentType: 'TRANSCRIPT' }, 'UNI-TRANSCRIPT-001');
    await transcript.getByRole('button', { name: 'Issue document', exact: true }).click();
    await expect(transcript.getByRole('button', { name: 'Open issued document', exact: true })).toBeVisible();
    await student.page.goto('/student/institution');
    const ownDegree = student.page.getByRole('article').filter({ has: student.page.getByRole('heading', { name: 'Browser degree', exact: true }) });
    await ownDegree.getByRole('button', { name: 'Open issued document', exact: true }).click();
    const document = student.page.getByRole('dialog', { name: 'Issued academic document', exact: true });
    await expect(document.getByText('Document number: UNI-DEGREE-001', { exact: true })).toBeVisible();
    await expect(document.getByText('CGPA: 9 · GPA credits: 4 · Backlogs: 0', { exact: true })).toBeVisible();
    expect(await document.getByRole('button', { name: 'Revoke issued document', exact: true }).count()).toBe(0);
    const printPromise = student.context.waitForEvent('page'); await document.getByRole('button', { name: 'Print / save PDF', exact: true }).click();
    const print = await printPromise; await print.waitForLoadState('load'); await expect(print.getByText('Document number: UNI-DEGREE-001', { exact: true })).toBeVisible(); await expect(print.getByText('External University', { exact: false })).toBeVisible(); await print.screenshot({ path: 'qa/e2e-current/college-degree-print.png', fullPage: true }); await print.close();
    await document.screenshot({ path: 'qa/e2e-current/college-degree.png' });
    await document.getByRole('button', { name: 'Close document', exact: true }).click();
    await degree.getByRole('button', { name: 'Open issued document', exact: true }).click();
    const staffDocument = staff.page.getByRole('dialog', { name: 'Issued academic document', exact: true });
    await staffDocument.getByLabel('Revocation reason', { exact: true }).fill('University approval withdrawn in browser');
    await staffDocument.getByRole('button', { name: 'Revoke issued document', exact: true }).click();
    await expect(staffDocument.getByText('Status: REVOKED', { exact: true })).toBeVisible();
    await student.page.reload(); await ownDegree.getByRole('button', { name: 'Open issued document', exact: true }).click();
    await expect(document.getByText('Status: REVOKED', { exact: true })).toBeVisible();
    await document.getByRole('button', { name: 'Close document', exact: true }).click();
    await student.page.setViewportSize({ width: 390, height: 844 });
    await student.page.waitForFunction(() => { const navigation = window.document.querySelector('[aria-label="Main navigation"]'); return !navigation || navigation.getBoundingClientRect().right <= 1; });
    await expect.poll(() => student.page.evaluate(() => window.document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await student.page.screenshot({ path: 'qa/e2e-current/college-student-mobile.png', fullPage: true });
    expect([...staff.errors, ...student.errors]).toEqual([]);
  } finally { await staff.context.close(); await student.context.close(); }
});
