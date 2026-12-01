// Real PostgreSQL + Nest HTTP validation, guards and accounting transactions.
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const req = createRequire(path.join(root, 'apps/api/package.json'));
const url = process.env.FINANCE_TEST_DATABASE_URL;
if (!url || !new URL(url).pathname.endsWith('_test'))
  throw Error('Set FINANCE_TEST_DATABASE_URL to a migrated disposable database ending in _test');
process.env.DATABASE_URL = url;
const executedAt = new Date().toISOString();
req('ts-node').register({
  project: path.join(root, 'apps/api/tsconfig.json'),
  transpileOnly: true,
});
req('tsconfig-paths').register({
  baseUrl: path.join(root, 'apps/api'),
  paths: req('./tsconfig.json').compilerOptions.paths,
});
req('reflect-metadata');
const { Test } = req('@nestjs/testing');
const { Reflector } = req('@nestjs/core');
const { PassportModule } = req('@nestjs/passport');
const { JwtService } = req('@nestjs/jwt');
const { ConfigService } = req('@nestjs/config');
const { ValidationPipe, Logger } = req('@nestjs/common');
const { PrismaClient } = req('@prisma/client');
const request = req('supertest');
const source = (file) => require(path.join(root, 'apps/api/src', file));
const { FinanceService } = source('modules/finance/finance.service.ts');
const { FinanceController } = source('modules/finance/finance.controller.ts');
const { FinanceScopeGuard } = source('modules/finance/finance-scope.guard.ts');
const { FeesService } = source('modules/fees/fees.service.ts');
const { FeesController } = source('modules/fees/fees.controller.ts');
const { HrmsService } = source('modules/hrms/hrms.service.ts');
const { HrmsController } = source('modules/hrms/hrms.controller.ts');
const { HrScopeGuard } = source('modules/hrms/hrms-scope.guard.ts');
const { JwtStrategy } = source('modules/auth/strategies/jwt.strategy.ts');
const { PrismaService } = source('database/prisma.service.ts');
const { TenantService } = source('database/tenant.service.ts');
const { TenantResolutionMiddleware } = source('common/middleware/tenant-resolution.middleware.ts');
const { TransformInterceptor } = source('common/interceptors/transform.interceptor.ts');
const { HttpExceptionFilter } = source('common/filters/http-exception.filter.ts');
const { SchoolRecordAccessGuard } = source('common/guards/school-record-access.guard.ts');
const { JwtAuthGuard } = source('common/guards/jwt-auth.guard.ts');
const { RolesGuard } = source('common/guards/roles.guard.ts');
const db = new PrismaClient(),
  tenants = new TenantService(),
  scoped = new PrismaService(tenants);
const tid = randomUUID(),
  otherTid = randomUUID(),
  suffix = randomUUID().slice(0, 8);
const secret = randomUUID(),
  jwt = new JwtService({ secret });
const actors = {},
  checks = [];
let app,
  assertions = 0;
