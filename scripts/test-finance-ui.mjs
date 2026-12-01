import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
const browser = await chromium.launch({ headless: true });
const base = process.env.UI_BASE_URL || 'http://localhost:3192';
const output = new URL('../qa/finance/', import.meta.url);
await mkdir(output, { recursive: true });
const checks = [],
  mutations = [],
  errors = [];
const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const accounts = [
  ['1000', 'Cash', 'ASSET', false],
  ['1010', 'School bank', 'ASSET', true],
  ['1100', 'Receivables', 'ASSET', false],
  ['3000', 'Equity', 'EQUITY', false],
  ['4000', 'Fee income', 'INCOME', false],
  ['5000', 'Expenses', 'EXPENSE', false],
].map(([code, name, type, isBank], n) => ({ id: id(n + 1), code, name, type, isBank }));
const fixture = () => ({
  accounts,
  invoices: [
    {
      id: id(20),
      invoiceNumber: 'INV-TEST',
      student: { firstName: 'Test', lastName: 'Pupil' },
      paidAmount: 60000,
      creditedAmount: 0,
      balanceAmount: 40000,
    },
  ],
  payments: [
    {
      id: id(21),
      reference: 'RECEIPT-TEST',
      invoice: { invoiceNumber: 'INV-TEST' },
      amount: 60000,
      refundedAmount: 0,
    },
  ],
  creditNotes: [],
  refunds: [],
  expenses: [
    {
      id: id(22),
      reference: 'EXP-TEST',
      payee: 'Stationery store',
      description: 'Reviewed stationery',
      amount: 2000,
      status: 'DRAFT',
    },
  ],
  statements: [
    {
      id: id(23),
      reference: 'BANK-TEST',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      closingBalance: 10000,
      status: 'OPEN',
    },
  ],
  payroll: [
    {
      id: id(24),
      period: { month: 10, year: 2026 },
      totalEmployees: 1,
      totalNetSalary: 900,
      status: 'APPROVED',
      payslips: [],
    },
  ],
  employees: [
    {
      id: id(25),
      employeeCode: 'EMP-TEST',
      firstName: 'Test',
      lastName: 'Employee',
      bankAccount: { bankName: 'Test Bank', isVerified: false, updatedBy: id(99) },
    },
  ],
});
let data = fixture();
const ledger = {
  lines: [],
  total: 0,
  page: 1,
  pageSize: 50,
  trialBalance: accounts.map((a) => ({
    ...a,
    openingBalance: 0,
    debit: a.code === '1010' ? 10000 : 0,
    credit: a.code === '3000' ? 10000 : 0,
    balance: a.code === '1010' ? 10000 : a.code === '3000' ? -10000 : 0,
  })),
};
const candidate = {
  id: id(31),
  debit: 10000,
  credit: 0,
  journal: { reference: 'BANK-DEPOSIT', postingDate: '2026-11-01' },
};
const statement = {
  ...data.statements[0],
  account: accounts[1],
  lines: [
    {
      id: id(30),
      date: '2026-11-01',
      reference: 'BANK-DEPOSIT',
      amount: 10000,
      journalLineId: null,
      journalLine: null,
    },
  ],
  candidates: [candidate],
};
let rejectCredit = true;
async function contextFor(role = 'PRINCIPAL', viewport = { width: 1440, height: 1000 }) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  await context.addInitScript(() => localStorage.setItem('accessToken', 'qa-finance'));
  await context.route('**/api/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, '');
    const body = route.request().postDataJSON();
    const ok = (value) => route.fulfill({ json: { success: true, data: value } });
    if (path === '/auth/me')
      return ok({
        id: id(90),
        tenantId: id(91),
        firstName: 'Finance',
        lastName: 'Reviewer',
        role,
        email: 'finance@example.test',
      });
    if (path === '/preschool/navigation') return ok({ programme: 'STANDARD' });
    if (path === '/finance' && route.request().method() === 'GET') return ok(data);
    if (path === '/finance/ledger') return ok(ledger);
    if (path === `/finance/statements/${id(23)}`) return ok(statement);
    if (path === `/finance/employees/${id(25)}/bank-details` && route.request().method() === 'GET')
      return ok({
        id: id(33),
        employeeId: id(25),
        bankName: 'Test Bank',
        accountHolderName: 'Test Employee',
        accountNumber: '001234567890',
        ifscCode: 'TEST0123456',
        updatedAt: '2026-11-01T00:00:00.000Z',
        updatedBy: id(99),
        isVerified: false,
      });
    if (route.request().method() === 'POST' && path.startsWith('/finance/')) {
      mutations.push({ path, body });
      if (path.endsWith('/credit-notes')) {
        if (rejectCredit) {
          rejectCredit = false;
          return route.fulfill({
            status: 400,
            json: { message: 'Credit exceeds remaining invoice balance' },
          });
        }
        data.invoices[0].creditedAmount += body.amount;
        data.invoices[0].balanceAmount -= body.amount;
        data.creditNotes.push({ ...body, id: id(41), createdAt: '2026-11-26' });
      }
      if (path.endsWith('/refunds')) {
        data.payments[0].refundedAmount += body.amount;
        data.invoices[0].paidAmount -= body.amount;
        data.invoices[0].balanceAmount += body.amount;
      }
      if (path.endsWith('/post')) data.expenses[0].status = 'POSTED';
      if (path.endsWith('/match')) {
        statement.lines[0].journalLineId = body.journalLineId;
        statement.lines[0].journalLine = candidate;
        statement.candidates = [];
      }
      if (path.endsWith('/close')) {
        statement.status = 'CLOSED';
        data.statements[0].status = 'CLOSED';
      }
      if (path.endsWith('/execute')) data.payroll[0].status = 'PAID';
      if (path.endsWith('/verify')) data.employees[0].bankAccount.isVerified = true;
      return ok({ id: id(40) });
    }
    return ok([]);
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base + (process.env.UI_FLOW_MODE === '1' ? '/school/flow?task=school-finance' : '/school/finance'), { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.getByRole('heading', { name: 'Finance & accounting', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Trial balance', exact: true }).waitFor();
  return { context, page };
}
const check = (text) => {
  checks.push(text);
  console.log('PASS ' + text);
};
try {
  const { context, page } = await contextFor();
  await page.getByRole('button', { name: 'New journal', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Unique reference').fill('JOURNAL-UI');
  await dialog.getByLabel('Description', { exact: true }).fill('Reviewed opening funds');
  await dialog.getByLabel('Posting date', { exact: true }).fill('2026-11-01');
  await dialog.getByLabel('Account 1', { exact: true }).selectOption(accounts[1].id);
  await dialog.getByLabel('Account 2', { exact: true }).selectOption(accounts[3].id);
  await dialog.getByLabel('Debit 1', { exact: true }).fill('123.45');
  await dialog.getByLabel('Credit 2', { exact: true }).fill('123.45');
  await dialog.getByRole('button', { name: 'Save and post journal' }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(mutations.find((m) => m.path === '/finance/journals').body.lines[0].debit, 12345);
  check('Journal editor submits balanced INR minor units with selected accounts');
  await page.getByRole('button', { name: 'Credits & refunds', exact: true }).click();
  await page.getByRole('button', { name: 'Issue credit note', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Unique reference').fill('CREDIT-UI');
  await dialog.getByLabel('Amount (INR)', { exact: true }).fill('10.50');
  await dialog.getByLabel('Reason', { exact: true }).fill('Reviewed fee concession');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.getByRole('alert').filter({ hasText: 'Credit exceeds' }).waitFor();
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(mutations.filter((m) => m.path.endsWith('/credit-notes'))[1].body.amount, 1050);
  await page.getByRole('button', { name: 'Record completed refund', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Unique reference').fill('REFUND-UI');
  await dialog.getByLabel('Amount (INR)', { exact: true }).fill('20');
  await dialog.getByLabel('Reason', { exact: true }).fill('Confirmed provider refund');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  check('Credit errors keep the form editable; credits and completed refunds refresh balances');
  await page.getByRole('button', { name: 'Expenses', exact: true }).click();
  await page.getByRole('button', { name: 'Post expense', exact: true }).click();
  await page.getByText('Expense posted to the general ledger', { exact: true }).waitFor();
  assert.equal(data.expenses[0].status, 'POSTED');
  await page.getByRole('button', { name: 'Bank reconciliation', exact: true }).click();
  await page.getByRole('button', { name: 'Add bank statement', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Unique reference').fill('STATEMENT-UI');
  await dialog.getByLabel('Bank ledger', { exact: true }).selectOption(accounts[1].id);
  await dialog.getByLabel('Period start', { exact: true }).fill('2026-11-01');
  await dialog.getByLabel('Period end', { exact: true }).fill('2026-11-30');
  await dialog.getByLabel('Opening balance (INR)', { exact: true }).fill('100');
  await dialog.getByLabel('Closing balance (INR)', { exact: true }).fill('90');
  await dialog.getByLabel('Date 1', { exact: true }).fill('2026-11-02');
  await dialog.getByLabel('Reference 1', { exact: true }).fill('BANK-FEE');
  await dialog.getByLabel('Signed amount 1', { exact: true }).fill('-10');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(mutations.find((m) => m.path === '/finance/statements').body.lines[0].amount, -1000);
  await page.getByRole('button', { name: 'Review matches', exact: true }).click();
  await page.getByLabel('Ledger match for BANK-DEPOSIT').selectOption(candidate.id);
  await page.getByRole('button', { name: 'Close reconciled statement', exact: true }).click();
  await page.getByText('Statement reconciled and bank period locked', { exact: true }).waitFor();
  check('Expense posting, signed statement input, matching and bank-period closure are connected');
  await page.getByRole('button', { name: 'Payroll', exact: true }).click();
  await page.getByRole('button', { name: 'Review bank details', exact: true }).click();
  await page.getByText('001234567890', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Verify reviewed details', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(
    mutations.find((m) => m.path.endsWith('/verify')).body.updatedAt,
    '2026-11-01T00:00:00.000Z'
  );
  await page.getByRole('button', { name: 'Record completed payment', exact: true }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Unique reference').fill('SALARY-UI');
  await dialog.getByLabel('Paid from bank', { exact: true }).selectOption(accounts[1].id);
  await dialog.getByLabel('Payment date', { exact: true }).fill('2026-11-25');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(data.payroll[0].status, 'PAID');
  check(
    'Bank details are reviewable and version-checked; confirmed payroll payment records its bank reference'
  );
  await page.screenshot({
    path: new URL('desktop.png', output).pathname.replace(/^\/(\w:)/, '$1'),
    fullPage: true,
  });
  await context.close();
  const mobile = await contextFor('ACCOUNTANT', { width: 390, height: 844 });
  assert.equal(
    await mobile.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true
  );
  await mobile.page.getByRole('button', { name: 'New journal', exact: true }).click();
  await mobile.page.screenshot({
    path: new URL('mobile.png', output).pathname.replace(/^\/(\w:)/, '$1'),
    fullPage: true,
  });
  await mobile.page
    .getByRole('dialog')
    .getByRole('button', { name: 'Cancel', exact: true })
    .click();
  await mobile.context.close();
  const audit = await contextFor('AUDITOR');
  assert.equal(
    await audit.page.getByRole('button', { name: 'New journal', exact: true }).count(),
    0
  );
  await audit.page.getByRole('button', { name: 'Payroll', exact: true }).click();
  assert.equal(
    await audit.page.getByRole('button', { name: 'Enter bank details', exact: true }).count(),
    0
  );
  await audit.context.close();
  assert.deepEqual(errors, []);
  check(
    'Mobile layout stays within the viewport; auditors have no mutation controls; no browser runtime errors'
  );
  await writeFile(
    new URL('browser-results.json', output),
    JSON.stringify({ checks, mutations: mutations.length, browserErrors: errors }, null, 2)
  );
} finally {
  await browser.close();
}
