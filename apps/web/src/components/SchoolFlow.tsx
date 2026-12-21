'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { BookOpen, CheckCircle2, ClipboardCheck, Flag, RefreshCw, Route, Save } from 'lucide-react';
import { apiClient } from '@/lib/api-client';
import { messageFor } from '@/lib/workspace';
import { useAuth } from '@/contexts/AuthContext';
import { canWriteResource } from '@/lib/resource-access';
import { OfflineQueuedError } from '@/lib/offline-queue';
import { PageHeading, EmptyState } from './WorkspaceUI';
import { Button } from './ui';
import { RegisterPage } from './RegisterPage';
import { MisWorkspace } from './MisWorkspace';
import { AcademicSetupWorkspace } from './AcademicSetupWorkspace';
import { OperationsWorkspace } from './OperationsWorkspace';
import { ResourceTabs } from './ResourceTabs';
import { AcademicRolloverWorkspace } from './AcademicRolloverWorkspace';

const today = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const stages = [
  {
    title: 'Prepare the school',
    copy: 'Set campuses, school year, terms, classes, and subjects once.',
    href: '/school/academics',
    action: 'Open academic setup',
  },
  {
    title: 'Welcome & enrol',
    copy: 'Carry application details into student and guardian records, then issue portal invitations.',
    href: '/school/admissions',
    action: 'Continue admissions',
  },
  {
    title: 'Connect services',
    copy: 'Prepare fee invoices, timetable, and transport from saved student records.',
    href: '/school/fees',
    action: 'Manage fees & invoices',
  },
  {
    title: 'Run the school day',
    copy: 'Choose your class once. Record attendance, set work, and review follow-ups here.',
    href: '',
    action: 'Start daily flow',
  },
  {
    title: 'Review & support',
    copy: 'Use student, parent, and teacher school reports to decide what needs attention.',
    href: '/school/reports',
    action: 'Open school reports',
  },
  {
    title: 'Close the year',
    copy: 'Review promotion, retention, and graduation before applying the next school year.',
    href: '/school/academics/promotion',
    action: 'Review year-end promotion',
  },
];

