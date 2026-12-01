'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Download,
  Printer,
  RefreshCw,
  Users,
  ClipboardCheck,
  Flag,
  CreditCard,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { apiClient } from '@/lib/api-client';
import { exportCsv, messageFor, money } from '@/lib/workspace';
import { PageHeading, Panel, StatCard, EmptyState } from './WorkspaceUI';
import { Button } from './ui';

type Row = Record<string, string | number | boolean | null>;
interface Report {
  period: { from: string; to: string };
  generatedAt: string;
  scope: string;
  finance: boolean;
  classes: { id: string; name: string }[];
  students: Row[];
  parents: Row[];
  teachers: Row[];
  summary: {
    students: number;
    needsAttention: number;
    attendanceRate: number | null;
    missingAttendance: number;
    balance?: number;
    overdue?: number;
  };
}
type Column = { key: string; label: string; format?: 'percent' | 'money' };
const studentColumns: Column[] = [
  { key: 'name', label: 'Student' },
  { key: 'admissionNumber', label: 'Admission no.' },
  { key: 'className', label: 'Class' },
  { key: 'recordedDays', label: 'Recorded days' },
  { key: 'attendanceRate', label: 'Attendance', format: 'percent' },
  { key: 'assessmentCount', label: 'Published results' },
  { key: 'averageScore', label: 'Mean score', format: 'percent' },
  { key: 'attention', label: 'Follow-up reason' },
];
const parentColumns: Column[] = [
  { key: 'guardian', label: 'Parent / guardian' },
  { key: 'student', label: 'Student' },
  { key: 'className', label: 'Class' },
  { key: 'portal', label: 'Portal access' },
  { key: 'updates', label: 'School updates' },
  { key: 'followUp', label: 'Next action' },
];
const teacherColumns: Column[] = [
  { key: 'name', label: 'Teacher' },
  { key: 'classes', label: 'Classes' },
  { key: 'subjects', label: 'Subjects' },
  { key: 'weeklyPeriods', label: 'Periods / week' },
  { key: 'weeklyHours', label: 'Hours / week' },
  { key: 'followUp', label: 'Next action' },
];
const cell = (row: Row, column: Column) =>
  row[column.key] == null
    ? 'No records'
    : column.format === 'money'
      ? money(Number(row[column.key]))
      : column.format === 'percent'
        ? row[column.key] + '%'
        : String(row[column.key]);

