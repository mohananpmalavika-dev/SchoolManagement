import { test, expect, type Browser, type Page } from '@playwright/test';
import { campusDefinitions, type CampusField } from '../../../packages/types/src/campus';
const fixture = JSON.parse(process.env.SCHOOL_E2E_FIXTURE || '{}');
test.beforeAll(() => { if (!process.env.SCHOOL_E2E_FIXTURE) throw new Error('Use the disposable authenticated school E2E harness.'); });
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
async function actor(browser: Browser, role = 'principal') {
  const context = await browser.newContext({ serviceWorkers: 'block', baseURL: process.env.SCHOOL_UI_BASE_URL });
  await context.addCookies([{ name: 'accessToken', value: fixture.tokens[role], url: process.env.SCHOOL_UI_BASE_URL!, httpOnly: true, sameSite: 'Lax' }]);
  const page = await context.newPage(), errors: string[] = []; page.on('pageerror', error => errors.push(error.message)); return { context, page, errors };
}
async function api(page: Page, path: string, method = 'GET', data?: any, role = 'principal') {
  const response = await page.request.fetch('/api/v1' + path, { method, headers: { Authorization: 'Bearer ' + fixture.tokens[role] }, ...(data ? { data } : {}) });
  expect(response.ok(), path + ': ' + await response.text()).toBeTruthy(); const body = await response.json(); return body.success ? body.data : body;
}
async function fields(page: Page, definition: CampusField[], values: any) {
  for (const field of definition) {
    if (values[field.key] === undefined) continue;
    const input = page.getByLabel(field.label.replace('(paise)', '(₹)') + (field.optional ? ' (optional)' : ''), { exact: true });
    if (field.ref) { await expect(input.locator('option[value="' + values[field.key] + '"]')).toHaveCount(1); await input.selectOption(values[field.key]); }
    else if (field.options) await input.selectOption(values[field.key]);
    else await input.fill(String(values[field.key]));
  }
}
const article = (page: Page, title: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name: title, exact: true }) });
async function mobileFits(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForFunction(() => { const navigation = document.querySelector('[aria-label="Main navigation"]'); return !navigation || navigation.getBoundingClientRect().right <= 1; });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect.poll(() => page.locator('main .panel').evaluateAll(panels => panels.every(panel => panel.scrollWidth <= panel.clientWidth + 1))).toBe(true);
}
async function facility(page: Page, kind: string) { await page.getByLabel('Choose facility', { exact: true }).selectOption(kind); await expect(page.getByText(campusDefinitions[kind].description, { exact: true })).toBeVisible(); }
async function create(page: Page, kind: string, title: string, code: string, data: any) {
  await facility(page, kind); await page.getByRole('button', { name: 'New ' + campusDefinitions[kind].title.toLowerCase() + ' record', exact: true }).click();
  await page.getByLabel('Record title', { exact: true }).fill(title); await page.getByLabel('Reference (optional)', { exact: true }).fill(code);
  await fields(page, campusDefinitions[kind].fields, data); await page.getByRole('button', { name: 'Save draft', exact: true }).click(); await expect(page.locator('form')).toHaveCount(0); await expect(article(page, title)).toBeVisible();
  return article(page, title);
}
async function act(page: Page, kind: string, title: string, action: string, data: any = {}) {
  const definition = campusDefinitions[kind].actions[action]; await article(page, title).getByRole('button', { name: definition.label, exact: true }).click();
  await fields(page, definition.fields || [], data); await page.locator('form').getByRole('button', { name: definition.label, exact: true }).click(); await expect(page.locator('form')).toHaveCount(0);
}

