import { WorkspaceService } from './workspace.service';

describe('Offline attendance and marks conflict checks', () => {
  const tenantId = 'school-a', user = { userId: 'teacher-a', role: 'TEACHER' };
  const version = '2026-11-25T08:00:00.000Z';
  let db: any, service: WorkspaceService;
  const register = (expected: string | null = version) => ({ classId: 'class-a', date: '2026-11-25', expectedVersions: { 'student-a': expected }, records: [{ studentId: 'student-a', status: 'PRESENT' }] });
  const gradebook = (expected: string | null = version) => ({ examinationId: 'exam-a', subjectId: 'subject-a', expectedVersions: { 'student-a': expected }, records: [{ studentId: 'student-a', score: 80 }] });
  beforeEach(() => {
    db = {
      attendanceRecord: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), create: jest.fn(), upsert: jest.fn(), findMany: jest.fn().mockResolvedValue([]) },
      grade: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), create: jest.fn(), upsert: jest.fn() },
      examination: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      auditLog: { create: jest.fn() },
    };
    db.$transaction = jest.fn(work => work(db));
    service = new WorkspaceService(db, { requireTenantContext: () => tenantId } as any, {} as any, {} as any, {} as any, {} as any, { sendAttendanceAlert: jest.fn() } as any);
    jest.spyOn(service as any, 'authorizeClass').mockResolvedValue(undefined);
    jest.spyOn(service, 'register').mockResolvedValue([{ id: 'student-a', streamId: null }] as any);
    jest.spyOn(service, 'gradebook').mockResolvedValue({ totalMarks: 100, isPublished: false, rows: [{ id: 'student-a' }] } as any);
  });
  it('conditionally updates attendance using the originally loaded row version', async () => {
    await expect(service.saveRegister(user, register())).resolves.toEqual({ saved: 1 });
    expect(db.attendanceRecord.updateMany).toHaveBeenCalledWith({ where: { tenantId, studentId: 'student-a', date: new Date('2026-11-25'), period: 1, updatedAt: new Date(version) }, data: expect.objectContaining({ status: 'PRESENT', markedBy: user.userId }) });
  });
  it('creates a previously unrecorded attendance row', async () => {
    await service.saveRegister(user, register(null));
    expect(db.attendanceRecord.create).toHaveBeenCalledWith({ data: expect.objectContaining({ tenantId, studentId: 'student-a', status: 'PRESENT' }) });
  });
  it('rejects attendance changed elsewhere', async () => {
    db.attendanceRecord.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.saveRegister(user, register())).rejects.toThrow('Attendance changed');
  });
  it('turns a concurrent attendance creation into a conflict', async () => {
    db.attendanceRecord.create.mockRejectedValue({ code: 'P2002' });
    await expect(service.saveRegister(user, register(null))).rejects.toThrow('Attendance was recorded elsewhere');
  });
  it('conditionally saves marks and locks the unpublished assessment during the transaction', async () => {
    await expect(service.saveMarks(user, gradebook())).resolves.toEqual({ saved: 1 });
    expect(db.examination.updateMany).toHaveBeenCalledWith({ where: { id: 'exam-a', tenantId, isPublished: false }, data: expect.any(Object) });
    expect(db.grade.updateMany).toHaveBeenCalledWith({ where: { tenantId, examinationId: 'exam-a', studentId: 'student-a', subjectId: 'subject-a', updatedAt: new Date(version) }, data: expect.objectContaining({ score: 80, enteredBy: user.userId }) });
  });
  it('rejects marks changed elsewhere', async () => {
    db.grade.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.saveMarks(user, gradebook())).rejects.toThrow('Marks changed');
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });
  it('does not save marks if the assessment became published while waiting', async () => {
    db.examination.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.saveMarks(user, gradebook())).rejects.toThrow('published');
    expect(db.grade.updateMany).not.toHaveBeenCalled();
  });
  it('rejects concurrent creation of a previously empty grade', async () => {
    db.grade.create.mockRejectedValue({ code: 'P2002' });
    await expect(service.saveMarks(user, gradebook(null))).rejects.toThrow('Marks were recorded elsewhere');
  });
  it.each([{}, { 'student-a': 'not-a-date' }])('requires a valid baseline for every academic write %j', async expectedVersions => {
    await expect(service.saveRegister(user, { ...register(), expectedVersions })).rejects.toThrow('saved version');
    await expect(service.saveMarks(user, { ...gradebook(), expectedVersions })).rejects.toThrow('saved version');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
