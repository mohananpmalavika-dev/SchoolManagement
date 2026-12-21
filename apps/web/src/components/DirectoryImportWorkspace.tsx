'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { directoryImportColumns } from '@krypton/types';
import { apiClient } from '@/lib/api-client';
import { messageFor } from '@/lib/workspace';
import { Button } from './ui';
import { EmptyState, PageHeading, Panel, StatusPill } from './WorkspaceUI';
import styles from './CampusWorkspace.module.css';

export function DirectoryImportWorkspace({ onDirtyChange }: { onDirtyChange?: (dirty: boolean) => void }) {
  const [kind, setKind] = useState<keyof typeof directoryImportColumns>('students'), [mode, setMode] = useState('ERROR'), [file, setFile] = useState<File | null>(null);
  const [allowed, setAllowed] = useState(false), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState('');
  const [history, setHistory] = useState<any[]>([]), [batch, setBatch] = useState<any>(null), [confirm, setConfirm] = useState(false), [onlyErrors, setOnlyErrors] = useState(false);
  useEffect(() => { onDirtyChange?.(!!file); return () => onDirtyChange?.(false); }, [file, onDirtyChange]);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const capabilities = (await apiClient.get('/campus/capabilities')).data; setAllowed(capabilities.canImport); if (capabilities.canImport) setHistory((await apiClient.get('/campus/imports')).data); }
    catch (err) { setError(messageFor(err)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function preview(event: FormEvent) {
    event.preventDefault(); if (!file) return; setBusy(true); setError(''); setNotice(''); setConfirm(false);
    try { const form = new FormData(); form.append('file', file); form.append('duplicateMode', mode); const saved = (await apiClient.post('/campus/imports/' + kind + '/preview', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 90000 })).data; setBatch(saved); setFile(null); setOnlyErrors(false); setNotice('Preview saved. Review every row before committing.'); await load(); }
    catch (err) { setError(messageFor(err)); } finally { setBusy(false); }
  }
  async function action(command: string) {
    setBusy(true); setError(''); setNotice('');
    try { const saved = (await apiClient.post(`/campus/imports/${batch.id}/${command}`, { version: batch.version }, { timeout: 90000 })).data; setBatch(saved); setConfirm(false); setNotice(saved.status === 'COMMITTED' ? 'Import committed. Records are available in the existing directories.' : saved.status === 'CANCELLED' ? 'Import cancelled.' : 'Preview refreshed against the current directory. Review any changed validation results.'); await load(); }
    catch (err) { setError(messageFor(err)); } finally { setBusy(false); }
  }
  async function reopen(id: string) { setBusy(true); setError(''); try { setBatch((await apiClient.get('/campus/imports/' + id)).data); setConfirm(false); setOnlyErrors(false); } catch (err) { setError(messageFor(err)); } finally { setBusy(false); } }
  async function download(url: string, filename: string) {
    setBusy(true); setError(''); try { const { data } = await apiClient.get(url, { responseType: 'blob' }); const objectUrl = URL.createObjectURL(data); const link = document.createElement('a'); link.href = objectUrl; link.download = filename; link.click(); URL.revokeObjectURL(objectUrl); } catch (err) { setError(messageFor(err)); } finally { setBusy(false); }
  }
  const rows = (batch?.rows || []).filter((row: any) => !onlyErrors || row.errors.length);
  const columns = batch ? directoryImportColumns[batch.kind as keyof typeof directoryImportColumns] : [];
  return <div className={styles.workspace + ' content-stack min-w-0'}>
    <PageHeading title="Add people from a spreadsheet" description="Preview and validate students, guardians and staff before adding them to the saved directories." actions={<Button variant="outline" disabled={busy} onClick={() => void load()}>Refresh imports</Button>}/>
    {error && <p role="alert" className="state-box">{error}</p>}{notice && <p role="status" className="state-box">{notice}</p>}{loading && <p role="status">Loading import history…</p>}
    {!loading && !allowed && <EmptyState title="Administrator access required" description="School administrators manage directory imports." retry={load}/>}
    {allowed && <><Panel title="Prepare an import" subtitle="CSV or a single-sheet XLSX file, up to 5 MB and 500 rows. Use plain values and YYYY-MM-DD dates."><form className="content-stack" onSubmit={preview}>
      <div className="form-grid"><div className="field"><label htmlFor="import-kind">Directory</label><select id="import-kind" value={kind} disabled={busy} onChange={event => { setKind(event.target.value as keyof typeof directoryImportColumns); setFile(null); }}>{Object.keys(directoryImportColumns).map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}</select></div>
      <div className="field"><label htmlFor="import-mode">Duplicate handling</label><select id="import-mode" value={mode} disabled={busy} onChange={event => setMode(event.target.value)}><option value="ERROR">Report duplicates as errors</option><option value="SKIP">Skip matching existing or repeated rows</option></select></div></div>
      <p className="muted">Existing records are matched by admission number, guardian phone or staff number. This import creates new records; it does not overwrite directory data or create portal login accounts.</p>
      {kind === 'students' && <p className="muted">Include a guardian phone and relationship. New guardians also need first/last names. Class names must identify one saved class; add schoolName when the same class name exists on multiple campuses.</p>}
      {kind === 'guardians' && <p className="muted">Optionally link a new guardian using a saved studentAdmissionNumber and relationship. Skipped guardians are left unchanged.</p>}
      {kind === 'staff' && <p className="muted">Use saved enum names: gender MALE/FEMALE/OTHER; department ADMINISTRATION/TEACHING/FINANCE/LIBRARY/TRANSPORT/MAINTENANCE/SECURITY/IT/OTHER; employmentType PERMANENT/CONTRACT/PART_TIME/TEMPORARY/INTERN; isTeacher true/false.</p>}
      <Button variant="outline" disabled={busy} onClick={() => void download('/campus/imports/template/' + kind, kind + '-template.csv')}>Download CSV template</Button>
      <div className="field"><label htmlFor="import-file">Excel / CSV file</label><input key={kind + ':' + !!file} id="import-file" type="file" accept=".csv,.xlsx" disabled={busy} onChange={event => { const selected = event.target.files?.[0] || null; if (selected && selected.size > 5 * 1024 * 1024) { setError('Choose a file up to 5 MB'); event.target.value = ''; setFile(null); } else setFile(selected); }}/></div>
      {file && <p>{file.name}</p>}<Button type="submit" disabled={busy || !file}>Upload & preview</Button>
    </form></Panel>
    {batch && <Panel title={'Saved import preview · ' + batch.filename}><div className="content-stack"><p><StatusPill value={batch.status}/> · {batch.kind} · Version {batch.version}</p>
      <p>Total {batch.summary.total} · Ready {batch.summary.ready} · Skipped {batch.summary.skipped} · Errors {batch.summary.errors} · Imported {batch.summary.imported}</p>
      <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={() => void download('/campus/imports/' + batch.id + '/report', 'import-report.csv')}>Download validation / error report</Button>{batch.status === 'PREVIEW' && <><Button variant="outline" disabled={busy} onClick={() => void action('refresh')}>Refresh validation</Button><Button variant="ghost" disabled={busy} onClick={() => void action('cancel')}>Cancel this import</Button></>}</div>
      <label className="flex gap-2 items-center"><input type="checkbox" checked={onlyErrors} onChange={event => setOnlyErrors(event.target.checked)}/>Show rows with errors only</label>
      <div className="table-scroll"><table className="data-table"><thead><tr><th>File row</th><th>Status</th><th>Validation errors</th>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead><tbody>{rows.map((row: any) => <tr key={row.row}><td>{row.row}</td><td>{row.state}</td><td className="whitespace-pre-wrap">{row.errors.join('\n') || '—'}</td>{columns.map(column => <td key={column}>{row.values[column] || '—'}</td>)}</tr>)}</tbody></table></div>
      {batch.status === 'PREVIEW' && <><p className="muted">Correct errors in the source file and upload a new preview. Commit rechecks the current directory before writing; validation errors prevent every row from being imported.</p><label className="flex gap-2 items-center"><input type="checkbox" checked={confirm} disabled={busy || batch.summary.errors > 0 || !batch.summary.ready} onChange={event => setConfirm(event.target.checked)}/>I reviewed this preview and want to create its ready records.</label><Button disabled={busy || !confirm || batch.summary.errors > 0 || !batch.summary.ready} onClick={() => void action('commit')}>Commit reviewed import</Button></>}
    </div></Panel>}
    <Panel title="Recent saved imports"><div className="content-stack">{!history.length && <p>No saved import previews yet.</p>}{history.map(row => <div key={row.id} className="state-box flex flex-wrap gap-3 items-center"><div className="min-w-0 flex-1"><h3 className="font-semibold break-words">{row.filename}</h3><p>{row.kind} · {new Date(row.createdAt).toLocaleString('en-IN')} · <StatusPill value={row.status}/></p></div><Button variant="outline" disabled={busy} onClick={() => void reopen(row.id)}>Reopen import</Button></div>)}</div></Panel>
    </>}
  </div>;
}