test('campus bulk import previews errors, skips duplicates and commits student, guardian and staff directories', async ({ browser }) => {
  test.setTimeout(120000); const staff = await actor(browser), page = staff.page;
  try {
    await page.goto('/school/imports'); const header = 'admissionNumber,firstName,lastName,dateOfBirth,gender,admissionDate,className,guardianPhone,guardianFirstName,guardianLastName,relationship';
    const row = ['BULKUI001', 'Nora', 'Thomas', '2018-01-01', 'FEMALE', '2026-01-01', fixture.classId, '9876500111', 'Anna', 'Thomas', 'MOTHER'].join(',');
    await page.getByLabel('Excel / CSV file', { exact: true }).setInputFiles({ name: 'invalid.csv', mimeType: 'text/csv', buffer: Buffer.from(header + '\n' + row.replace('2018-01-01', '2026-02-30')) });
    await page.getByRole('button', { name: 'Upload & preview', exact: true }).click(); await expect(page.getByRole('button', { name: 'Commit reviewed import', exact: true })).toBeDisabled();
    await expect(page.getByText('Total 1 · Ready 0 · Skipped 0 · Errors 1 · Imported 0', { exact: true })).toBeVisible();
    const reportPromise = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download validation / error report', exact: true }).click(); expect((await reportPromise).suggestedFilename()).toBe('import-report.csv');
    await page.getByLabel('Duplicate handling', { exact: true }).selectOption('SKIP');
    await page.getByLabel('Excel / CSV file', { exact: true }).setInputFiles({ name: 'students.csv', mimeType: 'text/csv', buffer: Buffer.from(header + '\n' + row + '\n' + row) });
    await page.getByRole('button', { name: 'Upload & preview', exact: true }).click(); await expect(page.getByText('Total 2 · Ready 1 · Skipped 1 · Errors 0 · Imported 0', { exact: true })).toBeVisible();
    await page.getByLabel('I reviewed this preview and want to create its ready records.', { exact: true }).check(); await page.getByRole('button', { name: 'Commit reviewed import', exact: true }).click();
    await expect(page.getByText('Total 2 · Ready 0 · Skipped 1 · Errors 0 · Imported 1', { exact: true })).toBeVisible(); await page.reload(); await page.getByRole('button', { name: 'Reopen import', exact: true }).first().click(); await expect(page.getByText('Total 2 · Ready 0 · Skipped 1 · Errors 0 · Imported 1', { exact: true })).toBeVisible();
    for (const [kind, file] of [['guardians', 'firstName,lastName,phone,studentAdmissionNumber,relationship\nMary,Thomas,9876500112,BULKUI001,GUARDIAN'], ['staff', 'staffNumber,firstName,lastName,gender,email,phone,department,position,employmentType,hireDate,isTeacher\nBULKSTAFF001,Ravi,Kumar,MALE,bulkstaff@example.test,9876500113,TEACHING,Teacher,PERMANENT,2026-01-01,true']]) {
      await page.getByLabel('Directory', { exact: true }).selectOption(kind); await page.getByLabel('Excel / CSV file', { exact: true }).setInputFiles({ name: kind + '.csv', mimeType: 'text/csv', buffer: Buffer.from(file) }); await page.getByRole('button', { name: 'Upload & preview', exact: true }).click(); await expect(page.getByText('Total 1 · Ready 1 · Skipped 0 · Errors 0 · Imported 0', { exact: true })).toBeVisible(); await page.getByLabel('I reviewed this preview and want to create its ready records.', { exact: true }).check(); await page.getByRole('button', { name: 'Commit reviewed import', exact: true }).click(); await expect(page.getByText('Total 1 · Ready 0 · Skipped 0 · Errors 0 · Imported 1', { exact: true })).toBeVisible();
    }
    await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: 'qa/e2e-current/campus-import.png', fullPage: true }); await mobileFits(page); await page.screenshot({ path: 'qa/e2e-current/campus-import-mobile.png', fullPage: true }); expect(staff.errors).toEqual([]);
  } finally { await staff.context.close(); }
});

