import { randomUUID } from 'node:crypto';

import {
  defaultGradeBands,
  institutionManagers,
  institutionTeachers,
  institutionResources,
  resourcesForInstitution,
} from '@krypton/types';
import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { schoolEducationLevels } from '../preschool/school-programme';

import { academicKinds, academicTranscripts, InstitutionAcademics, validateAcademicFields } from './institution-academics';
import {
  validateProfile,
  validateInstitutionData,
  scoreInstitutionResult,
  institutionDay,
} from './institution.rules';
type Actor = { userId: string; role: string; tenantId?: string };
const masterKinds = [
  'departments',
  'programmes',
  'batches',
  'courses',
  'offerings',
  'hostel-rooms',
];
const json = (field: string, value: any) => ({ data: { path: [field], equals: value } });
const live = { in: ['ACTIVE', 'COMPLETED'] };

@Injectable()
export class InstitutionsService {
  constructor(
    private prisma: PrismaService,
    private tenants: TenantService
  ) {}
  private get db(): any {
    return this.prisma;
  }
  private tenant(user: Actor) {
    const id = this.tenants.requireTenantContext();
    if (
      !user.userId ||
      user.tenantId !== id ||
      ![
        ...institutionManagers,
        ...institutionTeachers,
        'EXAM_OFFICER',
        'PARENT',
        'STUDENT',
      ].includes(user.role)
    )
      throw new ForbiddenException('A matching institution workspace is required');
    return id;
  }
  private manager(user: Actor) {
    return institutionManagers.includes(user.role);
  }
  private async transaction<T>(operation: (tx: any) => Promise<T>): Promise<T> {
    try {
      // Academic saves validate several linked records and write an audit entry.
      // Keep the transaction bounded without the five-second Prisma default
      // expiring a valid save on a busy database.
      return await this.db.$transaction(operation, {
        isolationLevel: 'Serializable',
        timeout: 30000,
        maxWait: 10000,
      });
    } catch (error: any) {
      if (error.code === 'P2002')
        throw new ConflictException(
          'This record or application already exists. Refresh before retrying.'
        );
      if (error.code === 'P2034')
        throw new ConflictException(
          'Another update was saved at the same time. Refresh and retry.'
        );
      throw error;
    }
  }
  private async audit(tx: any, user: Actor, action: string, entityId: string) {
    await tx.auditLog.create({
      data: {
        tenantId: this.tenant(user),
        userId: user.userId,
        action,
        entityType: 'InstitutionRecord',
        entityId,
      },
    });
  }
  async profile(user: Actor, db = this.db) {
    const tenantId = this.tenant(user);
    const saved = await db.institutionProfile.findUnique({ where: { tenantId } });
    if (saved) return saved;
    const schools = await db.school.findMany({ where: { tenantId }, select: { programme: true } });
    const hasCare = schools.some((school: any) =>
      ['PRESCHOOL', 'COMBINED'].includes(school.programme)
    );
    const hasSchool =
      !schools.length || schools.some((school: any) => school.programme !== 'PRESCHOOL');
    return {
      tenantId,
      types: [...(hasSchool ? ['SCHOOL'] : []), ...(hasCare ? ['PLAY_SCHOOL'] : [])],
      gradeBands: defaultGradeBands,
      gradingConfirmed: false,
      version: 0,
    };
  }
  async saveProfile(user: Actor, input: any) {
    this.tenant(user);
    if (!this.manager(user))
      throw new ForbiddenException('Institution administrators manage settings');
    const data = validateProfile(input);
    if (!Number.isSafeInteger(input.version) || input.version < 0)
      throw new BadRequestException('A settings version is required');
    return this.transaction(async (tx) => {
      const current = await this.profile(user, tx);
      if (current.version !== input.version)
        throw new ConflictException('Settings have changed. Refresh and review them again.');
      // Retain capabilities with saved records; disabling them would hide school evidence.
      const removed = current.types.filter((type: string) => !data.types.includes(type));
      if (removed.length) {
        if (
          await tx.institutionRecord.count({
            where: {
              tenantId: this.tenant(user),
              kind: 'programmes',
              status: { not: 'CANCELLED' },
              OR: removed.map((type: string) => json('institutionType', type)),
            },
          })
        )
          throw new ConflictException(
            'These institution types still have saved programme records. Retain them to keep those records accessible.'
          );
        const disabled = resourcesForInstitution(current.types)
          .filter(([key]) => !resourcesForInstitution(data.types).some(([next]) => next === key))
          .map(([key]) => key);
        if (
          disabled.length &&
          (await tx.institutionRecord.count({
            where: {
              tenantId: this.tenant(user),
              kind: { in: disabled },
              status: { not: 'CANCELLED' },
            },
          }))
        )
          throw new ConflictException(
            'These institution types still have saved records. Retain them to keep those records accessible.'
          );
      }
      const result =
        current.version === 0
          ? await tx.institutionProfile.create({ data: { tenantId: this.tenant(user), ...data } })
          : (
              await tx.institutionProfile.updateMany({
                where: { tenantId: this.tenant(user), version: input.version },
                data: { ...data, version: { increment: 1 } },
              })
            ).count;
      if (!result) throw new ConflictException('Settings changed during review');
      // Enabling care adds its existing workspace without hiding existing school functions.
      if (data.types.includes('PLAY_SCHOOL')) {
        const schools = await tx.school.findMany({
          where: { tenantId: this.tenant(user), programme: 'STANDARD' },
          select: { id: true, educationLevels: true },
        });
        for (const school of schools)
          await tx.school.update({
            where: { id: school.id },
            data: {
              programme: 'COMBINED',
              educationLevels: schoolEducationLevels('COMBINED', school.educationLevels),
            },
          });
      }
      await this.audit(tx, user, 'INSTITUTION_PROFILE_SAVED', this.tenant(user));
      return this.profile(user, tx);
    });
  }
  private async definition(user: Actor, kind: string, db = this.db) {
    const profile = await this.profile(user, db);
    const entry = resourcesForInstitution(profile.types).find(([key]) => key === kind);
    if (!entry)
      throw new NotFoundException('This facility is not enabled for your institution types');
    return entry[1];
  }
  private async assigned(user: Actor, db = this.db) {
    const tenantId = this.tenant(user);
    const staff = await db.staff.findFirst({
      where: { tenantId, userId: user.userId, status: 'ACTIVE', isTeacher: true },
      select: { id: true },
    });
    if (!staff) return [];
    return db.institutionRecord.findMany({
      where: { tenantId, kind: 'offerings', status: live, ...json('teacherId', staff.id) },
    });
  }
  private async staffScope(user: Actor, kind: string, db = this.db): Promise<any> {
    const tenantId = this.tenant(user);
    if (this.manager(user)) return { tenantId, kind };
    if (![...institutionTeachers, 'EXAM_OFFICER'].includes(user.role))
      throw new ForbiddenException('Use your personal institution records');
    const config = institutionResources[kind];
    if (!config?.teaching && !masterKinds.includes(kind) && kind !== 'registrations')
      throw new ForbiddenException('This facility is managed by institution administrators');
    const offerings = await this.assigned(user, db),
      ids = offerings.map((row: any) => row.id);
    if (kind === 'offerings') return { tenantId, kind, id: { in: ids } };
    if (kind === 'courses')
      return { tenantId, kind, id: { in: offerings.map((row: any) => row.data.courseId) } };
    if (kind === 'batches')
      return { tenantId, kind, id: { in: offerings.map((row: any) => row.data.batchId) } };
    if (kind === 'programmes' || kind === 'departments' || kind === 'hostel-rooms')
      return { tenantId, kind, id: { in: [] } };
    return {
      tenantId,
      kind,
      OR: ids.length
        ? ids.map((id: string) => json('offeringId', id))
        : [{ id: '__no_assigned_courses__' }],
    };
  }
  async list(user: Actor, kind: string, query: { cursor?: string; search?: string } = {}) {
    await this.definition(user, kind);
    const where = await this.staffScope(user, kind);
    if (query.search) {
      if (query.search.length > 100) throw new BadRequestException('Search is too long');
      where.AND = [
        {
          OR: [
            { name: { contains: query.search, mode: 'insensitive' } },
            { code: { contains: query.search, mode: 'insensitive' } },
          ],
        },
      ];
    }
    if (
      query.cursor &&
      !(await this.db.institutionRecord.findFirst({
        where: { ...where, id: query.cursor },
        select: { id: true },
      }))
    )
      throw new BadRequestException('Invalid page cursor');
    const rows = await this.db.institutionRecord.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 51,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    return { items: rows.slice(0, 50), nextCursor: rows.length > 50 ? rows[49].id : null };
  }
  async options(user: Actor) {
    const tenantId = this.tenant(user);
    if (['PARENT', 'STUDENT'].includes(user.role))
      throw new ForbiddenException('Use your personal institution records');
    const profile = await this.profile(user);
    const records: any[] = [];
    for (const [kind, config] of resourcesForInstitution(profile.types)) {
      if (
        !this.manager(user) &&
        !config.teaching &&
        !masterKinds.includes(kind) &&
        kind !== 'registrations'
      )
        continue;
      records.push(
        ...(await this.db.institutionRecord.findMany({
          where: { ...(await this.staffScope(user, kind)), status: live },
          take: 500,
        }))
      );
    }
    const groups: Record<string, any[]> = {};
    for (const [kind] of resourcesForInstitution(profile.types)) {
      groups[kind] = records.filter((row) => row.kind === kind);
    }
    const studentIds = records
      .filter((row) => row.kind === 'registrations')
      .map((row) => row.studentId);
    groups.students = await this.db.student.findMany({
      where: {
        tenantId,
        deletedAt: null,
        ...(this.manager(user) ? {} : { id: { in: studentIds } }),
      },
      select: { id: true, firstName: true, lastName: true, admissionNumber: true },
      take: 500,
    });
    groups.students = groups.students.map((row) => ({
      ...row,
      name: row.firstName + ' ' + row.lastName + ' · ' + row.admissionNumber,
    }));
    groups.staff = this.manager(user)
      ? await this.db.staff.findMany({
          where: { tenantId, status: 'ACTIVE', isTeacher: true },
          select: { id: true, firstName: true, lastName: true },
        })
      : [];
    groups.staff = groups.staff.map((row) => ({
      ...row,
      name: row.firstName + ' ' + row.lastName,
    }));
    groups.classes = this.manager(user)
      ? await this.db.class.findMany({
          where: { school: { tenantId } },
          select: { id: true, name: true },
        })
      : [];
    return groups;
  }
  async choices(user: Actor, source: string, search = '', offeringId?: string) {
    const tenantId = this.tenant(user);
    if (['PARENT', 'STUDENT'].includes(user.role))
      throw new ForbiddenException('Use your personal institution records');
    if (search.length > 100) throw new BadRequestException('Search is too long');
    if (source === 'students') {
      let ids: string[] | undefined;
      if (!this.manager(user) || offeringId) {
        const scope = await this.staffScope(user, 'registrations');
        const registrations = await this.db.institutionRecord.findMany({
          where: {
            ...scope,
            status: 'ACTIVE',
            ...(offeringId ? { AND: [json('offeringId', offeringId)] } : {}),
          },
          select: { studentId: true },
        });
        ids = registrations.map((row: any) => row.studentId);
      }
      const rows = await this.db.student.findMany({
        where: {
          tenantId,
          deletedAt: null,
          ...(ids ? { id: { in: ids } } : {}),
          ...(search
            ? {
                OR: ['firstName', 'lastName', 'admissionNumber'].map((field) => ({
                  [field]: { contains: search, mode: 'insensitive' },
                })),
              }
            : {}),
        },
        select: { id: true, firstName: true, lastName: true, admissionNumber: true },
        take: 50,
        orderBy: { admissionNumber: 'asc' },
      });
      return rows.map((row: any) => ({
        ...row,
        name: row.firstName + ' ' + row.lastName + ' · ' + row.admissionNumber,
      }));
    }
    if (source === 'classes' || source === 'staff') {
      if (!this.manager(user))
        throw new ForbiddenException('Administrators assign campus staff and classes');
      const rows = await this.db[source === 'classes' ? 'class' : 'staff'].findMany({
        where: {
          tenantId,
          ...(source === 'staff' ? { status: 'ACTIVE', isTeacher: true } : {}),
          ...(search
            ? {
                OR: (source === 'staff' ? ['firstName', 'lastName'] : ['name']).map((field) => ({
                  [field]: { contains: search, mode: 'insensitive' },
                })),
              }
            : {}),
        },
        take: 50,
      });
      return rows.map((row: any) => ({
        id: row.id,
        name: source === 'staff' ? row.firstName + ' ' + row.lastName : row.name,
      }));
    }
    await this.definition(user, source);
    return this.db.institutionRecord.findMany({
      where: {
        ...(await this.staffScope(user, source)),
        status: live,
        ...(search
          ? {
              AND: [
                {
                  OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { code: { contains: search, mode: 'insensitive' } },
                  ],
                },
              ],
            }
          : {}),
      },
      take: 50,
      orderBy: { name: 'asc' },
    });
  }
  private async record(db: any, tenantId: string, kind: string, id: string) {
    const row = await db.institutionRecord.findFirst({ where: { id, tenantId, kind } });
    if (!row) throw new NotFoundException('Referenced ' + kind + ' record was not found');
    return row;
  }
  private async references(db: any, user: Actor, kind: string, data: any, activation: boolean) {
    const tenantId = this.tenant(user),
      refs: Record<string, any> = {};
    for (const field of institutionResources[kind].fields.filter(
      (field) => field.ref && data[field.key]
    )) {
      if (field.ref === 'students' || field.ref === 'staff' || field.ref === 'classes') {
        const model =
          field.ref === 'students' ? 'student' : field.ref === 'classes' ? 'class' : 'staff';
        const row = await db[model].findFirst({
          where: {
            id: data[field.key],
            ...(model === 'class' ? { school: { tenantId } } : model === 'staff' ? { tenantId, status: 'ACTIVE' } : { tenantId, deletedAt: null }),
          },
        });
        if (
          !row ||
          (model === 'staff' && !row.isTeacher) ||
          (model === 'student' && ['TRANSFERRED', 'WITHDRAWN', 'DECEASED'].includes(row.status))
        )
          throw new BadRequestException('Invalid ' + field.label.toLowerCase());
        refs[field.key] = row;
      } else {
        const row = await this.record(db, tenantId, field.ref!, data[field.key]);
        if (
          row.status === 'CANCELLED' ||
          (activation &&
            row.status !== 'ACTIVE' &&
            !(row.status === 'COMPLETED' && ((kind === 'credentials' && field.ref === 'batches') || (kind === 'credit-transfers' && field.ref === 'offerings'))) &&
            !(
              kind === 'placement-applications' &&
              field.ref === 'opportunities' &&
              row.status === 'COMPLETED'
            ))
        )
          throw new BadRequestException(field.label + ' must be active');
        refs[field.key] = row;
      }
    }
    if (!this.manager(user)) {
      if (!institutionResources[kind].teaching)
        throw new ForbiddenException('Administrators manage this facility');
      const assigned = await this.assigned(user, db);
      if (!assigned.some((row: any) => row.id === data.offeringId))
        throw new ForbiddenException('This course is not assigned to you');
    }
    if (
      refs.programmeId &&
      !(await this.profile(user, db)).types.includes(refs.programmeId.data.institutionType)
    )
      throw new BadRequestException('Programme institution type is not enabled');
    if (
      kind === 'programmes' &&
      !(await this.profile(user, db)).types.includes(data.institutionType)
    )
      throw new BadRequestException('Enable this institution type in settings first');
    if (kind === 'offerings') {
      const programme = await this.record(
        db,
        tenantId,
        'programmes',
        refs.batchId.data.programmeId
      );
      if (data.semester > programme.data.semesters)
        throw new BadRequestException('Study period exceeds programme duration');
      if (data.capacity > refs.batchId.data.capacity)
        throw new BadRequestException('Offering capacity exceeds batch capacity');
    }
    if (refs.sessionId && refs.sessionId.data.offeringId !== data.offeringId)
      throw new BadRequestException('Session belongs to a different offering');
    if (data.studentId && data.offeringId && !['registrations', 'credit-transfers'].includes(kind)) {
      if (
        !(await db.institutionRecord.findFirst({
          where: {
            tenantId,
            kind: 'registrations',
            studentId: data.studentId,
            status: 'ACTIVE',
            ...json('offeringId', data.offeringId),
          },
        }))
      )
        throw new BadRequestException('Student needs an active course registration');
    }
    if (kind === 'internships') {
      const offerings = await db.institutionRecord.findMany({
        where: { tenantId, kind: 'offerings', status: live, ...json('batchId', data.batchId) },
        select: { id: true },
      });
      if (
        !(await db.institutionRecord.findFirst({
          where: {
            tenantId,
            kind: 'registrations',
            studentId: data.studentId,
            status: 'ACTIVE',
            OR: offerings.map((row: any) => json('offeringId', row.id)),
          },
        }))
      )
        throw new BadRequestException('Student is not registered in this cohort');
    }
    return refs;
  }
  private async duplicate(
    db: any,
    tenantId: string,
    kind: string,
    data: any,
    studentId: string | undefined,
    exclude?: string
  ) {
    const keys: Record<string, string[]> = {
      'cohort-enrolments': ['batchId'],
      registrations: ['offeringId'],
      'session-attendance': ['sessionId'],
      results: ['offeringId', 'attempt'],
      'placement-applications': ['opportunityId'],
    };
    const fields = keys[kind];
    if (
      fields &&
      (await db.institutionRecord.findFirst({
        where: {
          tenantId,
          kind,
          studentId,
          status: { not: 'CANCELLED' },
          ...(exclude ? { id: { not: exclude } } : {}),
          AND: fields.map((key) => json(key, data[key])),
        },
      }))
    )
      throw new ConflictException('A record already exists for this student and selection');
  }
  private async activateChecks(db: any, user: Actor, row: any, refs: any) {
    const { kind, data, studentId, id } = row,
      tenantId = this.tenant(user);
    await this.duplicate(db, tenantId, kind, data, studentId, id);
    if (kind === 'cohort-enrolments')
      await this.cohortCapacity(db, tenantId, refs.batchId, studentId, id);
    if (kind === 'registrations') {
      const count = await db.institutionRecord.count({
        where: { tenantId, kind, status: 'ACTIVE', ...json('offeringId', data.offeringId) },
      });
      if (count >= refs.offeringId.data.capacity)
        throw new ConflictException('Course offering is full');
      const batchId = refs.offeringId.data.batchId;
      const batch = await this.record(db, tenantId, 'batches', batchId);
      await this.cohortCapacity(db, tenantId, batch, studentId, id);
    }
    if (kind === 'hostel-allocations') {
      if (
        await db.institutionRecord.count({
          where: { tenantId, kind, studentId, status: 'ACTIVE', id: { not: id } },
        })
      )
        throw new ConflictException('Student already has an active hostel allocation');
      if (
        (await db.institutionRecord.count({
          where: {
            tenantId,
            kind,
            status: 'ACTIVE',
            id: { not: id },
            ...json('roomId', data.roomId),
          },
        })) >= refs.roomId.data.capacity
      )
        throw new ConflictException('No beds remain in this room');
    }
    if (['sessions', 'asset-bookings'].includes(kind)) {
      const peers = await db.institutionRecord.findMany({
        where: { tenantId, kind, status: 'ACTIVE', id: { not: id } },
      });
      const offerings =
        kind === 'sessions'
          ? await db.institutionRecord.findMany({
              where: {
                tenantId,
                kind: 'offerings',
                id: { in: [...new Set(peers.map((peer: any) => peer.data.offeringId))] },
              },
            })
          : [];
      const teachers = new Map(
        offerings.map((offering: any) => [offering.id, offering.data.teacherId])
      );
      const overlaps = peers.some(
        (peer: any) =>
          Date.parse(peer.data.startsAt) < Date.parse(data.endsAt) &&
          Date.parse(peer.data.endsAt) > Date.parse(data.startsAt) &&
          (kind === 'asset-bookings'
            ? peer.data.asset.toLowerCase() === data.asset.toLowerCase()
            : peer.data.room.toLowerCase() === data.room.toLowerCase() ||
              peer.data.offeringId === data.offeringId ||
              teachers.get(peer.data.offeringId) === refs.offeringId.data.teacherId)
      );
      if (overlaps)
        throw new ConflictException('An active booking overlaps this time and room / asset');
    }
    if (kind === 'results') {
      const profile = await this.profile(user, db);
      if (!profile.gradingConfirmed)
        throw new BadRequestException(
          'An administrator must review and confirm the grading policy before publication'
        );
      const offering = refs.offeringId,
        course = await this.record(db, tenantId, 'courses', offering.data.courseId),
        batch = await this.record(db, tenantId, 'batches', offering.data.batchId),
        programme = await this.record(db, tenantId, 'programmes', batch.data.programmeId);
      const previous = await db.institutionRecord.findMany({
        where: { tenantId, kind, studentId, status: 'ACTIVE' },
      });
      if (
        previous.some(
          (value: any) =>
            value.data.snapshot?.courseId === course.id &&
            value.data.snapshot?.batchId === batch.id &&
            value.data.attempt >= data.attempt
        )
      )
        throw new ConflictException('Use a later assessment attempt');
      data.snapshot = {
        ...scoreInstitutionResult(data, course.data, profile.gradeBands),
        courseId: course.id,
        courseName: course.name,
        courseCode: course.code,
        batchId: batch.id,
        batchName: batch.name,
        programmeId: programme.id,
        programmeName: programme.name,
        semester: offering.data.semester,
        gradeBands: profile.gradeBands,
        courseRules: course.data,
        publishedAt: new Date().toISOString(),
      };
    }
    await new InstitutionAcademics(db, tenantId).activate(row, refs, user.userId);
    if (kind === 'placement-applications')
      await this.placementEligible(
        db,
        user,
        data.studentId,
        refs.opportunityId,
        row.status === 'DRAFT'
      );
  }
  private async placementEligible(
    db: any,
    user: Actor,
    studentId: string,
    opportunity: any,
    enforceOpen = true
  ) {
    if (
      enforceOpen &&
      (opportunity.status !== 'ACTIVE' || opportunity.data.deadline < institutionDay())
    )
      throw new BadRequestException('This placement opportunity is closed');
    const offerings = await db.institutionRecord.findMany({
      where: {
        tenantId: this.tenant(user),
        kind: 'offerings',
        ...json('batchId', opportunity.data.batchId),
      },
      select: { id: true },
    });
    if (
      !(await db.institutionRecord.findFirst({
        where: {
          tenantId: this.tenant(user),
          kind: 'registrations',
          studentId,
          status: 'ACTIVE',
          OR: offerings.map((row: any) => json('offeringId', row.id)),
        },
      }))
    )
      throw new ForbiddenException('Student is not in the eligible cohort');
  }
  async save(user: Actor, kind: string, input: any, id?: string) {
    await this.definition(user, kind);
    if (
      !input ||
      Object.keys(input).some((key) => !['name', 'code', 'data', 'version'].includes(key)) ||
      typeof input.name !== 'string' ||
      !input.name.trim() ||
      input.name.length > 160 ||
      (input.code !== undefined &&
        (typeof input.code !== 'string' || !/^[A-Za-z0-9._/-]{1,80}$/.test(input.code)))
    )
      throw new BadRequestException('Provide a name and a valid optional reference code');
    const clean = validateInstitutionData(kind, input.data),
      tenantId = this.tenant(user);
    validateAcademicFields(kind, clean);
    return this.transaction(async (tx) => {
      let existing: any;
      if (id) {
        existing = await this.record(tx, tenantId, kind, id);
        if (
          !(await tx.institutionRecord.findFirst({
            where: { ...(await this.staffScope(user, kind, tx)), id },
          }))
        )
          throw new ForbiddenException('Record is outside your assigned courses');
        if (existing.version !== input.version)
          throw new ConflictException('Record changed. Refresh before saving.');
        if (
          !['DRAFT', 'ACTIVE'].includes(existing.status) ||
          (existing.status === 'ACTIVE' &&
            (masterKinds.includes(kind) || kind === 'results' || kind === 'registrations' || academicKinds.includes(kind)))
        )
          throw new ConflictException(
            'This active record is locked. Use a new record or assessment attempt.'
          );
      }
      await this.references(tx, user, kind, clean, existing?.status === 'ACTIVE');
      await this.duplicate(tx, tenantId, kind, clean, clean.studentId, id);
      const payload = {
        name: input.name.trim(),
        code:
          input.code?.toUpperCase() ||
          existing?.code ||
          kind.slice(0, 8).toUpperCase() + '-' + randomUUID().slice(0, 8).toUpperCase(),
        data: clean,
        studentId: clean.studentId || null,
      };
      if (existing?.status === 'ACTIVE')
        await this.activateChecks(
          tx,
          user,
          { ...existing, ...payload },
          await this.references(tx, user, kind, clean, true)
        );
      const row = existing
        ? await tx.institutionRecord.update({
            where: { id },
            data: { ...payload, version: { increment: 1 } },
          })
        : await tx.institutionRecord.create({
            data: { ...payload, kind, tenantId, createdBy: user.userId },
          });
      await this.audit(
        tx,
        user,
        existing ? 'INSTITUTION_RECORD_UPDATED' : 'INSTITUTION_RECORD_CREATED',
        row.id
      );
      return row;
    });
  }
  private async cohortCapacity(
    db: any,
    tenantId: string,
    batch: any,
    studentId?: string,
    exclude?: string
  ) {
    const offerings = await db.institutionRecord.findMany({
      where: { tenantId, kind: 'offerings', ...json('batchId', batch.id) },
      select: { id: true },
    });
    const students = await db.institutionRecord.findMany({
      where: {
        tenantId,
        status: 'ACTIVE',
        ...(exclude ? { id: { not: exclude } } : {}),
        OR: [
          { kind: 'cohort-enrolments', ...json('batchId', batch.id) },
          ...offerings.map((offering: any) => ({
            kind: 'registrations',
            ...json('offeringId', offering.id),
          })),
        ],
      },
      select: { studentId: true },
    });
    const ids = new Set(students.map((row: any) => row.studentId));
    if ((!studentId || !ids.has(studentId)) && ids.size >= batch.data.capacity)
      throw new ConflictException('Batch is full');
  }
  async admit(user: Actor, id: string, version: number) {
    if (!this.manager(user)) throw new ForbiddenException('Administrators enrol students');
    if (!Number.isSafeInteger(version) || version < 1)
      throw new BadRequestException('A record version is required');
    await this.definition(user, 'intakes');
    return this.transaction(async (tx) => {
      const tenantId = this.tenant(user),
        application = await this.record(tx, tenantId, 'intakes', id);
      if (
        application.version !== version ||
        application.status !== 'ACTIVE' ||
        application.studentId
      )
        throw new ConflictException(
          'Activate and review an un-enrolled application before admission'
        );
      const data = application.data,
        batch = await this.record(tx, tenantId, 'batches', data.batchId);
      if (batch.status !== 'ACTIVE') throw new BadRequestException('Batch must be active');
      await this.cohortCapacity(tx, tenantId, batch);
      if (data.dateOfBirth > institutionDay())
        throw new BadRequestException('Date of birth cannot be in the future');
      const student = await tx.student.create({
        data: {
          tenantId,
          firstName: data.firstName,
          lastName: data.lastName,
          dateOfBirth: new Date(data.dateOfBirth),
          gender: data.gender,
          admissionNumber: data.admissionNumber,
          admissionDate: new Date(),
          email: data.email || null,
          phone: data.phone || null,
          currentClassId: batch.data.classId || null,
        },
      });
      if (batch.data.classId) {
        const year = await tx.academicYear.findFirst({ where: { tenantId, isCurrent: true } });
        if (year)
          await tx.enrollment.create({
            data: {
              tenantId,
              studentId: student.id,
              classId: batch.data.classId,
              academicYearId: year.id,
              enrollmentDate: new Date(),
            },
          });
      }
      const joinedOn = institutionDay();
      await tx.institutionRecord.create({
        data: {
          tenantId,
          kind: 'cohort-enrolments',
          name: student.firstName + ' ' + student.lastName + ' · ' + batch.name,
          code: 'ENR-' + randomUUID(),
          studentId: student.id,
          createdBy: user.userId,
          status: 'ACTIVE',
          data: { studentId: student.id, batchId: batch.id, joinedOn },
        },
      });
      await tx.institutionRecord.updateMany({
        where: { tenantId, id, version },
        data: { studentId: student.id, status: 'COMPLETED', version: { increment: 1 } },
      });
      await this.audit(tx, user, 'INSTITUTION_STUDENT_ADMITTED', id);
      return this.record(tx, tenantId, 'intakes', id);
    });
  }
  async action(user: Actor, kind: string, id: string, action: string, version: number, reason?: string) {
    await this.definition(user, kind);
    if (
      !['activate', 'complete', 'cancel', 'publish'].includes(action) ||
      !Number.isSafeInteger(version) ||
      version < 1
    )
      throw new BadRequestException('A valid action and record version are required');
    return this.transaction(async (tx) => {
      const tenantId = this.tenant(user),
        row = await this.record(tx, tenantId, kind, id);
      if (
        !(await tx.institutionRecord.findFirst({
          where: { ...(await this.staffScope(user, kind, tx)), id },
        }))
      )
        throw new ForbiddenException('This record is not assigned to you');
      if (!this.manager(user) && !institutionResources[kind].teaching)
        throw new ForbiddenException('Administrators manage this facility');
      if (row.version !== version)
        throw new ConflictException('Record changed. Refresh before continuing.');
      const activation = ['activate', 'publish'].includes(action);
      if (
        (activation && row.status !== 'DRAFT') ||
        (!activation && !['DRAFT', 'ACTIVE'].includes(row.status)) ||
        (action === 'complete' && row.status !== 'ACTIVE') ||
        (kind === 'results' &&
          !(row.status === 'DRAFT' && ['publish', 'cancel'].includes(action))) ||
        (action === 'publish' && !['results', 'credentials'].includes(kind))
      )
        throw new ConflictException('This action is not available for the current record status');
      if (kind === 'intakes' && action === 'complete')
        throw new BadRequestException(
          'Use Enrol applicant to create the student and cohort enrolment'
        );
      const data = { ...row.data };
      if (activation) {
        if (['results', 'credentials'].includes(kind) && action !== 'publish')
          throw new BadRequestException('Use publish to issue reviewed results or credentials');
        const refs = await this.references(tx, user, kind, data, true);
        await this.activateChecks(tx, user, { ...row, data }, refs);
      } else {
        await new InstitutionAcademics(tx, tenantId).close({ ...row, data }, action, reason, user.userId);
        const dependents = Object.entries(institutionResources).flatMap(([other, config]) =>
          config.fields
            .filter((field) => field.ref === kind)
            .map((field) => ({ kind: other, ...json(field.key, id) }))
        );
        if (
          dependents.length &&
          (await tx.institutionRecord.count({
            where: { tenantId, status: { in: ['ACTIVE', 'DRAFT'] }, OR: dependents },
          }))
        )
          throw new ConflictException(
            'Finish or cancel dependent records before closing this record'
          );
      }
      if (
        kind === 'internships' &&
        action === 'complete' &&
        data.completedHours < data.requiredHours
      )
        throw new BadRequestException('Complete the required training hours first');
      const status = activation ? 'ACTIVE' : action === 'complete' ? 'COMPLETED' : 'CANCELLED';
      const updated = await tx.institutionRecord.updateMany({
        where: { id, tenantId, version },
        data: { status, data, version: { increment: 1 } },
      });
      if (!updated.count) throw new ConflictException('Record changed during this action');
      await this.audit(tx, user, 'INSTITUTION_' + action.toUpperCase(), id);
      return this.record(tx, tenantId, kind, id);
    });
  }
  private async studentIds(user: Actor) {
    const tenantId = this.tenant(user);
    if (user.role === 'STUDENT')
      return (
        await this.db.student.findMany({
          where: { tenantId, userId: user.userId, deletedAt: null },
          select: { id: true },
        })
      ).map((row: any) => row.id);
    if (user.role === 'PARENT')
      return (
        await this.db.guardianStudentLink.findMany({
          where: {
            guardian: { tenantId, userId: user.userId },
            student: { tenantId, deletedAt: null },
          },
          select: { studentId: true },
        })
      ).map((row: any) => row.studentId);
    throw new ForbiddenException('Use the staff institution workspace');
  }
  async academicEligibility(user: Actor, studentId: string, batchId: string, completedOn?: string) {
    const tenantId = this.tenant(user);
    if (!studentId || !batchId || studentId.length > 100 || batchId.length > 100) throw new BadRequestException('Choose a student and cohort');
    if (!this.manager(user) && !(await this.studentIds(user)).includes(studentId)) throw new ForbiddenException('Student is not linked to your account');
    return this.transaction(async tx => {
      const context = await new InstitutionAcademics(tx, tenantId).evidence(studentId, batchId, completedOn);
      return { ...context.progress, studentId, studentName: context.student.firstName + ' ' + context.student.lastName, batch: context.batch.name, programme: context.programme.name };
    });
  }
  async credential(user: Actor, id: string) {
    const tenantId = this.tenant(user);
    const row = await this.record(this.db, tenantId, 'credentials', id);
    if (!this.manager(user) && !(await this.studentIds(user)).includes(row.studentId)) throw new ForbiddenException('Document is not linked to your account');
    if (!row.data.snapshot || !['ACTIVE', 'CANCELLED'].includes(row.status)) throw new NotFoundException('Issued document not found');
    return { id: row.id, code: row.code, version: row.version, status: row.status, snapshot: row.data.snapshot, revocation: row.data.revocation || null };
  }
  async personal(user: Actor, requested?: string) {
    const tenantId = this.tenant(user),
      ids = await this.studentIds(user);
    if (requested && !ids.includes(requested))
      throw new ForbiddenException('Student is not linked to your account');
    const students = await this.db.student.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, firstName: true, lastName: true },
    });
    const studentId = requested || ids[0];
    if (!studentId)
      return {
        students,
        studentId: null,
        records: [],
        transcripts: [],
        opportunities: [],
        sessions: [],
      };
    const rows = await this.db.institutionRecord.findMany({
      where: { tenantId, studentId, OR: [{ status: { in: ['ACTIVE', 'COMPLETED'] } }, { kind: 'credentials', status: 'CANCELLED' }] },
      orderBy: { updatedAt: 'desc' },
      take: 10001,
    });
    if (rows.length > 10000)
      throw new BadRequestException('Personal history exceeds this report limit');
    const records = rows.filter((row: any) => institutionResources[row.kind]?.student);
    const offerings = await this.db.institutionRecord.findMany({
      where: {
        tenantId,
        kind: 'offerings',
        id: {
          in: records
            .filter((row: any) => row.kind === 'registrations')
            .map((row: any) => row.data.offeringId),
        },
      },
    });
    const batches = [...new Set(offerings.map((row: any) => row.data.batchId))];
    const opportunities = batches.length
      ? await this.db.institutionRecord.findMany({
          where: {
            tenantId,
            kind: 'opportunities',
            status: 'ACTIVE',
            OR: batches.map((batch) => json('batchId', batch)),
          },
        })
      : [];
    const sessions = offerings.length
      ? await this.db.institutionRecord.findMany({
          where: {
            tenantId,
            kind: 'sessions',
            status: 'ACTIVE',
            OR: offerings.map((row: any) => json('offeringId', row.id)),
          },
          orderBy: { updatedAt: 'desc' },
        })
      : [];
    const masters = await this.db.institutionRecord.findMany({ where: { tenantId, kind: { in: ['academic-regulations', 'batches', 'programmes', 'courses', 'offerings', 'sessions'] } }, take: 20001 });
    if (masters.length > 20000) throw new BadRequestException('Academic history exceeds this report limit');
    return {
      students,
      studentId,
      records,
      transcripts: academicTranscripts([...masters, ...records]),
      opportunities: opportunities.filter((row: any) => row.data.deadline >= institutionDay()),
      sessions,
    };
  }
  async apply(user: Actor, opportunityId: string) {
    if (user.role !== 'STUDENT')
      throw new ForbiddenException('Students apply for their own placements');
    const studentId = (await this.studentIds(user))[0];
    if (!studentId) throw new ForbiddenException('Student account is not linked');
    return this.transaction(async (tx) => {
      const opportunity = await this.record(tx, this.tenant(user), 'opportunities', opportunityId);
      await this.definition(user, 'placement-applications', tx);
      await this.placementEligible(tx, user, studentId, opportunity);
      await this.duplicate(
        tx,
        this.tenant(user),
        'placement-applications',
        { opportunityId },
        studentId
      );
      const row = await tx.institutionRecord.create({
        data: {
          tenantId: this.tenant(user),
          kind: 'placement-applications',
          name: opportunity.name,
          code: 'APP-' + randomUUID(),
          studentId,
          status: 'ACTIVE',
          createdBy: user.userId,
          data: { studentId, opportunityId, stage: 'APPLIED' },
        },
      });
      await this.audit(tx, user, 'INSTITUTION_PLACEMENT_APPLIED', row.id);
      return row;
    });
  }
  async report(user: Actor) {
    const tenantId = this.tenant(user);
    if (!this.manager(user))
      throw new ForbiddenException('Institution MIS is available to administrators');
    const rows = await this.db.institutionRecord.findMany({ where: { tenantId }, take: 100001 });
    if (rows.length > 100000)
      throw new BadRequestException(
        'Report exceeds 100,000 records; archive completed periods before generating it'
      );
    const active = rows.filter((row: any) => row.status === 'ACTIVE');
    const transcripts = academicTranscripts(rows),
      attendance = active.filter((row: any) => row.kind === 'session-attendance'),
      internships = rows.filter(
        (row: any) => row.kind === 'internships' && row.status !== 'CANCELLED'
      );
    const students = await this.db.student.findMany({
      where: { tenantId, id: { in: [...new Set(transcripts.map((row) => row.studentId))] } },
      select: { id: true, firstName: true, lastName: true, admissionNumber: true },
    });
    const studentNames = new Map(
      students.map((row: any) => [
        row.id,
        row.firstName + ' ' + row.lastName + ' · ' + row.admissionNumber,
      ])
    );
    return {
      generatedAt: new Date().toISOString(),
      counts: Object.keys(institutionResources).map((kind) => ({
        kind,
        title: institutionResources[kind].title,
        draft: rows.filter((row: any) => row.kind === kind && row.status === 'DRAFT').length,
        active: active.filter((row: any) => row.kind === kind).length,
        completed: rows.filter((row: any) => row.kind === kind && row.status === 'COMPLETED')
          .length,
      })),
      transcripts: transcripts.map((row) => ({
        ...row,
        studentName: studentNames.get(row.studentId) || row.studentId,
      })),
      attendance: {
        recorded: attendance.length,
        present: attendance.filter((row: any) => ['PRESENT', 'LATE'].includes(row.data.attendance))
          .length,
        absent: attendance.filter((row: any) => row.data.attendance === 'ABSENT').length,
        excused: attendance.filter((row: any) => row.data.attendance === 'EXCUSED').length,
      },
      hostel: {
        beds: active
          .filter((row: any) => row.kind === 'hostel-rooms')
          .reduce((total: number, row: any) => total + row.data.capacity, 0),
        occupied: active.filter((row: any) => row.kind === 'hostel-allocations').length,
      },
      training: {
        students: new Set(internships.map((row: any) => row.studentId)).size,
        requiredHours: internships.reduce(
          (total: number, row: any) => total + row.data.requiredHours,
          0
        ),
        completedHours: internships.reduce(
          (total: number, row: any) => total + row.data.completedHours,
          0
        ),
      },
      placement: {
        applications: active.filter((row: any) => row.kind === 'placement-applications').length,
        offers: active.filter(
          (row: any) =>
            row.kind === 'placement-applications' &&
            ['OFFERED', 'ACCEPTED', 'JOINED'].includes(row.data.stage)
        ).length,
        joined: active.filter(
          (row: any) => row.kind === 'placement-applications' && row.data.stage === 'JOINED'
        ).length,
      },
    };
  }
}