const date = (text) => new Date(text + 'T00:00:00Z');
const check = (text) => {
  checks.push(text);
  console.log('PASS ' + text);
};
async function call(
  method,
  endpoint,
  payload,
  actor = 'accountant',
  status = method === 'post' ? 201 : 200
) {
  const user = actors[actor];
  const token = jwt.sign({ sub: user.id, ver: 0, type: 'access' }, { expiresIn: '1h' });
  let r = request(app.getHttpServer())
    [method]('/api/v1/' + endpoint)
    .set('Authorization', 'Bearer ' + token)
    .set('x-tenant-id', user.tenantId);
  if (payload !== undefined) r = r.send(payload);
  const response = await r;
  assertions++;
  assert.equal(response.status, status, endpoint + ': ' + JSON.stringify(response.body));
  return response.body.data === undefined ? response.body : response.body.data;
}
(async () => {
  Logger.overrideLogger(['error']);
  await db.tenant.createMany({
    data: [tid, otherTid].map((id, i) => ({
      id,
      name: 'Finance fixture ' + i,
      subdomain: 'fin-' + suffix + i,
      contactEmail: 'fixture@example.test',
      contactPhone: '000',
    })),
  });
  for (const [key, role, tenantId] of [
    ['accountant', 'ACCOUNTANT', tid],
    ['manager', 'PRINCIPAL', tid],
    ['parent', 'PARENT', tid],
    ['teacher', 'TEACHER', tid],
    ['auditor', 'AUDITOR', tid],
    ['foreign', 'ACCOUNTANT', otherTid],
  ]) {
    actors[key] = await db.user.create({
      data: {
        tenantId,
        firstName: 'Finance',
        lastName: key,
        email: `${key}-${suffix}@example.test`,
        passwordHash: randomUUID(),
        role,
      },
    });
  }
  const module = await Test.createTestingModule({
    imports: [PassportModule],
    controllers: [FinanceController, FeesController, HrmsController],
    providers: [
      FinanceService,
      FeesService,
      HrmsService,
      FinanceScopeGuard,
      SchoolRecordAccessGuard,
      HrScopeGuard,
      JwtStrategy,
      { provide: TenantService, useValue: tenants },
      { provide: PrismaService, useValue: scoped },
      { provide: ConfigService, useValue: new ConfigService({ JWT_SECRET: secret }) },
    ],
  }).compile();
  app = module.createNestApplication({ logger: false });
  app.use((http, _res, next) =>
    tenants.run(() => new TenantResolutionMiddleware(scoped, tenants).use(http, _res, next))
  );
  app.setGlobalPrefix('api/v1');
  app.useGlobalGuards(new JwtAuthGuard(new Reflector()), new RolesGuard(new Reflector()));
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })
  );
  app.useGlobalInterceptors(new TransformInterceptor());
  app.useGlobalFilters(new HttpExceptionFilter());
  await app.init();
  await call('get', 'finance', undefined, 'parent', 403);
  await call('get', 'finance', undefined, 'teacher', 403);
  await call('get', 'finance', undefined, 'auditor');
  await call('post', 'finance/initialize', {}, 'auditor', 403);
  await call('post', 'finance/initialize', {});
  const accounts = (await call('get', 'finance')).accounts;
  const account = (code) => accounts.find((a) => a.code === code).id;
  const foreign = await db.financeAccount.create({
    data: {
      tenantId: otherTid,
      code: 'FOREIGN',
      name: 'Foreign bank',
      type: 'ASSET',
      isBank: true,
    },
  });
  await call(
    'post',
    'finance/journals',
    {
      reference: 'CROSS-SCHOOL',
      description: 'Cross school blocked',
      postingDate: '2026-01-01',
      lines: [
        { accountId: foreign.id, debit: 100, credit: 0 },
        { accountId: account('3000'), debit: 0, credit: 100 },
      ],
    },
    'accountant',
    400
  );
  check('Finance role guards, auditor read-only access and foreign account rejection');

  const year = await db.academicYear.create({
    data: {
      tenantId: tid,
      name: 'Finance year',
      startDate: date('2026-01-01'),
      endDate: date('2026-12-31'),
    },
  });
  const term = await db.term.create({
    data: {
      tenantId: tid,
      academicYearId: year.id,
      name: 'Finance term',
      termNumber: 1,
      startDate: date('2026-01-01'),
      endDate: date('2026-12-31'),
    },
  });
  async function invoice(amount) {
    const student = await db.student.create({
      data: {
        tenantId: tid,
        admissionNumber: randomUUID(),
        firstName: 'Test',
        lastName: 'Pupil',
        gender: 'FEMALE',
        dateOfBirth: date('2020-01-01'),
        admissionDate: date('2026-01-01'),
      },
    });
    return call('post', 'fees/invoices', {
      studentId: student.id,
      termId: term.id,
      items: [{ description: 'Tuition', amount, feeCategory: 'TUITION' }],
    });
  }
  const inv = await invoice(100000);
  assert.equal(
    await db.financeJournal.count({
      where: { tenantId: tid, source: 'INVOICE', sourceId: inv.id },
    }),
    1
  );
  const paymentBody = {
    invoiceId: inv.id,
    amount: 60000,
    reference: 'RECEIPT-ONE',
    paymentMethod: 'BANK_TRANSFER',
    paymentDate: '2026-11-01',
  };
  const [p1, p2] = await Promise.all([
    call('post', 'fees/payments', paymentBody),
    call('post', 'fees/payments', paymentBody),
  ]);
  assert.equal(p1.id, p2.id);
  assert.equal(await db.financeJournal.count({ where: { tenantId: tid, source: 'PAYMENT' } }), 1);
  assert.equal((await db.invoice.findUnique({ where: { id: inv.id } })).paidAmount, 60000);
  assert.equal(p1.processedBy, actors.accountant.id);
  const credit = { reference: 'CN-ONE', amount: 10000, reason: 'Approved tuition reduction' };
  const c = await call('post', `finance/invoices/${inv.id}/credit-notes`, credit);
  assert.equal((await call('post', `finance/invoices/${inv.id}/credit-notes`, credit)).id, c.id);
  await call(
    'post',
    `finance/invoices/${inv.id}/credit-notes`,
    { ...credit, amount: 1 },
    'accountant',
    409
  );
  const refund = { reference: 'REFUND-ONE', amount: 20000, reason: 'Confirmed bank refund' };
  const r = await call('post', `finance/payments/${p1.id}/refunds`, refund);
  assert.equal((await call('post', `finance/payments/${p1.id}/refunds`, refund)).id, r.id);
  const after = await db.invoice.findUnique({ where: { id: inv.id } });
  assert.deepEqual(
    [after.paidAmount, after.creditedAmount, after.balanceAmount],
    [40000, 10000, 50000]
  );
  const overRefunds = await Promise.all(
    [1, 2].map((i) =>
      call(
        'post',
        `finance/payments/${p1.id}/refunds`,
        { reference: 'RACE-REF-' + i, amount: 25000, reason: 'Concurrent confirmed refund' },
        'accountant',
        undefined
      )
        .then(() => 201)
        .catch((e) => {
          if (e.actual === 400) return 400;
          throw e;
        })
    )
  );
  assert.deepEqual(overRefunds.sort(), [201, 400]);
  await call('post', `finance/payments/${p1.id}/refunds`, {
    reference: 'FINAL-REF',
    amount: 15000,
    reason: 'Final confirmed refund',
  });
  assert.equal((await db.payment.findUnique({ where: { id: p1.id } })).status, 'REFUNDED');
  assert.equal((await call('post', 'fees/payments', paymentBody)).id, p1.id);
  assert.equal((await db.invoice.findUnique({ where: { id: inv.id } })).paidAmount, 0);
  await call('post', `finance/invoices/${inv.id}/credit-notes`, credit, 'foreign', 404);
  await call('patch', `fees/invoices/${inv.id}/cancel`, undefined, 'manager', 400);
  check(
    'Invoice and receipt postings commit atomically; refunds and credits update balances, reject over-refunds and survive duplicate concurrent retries'
  );

  const creditInvoice = await invoice(10000);
  const responses = await Promise.all(
    [1, 2].map(async (i) => {
      const result = await request(app.getHttpServer())
        .post(`/api/v1/finance/invoices/${creditInvoice.id}/credit-notes`)
        .set(
          'Authorization',
          'Bearer ' + jwt.sign({ sub: actors.accountant.id, ver: 0, type: 'access' })
        )
        .set('x-tenant-id', tid)
        .send({ reference: 'RACE-CN-' + i, amount: 7000, reason: 'Concurrent fee reduction' });
      assertions++;
      return result.status;
    })
  );
  assert.deepEqual(responses.sort(), [201, 400]);
  const cancel = await invoice(1500);
  await call('patch', `fees/invoices/${cancel.id}/cancel`, undefined, 'manager');
  await call('patch', `fees/invoices/${cancel.id}/cancel`, undefined, 'manager');
  assert.equal(
    await db.financeJournal.count({
      where: { tenantId: tid, source: 'INVOICE_CANCEL', sourceId: cancel.id },
    }),
    1
  );
  const summary = await call('get', 'fees/reports/financial-summary');
  assert.equal(summary.totalCredited, 17000);
  assert.equal(summary.outstanding, 93000);
  check(
    'Concurrent credits cannot exceed remaining debt; cancellation reverses once and fee summaries subtract credits'
  );

  const expense = await call('post', 'finance/expenses', {
    reference: 'EXP-ONE',
    payee: 'Supplier',
    description: 'Confirmed stationery payment',
    amount: 2000,
    expenseDate: '2026-11-02',
    expenseAccountId: account('5000'),
    settlementAccountId: account('1010'),
  });
  assert.equal(await db.financeJournal.count({ where: { tenantId: tid, source: 'EXPENSE' } }), 0);
  await call('post', `finance/expenses/${expense.id}/post`, {});
  await call('post', `finance/expenses/${expense.id}/post`, {});
  assert.equal(await db.financeJournal.count({ where: { tenantId: tid, source: 'EXPENSE' } }), 1);
  const journal = {
    reference: 'OPEN-BANK',
    description: 'Opening bank funding',
    postingDate: '2026-01-01',
    lines: [
      { accountId: account('1010'), debit: 200000, credit: 0 },
      { accountId: account('3000'), debit: 0, credit: 200000 },
    ],
  };
  await call(
    'post',
    'finance/journals',
    {
      ...journal,
      reference: 'UNBALANCED',
      lines: [{ ...journal.lines[0], debit: 200001 }, journal.lines[1]],
    },
    'accountant',
    400
  );
  const j = await call('post', 'finance/journals', journal);
  assert.equal((await call('post', 'finance/journals', journal)).id, j.id);
  await call(
    'post',
    'finance/journals',
    { ...journal, description: 'A different purpose' },
    'accountant',
    409
  );
  const reversible = await call('post', 'finance/journals', {
    ...journal,
    reference: 'REVERSIBLE',
    lines: [
      { accountId: account('1000'), debit: 100, credit: 0 },
      { accountId: account('3000'), debit: 0, credit: 100 },
    ],
  });
  const rev = await call('post', `finance/journals/${reversible.id}/reverse`, {
    reason: 'Correct manual posting',
  });
  assert.equal(
    (
      await call('post', `finance/journals/${reversible.id}/reverse`, {
        reason: 'Correct manual posting',
      })
    ).id,
    rev.id
  );
  await assert.rejects(
    db.financeJournal.update({ where: { id: j.id }, data: { description: 'Tampered' } }),
    /immutable/
  );
  await assert.rejects(
    db.financeJournalLine.update({ where: { id: j.lines[0].id }, data: { debit: 1 } }),
    /immutable/
  );
  await assert.rejects(
    db.financeJournal.create({
      data: {
        tenantId: tid,
        source: 'BAD_DB_WRITER',
        sourceId: randomUUID(),
        reference: 'BAD',
        description: 'Unbalanced direct write',
        postingDate: new Date(),
        lines: {
          create: [
            { accountId: account('1010'), debit: 1 },
            { accountId: account('3000'), credit: 2 },
          ],
        },
      },
    }),
    /balanced/
  );
  check(
    'Expense review/posting and journal idempotency; PostgreSQL rejects edits and unbalanced direct journal inserts'
  );
  await assert.rejects(
    db.financeJournalLine.createMany({
      data: [
        { tenantId: tid, journalId: j.id, accountId: account('1010'), debit: 100 },
        { tenantId: tid, journalId: j.id, accountId: account('3000'), credit: 100 },
      ],
    }),
    /immutable/
  );
  const toVoid = await call('post', 'finance/expenses', {
    reference: 'VOID-TEST',
    payee: 'Supplier',
    description: 'Incorrect draft expense',
    amount: 100,
    expenseDate: '2026-11-02',
    expenseAccountId: account('5000'),
    settlementAccountId: account('1000'),
  });
  await call('post', `finance/expenses/${toVoid.id}/post`, {});
  await call('post', `finance/expenses/${toVoid.id}/void`, { reason: 'Correct erroneous expense' });
  await call('post', `finance/expenses/${toVoid.id}/void`, { reason: 'Correct erroneous expense' });
  assert.equal(
    await db.financeJournal.count({
      where: { tenantId: tid, source: 'EXPENSE_VOID', sourceId: toVoid.id },
    }),
    1
  );
  await call('post', `finance/expenses/${toVoid.id}/post`, {}, 'accountant', 409);
  check('Posted journals reject appended lines; expense corrections create one immutable reversal');

  const employee = await db.employee.create({
    data: {
      tenantId: tid,
      employeeCode: 'PAY-ONE',
      firstName: 'Salary',
      lastName: 'Employee',
      email: suffix + '@example.test',
    },
  });
  const period = await db.payrollPeriod.create({
    data: {
      tenantId: tid,
      year: 2026,
      month: 10,
      startDate: date('2026-10-01'),
      endDate: date('2026-10-31'),
      totalWorkingDays: 22,
    },
  });
  const run = await db.payrollRun.create({
    data: {
      tenantId: tid,
      periodId: period.id,
      totalEmployees: 1,
      totalGrossSalary: 1000,
      totalDeductions: 100,
      totalNetSalary: 900,
      payslips: {
        create: {
          tenantId: tid,
          employeeId: employee.id,
          month: 10,
          year: 2026,
          workedDays: 22,
          grossSalary: 1000,
          totalDeductions: 100,
          netSalary: 900,
          breakdown: {},
          status: 'DRAFT',
        },
      },
    },
  });
  await db.auditLog.create({
    data: {
      tenantId: tid,
      userId: actors.accountant.id,
      entityType: 'hrms',
      entityId: run.id,
      action: 'HR_PAYROLL_DRAFTED',
    },
  });
  await call(
    'post',
    `finance/payroll/${run.id}/execute`,
    { reference: 'DRAFT-PAY', accountId: account('1010'), paymentDate: '2026-11-03' },
    'accountant',
    409
  );
  await call('post', `hrms/payroll/runs/${run.id}/approve`, {}, 'manager');
  assert.equal(
    await db.financeJournal.count({
      where: { tenantId: tid, source: 'PAYROLL', sourceId: run.id },
    }),
    1
  );
  await call('get', `finance/payroll/${run.id}/bank-file`, undefined, 'accountant', 409);
  const bankDetails = {
    accountHolderName: 'Salary Employee',
    accountNumber: '001234567890',
    bankName: 'School Test Bank',
    ifscCode: 'TEST0123456',
  };
  await call('post', `finance/employees/${employee.id}/bank-details`, bankDetails);
  const review = await call('get', `finance/employees/${employee.id}/bank-details`);
  await call(
    'post',
    `finance/employees/${employee.id}/bank-details/verify`,
    { updatedAt: review.updatedAt },
    'accountant',
    403
  );
  await call(
    'post',
    `finance/employees/${employee.id}/bank-details/verify`,
    { updatedAt: '2020-01-01' },
    'manager',
    409
  );
  await call(
    'post',
    `finance/employees/${employee.id}/bank-details/verify`,
    { updatedAt: review.updatedAt },
    'manager'
  );
  const csvResponse = await request(app.getHttpServer())
    .get(`/api/v1/finance/payroll/${run.id}/bank-file`)
    .set(
      'Authorization',
      'Bearer ' + jwt.sign({ sub: actors.accountant.id, ver: 0, type: 'access' })
    )
    .set('x-tenant-id', tid);
  assert.equal(csvResponse.status, 200);
  assert.match(csvResponse.text, /001234567890/);
  assert.match(csvResponse.text, /900\.00/);
  const disbursement = {
    reference: 'BANK-SALARY-ONE',
    accountId: account('1010'),
    paymentDate: '2026-11-03',
  };
  await Promise.all([
    call('post', `finance/payroll/${run.id}/execute`, disbursement),
    call('post', `finance/payroll/${run.id}/execute`, disbursement),
  ]);
  const payslip = await db.payslip.findFirst({ where: { runId: run.id } });
  assert.equal(payslip.status, 'PAID');
  assert.equal(payslip.paymentReference, disbursement.reference);
  assert.equal((await db.payrollRun.findUnique({ where: { id: run.id } })).status, 'PAID');
  assert.equal(
    await db.financeJournal.count({
      where: { tenantId: tid, source: 'PAYROLL_PAYMENT', sourceId: run.id },
    }),
    1
  );
  check(
    'Payroll approval accrues liabilities, bank details require independent fresh review, export uses verified details and repeated execution pays once'
  );

  // Adjustments use PostgreSQL-generated creation timestamps as their posting dates.
  // Include the real run date as well as the historical billing/payroll fixtures.
  const end = [executedAt.slice(0, 10), '2026-11-30'].sort().at(-1);
  const correctionBank = await call('post', 'finance/accounts', {
    code: '1020',
    name: 'Correction test bank',
    type: 'ASSET',
    isBank: true,
  });
  const badStatement = await call('post', 'finance/statements', {
    reference: 'INCORRECT-IMPORT',
    accountId: correctionBank.id,
    startDate: '2026-01-01',
    endDate: end,
    openingBalance: 1,
    closingBalance: 1,
    lines: [],
  });
  await call('post', `finance/statements/${badStatement.id}/close`, {}, 'accountant', 409);
  await call('post', `finance/statements/${badStatement.id}/cancel`, {
    reason: 'Correct opening balance',
  });
  await call('post', `finance/statements/${badStatement.id}/close`, {}, 'accountant', 409);
  await call('post', 'finance/statements', {
    reference: 'CORRECTED-IMPORT',
    accountId: correctionBank.id,
    startDate: '2026-01-01',
    endDate: end,
    openingBalance: 0,
    closingBalance: 0,
    lines: [],
  });
  check(
    'Incorrect statement balances cannot close; cancelled imports retain audit history and release the period for correction'
  );
  const bankLines = await db.financeJournalLine.findMany({
    where: { tenantId: tid, accountId: account('1010') },
    include: { journal: true },
  });
  const statementPayload = {
    reference: 'BANK-STATEMENT-ONE',
    accountId: account('1010'),
    startDate: '2026-01-01',
    endDate: end,
    openingBalance: 0,
    closingBalance: bankLines.reduce((n, l) => n + l.debit - l.credit, 0),
    lines: bankLines.map((l) => ({
      date: l.journal.postingDate.toISOString().slice(0, 10),
      reference: l.journal.reference,
      amount: l.debit - l.credit,
    })),
  };
  const statement = await call('post', 'finance/statements', statementPayload);
  await call(
    'post',
    'finance/statements',
    { ...statementPayload, reference: 'OVERLAP-STATEMENT' },
    'accountant',
    409
  );
  await call('post', `finance/statements/${statement.id}/close`, {}, 'accountant', 409);
  const detail = await call('get', `finance/statements/${statement.id}`);
  await call(
    'post',
    `finance/statements/${statement.id}/lines/${detail.lines[0].id}/match`,
    { journalLineId: j.lines.find((l) => l.credit > 0).id },
    'accountant',
    400
  );
  const used = new Set();
  for (const line of detail.lines) {
    const match = bankLines.find(
      (l) =>
        !used.has(l.id) &&
        l.journal.reference === line.reference &&
        l.debit - l.credit === line.amount
    );
    used.add(match.id);
    await call('post', `finance/statements/${statement.id}/lines/${line.id}/match`, {
      journalLineId: match.id,
    });
  }
  await call('post', `finance/statements/${statement.id}/close`, {});
  await call('post', `finance/statements/${statement.id}/close`, {});
  await call(
    'post',
    `finance/statements/${statement.id}/lines/${detail.lines[0].id}/match`,
    { journalLineId: null },
    'accountant',
    409
  );
  await call(
    'post',
    'finance/journals',
    { ...journal, reference: 'BACKDATED-BANK', postingDate: '2026-11-01' },
    'accountant',
    409
  );
  const journalsBefore = await db.financeJournal.count({ where: { tenantId: tid } });
  await call('post', 'finance/sync', {});
  await call('post', 'finance/sync', {});
  assert.equal(await db.financeJournal.count({ where: { tenantId: tid } }), journalsBefore);
  check(
    'Bank matching validates balances, rejects overlap/unmatched closure, locks reconciled periods and historical import is idempotent'
  );

  const report = await call('get', 'finance/ledger?pageSize=200');
  const debit = report.trialBalance.reduce((n, a) => n + a.debit, 0),
    creditTotal = report.trialBalance.reduce((n, a) => n + a.credit, 0);
  assert.equal(debit, creditTotal);
  assert.equal(report.trialBalance.find((a) => a.code === '1100').balance, 93000);
  assert.equal(report.trialBalance.find((a) => a.code === '2100').balance, 0);
  assert.equal(report.trialBalance.find((a) => a.code === '2110').balance, -10000);
  assert.equal((await call('get', 'finance', undefined, 'foreign')).creditNotes.length, 0);
  const filtered = await call(
    'get',
    `finance/ledger?accountId=${account('1010')}&from=2026-11-01&to=${end}&pageSize=2`
  );
  assert.equal(filtered.lines.length, 2);
  assert.equal(filtered.trialBalance[0].openingBalance, 200000);
  assert.equal(filtered.trialBalance[0].balance, 108000);
  check(
    'Trial balance agrees with student debt and payroll liabilities; ledger filters, opening balances, pagination and tenant reads agree'
  );
  const output = path.join(root, 'qa/finance');
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(
    path.join(output, 'database-results.json'),
    JSON.stringify(
      {
        checks,
        executedAt,
        statementEnd: end,
        httpAssertions: assertions,
        fixtures: 'Disposable PostgreSQL only; immutable finance fixtures retained',
        tenantId: tid,
      },
      null,
      2
    )
  );
  console.log(JSON.stringify({ checks: checks.length, httpAssertions: assertions }, null, 2));
})()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (app) await app.close();
    await scoped.$disconnect();
    await db.$disconnect();
  });
