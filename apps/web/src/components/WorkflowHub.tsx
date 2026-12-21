'use client';

import {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent,
  type ChangeEvent,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import type { InternalAxiosRequestConfig } from 'axios';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api-client';
import { messageFor } from '@/lib/workspace';
import {
  workflowTasksFor,
  workflowStagesFor,
  workflowTaskForLink,
  type WorkflowPortal,
  type WorkflowTask as Task,
} from '@/lib/school-workflow';
import { PageHeading, EmptyState } from './WorkspaceUI';
import { Button } from './ui';
import { WorkflowTask } from './WorkflowTask';

class TaskBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <EmptyState
        title="This workspace could not be opened"
        description="Your saved school records remain available. Retry this step."
        retry={() => this.setState({ failed: false })}
      />
    ) : (
      this.props.children
    );
  }
}
const titles = {
  school: 'School day guide',
  teacher: 'Teaching day guide',
  parent: 'Family day guide',
  student: 'My day guide',
};
type TrackedRequest = InternalAxiosRequestConfig & { _flowWrite?: { task: string; id: number } };
function writePrefixes(task: Task) {
  if (['resource', 'tabs', 'register', 'gradebook', 'learning', 'daily'].includes(task.module))
    return ['/workspace/'];
  const prefixes: Partial<Record<Task['module'], string[]>> = {
    institution: ['/institutions/'],
    operations: ['/operations/'],
    'academic-setup': ['/workspace/'],
    rollover: ['/academic-rollover/'],
    preschool: ['/preschool/'],
    'preschool-setup': ['/preschool/'],
    finance: ['/finance/'],
    transport: ['/operations-transport/'],
    hrms: ['/hrms/'],
    planner: ['/schedule-planner/'],
    'public-admission': ['/school-public/'],
    student: ['/workspace/submissions', '/students/me/'],
    family: ['/workspace/pay', '/payments-gateway/'],
    'parent-ai': ['/student-ai/parent/'],
    'payment-settings': ['/payments-gateway/school-accounts/'],
    'check-in': ['/check-in/'],
    meetings: ['/bookings/', '/parent-portal/'],
    chat: ['/chat/'],
    messages: ['/workspace/messages', '/school-messaging/'],
    whatsapp: ['/school-messaging/'],
    compliance: ['/government/'],
  };
  return prefixes[task.module] || [];
}

