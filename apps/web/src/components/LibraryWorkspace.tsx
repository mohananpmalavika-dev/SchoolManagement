'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { apiClient } from '@/lib/api-client';
import { schoolResources } from '@/lib/resources';
import { dateLabel, messageFor } from '@/lib/workspace';
import { useAuth } from '@/contexts/AuthContext';
import { EmptyState, PageHeading, Panel, StatusPill } from './WorkspaceUI';
import { ResourcePage } from './ResourcePage';
import { Button } from './ui';
import { printLibrary } from './LibraryPrint';

type Row = Record<string, any>;
const money = (amount: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount / 100);
function minor(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Enter an amount with up to two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount)) throw new Error('Amount is too large.');
  return amount;
}
export function LibraryWorkspace({ student = false, embedded = false }: { student?: boolean; embedded?: boolean }) {
  const { user } = useAuth();
  const [data, setData] = useState<Row | null>(null);
  const [tab, setTab] = useState(student ? 'loans' : 'catalog');
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [notice, setNotice] = useState(''), [filter, setFilter] = useState('');
  const [modal, setModal] = useState<Row | null>(null), [draft, setDraft] = useState<Row>({});
  const [pending, setPending] = useState<Row | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const paymentKey = (id: string) => `library-payment:${user?.tenantId}:${user?.id}:${id}`;
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const result = (await apiClient.get('/library/overview')).data; if (!Array.isArray(result.books) || !Array.isArray(result.loans)) throw new Error('Library records could not be loaded.'); setData(result); }
    catch (err) { setError(messageFor(err)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (modal) dialog.current?.showModal(); else dialog.current?.close(); }, [modal]);
  function open(kind: string, row?: Row) {
    setError(''); setPending(null); setModal({ kind, row });
    if (kind === 'copy') setDraft(row ? { bookId: row.bookId, accessionNumber: row.accessionNumber, barcode: row.barcode } : { bookId: '', accessionNumber: '', barcode: '' });
    if (kind === 'issue') setDraft({ bookId: '', barcode: row?.barcode || '', borrowerId: '', dueDate: '' });
    if (kind === 'reserve') setDraft({ bookId: row?.id || '', studentId: '' });
    if (kind === 'policy') setDraft({ ...data!.policy, dailyFine: (data!.policy.dailyFine / 100).toFixed(2), fineCap: (data!.policy.fineCap / 100).toFixed(2) });
    if (kind === 'collect' && row) {
      try {
        const stored = sessionStorage.getItem(paymentKey(row.id)), payment = stored ? JSON.parse(stored) : null;
        setPending(payment); setDraft(payment ? { amount: (payment.amount / 100).toFixed(2), paymentMethod: payment.paymentMethod, reference: payment.reference } : { amount: (row.balance / 100).toFixed(2), paymentMethod: 'CASH', reference: '' });
      } catch { setError('Enable session storage before recording a fine payment.'); }
    }
  }
  async function action(path: string, body: Row = {}) {
    if (busy) return; setBusy(true); setError('');
    try { await apiClient.post(path, body); setNotice('Library records updated.'); await load(); }
    catch (err) { setError(messageFor(err)); } finally { setBusy(false); }
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy || !modal) return; setBusy(true); setError('');
    try {
      if (modal.kind === 'copy') await apiClient[modal.row ? 'patch' : 'post']('/library/copies' + (modal.row ? '/' + modal.row.id : ''), draft);
      if (modal.kind === 'issue') await apiClient.post('/library/loans', { borrowerId: draft.borrowerId, ...(draft.bookId ? { bookId: draft.bookId } : {}), ...(draft.barcode.trim() ? { barcode: draft.barcode.trim() } : {}), ...(draft.dueDate ? { dueDate: draft.dueDate } : {}) });
      if (modal.kind === 'reserve') await apiClient.post('/library/reservations', { bookId: draft.bookId, ...(!student ? { studentId: draft.studentId } : {}) });
      if (modal.kind === 'policy') await apiClient.post('/library/policy', { dailyFine: minor(draft.dailyFine), fineCap: minor(draft.fineCap), ...Object.fromEntries(['graceDays', 'loanDays', 'renewalDays', 'maxRenewals', 'holdDays'].map(key => [key, Number(draft[key])])) });
      if (modal.kind === 'collect') {
        const savedCommand = sessionStorage.getItem(paymentKey(modal.row.id));
        const command = pending || (savedCommand ? JSON.parse(savedCommand) : { amount: minor(draft.amount), paymentMethod: draft.paymentMethod, reference: draft.reference.trim(), idempotencyKey: crypto.randomUUID() });
        sessionStorage.setItem(paymentKey(modal.row.id), JSON.stringify(command)); setPending(command);
        try {
          const receipt = (await apiClient.post(`/library/loans/${modal.row.id}/collect`, command)).data;
          sessionStorage.removeItem(paymentKey(modal.row.id)); setPending(null); setNotice('Fine collected. Receipt: ' + receipt.receiptNumber);
        } catch (err: any) {
          if (err.response?.status >= 400 && err.response?.status < 500) { sessionStorage.removeItem(paymentKey(modal.row.id)); setPending(null); }
          throw err;
        }
      } else setNotice('Library records saved.');
      setModal(null); await load();
    } catch (err) { setError(messageFor(err)); } finally { setBusy(false); }
  }
  const books: Row[] = data?.books || [], loans: Row[] = data?.loans || [], reservations: Row[] = data?.reservations || [];
  const copies: Row[] = books.flatMap(book => (book.copies || []).map((copy: Row) => ({ ...copy, bookTitle: book.title })));
  const shownCopies = copies.filter(copy => [copy.barcode, copy.accessionNumber, copy.bookTitle].join(' ').toLowerCase().includes(filter.toLowerCase()));
  const tabs = student ? [['loans', 'My library loans'], ['catalog', 'Reserve books'], ['reservations', 'My reservations']] : [['catalog', 'Book catalog'], ['copies', 'Copies & barcodes'], ['loans', 'Book loans'], ['reservations', 'Reservations'], ['fines', 'Fines & receipts'], ['policy', 'Loan & fine policy']];
  const input = (key: string, label: string, type = 'text', extra: Row = {}) => <div className="field"><label htmlFor={'library-' + key}>{label}</label><input id={'library-' + key} type={type} value={draft[key] ?? ''} disabled={busy || (modal?.kind === 'collect' && !!pending)} onChange={event => setDraft(old => ({ ...old, [key]: event.target.value }))} {...extra}/></div>;
  const bookSelect = (required = true) => <div className="field"><label htmlFor="library-bookId">Book</label><select id="library-bookId" required={required} disabled={busy || !!(modal?.kind === 'copy' && modal.row)} value={draft.bookId || ''} onChange={event => setDraft(old => ({ ...old, bookId: event.target.value }))}><option value="">{required ? 'Choose a book' : 'Choose a book or scan a barcode'}</option>{books.map(book => <option key={book.id} value={book.id}>{book.title}</option>)}</select></div>;
  const borrowerSelect = (key = 'borrowerId') => <div className="field"><label htmlFor={'library-' + key}>Student borrower</label><select id={'library-' + key} required disabled={busy} value={draft[key] || ''} onChange={event => setDraft(old => ({ ...old, [key]: event.target.value }))}><option value="">Choose a student</option>{data?.students.map((row: Row) => <option key={row.id} value={row.id}>{row.firstName} {row.lastName} · {row.admissionNumber}</option>)}</select></div>;
  function print(title: string, lines: string[], barcode?: string) { try { printLibrary(title, lines, barcode); } catch (err) { setError(messageFor(err)); } }
  function receipt(payment: Row, loan: Row) { print('Library fine receipt', [data?.schoolName || 'School library', 'Receipt: ' + payment.receiptNumber, 'Student: ' + loan.borrowerName, 'Book: ' + loan.book.title, 'Accession: ' + (loan.copy?.accessionNumber || 'Legacy loan'), 'Received: ' + money(payment.amount), 'Method: ' + payment.paymentMethod, 'Reference: ' + (payment.reference || 'Cash'), 'Date: ' + dateLabel(payment.createdAt)]); }
  const receipts = (loan: Row) => loan.finePayments.map((payment: Row) => <Button key={payment.id} size="sm" variant="outline" onClick={() => receipt(payment, loan)}>Receipt {money(payment.amount)}</Button>);
  return <div className="content-stack min-w-0" style={{gridTemplateColumns:'minmax(0, 1fr)'}}>
    {!embedded && <PageHeading title={student ? 'My library' : 'Library'} description="Find copies, manage loans and reservations, and keep fine receipts together."/>}
    <div className="flex min-w-0 flex-col items-stretch gap-3 lg:flex-row lg:items-center"><div className="section-tabs min-w-0 overflow-x-auto lg:flex-1">{tabs.map(([key, label]) => <button key={key} className={(tab === key ? 'selected ' : '')+'shrink-0 whitespace-nowrap'} onClick={() => { setTab(key); setFilter(''); void load(); }}>{label}</button>)}</div><div className="shrink-0"><Button size="sm" variant="outline" onClick={() => void load()} disabled={loading || busy}>Refresh library</Button></div></div>
    {error && !modal && <div role="alert" className="state-box">{error}<button className="underline ml-3" onClick={() => void load()}>Try again</button></div>}
    {notice && <p role="status" className="state-box success">{notice}</p>}
    {loading && !data ? <div className="skeleton h-40" aria-label="Loading library" aria-busy="true"/> : data && <>
      {tab === 'catalog' && (!student ? <ResourcePage {...schoolResources.books}/> : <Panel title="Library catalog"><div className="panel-body">{books.map(book => <div className="activity-row" key={book.id}><div className="flex-1"><strong>{book.title}</strong><p>{book.author} · {book.available} available / {book.quantity} copies</p></div><Button size="sm" disabled={busy || !book.quantity} onClick={() => open('reserve', book)}>Reserve {book.title}</Button></div>)}{!books.length && <EmptyState title="No books in the catalog yet"/>}</div></Panel>)}
      {tab === 'copies' && <Panel title="Physical copies" subtitle="Each physical book has its own accession and scannable Code 128 label."><div className="panel-body flex flex-wrap gap-3"><Button onClick={() => open('copy')}>Add copy</Button><input aria-label="Find accession or barcode" placeholder="Scan barcode, accession or title" value={filter} onChange={event => setFilter(event.target.value)}/></div><div className="table-wrap"><table><thead><tr><th>Book</th><th>Accession / barcode</th><th>Status</th><th>Actions</th></tr></thead><tbody>{shownCopies.map(copy => <tr key={copy.id}><td>{copy.bookTitle}</td><td>{copy.accessionNumber}<p className="muted text-xs break-all">{copy.barcode}</p></td><td><StatusPill value={copy.status}/></td><td><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => print('Library copy label', [copy.bookTitle, 'Accession: ' + copy.accessionNumber], copy.barcode)}>Print barcode</Button>{copy.status === 'AVAILABLE' && <><Button size="sm" variant="outline" disabled={busy} onClick={() => open('copy', copy)}>Relabel</Button><Button size="sm" disabled={busy} onClick={() => open('issue', copy)}>Issue copy</Button><Button size="sm" variant="outline" disabled={busy} onClick={() => void action(`/library/copies/${copy.id}/withdraw`)}>Withdraw</Button></>}</div></td></tr>)}</tbody></table></div>{!shownCopies.length && <EmptyState title="No matching copies"/>}</Panel>}
      {tab === 'loans' && <Panel title={student ? 'My library loans' : 'Saved book loans'} subtitle="Overdue fines use the policy recorded when the copy was issued.">{!student && <div className="panel-body"><Button onClick={() => open('issue')}>Issue book</Button></div>}<div className="table-wrap"><table><thead><tr><th>Book / copy</th>{!student && <th>Borrower</th>}<th>Due / renewals</th><th>Status</th><th>Fine / paid</th><th>Actions</th></tr></thead><tbody>{loans.map(loan => <tr key={loan.id}><td>{loan.book.title}<p className="muted text-xs">{loan.copy?.accessionNumber || 'Legacy loan'}</p></td>{!student && <td>{loan.borrowerName}</td>}<td>{dateLabel(loan.dueDate)}<p className="muted text-xs">{loan.renewalCount} renewal(s)</p></td><td><StatusPill value={loan.status}/></td><td>{money(loan.assessedFine)} / {money(loan.finePaid)}{['BORROWED', 'OVERDUE'].includes(loan.status) && <p className="muted text-xs">Estimated until return</p>}</td><td><div className="flex flex-wrap gap-2">{['BORROWED', 'OVERDUE'].includes(loan.status) && <>{loan.status !== 'OVERDUE' && <Button size="sm" variant="outline" disabled={busy} onClick={() => void action(`/library/loans/${loan.id}/renew`, { expectedUpdatedAt: loan.updatedAt })}>Renew</Button>}{!student && <Button size="sm" disabled={busy} onClick={() => void action(`/library/loans/${loan.id}/return`)}>Return</Button>}</>}{receipts(loan)}</div></td></tr>)}</tbody></table></div>{!loans.length && <EmptyState title="No library loans yet"/>}</Panel>}
      {tab === 'reservations' && <Panel title={student ? 'My reservations' : 'Reservation queue'} subtitle="Copies are held in queue order. Ready holds expire after the configured collection window.">{!student && <div className="panel-body"><Button onClick={() => open('reserve')}>Reserve book</Button></div>}<div className="table-wrap"><table><thead><tr><th>Book</th>{!student && <th>Student</th>}<th>Status / collection deadline</th><th>Copy</th><th>Actions</th></tr></thead><tbody>{reservations.map(row => <tr key={row.id}><td>{row.book.title}</td>{!student && <td>{row.student.firstName} {row.student.lastName}</td>}<td><StatusPill value={row.status}/>{row.status === 'READY' && <p>{new Date(row.expiresAt).toLocaleString()}</p>}</td><td>{row.copy?.accessionNumber || 'Waiting for a copy'}</td><td>{!student&&row.status==='READY'&&<Button size="sm" disabled={busy} onClick={()=>{open('issue',row.copy);setDraft(old=>({...old,borrowerId:row.studentId}));}}>Issue held copy</Button>}{['WAITING', 'READY'].includes(row.status) && <Button size="sm" variant="outline" disabled={busy} onClick={() => void action(`/library/reservations/${row.id}/cancel`)}>Cancel reservation</Button>}</td></tr>)}</tbody></table></div>{!reservations.length && <EmptyState title="No reservations yet"/>}</Panel>}
      {tab === 'fines' && <Panel title="Fines & receipts" subtitle="Return a book to finalize its fine. Record only payments already received."><div className="panel-body">{loans.filter(loan => loan.assessedFine > 0 || loan.finePayments.length).map(loan => <div key={loan.id} className="activity-row"><div className="flex-1"><strong>{loan.book.title} · {loan.borrowerName}</strong><p>Fine {money(loan.assessedFine)} · Paid {money(loan.finePaid)} · Balance {money(loan.balance)}</p><div className="flex flex-wrap gap-2 mt-2">{receipts(loan)}</div></div>{loan.balance > 0 && !['BORROWED', 'OVERDUE'].includes(loan.status) && <Button size="sm" disabled={busy} onClick={() => open('collect', loan)}>Collect fine</Button>}</div>)}{!loans.some(loan => loan.assessedFine || loan.finePayments.length) && <EmptyState title="No library fines"/>}</div></Panel>}
      {tab === 'policy' && <Panel title="Loan & fine policy" subtitle="Rates apply to new loans. Existing loans keep their original rate, grace period and cap."><div className="panel-body space-y-4"><p>Daily overdue fine: {money(data.policy.dailyFine)} · Grace: {data.policy.graceDays} day(s) · Fine cap: {data.policy.fineCap ? money(data.policy.fineCap) : 'No cap'}</p><p>Loan: {data.policy.loanDays} days · Renewal: {data.policy.renewalDays} days, maximum {data.policy.maxRenewals} · Hold collection: {data.policy.holdDays} days</p><p className="muted text-sm">Overdue days follow Asia/Kolkata school dates. A due-day return has no fine. A ₹0 daily rate disables overdue charges.</p><Button onClick={() => open('policy')}>Edit library policy</Button></div></Panel>}
    </>}
    <dialog ref={dialog} className="submission-dialog" aria-labelledby="library-dialog-title" onCancel={event => { if (busy) event.preventDefault(); else setModal(null); }}>
      {modal && <><div className="modal-header"><h2 id="library-dialog-title">{({ copy: modal.row ? 'Relabel copy' : 'Add physical copy', issue: 'Issue book', reserve: 'Reserve book', policy: 'Library policy', collect: 'Record confirmed fine payment' } as Record<string,string>)[modal.kind]}</h2><button className="icon-button" aria-label="Close library form" disabled={busy} onClick={() => setModal(null)}>×</button></div><form className="p-6 space-y-4" onSubmit={submit}>
        {error && <p className="state-box" role="alert">{error}</p>}
        {modal.kind === 'copy' && <>{bookSelect()}{input('accessionNumber', 'Accession number', 'text', { required: true, maxLength: 100 })}{input('barcode', 'Barcode value', 'text', { required: true, maxLength: 64, pattern: '[!-~]+' })}</>}
        {modal.kind === 'issue' && <>{bookSelect(false)}{input('barcode', 'Scan copy barcode', 'text', { maxLength: 64 })}{borrowerSelect()}{input('dueDate', 'Due date (optional)', 'date')}<p className="muted text-sm">Leave the date blank to use the library loan period.</p></>}
        {modal.kind === 'reserve' && <>{bookSelect()}{!student && borrowerSelect('studentId')}<p className="muted text-sm">An available copy will be held for collection; otherwise this joins the waiting queue.</p></>}
        {modal.kind === 'policy' && <>{input('dailyFine', 'Daily fine (₹)', 'number', { required: true, min: 0, max: 1000, step: '0.01' })}{input('graceDays', 'Grace days', 'number', { required: true, min: 0, max: 365 })}{input('fineCap', 'Fine cap (₹, 0 = no cap)', 'number', { required: true, min: 0, max: 100000, step: '0.01' })}{[['loanDays', 'Loan days', 1, 365], ['renewalDays', 'Renewal days', 1, 365], ['maxRenewals', 'Maximum renewals', 0, 20], ['holdDays', 'Hold collection days', 1, 30]].map(([key, label, min, max]) => <div key={key}>{input(String(key), String(label), 'number', { required: true, min, max })}</div>)}</>}
        {modal.kind === 'collect' && <><p>Outstanding: {money(modal.row.balance)}. Enter a reference for confirmed UPI/bank payments.</p>{pending && <p className="state-box" role="status">Confirmation is pending. Retry the same payment to retrieve its receipt safely.</p>}{input('amount', 'Amount received (₹)', 'number', { required: true, min: '0.01', max: pending ? undefined : modal.row.balance / 100, step: '0.01' })}<div className="field"><label htmlFor="library-method">Payment method</label><select id="library-method" value={draft.paymentMethod} disabled={busy || !!pending} onChange={event => setDraft(old => ({ ...old, paymentMethod: event.target.value }))}><option value="CASH">Cash</option><option value="UPI">UPI received</option><option value="BANK_TRANSFER">Bank transfer received</option></select></div>{input('reference', 'Payment reference', 'text', { required: draft.paymentMethod !== 'CASH', maxLength: 100 })}</>}
        <Button type="submit" fullWidth isLoading={busy}>{modal.kind === 'collect' ? pending ? 'Retry same payment' : 'Save fine receipt' : 'Save library record'}</Button>
      </form></>}
    </dialog>
  </div>;
}
