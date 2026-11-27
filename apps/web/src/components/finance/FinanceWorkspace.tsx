'use client';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/contexts/AuthContext';
import { messageFor, dateLabel } from '@/lib/workspace';
import { PageHeading, Panel, StatusPill } from '@/components/WorkspaceUI';
import { Button } from '@/components/ui';
import { Field, FinanceForm, FinanceFormSpec, inputClass } from './FinanceForm';

const money = (value: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
const writers = ['SUPER_ADMIN', 'SCHOOL_OWNER', 'PRINCIPAL', 'SCHOOL_ADMIN', 'ACCOUNTANT'];
const field = (key: string, label: string, type = 'text'): Field => ({ key, label, type });
const ref = field('reference', 'Unique reference');
const reason = field('reason', 'Reason', 'textarea');
const amount = field('amount', 'Amount (INR)', 'money');
const tabs = ['Ledger', 'Credits & refunds', 'Expenses', 'Bank reconciliation', 'Payroll'] as const;
type Tab = (typeof tabs)[number];
function Table({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left">
        <thead>
          <tr>
            {headings.map((h) => (
              <th className="p-3 border-b font-semibold" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, n) => (
                <td className="p-3 border-b align-top" key={n}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className="p-5 text-gray-600">No records yet.</p>}
    </div>
  );
}
export function FinanceWorkspace() {
  const { user } = useAuth();
  const writable = writers.includes(user?.role || ''),
    manager = writable && user?.role !== 'ACCOUNTANT';
  const [tab, setTab] = useState<Tab>('Ledger'),
    [data, setData] = useState<any>(null),
    [ledger, setLedger] = useState<any>(null);
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  const [form, setForm] = useState<FinanceFormSpec | null>(null),
    [statement, setStatement] = useState<any>(null);
  const [bankReview, setBankReview] = useState<any>(null);
  const [accountId, setAccountId] = useState(''),
    [from, setFrom] = useState(''),
    [to, setTo] = useState(''),
    [page, setPage] = useState(1);
  const load = useCallback(async () => {
    const response = await apiClient.get('/finance');
    setData(response.data);
  }, []);
  const loadLedger = useCallback(async () => {
    const response = await apiClient.get('/finance/ledger', {
      params: {
        ...(accountId ? { accountId } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        page,
      },
    });
    setLedger(response.data);
  }, [accountId, from, to, page]);
  useEffect(() => {
    void load().catch((e) => setError(messageFor(e)));
  }, [load]);
  useEffect(() => {
    let active = true;
    setLedger(null);
    void apiClient
      .get('/finance/ledger', {
        params: {
          ...(accountId ? { accountId } : {}),
          ...(from ? { from } : {}),
          ...(to ? { to } : {}),
          page,
        },
      })
      .then((r) => {
        if (active) setLedger(r.data);
      })
      .catch((e) => {
        if (active) setError(messageFor(e));
      });
    return () => {
      active = false;
    };
  }, [accountId, from, to, page]);
  async function refresh() {
    await Promise.all([load(), loadLedger()]);
    if (statement) setStatement((await apiClient.get('/finance/statements/' + statement.id)).data);
  }
  async function act(path: string, payload: object = {}, success = 'Saved successfully') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiClient.post('/finance/' + path, payload);
      setNotice(success);
      await refresh();
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  async function inspect(id: string) {
    setBusy(true);
    setError('');
    try {
      setStatement((await apiClient.get('/finance/statements/' + id)).data);
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  async function download(id: string) {
    setBusy(true);
    setError('');
    try {
      const response = await apiClient.get('/finance/payroll/' + id + '/bank-file', {
        responseType: 'blob',
      });
      const url = URL.createObjectURL(response.data),
        a = document.createElement('a');
      a.href = url;
      a.download = 'payroll-bank-' + id + '.csv';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e: any) {
      if (e.response?.data instanceof Blob) {
        try {
          e.response.data = JSON.parse(await e.response.data.text());
        } catch {
          /* Use the general request error. */
        }
      }
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  async function inspectBank(employeeId: string) {
    setBusy(true);
    setError('');
    try {
      setBankReview(
        (await apiClient.get('/finance/employees/' + employeeId + '/bank-details')).data
      );
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  const accountField = (key: string, label: string, filter = (_a: any) => true): Field => ({
    key,
    label,
    options: (data?.accounts || [])
      .filter(filter)
      .map((a: any) => ({ value: a.id, label: a.code + ' · ' + a.name })),
  });
  const open = (spec: FinanceFormSpec) => {
    setError('');
    setNotice('');
    setForm(spec);
  };
  const action = (label: string, onClick: () => void) => (
    <Button size="sm" variant="outline" disabled={busy} onClick={onClick}>
      {label}
    </Button>
  );
  return (
    <div className="space-y-5">
      <PageHeading
        title="Finance & accounting"
        description="Fee adjustments, balanced journals, expenses, bank reconciliation and payroll payments."
        actions={
          <>
            <Link className="btn btn-outline" href="/school/fees">
              Fee invoices
            </Link>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                setError('');
                void refresh().catch((e) => setError(messageFor(e)));
              }}
            >
              Refresh
            </Button>
          </>
        }
      />
      {error && (
        <p role="alert" className="border border-red-200 rounded-xl p-4 text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="border border-green-200 rounded-xl p-4 text-green-800">
          {notice}
        </p>
      )}
      {!data ? (
        <p role="status">Loading finance records…</p>
      ) : (
        <>
          {writable && (
            <div className="flex flex-wrap gap-3">
              {!data.accounts.length && (
                <Button
                  disabled={busy}
                  onClick={() => void act('initialize', {}, 'Default chart of accounts created')}
                >
                  Set up accounts
                </Button>
              )}
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void act(
                    'sync',
                    {},
                    'Existing invoices, receipts and approved payroll imported. Repeated imports do not duplicate postings.'
                  )
                }
              >
                Import existing billing & payroll
              </Button>
              <span className="text-sm text-gray-600 self-center">
                Import historical records before reconciling your first bank statement.
              </span>
            </div>
          )}
          <div className="flex gap-2 flex-wrap" role="group" aria-label="Finance sections">
            {tabs.map((t) => (
              <Button
                key={t}
                variant={tab === t ? 'primary' : 'outline'}
                onClick={() => setTab(t)}
                aria-pressed={tab === t}
              >
                {t}
              </Button>
            ))}
          </div>
          {tab === 'Ledger' && (
            <>
              <div className="flex flex-wrap gap-3 items-end">
                <label className="text-sm">
                  Account
                  <select
                    className={inputClass}
                    value={accountId}
                    onChange={(e) => {
                      setPage(1);
                      setAccountId(e.target.value);
                    }}
                  >
                    <option value="">All accounts</option>
                    {data.accounts.map((a: any) => (
                      <option key={a.id} value={a.id}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  From
                  <input
                    className={inputClass}
                    type="date"
                    value={from}
                    onChange={(e) => {
                      setPage(1);
                      setFrom(e.target.value);
                    }}
                  />
                </label>
                <label className="text-sm">
                  Through
                  <input
                    className={inputClass}
                    type="date"
                    value={to}
                    onChange={(e) => {
                      setPage(1);
                      setTo(e.target.value);
                    }}
                  />
                </label>
                {writable && (
                  <>
                    <Button
                      disabled={busy || !data.accounts.length}
                      onClick={() =>
                        open({
                          title: 'Post journal entry',
                          path: 'journals',
                          kind: 'journal',
                          fields: [
                            ref,
                            field('description', 'Description', 'textarea'),
                            field('postingDate', 'Posting date', 'date'),
                          ],
                          description:
                            'Debits must equal credits. Posted entries are permanent; use a reversal to correct a manual entry.',
                        })
                      }
                    >
                      New journal
                    </Button>
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() =>
                        open({
                          title: 'Create ledger account',
                          path: 'accounts',
                          fields: [
                            field('code', 'Account code (A–Z, 0–9)'),
                            field('name', 'Account name'),
                            field('isBank', 'Bank account', 'checkbox'),
                            {
                              key: 'type',
                              label: 'Account type',
                              options: ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'].map(
                                (v) => ({ value: v, label: v })
                              ),
                            },
                          ],
                        })
                      }
                    >
                      New account
                    </Button>
                  </>
                )}
              </div>
              {!ledger ? (
                <p role="status">Loading ledger…</p>
              ) : (
                <>
                  <Panel
                    title="Trial balance"
                    subtitle="Balances are debit minus credit. Income, liabilities and equity usually carry credit balances."
                  >
                    <Table
                      headings={[
                        'Account',
                        'Opening balance',
                        'Debits',
                        'Credits',
                        'Closing balance',
                      ]}
                      rows={ledger.trialBalance.map((a: any) => [
                        a.code + ' · ' + a.name,
                        money(a.openingBalance),
                        money(a.debit),
                        money(a.credit),
                        money(a.balance),
                      ])}
                    />
                  </Panel>
                  <Panel
                    title="General ledger"
                    subtitle={`${ledger.total} lines · posted entries and source references`}
                  >
                    <Table
                      headings={[
                        'Date',
                        'Reference / source',
                        'Account',
                        'Debit',
                        'Credit',
                        'Action',
                      ]}
                      rows={ledger.lines.map((l: any) => [
                        dateLabel(l.journal.postingDate),
                        <span key={l.id}>
                          {l.journal.reference}
                          <small className="block text-gray-500">
                            {l.journal.source} · {l.journal.description}
                          </small>
                        </span>,
                        l.account.name,
                        money(l.debit),
                        money(l.credit),
                        writable && l.journal.source === 'MANUAL'
                          ? action('Reverse journal', () =>
                              open({
                                title: 'Reverse manual journal',
                                path: `journals/${l.journalId}/reverse`,
                                fields: [reason],
                                description:
                                  'Creates an opposite posting dated today. The original entry stays in the ledger.',
                              })
                            )
                          : '—',
                      ])}
                    />
                    <div className="p-3 flex gap-4 items-center">
                      <Button
                        variant="outline"
                        disabled={page === 1}
                        onClick={() => setPage(page - 1)}
                      >
                        Previous
                      </Button>
                      <span>Page {page}</span>
                      <Button
                        variant="outline"
                        disabled={page * ledger.pageSize >= ledger.total}
                        onClick={() => setPage(page + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </Panel>
                </>
              )}
            </>
          )}
          {tab === 'Credits & refunds' && (
            <>
              <Panel
                title="Invoice credit notes"
                subtitle="Credit notes waive unpaid fees. For paid fees, record the completed refund first, then credit the reopened balance."
              >
                <Table
                  headings={['Invoice / student', 'Net paid', 'Credited', 'Outstanding', 'Action']}
                  rows={data.invoices.map((i: any) => [
                    <span key={i.id}>
                      {i.invoiceNumber}
                      <small className="block">
                        {i.student.firstName} {i.student.lastName}
                      </small>
                    </span>,
                    money(i.paidAmount),
                    money(i.creditedAmount),
                    money(i.balanceAmount),
                    writable && i.balanceAmount > 0
                      ? action('Issue credit note', () =>
                          open({
                            title: 'Issue credit note · ' + i.invoiceNumber,
                            path: `invoices/${i.id}/credit-notes`,
                            fields: [ref, amount, reason],
                            description:
                              'This reduces fees due and fee income. Maximum ' +
                              money(i.balanceAmount) +
                              '.',
                          })
                        )
                      : '—',
                  ])}
                />
              </Panel>
              <Panel
                title="Receipt refunds"
                subtitle="Record refunds after the cash, bank or payment provider has returned the money. Enter the completed refund reference; this records the accounting and reopens the invoice balance."
              >
                <Table
                  headings={['Receipt reference', 'Invoice', 'Received', 'Refunded', 'Action']}
                  rows={data.payments.map((p: any) => [
                    p.reference,
                    p.invoice.invoiceNumber,
                    money(p.amount),
                    money(p.refundedAmount),
                    writable && p.amount > p.refundedAmount
                      ? action('Record completed refund', () =>
                          open({
                            title: 'Record completed refund',
                            path: `payments/${p.id}/refunds`,
                            fields: [ref, amount, reason],
                            description:
                              'Maximum ' +
                              money(p.amount - p.refundedAmount) +
                              '. Money must already have been returned through the original payment channel.',
                          })
                        )
                      : '—',
                  ])}
                />
              </Panel>
              <Panel title="Adjustment history">
                <Table
                  headings={['Type', 'Reference', 'Amount', 'Reason', 'Date']}
                  rows={[
                    ...data.creditNotes.map((r: any) => ({ ...r, kind: 'Credit note' })),
                    ...data.refunds.map((r: any) => ({ ...r, kind: 'Refund' })),
                  ]
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                    .map((r) => [
                      r.kind,
                      r.reference,
                      money(r.amount),
                      r.reason,
                      dateLabel(r.createdAt),
                    ])}
                />
              </Panel>
              <p className="text-sm text-gray-500">
                Showing the most recent 500 invoices and receipts, and 200 of each adjustment type.
              </p>
            </>
          )}
          {tab === 'Expenses' && (
            <>
              {writable && (
                <Button
                  disabled={busy || !data.accounts.length}
                  onClick={() =>
                    open({
                      title: 'Draft expense',
                      path: 'expenses',
                      fields: [
                        ref,
                        field('payee', 'Payee'),
                        field('description', 'Description', 'textarea'),
                        amount,
                        field('expenseDate', 'Payment date', 'date'),
                        accountField(
                          'expenseAccountId',
                          'Expense account',
                          (a) => a.type === 'EXPENSE'
                        ),
                        accountField(
                          'settlementAccountId',
                          'Paid from',
                          (a) => a.isBank || a.code === '1000'
                        ),
                      ],
                      description:
                        'Draft a paid expense, review the details, then post it to the ledger.',
                    })
                  }
                >
                  New expense
                </Button>
              )}
              <Panel title="Expense posting">
                <Table
                  headings={['Reference', 'Payee / description', 'Amount', 'Status', 'Action']}
                  rows={data.expenses.map((e: any) => [
                    e.reference,
                    e.payee + ' · ' + e.description,
                    money(e.amount),
                    <StatusPill key={e.id} value={e.status} />,
                    writable && e.status !== 'VOID' ? (
                      <div key={e.id} className="flex flex-wrap gap-2">
                        {e.status === 'DRAFT' &&
                          action(
                            'Post expense',
                            () =>
                              void act(
                                `expenses/${e.id}/post`,
                                {},
                                'Expense posted to the general ledger'
                              )
                          )}
                        {action('Void expense', () =>
                          open({
                            title: 'Void expense',
                            path: `expenses/${e.id}/void`,
                            fields: [reason],
                            description:
                              'Reverses a posted expense in the current period. This does not request a supplier refund.',
                          })
                        )}
                      </div>
                    ) : (
                      '—'
                    ),
                  ])}
                />
              </Panel>
            </>
          )}
          {tab === 'Bank reconciliation' && (
            <>
              {writable && (
                <Button
                  disabled={busy || !data.accounts.length}
                  onClick={() =>
                    open({
                      title: 'Import bank statement',
                      path: 'statements',
                      kind: 'statement',
                      fields: [
                        ref,
                        accountField('accountId', 'Bank ledger', (a) => a.isBank),
                        field('startDate', 'Period start', 'date'),
                        field('endDate', 'Period end', 'date'),
                        field('openingBalance', 'Opening balance (INR)', 'money'),
                        field('closingBalance', 'Closing balance (INR)', 'money'),
                      ],
                      description:
                        'Enter transactions from the bank statement. Deposits are positive and withdrawals negative. Periods for the same bank cannot overlap.',
                    })
                  }
                >
                  Add bank statement
                </Button>
              )}
              <Panel title="Bank statements">
                <Table
                  headings={['Reference', 'Period', 'Closing balance', 'Status', 'Action']}
                  rows={data.statements.map((s: any) => [
                    s.reference,
                    `${dateLabel(s.startDate)} – ${dateLabel(s.endDate)}`,
                    money(s.closingBalance),
                    <StatusPill key={s.id} value={s.status} />,
                    action('Review matches', () => void inspect(s.id)),
                  ])}
                />
              </Panel>
              {statement && (
                <Panel
                  title={'Reconcile · ' + statement.reference}
                  subtitle={statement.account.name + ' · ' + statement.status.toLowerCase()}
                >
                  <Table
                    headings={['Date', 'Bank reference', 'Amount', 'Ledger match']}
                    rows={statement.lines.map((l: any) => [
                      dateLabel(l.date),
                      l.reference,
                      money(l.amount),
                      writable && statement.status === 'OPEN' ? (
                        <select
                          key={l.id}
                          aria-label={'Ledger match for ' + l.reference}
                          className={inputClass}
                          disabled={busy}
                          value={l.journalLineId || ''}
                          onChange={(e) =>
                            void act(
                              `statements/${statement.id}/lines/${l.id}/match`,
                              { journalLineId: e.target.value || null },
                              'Statement match updated'
                            )
                          }
                        >
                          <option value="">Unmatched</option>
                          {l.journalLine && (
                            <option value={l.journalLine.id}>
                              {l.journalLine.journal.reference}
                            </option>
                          )}
                          {statement.candidates
                            .filter((c: any) => c.debit - c.credit === l.amount)
                            .map((c: any) => (
                              <option key={c.id} value={c.id}>
                                {dateLabel(c.journal.postingDate)} · {c.journal.reference} ·{' '}
                                {money(c.debit - c.credit)}
                              </option>
                            ))}
                        </select>
                      ) : (
                        l.journalLine?.journal.reference || 'Unmatched'
                      ),
                    ])}
                  />
                  <div className="p-4 space-y-3">
                    <p>
                      {statement.candidates.length} unmatched bank ledger entries in this period.
                      Post bank charges, interest or opening balances through journals when needed.
                    </p>
                    {writable && statement.status === 'OPEN' && (
                      <Button
                        disabled={busy}
                        onClick={() =>
                          void act(
                            `statements/${statement.id}/close`,
                            {},
                            'Statement reconciled and bank period locked'
                          )
                        }
                      >
                        Close reconciled statement
                      </Button>
                    )}
                    {writable &&
                      statement.status === 'OPEN' &&
                      action('Cancel imported statement', () =>
                        open({
                          title: 'Cancel imported statement',
                          path: `statements/${statement.id}/cancel`,
                          fields: [reason],
                          description:
                            'Releases its matches and keeps the cancelled import for audit. Import corrected data using a new reference.',
                        })
                      )}
                  </div>
                </Panel>
              )}
            </>
          )}
          {tab === 'Payroll' && (
            <>
              <p>
                Prepare and approve payroll in{' '}
                <Link className="underline" href="/school/hrms">
                  HR & payroll
                </Link>
                . Export reviewed bank details, complete the payment through your bank, then record
                its reference here.
              </p>
              <Panel title="Approved payroll payments">
                <Table
                  headings={['Period', 'Employees', 'Net salary', 'Status / reference', 'Actions']}
                  rows={data.payroll.map((r: any) => [
                    `${r.period.month}/${r.period.year}`,
                    r.totalEmployees,
                    money(Math.round(r.totalNetSalary * 100)),
                    <span key={r.id}>
                      <StatusPill value={r.status} />
                      <small className="block">{r.payslips[0]?.paymentReference}</small>
                    </span>,
                    writable && r.status === 'APPROVED' ? (
                      <div key={r.id} className="flex flex-wrap gap-2">
                        {action('Export bank CSV', () => void download(r.id))}
                        {action('Record completed payment', () =>
                          open({
                            title: 'Record completed payroll payment',
                            path: `payroll/${r.id}/execute`,
                            fields: [
                              ref,
                              accountField('accountId', 'Paid from bank', (a) => a.isBank),
                              field('paymentDate', 'Payment date', 'date'),
                            ],
                            description:
                              'Record the confirmed bank batch reference for ' +
                              money(Math.round(r.totalNetSalary * 100)) +
                              '. This clears net salary payable and marks every payslip paid.',
                          })
                        )}
                      </div>
                    ) : (
                      '—'
                    ),
                  ])}
                />
              </Panel>
              {writable && (
                <Panel
                  title="Employee bank details"
                  subtitle="A different manager verifies bank details before they can be exported. Editing details clears their verification."
                >
                  <Table
                    headings={['Employee', 'Bank', 'Verification', 'Actions']}
                    rows={data.employees.map((e: any) => [
                      e.employeeCode + ' · ' + e.firstName + ' ' + e.lastName,
                      e.bankAccount?.bankName || 'Not configured',
                      e.bankAccount?.isVerified ? 'Verified' : 'Needs review',
                      <div className="flex flex-wrap gap-2" key={e.id}>
                        {action('Enter bank details', () =>
                          open({
                            title: 'Employee bank details',
                            path: `employees/${e.id}/bank-details`,
                            fields: [
                              field('accountHolderName', 'Account holder'),
                              field('accountNumber', 'Account number'),
                              field('bankName', 'Bank name'),
                              field('ifscCode', 'IFSC code'),
                            ],
                          })
                        )}
                        {e.bankAccount &&
                          action('Review bank details', () => void inspectBank(e.id))}
                      </div>,
                    ])}
                  />
                </Panel>
              )}
              {bankReview && (
                <Panel title="Review employee bank details">
                  <div className="p-5 space-y-3">
                    <p>
                      Account holder: <strong>{bankReview.accountHolderName}</strong>
                    </p>
                    <p>Bank: {bankReview.bankName}</p>
                    <p>
                      Account number: <strong>{bankReview.accountNumber}</strong>
                    </p>
                    <p>
                      IFSC: <strong>{bankReview.ifscCode}</strong>
                    </p>
                    <p>Compare these details with the employee’s bank evidence before verifying.</p>
                    {manager &&
                      !bankReview.isVerified &&
                      bankReview.updatedBy !== user?.id &&
                      action('Verify reviewed details', () =>
                        open({
                          title: 'Verify reviewed bank details',
                          path: `employees/${bankReview.employeeId}/bank-details/verify`,
                          fields: [],
                          extra: { updatedAt: bankReview.updatedAt },
                          description:
                            'Confirm that the displayed account number, account holder and IFSC match the employee’s bank evidence.',
                        })
                      )}
                    <Button variant="ghost" onClick={() => setBankReview(null)}>
                      Hide bank details
                    </Button>
                  </div>
                </Panel>
              )}
            </>
          )}
          {form && (
            <FinanceForm
              spec={form}
              accounts={data.accounts}
              onClose={() => setForm(null)}
              onSaved={async () => {
                setNotice('Saved successfully');
                setBankReview(null);
                await refresh();
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
