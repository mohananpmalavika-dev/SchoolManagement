'use client';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui';
import { apiClient } from '@/lib/api-client';
import { messageFor } from '@/lib/workspace';

export type Field = {
  key: string;
  label: string;
  type?: string;
  options?: { value: string; label: string }[];
};
export type FinanceFormSpec = {
  title: string;
  path: string;
  description?: string;
  fields: Field[];
  kind?: 'journal' | 'statement';
  extra?: Record<string, unknown>;
};
export const inputClass =
  'w-full border border-gray-300 rounded-lg px-3 py-2 bg-white text-gray-900';
export function toMinor(value: string) {
  if (!/^-?\d+(\.\d{1,2})?$/.test(value))
    throw new Error('Enter money with at most two decimal places');
  const result = Math.round(Number(value) * 100);
  if (!Number.isSafeInteger(result) || Math.abs(result) > 2147483647)
    throw new Error('Amount exceeds the supported range');
  return result;
}
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
export function FinanceForm({
  spec,
  accounts,
  onClose,
  onSaved,
}: {
  spec: FinanceFormSpec;
  accounts: any[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(spec.fields.map((f) => [f.key, f.type === 'date' ? today() : '']))
  );
  const [rows, setRows] = useState<Record<string, string>[]>(
    spec.kind === 'journal'
      ? [
          { accountId: '', debit: '0', credit: '0' },
          { accountId: '', debit: '0', credit: '0' },
        ]
      : [{ date: today(), reference: '', amount: '' }]
  );
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload: Record<string, unknown> = Object.fromEntries(
        spec.fields.map((f) => [
          f.key,
          f.type === 'money'
            ? toMinor(values[f.key])
            : f.type === 'checkbox'
              ? values[f.key] === 'true'
              : values[f.key],
        ])
      );
      Object.assign(payload, spec.extra || {});
      if (spec.kind === 'journal')
        payload.lines = rows.map((r) => ({
          accountId: r.accountId,
          debit: toMinor(r.debit),
          credit: toMinor(r.credit),
        }));
      if (spec.kind === 'statement')
        payload.lines = rows.map((r) => ({
          date: r.date,
          reference: r.reference,
          amount: toMinor(r.amount),
        }));
      await apiClient.post('/finance/' + spec.path, payload);
      await onSaved();
      onClose();
    } catch (e) {
      setError(messageFor(e));
    } finally {
      setBusy(false);
    }
  }
  function rowValue(index: number, key: string, value: string) {
    setRows((current) => current.map((r, i) => (i === index ? { ...r, [key]: value } : r)));
  }
  return (
    <dialog
      ref={dialog}
      className="rounded-2xl p-0 w-[min(900px,95vw)] max-h-[90vh] backdrop:bg-black/40"
      aria-labelledby="finance-form-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form onSubmit={submit} className="p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="finance-form-title" className="text-xl font-semibold">
              {spec.title}
            </h2>
            {spec.description && <p className="text-sm text-gray-600 mt-2">{spec.description}</p>}
          </div>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            Close
          </Button>
        </div>
        {error && (
          <p className="text-red-700" role="alert">
            {error}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {spec.fields.map((f) => (
            <label className="block text-sm font-medium" key={f.key}>
              {f.label}
              {f.options ? (
                <select
                  aria-label={f.label}
                  className={inputClass}
                  value={values[f.key]}
                  required
                  disabled={busy}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                >
                  <option value="">Choose…</option>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : f.type === 'textarea' ? (
                <textarea
                  className={inputClass}
                  value={values[f.key]}
                  required
                  minLength={5}
                  maxLength={1000}
                  disabled={busy}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                />
              ) : f.type === 'checkbox' ? (
                <input
                  className="ml-3"
                  type="checkbox"
                  disabled={busy}
                  checked={values[f.key] === 'true'}
                  onChange={(e) => setValues({ ...values, [f.key]: String(e.target.checked) })}
                />
              ) : (
                <input
                  className={inputClass}
                  type={f.type === 'money' ? 'number' : f.type || 'text'}
                  step={f.type === 'money' ? '0.01' : undefined}
                  value={values[f.key]}
                  required
                  maxLength={f.key === 'reference' ? 120 : 200}
                  disabled={busy}
                  onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                />
              )}
            </label>
          ))}
        </div>
        {spec.kind && (
          <fieldset className="space-y-3 min-w-0">
            <legend className="font-semibold mb-2">
              {spec.kind === 'journal'
                ? 'Journal lines · INR'
                : 'Statement transactions · INR (deposits positive, withdrawals negative)'}
            </legend>
            {rows.map((row, i) => (
              <div className="grid gap-2 sm:grid-cols-4 border rounded-xl p-3" key={i}>
                {spec.kind === 'journal' ? (
                  <>
                    <label className="text-sm">
                      Account {i + 1}
                      <select
                        aria-label={'Account ' + (i + 1)}
                        required
                        disabled={busy}
                        className={inputClass}
                        value={row.accountId}
                        onChange={(e) => rowValue(i, 'accountId', e.target.value)}
                      >
                        <option value="">Choose…</option>
                        {accounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    {['debit', 'credit'].map((key) => (
                      <label key={key} className="text-sm">
                        {key === 'debit' ? 'Debit' : 'Credit'} {i + 1}
                        <input
                          className={inputClass}
                          type="number"
                          min="0"
                          step="0.01"
                          required
                          disabled={busy}
                          value={row[key]}
                          onChange={(e) => rowValue(i, key, e.target.value)}
                        />
                      </label>
                    ))}
                  </>
                ) : (
                  <>
                    {['date', 'reference', 'amount'].map((key) => (
                      <label className="text-sm" key={key}>
                        {key === 'amount' ? 'Signed amount' : key === 'date' ? 'Date' : 'Reference'}{' '}
                        {i + 1}
                        <input
                          className={inputClass}
                          type={key === 'date' ? 'date' : key === 'amount' ? 'number' : 'text'}
                          step={key === 'amount' ? '0.01' : undefined}
                          required
                          disabled={busy}
                          value={row[key]}
                          onChange={(e) => rowValue(i, key, e.target.value)}
                        />
                      </label>
                    ))}
                  </>
                )}
                <Button
                  variant="ghost"
                  disabled={busy || (spec.kind === 'journal' && rows.length <= 2)}
                  onClick={() => setRows(rows.filter((_, n) => n !== i))}
                >
                  Remove line {i + 1}
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              disabled={busy || rows.length >= (spec.kind === 'journal' ? 200 : 1000)}
              onClick={() =>
                setRows([
                  ...rows,
                  spec.kind === 'journal'
                    ? { accountId: '', debit: '0', credit: '0' }
                    : { date: today(), reference: '', amount: '' },
                ])
              }
            >
              Add line
            </Button>
          </fieldset>
        )}
        <div className="flex gap-3 justify-end">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" isLoading={busy}>
            Save {spec.kind === 'journal' ? 'and post journal' : ''}
          </Button>
        </div>
      </form>
    </dialog>
  );
}
