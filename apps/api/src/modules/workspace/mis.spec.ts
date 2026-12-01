import { MisService, misPeriod, studentMis } from './mis.service';

describe('MIS period and evidence', () => {
  it('defaults to 30 school-local calendar days across UTC midnight', () => {
    expect(misPeriod(undefined, undefined, new Date('2026-11-30T22:00:00Z'))).toMatchObject({
      from: '2026-11-02',
      to: '2026-12-01',
    });
  });
  it('rejects invalid dates, reversed periods, and oversized ranges', () => {
    for (const [from, to] of [
      ['2026-02-30', '2026-03-02'],
      ['', 'bad'],
      ['2026-12-01', '2026-11-01'],
      ['2025-01-01', '2026-12-01'],
    ])
      expect(() => misPeriod(from, to)).toThrow();
  });
  const evidence = {
    id: 'student',
    name: 'Student',
    admissionNumber: '100',
    className: 'Class 1',
    attendance: [],
    grades: [],
    invoices: [],
    guardians: [],
  };
  it('preserves missing evidence and differentiates a real zero score', () => {
    expect(studentMis(evidence)).toMatchObject({
      attendanceRate: null,
      averageScore: null,
      needsAttention: false,
    });
    expect(studentMis({ ...evidence, grades: [{ percentage: 0 }] })).toMatchObject({
      averageScore: 0,
      needsAttention: true,
    });
  });
  it('includes undated invoices in balance without calling them overdue', () => {
    expect(
      studentMis({
        ...evidence,
        invoices: [{ balanceAmount: 50000, status: 'PENDING', dueDate: null }],
      })
    ).toMatchObject({ balance: 50000, overdue: 0 });
  });
  it('uses present plus late, excludes cancelled balances, and flags overdue invoices', () => {
    expect(
      studentMis(
        {
          ...evidence,
          attendance: [{ status: 'PRESENT' }, { status: 'LATE' }, { status: 'ABSENT' }],
          grades: [{ percentage: 30 }, { percentage: 40 }],
          invoices: [
            { balanceAmount: 50000, status: 'PENDING', dueDate: new Date('2026-11-01') },
            { balanceAmount: 999, status: 'CANCELLED', dueDate: new Date('2026-11-01') },
          ],
        },
        new Date('2026-12-01')
      )
    ).toMatchObject({
      attendanceRate: 66.7,
      averageScore: 35,
      balance: 50000,
      overdue: 50000,
      needsAttention: true,
    });
  });
});

describe('MIS authorization and query scope', () => {
  const tenant = { requireTenantContext: () => 'tenant-a' };
  const classId = 'f99953a5-462a-4129-a3ab-32d5c0bdef31';
  let prisma: any, workspace: any, service: MisService;
  beforeEach(() => {
    prisma = Object.fromEntries(
      [
        'student',
        'attendanceRecord',
        'grade',
        'invoice',
        'guardianStudentLink',
        'staff',
        'timetableEntry',
      ].map((model) => [model, { findMany: jest.fn().mockResolvedValue([]) }])
    );
    workspace = { list: jest.fn().mockResolvedValue([{ id: classId, name: 'Class 1' }]) };
    service = new MisService(prisma, tenant as any, workspace);
  });
  const query = { from: '2026-11-01', to: '2026-11-30' };
  it('rejects unrelated staff and platform roles before querying records', async () => {
    for (const role of ['RECEPTIONIST', 'LIBRARIAN', 'ACCOUNTANT', 'SUPER_ADMIN'])
      await expect(service.report({ role, userId: 'user' }, query)).rejects.toThrow();
    expect(prisma.student.findMany).not.toHaveBeenCalled();
  });
  it('restricts teachers to assigned classes and omits finance queries', async () => {
    await service.report({ role: 'TEACHER', userId: 'teacher' }, query);
    expect(prisma.student.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 'tenant-a', currentClassId: { in: [classId] } }),
      })
    );
    expect(prisma.invoice.findMany).not.toHaveBeenCalled();
    expect(prisma.guardianStudentLink.findMany).not.toHaveBeenCalled();
    await expect(
      service.report(
        { role: 'TEACHER', userId: 'teacher' },
        { ...query, classId: 'e99953a5-462a-4129-a3ab-32d5c0bdef31' }
      )
    ).rejects.toThrow();
  });
  it('restricts parents to linked children and students to their own account', async () => {
    await service.report({ role: 'PARENT', userId: 'parent-a' }, query);
    expect(prisma.student.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant-a',
          guardianLinks: { some: { guardian: { tenantId: 'tenant-a', userId: 'parent-a' } } },
        }),
      })
    );
    await service.report({ role: 'STUDENT', userId: 'student-a' }, query);
    expect(prisma.student.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ tenantId: 'tenant-a', userId: 'student-a' }),
      })
    );
    expect(prisma.grade.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          examination: expect.objectContaining({ tenantId: 'tenant-a', isPublished: true }),
        }),
      })
    );
  });
  it('includes unassigned students in the school-wide report', async () => {
    await service.report({ role: 'PRINCIPAL', userId: 'leader' }, query);
    const where = prisma.student.findMany.mock.calls[0][0].where;
    expect(where.tenantId).toBe('tenant-a');
    expect(where).not.toHaveProperty('currentClassId');
  });
});