test('campus visitor approval and family-requested gate passes persist entry, exit and student return', async ({ browser }) => {
  test.setTimeout(120000); const staff = await actor(browser), family = await actor(browser, 'parent'), page = staff.page;
  try {
    await page.goto('/school/visitors'); await create(page, 'visitors', 'Browser visitor', 'UI-VISITOR001', { visitorName: 'Visitor Thomas', phone: '9876500121', hostStaffId: fixture.staff, visitOn: today(), purpose: 'Office appointment' });
    await act(page, 'visitors', 'Browser visitor', 'approve'); await act(page, 'visitors', 'Browser visitor', 'enter'); await act(page, 'visitors', 'Browser visitor', 'exit'); await expect(article(page, 'Browser visitor').getByText('completed', { exact: true })).toBeVisible();
    await family.page.goto('/dashboard/visitors'); await create(family.page, 'gate-passes', 'Browser early exit', 'UI-GATE001', { studentId: fixture.child, guardianId: fixture.guardian, visitOn: today(), purpose: 'Recorded family appointment', consentReference: 'FAMILY-CALL-001' });
    await facility(page, 'gate-passes'); await act(page, 'gate-passes', 'Browser early exit', 'approve'); await act(page, 'gate-passes', 'Browser early exit', 'release', { identityLast4: '1234', verificationReference: 'GATE-CHECK-001' });
    await family.page.reload(); await expect(article(family.page, 'Browser early exit').getByText('out', { exact: true })).toBeVisible(); expect(await article(family.page, 'Browser early exit').getByRole('button', { name: 'Record student exit', exact: true }).count()).toBe(0);
    await act(page, 'gate-passes', 'Browser early exit', 'returned'); await page.reload(); await facility(page, 'gate-passes'); await expect(article(page, 'Browser early exit').getByText('completed', { exact: true })).toBeVisible(); expect([...staff.errors, ...family.errors]).toEqual([]);
  } finally { await staff.context.close(); await family.context.close(); }
});

test('campus clinic, medicine, vaccination and incident follow-up are saved and visible to the linked family', async ({ browser }) => {
  test.setTimeout(120000); const staff = await actor(browser), family = await actor(browser, 'parent'), page = staff.page;
  try {
    const time = await page.evaluate(() => { const date = new Date(Date.now() - 60000); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16); }); await page.goto('/school/health');
    await create(page, 'clinic-visits', 'Browser clinic visit', 'UI-CLINIC001', { studentId: fixture.child, occurredAt: time, complaint: 'Recorded school complaint', clinician: 'Attending professional', observations: 'Recorded observation' }); await act(page, 'clinic-visits', 'Browser clinic visit', 'open');
    const visit = (await api(page, '/campus/records/clinic-visits')).records.find((r: any) => r.code === 'UI-CLINIC001');
    await create(page, 'medicines', 'Browser medication record', 'UI-MED001', { studentId: fixture.child, visitId: visit.id, medicine: 'Recorded prescribed medicine', dose: 'As on saved prescription', route: 'As prescribed', prescriptionReference: 'RX-UI001', consentReference: 'CONSENT-UI001', administeredAt: time, administeredBy: 'Attending professional' }); await act(page, 'medicines', 'Browser medication record', 'administer');
    await facility(page, 'clinic-visits'); await act(page, 'clinic-visits', 'Browser clinic visit', 'close', { disposition: 'RETURNED_TO_CLASS', outcome: 'Visit completed', guardianNotification: 'Guardian phone contact recorded' });
    await create(page, 'vaccinations', 'Browser vaccination evidence', 'UI-VACCINE001', { studentId: fixture.child, vaccine: 'Documented vaccine', dose: 'Series evidence 1', administeredOn: '2026-01-01', provider: 'Recorded provider', evidenceReference: 'CARD-UI001', nextDueOn: '2027-01-01' }); await act(page, 'vaccinations', 'Browser vaccination evidence', 'verify');
    await create(page, 'health-incidents', 'Browser incident follow-up', 'UI-INCIDENT001', { studentId: fixture.child, occurredAt: time, severity: 'MINOR', description: 'Recorded school incident and action', responsiblePerson: 'School administrator', followUpOn: today(), guardianNotification: 'Guardian informed by phone' }); await act(page, 'health-incidents', 'Browser incident follow-up', 'open'); await act(page, 'health-incidents', 'Browser incident follow-up', 'followup', { followUpNotes: 'Guardian follow-up recorded' }); await act(page, 'health-incidents', 'Browser incident follow-up', 'resolve', { resolution: 'Follow-up completed' });
    await family.page.goto('/dashboard/health'); await facility(family.page, 'medicines'); await expect(article(family.page, 'Browser medication record')).toBeVisible(); expect(await family.page.getByRole('button', { name: /^New / }).count()).toBe(0);
    expect([...staff.errors, ...family.errors]).toEqual([]);
  } finally { await staff.context.close(); await family.context.close(); }
});

