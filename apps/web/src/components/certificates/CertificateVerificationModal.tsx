'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { certificateApi, type CertificateVerification } from '@/lib/certificate-client';

interface CertificateVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCode?: string;
}

export function CertificateVerificationModal({ isOpen, onClose, initialCode = '' }: CertificateVerificationModalProps) {
  const [query, setQuery] = useState(initialCode);
  const [result, setResult] = useState<CertificateVerification | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const invalidateRequest = useCallback(() => { requestId.current++; }, []);

  useEffect(() => {
    invalidateRequest();
    setQuery(initialCode);
    setResult(null);
    setError('');
    setBusy(false);
    return invalidateRequest;
  }, [isOpen, initialCode, invalidateRequest]);

  async function verify() {
    if (!query.trim() || busy) return;
    const id = ++requestId.current;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const data = await certificateApi.verifyCertificate(query);
      if (id === requestId.current) setResult(data);
    } catch {
      if (id === requestId.current) setError('Verification could not be completed. Please try again.');
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  }

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60">
      <section role="dialog" aria-modal="true" aria-labelledby="certificate-verifier-title" className="bg-white rounded-2xl shadow-2xl border border-gray-200 max-w-lg w-full overflow-hidden">
        <div className="bg-indigo-950 text-white p-5 flex items-center justify-between">
          <h3 id="certificate-verifier-title" className="font-bold flex items-center gap-3"><ShieldCheck size={22} /> Verify a school document</h3>
          <button aria-label="Close verification" onClick={onClose}><X size={20} /></button>
        </div>
        <form className="p-6 space-y-5" onSubmit={event => { event.preventDefault(); void verify(); }}>
          <label className="block text-sm font-semibold" htmlFor="certificate-verification-token">Verification token</label>
          <input id="certificate-verification-token" value={query} onChange={event => setQuery(event.target.value)} required disabled={busy} autoComplete="off" className="w-full px-3 py-2 border rounded-xl font-mono text-sm" />
          <p className="text-sm text-gray-600">Use the token from the document&apos;s verification link or QR code.</p>
          <button type="submit" disabled={busy} className="px-4 py-2 bg-indigo-600 text-white rounded-xl disabled:opacity-50">{busy ? 'Checking…' : 'Verify'}</button>
          {error && <p role="alert" className="text-red-700">{error}</p>}
          {result && <div role="status" className="border rounded-xl p-4 space-y-2">
            <p className="font-semibold">{result.valid ? 'Verified school document' : 'Document is unavailable or revoked'}</p>
            {result.valid && <>
              <p>{result.institution}</p>
              <p>{result.type} · {result.referenceNumber}</p>
              <p className="text-sm">Issued {result.issuedAt ? new Date(result.issuedAt).toLocaleDateString() : ''}</p>
              <p className="text-sm text-gray-600">Compare the institution and reference number with your document.</p>
            </>}
          </div>}
        </form>
      </section>
    </div>
  );
}
