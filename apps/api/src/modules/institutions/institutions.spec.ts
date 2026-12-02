import {
  defaultGradeBands,
  institutionResources,
  institutionTypes,
  resourcesForInstitution,
} from '@krypton/types';
import {
  validateInstitutionData,
  validateProfile,
  scoreInstitutionResult,
  institutionTranscript,
  institutionDay,
} from './institution.rules';
import { InstitutionsService } from './institutions.service';

const tenantId = 'tenant-a';
const manager = { userId: 'admin', tenantId, role: 'PRINCIPAL' };
const teacher = { userId: 'teacher-user', tenantId, role: 'TEACHER' };
const student = { userId: 'student-user', tenantId, role: 'STUDENT' };
const parent = { userId: 'parent-user', tenantId, role: 'PARENT' };
const allTypes = Object.keys(institutionTypes);
function matches(row: any, where: any): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, value]: [string, any]) => {
    if (key === 'AND')
      return (Array.isArray(value) ? value : [value]).every((clause) => matches(row, clause));
    if (key === 'OR') return value.some((clause: any) => matches(row, clause));
    if (key === 'data') return row.data?.[value.path[0]] === value.equals;
    if (value && typeof value === 'object') {
      if ('in' in value) return value.in.includes(row[key]);
      if ('not' in value) return row[key] !== value.not;
      if ('contains' in value)
        return String(row[key]).toLowerCase().includes(value.contains.toLowerCase());
      return matches(row[key], value);
    }
    return row?.[key] === value;
  });
}
function memoryDatabase() {
  let sequence = 0;
  const tables: Record<string, any[]> = {
    institutionProfile: [
      {
        tenantId,
        types: allTypes,
        gradeBands: defaultGradeBands,
        gradingConfirmed: true,
        version: 1,
      },
    ],
    institutionRecord: [],
    auditLog: [],
    school: [
      {
        id: 'school',
        tenantId,
        programme: 'COMBINED',
        educationLevels: ['PRIMARY', 'PRE_PRIMARY'],
      },
    ],
    student: [
      {
        id: 'student-a',
        tenantId,
        userId: student.userId,
        deletedAt: null,
        firstName: 'Anu',
        lastName: 'Student',
        admissionNumber: '001',
        status: 'ACTIVE',
      },
      {
        id: 'student-b',
        tenantId,
        userId: 'other-user',
        deletedAt: null,
        firstName: 'Binu',
        lastName: 'Student',
        admissionNumber: '002',
        status: 'ACTIVE',
      },
      { id: 'foreign-student', tenantId: 'tenant-b', deletedAt: null, status: 'ACTIVE' },
    ],
    staff: [
      {
        id: 'teacher-a',
        tenantId,
        userId: teacher.userId,
        deletedAt: null,
        isTeacher: true,
        status: 'ACTIVE',
        firstName: 'Teacher',
        lastName: 'One',
      },
      { id: 'teacher-b', tenantId, userId: 'other-teacher', isTeacher: true, status: 'ACTIVE' },
    ],
    guardianStudentLink: [
      {
        studentId: 'student-a',
        guardian: { tenantId, userId: parent.userId, deletedAt: null },
        student: { tenantId, deletedAt: null },
      },
    ],
    class: [],
  };
  const db: any = { tables };
  for (const model of Object.keys(tables)) {
    const rows = () => tables[model];
    db[model] = {
      findMany: jest.fn(async (query: any = {}) => {
        let found = rows().filter((row) => matches(row, query.where));
        if (query.cursor)
          found = found.slice(
            found.findIndex((row) => row.id === query.cursor.id) + (query.skip || 0)
          );
        return structuredClone(found.slice(0, query.take ?? found.length));
      }),
      findFirst: jest.fn(async (query: any) =>
        structuredClone(rows().find((row) => matches(row, query.where)) || null)
      ),
      findUnique: jest.fn(async (query: any) =>
        structuredClone(rows().find((row) => matches(row, query.where)) || null)
      ),
      count: jest.fn(
        async (query: any) => rows().filter((row) => matches(row, query.where)).length
      ),
      create: jest.fn(async ({ data }: any) => {
        const row = {
          id: 'record-' + ++sequence,
          version: 1,
          status: 'DRAFT',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ...structuredClone(data),
        };
        rows().push(row);
        return structuredClone(row);
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        let count = 0;
        for (const row of rows().filter((row) => matches(row, where))) {
          for (const [key, value] of Object.entries(data) as [string, any][])
            row[key] = value?.increment ? row[key] + value.increment : structuredClone(value);
          row.updatedAt = new Date().toISOString();
          count++;
        }
        return { count };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        await db[model].updateMany({ where, data });
        return db[model].findFirst({ where });
      }),
    };
  }
  db.$transaction = jest.fn(async (operation: any, options: any) => {
    expect(options.isolationLevel).toBe('Serializable');
    const before = structuredClone(tables);
    try {
      return await operation(db);
    } catch (error) {
      for (const key of Object.keys(tables)) tables[key] = before[key];
      throw error;
    }
  });
  return db;
}