test('campus purchase request, separate approval, purchase order and partial goods receipts update inventory', async ({ browser }) => {
  test.setTimeout(120000); const staff = await actor(browser), approver = await actor(browser, 'campusApprover'), page = staff.page;
  try {
    const item = await api(page, '/workspace/inventory', 'POST', { data: { name: 'Browser procurement stock', quantity: 0 } });
    await page.goto('/school/procurement'); await create(page, 'purchases', 'Browser purchase request', 'UI-PURCHASE001', { inventoryItemId: item.id, quantity: 5, unitPrice: '15.50', supplier: 'Browser supplier', supplierReference: 'QUOTE-UI001', purpose: 'School classroom supplies', requiredOn: today() }); await act(page, 'purchases', 'Browser purchase request', 'submit');
    await approver.page.goto('/school/procurement'); await act(approver.page, 'purchases', 'Browser purchase request', 'approve'); await act(approver.page, 'purchases', 'Browser purchase request', 'order', { orderReference: 'PO-UI001' });
    await page.reload(); await act(page, 'purchases', 'Browser purchase request', 'receive', { receivedQuantity: 2, deliveryReference: 'DELIVERY-UI001' }); await expect(article(page, 'Browser purchase request').getByText('Order total: ₹77.50 · Received: 2/5', { exact: true })).toBeVisible();
    await act(page, 'purchases', 'Browser purchase request', 'receive', { receivedQuantity: 3, deliveryReference: 'DELIVERY-UI002' }); await page.reload(); await expect(article(page, 'Browser purchase request').getByText('completed', { exact: true })).toBeVisible();
    await article(page, 'Browser purchase request').getByRole('button', { name: 'Open saved record', exact: true }).click(); const popupPromise = page.waitForEvent('popup'); await page.getByRole('button', { name: 'Print saved record', exact: true }).click(); const popup = await popupPromise; await expect(popup.getByText('Reference: PO-UI001', { exact: true })).toBeVisible(); await popup.screenshot({ path: 'qa/e2e-current/campus-purchase-order.png', fullPage: true }); await popup.close();
    expect((await api(page, '/workspace/inventory')).find((r: any) => r.id === item.id).quantity).toBe(5); expect([...staff.errors, ...approver.errors]).toEqual([]);
  } finally { await staff.context.close(); await approver.context.close(); }
});

test('campus alumni directory, reunion participation and confirmed donation produce a saved printable receipt', async ({ browser }) => {
  test.setTimeout(120000); const staff = await actor(browser), page = staff.page;
  try {
    await page.goto('/school/alumni'); await create(page, 'alumni', 'Browser alumni member', 'UI-ALUMNI001', { studentId: fixture.graduate, graduationYear: 2025, email: 'graduate@example.test', phone: '9876500141', occupation: 'Recorded organisation', contactConsent: 'YES', consentReference: 'ALUMNI-CONSENT-UI001' }); await act(page, 'alumni', 'Browser alumni member', 'activate');
    const alumni = (await api(page, '/campus/records/alumni')).records.find((r: any) => r.code === 'UI-ALUMNI001');
    await create(page, 'alumni-events', 'Browser alumni reunion', 'UI-REUNION001', { eventOn: today(), venue: 'School auditorium', description: 'Annual alumni reunion', capacity: 20 }); await act(page, 'alumni-events', 'Browser alumni reunion', 'open');
    const event = (await api(page, '/campus/records/alumni-events')).records.find((r: any) => r.code === 'UI-REUNION001');
    await create(page, 'alumni-engagement', 'Browser alumni participation', 'UI-ENGAGEMENT001', { alumniId: alumni.id, eventId: event.id, engagementType: 'REUNION', activityOn: today(), notes: 'Reunion registration received' }); await act(page, 'alumni-engagement', 'Browser alumni participation', 'register'); await act(page, 'alumni-engagement', 'Browser alumni participation', 'attend');
    await create(page, 'donations', 'Browser alumni donation', 'UI-DONATION001', { alumniId: alumni.id, purpose: 'Library development fund', amount: '123.45', paymentMethod: 'BANK_TRANSFER', paymentReference: 'DONATION-UI001' }); await act(page, 'donations', 'Browser alumni donation', 'collect');
    await page.reload(); await facility(page, 'donations'); await article(page, 'Browser alumni donation').getByRole('button', { name: 'Open saved record', exact: true }).click(); const popupPromise = page.waitForEvent('popup'); await page.getByRole('button', { name: 'Print saved receipt', exact: true }).click(); const popup = await popupPromise; await expect(popup.getByText('Amount: ₹123.45', { exact: true })).toBeVisible(); await popup.close(); expect(staff.errors).toEqual([]);
  } finally { await staff.context.close(); }
});

