'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { apiClient } from '@/lib/api-client';
import { messageFor } from '@/lib/workspace';
import { Button } from './ui';

export function DegreeEligibility({ progress }: { progress: any }) {
  return <section className="content-stack min-w-0" aria-label="Degree eligibility">
    <h3 className="font-semibold">Degree eligibility: {progress.eligible ? 'Eligible' : 'Requirements pending'}</h3>
    <p>As of {progress.cutoff} · Earned {progress.earnedCredits} credits · Institutional {progress.institutionalCredits} · Transferred {progress.transferCredits} · CGPA {progress.cgpa ?? '—'}</p>
    <p className="muted text-sm">Transfer grade points are {progress.transferGpa === 'INCLUDE' ? 'included in' : 'excluded from'} GPA. Displayed GPA is rounded; eligibility uses the unrounded value.</p>
    <ul className="space-y-2">{progress.checks.map((check: any) => <li key={check.label}><strong>{check.passed ? '✓' : 'Pending'} · {check.label}</strong><p className="muted text-sm break-words">{check.detail}</p></li>)}</ul>
  </section>;
}

function content(saved: any) {
  const s = saved.snapshot, p = s.progress, rule = s.regulation;
  const lines = [
    s.institutionName, rule.university, 'Document number: ' + s.documentNumber,
    'Status: ' + (saved.status === 'CANCELLED' ? 'REVOKED' : 'ISSUED'),
    ...(saved.revocation ? ['Revocation: ' + saved.revocation.reason, 'Revoked at: ' + saved.revocation.revokedAt] : []),
    'Student: ' + s.student.name, 'Register / admission number: ' + s.student.admissionNumber,
    'Programme: ' + s.programme.name, 'Cohort: ' + s.batch.name,
    'Regulation: ' + rule.regulation + ' · ' + rule.code + ' · version ' + rule.version,
    'Academic completion / transcript cutoff: ' + p.cutoff, 'Issued at: ' + s.issuedAt,
    ...(s.documentType === 'DEGREE' ? ['Award: ' + rule.awardTitle, 'Academic eligibility was satisfied under the saved regulation at issuance.'] : []),
    'Earned credits: ' + p.earnedCredits + ' · Institutional: ' + p.institutionalCredits + ' · Transferred: ' + p.transferCredits,
    'CGPA: ' + (p.cgpa ?? '—') + ' · GPA credits: ' + p.gpaCredits + ' · Backlogs: ' + p.backlogs,
    'Transfer grades in GPA: ' + rule.transferGpa,
    'Award / issuance approval: ' + s.approvalReference,
    'Authorised signatory: ' + rule.signatory, 'Signature / institutional seal: ____________________',
  ];
  return {
    title: s.documentType === 'DEGREE' ? rule.awardTitle : 'Official academic transcript', lines,
    headers: ['Semester', 'Course reference', 'Course', 'Source', 'Attempt', 'Marks I/E/P', 'Grade', 'Points', 'Earned / credits'],
    rows: p.courses.map((course: any) => [course.semester, course.courseCode || '—', course.courseName, course.source === 'TRANSFER' ? 'Transfer: ' + course.sourceInstitution + ' / ' + course.sourceCourseCode : 'Institution', course.attempt ?? '—', course.marks ? [course.marks.internal,course.marks.external,course.marks.practical].join('/') : 'Transfer evidence', course.grade, course.points, course.earnedCredits + ' / ' + course.credits]),
    semesters: p.semesters.map((semester: any) => ['Semester ' + semester.semester, 'SGPA ' + (semester.sgpa ?? '—'), 'Earned ' + semester.earnedCredits + ' / ' + semester.attemptedCredits, 'Backlogs ' + semester.backlogs].join(' · ')),
  };
}
function renderPrint(popup: Window, saved: any) {
  const value = content(saved), doc = popup.document;
  doc.open(); doc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
  doc.title = value.title;
  const append = (tag: string, text: string, parent: HTMLElement = doc.body) => { const node = doc.createElement(tag); node.textContent = text; parent.append(node); return node; };
  append('h1', value.title);
  for (const line of value.lines) append('p', line);
  const table = doc.createElement('table'); doc.body.append(table);
  const header = doc.createElement('tr'); table.append(header);
  for (const label of value.headers) append('th', label, header);
  for (const cells of value.rows) { const row = doc.createElement('tr'); table.append(row); for (const cell of cells) append('td', String(cell), row); }
  for (const semester of value.semesters) append('p', semester);
  const button = append('button', 'Print / save PDF'); button.onclick = () => popup.print();
  const style = doc.createElement('style'); style.textContent = 'body{font:14px Arial;color:#111;padding:24px}p{margin:8px 0;overflow-wrap:anywhere}table{width:100%;table-layout:fixed;border-collapse:collapse;margin-top:24px}td,th{border:1px solid #777;padding:6px;text-align:left;overflow-wrap:anywhere}tr{break-inside:avoid}@media print{button{display:none}@page{size:A4 landscape;margin:16mm}}'; doc.head.append(style);
  doc.close();
}

export function AcademicDocumentDialog({ id, manager, onClose, onChanged }: { id: string; manager: boolean; onClose: () => void; onChanged: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState<any>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [reason, setReason] = useState('');
  const load = useCallback(async () => { try { setSaved((await apiClient.get('/institutions/credentials/' + id)).data); } catch (err) { setError(messageFor(err)); } }, [id]);
  useEffect(() => { dialog.current?.showModal(); void load(); }, [load]);
  async function print() {
    const popup = window.open('', '_blank');
    if (!popup) { setError('Allow a new tab to print this record.'); return; }
    popup.opener = null; setBusy(true); setError('');
    try { const current = (await apiClient.get('/institutions/credentials/' + id)).data; setSaved(current); renderPrint(popup, current); }
    catch (err) { popup.close(); setError(messageFor(err)); } finally { setBusy(false); }
  }
  async function revoke(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('');
    try { await apiClient.post(`/institutions/records/credentials/${id}/cancel`, { version: saved.version, reason }); await load(); onChanged(); }
    catch (err) { setError(messageFor(err)); } finally { setBusy(false); }
  }
  const value = saved ? content(saved) : null;
  return <dialog ref={dialog} className="submission-dialog" aria-labelledby="academic-document-title" onCancel={event => { if (busy) event.preventDefault(); else onClose(); }}>
    <div className="modal-header"><h2 id="academic-document-title">Issued academic document</h2><Button variant="ghost" onClick={onClose} disabled={busy}>Close document</Button></div>
    <div className="p-6 content-stack min-w-0">
      {error && <p role="alert" className="state-box">{error}</p>}
      {!saved && !error && <p role="status">Loading saved document…</p>}
      {value && <><h3 className="font-semibold">{value.title}</h3>{value.lines.map((line, i) => <p key={i} className="break-words">{line}</p>)}
        <div className="table-scroll"><table className="data-table"><thead><tr>{value.headers.map(label => <th key={label}>{label}</th>)}</tr></thead><tbody>{value.rows.map((cells: any[], i: number) => <tr key={i}>{cells.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>
        {value.semesters.map((semester: string) => <p key={semester}>{semester}</p>)}
        <Button disabled={busy} onClick={() => void print()}>Print / save PDF</Button>
        {manager && saved.status === 'ACTIVE' && <form className="content-stack" onSubmit={revoke}><div className="field"><label htmlFor="credential-revocation">Revocation reason</label><textarea id="credential-revocation" required minLength={5} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} disabled={busy}/></div><Button type="submit" variant="outline" disabled={busy}>Revoke issued document</Button></form>}
      </>}
    </div>
  </dialog>;
}