export function MisWorkspace({
  contextClassId,
  contextDate,
}: {
  contextClassId?: string;
  contextDate?: string;
}) {
  const { user } = useAuth();
  const [report, setReport] = useState<Report | null>(null),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    from: '',
    to: contextDate || '',
    classId: contextClassId || '',
  });
  const [applied, setApplied] = useState(filters),
    [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState('students'),
    [search, setSearch] = useState(''),
    [page, setPage] = useState(1);
  const manager = ['SCHOOL_OWNER', 'PRINCIPAL', 'DEPUTY_PRINCIPAL', 'SCHOOL_ADMIN'].includes(
    user?.role || ''
  );
  const teacher = ['TEACHER', 'CLASS_TEACHER', 'EXAM_OFFICER'].includes(user?.role || '');
  const base = manager
    ? '/school'
    : teacher
      ? '/teacher'
      : user?.role === 'STUDENT'
        ? '/student'
        : '/dashboard';
  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setError('');
      setReport(null);
      try {
        const { data } = await apiClient.get<Report>('/workspace/mis', {
          params: {
            from: applied.from || undefined,
            to: applied.to || undefined,
            classId: contextClassId || applied.classId || undefined,
          },
          signal,
        });
        if (!signal.aborted) {
          setReport(data);
          setFilters({
            from: data.period.from,
            to: data.period.to,
            classId: contextClassId || applied.classId,
          });
          setPage(1);
        }
      } catch (err) {
        if (!signal.aborted) setError(messageFor(err));
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    },
    [applied, contextClassId]
  );
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, attempt]);
  const columns =
    tab === 'parents'
      ? parentColumns
      : tab === 'teachers'
        ? teacherColumns
        : [
            ...studentColumns,
            ...(report?.finance
              ? [
                  { key: 'balance', label: 'Outstanding now', format: 'money' as const },
                  { key: 'overdue', label: 'Overdue now', format: 'money' as const },
                ]
              : []),
          ];
  const rows = useMemo(() => {
    const source =
      tab === 'parents'
        ? report?.parents
        : tab === 'teachers'
          ? report?.teachers
          : report?.students;
    return (source || []).filter(
      (row) =>
        (tab !== 'attention' || row.needsAttention) &&
        Object.values(row).some((value) =>
          String(value ?? '')
            .toLowerCase()
            .includes(search.trim().toLowerCase())
        )
    );
  }, [report, tab, search]);
  const pages = Math.max(1, Math.ceil(rows.length / 20)),
    currentPage = Math.min(page, pages);
  const selectTab = (value: string) => {
    setTab(value);
    setSearch('');
    setPage(1);
  };
  const exportReport = () => {
    if (!report) return;
    const exportRows = rows.map((row) =>
      Object.fromEntries(
        columns.map((column) => [
          column.key,
          column.format === 'money' && row[column.key] != null
            ? (Number(row[column.key]) / 100).toFixed(2)
            : (row[column.key] ?? 'No records'),
        ])
      )
    );
    exportCsv(
      `school-mis-${tab}-${report.period.from}-${report.period.to}`,
      columns.map((column) => ({
        key: column.key,
        label:
          column.label +
          (column.format === 'money' ? ' (INR)' : column.format === 'percent' ? ' (%)' : ''),
      })),
      exportRows
    );
  };
  return (
    <div className="mis-workspace">
      <PageHeading
        eyebrow="MIS / DECISIONS & FOLLOW-UP"
        title={manager || teacher ? 'School MIS reports' : 'My progress reports'}
        description="Turn saved school records into clear next actions."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={!report || loading}
              leftIcon={<Download size={15} />}
              onClick={exportReport}
            >
              Export CSV
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!report || loading}
              leftIcon={<Printer size={15} />}
              onClick={() => window.print()}
            >
              Print / PDF
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={loading}
              leftIcon={<RefreshCw size={15} />}
              onClick={() => setAttempt((value) => value + 1)}
            >
              Refresh
            </Button>
          </>
        }
      />
      <form
        className="panel mis-filters"
        onSubmit={(event) => {
          event.preventDefault();
          setApplied({ ...filters });
        }}
      >
        <div className="field">
          <label htmlFor="mis-from">From</label>
          <input
            id="mis-from"
            type="date"
            value={filters.from}
            max={filters.to || undefined}
            required
            onChange={(event) => setFilters({ ...filters, from: event.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="mis-to">To</label>
          <input
            id="mis-to"
            type="date"
            value={filters.to}
            min={filters.from || undefined}
            required
            onChange={(event) => setFilters({ ...filters, to: event.target.value })}
          />
        </div>
        {(manager || teacher) && !contextClassId && (
          <div className="field">
            <label htmlFor="mis-class">Class</label>
            <select
              id="mis-class"
              value={filters.classId}
              onChange={(event) => setFilters({ ...filters, classId: event.target.value })}
            >
              <option value="">All accessible classes</option>
              {report?.classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <Button type="submit" size="sm" disabled={loading}>
          Apply filters
        </Button>
      </form>
      {error && (
        <div role="alert" className="state-box">
          {error}
          <Button size="sm" variant="outline" onClick={() => setAttempt((value) => value + 1)}>
            Try again
          </Button>
        </div>
      )}
      {loading ? (
        <p role="status" className="state-box">
          Loading report evidence…
        </p>
      ) : (
        report && (
          <>
            <p className="mis-evidence">
              {report.period.from} to {report.period.to} · Scope: {report.scope} · Generated{' '}
              {new Date(report.generatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}{' '}
              IST
            </p>
            <div className="metric-grid">
              <StatCard
                label="Students in scope"
                value={report.summary.students}
                note="Active saved student records"
                icon={Users}
              />
              <StatCard
                label="Attendance"
                value={
                  report.summary.attendanceRate == null ? '—' : report.summary.attendanceRate + '%'
                }
                note="Present + late / recorded student-days"
                icon={ClipboardCheck}
              />
              <StatCard
                label="Needs attention"
                value={report.summary.needsAttention}
                note={
                  report.finance
                    ? 'Attendance, scores, or overdue fees'
                    : 'Attendance or published score thresholds'
                }
                icon={Flag}
              />
              {report.finance ? (
                <StatCard
                  label="Outstanding now"
                  value={money(report.summary.balance || 0)}
                  note="All non-cancelled invoices, as of now"
                  icon={CreditCard}
                />
              ) : (
                <StatCard
                  label="No attendance evidence"
                  value={report.summary.missingAttendance}
                  note="Students without records in this period"
                  icon={ClipboardCheck}
                />
              )}
            </div>
            <p className="mis-evidence">
              {report.summary.missingAttendance} students have no attendance records in this period.
              Missing evidence is not included in threshold flags.
            </p>
            <div className="mis-next-actions" aria-label="Report follow-up actions">
              <strong>Take the next step</strong>
              {manager ? (
                <>
                  <Link href="/school/flow">Open school flow</Link>
                  <Link href="/school/guardians">Connect families</Link>
                  <Link href="/school/fees">Review fee balances</Link>
                </>
              ) : teacher ? (
                <>
                  <Link href="/teacher/flow">Open teaching flow</Link>
                  <Link href="/teacher/ptm">Plan a parent meeting</Link>
                </>
              ) : (
                <>
                  <Link href={base + (base === '/student' ? '/assignments' : '/lms')}>
                    Review homework
                  </Link>
                  <Link href={base + (base === '/student' ? '/grades' : '/ptm')}>
                    {base === '/student' ? 'Review my progress' : 'Book a teacher meeting'}
                  </Link>
                  {report.finance && <Link href="/dashboard/fees">View invoices & pay</Link>}
                </>
              )}
            </div>
            <Panel
              title="Reports that lead to action"
              subtitle="Attendance below 75% and mean scores below 40% are follow-up thresholds, not predictions."
            >
              <div className="section-tabs" role="group" aria-label="MIS report type">
                {[
                  ['students', manager || teacher ? 'Student progress' : 'My progress'],
                  ['attention', 'Needs attention'],
                  ...(manager ? [['parents', 'Parent connections']] : []),
                  ...(manager || teacher ? [['teachers', 'Teacher workload']] : []),
                ].map(([key, label]) => (
                  <button
                    key={key}
                    className={tab === key ? 'selected' : ''}
                    aria-pressed={tab === key}
                    onClick={() => selectTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="panel-body field mis-search">
                <label htmlFor="mis-search">Search this report</label>
                <input
                  id="mis-search"
                  type="search"
                  placeholder="Name, class, or follow-up reason"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                />
              </div>
              {!rows.length ? (
                <EmptyState
                  title={
                    tab === 'attention' ? 'No matching follow-up flags' : 'No matching records'
                  }
                  description="Try a different period or search. Missing evidence is shown separately from a zero score."
                />
              ) : (
                <div className="table-wrap">
                  <table>
                    <caption className="sr-only">
                      {tab} MIS report, {report.period.from} to {report.period.to}
                    </caption>
                    <thead>
                      <tr>
                        {columns.map((column) => (
                          <th key={column.key} scope="col">
                            {column.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice((currentPage - 1) * 20, currentPage * 20).map((row) => (
                        <tr key={String(row.id)}>
                          {columns.map((column) => (
                            <td key={column.key}>{cell(row, column)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="table-pagination">
                <span role="status">
                  {rows.length} records · Page {currentPage} of {pages}
                </span>
                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setPage(currentPage - 1)}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={currentPage >= pages}
                    onClick={() => setPage(currentPage + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </Panel>
            <p className="mis-evidence">
              Attendance uses one daily register (period 1); unrecorded days are excluded. Scores
              use published examinations starting in this period. No results means no evidence. Fees
              and the recurring weekly timetable reflect current records, independent of the date
              filter. Teacher workload does not measure teaching quality. CSV exports all matching
              rows; print includes the current page.
            </p>
          </>
        )
      )}
    </div>
  );
}