test('campus mess enrolment, meal attendance, consumption bill and partial collections persist across student reload', async ({ browser }) => {
  test.setTimeout(120000); const staff = await actor(browser), student = await actor(browser, 'student'), page = staff.page;
  try {
    // The wider API suite already verifies this child's lunch consumption today.
    // Use an independent slot so the browser scenario preserves duplicate protection.
    await page.goto('/school/mess'); await create(page, 'meal-plans', 'Browser snack plan', 'UI-MEALPLAN001', { mealSlot: 'SNACK', unitPrice: '15.50', startsOn: '2026-01-01', endsOn: '2027-12-31', menu: 'Recorded snack menu' }); await act(page, 'meal-plans', 'Browser snack plan', 'activate');
    const plan = (await api(page, '/campus/records/meal-plans')).records.find((r: any) => r.code === 'UI-MEALPLAN001');
    await create(page, 'meal-enrolments', 'Browser lunch enrolment', 'UI-MEALENROL001', { studentId: fixture.child, planId: plan.id, startsOn: '2026-01-01', endsOn: '2027-12-31' }); await act(page, 'meal-enrolments', 'Browser lunch enrolment', 'activate');
    const enrolment = (await api(page, '/campus/records/meal-enrolments')).records.find((r: any) => r.code === 'UI-MEALENROL001');
    await create(page, 'meal-consumption', 'Browser lunch attendance', 'UI-MEAL001', { studentId: fixture.child, enrolmentId: enrolment.id, servedOn: today(), attendance: 'PRESENT', servings: 2 }); await act(page, 'meal-consumption', 'Browser lunch attendance', 'confirm');
    await create(page, 'mess-bills', 'Browser mess bill', 'UI-MESSBILL001', { studentId: fixture.child, startsOn: today(), endsOn: today() }); await act(page, 'mess-bills', 'Browser mess bill', 'issue'); await act(page, 'mess-bills', 'Browser mess bill', 'collect', { amount: '11.00', paymentMethod: 'CASH' }); await act(page, 'mess-bills', 'Browser mess bill', 'collect', { amount: '20.00', paymentMethod: 'UPI', paymentReference: 'MESS-UI001' });
    await page.reload(); await facility(page, 'mess-bills'); await expect(article(page, 'Browser mess bill').getByText('Total: ₹31.00 · Paid: ₹31.00 · Balance: ₹0.00', { exact: true })).toBeVisible();
    await student.page.goto('/student/mess'); await facility(student.page, 'mess-bills'); await expect(article(student.page, 'Browser mess bill').getByText('paid', { exact: true })).toBeVisible(); expect(await student.page.getByRole('button', { name: 'Record bill payment', exact: true }).count()).toBe(0);
    await article(student.page, 'Browser mess bill').getByRole('button', { name: 'Open saved record', exact: true }).click(); await expect(student.page.getByRole('button', { name: 'Print saved receipt', exact: true })).toHaveCount(2);
    const popupPromise = student.page.waitForEvent('popup'); await student.page.getByRole('button', { name: 'Print saved record', exact: true }).click(); const popup = await popupPromise; await expect(popup.getByText('Bill total: ₹31.00', { exact: true })).toBeVisible(); await popup.screenshot({ path: 'qa/e2e-current/campus-mess-bill.png', fullPage: true }); await popup.close();
    await mobileFits(student.page); await student.page.screenshot({ path: 'qa/e2e-current/campus-student-mobile.png', fullPage: true }); expect([...staff.errors, ...student.errors]).toEqual([]);
  } finally { await staff.context.close(); await student.context.close(); }
});