describe('Institution definitions and academic calculations', () => {
  it('uses the Indian institution calendar day across UTC midnight', () => {
    expect(institutionDay(new Date('2026-12-01T20:00:00Z'))).toBe('2026-12-02');
  });
  it('covers every requested institution type and validates every facility definition', () => {
    expect(allTypes).toHaveLength(6);
    for (const type of allTypes)
      expect(resourcesForInstitution([type]).length).toBeGreaterThanOrEqual(4);
    expect(Object.keys(institutionResources)).toHaveLength(25);
    for (const [kind, config] of Object.entries(institutionResources)) {
      const data = Object.fromEntries(
        config.fields
          .filter((field) => !field.optional)
          .map((field) => [
            field.key,
            field.type === 'number'
              ? Math.max(field.min || 0, 1)
              : field.options?.[0] ||
                (field.ref
                  ? 'reference'
                  : field.type === 'date'
                    ? field.key === 'endDate'
                      ? '2027-01-02'
                      : '2027-01-01'
                    : field.type === 'datetime-local'
                      ? field.key === 'endsAt'
                        ? '2027-01-01T11:00:00Z'
                        : '2027-01-01T10:00:00Z'
                      : 'Evidence'),
          ])
      );
      expect(() => validateInstitutionData(kind, data)).not.toThrow();
      expect(() => validateInstitutionData(kind, { ...data, forged: 'field' })).toThrow();
    }
  });
  it('rejects invalid institution types, unsafe fields, invalid dates, missing marks and non-HTTPS evidence', () => {
    expect(() =>
      validateProfile({
        types: ['constructor'],
        version: 0,
        gradingConfirmed: true,
        gradeBands: defaultGradeBands,
      })
    ).toThrow();
    expect(() =>
      validateProfile({
        types: ['SCHOOL', 'SCHOOL'],
        version: 0,
        gradingConfirmed: true,
        gradeBands: defaultGradeBands,
      })
    ).toThrow();
    expect(() =>
      validateInstitutionData('session-attendance', {
        studentId: 's',
        offeringId: 'o',
        sessionId: 'x',
        attendance: 'PRESENT',
        notes: '<text>',
      })
    ).not.toThrow();
    expect(() =>
      validateInstitutionData('batches', {
        programmeId: 'p',
        capacity: 20,
        startDate: '2027-02-30',
        endDate: '2027-03-01',
      })
    ).toThrow();
    expect(() =>
      validateInstitutionData('sessions', {
        offeringId: 'o',
        sessionType: 'LAB',
        startsAt: '2027-01-01T10:00',
        endsAt: '2027-01-01T11:00',
        room: '1',
      })
    ).toThrow();
    expect(() =>
      validateInstitutionData('projects', {
        studentId: 's',
        offeringId: 'o',
        milestone: 'PROPOSAL',
        dueDate: '2027-01-01',
        evidenceUrl: 'javascript:alert(1)',
      })
    ).toThrow();
    expect(() =>
      validateInstitutionData('results', {
        studentId: 's',
        offeringId: 'o',
        attempt: 1,
        internal: 0,
        external: 0,
        assessedOn: '2027-01-01',
      })
    ).toThrow();
  });
  const course = {
    credits: 4,
    internalMax: 20,
    externalMax: 60,
    practicalMax: 20,
    passPercent: 40,
    externalPassPercent: 40,
    practicalPassPercent: 40,
  };
  it('preserves zero scores, validates component maxima and enforces separate external/practical pass requirements', () => {
    expect(
      scoreInstitutionResult({ internal: 0, external: 0, practical: 0 }, course)
    ).toMatchObject({ percentage: 0, passed: false, earnedCredits: 0 });
    expect(
      scoreInstitutionResult({ internal: 20, external: 20, practical: 20 }, course)
    ).toMatchObject({ percentage: 60, passed: false });
    expect(
      scoreInstitutionResult({ internal: 18, external: 54, practical: 18 }, course)
    ).toMatchObject({ percentage: 90, points: 10, earnedCredits: 4 });
    expect(() =>
      scoreInstitutionResult({ internal: 21, external: 50, practical: 20 }, course)
    ).toThrow();
  });
  it('uses the latest published attempt per course, retains other courses, and separates cohorts in SGPA/CGPA', () => {
    const result = (
      id: string,
      attempt: number,
      credits: number,
      points: number,
      courseId: string,
      batchId = 'b'
    ) => ({
      id,
      kind: 'results',
      status: 'ACTIVE',
      studentId: 's',
      data: {
        attempt,
        snapshot: {
          courseId,
          batchId,
          semester: 1,
          programmeName: 'BSc',
          batchName: batchId,
          credits,
          earnedCredits: points ? credits : 0,
          points,
          passed: !!points,
        },
      },
    });
    const records = [
      result('fail', 1, 4, 0, 'c1'),
      result('retry', 2, 4, 8, 'c1'),
      result('other', 1, 2, 6, 'c2'),
      result('other-programme', 1, 3, 9, 'c3', 'b2'),
      { ...result('draft', 3, 4, 10, 'c1'), status: 'DRAFT' },
    ];
    const reports = institutionTranscript(records);
    expect(reports[0]).toMatchObject({
      attemptedCredits: 6,
      earnedCredits: 6,
      cgpa: 7.33,
      backlogs: 0,
      semesters: [{ sgpa: 7.33 }],
    });
    expect(reports[0].courses).toHaveLength(2);
    expect(reports[1].cgpa).toBe(9);
  });
});

