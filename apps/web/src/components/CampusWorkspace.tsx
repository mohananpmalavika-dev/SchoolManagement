'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { campusAreas, campusDefinitions, type CampusArea, type CampusField } from '@krypton/types';
import { apiClient } from '@/lib/api-client';
import { messageFor } from '@/lib/workspace';
import { Button } from './ui';
import { EmptyState, PageHeading, Panel, StatusPill } from './WorkspaceUI';
import styles from './CampusWorkspace.module.css';

const moneyKeys = new Set(['amount', 'unitPrice']);
const currency = (minor: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(minor / 100);
const fieldLabel = (field: CampusField) => moneyKeys.has(field.key) ? field.label.replace('(paise)', '(₹)') : field.label;
function valuesFor(fields: CampusField[], data: any = {}) {
  return Object.fromEntries(fields.map(f => [f.key, data[f.key] == null ? '' : f.type === 'datetime-local' ? new Date(new Date(data[f.key]).getTime() - new Date(data[f.key]).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : moneyKeys.has(f.key) ? String(data[f.key] / 100) : String(data[f.key])]));
}
function payload(fields: CampusField[], values: Record<string, string>) {
  return Object.fromEntries(fields.filter(f => values[f.key] !== '').map(f => {
    const value = values[f.key];
    if (moneyKeys.has(f.key) && !/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Enter an amount with at most two decimal places');
    return [f.key, f.type === 'number' ? moneyKeys.has(f.key) ? Math.round(Number(value) * 100) : Number(value) : f.type === 'datetime-local' ? new Date(value).toISOString() : value];
  }));
}
function Choice({ kind, field, value, label, studentId, disabled, onChange }: { kind: string; field: CampusField; value: string; label?: string; studentId?: string; disabled: boolean; onChange: (value: string) => void }) {
  const [search, setSearch] = useState(''), [rows, setRows] = useState<any[]>([]), [error, setError] = useState(''), [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController(); const timer = setTimeout(() => {
      setError(''); void apiClient.get(`/campus/choices/${kind}/${field.ref}`, { params: { search, studentId: field.key === 'studentId' ? undefined : studentId }, signal: controller.signal }).then(res => setRows(res.data)).catch(err => { if (!controller.signal.aborted) setError(messageFor(err)); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [kind, field.ref, field.key, search, studentId, retry]);
  return <><input aria-label={'Search ' + field.label} placeholder={'Search ' + field.label.toLowerCase()} value={search} onChange={event => setSearch(event.target.value)} disabled={disabled}/>
    <select id={'campus-' + field.key} required={!field.optional} value={value} disabled={disabled} onChange={event => onChange(event.target.value)}><option value="">Choose {field.label.toLowerCase()}</option>{value && !rows.some(row => row.id === value) && <option value={value}>{label || 'Previously selected record'}</option>}{rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
    {field.ref === 'guardians' && !studentId && <p className="muted text-sm">Choose a student to see authorised pickup guardians.</p>}
    {error && <p role="alert">{error} <Button variant="ghost" size="sm" onClick={() => setRetry(n => n + 1)}>Retry choices</Button></p>}</>;
}
function Fields({ kind, fields, values, labels, busy, onChange }: { kind: string; fields: CampusField[]; values: Record<string, string>; labels?: any; busy: boolean; onChange: (key: string, value: string) => void }) {
  return <div className="form-grid">{fields.map(field => <div className="field min-w-0" key={field.key}><label htmlFor={'campus-' + field.key}>{fieldLabel(field)}{field.optional ? ' (optional)' : ''}</label>
    {field.ref ? <Choice kind={kind} field={field} value={values[field.key] || ''} label={labels?.[field.key]} studentId={values.studentId} disabled={busy} onChange={value => onChange(field.key, value)}/>
      : field.options ? <select id={'campus-' + field.key} value={values[field.key] || ''} required={!field.optional} disabled={busy} onChange={event => onChange(field.key, event.target.value)}><option value="">Choose…</option>{field.options.map(value => <option key={value}>{value}</option>)}</select>
      : field.type === 'textarea' ? <textarea id={'campus-' + field.key} value={values[field.key] || ''} maxLength={2000} required={!field.optional} disabled={busy} onChange={event => onChange(field.key, event.target.value)}/>
      : <input id={'campus-' + field.key} type={field.type || 'text'} value={values[field.key] || ''} required={!field.optional} disabled={busy} min={moneyKeys.has(field.key) ? (field.min || 0) / 100 : field.min} max={moneyKeys.has(field.key) ? (field.max || 0) / 100 : field.max} step={field.type === 'number' ? moneyKeys.has(field.key) ? '0.01' : '1' : undefined} maxLength={field.type === 'number' ? undefined : 200} onChange={event => onChange(field.key, event.target.value)}/>}
  </div>)}</div>;
}
function shown(field: CampusField, data: any) {
  const value = data[field.key];
  if (value === null || value === undefined || value === '') return '—';
  if (field.ref) return data.labels?.[field.key] || 'Saved linked record';
  if (moneyKeys.has(field.key)) return currency(value);
  if (field.type === 'datetime-local') return new Date(value).toLocaleString('en-IN');
  return String(value);
}
function RecordFields({ row }: { row: any }) {
  return <dl className="form-grid">{campusDefinitions[row.kind].fields.map(field => <div className="min-w-0" key={field.key}><dt className="muted text-sm">{fieldLabel(field)}</dt><dd className="break-words whitespace-pre-wrap">{shown(field, row.data)}</dd></div>)}</dl>;
}
function printSaved(popup: Window, detail: any, childId?: string) {
  const row = detail.record, child = childId ? detail.children.find((r: any) => r.id === childId) : null;
  if (childId && !child) throw new Error('Saved receipt is unavailable. Reopen the record.');
  const doc = popup.document; doc.open(); doc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  const add = (tag: string, value: string, parent: HTMLElement = doc.body) => { const node = doc.createElement(tag); node.textContent = value; parent.append(node); return node; };
  doc.title = child?.data.receiptNumber || row.code; add('h1', child ? child.name : row.name); add('p', 'Reference: ' + (child?.data.receiptNumber || row.data.orderNumber || row.code)); add('p', 'Saved status: ' + row.status.replaceAll('_', ' '));
  if (child) {
    for (const [label, value] of Object.entries({ 'Parent record': row.code, 'Payer / item': child.data.payerName || child.data.itemName, Amount: currency(child.data.amount), 'Payment method': child.data.paymentMethod, 'Payment reference': child.data.paymentReference, 'Received at': child.data.receivedAt, Quantity: child.data.quantity, 'Order number': child.data.orderNumber })) if (value !== undefined && value !== '') add('p', label + ': ' + value);
  } else {
    for (const field of campusDefinitions[row.kind].fields) add('p', fieldLabel(field) + ': ' + shown(field, row.data));
    for (const [key, label] of [['orderTotal', 'Order total'], ['amount', 'Bill total'], ['paidAmount', 'Received']]) if (row.data[key] !== undefined) add('p', label + ': ' + currency(row.data[key]));
    if (row.data.lines) { const table = doc.createElement('table'); doc.body.append(table); const header = add('tr', '', table); for (const label of ['Date', 'Meal', 'Attendance', 'Servings', 'Rate', 'Amount']) add('th', label, header); for (const line of row.data.lines) { const tr = add('tr', '', table); for (const value of [line.servedOn, line.mealSlot, line.attendance, line.servings, currency(line.unitPrice), currency(line.amount)]) add('td', String(value), tr); } }
  }
  add('p', 'Generated from the saved school register.'); const button = add('button', 'Print / save PDF'); button.onclick = () => popup.print();
  const style = doc.createElement('style'); style.textContent = 'body{font:14px Arial;color:#111;padding:24px}p{overflow-wrap:anywhere}table{width:100%;border-collapse:collapse}th,td{border:1px solid #777;padding:8px;text-align:left;overflow-wrap:anywhere}tr{break-inside:avoid}@media print{button{display:none}@page{size:A4;margin:16mm}}'; doc.head.append(style); doc.close();
}
export function CampusWorkspace({ area, onDirtyChange }: { area: CampusArea; onDirtyChange?: (dirty: boolean) => void }) {
  const [capabilities, setCapabilities] = useState<any>(null), [kind, setKind] = useState(''), [rows, setRows] = useState<any[]>([]), [cursor, setCursor] = useState<string | null>(null), [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<any>(null), [values, setValues] = useState<Record<string, string>>({}), [title, setTitle] = useState(''), [code, setCode] = useState(''), [formError, setFormError] = useState('');
  const [decision, setDecision] = useState<{ row: any; action: string; key: string } | null>(null), [detail, setDetail] = useState<any>(null);
  const form = useRef<HTMLDivElement>(null);
  const facilities = (capabilities?.kinds || []).filter((c: any) => c.area === area), config = campusDefinitions[kind], writable = facilities.find((c: any) => c.kind === kind)?.canWrite;
  const dirty = !!editing || !!decision;
  useEffect(() => { onDirtyChange?.(dirty); const prevent = (event: BeforeUnloadEvent) => { if (dirty) event.preventDefault(); }; window.addEventListener('beforeunload', prevent); return () => { window.removeEventListener('beforeunload', prevent); onDirtyChange?.(false); }; }, [dirty, onDirtyChange]);
  const bootstrap = useCallback(async () => {
    setLoading(true); setError('');
    try { const caps = (await apiClient.get('/campus/capabilities')).data; setCapabilities(caps); setKind(caps.kinds.find((c: any) => c.area === area)?.kind || ''); }
    catch (err) { setError(messageFor(err)); } finally { setLoading(false); }
  }, [area]);
  useEffect(() => { void bootstrap(); }, [bootstrap]);
  const load = useCallback(async (more?: string) => {
    if (!kind) return; setLoading(true); setError('');
    try { const { data } = await apiClient.get('/campus/records/' + kind, { params: { search, cursor: more } }); setRows(previous => more ? [...previous, ...data.records] : data.records); setCursor(data.nextCursor); }
    catch (err) { setError(messageFor(err)); } finally { setLoading(false); }
  }, [kind, search]);
  useEffect(() => { setRows([]); setDetail(null); const timer = setTimeout(() => void load(), 200); return () => clearTimeout(timer); }, [load]);
  function edit(row?: any) { setDecision(null); setEditing(row || 'new'); setValues(valuesFor(config.fields, row?.data)); setTitle(row?.name || ''); setCode(row?.code || ''); setFormError(''); setTimeout(() => form.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); }
  function chooseAction(row: any, action: string) { setEditing(null); setDecision({ row, action, key: crypto.randomUUID() }); setValues(valuesFor(config.actions[action].fields || [])); setFormError(''); setTimeout(() => form.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0); }
  async function save(event: FormEvent) {
    event.preventDefault(); setBusy(true); setFormError('');
    try {
      if (decision) await apiClient.post(`/campus/records/${kind}/${decision.row.id}/${decision.action}`, { version: decision.row.version, data: payload(config.actions[decision.action].fields || [], values), ...(['receive', 'collect'].includes(decision.action) ? { idempotencyKey: decision.key } : {}) });
      else { const body = { name: title, ...(code ? { code } : {}), data: payload(config.fields, values), ...(editing !== 'new' ? { version: editing.version } : {}) }; if (editing === 'new') await apiClient.post('/campus/records/' + kind, body); else await apiClient.patch(`/campus/records/${kind}/${editing.id}`, body); }
      setEditing(null); setDecision(null); setDetail(null); setNotice('Saved. The register has been refreshed.'); await load();
    } catch (err) { setFormError(messageFor(err)); } finally { setBusy(false); }
  }
  async function open(row: any) { setBusy(true); setError(''); try { setDetail((await apiClient.get(`/campus/records/${kind}/${row.id}`)).data); } catch (err) { setError(messageFor(err)); } finally { setBusy(false); } }
  async function print(childId?: string) {
    const popup = window.open('', '_blank'); if (!popup) { setError('Allow a new tab to print the saved record.'); return; } popup.opener = null; setBusy(true);
    try { const saved = (await apiClient.get(`/campus/records/${kind}/${detail.record.id}`)).data; setDetail(saved); printSaved(popup, saved, childId); } catch (err) { popup.close(); setError(messageFor(err)); } finally { setBusy(false); }
  }
  return <div className={styles.workspace + ' content-stack min-w-0'}>
    <PageHeading title={campusAreas[area]} description="Manage saved school records, approvals and follow-up." actions={<Button variant="outline" disabled={busy || dirty} onClick={() => void (kind ? load() : bootstrap())}>Refresh register</Button>}/>
    {error && <p role="alert" className="state-box">{error}</p>}{notice && <p role="status" className="state-box">{notice}</p>}
    {facilities.length > 0 && <Panel title="Facility"><div className="field"><label htmlFor="campus-facility">Choose facility</label><select id="campus-facility" value={kind} disabled={busy || dirty} onChange={event => { setKind(event.target.value); setSearch(''); setNotice(''); }}>{facilities.map((c: any) => <option key={c.kind} value={c.kind}>{campusDefinitions[c.kind].title}</option>)}</select></div>{config && <p className="muted">{config.description}</p>}</Panel>}
    {!loading && !facilities.length && <EmptyState title="No campus facilities available" description="Your account does not have access to this area." retry={bootstrap}/>}
    {config && <><div className="flex flex-wrap gap-3 items-end"><div className="field flex-1 min-w-0"><label htmlFor="campus-search">Search saved records</label><input id="campus-search" value={search} disabled={busy || dirty} onChange={event => setSearch(event.target.value)}/></div>{writable && <Button disabled={busy || dirty} onClick={() => edit()}>New {config.title.toLowerCase()} record</Button>}</div>
      {dirty && <div ref={form}><Panel title={decision ? config.actions[decision.action].label + ' · ' + decision.row.name : editing === 'new' ? 'Create draft' : 'Edit draft'}><form className="content-stack" onSubmit={save}>
        {formError && <p role="alert" className="state-box">{formError}</p>}
        {!decision && <div className="form-grid"><div className="field"><label htmlFor="campus-title">Record title</label><input id="campus-title" required maxLength={120} value={title} onChange={event => setTitle(event.target.value)} disabled={busy}/></div><div className="field"><label htmlFor="campus-code">Reference (optional)</label><input id="campus-code" maxLength={80} pattern="[A-Za-z0-9/_-]+" value={code} onChange={event => setCode(event.target.value)} disabled={busy}/></div></div>}
        <Fields kind={kind} fields={decision ? config.actions[decision.action].fields || [] : config.fields} values={values} labels={editing?.data?.labels} busy={busy} onChange={(key, value) => setValues(previous => ({ ...previous, [key]: value, ...(key === 'studentId' ? Object.fromEntries(config.fields.filter(f => f.ref && f.key !== 'studentId').map(f => [f.key, ''])) : {}) }))}/>
        {decision && !(config.actions[decision.action].fields || []).length && <p>Confirm this action on the saved record.</p>}
        <div className="flex flex-wrap gap-2"><Button type="submit" disabled={busy}>{decision ? config.actions[decision.action].label : 'Save draft'}</Button><Button variant="ghost" disabled={busy} onClick={() => { setEditing(null); setDecision(null); setFormError(''); }}>Cancel form</Button></div>
      </form></Panel></div>}
      {loading && <p role="status">Loading saved records…</p>}
      {!loading && !rows.length && <EmptyState title="No saved records" description="Create a record or adjust your search."/>}
      <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,320px),1fr))' }}>{rows.filter(row => row.kind === kind).map(row => <article key={row.id} className="panel min-w-0 content-stack"><div><h2 className="font-semibold break-words">{row.name}</h2><p className="muted text-sm break-words">{row.code}</p><StatusPill value={row.status}/></div><RecordFields row={row}/>
        {row.data.orderTotal !== undefined && <p>Order total: {currency(row.data.orderTotal)} · Received: {row.data.receivedQuantity || 0}/{row.data.quantity}</p>}
        {kind === 'mess-bills' && row.status !== 'DRAFT' && <p>Total: {currency(row.data.amount)} · Paid: {currency(row.data.paidAmount || 0)} · Balance: {currency(row.data.amount - (row.data.paidAmount || 0))}</p>}
        {kind === 'meal-consumption' && row.status === 'COMPLETED' && <p>Consumption charge: {currency(row.data.amount)} · {row.data.billId ? 'Billed' : 'Unbilled'}</p>}
        <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={busy || dirty} onClick={() => void open(row)}>Open saved record</Button>{row.canEdit && <Button variant="ghost" size="sm" disabled={busy || dirty} onClick={() => edit(row)}>Edit draft</Button>}{row.actions.map((action: string) => <Button key={action} variant="outline" size="sm" disabled={busy || dirty} onClick={() => chooseAction(row, action)}>{config.actions[action].label}</Button>)}</div>
      </article>)}</div>
      {cursor && <Button variant="outline" disabled={loading || busy || dirty} onClick={() => void load(cursor)}>Load more records</Button>}
      {detail?.record.kind === kind && <Panel title={'Saved record · ' + detail.record.name}><div className="content-stack"><p className="break-words">{detail.record.code} · <StatusPill value={detail.record.status}/></p><RecordFields row={detail.record}/>
        {detail.record.data.lines && <div className="table-scroll"><table className="data-table"><thead><tr>{['Date', 'Meal', 'Attendance', 'Servings', 'Rate', 'Amount'].map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{detail.record.data.lines.map((line: any) => <tr key={line.id}><td>{line.servedOn}</td><td>{line.mealSlot}</td><td>{line.attendance}</td><td>{line.servings}</td><td>{currency(line.unitPrice)}</td><td>{currency(line.amount)}</td></tr>)}</tbody></table></div>}
        {['purchases', 'mess-bills', 'donations'].includes(kind) && !['DRAFT', 'SUBMITTED', 'REJECTED'].includes(detail.record.status) && <Button variant="outline" disabled={busy} onClick={() => void print()}>Print saved record</Button>}
        {detail.children.map((receipt: any) => <div className="state-box content-stack" key={receipt.id}><h3 className="font-semibold break-words">{receipt.data.receiptNumber || receipt.name}</h3><p>{currency(receipt.data.amount)} · {receipt.data.paymentMethod || 'Goods received'} · {new Date(receipt.data.receivedAt).toLocaleString('en-IN')}</p><Button variant="outline" disabled={busy} onClick={() => void print(receipt.id)}>Print saved receipt</Button></div>)}
        <h3 className="font-semibold">Saved decisions & follow-up</h3>{detail.record.data.history?.map((entry: any, i: number) => <div key={i} className="state-box"><p>{config.actions[entry.action]?.label || entry.action} · {new Date(entry.at).toLocaleString('en-IN')}</p>{(config.actions[entry.action]?.fields || []).map(field => entry.details[field.key] !== undefined && <p className="break-words whitespace-pre-wrap" key={field.key}>{fieldLabel(field)}: {moneyKeys.has(field.key) ? currency(entry.details[field.key]) : entry.details[field.key]}</p>)}</div>)}
        <Button variant="ghost" onClick={() => setDetail(null)}>Close saved record</Button>
      </div></Panel>}
    </>}
  </div>;
}