export function WorkflowHub({ portal }: { portal: WorkflowPortal }) {
  return (
    <Suspense fallback={<p role="status">Opening your day guide…</p>}>
      <WorkflowContent portal={portal} />
    </Suspense>
  );
}
function WorkflowContent({ portal }: { portal: WorkflowPortal }) {
  const { user } = useAuth(),
    router = useRouter(),
    pathname = usePathname(),
    query = useSearchParams();
  const [programme, setProgramme] = useState(''),
    [error, setError] = useState(''),
    [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState(''),
    [dirty, setDirty] = useState(false),
    [busy, setBusy] = useState(false);
  const dirtyRef = useRef(false),
    pending = useRef(new Set<number>()),
    sequence = useRef(0),
    moduleRoot = useRef<HTMLDivElement>(null);
  const onDirtyChange = useCallback((value: boolean) => {
    dirtyRef.current = value;
    setDirty(value);
  }, []);
  useEffect(() => {
    let active = true;
    const load = () => {
      setError('');
      void apiClient
        .get('/preschool/navigation')
        .then(({ data }) => {
          if (!active) return;
          if (!['STANDARD', 'PRESCHOOL', 'COMBINED'].includes(data.programme))
            throw new Error('School programme could not be loaded');
          setProgramme(data.programme);
        })
        .catch((err) => {
          if (active) {
            setProgramme('');
            setError(messageFor(err));
          }
        });
    };
    load();
    window.addEventListener('preschool-configuration-changed', load);
    return () => {
      active = false;
      window.removeEventListener('preschool-configuration-changed', load);
    };
  }, [portal, attempt, user?.id, user?.tenantId]);
  const { tasks, unsupported } = useMemo(
    () =>
      programme
        ? workflowTasksFor(portal, user?.role || '', programme)
        : { tasks: [], unsupported: [] },
    [portal, user?.role, programme]
  );
  const stages = workflowStagesFor(portal),
    requested = query.get('task');
  const defaultTask = tasks.find((task) => task.id === 'daily') || tasks[0];
  let active = requested ? tasks.find((task) => task.id === requested) : defaultTask;
  if (active?.module === 'preschool' && query.get('section'))
    active = tasks.find(
      (task) => task.module === 'preschool' && task.section === query.get('section')
    );
  const desired = active;
  const [acceptedId, setAcceptedId] = useState<string | null>(null);
  const acceptedLocation = useRef('');
  const queryString = query.toString();
  active = acceptedId === null ? desired : tasks.find((task) => task.id === acceptedId);
  useEffect(() => {
    if (!programme) return;
    const location = pathname + (queryString ? '?' + queryString : '');
    const nextId = desired?.id || '__unavailable__';
    if (
      acceptedLocation.current &&
      nextId !== acceptedId &&
      (pending.current.size ||
        (dirtyRef.current && !window.confirm('Leave this step and discard unsaved changes?')))
    ) {
      router.replace(acceptedLocation.current, { scroll: false });
      return;
    }
    acceptedLocation.current = location;
    setAcceptedId(nextId);
  }, [programme, queryString, desired?.id, pathname, acceptedId, router]);
  const activeId = active?.id;
  useEffect(() => {
    onDirtyChange(false);
    setSearch('');
  }, [activeId, onDirtyChange]);
  useEffect(() => {
    if (!active) return;
    const task = active,
      prefixes = writePrefixes(task);
    const pendingWrites = pending.current;
    const requestId = apiClient.interceptors.request.use((config) => {
      if (
        !['get', 'head', 'options'].includes((config.method || 'get').toLowerCase()) &&
        prefixes.some((prefix) => config.url?.startsWith(prefix))
      ) {
        const tracked = config as TrackedRequest;
        tracked._flowWrite ||= { task: task.id, id: ++sequence.current };
        pendingWrites.add(tracked._flowWrite.id);
        setBusy(true);
      }
      return config;
    });
    const finish = (config?: TrackedRequest, saved = false) => {
      if (config?._flowWrite?.task === task.id) {
        pendingWrites.delete(config._flowWrite.id);
        if (saved) onDirtyChange(false);
      } else if (!config) pendingWrites.clear();
      setBusy(pendingWrites.size > 0);
    };
    const responseId = apiClient.interceptors.response.use(
      (response) => {
        finish(response.config, true);
        return response;
      },
      (err) => {
        finish(err.config);
        return Promise.reject(err);
      }
    );
    return () => {
      apiClient.interceptors.request.eject(requestId);
      apiClient.interceptors.response.eject(responseId);
      pendingWrites.clear();
    };
  }, [active, onDirtyChange]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current || pending.current.size) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    const outsideLink = (event: globalThis.MouseEvent) => {
      const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
      if (
        !link ||
        moduleRoot.current?.contains(link) ||
        link.target === '_blank' ||
        link.hasAttribute('download') ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      if (
        pending.current.size ||
        (dirtyRef.current && !window.confirm('Leave this step and discard unsaved changes?'))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('click', outsideLink, true);
    return () => {
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('click', outsideLink, true);
    };
  }, []);
  useEffect(() => {
    const root = moduleRoot.current;
    if (!root) return;
    let open = 0;
    const observer = new MutationObserver(() => {
      const count = root.querySelectorAll('dialog[open], [role="dialog"]').length;
      if (open > 0 && count === 0 && !pending.current.size) onDirtyChange(false);
      open = count;
    });
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['open'],
    });
    return () => observer.disconnect();
  }, [activeId, onDirtyChange]);
  function canLeave() {
    if (
      pending.current.size ||
      moduleRoot.current?.querySelector('button[aria-busy="true"], dialog[open], [role="dialog"]')
    )
      return false;
    return !dirtyRef.current || window.confirm('Leave this step and discard unsaved changes?');
  }
  function select(task: Task, forwarded?: URLSearchParams) {
    if (task.id === activeId && !forwarded) return;
    if (!canLeave()) return;
    const next = new URLSearchParams(forwarded || task.href.split('?')[1]);
    next.set('task', task.id);
    onDirtyChange(false);
    setBusy(false);
    router.push(pathname + '?' + next.toString(), { scroll: false });
    moduleRoot.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  function captureLink(event: MouseEvent<HTMLDivElement>) {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]');
    if (
      !link ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey ||
      link.target === '_blank' ||
      link.hasAttribute('download')
    )
      return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin || (url.hash && url.pathname === pathname)) return;
    const task = workflowTaskForLink(tasks, url.pathname + url.search);
    if (task) {
      event.preventDefault();
      event.stopPropagation();
      select(task, url.searchParams);
    } else if (
      pending.current.size ||
      (dirtyRef.current && !window.confirm('Leave this step and discard unsaved changes?'))
    ) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
  function captureEdit(event: ChangeEvent<HTMLDivElement>) {
    const target = event.target as HTMLInputElement;
    if (
      ['mis', 'analytics', 'risk', 'classes', 'family-learning', 'notifications'].includes(
        active?.module || ''
      )
    )
      return;
    if (target.type === 'search' || /search|filter/.test(target.id)) return;
    if (target.closest('form') || active?.module === 'rollover') onDirtyChange(true);
  }
  const index = tasks.findIndex((task) => task.id === activeId),
    sameStage = tasks.filter((task) => task.stage === active?.stage);
  const matching = sameStage.filter((task) =>
    task.label.toLowerCase().includes(search.trim().toLowerCase())
  );
  return (
    <div className="workflow-hub">
      <PageHeading
        eyebrow="YOUR CONNECTED SCHOOL JOURNEY"
        title={titles[portal]}
        description="Follow your school day, one step at a time. Find the tasks your school has made available to you."
      />
      {error ? (
        <div role="alert" className="state-box">
          {error}
          <Button
            size="sm"
            variant="outline"
            leftIcon={<RefreshCw size={15} />}
            onClick={() => setAttempt((value) => value + 1)}
          >
            Try again
          </Button>
        </div>
      ) : !programme ? (
        <p role="status">Loading your school programme…</p>
      ) : !active ? (
        <EmptyState
          title="This step is not available"
          description="Choose an available step for your account."
          retry={defaultTask ? () => select(defaultTask) : undefined}
        />
      ) : (
        <>
          <nav className="flow-lifecycle" aria-label="School lifecycle">
            {stages.map((stage, number) => {
              const stageTasks = tasks.filter((task) => task.stage === number);
              return stageTasks.length ? (
                <button
                  key={stage.label}
                  disabled={busy}
                  aria-current={active.stage === number ? 'step' : undefined}
                  onClick={() => select(stageTasks[0])}
                >
                  <span>{number + 1}</span>
                  <strong>
                    {stage.label}
                    <small>{stageTasks.length} tasks</small>
                  </strong>
                </button>
              ) : null;
            })}
          </nav>
          <div className="workflow-stage-intro">
            <span className="eyebrow">{stages[active.stage].label}</span>
            <p>{stages[active.stage].description}</p>
          </div>
          <div className="workflow-layout">
            <aside className="workflow-task-nav" aria-label="Tasks in this stage">
              <div className="field">
                <label htmlFor="workflow-search">Find a task in this stage</label>
                <input
                  id="workflow-search"
                  type="search"
                  value={search}
                  placeholder="Search tasks"
                  onChange={(event) => setSearch(event.target.value)}
                />
              </div>
              <nav aria-label="Flow tasks">
                {matching.map((task) => (
                  <button
                    key={task.id}
                    disabled={busy}
                    aria-current={active.id === task.id ? 'step' : undefined}
                    onClick={() => select(task)}
                  >
                    {task.label}
                  </button>
                ))}
              </nav>
              {!matching.length && <p>No matching tasks.</p>}
            </aside>
            <div className="workflow-module-column">
              <div className="workflow-mobile-picker field">
                <label htmlFor="workflow-task">Current task</label>
                <select
                  id="workflow-task"
                  disabled={busy}
                  value={active.id}
                  onChange={(event) => {
                    const task = tasks.find((item) => item.id === event.target.value);
                    if (task) select(task);
                  }}
                >
                  {stages.map((stage, number) => (
                    <optgroup key={stage.label} label={stage.label}>
                      {tasks
                        .filter((task) => task.stage === number)
                        .map((task) => (
                          <option key={task.id} value={task.id}>
                            {task.label}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <div
                ref={moduleRoot}
                className="workflow-module"
                key={user?.id + ':' + active.id}
                onClickCapture={captureLink}
                onChangeCapture={captureEdit}
              >
                <TaskBoundary key={active.id}>
                  <WorkflowTask task={active} portal={portal} onDirtyChange={onDirtyChange} />
                </TaskBoundary>
              </div>
              <div className="flow-footer workflow-task-footer">
                <span role="status">
                  {busy
                    ? 'Saving school records…'
                    : dirty
                      ? 'You have unsaved changes in this step.'
                      : `Task ${index + 1} of ${tasks.length}: ${active.label}`}
                </span>
                <div>
                  <Button
                    variant="outline"
                    disabled={index <= 0 || busy}
                    onClick={() => select(tasks[index - 1])}
                  >
                    Previous task
                  </Button>
                  <Button
                    disabled={index >= tasks.length - 1 || busy}
                    onClick={() => select(tasks[index + 1])}
                  >
                    Continue to next task
                  </Button>
                </div>
              </div>
            </div>
          </div>
          {!!unsupported.length && (
            <div className="state-box">
              <p>Additional school workspaces</p>
              {unsupported.map((item) => (
                <a className="panel-link mr-4" key={item.href} href={item.href}>
                  {item.label}
                </a>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
