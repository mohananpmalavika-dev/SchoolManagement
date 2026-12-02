'use client';
import { useState } from 'react';
import { apiClient } from '@/lib/api-client';
import { messageFor } from '@/lib/workspace';

export interface SubmissionFile { id: string; name: string; mimeType: string; size: number }
export function SubmissionFiles({ submissionId, files = [] }: { submissionId: string; files?: SubmissionFile[] }) {
  const [error, setError] = useState('');
  const [opening, setOpening] = useState('');
  async function open(file: SubmissionFile) {
    // Open during the click so browsers do not block an async popup.
    const preview = window.open('about:blank', '_blank');
    if (!preview) { setError('Allow a new tab to open the notebook file.'); return; }
    preview.opener = null;
    setOpening(file.id); setError('');
    try {
      const { data } = await apiClient.get(`/workspace/assignment-files/${encodeURIComponent(submissionId)}/${encodeURIComponent(file.id)}`);
      const url = new URL(data.url);
      if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid file link');
      preview.location.href = url.href;
    } catch (err) { preview.close(); setError(messageFor(err)); }
    finally { setOpening(''); }
  }
  return <div className="space-y-2 mt-3">
    {files.map(file => <div key={file.id}><button type="button" className="panel-link text-left break-all" disabled={!!opening} onClick={() => void open(file)}>{opening === file.id ? 'Opening…' : 'Open ' + file.name}</button><span className="muted text-xs ml-2">{Math.max(1, Math.ceil(file.size / 1024))} KB</span></div>)}
    {error && <p role="alert" className="state-box">{error}</p>}
  </div>;
}
