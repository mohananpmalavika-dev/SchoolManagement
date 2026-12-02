'use client';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiClient } from '@/lib/api-client';
import { dateLabel, messageFor } from '@/lib/workspace';
import { EmptyState, PageHeading, Panel, StatusPill } from './WorkspaceUI';
import { Button } from './ui';
import { SubmissionFile, SubmissionFiles } from './SubmissionFiles';

interface Submission {
  id: string; studentName: string; assignmentTitle: string; text: string; maxMarks: number;
  score: number | null; feedback: string | null; status: string; submittedAt: string; updatedAt: string; attachments: SubmissionFile[];
}
function Review({ row, onSaved }: { row: Submission; onSaved: () => Promise<void> }) {
  const [score, setScore] = useState(row.score?.toString() || '');
  const [feedback, setFeedback] = useState(row.feedback || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    setBusy(true); setError('');
    try {
      await apiClient.patch('/workspace/submissions/' + encodeURIComponent(row.id), { data: { score: Number(score), feedback, expectedUpdatedAt: row.updatedAt } });
      await onSaved();
    } catch (err) { setError(messageFor(err)); } finally { setBusy(false); }
  }
  return <Panel title={row.assignmentTitle} subtitle={row.studentName}>
    <div className="panel-body space-y-4">
      <div className="flex items-center gap-3"><StatusPill value={row.status}/><time className="muted text-sm">Submitted {dateLabel(row.submittedAt)}</time></div>
      {row.text && <p className="whitespace-pre-wrap break-words">{row.text}</p>}
      <SubmissionFiles submissionId={row.id} files={row.attachments}/>
      <form onSubmit={save} className="space-y-4" aria-label={'Grade ' + row.studentName + ' — ' + row.assignmentTitle}>
        {error && <p className="state-box" role="alert">{error}</p>}
        <div className="form-grid">
          <div className="field"><label htmlFor={'marks-' + row.id}>Marks (out of {row.maxMarks})</label><input id={'marks-' + row.id} type="number" min={0} max={row.maxMarks} step={1} required disabled={busy} value={score} onChange={event => setScore(event.target.value)}/></div>
          <div className="field"><label htmlFor={'feedback-' + row.id}>Feedback</label><textarea id={'feedback-' + row.id} rows={3} maxLength={10000} disabled={busy} value={feedback} onChange={event => setFeedback(event.target.value)}/></div>
        </div>
        <Button type="submit" isLoading={busy}>{row.status === 'GRADED' ? 'Update marks & feedback' : 'Save marks & feedback'}</Button>
      </form>
    </div>
  </Panel>;
}

export function SubmissionReview() {
  const [rows, setRows] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [status, setStatus] = useState('ALL');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setRows((await apiClient.get('/workspace/submissions')).data); }
    catch (err) { setError(messageFor(err)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const visible = rows.filter(row => status === 'ALL' || row.status === status);
  return <>
    <PageHeading title="Student submissions" description="Open notebook photos or PDFs, review the work, and save marks and feedback." actions={<Button variant="outline" disabled={loading} onClick={() => void load()}>Refresh submissions</Button>}/>
    {error && <div className="state-box" role="alert">{error}<button className="underline ml-3" onClick={() => void load()}>Try again</button></div>}
    {notice && <p className="state-box success" role="status">{notice}</p>}
    <div className="field mb-4"><label htmlFor="review-status">Show submissions</label><select id="review-status" value={status} onChange={event => setStatus(event.target.value)}><option value="ALL">All submissions</option><option value="SUBMITTED">Awaiting review</option><option value="GRADED">Graded</option></select></div>
    {loading ? <div className="skeleton h-48" aria-label="Loading submissions" aria-busy="true"/> : <div className="content-stack">{visible.map(row => <Review key={row.id + row.updatedAt} row={row} onSaved={async () => { setNotice('Marks and feedback saved. The student can now see them.'); await load(); }}/>) }{!visible.length && !error && <EmptyState title="No submissions to review" description="Submitted student work will appear here."/>}</div>}
  </>;
}
