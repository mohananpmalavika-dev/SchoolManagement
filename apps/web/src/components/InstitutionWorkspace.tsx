'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Download, Plus, RefreshCw } from 'lucide-react';
import {
  institutionTypes,
  institutionManagers,
  institutionResources,
  resourcesForInstitution,
  type InstitutionField,
  type InstitutionRecordData,
} from '@krypton/types';
import { apiClient } from '@/lib/api-client';
import { useAuth } from '@/contexts/AuthContext';
import { preferredStudent, useStudentPreference } from '@/hooks/useStudentPreference';
import { messageFor } from '@/lib/workspace';
import { Button } from './ui';
import { EmptyState, PageHeading, Panel, StatusPill } from './WorkspaceUI';
import { AcademicDocumentDialog, DegreeEligibility } from './InstitutionAcademicDocuments';

type Row = InstitutionRecordData;
const root = '/institutions';
function localTime(value: string) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function csvDownload(rows: any[]) {
  const columns = [
    'studentName',
    'programme',
    'batch',
    'attemptedCredits',
    'earnedCredits',
    'cgpa',
    'backlogs',
  ];
  const cell = (value: any) =>
    '"' +
    String(value ?? '')
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""') +
    '"';
  const blob = new Blob(
    [
      '\ufeff' +
        [
          columns.join(','),
          ...rows.map((row) => columns.map((key) => cell(row[key])).join(',')),
        ].join('\r\n'),
    ],
    { type: 'text/csv;charset=utf-8' }
  );
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = 'institution-progress.csv';
  link.click();
  URL.revokeObjectURL(url);
}
export function InstitutionWorkspace({ personal = false }: { personal?: boolean }) {
  const { user } = useAuth(),
    manager = institutionManagers.includes(user?.role || '');
  const userId = user?.id, tenantId = user?.tenantId;
  const [profile, setProfile] = useState<any>(null),
    [settings, setSettings] = useState<any>(null);
  const [kind, setKind] = useState(''),
    [options, setOptions] = useState<Record<string, any[]>>({});
  const [rows, setRows] = useState<Row[]>([]),
    [cursor, setCursor] = useState<string | null>(null),
    [search, setSearch] = useState('');
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false);
  const [report, setReport] = useState<any>(null),
    [family, setFamily] = useState<any>(null),
    [studentId, setStudentId] = useStudentPreference();
  const [editing, setEditing] = useState<Row | 'new' | null>(null),
    [values, setValues] = useState<Record<string, string>>({}),
    [formError, setFormError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const loadController = useRef<AbortController | null>(null);
  const cancelLoad = useCallback(() => { loadController.current?.abort(); }, []);
  const [credentialId, setCredentialId] = useState(''), [eligibility, setEligibility] = useState<any>(null);
  const facilities = useMemo(() => profile
    ? resourcesForInstitution(profile.types).filter(
        ([key, config]) =>
          manager ||
          config.teaching ||
          ['offerings', 'courses', 'batches', 'registrations'].includes(key)
      )
    : [], [profile, manager]);
  const config = institutionResources[kind],
    canWrite = manager || config?.teaching;
  const [choiceSearch, setChoiceSearch] = useState<Record<string, string>>({});
  const bootstrap = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get(root + '/profile');
      setProfile(data);
      setSettings(structuredClone(data));
      if (!personal) {
        const choices = await apiClient.get(root + '/options');
        setOptions(choices.data);
      }
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setLoading(false);
    }
  }, [personal]);
  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);
  useEffect(() => {
    if (profile && !kind) setKind(facilities[0]?.[0] || '');
  }, [profile, kind, facilities]);
  const load = useCallback(
    async (next?: string) => {
      if (personal || !kind) return;
      cancelLoad();
      const controller = new AbortController();
      loadController.current = controller;
      setLoading(true);
      setError('');
      try {
        const { data } = await apiClient.get(root + '/records/' + kind, {
          params: { cursor: next || undefined, search: search || undefined },
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setRows(data.items);
        setCursor(data.nextCursor);
      } catch (err) {
        if (controller.signal.aborted) return;
        setRows([]);
        setError(messageFor(err));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [kind, personal, search, cancelLoad]
  );
  useEffect(() => {
    void load();
    return cancelLoad;
  }, [load, cancelLoad]);
  const loadPersonal = useCallback(async () => {
    if (!personal) return;
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.get(root + '/personal', {
        params: { studentId: studentId || undefined },
      });
      setFamily(data);
      if (!studentId)
        setStudentId(
          preferredStudent(tenantId, userId, data.students) || data.studentId || ''
        );
    } catch (err) {
      setFamily(null);
      setError(messageFor(err));
    } finally {
      setLoading(false);
    }
  }, [personal, studentId, setStudentId, userId, tenantId]);
  useEffect(() => {
    void loadPersonal();
  }, [loadPersonal]);
  useEffect(() => {
    if (editing) dialog.current?.showModal();
    else dialog.current?.close();
  }, [editing]);
  async function mutate(operation: () => Promise<any>, success: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
      setNotice(success);
      if (personal) await loadPersonal();
      else {
        await load();
        const choices = await apiClient.get(root + '/options');
        setOptions(choices.data);
      }
      return true;
    } catch (err) {
      setError(messageFor(err));
      return false;
    } finally {
      setBusy(false);
    }
  }
  function open(row: Row | 'new') {
    const initial: Record<string, string> = { name: row === 'new' ? '' : row.name, code: row === 'new' ? '' : row.code };
    for (const field of config.fields) {
      const value = row === 'new' ? undefined : row.data[field.key];
      initial[field.key] =
        value === undefined
          ? field.key === 'studentId'
            ? preferredStudent(user?.tenantId, user?.id, options.students || [])
            : ''
          : field.type === 'datetime-local'
            ? localTime(value)
            : String(value);
    }
    setValues(initial);
    setChoiceSearch({});
    setFormError('');
    setEditing(row);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const data: Record<string, any> = {};
      for (const field of config.fields) {
        const value = values[field.key];
        if (!value && field.optional) continue;
        data[field.key] =
          field.type === 'number'
            ? value === ''
              ? undefined
              : Number(value)
            : field.type === 'datetime-local' && value
              ? new Date(value).toISOString()
              : value;
      }
      const student = options.students?.find((choice) => choice.id === values.studentId);
      const name = (
        values.name.trim() ||
        [config.title, student?.name, values.assessedOn || values.startDate || values.startsAt]
          .filter(Boolean)
          .join(' · ')
      ).slice(0, 160);
      const id = editing && editing !== 'new' ? editing.id : '';
      const payload = {
        data: { name, data, ...(values.code.trim() ? { code: values.code.trim() } : {}), ...(id && editing !== 'new' ? { version: editing!.version } : {}) },
      };
      if (id) await apiClient.patch(root + '/records/' + kind + '/' + id, payload);
      else await apiClient.post(root + '/records/' + kind, payload);
      setEditing(null);
      setNotice('Record saved. Activate it when it is ready.');
      await load();
      const choices = await apiClient.get(root + '/options');
      setOptions(choices.data);
    } catch (err) {
      setFormError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }
  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { data } = await apiClient.post(root + '/profile', {
        data: {
          types: settings.types,
          gradeBands: settings.gradeBands,
          gradingConfirmed: settings.gradingConfirmed,
          version: settings.version,
        },
      });
      setProfile(data);
      setSettings(structuredClone(data));
      setKind('');
      setNotice('Institution settings saved.');
      window.dispatchEvent(new Event('preschool-configuration-changed'));
      const choices = await apiClient.get(root + '/options');
      setOptions(choices.data);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }
  function choicesFor(field: InstitutionField) {
    let choices = options[field.ref || ''] || [];
    if (field.key === 'sessionId')
      choices = choices.filter(
        (row) => !values.offeringId || row.data.offeringId === values.offeringId
      );
    return choices;
  }
  async function findChoices(field: InstitutionField) {
    setBusy(true);
    setFormError('');
    try {
      const { data } = await apiClient.get(root + '/choices/' + field.ref, {
        params: {
          search: choiceSearch[field.key] || '',
          offeringId:
            field.key === 'studentId' && !['registrations', 'credit-transfers'].includes(kind)
              ? values.offeringId || undefined
              : undefined,
        },
      });
      setOptions((current) => {
        const selected = (current[field.ref!] || []).find((row) => row.id === values[field.key]);
        return {
          ...current,
          [field.ref!]:
            selected && !data.some((row: any) => row.id === selected.id)
              ? [selected, ...data]
              : data,
        };
      });
      if (!data.length)
        setFormError('No matching choices were found. Check the search and saved active records.');
    } catch (err) {
      setFormError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }
  function display(field: InstitutionField, value: any) {
    return field.ref
      ? (options[field.ref] || []).find((row) => row.id === value)?.name || value
      : value;
  }
  return (
    <div className="institution-workspace content-stack min-w-0" style={{ gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <PageHeading
        eyebrow="ONE CAMPUS, EVERY LEARNING PATH"
        title={personal ? 'My institution journey' : 'School & college details'}
        description="Programmes, batches, teaching, credits, careers and campus services connected to your existing student records."
        actions={
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void (personal ? loadPersonal() : bootstrap())}
            leftIcon={<RefreshCw size={16} />}
          >
            Refresh
          </Button>
        }
      />
      {error && (
        <div className="state-box" role="alert">
          {error}
          <Button
            size="sm"
            variant="outline"
            onClick={() => void (personal ? loadPersonal() : bootstrap())}
          >
            Try again
          </Button>
        </div>
      )}
      {notice && (
        <div className="state-box success" role="status">
          {notice}
        </div>
      )}
      {profile && (
        <div className="flex flex-wrap gap-2">
          {profile.types.map((type: keyof typeof institutionTypes) => (
            <span className="pill neutral" key={type}>
              {institutionTypes[type]}
            </span>
          ))}
        </div>
      )}
      {manager && !personal && settings && (
        <details className="panel p-5" open={profile?.version === 0}>
          <summary className="font-semibold cursor-pointer">
            Institution types & grading policy
          </summary>
          <form onSubmit={saveSettings} className="content-stack mt-5">
            <p className="muted">
              Select every institution type operated in this workspace. Existing admissions, fees,
              attendance, homework, staff pay and school messages stay together.
            </p>
            <div className="form-grid">
              {Object.entries(institutionTypes).map(([key, label]) => (
                <label className="institution-type" key={key}>
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={settings.types.includes(key)}
                    onChange={(event) =>
                      setSettings((current: any) => ({
                        ...current,
                        types: event.target.checked
                          ? [...current.types, key]
                          : current.types.filter((type: string) => type !== key),
                      }))
                    }
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="muted">
              Review your institution’s approved grading policy. These editable example bands are
              not a university or board rule. Each course also defines its own component pass
              requirements.
            </p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Minimum percentage</th>
                    <th>Grade</th>
                    <th>Grade points (0–10)</th>
                  </tr>
                </thead>
                <tbody>
                  {settings.gradeBands.map((band: any, index: number) => (
                    <tr key={index}>
                      {['minimum', 'grade', 'points'].map((key) => (
                        <td key={key}>
                          <input
                            aria-label={key + ' band ' + (index + 1)}
                            type={key === 'grade' ? 'text' : 'number'}
                            min={0}
                            max={key === 'minimum' ? 100 : 10}
                            step="any"
                            required
                            value={band[key]}
                            onChange={(event) =>
                              setSettings((current: any) => ({
                                ...current,
                                gradeBands: current.gradeBands.map(
                                  (value: any, position: number) =>
                                    position === index
                                      ? {
                                          ...value,
                                          [key]:
                                            key === 'grade'
                                              ? event.target.value
                                              : Number(event.target.value),
                                        }
                                      : value
                                ),
                              }))
                            }
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="flex gap-3 items-center">
              <input
                type="checkbox"
                checked={settings.gradingConfirmed}
                onChange={(event) =>
                  setSettings((current: any) => ({
                    ...current,
                    gradingConfirmed: event.target.checked,
                  }))
                }
              />
              I reviewed the grading policy for this institution.
            </label>
            <div>
              <Button type="submit" isLoading={busy}>
                Save institution settings
              </Button>
            </div>
          </form>
        </details>
      )}
      {personal ? (
        <InstitutionPersonal
          family={family}
          loading={loading}
          studentId={studentId}
          setStudentId={setStudentId}
          studentRole={user?.role === 'STUDENT'}
          busy={busy}
          openCredential={setCredentialId}
          apply={(id) =>
            void mutate(
              () => apiClient.post(root + '/apply', { opportunityId: id }),
              'Placement application saved.'
            )
          }
        />
      ) : (
        profile && (
          <>
            <div className="flex flex-wrap gap-4 items-end">
              <div className="field flex-1">
                <label htmlFor="institution-facility">Facility</label>
                <select
                  id="institution-facility"
                  disabled={busy || !!editing}
                  value={kind}
                  onChange={(event) => {
                    setSearch('');
                    setKind(event.target.value);
                    setReport(null);
                    setEligibility(null);
                  }}
                >
                  {['Prepare', 'Enrol', 'Teach', 'Assess', 'Careers', 'Services', 'Support'].map(
                    (group) => (
                      <optgroup label={group} key={group}>
                        {facilities
                          .filter(([, value]) => value.group === group)
                          .map(([key, value]) => (
                            <option value={key} key={key}>
                              {value.title}
                            </option>
                          ))}
                      </optgroup>
                    )
                  )}
                </select>
              </div>
              {manager && (
                <Button
                  variant="outline"
                  isLoading={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      setReport((await apiClient.get(root + '/mis')).data);
                    } catch (err) {
                      setError(messageFor(err));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Institution reports
                </Button>
              )}
            </div>
            {report && <InstitutionReport report={report} />}
            {eligibility && <Panel title="Saved academic eligibility"><div className="p-5"><DegreeEligibility progress={eligibility}/></div></Panel>}
            {config && (
              <Panel title={config.title} subtitle={config.description}>
                <div className="p-5 content-stack">
                  <div className="flex flex-wrap justify-between gap-3">
                    <form
                      className="flex gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void load();
                      }}
                    >
                      <input
                        aria-label="Search records"
                        type="search"
                        maxLength={100}
                        placeholder="Search names or references"
                        value={search}
                        onChange={(event) => setSearch(event.target.value)}
                      />
                      <Button type="submit" variant="outline">
                        Search
                      </Button>
                    </form>
                    {canWrite && (
                      <Button
                        disabled={busy || loading}
                        leftIcon={<Plus size={16} />}
                        onClick={() => open('new')}
                      >
                        Add record
                      </Button>
                    )}
                  </div>
                  {loading ? (
                    <p role="status">Loading saved records…</p>
                  ) : !rows.length ? (
                    <EmptyState
                      title="No records here yet"
                      description="Prepare the required choices, save a draft, then activate it when ready."
                    />
                  ) : (
                    <div className="content-stack">
                      {rows.map((row) => (
                        <article className="panel p-5 content-stack" key={row.id}>
                          <div className="flex flex-wrap justify-between gap-3">
                            <div>
                              <h3 className="font-semibold">{row.name}</h3>
                              <p className="muted text-sm">
                                {row.code} · Version {row.version}
                              </p>
                            </div>
                            <StatusPill
                              value={
                                row.kind === 'results' && row.status === 'ACTIVE'
                                  ? 'PUBLISHED'
                                  : row.status
                              }
                            />
                          </div>
                          <details>
                            <summary className="cursor-pointer">Record details</summary>
                            <dl className="institution-details">
                              {config.fields
                                .filter((field) => row.data[field.key] !== undefined)
                                .map((field) => (
                                  <div key={field.key}>
                                    <dt>{field.label}</dt>
                                    <dd>{String(display(field, row.data[field.key]))}</dd>
                                  </div>
                                ))}
                            </dl>
                          </details>
                          {row.kind === 'results' && row.data.snapshot && (
                            <p className="font-semibold">
                              {row.data.snapshot.percentage}% · Grade {row.data.snapshot.grade} ·{' '}
                              {row.data.snapshot.earnedCredits} / {row.data.snapshot.credits}{' '}
                              credits · {row.data.snapshot.passed ? 'Passed' : 'Backlog'}
                            </p>
                          )}
                          {kind === 'credit-transfers' && row.data.snapshot && <p>Approved {row.data.snapshot.credits} credits · {row.data.snapshot.courseCode} · Regulation version {row.data.snapshot.regulationVersion}</p>}
                          {kind === 'credentials' && row.data.snapshot && <Button size="sm" variant="outline" onClick={() => setCredentialId(row.id)}>Open issued document</Button>}
                          {kind === 'credentials' && row.status === 'DRAFT' && <Button size="sm" variant="outline" disabled={busy} onClick={async () => {
                            setBusy(true); setError('');
                            try { setEligibility((await apiClient.get(root + '/eligibility', { params: { studentId: row.studentId, batchId: row.data.batchId, completedOn: row.data.completedOn } })).data); }
                            catch (err) { setError(messageFor(err)); } finally { setBusy(false); }
                          }}>Check degree eligibility</Button>}
                          {manager &&
                            kind === 'intakes' &&
                            row.status === 'ACTIVE' &&
                            !row.studentId && (
                              <Button
                                size="sm"
                                disabled={busy}
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      'Enrol this applicant in the student directory and selected cohort?'
                                    )
                                  )
                                    void mutate(
                                      () =>
                                        apiClient.post(
                                          root + '/records/intakes/' + row.id + '/admit',
                                          { version: row.version }
                                        ),
                                      'Student enrolled. Portal access can be linked by your account administrator.'
                                    );
                                }}
                              >
                                Enrol applicant
                              </Button>
                            )}
                          {canWrite && (
                            <div className="flex flex-wrap gap-2">
                              {(row.status === 'DRAFT' ||
                                (row.status === 'ACTIVE' &&
                                  ![
                                    'departments',
                                    'programmes',
                                    'batches',
                                    'courses',
                                    'offerings',
                                    'hostel-rooms',
                                    'registrations',
                                    'results',
                                    'academic-regulations',
                                    'credit-transfers',
                                    'credentials',
                                  ].includes(kind))) && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={() => open(row)}
                                >
                                  Edit record
                                </Button>
                              )}
                              {(row.status === 'DRAFT'
                                ? [['results', 'credentials'].includes(kind) ? 'publish' : 'activate', 'cancel']
                                : row.status === 'ACTIVE' && kind !== 'results'
                                  ? kind === 'credentials' ? [] : ['intakes', 'academic-regulations', 'credit-transfers'].includes(kind)
                                    ? ['cancel']
                                    : ['complete', 'cancel']
                                  : []
                              ).map((action) => (
                                <Button
                                  key={action}
                                  size="sm"
                                  variant={
                                    action === 'activate' || action === 'publish'
                                      ? 'primary'
                                      : 'outline'
                                  }
                                  disabled={busy}
                                  onClick={() => {
                                    if (
                                      action === 'cancel' &&
                                      !window.confirm('Cancel this saved record?')
                                    )
                                      return;
                                    void mutate(
                                      () =>
                                        apiClient.post(
                                          root + '/records/' + kind + '/' + row.id + '/' + action,
                                          { version: row.version }
                                        ),
                                      action === 'publish'
                                        ? kind === 'credentials' ? 'Academic document issued.' : 'Result published.'
                                        : 'Record ' + action + 'd.'
                                    );
                                  }}
                                >
                                  {action === 'publish'
                                    ? kind === 'credentials' ? 'Issue document' : 'Publish result'
                                    : action === 'activate'
                                      ? kind === 'credit-transfers' ? 'Approve transfer' : kind === 'academic-regulations' ? 'Activate rules' : 'Activate record'
                                      : action === 'complete'
                                        ? 'Mark complete'
                                        : 'Cancel record'}
                                </Button>
                              ))}
                            </div>
                          )}
                        </article>
                      ))}
                    </div>
                  )}
                  {cursor && (
                    <Button variant="outline" onClick={() => void load(cursor)}>
                      Next page
                    </Button>
                  )}
                </div>
              </Panel>
            )}
          </>
        )
      )}
      <dialog
        ref={dialog}
        className="submission-dialog"
        aria-labelledby="institution-form-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
          else setEditing(null);
        }}
      >
        {editing && config && (
          <>
            <div className="modal-header">
              <h2 id="institution-form-title">
                {editing === 'new' ? 'Add ' : 'Edit '}
                {config.title.toLowerCase()}
              </h2>
              <Button variant="ghost" disabled={busy} onClick={() => setEditing(null)}>
                Close
              </Button>
            </div>
            <form className="p-6 content-stack" onSubmit={save}>
              {formError && (
                <div role="alert" className="state-box">
                  {formError}
                </div>
              )}
              <div className="field">
                <label htmlFor="institution-name">Record name (optional)</label>
                <input
                  id="institution-name"
                  maxLength={160}
                  placeholder="Generated from this record if left blank"
                  value={values.name || ''}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, name: event.target.value }))
                  }
                />
              </div>
              <div className="form-grid">
                <div className="field"><label htmlFor="institution-code">Reference / document number (optional)</label><input id="institution-code" maxLength={80} disabled={busy} value={values.code || ''} onChange={event => setValues(current => ({ ...current, code: event.target.value }))}/><p className="muted text-sm">A unique reference is generated when left blank.</p></div>
                {config.fields.map((field) => (
                  <div className="field" key={field.key}>
                    <label htmlFor={'institution-' + field.key}>
                      {field.label}
                      {field.optional ? '' : ' *'}
                    </label>
                    {field.ref && (
                      <div className="flex gap-2 mb-2">
                        <input
                          type="search"
                          aria-label={'Find ' + field.label}
                          placeholder="Find a saved choice"
                          maxLength={100}
                          value={choiceSearch[field.key] || ''}
                          disabled={busy}
                          onChange={(event) =>
                            setChoiceSearch((current) => ({
                              ...current,
                              [field.key]: event.target.value,
                            }))
                          }
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void findChoices(field)}
                        >
                          Find
                        </Button>
                      </div>
                    )}
                    {field.ref || field.options ? (
                      <select
                        id={'institution-' + field.key}
                        required={!field.optional}
                        disabled={busy}
                        value={values[field.key] || ''}
                        onChange={(event) =>
                          setValues((current) => ({ ...current, [field.key]: event.target.value }))
                        }
                      >
                        <option value="">Choose {field.label.toLowerCase()}</option>
                        {field.options
                          ?.filter(
                            (value) =>
                              field.key !== 'institutionType' || profile.types.includes(value)
                          )
                          .map((value) => (
                            <option key={value} value={value}>
                              {value.replaceAll('_', ' ')}
                            </option>
                          ))}
                        {choicesFor(field).map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.name}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        id={'institution-' + field.key}
                        required={!field.optional}
                        disabled={busy}
                        maxLength={5000}
                        rows={3}
                        value={values[field.key] || ''}
                        onChange={(event) =>
                          setValues((current) => ({ ...current, [field.key]: event.target.value }))
                        }
                      />
                    ) : (
                      <input
                        id={'institution-' + field.key}
                        type={field.type || 'text'}
                        required={!field.optional}
                        disabled={busy}
                        min={field.min}
                        max={field.max}
                        step={field.type === 'number' && !field.integer ? 'any' : undefined}
                        maxLength={255}
                        value={values[field.key] ?? ''}
                        onChange={(event) =>
                          setValues((current) => ({ ...current, [field.key]: event.target.value }))
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
              <Button type="submit" isLoading={busy}>
                Save record
              </Button>
            </form>
          </>
        )}
      </dialog>
      {credentialId && <AcademicDocumentDialog id={credentialId} manager={manager} onClose={() => setCredentialId('')} onChanged={() => { void load(); }}/>}
    </div>
  );
}

function InstitutionReport({ report }: { report: any }) {
  const a = report.attendance,
    denominator = a.recorded - a.excused;
  return (
    <Panel
      title="Institution reports"
      subtitle={'Generated ' + new Date(report.generatedAt).toLocaleString()}
    >
      <div className="p-5 content-stack">
        <div className="institution-metrics">
          {[
            [
              'Session attendance',
              denominator ? ((a.present / denominator) * 100).toFixed(1) + '%' : 'No evidence',
            ],
            ['Hostel beds', report.hostel.occupied + ' / ' + report.hostel.beds],
            [
              'Training hours',
              report.training.completedHours + ' / ' + report.training.requiredHours,
            ],
            ['Placement offers', report.placement.offers],
            ['Joined placements', report.placement.joined],
          ].map(([label, value]) => (
            <div className="panel p-4" key={label}>
              <span className="muted">{label}</span>
              <strong className="block text-2xl">{value}</strong>
            </div>
          ))}
        </div>
        <p className="muted">
          Attendance excludes excused sessions. Missing marks stay unpublished. Re-examination
          results replace earlier attempts for the same course within each cohort.
        </p>
        <div>
          <Button
            variant="outline"
            leftIcon={<Download size={15} />}
            onClick={() => csvDownload(report.transcripts)}
          >
            Export credit progress CSV
          </Button>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Programme / cohort</th>
                <th>Earned / attempted credits</th>
                <th>CGPA</th>
                <th>Backlogs</th>
              </tr>
            </thead>
            <tbody>
              {report.transcripts.map((row: any) => (
                <tr key={row.studentId + row.batchId}>
                  <td>{row.studentName}</td>
                  <td>
                    {row.programme}
                    <br />
                    {row.batch}
                  </td>
                  <td>
                    {row.earnedCredits} / {row.attemptedCredits}
                  </td>
                  <td>{row.cgpa ?? '—'}</td>
                  <td>{row.backlogs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <details>
          <summary>Facility status counts</summary>
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Facility</th>
                  <th>Draft</th>
                  <th>Active</th>
                  <th>Completed</th>
                </tr>
              </thead>
              <tbody>
                {report.counts
                  .filter((row: any) => row.draft + row.active + row.completed > 0)
                  .map((row: any) => (
                    <tr key={row.kind}>
                      <td>{row.title}</td>
                      <td>{row.draft}</td>
                      <td>{row.active}</td>
                      <td>{row.completed}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </Panel>
  );
}
function InstitutionPersonal({
  family,
  loading,
  studentId,
  setStudentId,
  studentRole,
  busy,
  apply,
  openCredential,
}: {
  family: any;
  loading: boolean;
  studentId: string;
  setStudentId: (id: string) => void;
  studentRole: boolean;
  busy: boolean;
  apply: (id: string) => void;
  openCredential: (id: string) => void;
}) {
  if (!family) return loading ? <p role="status">Loading your institution records…</p> : null;
  return (
    <div className="content-stack">
      {family.students.length > 1 && (
        <div className="field">
          <label htmlFor="institution-child">Student</label>
          <select
            id="institution-child"
            value={studentId}
            onChange={(event) => setStudentId(event.target.value)}
          >
            {family.students.map((row: any) => (
              <option value={row.id} key={row.id}>
                {row.firstName} {row.lastName}
              </option>
            ))}
          </select>
        </div>
      )}
      {!family.studentId && (
        <EmptyState
          title="No linked student"
          description="Your institution can connect your student or family account."
        />
      )}
      {family.transcripts.map((row: any) => (
        <Panel
          title={row.programme + ' · ' + row.batch}
          key={row.batchId}
          subtitle={`${row.earnedCredits} / ${row.attemptedCredits} credits · CGPA ${row.cgpa ?? '—'} · ${row.backlogs} backlogs`}
        >
          <div className="p-5 content-stack">
            {row.checks && <DegreeEligibility progress={row}/>}
            <p className="muted">
              Published institutional results; the institution’s reviewed credit rules apply.
            </p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Study period</th>
                    <th>SGPA</th>
                    <th>Earned credits</th>
                    <th>Backlogs</th>
                  </tr>
                </thead>
                <tbody>
                  {row.semesters.map((semester: any) => (
                    <tr key={semester.semester}>
                      <td>{semester.semester}</td>
                      <td>{semester.sgpa ?? '—'}</td>
                      <td>
                        {semester.earnedCredits} / {semester.attemptedCredits}
                      </td>
                      <td>{semester.backlogs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Course</th>
                    <th>Attempt</th>
                    <th>Percentage</th>
                    <th>Grade</th>
                    <th>Credits</th>
                  </tr>
                </thead>
                <tbody>
                  {row.courses.map((course: any) => (
                    <tr key={course.resultId}>
                      <td>{course.courseName}{course.source === 'TRANSFER' && <p className="muted text-sm">Transferred · {course.sourceInstitution}</p>}</td>
                      <td>{course.attempt ?? '—'}</td>
                      <td>{course.percentage == null ? '—' : course.percentage + '%'}</td>
                      <td>{course.grade}</td>
                      <td>
                        {course.earnedCredits} / {course.credits}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>
      ))}
      {!!family.sessions.length && (
        <Panel title="Upcoming / active sessions">
          <div className="p-5 content-stack">
            {family.sessions.map((row: Row) => (
              <div key={row.id}>
                <strong>{row.name}</strong>
                <p>
                  {new Date(row.data.startsAt).toLocaleString()} –{' '}
                  {new Date(row.data.endsAt).toLocaleString()} · {row.data.room}
                </p>
              </div>
            ))}
          </div>
        </Panel>
      )}
      {!!family.opportunities.length && (
        <Panel title="Placement opportunities">
          <div className="p-5 content-stack">
            {family.opportunities.map((row: Row) => (
              <article className="panel p-4" key={row.id}>
                <h3 className="font-semibold">
                  {row.name} · {row.data.employer}
                </h3>
                <p>{row.data.details}</p>
                <p className="muted">Apply by {row.data.deadline}</p>
                {studentRole && (
                  <Button
                    size="sm"
                    disabled={
                      busy ||
                      family.records.some(
                        (record: Row) =>
                          record.kind === 'placement-applications' &&
                          record.data.opportunityId === row.id
                      )
                    }
                    onClick={() => apply(row.id)}
                  >
                    Apply for opportunity
                  </Button>
                )}
              </article>
            ))}
          </div>
        </Panel>
      )}
      <Panel title="My registrations & campus records">
        <div className="p-5 content-stack">
          {!family.records.length && (
            <EmptyState
              title="No published institution records yet"
              description="Active registrations, published results and campus services appear here."
            />
          )}
          {family.records
            .filter((row: Row) => row.kind !== 'results')
            .map((row: Row) => (
              <article className="panel p-4" key={row.id}>
                <h3 className="font-semibold">{row.name}</h3>
                <p className="muted">{institutionResources[row.kind]?.title}</p>
                <StatusPill value={row.status} />
                {row.kind === 'credentials' && row.data.snapshot && <Button size="sm" variant="outline" onClick={() => openCredential(row.id)}>Open issued document</Button>}
                <dl className="institution-details">
                  {institutionResources[row.kind]?.fields
                    .filter((field) => !field.ref && row.data[field.key] !== undefined)
                    .map((field) => (
                      <div key={field.key}>
                        <dt>{field.label}</dt>
                        <dd>{String(row.data[field.key])}</dd>
                      </div>
                    ))}
                </dl>
              </article>
            ))}
        </div>
      </Panel>
    </div>
  );
}
