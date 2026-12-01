'use client';
import { useEffect, useId, useRef } from 'react';
import { Printer, X } from 'lucide-react';
import { Button } from './ui';
import { dateLabel, money } from '@/lib/workspace';

export interface FeeReceiptRecord {
  id: string;
  receiptNumber?: string;
  reference?: string;
  amount: number;
  paymentMethod?: string;
  status?: string;
  paymentDate?: string | Date;
  notes?: string | null;
  studentName?: string;
  admissionNumber?: string;
  className?: string;
  invoiceNumber?: string;
  termName?: string;
}

export function FeeReceiptModal({
  receipt,
  schoolName = 'Krypton School',
  onClose,
}: {
  receipt: FeeReceiptRecord;
  schoolName?: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (!node.open) node.showModal();
    return () => {
      if (node.open) node.close();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="submission-dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-header">
        <div>
          <span className="eyebrow">OFFICIAL FEE RECEIPT</span>
          <h2 id={titleId}>{receipt.receiptNumber || receipt.reference || 'Payment Receipt'}</h2>
        </div>
        <button className="icon-button" aria-label="Close receipt" onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <div className="p-6 space-y-5 certificate-record">
        <div className="flex flex-wrap justify-between gap-4 border-b pb-4">
          <div>
            <h3 className="text-base font-semibold">{schoolName}</h3>
            <p className="text-xs muted">Fee Receipt · INR</p>
          </div>
          <div className="text-right text-sm">
            <div>
              <strong>Receipt No:</strong> {receipt.receiptNumber || '—'}
            </div>
            <div className="muted">Date: {dateLabel(receipt.paymentDate instanceof Date ? receipt.paymentDate.toISOString() : receipt.paymentDate)}</div>
          </div>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          {receipt.studentName && (
            <div>
              <dt className="muted text-xs">Student</dt>
              <dd className="font-semibold">
                {receipt.studentName}
                {receipt.admissionNumber ? ` (${receipt.admissionNumber})` : ''}
              </dd>
            </div>
          )}
          {receipt.className && (
            <div>
              <dt className="muted text-xs">Class</dt>
              <dd>{receipt.className}</dd>
            </div>
          )}
          {receipt.invoiceNumber && (
            <div>
              <dt className="muted text-xs">Invoice</dt>
              <dd>{receipt.invoiceNumber}</dd>
            </div>
          )}
          {receipt.termName && (
            <div>
              <dt className="muted text-xs">Term</dt>
              <dd>{receipt.termName}</dd>
            </div>
          )}
          <div>
            <dt className="muted text-xs">Payment Mode</dt>
            <dd>{String(receipt.paymentMethod || 'CASH').replaceAll('_', ' ')}</dd>
          </div>
          <div>
            <dt className="muted text-xs">Transaction Reference</dt>
            <dd>{receipt.reference || '—'}</dd>
          </div>
          <div>
            <dt className="muted text-xs">Status</dt>
            <dd>{receipt.status || 'COMPLETED'}</dd>
          </div>
          <div>
            <dt className="muted text-xs">Amount Paid</dt>
            <dd className="text-base font-bold">{money(receipt.amount)}</dd>
          </div>
        </dl>
        {receipt.notes && (
          <p className="text-xs muted border-t pt-3">Notes: {receipt.notes}</p>
        )}
        <div className="flex gap-3 justify-end pt-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
          <Button
            size="sm"
            leftIcon={<Printer size={15} />}
            onClick={() => window.print()}
          >
            Print receipt
          </Button>
        </div>
      </div>
    </dialog>
  );
}
