'use client';
import { FormEvent, useState } from 'react';
import { Button } from '@/components/ui';
import { Panel, StatusPill } from '@/components/WorkspaceUI';

export type MappingProfile = {
  id: string;
  templateId: string;
  name: string;
  officialVersion: string;
  revision: number;
  officialSourceUrl: string;
  validFrom: string;
  validUntil: string;
  status: string;
  definitionHash: string;
  createdBy: string;
  approvedBy?: string;
  definition: {
    columns: {
      header: string;
      sourceField: string;
      required: boolean;
      unique?: boolean;
      valueMap?: Record<string, string>;
      dateFormat?: string;
    }[];
  };
};
export type MappingCatalog = {
  targets: { templateId: string; reportType: string }[];
  sources: Record<string, string[]>;
  mappings: MappingProfile[];
};
type Column = {
  header: string;
  sourceField: string;
  required: boolean;
  unique: boolean;
  codes: string;
  dateFormat: string;
};
const blank = (): Column => ({
  header: '',
  sourceField: '',
  required: true,
  unique: false,
  codes: '',
  dateFormat: 'NONE',
});
const input = 'w-full rounded-lg border border-gray-300 bg-white p-2 text-gray-900';
const label = (value: string) => value.replaceAll('_', ' ').toLowerCase();
const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
function translations(text: string) {
  if (!text.trim()) return undefined;
  const result: Record<string, string> = Object.create(null);
  for (const line of text.split('\n').filter((l) => l.trim())) {
    const at = line.indexOf('=');
    if (at < 1) throw Error('Enter each code translation as saved value=portal code');
    const key = line.slice(0, at).trim();
    if (Object.prototype.hasOwnProperty.call(result, key))
      throw Error('Each saved value needs a single code translation');
    result[key] = line.slice(at + 1).trim();
  }
  return result;
}