export function SchoolFlow({ portal, embedded = false, onFlowDirtyChange }: { portal: 'school' | 'teacher'; embedded?: boolean; onFlowDirtyChange?: (dirty: boolean) => void }) {
  const { user } = useAuth();
  const contextKey = `school-flow-class:${user?.tenantId}:${user?.id}`;
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]),
    [classId, setClass] = useState(''),
    [date, setDate] = useState(today);
  const [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0);
  const [step, setStep] = useState(0),
    [stage, setStage] = useState(3),
    [dirty, setDirty] = useState(false);
  const [savedRegister, setSavedRegister] = useState(false),
    [savedWork, setSavedWork] = useState(false);
  const dirtyRef = useRef(false);
  const busyRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const onBusyChange = useCallback((value: boolean) => {
    busyRef.current = value;
    setSaving(value);
  }, []);
  const onDirtyChange = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirty(value);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    apiClient
      .get('/workspace/classes', { signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setClasses(data);
          let remembered = '';
          try { remembered = sessionStorage.getItem(contextKey) || ''; } catch {}
          setClass((current) => data.some((row: { id: string }) => row.id === current) ? current : data.some((row: { id: string }) => row.id === remembered) ? remembered : data[0]?.id || '');
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(messageFor(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [attempt, contextKey]);
  function move(action: () => void) {
    if (
      busyRef.current ||
      document.querySelector('.flow-stage [role="dialog"], .flow-stage dialog[open]')
    )
      return;
    if (dirtyRef.current && !window.confirm('Discard unsaved changes and continue?')) return;
    onDirtyChange(false);
    action();
  }
  useEffect(() => { onFlowDirtyChange?.(dirty); }, [dirty, onFlowDirtyChange]);
  const selectStage = (next: number) =>
    move(() => {
      setStage(next);
      if (next === 3) setAttempt((value) => value + 1);
    });
  const resetContext = (nextClass: string, nextDate: string) =>
    move(() => {
      setClass(nextClass);
      try { sessionStorage.setItem(contextKey, nextClass); } catch {}
      setDate(nextDate);
      setSavedRegister(false);
      setSavedWork(false);
      setStep(0);
    });
  return (
    <div className="school-flow">
      {!embedded && <PageHeading
        eyebrow={portal === 'school' ? 'ONE CONNECTED SCHOOL JOURNEY' : 'YOUR TEACHING DAY'}
        title={portal === 'school' ? 'School day guide' : 'Teaching day guide'}
        description="Choose the context once. Complete the work. See what needs your attention."
        actions={
          <Link className="panel-link" href={'/' + portal + '/reports'}>
            View school reports
          </Link>
        }
      />}
      {!embedded && portal === 'school' && (
        <nav className="flow-lifecycle" aria-label="School lifecycle">
          {stages.map((item, index) => (
            <button
              key={item.title}
              aria-current={stage === index ? 'step' : undefined}
              onClick={() => selectStage(index)}
            >
              <span>{index + 1}</span>
              <strong>{item.title}</strong>
            </button>
          ))}
        </nav>
      )}
      {!embedded && portal === 'school' && stage !== 3 ? (
        <div className="flow-stage">
          <section className="panel flow-stage-detail">
            <Route size={28} />
            <span className="eyebrow">STEP {stage + 1} OF THE SCHOOL JOURNEY</span>
            <h2>{stages[stage].title}</h2>
            <p>{stages[stage].copy}</p>
            {stage === 2 && (
              <div className="mis-next-actions">
                <Link href="/school/timetable">Prepare timetable</Link>
                <Link href="/school/transport/assignments">Assign transport</Link>
                <Link href="/school/guardians">Connect family accounts</Link>
              </div>
            )}
            <div className="flow-footer">
              <Button
                variant="outline"
                disabled={stage === 0}
                onClick={() => selectStage(stage - 1)}
              >
                Previous stage
              </Button>
              <Button onClick={() => selectStage(Math.min(5, stage + 1))} disabled={stage === 5}>
                Next stage
              </Button>
            </div>
          </section>
          <div className="mt-6">
            {stage === 0 ? (
              <AcademicSetupWorkspace />
            ) : stage === 1 ? (
              <OperationsWorkspace resource="admissions" />
            ) : stage === 2 ? (
              <ResourceTabs
                resources={[
                  { key: 'invoices', label: 'Invoices' },
                  { key: 'payments', label: 'Payment records' },
                ]}
              />
            ) : stage === 4 ? (
              <MisWorkspace />
            ) : (
              <AcademicRolloverWorkspace />
            )}
          </div>
        </div>
      ) : (
        <>
          <section className="flow-context panel" aria-label="Daily flow context">
            <div>
              <span className="eyebrow">SET ONCE FOR THIS FLOW</span>
              <h2>Your class, your day</h2>
              <p>Class and date carry through the register and new classwork.</p>
            </div>
            <div className="field">
              <label htmlFor="flow-class">Class for this flow</label>
              <select
                id="flow-class"
                value={classId}
                disabled={loading || saving}
                onChange={(event) => resetContext(event.target.value, date)}
              >
                <option value="">Choose a class</option>
                {classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="flow-date">School day</label>
              <input
                id="flow-date"
                type="date"
                disabled={saving}
                required
                value={date}
                onChange={(event) => {
                  if (event.target.value) resetContext(classId, event.target.value);
                }}
              />
            </div>
          </section>
          {error && (
            <div className="state-box" role="alert">
              {error}
              <Button
                variant="outline"
                size="sm"
                leftIcon={<RefreshCw size={15} />}
                onClick={() => setAttempt((value) => value + 1)}
              >
                Try again
              </Button>
            </div>
          )}
          {loading ? (
            <p role="status">Loading your classes…</p>
          ) : !classId ? (
            <EmptyState
              title="Start with a class"
              description={
                portal === 'teacher'
                  ? 'Ask the school office to assign your classes in the timetable.'
                  : 'Add classes in Academic setup, then return to start the daily flow.'
              }
            />
          ) : (
            <>
              <nav className="flow-steps" aria-label="Daily flow steps">
                {[
                  { title: 'Record attendance', icon: ClipboardCheck, done: savedRegister },
                  { title: 'Set learning work', icon: BookOpen, done: savedWork },
                  { title: 'Review & follow up', icon: Flag, done: false },
                ].map((item, index) => (
                  <button
                    key={item.title}
                    aria-current={step === index ? 'step' : undefined}
                    onClick={() => move(() => setStep(index))}
                  >
                    {item.done ? <CheckCircle2 size={20} /> : <item.icon size={20} />}
                    <span>
                      <small>{item.done ? 'Saved this session' : 'Step ' + (index + 1)}</small>
                      <strong>{item.title}</strong>
                    </span>
                  </button>
                ))}
              </nav>
              <div className="flow-task" key={classId + date + step}>
                {step === 0 ? (
                  <RegisterPage
                  managedNavigation={embedded}
                    contextClassId={classId}
                    contextDate={date}
                    onSaved={() => setSavedRegister(true)}
                    onDirtyChange={onDirtyChange}
                    onBusyChange={onBusyChange}
                  />
                ) : step === 1 ? (
                  <FlowAssignment
                  managedNavigation={embedded}
                    classId={classId}
                    date={date}
                    onDirtyChange={onDirtyChange}
                    onBusyChange={onBusyChange}
                    canWrite={canWriteResource(user?.role || '', '/workspace/assignments')}
                    onSaved={() => setSavedWork(true)}
                  />
                ) : (
                  <MisWorkspace contextClassId={classId} contextDate={date} />
                )}
              </div>
              <div className="flow-footer">
                <span>
                  {dirty
                    ? 'You have unsaved changes.'
                    : step === 0
                      ? 'Mark everyone present, change exceptions, then save.'
                      : step === 1
                        ? 'Create work only when needed. You can continue to review.'
                        : 'Review the report evidence before planning follow-up.'}
                </span>
                <div>
                  <Button
                    variant="outline"
                    disabled={step === 0}
                    onClick={() => move(() => setStep(step - 1))}
                  >
                    Previous
                  </Button>
                  {step < 2 && (
                    <Button onClick={() => move(() => setStep(step + 1))}>
                      {step === 0 ? 'Continue to learning' : 'Continue to review'}
                    </Button>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function FlowAssignment({
  classId,
  date,
  onSaved,
  onDirtyChange,
  onBusyChange,
  managedNavigation = false,
  canWrite,
}: {
  classId: string;
  date: string;
  onSaved: () => void;
  onDirtyChange: (value: boolean) => void;
  onBusyChange: (value: boolean) => void;
  canWrite: boolean;
  managedNavigation?: boolean;
}) {
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false),
    [attempt, setAttempt] = useState(0),
    [loading, setLoading] = useState(true);
  const [values, setValues] = useState({
    title: '',
    subjectId: '',
    description: '',
    dueDate: new Date(Date.parse(date) + 86400000).toISOString().slice(0, 10),
  });
  const [dirty, setDirty] = useState(false);
  const working = useRef(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    apiClient
      .get('/workspace/subjects')
      .then(({ data }) => {
        if (active) {
          setSubjects(data);
          setValues((current) => ({
            ...current,
            subjectId: current.subjectId || (data.length === 1 ? data[0].id : ''),
          }));
        }
      })
      .catch((err) => {
        if (active) setError(messageFor(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);
  useEffect(() => {
    onDirtyChange(dirty);
    const handler = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const click = (event: MouseEvent) => {
      if (
        dirty && !managedNavigation &&
        (event.target as HTMLElement).closest('a') &&
        !window.confirm('Leave and discard unsaved classwork?')
      )
        event.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    document.addEventListener('click', click, true);
    return () => {
      window.removeEventListener('beforeunload', handler);
      document.removeEventListener('click', click, true);
    };
  }, [dirty, onDirtyChange, managedNavigation]);
  function change(key: keyof typeof values, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setDirty(true);
    setNotice('');
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (working.current || !canWrite) return;
    working.current = true;
    setBusy(true);
    onBusyChange(true);
    setError('');
    setNotice('');
    try {
      await apiClient.post('/workspace/assignments', {
        data: { ...values, classId, maxMarks: 100 },
      });
      setDirty(false);
      onSaved();
      setNotice('Classwork saved. It is now available to this class in the learning workspace.');
      setValues((current) => ({ ...current, title: '', description: '' }));
    } catch (err) {
      if (err instanceof OfflineQueuedError) {
        setDirty(false);
        setNotice(
          'Classwork saved on this device and awaiting sync. It is not yet available to the class.'
        );
      } else setError(messageFor(err));
    } finally {
      working.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  }
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>Set learning work</h2>
          <p>Your class is already selected. Default maximum: 100 marks.</p>
        </div>
        <BookOpen size={22} />
      </div>
      <div className="panel-body">
        {error && (
          <div className="state-box" role="alert">
            {error}
            {!subjects.length && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setError('');
                  setAttempt((value) => value + 1);
                }}
              >
                Retry subjects
              </Button>
            )}
          </div>
        )}
        {notice && (
          <p className="state-box success" role="status">
            {notice}
          </p>
        )}
        {!canWrite ? (
          <p>
            Your role can review classwork. Ask a class teacher or school administrator to create
            assignments.
          </p>
        ) : (
          <form onSubmit={(event) => void save(event)}>
            <fieldset disabled={busy || loading} className="form-grid">
              <div className="field">
                <label htmlFor="flow-subject">Subject</label>
                <select
                  id="flow-subject"
                  required
                  value={values.subjectId}
                  onChange={(event) => change('subjectId', event.target.value)}
                >
                  <option value="">Choose a subject</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="flow-due">Due date</label>
                <input
                  id="flow-due"
                  type="date"
                  required
                  value={values.dueDate}
                  onChange={(event) => change('dueDate', event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="flow-title">Assignment title</label>
                <input
                  id="flow-title"
                  required
                  maxLength={180}
                  value={values.title}
                  onChange={(event) => change('title', event.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="flow-instructions">Instructions</label>
                <textarea
                  id="flow-instructions"
                  required
                  rows={3}
                  value={values.description}
                  onChange={(event) => change('description', event.target.value)}
                />
              </div>
            </fieldset>
            <div className="flow-footer">
              <p>
                Students submit from their assignments workspace. Parents can follow homework from
                their family workspace.
              </p>
              <Button
                type="submit"
                leftIcon={<Save size={16} />}
                isLoading={busy}
                disabled={!subjects.length || loading || !dirty}
              >
                Save classwork
              </Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
