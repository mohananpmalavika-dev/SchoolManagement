import { directoryImportColumns, campusManagers } from '@krypton/types';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';

import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { CreateGuardianDto } from '../guardians/dto/create-guardian.dto';
import { institutionDay } from '../institutions/institution.rules';
import { CreateStaffDto } from '../staff/dto/create-staff.dto';
import { CreateStudentDto } from '../students/dto/create-student.dto';
import { recordEnrollment } from '../students/student-enrollment';

import { csvCell, readImportFile } from './import-file';

const phoneKey = (value: string) => String(value || '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
const relations = ['MOTHER', 'FATHER', 'GUARDIAN', 'GRANDPARENT', 'SIBLING', 'AUNT', 'UNCLE', 'OTHER'];
const messages = (errors: ValidationError[]): string[] => errors.flatMap(error => [...Object.values(error.constraints || {}), ...messages(error.children || [])]);
type ImportRow = { row: number; values: Record<string, string>; errors: string[]; state: string; data?: any; targetId?: string };
@Injectable()
export class DirectoryImportService {
  constructor(private prisma: PrismaService, private tenants: TenantService) {}
  private tenant(user: any) {
    const tenantId = this.tenants.requireTenantContext();
    if (!user?.userId || user.tenantId !== tenantId || !campusManagers.includes(user.role)) throw new ForbiddenException('School administrators manage directory imports');
    return tenantId;
  }
  private async write<T>(user: any, run: (tx: any, tenantId: string) => Promise<T>): Promise<T> {
    const tenantId = this.tenant(user);
    try { return await this.prisma.$transaction(async tx => {
      await tx.tenant.update({ where: { id: tenantId }, data: { updatedAt: new Date() } });
      return run(tx, tenantId);
    }, { isolationLevel: 'Serializable', timeout: 60000, maxWait: 10000 }); }
    catch (error: any) { if (['P2002', 'P2034'].includes(error.code)) throw new ConflictException('Directory changed during import. Refresh the preview and retry.'); throw error; }
  }
  private summary(rows: ImportRow[]) { return { total: rows.length, ready: rows.filter(row => row.state === 'READY').length, skipped: rows.filter(row => row.state === 'SKIP').length, errors: rows.filter(row => row.errors.length).length, imported: rows.filter(row => row.state === 'IMPORTED').length }; }
  private async validateRows(tx: any, tenantId: string, kind: string, input: { row: number; values: Record<string, string> }[], mode: string): Promise<ImportRow[]> {
    const [students, guardians, staff, classes, streams]: any[][] = await Promise.all([
      tx.student.findMany({ where: { tenantId }, take: 20001 }), tx.guardian.findMany({ where: { tenantId }, take: 20001 }), tx.staff.findMany({ where: { tenantId }, take: 20001 }),
      tx.class.findMany({ where: { tenantId }, include: { school: { select: { name: true } } }, take: 20001 }), tx.stream.findMany({ where: { tenantId }, take: 20001 }),
    ]);
    if ([students, guardians, staff, classes, streams].some(rows => rows.length > 20000)) throw new BadRequestException('Directory exceeds this import review limit');
    const seen = new Set<string>(), emailSeen = new Map<string, string>(), guardianNames = new Map<string, string>(), rows: ImportRow[] = [];
    const streamSeats = new Map<string, number>();
    for (const s of students.filter(row => !row.deletedAt && row.status === 'ACTIVE' && row.currentStreamId)) streamSeats.set(s.currentStreamId, (streamSeats.get(s.currentStreamId) || 0) + 1);
    for (const source of input) {
      const v = Object.fromEntries(Object.entries(source.values).map(([key, value]) => [key, String(value).trim()]));
      const row: ImportRow = { row: source.row, values: v, errors: [], state: 'READY' }; rows.push(row);
      let data: any, existing: any, key: string;
      const optional = (keys: string[]) => Object.fromEntries(keys.filter(k => v[k]).map(k => [k, k === 'email' ? v[k].toLowerCase() : v[k]]));
      if (kind === 'students') {
        key = v.admissionNumber?.toUpperCase(); existing = students.find(s => s.admissionNumber === key);
        if (key) v.admissionNumber = key;
        const candidates = v.className ? classes.filter(c => c.name.toLowerCase() === v.className.toLowerCase() && (!v.schoolName || c.school?.name.toLowerCase() === v.schoolName.toLowerCase())) : [];
        if (v.className && candidates.length !== 1) row.errors.push('className / schoolName must identify exactly one saved class');
        if (!v.className && (v.schoolName || v.streamName)) row.errors.push('className is required with schoolName or streamName');
        const classroom = candidates.length === 1 ? candidates[0] : null;
        const sections = v.streamName && classroom ? streams.filter(s => s.classId === classroom.id && s.name.toLowerCase() === v.streamName.toLowerCase()) : [];
        if (v.streamName && sections.length !== 1) row.errors.push('streamName must identify a saved stream in this class');
        const stream = sections.length === 1 ? sections[0] : null;
        const matches = guardians.filter(g => phoneKey(g.phone) === phoneKey(v.guardianPhone));
        if (matches.length > 1) row.errors.push('Guardian phone matches multiple records; resolve the directory first');
        const guardian = matches.length === 1 ? matches[0] : null;
        const guardianKey = phoneKey(v.guardianPhone), guardianName = [guardian?.firstName || v.guardianFirstName, guardian?.lastName || v.guardianLastName].join(' ').toLowerCase();
        if (guardianNames.has(guardianKey) && guardianNames.get(guardianKey) !== guardianName) row.errors.push('Guardian phone has different names in this file');
        if (guardianKey) guardianNames.set(guardianKey, guardianName);
        if (guardian && (v.guardianFirstName && v.guardianFirstName.toLowerCase() !== guardian.firstName.toLowerCase() || v.guardianLastName && v.guardianLastName.toLowerCase() !== guardian.lastName.toLowerCase())) row.errors.push('Guardian name differs from the existing phone match');
        data = { admissionNumber: key, firstName: v.firstName, lastName: v.lastName, dateOfBirth: v.dateOfBirth, gender: v.gender, admissionDate: v.admissionDate, ...optional(['email', 'phone', 'address']), ...(classroom ? { currentClassId: classroom.id } : {}), ...(stream ? { currentStreamId: stream.id } : {}), guardians: [{ ...(guardian ? { guardianId: guardian.id } : {}), firstName: guardian?.firstName || v.guardianFirstName, lastName: guardian?.lastName || v.guardianLastName, phone: '+91' + phoneKey(v.guardianPhone), relationship: v.relationship, isPrimary: true }] };
        row.errors.push(...messages(await validate(plainToInstance(CreateStudentDto, data))));
        for (const k of ['dateOfBirth', 'admissionDate']) if (!this.validDay(v[k]) || v[k] > institutionDay()) row.errors.push(k + ' must be a valid YYYY-MM-DD on or before today');
        if (this.validDay(v.dateOfBirth) && this.validDay(v.admissionDate) && v.dateOfBirth > v.admissionDate) row.errors.push('dateOfBirth must be on or before admissionDate');
        if (stream && !existing && !seen.has(key) && (streamSeats.get(stream.id) || 0) >= stream.capacity) row.errors.push('Selected stream is full');
        if (stream && !existing && !seen.has(key) && !row.errors.length) streamSeats.set(stream.id, (streamSeats.get(stream.id) || 0) + 1);
      } else if (kind === 'guardians') {
        key = phoneKey(v.phone); const matches = guardians.filter(g => phoneKey(g.phone) === key); existing = matches[0];
        if (matches.length > 1) row.errors.push('Phone matches multiple guardians; resolve the directory first');
        data = { firstName: v.firstName, lastName: v.lastName, phone: '+91' + key, ...optional(['email', 'address', 'occupation']) };
        row.errors.push(...messages(await validate(plainToInstance(CreateGuardianDto, data))));
        if (v.studentAdmissionNumber) {
          const student = students.find(s => s.admissionNumber === v.studentAdmissionNumber.toUpperCase() && !s.deletedAt);
          if (!student) row.errors.push('studentAdmissionNumber must identify a saved student in this school');
          if (!relations.includes(v.relationship)) row.errors.push('Choose a valid relationship for the student link');
          data.studentId = student?.id; data.relationship = v.relationship;
        } else if (v.relationship) row.errors.push('studentAdmissionNumber is required for a relationship');
      } else {
        key = v.staffNumber?.toUpperCase(); existing = staff.find(s => s.staffNumber === key);
        if (key) v.staffNumber = key;
        data = { staffNumber: key, firstName: v.firstName, lastName: v.lastName, gender: v.gender, email: v.email?.toLowerCase(), phone: v.phone, department: v.department, position: v.position, employmentType: v.employmentType, hireDate: v.hireDate, isTeacher: v.isTeacher === 'true' };
        if (!['true', 'false'].includes(v.isTeacher)) row.errors.push('isTeacher must be true or false');
        row.errors.push(...messages(await validate(plainToInstance(CreateStaffDto, data))));
        if (!key || key.length > 30 || !/^[A-Z0-9-]+$/.test(key)) row.errors.push('staffNumber must use 1–30 uppercase letters, numbers or hyphens');
        for (const k of ['firstName', 'lastName', 'position']) if (!v[k] || v[k].length > 100) row.errors.push(k + ' is required (maximum 100 characters)');
        if (!this.validDay(v.hireDate)) row.errors.push('hireDate must be a valid YYYY-MM-DD');
        if (!/^(\+?91|0)?[6-9]\d{9}$/.test(v.phone || '')) row.errors.push('Use a valid Indian mobile phone');
        if (staff.some(s => s.email.toLowerCase() === data.email && s.staffNumber !== key) || emailSeen.has(data.email) && emailSeen.get(data.email) !== key) row.errors.push('Email belongs to another staff member or row');
        if (data.email) emailSeen.set(data.email, key);
      }
      const duplicate = !!existing || seen.has(key!);
      if (key!) seen.add(key!);
      if (duplicate) { if (mode === 'SKIP') row.state = 'SKIP'; else row.errors.push('Duplicate ' + (kind === 'students' ? 'admission number' : kind === 'staff' ? 'staff number' : 'guardian phone')); }
      if (row.errors.length) row.state = 'ERROR';
      row.errors = [...new Set(row.errors)]; row.data = data;
    }
    return rows;
  }
  private validDay(value: string) { return /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value; }
  async preview(user: any, kind: string, mode: string, file: any) {
    this.tenant(user);
    if (!['ERROR', 'SKIP'].includes(mode)) throw new BadRequestException('Choose ERROR or SKIP duplicate handling');
    const source = await readImportFile(kind, file);
    return this.write(user, async (tx, tenantId) => {
      const rows = await this.validateRows(tx, tenantId, kind, source, mode);
      return tx.directoryImportBatch.create({ data: { tenantId, kind, filename: String(file.originalname).split(/[\\/]/).pop()!.slice(0, 150), duplicateMode: mode, rows, summary: this.summary(rows), createdBy: user.userId } });
    });
  }
  async list(user: any) { return this.prisma.directoryImportBatch.findMany({ where: { tenantId: this.tenant(user) }, select: { id: true, kind: true, filename: true, status: true, version: true, summary: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 30 }); }
  async get(user: any, id: string, db: any = this.prisma) {
    const batch = await db.directoryImportBatch.findFirst({ where: { id, tenantId: this.tenant(user) } });
    if (!batch) throw new NotFoundException('Import preview not found'); return batch;
  }
  template(user: any, kind: string) {
    this.tenant(user); if (!Object.prototype.hasOwnProperty.call(directoryImportColumns, kind)) throw new BadRequestException('Unknown import type');
    return (directoryImportColumns[kind as keyof typeof directoryImportColumns] as readonly string[]).map(csvCell).join(',') + '\r\n';
  }
  async report(user: any, id: string) {
    const batch = await this.get(user, id); const rows = batch.rows as any as ImportRow[];
    const columns = directoryImportColumns[batch.kind as keyof typeof directoryImportColumns] as readonly string[];
    return [['row', 'status', 'errors', ...columns].map(csvCell).join(','), ...rows.map(row => [row.row, row.state, row.errors.join('; '), ...columns.map(k => row.values[k])].map(csvCell).join(','))].join('\r\n');
  }
  async action(user: any, id: string, action: string, version: number) {
    if (!['commit', 'cancel', 'refresh'].includes(action) || !Number.isSafeInteger(version)) throw new BadRequestException('Invalid import action');
    return this.write(user, async (tx, tenantId) => {
      const batch = await this.get(user, id, tx);
      if (batch.version !== version || batch.status !== 'PREVIEW') throw new ConflictException('This preview changed or was already committed. Reopen it.');
      if (action === 'cancel') return tx.directoryImportBatch.update({ where: { id, tenantId, version }, data: { status: 'CANCELLED', version: { increment: 1 } } });
      const rows = await this.validateRows(tx, tenantId, batch.kind, batch.rows as any, batch.duplicateMode);
      const summary = this.summary(rows);
      if (action === 'commit' && !summary.errors) {
        for (const row of rows.filter(row => row.state === 'READY')) {
          const data = row.data;
          if (batch.kind === 'students') {
            const { guardians, ...fields } = data;
            const student = await tx.student.create({ data: { ...fields, tenantId, dateOfBirth: new Date(fields.dateOfBirth), admissionDate: new Date(fields.admissionDate), status: 'ACTIVE' } });
            await recordEnrollment(tx, tenantId, student);
            const g = guardians[0];
            let guardian = g.guardianId ? await tx.guardian.findFirst({ where: { id: g.guardianId, tenantId } }) : await tx.guardian.findFirst({ where: { tenantId, phone: g.phone } });
            if (!guardian) guardian = await tx.guardian.create({ data: { tenantId, firstName: g.firstName, lastName: g.lastName, phone: g.phone } });
            await tx.guardianStudentLink.create({ data: { studentId: student.id, guardianId: guardian.id, relationship: g.relationship, isPrimary: true, canPickup: true, receiveUpdates: true } });
            row.targetId = student.id;
          } else if (batch.kind === 'guardians') {
            const { studentId, relationship, ...fields } = data;
            const guardian = await tx.guardian.create({ data: { ...fields, tenantId } }); row.targetId = guardian.id;
            if (studentId) await tx.guardianStudentLink.create({ data: { studentId, guardianId: guardian.id, relationship, isPrimary: false, canPickup: true, receiveUpdates: true } });
          } else { const staff = await tx.staff.create({ data: { ...data, tenantId, hireDate: new Date(data.hireDate), status: 'ACTIVE' } }); row.targetId = staff.id; }
          row.state = 'IMPORTED'; delete row.data;
        }
        await tx.auditLog.create({ data: { tenantId, userId: user.userId, action: 'DIRECTORY_IMPORT_COMMITTED', entityType: 'DirectoryImportBatch', entityId: id, changes: this.summary(rows) } });
      }
      return tx.directoryImportBatch.update({ where: { id, tenantId, version }, data: { rows, summary: this.summary(rows), status: action === 'commit' && !summary.errors ? 'COMMITTED' : 'PREVIEW', version: { increment: 1 } } });
    });
  }
}
