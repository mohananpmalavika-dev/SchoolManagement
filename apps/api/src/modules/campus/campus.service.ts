import { randomUUID } from 'node:crypto';

import { campusDefinitions, campusManagers, type CampusDefinition, type CampusField } from '@krypton/types';
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { defaultAccounts, minor, postJournal } from '../finance/finance-posting';
import { institutionDay } from '../institutions/institution.rules';

export function campusFields(fields: CampusField[], input: any) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(key => !fields.some(field => field.key === key))) throw new BadRequestException('Unknown record fields');
  const clean: any = {};
  for (const field of fields) {
    const value = input[field.key];
    if (value === undefined || value === null || value === '') { if (!field.optional) throw new BadRequestException(field.label + ' is required'); continue; }
    if (field.type === 'number') {
      if (!Number.isSafeInteger(value) || value < field.min! || value > field.max!) throw new BadRequestException('Review ' + field.label);
      clean[field.key] = value; continue;
    }
    if (typeof value !== 'string' || !value.trim() || value.length > (field.type === 'textarea' ? 2000 : 200)) throw new BadRequestException('Review ' + field.label);
    const text = value.trim();
    if (field.options && !field.options.includes(text)) throw new BadRequestException('Choose a valid ' + field.label);
    if (field.type === 'date' && (!/^\d{4}-\d{2}-\d{2}$/.test(text) || !Number.isFinite(Date.parse(text)) || new Date(text).toISOString().slice(0, 10) !== text)) throw new BadRequestException('Use a valid YYYY-MM-DD for ' + field.label);
    if (field.type === 'datetime-local' && (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}.*(Z|[+-]\d\d:\d\d)$/.test(text) || !Number.isFinite(Date.parse(text)) || new Date(text.slice(0, 10)).toISOString().slice(0, 10) !== text.slice(0, 10))) throw new BadRequestException('Use a valid time with a timezone for ' + field.label);
    if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) throw new BadRequestException('Enter a valid email');
    clean[field.key] = text;
  }
  return clean;
}
const recordRefStates: Record<string, string[]> = { 'clinic-visits': ['OPEN'], alumni: ['ACTIVE'], 'alumni-events': ['OPEN'], 'meal-plans': ['ACTIVE'], 'meal-enrolments': ['ACTIVE'] };
@Injectable()
export class CampusService {
  constructor(private prisma: PrismaService, private tenants: TenantService) {}
  private tenant(user: any) {
    const id = this.tenants.requireTenantContext();
    if (!user?.userId || user.tenantId !== id) throw new ForbiddenException('A matching school workspace is required');
    return id;
  }
  private definition(kind: string): CampusDefinition {
    if (!Object.prototype.hasOwnProperty.call(campusDefinitions, kind)) throw new NotFoundException('Campus facility not found'); return campusDefinitions[kind];
  }
  private access(user: any, kind: string, write = false) {
    this.tenant(user); const config = this.definition(kind);
    if (!(write ? config.writers : config.readers).includes(user.role) && !(config.personal && !write && ['STUDENT', 'PARENT'].includes(user.role))) throw new ForbiddenException('This role cannot access this campus facility');
    return config;
  }
  private async ownIds(user: any, db: any): Promise<string[]> {
    const tenantId = this.tenant(user);
    if (user.role === 'STUDENT') { const student = await db.student.findFirst({ where: { tenantId, userId: user.userId, deletedAt: null }, select: { id: true } }); return student ? [student.id] : []; }
    if (user.role === 'PARENT') { const links = await db.guardianStudentLink.findMany({ where: { guardian: { tenantId, userId: user.userId }, student: { tenantId, deletedAt: null } }, select: { studentId: true } }); return [...new Set(links.map((row: any) => row.studentId))] as string[]; }
    return [];
  }
  private async write<T>(user: any, run: (tx: any, tenantId: string) => Promise<T>): Promise<T> {
    const tenantId = this.tenant(user);
    try { return await this.prisma.$transaction(async tx => {
      // Same lock order as inventory imports, HR and finance postings.
      await tx.tenant.update({ where: { id: tenantId }, data: { updatedAt: new Date() } }); return run(tx, tenantId);
    }, { isolationLevel: 'Serializable', timeout: 30000, maxWait: 10000 }); }
    catch (error: any) { if (['P2002', 'P2034'].includes(error.code)) throw new ConflictException('A duplicate or concurrent update was detected. Refresh before retrying.'); throw error; }
  }
  private audit(tx: any, user: any, action: string, id: string) { return tx.auditLog.create({ data: { tenantId: this.tenant(user), userId: user.userId, entityType: 'CampusRecord', entityId: id, action: 'CAMPUS_' + action.toUpperCase() } }); }
  async capabilities(user: any) {
    this.tenant(user);
    return { canImport: campusManagers.includes(user.role), kinds: Object.entries(campusDefinitions).filter(([, c]) => c.readers.includes(user.role) || c.personal && ['STUDENT', 'PARENT'].includes(user.role)).map(([kind, c]) => ({ kind, area: c.area, canWrite: c.writers.includes(user.role) || kind === 'gate-passes' && user.role === 'PARENT' })) };
  }
  async list(user: any, kind: string, query: any = {}) {
    this.access(user, kind); const tenantId = this.tenant(user); const where: any = { tenantId, kind };
    if (['STUDENT', 'PARENT'].includes(user.role)) { where.studentId = { in: await this.ownIds(user, this.prisma) }; if (kind !== 'gate-passes') where.status = { notIn: ['DRAFT', 'CANCELLED'] }; }
    if (query.studentId) {
      if (['STUDENT', 'PARENT'].includes(user.role) && !(await this.ownIds(user, this.prisma)).includes(query.studentId)) throw new ForbiddenException('This student is not linked to your account');
      where.AND = [{ studentId: query.studentId }];
    }
    const search = String(query.search || '').trim().slice(0, 100);
    if (search) where.OR = [{ name: { contains: search, mode: 'insensitive' } }, { code: { contains: search, mode: 'insensitive' } }];
    if (query.cursor) where.id = { lt: String(query.cursor) };
    const rows = await this.prisma.campusRecord.findMany({ where, orderBy: { id: 'desc' }, take: 51 });
    return { records: rows.slice(0, 50).map(row => this.present(user, row)), nextCursor: rows.length > 50 ? rows[49].id : null };
  }
  private present(user: any, row: any) {
    const config = this.definition(row.kind);
    return { ...row, canEdit: row.status === 'DRAFT' && config.writers.includes(user.role), actions: config.writers.includes(user.role) ? Object.entries(config.actions).filter(([key, action]) => action.from.includes(row.status) && (!action.managers || campusManagers.includes(user.role)) && !(row.kind === 'purchases' && key === 'approve' && row.createdBy === user.userId)).map(([key]) => key) : [] };
  }
  async get(user: any, kind: string, id: string, db: any = this.prisma) {
    this.access(user, kind);
    const row = await db.campusRecord.findFirst({ where: { id, tenantId: this.tenant(user), kind } });
    if (!row) throw new NotFoundException('Campus record not found');
    if (['STUDENT', 'PARENT'].includes(user.role) && (!(await this.ownIds(user, db)).includes(row.studentId) || kind !== 'gate-passes' && ['DRAFT', 'CANCELLED'].includes(row.status))) throw new NotFoundException('Campus record not found');
    return row;
  }
  async details(user: any, kind: string, id: string) {
    const row = await this.get(user, kind, id);
    const children = await this.prisma.campusRecord.findMany({ where: { tenantId: this.tenant(user), parentId: id, kind: { in: ['receipts', 'goods-receipts'] } }, orderBy: { createdAt: 'asc' }, take: 1000 });
    return { record: this.present(user, row), children };
  }
  async choices(user: any, kind: string, source: string, search = '', studentId?: string) {
    // Choice lists belong to record creation. Read-only family access must not
    // expose other students' linked records through an unfiltered selector.
    const parentRequest = kind === 'gate-passes' && user.role === 'PARENT';
    const config = this.access(user, kind, !parentRequest);
    if (!config.fields.some(field => field.ref === source)) throw new BadRequestException('Invalid choice source');
    const tenantId = this.tenant(user), db: any = this.prisma, term = String(search).slice(0, 100), personal = ['PARENT', 'STUDENT'].includes(user.role);
    if (personal && studentId && !(await this.ownIds(user, db)).includes(studentId)) throw new ForbiddenException('Select your linked student');
    if (['students', 'graduates'].includes(source)) {
      const students = await db.student.findMany({ where: { tenantId, deletedAt: null, ...(source === 'graduates' ? { status: 'GRADUATED' } : { status: 'ACTIVE' }), ...(personal ? { id: { in: await this.ownIds(user, db) } } : {}), ...(term ? { OR: ['firstName', 'lastName', 'admissionNumber'].map(key => ({ [key]: { contains: term, mode: 'insensitive' } })) } : {}) }, select: { id: true, firstName: true, lastName: true, admissionNumber: true }, orderBy: { firstName: 'asc' }, take: 50 });
      return students.map((s: any) => ({ id: s.id, name: s.firstName + ' ' + s.lastName + ' · ' + s.admissionNumber }));
    }
    if (source === 'guardians') {
      if (!studentId) return [];
      const links = await db.guardianStudentLink.findMany({ where: { studentId, student: { tenantId, deletedAt: null, status: 'ACTIVE' }, guardian: { tenantId, ...(term ? { OR: [{ firstName: { contains: term, mode: 'insensitive' } }, { lastName: { contains: term, mode: 'insensitive' } }] } : {}) }, canPickup: true }, include: { guardian: true }, take: 50 });
      return links.map((row: any) => ({ id: row.guardianId, name: row.guardian.firstName + ' ' + row.guardian.lastName }));
    }
    if (source === 'staff') return (await db.staff.findMany({ where: { tenantId, status: 'ACTIVE', ...(term ? { OR: [{ firstName: { contains: term, mode: 'insensitive' } }, { lastName: { contains: term, mode: 'insensitive' } }] } : {}) }, take: 50 })).map((s: any) => ({ id: s.id, name: s.firstName + ' ' + s.lastName + ' · ' + s.staffNumber }));
    if (source === 'inventory') return (await db.inventoryItem.findMany({ where: { tenantId, ...(term ? { name: { contains: term, mode: 'insensitive' } } : {}) }, take: 50 })).map((item: any) => ({ id: item.id, name: item.name + ' · stock ' + item.quantity }));
    const rows = await db.campusRecord.findMany({ where: { tenantId, kind: source, status: { in: recordRefStates[source] || [] }, ...(studentId && ['clinic-visits', 'meal-enrolments'].includes(source) ? { studentId } : {}), ...(term ? { OR: [{ name: { contains: term, mode: 'insensitive' } }, { code: { contains: term, mode: 'insensitive' } }] } : {}) }, take: 50 });
    return rows.map((r: any) => ({ id: r.id, name: r.name + ' · ' + r.code }));
  }
  private async references(tx: any, tenantId: string, kind: string, data: any) {
    const config = this.definition(kind), labels: any = {};
    for (const field of config.fields.filter(f => f.ref && data[f.key])) {
      let row: any;
      if (['students', 'graduates'].includes(field.ref!)) row = await tx.student.findFirst({ where: { tenantId, id: data[field.key], deletedAt: null, status: field.ref === 'graduates' ? 'GRADUATED' : 'ACTIVE' } });
      else if (field.ref === 'guardians') row = (await tx.guardianStudentLink.findFirst({ where: { guardianId: data[field.key], studentId: data.studentId, guardian: { tenantId }, student: { tenantId, deletedAt: null }, canPickup: true }, include: { guardian: true } }))?.guardian;
      else if (field.ref === 'staff') row = await tx.staff.findFirst({ where: { id: data[field.key], tenantId, status: 'ACTIVE' } });
      else if (field.ref === 'inventory') row = await tx.inventoryItem.findFirst({ where: { id: data[field.key], tenantId } });
      else row = await tx.campusRecord.findFirst({ where: { tenantId, id: data[field.key], kind: field.ref, status: { in: recordRefStates[field.ref!] || [] }, ...(data.studentId && ['clinic-visits', 'meal-enrolments'].includes(field.ref!) ? { studentId: data.studentId } : {}) } });
      if (!row) throw new BadRequestException('Select an available ' + field.label + ' in this school');
      if (kind === 'medicines' && field.ref === 'clinic-visits' && Date.parse(data.administeredAt) < Date.parse(row.data.occurredAt)) throw new BadRequestException('Administration time cannot be before the clinic visit');
      labels[field.key] = row.name || row.firstName + ' ' + row.lastName;
    }
    return labels;
  }
  private dates(kind: string, data: any) {
    if (kind === 'purchases') minor(data.quantity * data.unitPrice);
    for (const field of this.definition(kind).fields.filter(f => f.type === 'datetime-local')) if (Date.parse(data[field.key]) > Date.now()) throw new BadRequestException(field.label + ' cannot be in the future');
    if (data.startsOn && data.endsOn && data.startsOn > data.endsOn) throw new BadRequestException('The end date must be on or after the start date');
    if (kind === 'vaccinations' && (data.administeredOn > institutionDay() || data.nextDueOn && data.nextDueOn <= data.administeredOn)) throw new BadRequestException('Review vaccination and next-review dates');
    if (kind === 'meal-consumption' && data.servedOn > institutionDay()) throw new BadRequestException('Record consumption on or before today');
    if (kind === 'health-incidents' && data.followUpOn < institutionDay(new Date(data.occurredAt))) throw new BadRequestException('Follow-up cannot be due before the incident date');
    if (kind === 'visitors' && data.identityLast4 && !/^[A-Za-z0-9]{4}$/.test(data.identityLast4)) throw new BadRequestException('Use exactly four verified identity characters');
    if (['visitors', 'alumni'].includes(kind) && data.phone && !/^\+?[0-9 ()-]{7,20}$/.test(data.phone)) throw new BadRequestException('Enter a valid contact phone');
  }
  async save(user: any, kind: string, input: any, id?: string) {
    const parentRequest = kind === 'gate-passes' && user.role === 'PARENT';
    if (!parentRequest) this.access(user, kind, true); else this.access(user, kind);
    if (!input || typeof input.name !== 'string' || !input.name.trim() || input.name.length > 120 || input.code && !/^[A-Za-z0-9/_-]{1,80}$/.test(input.code)) throw new BadRequestException('Enter a record title and a valid optional reference');
    const data = campusFields(this.definition(kind).fields, input.data); this.dates(kind, data);
    return this.write(user, async (tx, tenantId) => {
      if (parentRequest && (!(await this.ownIds(user, tx)).includes(data.studentId) || id)) throw new ForbiddenException('Families can request a new pass for their linked child');
      const previous = id ? await this.get(user, kind, id, tx) : null;
      if (previous && (previous.status !== 'DRAFT' || previous.version !== input.version)) throw new ConflictException('Only the current draft can be edited');
      const labels = await this.references(tx, tenantId, kind, data);
      const code = input.code || previous?.code || kind.toUpperCase().slice(0, 8) + '-' + randomUUID().toUpperCase();
      const saved = { name: input.name.trim(), code, studentId: data.studentId || null, data: { ...data, labels, history: previous?.data.history || [] } };
      const row = previous ? await tx.campusRecord.update({ where: { id, tenantId, version: input.version }, data: { ...saved, version: { increment: 1 } } }) : await tx.campusRecord.create({ data: { ...saved, tenantId, kind, createdBy: user.userId } });
      await this.audit(tx, user, previous ? 'DRAFT_UPDATED' : 'DRAFT_CREATED', row.id); return this.present(user, row);
    });
  }
  private async sameRecord(tx: any, tenantId: string, kind: string, id: string) { const row = await tx.campusRecord.findFirst({ where: { tenantId, kind, id } }); if (!row) throw new BadRequestException('Referenced record is unavailable'); return row; }
  async action(user: any, kind: string, id: string, action: string, version: number, input: any = {}, idempotencyKey?: string) {
    const config = this.access(user, kind, true), rule = Object.prototype.hasOwnProperty.call(config.actions, action) ? config.actions[action] : undefined;
    if (!rule || rule.managers && !campusManagers.includes(user.role)) throw new ForbiddenException('This action is not available to your role');
    const fields = campusFields(rule.fields || [], input);
    if (!Number.isSafeInteger(version) || version < 1) throw new BadRequestException('A current record version is required');
    if (['collect', 'receive'].includes(action) && !/^[0-9a-f-]{36}$/i.test(idempotencyKey || '')) throw new BadRequestException('A payment / receipt retry key is required');
    return this.write(user, async (tx, tenantId) => {
      const row = await this.get(user, kind, id, tx), data = structuredClone(row.data);
      if (['collect', 'receive'].includes(action)) {
        const retry = await tx.campusRecord.findFirst({ where: { tenantId, kind: action === 'collect' ? 'receipts' : 'goods-receipts', code: idempotencyKey } });
        if (retry) {
          const expected = action === 'receive' ? fields : kind === 'donations' ? { amount: data.amount, paymentMethod: data.paymentMethod, paymentReference: data.paymentReference || '' } : { ...fields, paymentReference: fields.paymentReference || '' };
          if (retry.parentId !== id || JSON.stringify(retry.data.request) !== JSON.stringify(expected)) throw new ConflictException('Retry key was already used for different receipt details');
          return this.present(user, row);
        }
      }
      if (row.version !== version || !rule.from.includes(row.status)) throw new ConflictException('This record changed or the action is already complete. Refresh it.');
      // References are checked again when evidence is confirmed, not only when a draft is saved.
      if (!['cancel', 'withdraw', 'retire', 'end', 'close', 'followup', 'resolve', 'returned', 'exit', 'collect'].includes(action) || kind === 'donations' && action === 'collect') await this.references(tx, tenantId, kind, data);
      let status = rule.to, dedupeKey: string | undefined, parentId: string | undefined;
      const now = new Date(), today = institutionDay(now);
      if (kind === 'visitors' || kind === 'gate-passes') {
        if (['approve', 'enter', 'release'].includes(action) && data.visitOn < today) throw new BadRequestException('The visit / exit date has expired');
        if (['enter', 'release'].includes(action) && data.visitOn !== today) throw new BadRequestException('Entry or exit must be recorded on the approved date');
        if (action === 'release' && !/^[A-Za-z0-9]{4}$/.test(fields.identityLast4)) throw new BadRequestException('Enter exactly four identity characters after verification');
        if (kind === 'gate-passes' && action === 'release') {
          const care = await tx.preschoolDayRecord.findFirst({ where: { tenantId, studentId: row.studentId, date: new Date(today) } });
          if (care?.checkInAt && (!care.checkOutAt || care.pickupGuardianId !== data.guardianId || !care.pickupVerificationMethod)) throw new BadRequestException('Complete preschool safe pickup with this guardian before recording the gate exit');
          if (care?.checkInAt) { data.preschoolCheckoutId = care.id; data.preschoolCheckout = { id: care.id, checkOutAt: new Date(care.checkOutAt).toISOString(), guardianId: care.pickupGuardianId, verificationMethod: care.pickupVerificationMethod }; }
        }
        if (action === 'enter' || action === 'release') data.enteredAt = now.toISOString();
        if (['exit', 'returned', 'close'].includes(action)) data.exitedAt = now.toISOString();
      }
      if (kind === 'medicines' && action === 'administer') { parentId = data.visitId; this.dates(kind, data); }
      if (kind === 'vaccinations' && action === 'verify') { this.dates(kind, data); dedupeKey = [row.studentId, data.vaccine.toLowerCase(), data.dose.toLowerCase(), data.administeredOn].join(':'); }
      if (kind === 'purchases') {
        if (action === 'approve' && row.createdBy === user.userId) throw new ForbiddenException('A different school administrator must approve this purchase');
        if (action === 'order') {
          minor(data.quantity * data.unitPrice); data.orderNumber = fields.orderReference;
          if (await tx.campusRecord.findFirst({ where: { tenantId, kind, dedupeKey: fields.orderReference, id: { not: id } } })) throw new ConflictException('Purchase order number already exists');
          dedupeKey = fields.orderReference; data.orderedAt = now.toISOString(); data.orderTotal = data.quantity * data.unitPrice;
        }
        if (action === 'cancel' && data.receivedQuantity) throw new BadRequestException('An order with goods receipts cannot be cancelled');
        if (action === 'receive') {
          const received = (data.receivedQuantity || 0) + fields.receivedQuantity;
          if (received > data.quantity) throw new BadRequestException('Goods receipt exceeds the remaining order quantity');
          const item = await tx.inventoryItem.findFirst({ where: { id: data.inventoryItemId, tenantId } });
          if (!item || !Number.isSafeInteger(item.quantity + fields.receivedQuantity) || item.quantity + fields.receivedQuantity > 2147483647) throw new BadRequestException('Inventory item is unavailable or stock limit is exceeded');
          await tx.inventoryItem.update({ where: { id: item.id, tenantId }, data: { quantity: { increment: fields.receivedQuantity } } });
          await tx.campusRecord.create({ data: { tenantId, kind: 'goods-receipts', code: idempotencyKey, name: 'Goods receipt ' + fields.deliveryReference, status: 'COMPLETED', parentId: id, dedupeKey: id + ':' + fields.deliveryReference, createdBy: user.userId, data: { request: fields, inventoryItemId: item.id, itemName: item.name, quantity: fields.receivedQuantity, unitPrice: data.unitPrice, amount: fields.receivedQuantity * data.unitPrice, receivedAt: now.toISOString(), orderNumber: data.orderNumber } } });
          data.receivedQuantity = received; status = received === data.quantity ? 'COMPLETED' : 'PART_RECEIVED';
        }
      }
      if (kind === 'alumni' && action === 'activate') {
        if (data.contactConsent !== 'YES') throw new BadRequestException('Recorded directory and engagement consent is required');
        if (data.graduationYear > Number(today.slice(0, 4))) throw new BadRequestException('Graduation year cannot be in the future');
        dedupeKey = row.studentId;
      }
      if (kind === 'alumni' && ['update', 'renew'].includes(action)) { Object.assign(data, fields, { contactConsent: 'YES' }); this.dates(kind, data); }
      if (kind === 'alumni-engagement' && action === 'register') {
        const alumni = await this.sameRecord(tx, tenantId, 'alumni', data.alumniId);
        if (alumni.status !== 'ACTIVE' || alumni.data.contactConsent !== 'YES') throw new BadRequestException('Alumni contact consent is no longer active');
        if (data.engagementType === 'REUNION' && !data.eventId) throw new BadRequestException('Choose a saved reunion event');
        if (data.eventId) {
          const event = await this.sameRecord(tx, tenantId, 'alumni-events', data.eventId);
          const registrations = await tx.campusRecord.count({ where: { tenantId, kind, status: { in: ['REGISTERED', 'COMPLETED'] }, data: { path: ['eventId'], equals: event.id } } });
          if (event.status !== 'OPEN' || registrations >= event.data.capacity) throw new ConflictException('Event is closed or has reached its capacity');
          if (data.activityOn !== event.data.eventOn) throw new BadRequestException('Activity date must match the reunion date');
          dedupeKey = data.alumniId + ':' + data.eventId;
        }
      }
      if (kind === 'alumni-engagement' && action === 'attend' && data.activityOn > today) throw new BadRequestException('Record participation on or after the activity date');
      if (kind === 'meal-enrolments' && action === 'activate') {
        const plan = await this.sameRecord(tx, tenantId, 'meal-plans', data.planId);
        if (data.startsOn < plan.data.startsOn || data.endsOn > plan.data.endsOn) throw new BadRequestException('Enrolment dates must fall within the meal plan dates');
        const overlaps = await tx.campusRecord.findMany({ where: { tenantId, kind, studentId: row.studentId, status: 'ACTIVE' }, take: 20001 });
        if (overlaps.length > 20000) throw new BadRequestException('Meal enrolment history exceeds the review limit');
        if (overlaps.some((r: any) => r.data.mealSlot === plan.data.mealSlot && r.data.startsOn <= data.endsOn && r.data.endsOn >= data.startsOn)) throw new ConflictException('This student already has an overlapping enrolment for this meal slot');
        data.mealSlot = plan.data.mealSlot; data.planName = plan.name;
      }
      if (kind === 'meal-consumption' && action === 'confirm') {
        const enrolment = await this.sameRecord(tx, tenantId, 'meal-enrolments', data.enrolmentId), plan = await this.sameRecord(tx, tenantId, 'meal-plans', enrolment.data.planId);
        if (enrolment.status !== 'ACTIVE' || plan.status !== 'ACTIVE' || data.servedOn < enrolment.data.startsOn || data.servedOn > enrolment.data.endsOn) throw new BadRequestException('No active meal enrolment for this date');
        if (data.attendance === 'ABSENT' ? data.servings !== 0 : data.servings < 1) throw new BadRequestException('Absent meals need zero servings; present meals need at least one');
        this.dates(kind, data); data.mealSlot = plan.data.mealSlot; data.planName = plan.name; data.unitPrice = plan.data.unitPrice; data.amount = data.servings * data.unitPrice;
        dedupeKey = row.studentId + ':' + data.servedOn + ':' + data.mealSlot; parentId = enrolment.id;
      }
      if (kind === 'mess-bills' && action === 'issue') {
        if (data.endsOn > today) throw new BadRequestException('Bill only completed meal dates');
        const all = await tx.campusRecord.findMany({ where: { tenantId, kind: 'meal-consumption', studentId: row.studentId, status: 'COMPLETED' }, take: 20001 });
        if (all.length > 20000) throw new BadRequestException('Consumption history exceeds the bill review limit');
        const meals = all.filter((meal: any) => !meal.data.billId && meal.data.servedOn >= data.startsOn && meal.data.servedOn <= data.endsOn);
        if (!meals.length) throw new BadRequestException('No unbilled saved consumption exists in this period');
        data.lines = meals.map((meal: any) => ({ id: meal.id, servedOn: meal.data.servedOn, mealSlot: meal.data.mealSlot, attendance: meal.data.attendance, servings: meal.data.servings, unitPrice: meal.data.unitPrice, amount: meal.data.amount, planName: meal.data.planName }));
        data.amount = meals.reduce((sum: number, meal: any) => sum + meal.data.amount, 0); minor(data.amount, true); data.paidAmount = 0;
        data.issuedAt = now.toISOString();
        for (const meal of meals) await tx.campusRecord.update({ where: { id: meal.id, tenantId, version: meal.version }, data: { data: { ...meal.data, billId: id }, version: { increment: 1 } } });
        if (data.amount) {
          const accounts = await defaultAccounts(tx, tenantId), income = await this.income(tx, tenantId, '4030', 'Mess and canteen income');
          await postJournal(tx, tenantId, { source: 'MESS_BILL', sourceId: id, reference: row.code, description: 'Consumption-based mess bill', postingDate: now, createdBy: user.userId, lines: [{ accountId: accounts['1100'], debit: data.amount, credit: 0 }, { accountId: income.id, debit: 0, credit: data.amount }] });
        } else status = 'PAID';
      }
      if (action === 'collect' && ['mess-bills', 'donations'].includes(kind)) {
        const request = kind === 'donations' ? { amount: data.amount, paymentMethod: data.paymentMethod, paymentReference: data.paymentReference || '' } : { ...fields, paymentReference: fields.paymentReference || '' };
        minor(request.amount);
        if (request.paymentMethod !== 'CASH' && !request.paymentReference.trim()) throw new BadRequestException('Enter the confirmed UPI / bank payment reference');
        if (kind === 'mess-bills' && request.amount > data.amount - (data.paidAmount || 0)) throw new BadRequestException('Collection exceeds the outstanding mess bill');
        const receipt = await tx.campusRecord.create({ data: { tenantId, kind: 'receipts', code: idempotencyKey, name: (kind === 'donations' ? 'Donation' : 'Mess payment') + ' receipt', status: 'COMPLETED', parentId: id, studentId: row.studentId, createdBy: user.userId, dedupeKey: request.paymentMethod !== 'CASH' ? request.paymentMethod + ':' + request.paymentReference : null, data: { request, ...request, receiptNumber: 'CR-' + idempotencyKey!.toUpperCase(), parentCode: row.code, payerName: kind === 'donations' ? data.labels.alumniId : data.labels.studentId, receivedAt: now.toISOString(), receivedBy: user.userId } } });
        const accounts = await defaultAccounts(tx, tenantId), credit = kind === 'mess-bills' ? accounts['1100'] : (await this.income(tx, tenantId, '4020', 'Alumni donations')).id;
        await postJournal(tx, tenantId, { source: 'CAMPUS_RECEIPT', sourceId: receipt.id, reference: receipt.data.receiptNumber, description: receipt.name, postingDate: now, createdBy: user.userId, lines: [{ accountId: accounts[request.paymentMethod === 'CASH' ? '1000' : '1010'], debit: request.amount, credit: 0 }, { accountId: credit, debit: 0, credit: request.amount }] });
        data.paidAmount = (data.paidAmount || 0) + request.amount; data.lastReceiptNumber = receipt.data.receiptNumber;
        if (kind === 'mess-bills') status = data.paidAmount === data.amount ? 'PAID' : 'PART_PAID';
      }
      // Keep an append-only decision trail inside the saved record snapshot.
      data.history = [...(data.history || []), { action, from: row.status, to: status, actorId: user.userId, at: now.toISOString(), details: fields }];
      if (kind === 'clinic-visits' && action === 'close') Object.assign(data, fields);
      if (kind === 'alumni' && action === 'withdraw') data.contactConsent = 'NO';
      const result = await tx.campusRecord.update({ where: { id, tenantId, version }, data: { status, data, ...(dedupeKey ? { dedupeKey } : {}), ...(kind === 'alumni-engagement' && action === 'cancel' ? { dedupeKey: null } : {}), ...(parentId ? { parentId } : {}), version: { increment: 1 } } });
      await this.audit(tx, user, kind + '_' + action, id); return this.present(user, result);
    });
  }
  private income(tx: any, tenantId: string, code: string, name: string) { return tx.financeAccount.upsert({ where: { tenantId_code: { tenantId, code } }, create: { tenantId, code, name, type: 'INCOME' }, update: {} }); }
}