describe('Institution saved workflows and authorization', () => {
  let db: any, service: InstitutionsService, offeringId: string, batchId: string;
  async function active(kind: string, data: any, name = kind) {
    const row = await service.save(manager, kind, { name, data });
    return service.action(manager, kind, row.id, 'activate', row.version);
  }
  beforeEach(async () => {
    db = memoryDatabase();
    service = new InstitutionsService(db, { requireTenantContext: () => tenantId } as any);
    const department = await active('departments', {});
    const programme = await active('programmes', {
      institutionType: 'PROFESSIONAL',
      departmentId: department.id,
      award: 'BTech',
      semesters: 8,
    });
    const batch = await active('batches', {
      programmeId: programme.id,
      capacity: 2,
      startDate: '2027-01-01',
      endDate: '2031-01-01',
    });
    batchId = batch.id;
    const course = await active('courses', {
      credits: 4,
      internalMax: 20,
      externalMax: 60,
      practicalMax: 20,
      passPercent: 40,
      externalPassPercent: 40,
      practicalPassPercent: 40,
    });
    const offering = await active('offerings', {
      courseId: course.id,
      batchId: batch.id,
      semester: 1,
      teacherId: 'teacher-a',
      capacity: 1,
    });
    offeringId = offering.id;
  });
  async function register(id = 'student-a') {
    return active('registrations', { studentId: id, offeringId, joinedOn: '2027-01-01' });
  }
  it('checks tenant ownership before reading, then restricts teachers to assigned offerings and enrolled students', async () => {
    await expect(service.profile({ ...manager, tenantId: 'tenant-b' })).rejects.toThrow();
    await expect(service.profile({ ...manager, role: 'ACCOUNTANT' })).rejects.toThrow();
    await register();
    expect((await service.list(teacher, 'offerings')).items.map((row: any) => row.id)).toEqual([
      offeringId,
    ]);
    const choices = await service.options(teacher);
    expect(choices.students.map((row: any) => row.id)).toEqual(['student-a']);
    expect((await service.choices(teacher, 'students', 'Anu')).map((row: any) => row.id)).toEqual([
      'student-a',
    ]);
    expect(await service.choices(teacher, 'students', 'Binu')).toEqual([]);
    await expect(service.choices(parent, 'students', 'Anu')).rejects.toThrow();
    await expect(
      service.list({ ...teacher, userId: 'other-teacher' }, 'registrations')
    ).resolves.toMatchObject({ items: [] });
    await expect(service.list(parent, 'registrations')).rejects.toThrow();
    await expect(
      service.save(manager, 'registrations', {
        name: 'foreign',
        data: { studentId: 'foreign-student', offeringId, joinedOn: '2027-01-01' },
      })
    ).rejects.toThrow();
  });
  it('rejects duplicate registrations and full offerings; failed activation retains the draft', async () => {
    await register();
    await expect(register()).rejects.toThrow('already exists');
    const row = await service.save(manager, 'registrations', {
      name: 'second',
      data: { studentId: 'student-b', offeringId, joinedOn: '2027-01-01' },
    });
    await expect(
      service.action(manager, 'registrations', row.id, 'activate', row.version)
    ).rejects.toThrow('full');
    expect(db.tables.institutionRecord.find((value: any) => value.id === row.id).status).toBe(
      'DRAFT'
    );
  });
  it('removes suspended teachers from choices and denies their assigned offering access', async () => {
    db.tables.staff[0].status = 'SUSPENDED';
    expect((await service.options(manager)).staff.map((row: any) => row.id)).not.toContain('teacher-a');
    expect((await service.list(teacher, 'offerings')).items).toHaveLength(0);
    await expect(active('offerings', {
      courseId: db.tables.institutionRecord.find((row: any) => row.kind === 'courses').id,
      batchId, semester: 2, teacherId: 'teacher-a', capacity: 1,
    })).rejects.toThrow('teacher');
  });
  it('runs session attendance with registration, offering and room-conflict checks', async () => {
    await register();
    const session = await active('sessions', {
      offeringId,
      sessionType: 'DOUBT_CLEARING',
      startsAt: '2027-01-01T10:00:00Z',
      endsAt: '2027-01-01T11:00:00Z',
      room: 'Room A',
    });
    const attendance = await service.save(teacher, 'session-attendance', {
      name: 'Anu attendance',
      data: { studentId: 'student-a', offeringId, sessionId: session.id, attendance: 'PRESENT' },
    });
    await service.action(
      teacher,
      'session-attendance',
      attendance.id,
      'activate',
      attendance.version
    );
    await expect(
      active('sessions', {
        offeringId,
        sessionType: 'MAKE_UP',
        startsAt: '2027-01-01T10:30:00Z',
        endsAt: '2027-01-01T11:30:00Z',
        room: 'Room A',
      })
    ).rejects.toThrow('overlaps');
    await expect(
      service.save(teacher, 'session-attendance', {
        name: 'unregistered',
        data: { studentId: 'student-b', offeringId, sessionId: session.id, attendance: 'PRESENT' },
      })
    ).rejects.toThrow('registration');
  });
  it('publishes validated credits to the same student and linked parent, keeps drafts private, and locks published results', async () => {
    await register();
    const marks = {
      studentId: 'student-a',
      offeringId,
      attempt: 1,
      internal: 18,
      external: 50,
      practical: 17,
      assessedOn: '2027-01-01',
    };
    const row = await service.save(teacher, 'results', { name: 'Semester result', data: marks });
    expect((await service.personal(student)).transcripts).toHaveLength(0);
    await expect(service.action(teacher, 'results', row.id, 'publish', 99)).rejects.toThrow(
      'changed'
    );
    const saved: any = await service.action(teacher, 'results', row.id, 'publish', row.version);
    expect(saved.data.snapshot).toMatchObject({ grade: 'A+', earnedCredits: 4, points: 9 });
    expect((await service.personal(student)).transcripts[0]).toMatchObject({
      cgpa: 9,
      earnedCredits: 4,
    });
    expect((await service.personal(parent, 'student-a')).transcripts[0].courses[0].resultId).toBe(
      row.id
    );
    await expect(service.personal(parent, 'student-b')).rejects.toThrow('linked');
    await expect(
      service.personal({ ...student, userId: 'other-user' }, 'student-a')
    ).rejects.toThrow('linked');
    await expect(
      service.save(
        teacher,
        'results',
        { name: 'change published', data: { ...marks, external: 60 }, version: saved.version },
        row.id
      )
    ).rejects.toThrow('locked');
    const mis = await service.report(manager);
    expect(mis.transcripts[0].cgpa).toBe(9);
    await expect(service.report(teacher)).rejects.toThrow();
  });
  it('requires reviewed grading rules and preserves an unsuccessful result publication for retry', async () => {
    await register();
    db.tables.institutionProfile[0].gradingConfirmed = false;
    const row = await service.save(teacher, 'results', {
      name: 'draft',
      data: {
        studentId: 'student-a',
        offeringId,
        attempt: 1,
        internal: 18,
        external: 50,
        practical: 17,
        assessedOn: '2027-01-01',
      },
    });
    await expect(service.action(teacher, 'results', row.id, 'publish', 1)).rejects.toThrow(
      'grading policy'
    );
    expect(db.tables.institutionRecord.find((value: any) => value.id === row.id).status).toBe(
      'DRAFT'
    );
    await service.action(teacher, 'results', row.id, 'cancel', 1);
  });
  it('prevents overfilled / duplicate hostel allocations and allows editing the occupant of a full room', async () => {
    const room = await active('hostel-rooms', { hostel: 'Main', warden: 'Warden', capacity: 1 });
    const data = {
      studentId: 'student-a',
      roomId: room.id,
      startDate: '2027-01-01',
      endDate: '2027-06-01',
      emergencyContact: 'Family',
    };
    const allocation: any = await active('hostel-allocations', data);
    await expect(
      service.save(
        manager,
        'hostel-allocations',
        {
          name: 'contact updated',
          data: { ...data, emergencyContact: 'Updated contact' },
          version: allocation.version,
        },
        allocation.id
      )
    ).resolves.toBeDefined();
    await expect(active('hostel-allocations', { ...data, studentId: 'student-b' })).rejects.toThrow(
      'No beds'
    );
  });
  it('allows only an eligible student to apply once, with a saved application visible to the family', async () => {
    await register();
    const opportunity: any = await active('opportunities', {
      batchId,
      employer: 'Employer',
      deadline: '2099-01-01',
      details: 'Training opportunity',
    });
    await service.apply(student, opportunity.id);
    await expect(service.apply(student, opportunity.id)).rejects.toThrow('already exists');
    await expect(
      service.apply({ ...student, userId: 'other-user' }, opportunity.id)
    ).rejects.toThrow('eligible');
    await expect(service.apply(parent, opportunity.id)).rejects.toThrow();
    expect(
      (await service.personal(parent)).records.some(
        (row: any) => row.kind === 'placement-applications'
      )
    ).toBe(true);
    const opportunityRecord = db.tables.institutionRecord.find(
      (row: any) => row.id === opportunity.id
    );
    opportunityRecord.status = 'COMPLETED';
    opportunityRecord.data.deadline = '2020-01-01';
    const application = db.tables.institutionRecord.find(
      (row: any) => row.kind === 'placement-applications'
    );
    await expect(
      service.save(
        manager,
        'placement-applications',
        {
          name: application.name,
          version: application.version,
          data: { studentId: 'student-a', opportunityId: opportunity.id, stage: 'JOINED' },
        },
        application.id
      )
    ).resolves.toMatchObject({ data: { stage: 'JOINED' } });
  });
  it('guards settings versions and does not hide facilities containing saved records', async () => {
    await expect(
      service.saveProfile(manager, {
        types: ['SCHOOL'],
        gradeBands: defaultGradeBands,
        gradingConfirmed: true,
        version: 0,
      })
    ).rejects.toThrow('changed');
    await expect(
      service.saveProfile(manager, {
        types: ['SCHOOL'],
        gradeBands: defaultGradeBands,
        gradingConfirmed: true,
        version: 1,
      })
    ).rejects.toThrow('saved programme records');
    await expect(
      service.saveProfile(teacher, {
        types: allTypes,
        gradeBands: defaultGradeBands,
        gradingConfirmed: true,
        version: 1,
      })
    ).rejects.toThrow('administrators');
  });
  it('enrols an adult applicant without guardian details into the shared student directory and a capacity-checked cohort', async () => {
    const application: any = await active('intakes', {
      batchId,
      firstName: 'Adult',
      lastName: 'Learner',
      dateOfBirth: '2000-01-01',
      gender: 'OTHER',
      admissionNumber: 'COL-2027-1',
      email: 'learner@example.com',
    });
    await expect(service.admit(teacher, application.id, application.version)).rejects.toThrow(
      'Administrators'
    );
    const enrolled: any = await service.admit(manager, application.id, application.version);
    expect(enrolled.status).toBe('COMPLETED');
    expect(db.tables.student.find((row: any) => row.id === enrolled.studentId)).toMatchObject({
      firstName: 'Adult',
      admissionNumber: 'COL-2027-1',
      currentClassId: null,
    });
    expect(
      db.tables.institutionRecord.find(
        (row: any) => row.kind === 'cohort-enrolments' && row.studentId === enrolled.studentId
      )
    ).toMatchObject({ status: 'ACTIVE', data: { batchId } });
    await expect(service.admit(manager, application.id, enrolled.version)).rejects.toThrow(
      'un-enrolled'
    );
    await active('cohort-enrolments', { studentId: 'student-a', batchId, joinedOn: '2027-01-01' });
    await expect(
      active('cohort-enrolments', { studentId: 'student-b', batchId, joinedOn: '2027-01-01' })
    ).rejects.toThrow('Batch is full');
  });
});
