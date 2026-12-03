import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';

import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';

import { WorkspaceService } from './workspace.service';

const managers = ['SCHOOL_OWNER', 'PRINCIPAL', 'DEPUTY_PRINCIPAL', 'SCHOOL_ADMIN'];
const teachers = ['TEACHER', 'CLASS_TEACHER', 'EXAM_OFFICER'];
export function misPeriod(from?: string, to?: string, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const end = to || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(end) || !Number.isFinite(Date.parse(end)))
    throw new BadRequestException('Choose valid report dates');
  const start =
    from ||
    new Date(new Date(end + 'T00:00:00Z').getTime() - 29 * 86400000).toISOString().slice(0, 10);
  for (const date of [start, end]) {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date
    )
      throw new BadRequestException('Choose valid report dates');
  }
  const days = (Date.parse(end) - Date.parse(start)) / 86400000;
  if (days < 0 || days > 365)
    throw new BadRequestException('Choose a date range of at most 366 days');
  return {
    from: start,
    to: end,
    start: new Date(start + 'T00:00:00Z'),
    end: new Date(end + 'T23:59:59.999Z'),
  };
}

interface Evidence {
  id: string;
  name: string;
  admissionNumber: string;
  className: string;
  attendance: { status: string }[];
  grades: { percentage: number }[];
  invoices: { balanceAmount: number; dueDate: Date | null; status: string }[];
  guardians: { id: string; name: string; connected: boolean; receivesUpdates: boolean }[];
}
export function studentMis(row: Evidence, now = new Date()) {
  const present = row.attendance.filter((record) =>
    ['PRESENT', 'LATE'].includes(record.status)
  ).length;
  const attendanceRate = row.attendance.length
    ? Math.round((present / row.attendance.length) * 1000) / 10
    : null;
  const averageScore = row.grades.length
    ? Math.round(
        (row.grades.reduce((sum, grade) => sum + grade.percentage, 0) / row.grades.length) * 10
      ) / 10
    : null;
  const invoices = row.invoices.filter((invoice) => invoice.status !== 'CANCELLED');
  const balance = invoices.reduce((sum, invoice) => sum + invoice.balanceAmount, 0);
  const overdue = invoices
    .filter((invoice) => invoice.dueDate !== null && invoice.dueDate < now)
    .reduce((sum, invoice) => sum + invoice.balanceAmount, 0);
  const reasons = [
    attendanceRate !== null && attendanceRate < 75 ? 'Attendance below 75%' : '',
    averageScore !== null && averageScore < 40 ? 'Mean score below 40%' : '',
    overdue > 0 ? 'Overdue fees' : '',
  ].filter(Boolean);
  return {
    id: row.id,
    name: row.name,
    admissionNumber: row.admissionNumber,
    className: row.className,
    recordedDays: row.attendance.length,
    attendanceRate,
    assessmentCount: row.grades.length,
    averageScore,
    balance,
    overdue,
    attention: reasons.join(' · ') || 'No threshold flags',
    needsAttention: reasons.length > 0,
  };
}

@Injectable()
export class MisService {
  constructor(
    private prisma: PrismaService,
    private tenants: TenantService,
    private workspace: WorkspaceService
  ) {}