export function PortalMappings({
  catalog,
  busy,
  userId,
  onCreate,
  onReview,
}: {
  catalog: MappingCatalog | null;
  busy: boolean;
  userId?: string;
  onCreate: (data: Record<string, unknown>) => Promise<boolean | undefined>;
  onReview: (id: string, data: Record<string, unknown>) => Promise<boolean | undefined>;
}) {
  const [editing, setEditing] = useState(false),
    [selected, setSelected] = useState<MappingProfile | null>(null);
  const [templateId, setTemplate] = useState('CBSE_OASIS_LOC'),
    [name, setName] = useState(''),
    [version, setVersion] = useState(''),
    [sourceUrl, setSource] = useState('');
  const [from, setFrom] = useState(today()),
    [until, setUntil] = useState(today()),
    [columns, setColumns] = useState<Column[]>([blank()]);
  const [error, setError] = useState(''),
    [notes, setNotes] = useState(''),
    [confirmed, setConfirmed] = useState(false);
  const target = catalog?.targets.find((t) => t.templateId === templateId);
  const fields = target ? catalog?.sources[target.reportType] || [] : [];
  function revise(row?: MappingProfile) {
    setSelected(null);
    setError('');
    setEditing(true);
    setTemplate(row?.templateId || 'CBSE_OASIS_LOC');
    setName(row?.name || '');
    setVersion(row?.officialVersion || '');
    setSource(row?.officialSourceUrl || '');
    setFrom(row?.validFrom.slice(0, 10) || today());
    setUntil(row?.validUntil.slice(0, 10) || today());
    setColumns(
      row
        ? row.definition.columns.map((c) => ({
            ...c,
            unique: !!c.unique,
            dateFormat: c.dateFormat || 'NONE',
            codes: Object.entries(c.valueMap || {})
              .map(([k, v]) => `${k}=${v}`)
              .join('\n'),
          }))
        : [blank()]
    );
  }
  function update(index: number, change: Partial<Column>) {
    setColumns((current) => current.map((col, i) => (i === index ? { ...col, ...change } : col)));
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const ok = await onCreate({
        templateId,
        name,
        officialVersion: version,
        officialSourceUrl: sourceUrl,
        validFrom: from,
        validUntil: until,
        columns: columns.map(({ codes, ...col }) => ({
          ...col,
          ...(codes.trim() ? { valueMap: translations(codes) } : {}),
        })),
      });
      if (ok) setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the mapping');
    }
  }
  if (!catalog)
    return (
      <p role="status">Mapping information is unavailable. Refresh the reporting workspace.</p>
    );
  return (
    <div className="space-y-5">
      <Panel
        title="Portal readiness"
        subtitle="All supported authorities use reviewed school mappings and manual portal submission until authorized direct access is connected."
      >
        <div className="grid gap-3 p-5 md:grid-cols-2">
          {catalog.targets.map((t) => {
            const profiles = catalog.mappings.filter((m) => m.templateId === t.templateId);
            const active = profiles.filter(
              (m) =>
                m.status === 'APPROVED' &&
                m.validFrom.slice(0, 10) <= today() &&
                m.validUntil.slice(0, 10) >= today()
            );
            return (
              <div className="rounded-xl border p-4" key={t.templateId}>
                <h3 className="font-semibold">{label(t.templateId)}</h3>
                <p>
                  {active.length
                    ? `${active.length} reviewed mapping(s) in date`
                    : profiles.length
                      ? 'Review or renew the saved mapping before use'
                      : 'Current official format and code mappings needed'}
                </p>
                <p className="text-sm text-gray-600 mt-2">
                  Direct submission requires authorized access from the authority.
                </p>
              </div>
            );
          })}
        </div>
      </Panel>
      <div className="flex flex-wrap gap-3 items-center">
        <Button disabled={busy} onClick={() => revise()}>
          New portal mapping
        </Button>
        <p className="text-sm text-gray-600">
          Use the authority’s actual column order, required fields and code lists. Saved mappings
          need another manager’s review.
        </p>
      </div>
      {editing && (
        <Panel
          title="Create a mapping revision"
          subtitle="No official layouts are guessed. Required fields that the system does not store will block export."
        >
          <form className="p-5 space-y-4" onSubmit={save}>
            {error && (
              <p role="alert" className="text-red-700">
                {error}
              </p>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <label>
                Portal
                <select
                  className={input}
                  aria-label="Mapping portal"
                  required
                  disabled={busy}
                  value={templateId}
                  onChange={(e) => {
                    setTemplate(e.target.value);
                    setColumns([blank()]);
                  }}
                >
                  {catalog.targets.map((t) => (
                    <option key={t.templateId} value={t.templateId}>
                      {label(t.templateId)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Mapping name
                <input
                  className={input}
                  required
                  minLength={3}
                  maxLength={120}
                  value={name}
                  disabled={busy}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Official format version / session
                <input
                  className={input}
                  required
                  maxLength={100}
                  value={version}
                  disabled={busy}
                  onChange={(e) => setVersion(e.target.value)}
                />
              </label>
              <label>
                Official format / instructions link
                <input
                  className={input}
                  type="url"
                  required
                  value={sourceUrl}
                  disabled={busy}
                  onChange={(e) => setSource(e.target.value)}
                />
              </label>
              <label>
                Valid from
                <input
                  className={input}
                  type="date"
                  required
                  value={from}
                  disabled={busy}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label>
                Valid through
                <input
                  className={input}
                  type="date"
                  required
                  value={until}
                  disabled={busy}
                  onChange={(e) => setUntil(e.target.value)}
                />
              </label>
            </div>
            <fieldset className="min-w-0 space-y-4">
              <legend className="font-semibold">Columns in the exact portal order</legend>
              {columns.map((col, i) => (
                <div className="border rounded-xl p-4 space-y-3" key={i}>
                  <h3 className="font-semibold">Column {i + 1}</h3>
                  <div className="grid gap-3 md:grid-cols-2">
                    <label>
                      Official column heading {i + 1}
                      <input
                        className={input}
                        required
                        maxLength={120}
                        disabled={busy}
                        value={col.header}
                        onChange={(e) => update(i, { header: e.target.value })}
                      />
                    </label>
                    <label>
                      Saved school field {i + 1}
                      <select
                        className={input}
                        aria-label={'Saved school field ' + (i + 1)}
                        required
                        disabled={busy}
                        value={col.sourceField}
                        onChange={(e) => update(i, { sourceField: e.target.value })}
                      >
                        <option value="">Choose…</option>
                        <option value="UNAVAILABLE">Not stored — complete externally</option>
                        {fields.map((f) => (
                          <option key={f} value={f}>
                            {f}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Value translations {i + 1}
                      <textarea
                        className={input}
                        disabled={busy}
                        value={col.codes}
                        placeholder={
                          'Saved value=portal code\nCopy codes from the official instructions'
                        }
                        onChange={(e) => update(i, { codes: e.target.value })}
                      />
                    </label>
                    <label>
                      Date format {i + 1}
                      <select
                        className={input}
                        aria-label={'Date format ' + (i + 1)}
                        disabled={busy}
                        value={col.dateFormat}
                        onChange={(e) => update(i, { dateFormat: e.target.value })}
                      >
                        {['NONE', 'YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY'].map((f) => (
                          <option key={f} value={f}>
                            {f === 'NONE' ? 'Keep saved value' : f}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="flex gap-4 flex-wrap">
                    <label>
                      <input
                        type="checkbox"
                        checked={col.required}
                        disabled={busy}
                        onChange={(e) => update(i, { required: e.target.checked })}
                      />{' '}
                      Required by portal
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={col.unique}
                        disabled={busy}
                        onChange={(e) => update(i, { unique: e.target.checked })}
                      />{' '}
                      Must be unique
                    </label>
                    <Button
                      variant="ghost"
                      disabled={busy || columns.length === 1}
                      onClick={() => setColumns(columns.filter((_, n) => n !== i))}
                    >
                      Remove column {i + 1}
                    </Button>
                  </div>
                </div>
              ))}
            </fieldset>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="outline"
                disabled={busy || columns.length >= 150}
                onClick={() => setColumns([...columns, blank()])}
              >
                Add column
              </Button>
              <Button type="submit" disabled={busy}>
                Save mapping for review
              </Button>
              <Button variant="ghost" disabled={busy} onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </Panel>
      )}
      <Panel title="Saved mapping revisions">
        <div className="p-5 space-y-3">
          {!catalog.mappings.length && (
            <p>
              No mappings have been saved. Obtain the current official format to configure the first
              revision.
            </p>
          )}
          {catalog.mappings.map((row) => (
            <div
              className="border rounded-xl p-4 flex flex-wrap gap-3 items-center justify-between"
              key={row.id}
            >
              <div>
                <h3 className="font-semibold">{row.name}</h3>
                <p>
                  {label(row.templateId)} · {row.officialVersion} · revision {row.revision} ·{' '}
                  <StatusPill value={row.status} />
                </p>
                <p className="text-sm">
                  {row.validFrom.slice(0, 10)} through {row.validUntil.slice(0, 10)}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setSelected(row);
                    setNotes('');
                    setConfirmed(false);
                  }}
                >
                  Review mapping
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => revise(row)}>
                  New revision
                </Button>
              </div>
            </div>
          ))}
        </div>
      </Panel>
      {selected && (
        <Panel
          title={'Review · ' + selected.name}
          subtitle={`${selected.officialVersion} · revision ${selected.revision}`}
        >
          <div className="p-5 space-y-4">
            <a
              href={selected.officialSourceUrl}
              target="_blank"
              rel="noreferrer"
              className="underline break-all"
            >
              Open official format / instructions
            </a>
            <ol className="list-decimal pl-5 space-y-3">
              {selected.definition.columns.map((c, i) => (
                <li key={i}>
                  <strong>{c.header}</strong> ← {c.sourceField} ·{' '}
                  {c.required ? 'required' : 'optional'}
                  {c.unique && ' · unique'}
                  {c.dateFormat && c.dateFormat !== 'NONE' && ' · ' + c.dateFormat}
                  {c.valueMap && (
                    <pre className="text-sm whitespace-pre-wrap break-all">
                      {Object.entries(c.valueMap)
                        .map(([k, v]) => `${k} → ${v}`)
                        .join('\n')}
                    </pre>
                  )}
                </li>
              ))}
            </ol>
            {selected.status !== 'RETIRED' && (
              <>
                <label className="block">
                  Review / retirement notes
                  <textarea
                    className={input}
                    value={notes}
                    disabled={busy}
                    minLength={10}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
                {selected.status === 'DRAFT' && (
                  <label className="block">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      disabled={busy}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />{' '}
                    I compared every column, code list and required field against the linked
                    official format.
                  </label>
                )}
                <div className="flex flex-wrap gap-3">
                  {selected.status === 'DRAFT' && (
                    <Button
                      disabled={
                        busy ||
                        !confirmed ||
                        notes.trim().length < 10 ||
                        selected.createdBy === userId
                      }
                      onClick={async () => {
                        if (
                          await onReview(selected.id, {
                            action: 'APPROVE',
                            definitionHash: selected.definitionHash,
                            notes,
                          })
                        )
                          setSelected(null);
                      }}
                    >
                      Approve reviewed mapping
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    disabled={busy || notes.trim().length < 10}
                    onClick={async () => {
                      if (
                        await onReview(selected.id, {
                          action: 'RETIRE',
                          definitionHash: selected.definitionHash,
                          notes,
                        })
                      )
                        setSelected(null);
                    }}
                  >
                    Retire mapping
                  </Button>
                </div>
                {selected.createdBy === userId && selected.status === 'DRAFT' && (
                  <p>A different school manager must approve this revision.</p>
                )}
              </>
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}