  async report(user: any, query: { from?: string; to?: string; classId?: string }) {
    const manager = managers.includes(user.role),
      teacher = teachers.includes(user.role);
    const family = user.role === 'PARENT',
      self = user.role === 'STUDENT';
    if (!manager && !teacher && !family && !self)
      throw new ForbiddenException('School, teaching, or family report access required');
    const period = misPeriod(query.from, query.to);
    const tenantId = this.tenants.requireTenantContext();
    const classes = manager || teacher ? await this.workspace.list(user, 'classes') : [];
    if (
      query.classId &&
      (!isUUID(query.classId) || !classes.some((row) => row.id === query.classId))
    )
      throw new ForbiddenException('This class is not available in your workspace');
    const finance = manager || family;
    const scope = self
      ? { userId: user.userId }
      : family
        ? { guardianLinks: { some: { guardian: { tenantId, userId: user.userId } } } }
        : manager && !query.classId
          ? {}
          : {
              currentClassId: query.classId ? query.classId : { in: classes.map((row) => row.id) },
            };
    const students = await this.prisma.student.findMany({
      where: { tenantId, deletedAt: null, status: 'ACTIVE', ...scope },
      orderBy: [{ firstName: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        firstName: true,
        lastName: true,
        admissionNumber: true,
        currentClass: { select: { name: true } },
      },
    });
    const ids = students.map((row) => row.id);
    const [attendance, grades, invoices, links, staff, timetable] = await Promise.all([
      this.prisma.attendanceRecord.findMany({
        where: {
          tenantId,
          studentId: { in: ids },
          period: 1,
          date: { gte: period.start, lte: period.end },
        },
        select: { studentId: true, status: true },
      }),
      this.prisma.grade.findMany({
        where: {
          tenantId,
          studentId: { in: ids },
          examination: {
            tenantId,
            isPublished: true,
            startDate: { gte: period.start, lte: period.end },
          },
        },
        select: { studentId: true, percentage: true },
      }),
      finance
        ? this.prisma.invoice.findMany({
            where: { tenantId, studentId: { in: ids }, status: { not: 'CANCELLED' } },
            select: { studentId: true, balanceAmount: true, dueDate: true, status: true },
          })
        : [],
      manager
        ? this.prisma.guardianStudentLink.findMany({
            where: { studentId: { in: ids }, student: { tenantId }, guardian: { tenantId } },
            select: {
              studentId: true,
              receiveUpdates: true,
              guardian: { select: { id: true, firstName: true, lastName: true, userId: true } },
            },
          })
        : [],
      manager || teacher
        ? this.prisma.staff.findMany({
            where: {
              tenantId,
              status: 'ACTIVE',
              ...(teacher ? { userId: user.userId } : { isTeacher: true }),
            },
            select: { id: true, firstName: true, lastName: true },
          })
        : [],
      manager || teacher
        ? this.prisma.timetableEntry.findMany({
            where: {
              tenantId,
              ...(query.classId ? { classId: query.classId } : {}),
              ...(teacher ? { teacher: { tenantId, userId: user.userId } } : {}),
            },
            select: {
              teacherId: true,
              classId: true,
              subjectId: true,
              startTime: true,
              endTime: true,
            },
          })
        : [],
    ]);
    const group = <T extends { studentId: string }>(items: T[]) => {
      const buckets = new Map<string, T[]>();
      for (const item of items) {
        const bucket = buckets.get(item.studentId) || [];
        bucket.push(item);
        buckets.set(item.studentId, bucket);
      }
      return buckets;
    };
    const attendanceByStudent = group(attendance),
      gradesByStudent = group(grades),
      invoicesByStudent = group(invoices),
      linksByStudent = group(links);
    const evidence = students.map((student) => ({
      id: student.id,
      name: student.firstName + ' ' + student.lastName,
      admissionNumber: student.admissionNumber,
      className: student.currentClass?.name || 'Unassigned',
      attendance: attendanceByStudent.get(student.id) || [],
      grades: gradesByStudent.get(student.id) || [],
      invoices: invoicesByStudent.get(student.id) || [],
      guardians: (linksByStudent.get(student.id) || []).map((row) => ({
        id: row.guardian.id,
        name: row.guardian.firstName + ' ' + row.guardian.lastName,
        connected: !!row.guardian.userId,
        receivesUpdates: row.receiveUpdates,
      })),
    }));
    const rows = evidence.map((row) => studentMis(row));
    const parents = manager
      ? evidence.flatMap((row) =>
          row.guardians.length
            ? row.guardians.map((guardian) => ({
                id: row.id + ':' + guardian.id,
                student: row.name,
                className: row.className,
                guardian: guardian.name,
                portal: guardian.connected ? 'Linked' : 'Not linked',
                updates: guardian.receivesUpdates ? 'Enabled' : 'Disabled',
                followUp: !guardian.connected
                  ? 'Link parent portal account'
                  : !guardian.receivesUpdates
                    ? 'Review update preference with family'
                    : rows.find((student) => student.id === row.id)?.needsAttention
                      ? 'Discuss student support'
                      : 'No follow-up flagged',
              }))
            : [
                {
                  id: row.id,
                  student: row.name,
                  className: row.className,
                  guardian: 'No guardian linked',
                  portal: 'Not linked',
                  updates: 'Unavailable',
                  followUp: 'Connect a guardian',
                },
              ]
        )
      : [];
    const workload = staff.map((person) => {
      const entries = timetable.filter((entry) => entry.teacherId === person.id);
      const minutes = entries.reduce((sum, entry) => {
        const parse = (value: string) => {
          const [h, m] = value.split(':').map(Number);
          return h * 60 + m;
        };
        return sum + Math.max(0, parse(entry.endTime) - parse(entry.startTime));
      }, 0);
      return {
        id: person.id,
        name: person.firstName + ' ' + person.lastName,
        classes: new Set(entries.map((row) => row.classId)).size,
        subjects: new Set(entries.map((row) => row.subjectId)).size,
        weeklyPeriods: entries.length,
        weeklyHours: Math.round((minutes / 60) * 10) / 10,
        followUp: entries.length ? 'Timetable assigned' : 'No timetable assigned',
      };
    });
    const recorded = rows.reduce((n, row) => n + row.recordedDays, 0);
    return {
      period: { from: period.from, to: period.to },
      generatedAt: new Date().toISOString(),
      scope: manager
        ? 'school'
        : teacher
          ? 'assigned classes'
          : family
            ? 'linked children'
            : 'my records',
      finance,
      classes: classes.map((row) => ({ id: row.id, name: row.name })),
      students: rows.map((row) => {
        if (finance) return row;
        const { balance, overdue, ...safe } = row;
        return safe;
      }),
      parents,
      teachers: workload,
      summary: {
        students: rows.length,
        needsAttention: rows.filter((row) => row.needsAttention).length,
        attendanceRate: recorded
          ? Math.round(
              (attendance.filter((row) => ['PRESENT', 'LATE'].includes(row.status)).length /
                recorded) *
                1000
            ) / 10
          : null,
        missingAttendance: rows.filter((row) => !row.recordedDays).length,
        ...(finance
          ? {
              balance: rows.reduce((n, row) => n + row.balance, 0),
              overdue: rows.reduce((n, row) => n + row.overdue, 0),
            }
          : {}),
      },
    };
  }
}
