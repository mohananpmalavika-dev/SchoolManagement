/// <reference lib="dom" />
/// <reference lib="dom" />
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { resolve } from 'node:path';

import { Controller, Get, Request, INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { Workbook } from 'exceljs';

import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { PaymentCallbackGuard } from '../common/guards/payment-callback.guard';
import { PortalScopeGuard } from '../common/guards/portal-scope.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { SchoolRecordAccessGuard } from '../common/guards/school-record-access.guard';
import { EmailService } from '../common/services/email.service';
import { RedisService } from '../common/services/redis.service';
import { StorageService } from '../common/services/storage.service';
import { EncryptionUtil } from '../common/utils/encryption.util';
import { PrismaService } from '../database/prisma.service';
import { TenantService } from '../database/tenant.service';
import { ActivityFeedController } from '../modules/activity-feed/activity-feed.controller';
import { ActivityFeedService } from '../modules/activity-feed/activity-feed.service';
import { AttendanceController } from '../modules/attendance/attendance.controller';
import { AttendanceService } from '../modules/attendance/attendance.service';
import { QRAttendanceService } from '../modules/attendance/services/qr-attendance.service';
import { PasswordResetService } from '../modules/auth/services/password-reset.service';
import { JwtStrategy } from '../modules/auth/strategies/jwt.strategy';
import { BehaviorController } from '../modules/behavior/behavior.controller';
import { BehaviorService } from '../modules/behavior/behavior.service';
import { BookingsController } from '../modules/bookings/bookings.controller';
import { BookingsService } from '../modules/bookings/bookings.service';
import { CampusController } from '../modules/campus/campus.controller';
import { CampusService } from '../modules/campus/campus.service';
import { DirectoryImportService } from '../modules/campus/directory-import.service';
import { ChatController } from '../modules/chat/chat.controller';
import { ChatService } from '../modules/chat/chat.service';
import { ExaminationsController } from '../modules/examinations/examinations.controller';
import { ExaminationsService } from '../modules/examinations/examinations.service';
import { FeesController } from '../modules/fees/fees.controller';
import { FeesService } from '../modules/fees/fees.service';
import { GuardiansController } from '../modules/guardians/guardians.controller';
import { GuardiansService } from '../modules/guardians/guardians.service';
import { HomeworkController } from '../modules/homework/homework.controller';
import { HomeworkService } from '../modules/homework/homework.service';
import { InstitutionsController } from '../modules/institutions/institutions.controller';
import { InstitutionsService } from '../modules/institutions/institutions.service';
import { LibraryController } from '../modules/library/library.controller';
import { LibraryService , schoolDay } from '../modules/library/library.service';
import { MediaService } from '../modules/media/media.service';
import { AcademicRolloverController } from '../modules/operations/academic-rollover.controller';
import { AcademicRolloverService } from '../modules/operations/academic-rollover.service';
import { AdmissionAccountsService } from '../modules/operations/admission-accounts.service';
import { CheckInController } from '../modules/operations/check-in.controller';
import { CheckInService } from '../modules/operations/check-in.service';
import { OperationsController } from '../modules/operations/operations.controller';
import { OperationsService } from '../modules/operations/operations.service';
import { SavedTransportController } from '../modules/operations/transport.controller';
import { SavedTransportService } from '../modules/operations/transport.service';
import { ParentEngagementNotificationsService } from '../modules/parent-engagement-notifications/parent-engagement-notifications.service';
import { ParentPortalController } from '../modules/parent-portal/parent-portal.controller';
import { ParentPortalService } from '../modules/parent-portal/parent-portal.service';
import { PaymentsGatewayController } from '../modules/payments-gateway/payments-gateway.controller';
import { PaymentsGatewayService } from '../modules/payments-gateway/payments-gateway.service';
import { SchoolPaymentAccountsService } from '../modules/payments-gateway/school-payment-accounts.service';
import { PlatformController } from '../modules/platform/platform.controller';
import { PlatformService } from '../modules/platform/platform.service';
import { StaffController } from '../modules/staff/staff.controller';
import { StaffService } from '../modules/staff/staff.service';
import { StudentsController } from '../modules/students/students.controller';
import { StudentsService } from '../modules/students/students.service';
import { SubscriptionsScopeInterceptor } from '../modules/subscriptions/subscriptions-scope.interceptor';
import { SubscriptionsController } from '../modules/subscriptions/subscriptions.controller';
import { SubscriptionsService } from '../modules/subscriptions/subscriptions.service';
import { TimetableController } from '../modules/timetable/timetable.controller';
import { TimetableService } from '../modules/timetable/timetable.service';
import { AssignmentFilesController } from '../modules/workspace/assignment-files.controller';
import { AssignmentFilesService } from '../modules/workspace/assignment-files.service';
import { MisService } from '../modules/workspace/mis.service';
import { WorkspaceController } from '../modules/workspace/workspace.controller';
import { WorkspaceService } from '../modules/workspace/workspace.service';

@Controller()
class SchoolBrowserSessionProbe {
  @Get('auth/me') me(@Request() request: any) { return request.user; }
  @Get('preschool/navigation') navigation() { return { programme: 'STANDARD' }; }
}

const url = process.env.SCHOOL_TEST_DATABASE_URL;
jest.setTimeout(30000); // Authenticated multi-request database workflows also run on slower CI workers.
const integration = url ? describe : describe.skip;
integration('School PostgreSQL and authenticated HTTP workflows', () => {
  let db: PrismaService, tenants: TenantService, app: INestApplication, base: string;
  const storedNotebooks = new Map<string, Buffer>();
  const notebookTypes = new Map<string, string>();
  const notebookLinks = new Map<string, { key: string; expires: number }>();
  let notebookServer: Server, notebookBase: string;
  const id = () => randomUUID();
  const tenant = id(),
    foreignTenant = id(),
    school = id(),
    cls = id(),
    otherClass = id(),
    year = id(),
    term = id(),
    subject = id();
  const principal = id(),
    campusApprover = id(),
    receptionist = id(),
    librarian = id(),
    platformAdmin = id(),
    teacher = id(),
    otherTeacher = id(),
    parent = id(),
    otherParent = id(),
    studentUser = id(),
    outsider = id();
  const staff = id(),
    otherStaff = id(),
    child = id(),
    otherChild = id(),
    guardian = id(),
    otherGuardian = id(),
    assignment = id();
  const secret = 'isolated-school-http-regression-secret';
  const jwt = new JwtService({ secret });
  const inTenant = <T>(work: () => Promise<T>) =>
    tenants.run(() => {
      tenants.setTenantId(tenant);
      return work();
    });
  const request = async (
    path: string,
    user: string = principal,
    method = 'GET',
    data?: unknown
  ) => {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(user
          ? {
              Authorization:
                'Bearer ' + jwt.sign({ sub: user, ver: 0, type: 'access' }, { expiresIn: '5m' }),
            }
          : {}),
        'Content-Type': 'application/json',
        Connection: 'close',
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  };
  const createInvoice = (studentId: string = child, termId: string = term) =>
    request('/fees/invoices', principal, 'POST', {
      studentId,
      termId,
      items: [{ description: 'Tuition', amount: 10000, feeCategory: 'TUITION' }],
    });
  const newTerm = () =>
    db.term.create({
      data: {
        tenantId: tenant,
        academicYearId: year,
        name: id(),
        termNumber: 2,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-12-31'),
      },
    });

  beforeAll(async () => {
    if (!/(_test|_qa)$/.test(new URL(url!).pathname.slice(1)))
      throw new Error('Use a disposable _test or _qa database');
    notebookServer=createServer((req,res)=>{
      const token=new URL(req.url||'/', 'http://localhost').searchParams.get('token')||'';
      const link=notebookLinks.get(token), bytes=link&&storedNotebooks.get(link.key);
      if(!link||link.expires<Date.now()||!bytes){res.writeHead(404).end();return;}
      res.writeHead(200,{'Content-Type':notebookTypes.get(link.key)||'application/pdf','Content-Disposition':'inline','Cache-Control':'private, no-store'});res.end(bytes);
    });
    await new Promise<void>(done=>notebookServer.listen(0,'127.0.0.1',done));
    notebookBase=`http://127.0.0.1:${(notebookServer.address() as any).port}`;
    const original = process.env.DATABASE_URL;
    process.env.DATABASE_URL = url;
    tenants = new TenantService();
    db = new PrismaService(tenants);
    await db.$connect();
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
    await db.tenant.createMany({
      data: [tenant, foreignTenant].map((id) => ({
        id,
        name: 'Isolated school workflow test',
        subdomain: 'test-' + id,
        contactEmail: 'test@example.test',
        contactPhone: '0000000000',
      })),
    });
    await db.user.createMany({
      data: [
        [principal, 'PRINCIPAL'],
        [campusApprover, 'SCHOOL_ADMIN'],
        [receptionist, 'RECEPTIONIST'],
        [librarian, 'LIBRARIAN'],
        [platformAdmin, 'SUPER_ADMIN'],
        [teacher, 'TEACHER'],
        [otherTeacher, 'TEACHER'],
        [parent, 'PARENT'],
        [otherParent, 'PARENT'],
        [studentUser, 'STUDENT'],
        [outsider, 'PRINCIPAL'],
      ].map(([id, role]) => ({
        id,
        role: role as any,
        tenantId: id === outsider ? foreignTenant : tenant,
        firstName: 'Test',
        lastName: role,
        email: id + '@example.test',
        passwordHash: 'not-a-login-hash',
      })),
    });
    await db.school.create({
      data: {
        id: school,
        tenantId: tenant,
        name: 'Test school',
        schoolType: 'PRIVATE',
        educationLevel: ['PRIMARY'],
        address: 'Test',
        city: 'Test',
        email: 'test@example.test',
        phone: '0000000000',
      },
    });
    await db.schoolPaymentAccount.create({ data: { tenantId: tenant, schoolId: school, merchantName: 'Fixture school',
      upiVpa: 'fixture-school@upi', configuredBy: principal } });
    await db.class.createMany({
      data: [cls, otherClass].map((id) => ({
        id,
        tenantId: tenant,
        schoolId: school,
        name: id,
        level: 'Class 1',
        educationLevel: 'PRIMARY',
      })),
    });
    await db.academicYear.create({
      data: {
        id: year,
        tenantId: tenant,
        name: 'Test 2026',
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-12-31'),
      },
    });
    await db.term.create({
      data: {
        id: term,
        tenantId: tenant,
        academicYearId: year,
        name: 'Term 1',
        termNumber: 1,
        startDate: new Date('2026-01-01'),
        endDate: new Date('2026-12-31'),
      },
    });
    await db.subject.create({
      data: {
        id: subject,
        tenantId: tenant,
        name: 'Math',
        code: 'MATH',
        educationLevel: 'PRIMARY',
      },
    });
    await db.staff.createMany({
      data: [
        [staff, teacher],
        [otherStaff, otherTeacher],
      ].map(([id, userId]) => ({
        id,
        userId,
        tenantId: tenant,
        staffNumber: id,
        firstName: 'Test',
        lastName: 'Teacher',
        email: id + '@example.test',
        phone: '0000000000',
        gender: 'FEMALE',
        department: 'TEACHING',
        position: 'Teacher',
        employmentType: 'PERMANENT',
        hireDate: new Date('2026-01-01'),
        isTeacher: true,
      })),
    });
    await db.timetableEntry.createMany({
      data: [
        [staff, cls],
        [otherStaff, otherClass],
      ].map(([teacherId, classId]) => ({
        tenantId: tenant,
        teacherId,
        classId,
        subjectId: subject,
        dayOfWeek: 1,
        period: '1',
        startTime: '09:00',
        endTime: '10:00',
      })),
    });
    await db.student.createMany({
      data: [child, otherChild].map((id) => ({
        id,
        tenantId: tenant,
        userId: id === child ? studentUser : null,
        currentClassId: id === child ? cls : otherClass,
        admissionNumber: id,
        firstName: 'Test',
        lastName: 'Student',
        dateOfBirth: new Date('2020-01-01'),
        admissionDate: new Date('2026-01-01'),
        gender: 'FEMALE',
      })),
    });
    await db.guardian.createMany({
      data: [
        [guardian, parent],
        [otherGuardian, otherParent],
      ].map(([id, userId]) => ({
        id,
        userId,
        tenantId: tenant,
        firstName: 'Test',
        lastName: 'Parent',
        phone: '0000000000',
      })),
    });
    await db.guardianStudentLink.createMany({
      data: [
        [guardian, child],
        [otherGuardian, otherChild],
      ].map(([guardianId, studentId]) => ({ guardianId, studentId, relationship: 'MOTHER' })),
    });
    await db.assignment.create({
      data: {
        id: assignment,
        tenantId: tenant,
        classId: cls,
        subjectId: subject,
        title: 'Math homework',
        description: 'Practice',
        dueDate: new Date('2027-01-01'),
        maxMarks: 10,
        createdBy: teacher,
      },
    });
    const redisData = new Map<string, string>(); // Only QR metadata; all school records use PostgreSQL.
    const module = await Test.createTestingModule({
      imports: [PassportModule],
      controllers: [
        SchoolBrowserSessionProbe,
        PlatformController,
        SubscriptionsController,
        SavedTransportController,
        CheckInController,
        BookingsController,
        ParentPortalController,
        OperationsController,
        AcademicRolloverController,
        AssignmentFilesController,
        LibraryController,
        WorkspaceController,
        InstitutionsController,
        CampusController,
        FeesController,
        AttendanceController,
        ExaminationsController,
        HomeworkController,
        ChatController,
        ActivityFeedController,
        BehaviorController,
        TimetableController,
        PaymentsGatewayController,
        StaffController,
        GuardiansController,
        StudentsController,
      ],
      providers: [
        PlatformService,
        SubscriptionsService,
        SubscriptionsScopeInterceptor,
        {provide:StorageService,useValue:{
          isConfigured:()=>true,
          uploadFile:async(bytes:Buffer,options:any)=>{const key=tenant+'/documents/2026/11/'+options.filename;storedNotebooks.set(key,Buffer.from(bytes));notebookTypes.set(key,options.mimeType);return {key};},
          deleteFile:async(key:string)=>{storedNotebooks.delete(key);},
          getPresignedUrl:async(key:string)=>{const token=id();notebookLinks.set(token,{key,expires:Date.now()+300000});return {url:notebookBase+'/?signed=fixture&token='+token};}
        }},
        { provide: PrismaService, useValue: db },
        { provide: TenantService, useValue: tenants },
        {
          provide: ConfigService,
          useValue: new ConfigService({ JWT_SECRET: secret, SCHOOL_UPI_VPA: 'fixture-school@upi', RAZORPAY_WEBHOOK_SECRET: secret }),
        },
        { provide: JwtService, useValue: jwt },
        {
          provide: RedisService,
          useValue: {
            set: async (key: string, value: string) => redisData.set(key, value),
            get: async (key: string) => redisData.get(key),
            exists: async (key: string) => redisData.has(key),
            del: async (key: string) => redisData.delete(key),
            ttl: async (key: string) => redisData.has(key) ? 900 : -2,
            keys: async (pattern: string) =>
              [...redisData.keys()].filter((key) => key.startsWith(pattern.replace('*', ''))),
          },
        },
        JwtStrategy,
        SchoolRecordAccessGuard,
        WorkspaceService,
        AssignmentFilesService,
        LibraryService,
        MisService,
        InstitutionsService,
        CampusService,
        DirectoryImportService,
        SavedTransportService,
        CheckInService,
        BookingsService,
        ParentPortalService,
        MediaService,
        OperationsService,
        AcademicRolloverService,
        AdmissionAccountsService,
        PasswordResetService,
        { provide: EmailService, useValue: { sendAccountInvitation: jest.fn().mockResolvedValue(true), sendPasswordChanged: jest.fn().mockResolvedValue(true) } },
        FeesService,
        AttendanceService,
        QRAttendanceService,
        ExaminationsService,
        TimetableService,
        HomeworkService,
        ChatService,
        ParentEngagementNotificationsService,
        ActivityFeedService,
        BehaviorService,
        PaymentsGatewayService,
        SchoolPaymentAccountsService,
        EncryptionUtil,
        PaymentCallbackGuard,
        StaffService,
        GuardiansService,
        StudentsService,
      ],
    }).compile();
    app = module.createNestApplication({ logger: process.env.SCHOOL_TEST_LOG_ERRORS === 'true' ? ['error'] : false, rawBody: true });
    app.use((_req: any, _res: any, next: () => void) => tenants.run(next));
    app.useGlobalGuards(
      new JwtAuthGuard(module.get(Reflector)),
      new RolesGuard(module.get(Reflector)),
      new PortalScopeGuard(module.get(Reflector), tenants)
    );
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      })
    );
    if (process.env.RUN_CURRENT_E2E === 'true') app.setGlobalPrefix('api/v1');
    await app.listen(process.env.RUN_CURRENT_E2E === 'true' ? Number(process.env.SCHOOL_E2E_API_PORT || 15439) : 0, '127.0.0.1');
    base = await app.getUrl() + (process.env.RUN_CURRENT_E2E === 'true' ? '/api/v1' : '');
  }, 30000);
  afterAll(async () => {
    await app?.close();
    if(notebookServer)await new Promise<void>((done,reject)=>notebookServer.close(error=>error?reject(error):done()));
    if (db) {
      try {
        // Posted finance records deliberately cannot be deleted. This suite uses
        // an explicitly selected disposable database; retain its source fixtures.
        if (await db.financeJournal.count({ where: { tenantId: { in: [tenant, foreignTenant] } } })) return;
        for (const model of [
          'campusRecord',
          'directoryImportBatch',
          'institutionRecord',
          'institutionProfile',
          'issuedCertificate',
          'transportJourney',
          'substitutionDuty',
          'parentTeacherBooking',
          'teacherAvailability',
          'absenceRequest',
          'portfolioEntry',
          'admissionRecord',
          'travelAssignment',
          'route',
          'vehicle',
          'libraryFinePayment',
          'libraryReservation',
          'bookBorrowing',
          'bookCopy',
          'libraryPolicy',
          'book',
          'inventoryItem',
          'supportTicket',
          'chatChannel',
          'communication',
          'activityFeed',
          'behaviorRecord',
          'attendanceRecord',
          'assignmentSubmission',
          'assignment',
          'grade',
          'reportCard',
          'examination',
          'paymentGatewayTransaction',
          'payment',
          'invoice',
          'schoolPaymentAccount',
          'timetableEntry',
        ])
          await (db as any)[model].deleteMany({
            where: { tenantId: { in: [tenant, foreignTenant] } },
          });
        await db.tenant.deleteMany({ where: { id: { in: [tenant, foreignTenant] } } });
      } finally {
        await db.$disconnect();
      }
    }
  });

  const campusDraft = async (kind: string, data: any, user = principal, code?: string) => {
    const response = await request('/campus/records/' + kind, user, 'POST', { name: 'Campus test ' + kind, ...(code ? { code } : {}), data });
    expect(response).toMatchObject({ status: 201 }); return response.body;
  };
  const campusAction = async (row: any, action: string, data: any = {}, user = principal, key?: string) => {
    const response = await request(`/campus/records/${row.kind}/${row.id}/${action}`, user, 'POST', { version: row.version, data, ...(key ? { idempotencyKey: key } : {}) });
    expect(response).toMatchObject({ status: 201 }); return response.body;
  };
  const uploadDirectory = async (kind: string, filename: string, bytes: Buffer, duplicateMode = 'ERROR', user = principal) => {
    const form = new FormData(); form.set('duplicateMode', duplicateMode); form.set('file', new Blob([bytes as any]), filename);
    const response = await fetch(base + '/campus/imports/' + kind + '/preview', { method: 'POST', headers: { Authorization: 'Bearer ' + jwt.sign({ sub: user, ver: 0, type: 'access' }, { expiresIn: '5m' }) }, body: form });
    return { status: response.status, body: await response.json() };
  };
  it('campus imports preserve preview validation, duplicate decisions, linked guardians and enrollment through CSV and XLSX', async () => {
    const number = 'CI' + id().replace(/-/g, '').slice(0, 12).toUpperCase();
    const header = 'admissionNumber,firstName,lastName,dateOfBirth,gender,admissionDate,className,guardianPhone,guardianFirstName,guardianLastName,relationship';
    const valid = [number, 'Nora', 'Thomas', '2018-01-01', 'FEMALE', '2026-01-01', cls, '9876500011', 'Anna', 'Thomas', 'MOTHER'].join(',');
    const invalid = await uploadDirectory('students', 'invalid.csv', Buffer.from(header + '\n' + valid + '\nBAD,Bad,Row,2026-02-30,FEMALE,2026-01-01,,,,,'));
    expect(invalid).toMatchObject({ status: 201, body: { status: 'PREVIEW', summary: { ready: 1, errors: 1 } } });
    const blocked = await request(`/campus/imports/${invalid.body.id}/commit`, principal, 'POST', { version: invalid.body.version });
    expect(blocked.body.status).toBe('PREVIEW'); expect(await db.student.count({ where: { tenantId: tenant, admissionNumber: number } })).toBe(0);
    const preview = await uploadDirectory('students', 'students.csv', Buffer.from(header + '\n' + valid + '\n' + valid), 'SKIP');
    expect(preview).toMatchObject({ status: 201, body: { summary: { ready: 1, skipped: 1, errors: 0 } } });
    const committed = await request(`/campus/imports/${preview.body.id}/commit`, principal, 'POST', { version: preview.body.version });
    expect(committed).toMatchObject({ status: 201, body: { status: 'COMMITTED', summary: { imported: 1, skipped: 1 } } });
    const saved = await db.student.findFirstOrThrow({ where: { tenantId: tenant, admissionNumber: number }, include: { guardianLinks: { include: { guardian: true } }, enrollments: true } });
    expect(saved.currentClassId).toBe(cls); expect(saved.enrollments).toHaveLength(1); expect(saved.guardianLinks[0].guardian.phone).toBe('+919876500011');
    expect((await request(`/campus/imports/${preview.body.id}/commit`, principal, 'POST', { version: preview.body.version })).status).toBe(409);
    expect((await request('/campus/imports/' + preview.body.id, outsider)).status).toBe(404);
    expect((await request('/campus/imports/' + preview.body.id, parent)).status).toBe(403);
    const report = await fetch(base + '/campus/imports/' + preview.body.id + '/report', { headers: { Authorization: 'Bearer ' + jwt.sign({ sub: principal, ver: 0, type: 'access' }, { expiresIn: '5m' }) } });
    expect(report.headers.get('content-type')).toContain('text/csv'); expect(await report.text()).toContain('IMPORTED');
    const book = new Workbook(), sheet = book.addWorksheet('Staff'); const staffNumber = 'CS' + id().replace(/-/g, '').slice(0, 20).toUpperCase();
    sheet.addRow(['staffNumber', 'firstName', 'lastName', 'gender', 'email', 'phone', 'department', 'position', 'employmentType', 'hireDate', 'isTeacher']);
    sheet.addRow([staffNumber, 'Ravi', 'Kumar', 'MALE', staffNumber + '@example.test', '9876500022', 'TEACHING', 'Teacher', 'PERMANENT', new Date('2026-01-01'), true]);
    const staffPreview = await uploadDirectory('staff', 'staff.xlsx', Buffer.from(await book.xlsx.writeBuffer()));
    expect(staffPreview).toMatchObject({ status: 201, body: { summary: { ready: 1, errors: 0 } } });
    expect((await request(`/campus/imports/${staffPreview.body.id}/commit`, principal, 'POST', { version: staffPreview.body.version })).body.status).toBe('COMMITTED');
    expect(await db.staff.count({ where: { tenantId: tenant, staffNumber } })).toBe(1);
    const guardianPreview = await uploadDirectory('guardians', 'guardian.csv', Buffer.from('firstName,lastName,phone,studentAdmissionNumber,relationship\nMary,Thomas,9876500033,' + number + ',GUARDIAN'));
    expect(guardianPreview).toMatchObject({ status: 201, body: { summary: { errors: 0, ready: 1 } } });
    await request(`/campus/imports/${guardianPreview.body.id}/commit`, principal, 'POST', { version: guardianPreview.body.version });
    expect(await db.guardianStudentLink.count({ where: { studentId: saved.id } })).toBe(2);
  });
  it('campus visitor entry and student gate passes enforce approval, pickup authority, dates and single use', async () => {
    const today = schoolDay();
    const familyStudents = await request('/campus/choices/gate-passes/students', parent);
    expect(familyStudents.status).toBe(200);
    expect(familyStudents.body.map((row: any) => row.id)).toEqual([child]);
    expect((await request('/campus/choices/gate-passes/guardians?studentId=' + child, otherParent)).status).toBe(403);
    const visit = await campusDraft('visitors', { visitorName: 'Visitor Test', phone: '9876500044', hostStaffId: staff, visitOn: today, purpose: 'Office appointment' }, receptionist);
    expect((await request(`/campus/records/visitors/${visit.id}/enter`, receptionist, 'POST', { version: visit.version, data: {} })).status).toBe(409);
    expect((await request(`/campus/records/visitors/${visit.id}/approve`, receptionist, 'POST', { version: visit.version, data: {} })).status).toBe(403);
    const approved = await campusAction(visit, 'approve'), entered = await campusAction(approved, 'enter', {}, receptionist), exited = await campusAction(entered, 'exit', {}, receptionist);
    expect(exited.status).toBe('COMPLETED'); expect(exited.data.enteredAt).toBeTruthy(); expect(exited.data.exitedAt).toBeTruthy();
    expect((await request('/campus/records/visitors', parent)).status).toBe(403);
    const pass = await campusDraft('gate-passes', { studentId: child, guardianId: guardian, visitOn: today, purpose: 'Early appointment', consentReference: 'CALL-001' }, parent);
    const approvedPass = await campusAction(pass, 'approve');
    await db.guardianStudentLink.update({ where: { guardianId_studentId: { guardianId: guardian, studentId: child } }, data: { canPickup: false } });
    try { expect((await request(`/campus/records/gate-passes/${pass.id}/release`, receptionist, 'POST', { version: approvedPass.version, data: { identityLast4: '1234', verificationReference: 'CHECK-1' } })).status).toBe(400); }
    finally { await db.guardianStudentLink.update({ where: { guardianId_studentId: { guardianId: guardian, studentId: child } }, data: { canPickup: true } }); }
    const care = await db.preschoolDayRecord.create({ data: { tenantId: tenant, studentId: child, date: new Date(today), checkInAt: new Date(Date.now() - 60000) } });
    expect((await request(`/campus/records/gate-passes/${pass.id}/release`, receptionist, 'POST', { version: approvedPass.version, data: { identityLast4: '1234', verificationReference: 'CHECK-1' } })).status).toBe(400);
    await db.preschoolDayRecord.update({ where: { id: care.id }, data: { checkOutAt: new Date(), pickupGuardianId: guardian, pickupVerificationMethod: 'OTP' } });
    const released = await campusAction(approvedPass, 'release', { identityLast4: '1234', verificationReference: 'CHECK-1' }, receptionist);
    expect(released.data.preschoolCheckoutId).toBe(care.id);
    await db.preschoolDayRecord.delete({ where: { id: care.id } });
    expect(released.status).toBe('OUT');
    expect((await request(`/campus/records/gate-passes/${pass.id}/release`, receptionist, 'POST', { version: approvedPass.version, data: { identityLast4: '1234', verificationReference: 'CHECK-1' } })).status).toBe(409);
    expect((await request('/campus/records/gate-passes/' + pass.id, otherParent)).status).toBe(404);
    expect((await request('/campus/records/gate-passes/' + pass.id, parent)).status).toBe(200);
    expect((await campusAction(released, 'returned', {}, receptionist)).status).toBe('COMPLETED');
  });
  it('campus health records preserve medication authority, vaccination evidence and incident follow-up with family isolation', async () => {
    const visit = await campusAction(await campusDraft('clinic-visits', { studentId: child, occurredAt: new Date(Date.now() - 60000).toISOString(), complaint: 'Recorded complaint', clinician: 'Attending professional', observations: 'Recorded observation' }), 'open');
    expect((await request('/campus/choices/medicines/clinic-visits', otherParent)).status).toBe(403);
    expect((await request('/campus/choices/medicines/clinic-visits', studentUser)).status).toBe(403);
    expect((await request('/campus/choices/medicines/clinic-visits?studentId=' + child, principal)).body).toEqual(expect.arrayContaining([expect.objectContaining({ id: visit.id })]));
    const medication = await campusDraft('medicines', { studentId: child, visitId: visit.id, medicine: 'Recorded prescribed medicine', dose: 'As recorded on prescription', route: 'As prescribed', prescriptionReference: 'RX-001', consentReference: 'CONSENT-001', administeredAt: new Date(Date.now() - 1000).toISOString(), administeredBy: 'Attending professional' });
    expect((await request('/campus/records/medicines/' + medication.id, parent)).status).toBe(404);
    const administered = await campusAction(medication, 'administer');
    const { labels: _labels, history: _history, ...medicineFields } = medication.data;
    expect((await request(`/campus/records/medicines/${medication.id}`, principal, 'PATCH', { name: 'Changed', version: administered.version, data: medicineFields })).status).toBe(409);
    expect((await request('/campus/records/medicines/' + medication.id, parent)).status).toBe(200);
    expect((await request('/campus/records/medicines/' + medication.id, otherParent)).status).toBe(404);
    expect((await request('/campus/records/clinic-visits', receptionist)).status).toBe(403);
    await campusAction(visit, 'close', { disposition: 'RETURNED_TO_CLASS', outcome: 'Visit outcome recorded', guardianNotification: 'Phone contact recorded' });
    const vaccine = await campusAction(await campusDraft('vaccinations', { studentId: child, vaccine: 'Documented vaccine', dose: 'Series record 1', administeredOn: '2026-01-01', provider: 'Recorded healthcare provider', evidenceReference: 'CARD-001', nextDueOn: '2027-01-01' }), 'verify');
    expect(vaccine.status).toBe('COMPLETED');
    const incident = await campusAction(await campusDraft('health-incidents', { studentId: child, occurredAt: new Date(Date.now() - 1000).toISOString(), severity: 'MINOR', description: 'Recorded school incident', responsiblePerson: 'School administrator', followUpOn: schoolDay(), guardianNotification: 'Guardian contacted' }), 'open');
    const followup = await campusAction(incident, 'followup', { followUpNotes: 'Guardian follow-up recorded' });
    const resolved = await campusAction(followup, 'resolve', { resolution: 'Follow-up completed and recorded' });
    expect(resolved.data.history.map((r: any) => r.action)).toEqual(['open', 'followup', 'resolve']);
    expect((await request('/campus/records/health-incidents?studentId=' + child, otherParent)).status).toBe(403);
  });
  it('campus procurement requires independent approval and commits partial goods receipts with stock exactly once', async () => {
    const item = await db.inventoryItem.create({ data: { tenantId: tenant, name: 'Procurement test item', quantity: 0 } });
    const draft = await campusDraft('purchases', { inventoryItemId: item.id, quantity: 5, unitPrice: 1550, supplier: 'Saved supplier', supplierReference: 'QUOTE-1', purpose: 'School stock', requiredOn: schoolDay() });
    const submitted = await campusAction(draft, 'submit');
    expect((await request(`/campus/records/purchases/${draft.id}/approve`, principal, 'POST', { version: submitted.version, data: {} })).status).toBe(403);
    const approved = await campusAction(submitted, 'approve', {}, campusApprover), ordered = await campusAction(approved, 'order', { orderReference: 'PO-' + id() }, campusApprover);
    const key = id(), body = { version: ordered.version, data: { receivedQuantity: 2, deliveryReference: 'DEL-1' }, idempotencyKey: key };
    expect((await request(`/campus/records/purchases/${draft.id}/receive`, principal, 'POST', body)).status).toBe(201);
    expect((await request(`/campus/records/purchases/${draft.id}/receive`, principal, 'POST', body)).status).toBe(201);
    expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).quantity).toBe(2);
    const partial = await db.campusRecord.findUniqueOrThrow({ where: { id: draft.id } });
    expect(partial.status).toBe('PART_RECEIVED');
    expect((await request(`/campus/records/purchases/${draft.id}/receive`, principal, 'POST', { version: partial.version, data: { receivedQuantity: 4, deliveryReference: 'DEL-2' }, idempotencyKey: id() })).status).toBe(400);
    const final = await campusAction(partial, 'receive', { receivedQuantity: 3, deliveryReference: 'DEL-2' }, principal, id());
    expect(final.status).toBe('COMPLETED'); expect(final.data.orderTotal).toBe(7750);
    expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).quantity).toBe(5);
    expect(await db.campusRecord.count({ where: { parentId: draft.id, kind: 'goods-receipts' } })).toBe(2);
    expect((await request('/campus/records/purchases/' + draft.id, outsider)).status).toBe(404);
  });
  it('campus alumni consent, reunion capacity and confirmed donation receipts persist with balanced finance entries', async () => {
    const graduate = await db.student.create({ data: { tenantId: tenant, admissionNumber: id(), firstName: 'Alumni', lastName: 'Graduate', gender: 'OTHER', dateOfBirth: new Date('2000-01-01'), admissionDate: new Date('2020-01-01'), status: 'GRADUATED', graduationDate: new Date('2025-01-01') } });
    const alumni = await campusAction(await campusDraft('alumni', { studentId: graduate.id, graduationYear: 2025, email: 'alumni@example.test', phone: '9876500055', occupation: 'Recorded occupation', contactConsent: 'YES', consentReference: 'ALUMNI-CONSENT' }), 'activate');
    const event = await campusAction(await campusDraft('alumni-events', { eventOn: schoolDay(), venue: 'School auditorium', description: 'Annual reunion', capacity: 1 }), 'open');
    const engagement = await campusAction(await campusDraft('alumni-engagement', { alumniId: alumni.id, eventId: event.id, engagementType: 'REUNION', activityOn: schoolDay(), notes: 'Registration received' }), 'register');
    expect((await campusAction(engagement, 'attend')).status).toBe('COMPLETED');
    const donation = await campusDraft('donations', { alumniId: alumni.id, purpose: 'Library fund', amount: 12345, paymentMethod: 'BANK_TRANSFER', paymentReference: 'ALUMNI-' + id() });
    const key = id(), paid = await campusAction(donation, 'collect', {}, principal, key);
    expect(paid.status).toBe('COMPLETED'); expect(paid.data.paidAmount).toBe(12345);
    const journal = await db.financeJournal.findFirstOrThrow({ where: { tenantId: tenant, source: 'CAMPUS_RECEIPT', reference: paid.data.lastReceiptNumber }, include: { lines: true } });
    expect(journal.lines.reduce((sum: number, line: any) => sum + line.debit - line.credit, 0)).toBe(0);
    expect((await request('/campus/records/donations/' + donation.id, parent)).status).toBe(403);
    const withdrawn = await campusAction(alumni, 'withdraw', { reason: 'Contact consent withdrawn by alumni' });
    expect(withdrawn.data.contactConsent).toBe('NO');
    expect((await request('/campus/records/alumni-engagement', principal, 'POST', { name: 'New contact', data: { alumniId: alumni.id, engagementType: 'CONTACT', activityOn: schoolDay(), notes: 'Contact attempt' } })).status).toBe(400);
  });
  it('campus mess attendance produces immutable consumption bills and idempotent partial collections without rebilling meals', async () => {
    const plan = await campusAction(await campusDraft('meal-plans', { mealSlot: 'LUNCH', unitPrice: 1550, startsOn: '2026-01-01', endsOn: '2027-12-31', menu: 'Saved lunch plan' }), 'activate');
    expect((await request('/campus/choices/meal-enrolments/meal-plans?studentId=' + child)).body.some((row: any) => row.id === plan.id)).toBe(true);
    const enrolment = await campusAction(await campusDraft('meal-enrolments', { studentId: child, planId: plan.id, startsOn: '2026-01-01', endsOn: '2027-12-31' }), 'activate');
    const mealData = { studentId: child, enrolmentId: enrolment.id, servedOn: schoolDay(), attendance: 'PRESENT', servings: 2 };
    const meal = await campusAction(await campusDraft('meal-consumption', mealData), 'confirm');
    expect(meal.data.amount).toBe(3100);
    const duplicate = await campusDraft('meal-consumption', mealData);
    expect((await request(`/campus/records/meal-consumption/${duplicate.id}/confirm`, principal, 'POST', { version: duplicate.version, data: {} })).status).toBe(409);
    const bill = await campusAction(await campusDraft('mess-bills', { studentId: child, startsOn: schoolDay(), endsOn: schoolDay() }), 'issue');
    expect(bill.data.amount).toBe(3100); expect(bill.data.lines).toHaveLength(1);
    const repeated = await campusDraft('mess-bills', { studentId: child, startsOn: schoolDay(), endsOn: schoolDay() });
    expect((await request(`/campus/records/mess-bills/${repeated.id}/issue`, principal, 'POST', { version: repeated.version, data: {} })).status).toBe(400);
    const key = id(), payment = { amount: 1100, paymentMethod: 'CASH' };
    const partial = await campusAction(bill, 'collect', payment, principal, key);
    expect(partial.status).toBe('PART_PAID');
    expect((await request(`/campus/records/mess-bills/${bill.id}/collect`, principal, 'POST', { version: bill.version, data: payment, idempotencyKey: key })).status).toBe(201);
    expect((await db.campusRecord.findUniqueOrThrow({ where: { id: bill.id } })).data).toMatchObject({ paidAmount: 1100 });
    const paid = await campusAction(partial, 'collect', { amount: 2000, paymentMethod: 'UPI', paymentReference: 'MESS-' + id() }, principal, id());
    expect(paid.status).toBe('PAID');
    const family = await request('/campus/records/mess-bills/' + bill.id, parent);
    expect(family).toMatchObject({ status: 200, body: { record: { status: 'PAID', data: { amount: 3100, paidAmount: 3100 } } } }); expect(family.body.children).toHaveLength(2);
    expect((await request('/campus/records/mess-bills/' + bill.id, otherParent)).status).toBe(404);
    const fresh = new PrismaClient({ datasources: { db: { url: url! } } });
    try { expect((await fresh.campusRecord.findUniqueOrThrow({ where: { id: bill.id } })).data).toMatchObject({ amount: 3100, paidAmount: 3100 }); }
    finally { await fresh.$disconnect(); }
  });

  it('campus concurrent receipts, supplementary bills and bank-period rejection preserve stock and finance exactly once', async () => {
    const item = await db.inventoryItem.create({ data: { tenantId: tenant, name: 'Concurrent procurement item', quantity: 0 } });
    const submitted = await campusAction(await campusDraft('purchases', { inventoryItemId: item.id, quantity: 3, unitPrice: 1000, supplier: 'Saved supplier', supplierReference: 'QUOTE-RACE', purpose: 'Concurrent receipt test', requiredOn: schoolDay() }), 'submit');
    const approved = await campusAction(submitted, 'approve', {}, campusApprover), ordered = await campusAction(approved, 'order', { orderReference: 'PO-' + id() });
    const receipts = await Promise.all(['A', 'B'].map(suffix => request(`/campus/records/purchases/${ordered.id}/receive`, principal, 'POST', { version: ordered.version, data: { receivedQuantity: 2, deliveryReference: 'RACE-' + suffix }, idempotencyKey: id() })));
    expect(receipts.map(r => r.status).sort()).toEqual([201, 409]); expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: item.id } })).quantity).toBe(2);
    const createMeal = async (slot: string) => {
      const plan = await campusAction(await campusDraft('meal-plans', { mealSlot: slot, unitPrice: 2500, startsOn: '2026-01-01', endsOn: '2027-12-31', menu: 'Concurrent bill plan' }), 'activate');
      const enrolment = await campusAction(await campusDraft('meal-enrolments', { studentId: otherChild, planId: plan.id, startsOn: '2026-01-01', endsOn: '2027-12-31' }), 'activate');
      return campusAction(await campusDraft('meal-consumption', { studentId: otherChild, enrolmentId: enrolment.id, servedOn: schoolDay(), attendance: 'PRESENT', servings: 1 }), 'confirm');
    };
    await createMeal('BREAKFAST');
    const billData = { studentId: otherChild, startsOn: schoolDay(), endsOn: schoolDay() };
    const first = await campusDraft('mess-bills', billData), second = await campusDraft('mess-bills', billData);
    const issued = await Promise.all([first, second].map(row => request(`/campus/records/mess-bills/${row.id}/issue`, principal, 'POST', { version: row.version, data: {} })));
    expect(issued.filter(r => r.status === 201)).toHaveLength(1); expect([400, 409]).toContain(issued.find(r => r.status !== 201)!.status);
    const bill = issued.find(r => r.status === 201)!.body;
    const payments = await Promise.all([1, 2].map(() => request(`/campus/records/mess-bills/${bill.id}/collect`, principal, 'POST', { version: bill.version, data: { amount: 2500, paymentMethod: 'CASH' }, idempotencyKey: id() })));
    expect(payments.map(r => r.status).sort()).toEqual([201, 409]);
    expect(await db.campusRecord.count({ where: { tenantId: tenant, parentId: bill.id, kind: 'receipts' } })).toBe(1);
    await createMeal('DINNER');
    const supplement = await campusAction(await campusDraft('mess-bills', billData), 'issue');
    expect(supplement.data.amount).toBe(2500); expect(supplement.data.lines).toHaveLength(1);
    const bank = await db.financeAccount.findFirstOrThrow({ where: { tenantId: tenant, code: '1010' } });
    const closed = await db.financeBankStatement.create({ data: { tenantId: tenant, accountId: bank.id, reference: 'Campus closed period ' + id(), startDate: new Date('2020-01-01'), endDate: new Date(Date.now() + 86400000), openingBalance: 0, closingBalance: 0, status: 'CLOSED', createdBy: principal } });
    try {
      expect((await request(`/campus/records/mess-bills/${supplement.id}/collect`, principal, 'POST', { version: supplement.version, data: { amount: 2500, paymentMethod: 'BANK_TRANSFER', paymentReference: 'CLOSED-' + id() }, idempotencyKey: id() })).status).toBe(409);
      expect((await db.campusRecord.findUniqueOrThrow({ where: { id: supplement.id } })).data).toMatchObject({ paidAmount: 0 });
      expect(await db.campusRecord.count({ where: { parentId: supplement.id, kind: 'receipts' } })).toBe(0);
    } finally { await db.financeBankStatement.delete({ where: { id: closed.id } }); }
  });

  it('enforces reviewed university transfer, degree eligibility and immutable document issuance through authenticated PostgreSQL workflows', async () => {
    const current = (await request('/institutions/profile')).body;
    expect((await request('/institutions/profile', principal, 'POST', { data: { types: ['SCHOOL', 'PROFESSIONAL'], gradeBands: current.gradeBands, gradingConfirmed: true, version: current.version } })).status).toBe(201);
    const draft = async (kind: string, data: any) => {
      const response = await request('/institutions/records/' + kind, principal, 'POST', { data: { name: 'College PostgreSQL ' + kind, data } });
      expect(response.status).toBe(201); return response.body;
    };
    const action = (row: any, verb = 'activate', extra = {}) => request(`/institutions/records/${row.kind}/${row.id}/${verb}`, principal, 'POST', { version: row.version, ...extra });
    const active = async (kind: string, data: any) => { const row = await draft(kind, data), response = await action(row); expect(response.status).toBe(201); return response.body; };
    const programme = await active('programmes', { institutionType: 'PROFESSIONAL', award: 'BTech', semesters: 8 });
    const batch = await active('batches', { programmeId: programme.id, capacity: 2, startDate: '2025-01-01', endDate: '2029-12-31' });
    const rules = { credits: 4, internalMax: 20, externalMax: 60, practicalMax: 20, passPercent: 40, externalPassPercent: 40, practicalPassPercent: 40 };
    const course = await active('courses', rules), second = await active('courses', { ...rules, credits: 2 });
    const offering = await active('offerings', { courseId: course.id, batchId: batch.id, semester: 1, teacherId: staff, capacity: 2 });
    const target = await active('offerings', { courseId: second.id, batchId: batch.id, semester: 2, teacherId: staff, capacity: 2 });
    await active('cohort-enrolments', { studentId: child, batchId: batch.id, joinedOn: '2025-01-01' });
    await active('registrations', { studentId: child, offeringId: offering.id, joinedOn: '2025-01-01' });
    const policy = { batchId: batch.id, university: 'Configured University', regulation: 'Reviewed 2025 rules', regulationUrl: 'https://example.test/rules', approvalReference: 'COUNCIL-25', awardTitle: 'Bachelor of Technology', signatory: 'Registrar', minimumCredits: 6, minimumInstitutionCredits: 4, minimumCgpa: 7, maximumTransferCredits: 2, minimumTransferGradePoints: 5, transferGpa: 'EXCLUDE', mandatoryCourseCodes: course.code, minimumStudyDays: 0, maximumStudyDays: 15000, minimumAttendancePercent: 0, minimumInternshipHours: 0, projectRequired: 'NO', review: 'REVIEWED' };
    const regulation = await active('academic-regulations', policy);
    const marks = await draft('results', { studentId: child, offeringId: offering.id, attempt: 1, internal: 18, external: 50, practical: 17, assessedOn: '2026-01-01' });
    expect((await action(marks, 'publish')).status).toBe(201);
    const completedOn = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const awardData = { studentId: child, batchId: batch.id, documentType: 'DEGREE', completedOn, approvalReference: 'AWARD-REGISTER-25', review: 'REVIEWED' };
    const failedDegree = await draft('credentials', awardData);
    expect((await action(failedDegree, 'publish')).status).toBe(400);
    const transfer = { studentId: child, offeringId: target.id, sourceInstitution: 'External University', sourceCourseCode: 'EXT-101', sourceCourseTitle: 'Recognised course', sourceCredits: 2, sourceGrade: 'A', gradePoints: 6, completedOn: '2025-01-01', evidenceUrl: 'https://example.test/external-transcript', approvalReference: 'EQUIVALENCE-101' };
    // Prepare both drafts before racing approvals. Draft creation also reads
    // duplicate predicates, so racing setup can legitimately return a 409.
    const transfers = [await draft('credit-transfers', transfer), await draft('credit-transfers', transfer)];
    const approvalResults = await Promise.all(transfers.map(row => action(row)));
    expect(approvalResults.map(response => response.status).sort()).toEqual([201, 409]);
    const approved = approvalResults.find(response => response.status === 201)!.body;
    const eligibility = await request(`/institutions/eligibility?studentId=${child}&batchId=${batch.id}`);
    expect(eligibility.body).toMatchObject({ eligible: true, earnedCredits: 6, cgpa: 9, transferCredits: 2 });
    for (const actor of [studentUser, parent]) expect((await request(`/institutions/eligibility?studentId=${child}&batchId=${batch.id}`, actor)).body.eligible).toBe(true);
    expect((await request(`/institutions/eligibility?studentId=${otherChild}&batchId=${batch.id}`, studentUser)).status).toBe(403);
    expect((await request(`/institutions/eligibility?studentId=${child}&batchId=${batch.id}`, teacher)).status).toBe(403);
    const otherDegree = await draft('credentials', awardData);
    const issuance = await Promise.all([action(failedDegree, 'publish'), action(otherDegree, 'publish')]);
    expect(issuance.map(response => response.status).sort()).toEqual([201, 409]);
    const issued = issuance.find(response => response.status === 201)!.body;
    const snapshot = issued.data.snapshot;
    expect(snapshot).toMatchObject({ documentNumber: issued.code, regulation: { id: regulation.id, version: regulation.version }, progress: { eligible: true, earnedCredits: 6, cgpa: 9 } });
    for (const actor of [studentUser, parent]) expect((await request('/institutions/credentials/' + issued.id, actor)).body.snapshot).toEqual(snapshot);
    expect((await request('/institutions/credentials/' + issued.id, otherParent)).status).toBe(403);
    expect((await request('/institutions/credentials/' + issued.id, teacher)).status).toBe(403);
    expect((await request('/institutions/credentials/' + issued.id, outsider)).status).toBe(404);
    expect((await request(`/institutions/records/credentials/${issued.id}`, principal, 'PATCH', { data: { name: 'Changed degree', version: issued.version, data: awardData } })).status).toBe(409);
    expect((await action(approved, 'cancel')).status).toBe(409);
    await active('academic-regulations', { ...policy, regulation: 'Revised rules', minimumCgpa: 10 });
    expect((await request('/institutions/credentials/' + issued.id)).body.snapshot).toEqual(snapshot);
    expect((await action(issued, 'cancel')).status).toBe(400);
    expect((await action(issued, 'cancel', { reason: 'University award approval withdrawn' })).status).toBe(201);
    const revoked = await request('/institutions/credentials/' + issued.id, studentUser);
    expect(revoked.body).toMatchObject({ status: 'CANCELLED', snapshot, revocation: { reason: 'University award approval withdrawn' } });
    expect((await request('/institutions/personal', parent)).body.records.find((row: any) => row.id === issued.id).status).toBe('CANCELLED');
    expect((await action(approved, 'cancel')).status).toBe(201);
    const fresh = new PrismaClient({ datasources: { db: { url: url! } } });
    try { expect((await fresh.institutionRecord.findUniqueOrThrow({ where: { id: issued.id } })).data).toMatchObject({ snapshot, revocation: { reason: 'University award approval withdrawn' } }); }
    finally { await fresh.$disconnect(); }
  });

  it('persists institution course registration and published results across staff, student and linked family accounts', async () => {
    const profile = await request('/institutions/profile');
    expect(profile.status).toBe(200);
    const settings = { types: ['SCHOOL', 'PROFESSIONAL'], gradingConfirmed: true, gradeBands: profile.body.gradeBands, version: profile.body.version };
    expect((await request('/institutions/profile', principal, 'POST', { data: settings })).status).toBe(201);
    expect((await request('/institutions/options')).status).toBe(200);
    expect((await request('/institutions/choices/staff?search=Test')).status).toBe(200);
    const active = async (kind: string, data: unknown, user = principal) => {
      const created = await request('/institutions/records/' + kind, user, 'POST', {
        data: { name: 'Database verification ' + kind, data },
      });
      expect(created.status).toBe(201);
      const activated = await request('/institutions/records/' + kind + '/' + created.body.id + '/activate', user, 'POST', { version: created.body.version });
      expect(activated.status).toBe(201);
      return activated.body;
    };
    const department = await active('departments', {});
    const programme = await active('programmes', { institutionType: 'PROFESSIONAL', departmentId: department.id, award: 'BTech', semesters: 8 });
    const batch = await active('batches', { programmeId: programme.id, capacity: 2, startDate: '2026-01-01', endDate: '2030-01-01' });
    const course = await active('courses', { credits: 4, internalMax: 20, externalMax: 60, practicalMax: 20, passPercent: 40, externalPassPercent: 40, practicalPassPercent: 40 });
    const offering = await active('offerings', { courseId: course.id, batchId: batch.id, semester: 1, teacherId: staff, capacity: 1 });
    await active('registrations', { studentId: child, offeringId: offering.id, joinedOn: '2026-01-01' });
    expect((await request('/institutions/options', teacher)).status).toBe(200);
    const marks = { studentId: child, offeringId: offering.id, attempt: 1, internal: 18, external: 50, practical: 17, assessedOn: '2026-11-01' };
    const draft = await request('/institutions/records/results', teacher, 'POST', { data: { name: 'Database semester result', data: marks } });
    expect(draft.status).toBe(201);
    expect((await request('/institutions/personal', studentUser)).body.transcripts.filter((row: any) => row.batchId === batch.id)).toHaveLength(0);
    expect((await request('/institutions/records/results/' + draft.body.id + '/publish', teacher, 'POST', { version: draft.body.version + 1 })).status).toBe(409);
    const published = await request('/institutions/records/results/' + draft.body.id + '/publish', teacher, 'POST', { version: draft.body.version });
    expect(published.status).toBe(201);
    expect(published.body.data.snapshot).toMatchObject({ grade: 'A+', earnedCredits: 4, points: 9 });
    for (const user of [studentUser, parent]) {
      const progress = await request('/institutions/personal?studentId=' + child, user);
      expect(progress.status).toBe(200);
      expect(progress.body.transcripts.find((row: any) => row.batchId === batch.id)).toMatchObject({ cgpa: 9, earnedCredits: 4 });
    }
    expect((await request('/institutions/personal?studentId=' + child, otherParent)).status).toBe(403);
    expect((await request('/institutions/records/results', otherTeacher)).body.items).toHaveLength(0);
    expect((await request('/institutions/records/results/' + draft.body.id, outsider, 'PATCH', { data: { name: 'Foreign edit', data: marks, version: published.body.version } })).status).toBe(404);
    expect((await request('/institutions/records/results/' + draft.body.id, teacher, 'PATCH', { data: { name: 'Published edit', data: marks, version: published.body.version } })).status).toBe(409);
    const original = process.env.DATABASE_URL;
    process.env.DATABASE_URL = url;
    const fresh = new PrismaService(new TenantService());
    try {
      await fresh.$connect();
      if (original === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = original;
      const saved = await fresh.institutionRecord.findUnique({ where: { id: draft.body.id } });
      expect(saved?.data).toMatchObject({ snapshot: { points: 9, earnedCredits: 4 } });
      const mis = await request('/institutions/mis');
      expect(mis.body.transcripts.find((row: any) => row.studentId === child)).toMatchObject({ cgpa: 9 });
    } finally {
      if (original === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = original;
      await fresh.$disconnect();
    }
  });

  it('issues exactly one transfer certificate under concurrent requests and clears the student placement', async () => {
    const pupil = await db.student.create({ data: {
      tenantId: tenant, firstName: 'Transfer', lastName: 'Fixture',
      admissionNumber: 'TC-' + id(), dateOfBirth: new Date('2016-01-01'),
      admissionDate: new Date('2026-01-01'), gender: 'FEMALE',
      currentClassId: cls,
    } });
    const body = { data: { studentId: pupil.id, type: 'TRANSFER', remarks: 'School transfer requested' } };
    const results = await Promise.all([
      request('/operations/certificates', principal, 'POST', body),
      request('/operations/certificates', principal, 'POST', body),
    ]);
    expect(results.map(result => result.status).sort()).toEqual([201, 409]);
    expect(await db.issuedCertificate.count({ where: { tenantId: tenant, studentId: pupil.id, type: 'TRANSFER' } })).toBe(1);
    expect(await db.student.findUnique({ where: { id: pupil.id } })).toMatchObject({ status: 'TRANSFERRED', currentClassId: null, currentStreamId: null });
  });

  it('connects platform school, account and subscription administration across schools', async () => {
    let planId: string | undefined;
    let createdTenant: string | undefined;
    try {
      expect((await request('/admin/schools', principal)).status).toBe(403);
      const school = await request('/admin/schools', platformAdmin, 'POST', { data: {
        name: 'Provisioned school', subdomain: 'qa-' + id(), contactEmail: 'office@example.test', contactPhone: '0000000000',
      } });
      expect(school.status).toBe(201);
      createdTenant = school.body.id;
      expect(await db.school.count({ where: { tenantId: createdTenant } })).toBe(1);
      const account = await request('/admin/users', platformAdmin, 'POST', { data: {
        tenantId: createdTenant, email: id() + '@example.test', firstName: 'New', lastName: 'Principal', role: 'PRINCIPAL', password: 'Test-password-1234',
      } });
      expect(account.status).toBe(201);
      expect((await request('/admin/users', platformAdmin)).body.find((u: any) => u.id === account.body.id)).not.toHaveProperty('passwordHash');
      expect((await request('/admin/users/' + platformAdmin, platformAdmin, 'PATCH', { data: { status: 'SUSPENDED' } })).status).toBe(400);
      const plan = await request('/subscriptions/plans', platformAdmin, 'POST', {
        name: 'Test plan', slug: 'qa-' + id(), price: 120000, maxStudents: 100, maxStaff: 10,
        features: [], trialDays: 0, smsCredits: 0, maxStorageMB: 0,
      });
      expect(plan.status).toBe(201);
      planId = plan.body.id;
      expect(plan.body).toMatchObject({ trialDays: 0, smsCredits: 0, maxStorageMB: 0 });
      const subscription = await request('/subscriptions', platformAdmin, 'POST', { tenantId: createdTenant, planId });
      expect(subscription.status).toBe(201);
      const subscriptionId = subscription.body.id;
      expect((await request('/subscriptions/' + subscriptionId, platformAdmin)).status).toBe(200);
      expect((await request('/subscriptions?status=ACTIVE', platformAdmin)).body.every((s: any) => s.status === 'ACTIVE')).toBe(true);
      expect((await request('/subscriptions?status=TRIAL', platformAdmin)).body.some((s: any) => s.id === subscriptionId)).toBe(true);
      expect((await request('/subscriptions/' + subscriptionId + '/cancel', principal, 'POST', { reason: 'Cross-school attempt' })).status).toBe(404);
      expect((await request('/subscriptions/' + subscriptionId, platformAdmin, 'PATCH', { autoRenew: false })).status).toBe(200);
      expect((await request('/admin/subscriptions', platformAdmin)).body.some((s: any) => s.id === subscriptionId)).toBe(true);
      await db.subscription.update({ where: { id: subscriptionId }, data: { status: 'EXPIRED' } });
      expect((await request('/subscriptions?includeExpired=false', platformAdmin)).body.some((s: any) => s.id === subscriptionId)).toBe(false);
      expect((await request('/subscriptions?includeExpired=true', platformAdmin)).body.some((s: any) => s.id === subscriptionId)).toBe(true);
      expect((await request('/subscriptions?status=EXPIRED', platformAdmin)).body.some((s: any) => s.id === subscriptionId)).toBe(true);
      expect((await request('/admin/users/' + account.body.id, platformAdmin, 'PATCH', { data: { status: 'SUSPENDED' } })).status).toBe(200);
      expect((await request('/workspace/overview', account.body.id)).status).toBe(401);
    } finally {
      if (createdTenant) await db.tenant.delete({ where: { id: createdTenant } });
      if (planId) await db.plan.deleteMany({ where: { id: planId } });
    }
  });

  it('serves plan discovery before the subscription ID route', async () => {
    const plan = await db.plan.create({ data: {
      name: 'Inactive QA plan', slug: 'qa-' + id(), price: 0, maxStudents: 10, maxStaff: 2, features: [], isActive: false,
    } });
    try {
    const result = await request('/subscriptions/plans?activeOnly=true', principal);
    expect(result.status).toBe(200);
    expect(Array.isArray(result.body)).toBe(true);
    expect(result.body.some((row: any) => row.id === plan.id)).toBe(false);
    expect((await request('/subscriptions/plans?activeOnly=false', principal)).body.some((row: any) => row.id === plan.id)).toBe(true);
    expect((await request('/subscriptions/plans?activeOnly=invalid', principal)).status).toBe(400);
    } finally { await db.plan.delete({ where: { id: plan.id } }); }
  });

  it('requires authentication and denies cross-tenant records', async () => {
    expect((await request('/workspace/students', '')).status).toBe(401);
    expect((await request('/workspace/student/' + child, outsider)).status).toBe(404);
  });
  it('persists admissions, portfolios, absences and substitutions across fresh service/database connections', async () => {
    const application = await request('/operations/admissions', principal, 'POST', { data: {
      schoolId: school, firstName: 'Durable', lastName: 'Applicant', dateOfBirth: '2020-01-01',
      gender: 'FEMALE', grade: 'Class 1', guardianName: 'Test Guardian',
      guardianEmail: 'durability@example.test', guardianPhone: '0000000000',
    } });
    expect(application.status).toBe(201);
    expect((await request('/operations/admissions', parent)).status).toBe(403);
    const achievement = await request('/operations/portfolio', teacher, 'POST', { data: {
      studentId: child, title: 'Durable achievement', category: 'ACADEMIC', achievedOn: '2026-11-19',
    } });
    expect(achievement.status).toBe(201);
    expect((await request('/operations/portfolio', parent, 'POST', { data: {
      studentId: child, title: 'Cannot self award', category: 'ACADEMIC', achievedOn: '2026-11-19',
    } })).status).toBe(403);
    expect((await request('/operations/portfolio', otherParent)).body.map((r:any)=>r.id)).not.toContain(achievement.body.id);
    const absence = await request('/operations/absences', parent, 'POST', { data: {
      studentId: child, startDate: '2026-12-01', endDate: '2026-12-02', reason: 'Family appointment',
    } });
    expect(absence.status).toBe(201);
    expect((await request('/operations/absences', otherParent, 'POST', { data: {
      studentId: child, startDate: '2026-12-01', endDate: '2026-12-02', reason: 'Wrong family',
    } })).status).toBe(403);
    expect((await request('/operations/absences', parent, 'POST', { data: {
      studentId: child, startDate: '2026-12-02', endDate: '2026-12-01', reason: 'Invalid dates',
    } })).status).toBe(400);
    expect((await request('/operations/absences', parent, 'POST', { data: {
      studentId: child, startDate: '2026-12-01T12:00:00Z', endDate: '2026-12-02', reason: 'Use calendar dates',
    } })).status).toBe(400);
    expect((await request('/operations/absences', parent, 'POST', { data: {
      studentId: child, startDate: '2026-12-01', endDate: '2027-02-01', reason: 'Range too long',
    } })).status).toBe(400);
    const lesson = await db.timetableEntry.findFirstOrThrow({where:{tenantId:tenant,teacherId:staff}});
    const dutyLesson = await db.timetableEntry.create({data:{
      tenantId:tenant, teacherId:otherStaff, classId:cls, subjectId:subject,
      dayOfWeek:1, period:'9', startTime:'14:00', endTime:'14:45',
    }});
    const duty = await request('/operations/substitutions', principal, 'POST', {data:{
      timetableEntryId:dutyLesson.id,teacherId:staff,date:'2026-11-23',notes:'Saved cover instructions',
    }});
    expect(duty.status).toBe(201);
    expect((await request('/operations/substitutions', parent)).status).toBe(403);
    expect((await request('/operations/substitutions', principal, 'POST', {data:{
      timetableEntryId:lesson.id,teacherId:otherStaff,date:'2026-11-23',
    }})).status).toBe(409);
    const previous = process.env.DATABASE_URL;
    process.env.DATABASE_URL = url;
    const reopened = new PrismaService(tenants);
    await reopened.$connect();
    if(previous === undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=previous;
    try {
      await inTenant(async()=>{
        const fresh = new OperationsService(reopened,tenants,{} as any);
        const manager = {userId:principal,role:'PRINCIPAL'};
        expect((await fresh.list(manager,'admissions')).map((r:any)=>r.id)).toContain(application.body.id);
        expect((await fresh.list({userId:parent,role:'PARENT'},'portfolio')).map((r:any)=>r.id)).toContain(achievement.body.id);
        expect((await fresh.list({userId:parent,role:'PARENT'},'absences')).map((r:any)=>r.id)).toContain(absence.body.id);
        expect((await fresh.list({userId:teacher,role:'TEACHER'},'substitutions')).map((r:any)=>r.id)).toContain(duty.body.id);
      });
    } finally {
      await reopened.$disconnect();
      await db.substitutionDuty.delete({where:{id:duty.body.id}});
      await db.timetableEntry.delete({where:{id:dutyLesson.id}});
    }
  });
  it('rejects unknown attendance codes and saves only the authenticated student without fabricated fallbacks', async()=>{
    expect((await request('/check-in/scan',studentUser,'POST',{token:'unknown-student'})).status).toBe(400);
    expect((await request('/check-in/sessions',teacher,'POST',{classId:otherClass})).status).toBe(403);
    const opened=await request('/check-in/sessions',teacher,'POST',{classId:cls});
    expect(opened.status).toBe(201);
    expect((await request('/check-in/scan',parent,'POST',{token:opened.body.token})).status).toBe(403);
    const results=await Promise.all([1,2].map(()=>request('/check-in/scan',studentUser,'POST',{token:opened.body.token})));
    expect(results.map(r=>r.status)).toEqual([201,201]);
    const date=results[0].body.date;
    expect(await db.attendanceRecord.count({where:{tenantId:tenant,studentId:child,date:new Date(date)}})).toBe(1);
    await request('/check-in/sessions/'+opened.body.id+'/close',teacher,'POST');
    expect((await request('/check-in/scan',studentUser,'POST',{token:opened.body.token})).status).toBe(404);
    await db.attendanceRecord.deleteMany({where:{tenantId:tenant,studentId:child,date:new Date(date)}});
  });
  it('saves real parent meetings and prevents concurrent reservations, foreign access and local-only minutes', async()=>{
    const day=new Date();day.setUTCDate(day.getUTCDate()+14);
    const date=day.toISOString().slice(0,10);
    const available=await request('/bookings/availability',teacher,'POST',{
      dayOfWeek:day.getUTCDay()||7,startTime:'15:00',endTime:'16:00',slotDuration:30,
    });
    expect(available.status).toBe(201);
    const payload={studentId:child,teacherId:staff,bookingDate:date,startTime:'15:00',endTime:'15:30',topic:'Saved consultation'};
    const reservations=await Promise.all([1,2].map(()=>request('/parent-portal/bookings',parent,'POST',payload)));
    expect(reservations.map(r=>r.status).sort()).toEqual([201,409]);
    const reservation=reservations.find(r=>r.status===201)!.body;
    expect((await request('/bookings/'+reservation.id,otherParent)).status).toBe(403);
    expect((await request('/bookings/'+reservation.id,outsider)).status).toBe(404);
    expect((await request('/bookings/'+reservation.id,parent,'PATCH',{teacherNotes:'Forged minutes'})).status).toBe(403);
    expect((await request('/bookings/'+reservation.id,teacher,'PATCH',{teacherNotes:'Review reading practice',meetingLink:'https://meet.example.test/school'})).status).toBe(200);
    expect((await request('/bookings/'+reservation.id+'/confirm',teacher,'POST')).status).toBe(201);
    const read=await request('/bookings/'+reservation.id,parent);
    expect(read.body).toMatchObject({status:'CONFIRMED',teacherNotes:'Review reading practice',meetingLink:'https://meet.example.test/school'});
    const previous=process.env.DATABASE_URL;process.env.DATABASE_URL=url;
    const reopened=new PrismaService(tenants);
    await reopened.$connect();
    if(previous===undefined)delete process.env.DATABASE_URL;else process.env.DATABASE_URL=previous;
    try {
      await inTenant(async()=>expect(await new BookingsService(reopened,tenants,{} as any).getBooking(reservation.id)).toMatchObject({teacherNotes:'Review reading practice',status:'CONFIRMED'}));
    } finally {await reopened.$disconnect();}
    await request('/bookings/'+reservation.id+'/complete',teacher,'POST');
    expect((await request('/bookings/'+reservation.id,parent)).body.status).toBe('COMPLETED');
    // Keep unrelated notification assertions in this suite isolated.
    await db.communication.deleteMany({where:{tenantId:tenant,subject:'Parent meeting confirmed'}});
  });
  it('requires teachers to select an assigned class in original attendance APIs', async () => {
    expect((await request('/attendance/students', teacher)).status).toBe(403);
    expect((await request('/attendance/students?classId=' + otherClass, teacher)).status).toBe(403);
    expect((await request('/attendance/students?classId=' + cls, teacher)).status).toBe(200);
  });
  it('denies family attendance access to another child', async () => {
    expect(
      (await request('/attendance/students/report?studentId=' + otherChild, parent)).status
    ).toBe(403);
    expect((await request('/attendance/students/report?studentId=' + child, parent)).status).toBe(
      200
    );
  });
  it('saves attendance, counts absence once, and delivers one retry-safe family update', async () => {
    const data = {
      classId: cls,
      date: '2026-11-17',
      records: [{ studentId: child, status: 'ABSENT' }],
    };
    expect((await request('/workspace/register', teacher, 'POST', data)).status).toBe(201);
    expect((await request('/workspace/register', teacher, 'POST', data)).status).toBe(201);
    const report = await request('/attendance/students/report?studentId=' + child, parent);
    expect(report.body.summary.absent).toBe(1);
    expect(
      (await request('/workspace/notifications', parent)).body.filter(
        (m: any) => m.title === 'Attendance update'
      )
    ).toHaveLength(1);
    expect((await request('/workspace/notifications', otherParent)).body).toHaveLength(0);
  });
  it('keeps original attendance writes and shared registers on the same calendar date', async () => {
    const date = '2026-12-08';
    const saved = await request('/attendance/students/single', teacher, 'POST', {
      studentId: child, date, status: 'PRESENT',
    });
    expect(saved.status).toBe(201);
    expect(saved.body.date).toBe(date + 'T00:00:00.000Z');
    const register = await request(`/workspace/register?classId=${cls}&date=${date}`, teacher);
    expect(register.body.find((row: any) => row.id === child).status).toBe('PRESENT');
    await request('/workspace/register', teacher, 'POST', {
      classId: cls, date, records: [{ studentId: child, status: 'LATE' }],
    });
    const original = await request(`/attendance/students?classId=${cls}&date=${date}`, teacher);
    expect(original.body.data.filter((row: any) => row.studentId === child)).toHaveLength(1);
    expect(original.body.data.find((row: any) => row.studentId === child).status).toBe('LATE');
    const staffSaved = await request('/attendance/staff/single', principal, 'POST', {
      staffId: staff, date, status: 'PRESENT',
    });
    expect(staffSaved.status).toBe(201);
    expect(staffSaved.body.date).toBe(date + 'T00:00:00.000Z');
    const staffRows = await request(`/attendance/staff?date=${date}`, principal);
    expect(staffRows.status).toBe(200);
    expect(staffRows.body.find((row: any) => row.staffId === staff).status).toBe('PRESENT');
  });

  it('updates attendance class allocation after a same-day student move', async () => {
    const date = '2026-12-09';
    try {
      await request('/workspace/register', principal, 'POST', {
        classId: cls, date, records: [{ studentId: child, status: 'PRESENT' }],
      });
      await db.student.update({ where: { id: child }, data: { currentClassId: otherClass } });
      expect((await request('/workspace/register', principal, 'POST', {
        classId: otherClass, date, records: [{ studentId: child, status: 'LATE' }],
      })).status).toBe(201);
      const register = await request(`/workspace/register?classId=${otherClass}&date=${date}`, principal);
      expect(register.body.find((row: any) => row.id === child).status).toBe('LATE');
      const rows = await db.attendanceRecord.findMany({ where: { tenantId: tenant, studentId: child, date: new Date(date) } });
      expect(rows).toHaveLength(1);
      expect(rows[0].classId).toBe(otherClass);
    } finally {
      await db.student.update({ where: { id: child }, data: { currentClassId: cls } });
    }
  });

  it('binds homework guardian IDs to the signed-in parent and assignment to the child class', async () => {
    expect(
      (await request(`/homework/student/${otherChild}/guardian/${otherGuardian}`, parent)).status
    ).toBe(403);
    expect(
      (await request(`/homework/student/${child}/guardian/${otherGuardian}`, parent)).status
    ).toBe(403);
    expect(
      (await request(`/homework/student/${child}/guardian/${guardian}`, parent)).body.data
    ).toHaveLength(1);
    expect(
      (
        await request(
          `/homework/assignment/${assignment}/student/${otherChild}/guardian/${otherGuardian}`,
          otherParent
        )
      ).status
    ).toBe(404);
  });
  let exam: string, grade: string, card: string;
  it('persists zero marks and rejects invalid nested bulk grades', async () => {
    const created = await request('/workspace/examinations', principal, 'POST', {
      data: {
        name: 'Term assessment',
        classId: cls,
        termId: term,
        startDate: '2026-11-01',
        endDate: '2026-11-20',
        subjectId: subject,
        totalMarks: 100,
      },
    });
    expect(created.status).toBe(201);
    exam = created.body.id;
    expect(
      (
        await request('/examinations/grades/bulk', teacher, 'POST', {
          examinationId: exam,
          subjectId: subject,
          grades: [{ studentId: child, score: -1 }],
        })
      ).status
    ).toBe(400);
    const result = await request('/examinations/grades', teacher, 'POST', {
      examinationId: exam,
      subjectId: subject,
      studentId: child,
      score: 0,
    });
    expect(result.status).toBe(201);
    grade = result.body.id;
    expect(
      (await request('/examinations/grades/' + grade, teacher, 'PATCH', { score: 101 })).status
    ).toBe(400);
    expect(
      (await request('/examinations/grades/query?studentId=' + child, parent)).body
    ).toHaveLength(0);
    expect(
      (await request('/examinations/grades/query?studentId=' + otherChild, parent)).status
    ).toBe(403);
  });
  it('releases only published grades and cards, and teachers cannot self-approve', async () => {
    const generated = await request('/examinations/report-cards', principal, 'POST', {
      studentId: child,
      termId: term,
    });
    expect(generated.status).toBe(201);
    card = generated.body.id;
    expect((await request('/examinations/report-cards/' + card, parent)).status).toBe(404);
    expect(
      (await request('/examinations/report-cards?studentId=' + child + '&status=DRAFT', parent))
        .body
    ).toHaveLength(0);
    expect(
      (
        await request('/examinations/report-cards/' + card, teacher, 'PATCH', {
          status: 'PUBLISHED',
        })
      ).status
    ).toBe(403);
    expect(
      (await request('/workspace/examinations/' + exam + '/publish', principal, 'POST')).status
    ).toBe(201);
    expect(
      (await request('/examinations/grades/query?studentId=' + child, parent)).body[0].score
    ).toBe(0);
    expect(
      (await request('/examinations/grades/' + grade, teacher, 'PATCH', { score: 50 })).status
    ).toBe(400);
    expect(
      (await request('/workspace/report-cards/' + card + '/publish', principal, 'POST')).status
    ).toBe(201);
    expect((await request('/examinations/report-cards/' + card, parent)).status).toBe(200);
    expect((await request('/examinations/report-cards/' + card, otherParent)).status).toBe(403);
    const snapshot = (await request('/examinations/report-cards/' + card, parent)).body;
    expect(snapshot.gradeSnapshot).toHaveLength(1);
    expect(snapshot.grades[0].score).toBe(0);
    const laterExam = await db.examination.create({ data: { tenantId: tenant, name: 'Later published assessment', classId: cls, termId: term, isPublished: true } });
    await db.grade.create({ data: { tenantId: tenant, studentId: child, examinationId: laterExam.id, subjectId: subject, score: 100, totalMarks: 100, percentage: 100 } });
    const frozen = (await request('/examinations/report-cards/' + card, parent)).body;
    expect(frozen.grades).toHaveLength(1); expect(frozen.averagePercentage).toBe(0);
  });
  let invoice: string;
  it('accepts real invoice item DTOs and serializes concurrent term invoicing', async () => {
    const results = await Promise.all([createInvoice(), createInvoice()]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    invoice = results.find((r) => r.status === 201)!.body.id;
    expect((await request('/fees/invoices/' + invoice, parent)).status).toBe(200);
    expect((await request('/fees/invoices/' + invoice, otherParent)).status).toBe(403);
    expect((await request('/fees/invoices', teacher)).status).toBe(403);
  });
  it('makes simultaneous full-payment retries idempotent without double collection', async () => {
    const payment = { invoiceId: invoice, amount: 10000, reference: id(), paymentMethod: 'CASH' };
    const results = await Promise.all([
      request('/fees/payments', principal, 'POST', payment),
      request('/fees/payments', principal, 'POST', payment),
    ]);
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    expect(results[0].body.id).toBe(results[1].body.id);
    expect((await request('/fees/invoices/' + invoice)).body.balanceAmount).toBe(0);
    expect(
      (await request('/fees/invoices/' + invoice + '/cancel', principal, 'PATCH')).status
    ).toBe(400);
  });
  it('serializes cancellation against collection without cancelled paid invoices', async () => {
    const term = await newTerm();
    const created = await createInvoice(child, term.id);
    const invoiceId = created.body.id;
    const results = await Promise.all([
      request('/fees/invoices/' + invoiceId + '/cancel', principal, 'PATCH'),
      request('/fees/payments', principal, 'POST', {
        invoiceId,
        amount: 10000,
        reference: id(),
        paymentMethod: 'CASH',
      }),
    ]);
    expect(results.filter((r) => r.status >= 200 && r.status < 300)).toHaveLength(1);
    const saved = (await request('/fees/invoices/' + invoiceId)).body;
    expect(saved.status === 'CANCELLED' ? saved.paidAmount : saved.balanceAmount).toBe(0);
  });
  it('keeps private activity hidden and behavior notification flags reflect actual inbox delivery', async () => {
    expect(
      (
        await request('/activity-feed', teacher, 'POST', {
          studentId: child,
          activityType: 'OTHER',
          title: 'Invalid visibility',
          isVisibleToParents: 'false',
        })
      ).status
    ).toBe(400);
    const activity = await request('/activity-feed', teacher, 'POST', {
      studentId: child,
      activityType: 'OTHER',
      title: 'Private observation',
      isVisibleToParents: false,
    });
    expect(activity.status).toBe(201);
    expect(
      (await request('/workspace/notifications', parent)).body.some(
        (m: any) => m.title === 'Classroom activity'
      )
    ).toBe(false);
    expect((await request('/activity-feed/' + activity.body.id, otherTeacher)).status).toBe(403);
    expect(
      (
        await request('/activity-feed/' + activity.body.id, teacher, 'PATCH', {
          isVisibleToParents: true,
        })
      ).status
    ).toBe(200);
    expect(
      (await request('/workspace/notifications', parent)).body.some(
        (m: any) => m.title === 'Classroom activity'
      )
    ).toBe(true);
    const behavior = await request('/behavior', teacher, 'POST', {
      studentId: child,
      behaviorType: 'POSITIVE',
      category: 'OTHER',
      title: 'Helpful student',
      incidentDate: '2026-11-17',
      parentNotified: true,
    });
    expect(behavior.status).toBe(201);
    expect(behavior.body.parentNotified).toBe(true);
    expect(
      (await request('/workspace/notifications', parent)).body.some(
        (m: any) => m.title === 'Student wellbeing update'
      )
    ).toBe(true);
  });
  let privateChannel: string, otherChannel: string, privateMessage: string;
  it('initializes default chat channels once without giving parents access to the staff room', async () => {
    const results = await Promise.all([
      request('/chat/channels', parent),
      request('/chat/channels', teacher),
    ]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(results[0].body.some((c: any) => c.name === 'Staff Room')).toBe(false);
    const room = results[1].body.find((c: any) => c.name === 'Staff Room');
    expect(room).toBeDefined();
    expect((await request('/chat/channels/' + room.id + '/messages', parent)).status).toBe(403);
    expect(await db.chatChannel.count({ where: { tenantId: tenant } })).toBe(4);
  });
  it('validates channel members against tenant and restricts private reads, writes and reactions', async () => {
    expect(
      (
        await request('/chat/channels', teacher, 'POST', {
          name: 'Invalid members',
          memberUserIds: [outsider],
        })
      ).status
    ).toBe(400);
    const result = await request('/chat/channels', teacher, 'POST', {
      name: 'Private teaching group',
      memberUserIds: [otherTeacher],
    });
    expect(result.status).toBe(201);
    privateChannel = result.body.id;
    const sent = await request('/chat/channels/' + privateChannel + '/messages', teacher, 'POST', {
      content: 'Private class note',
    });
    expect(sent.status).toBe(201);
    privateMessage = sent.body.id;
    expect((await request('/chat/channels/' + privateChannel + '/messages', parent)).status).toBe(
      403
    );
    expect(
      (
        await request('/chat/channels/' + privateChannel + '/messages', parent, 'POST', {
          content: 'Forged',
        })
      ).status
    ).toBe(403);
    expect(
      (
        await request(
          '/chat/channels/' + privateChannel + '/messages/' + privateMessage + '/reactions',
          parent,
          'POST',
          { emoji: '👍' }
        )
      ).status
    ).toBe(403);
    const second = await request('/chat/channels', teacher, 'POST', { name: 'Other group' });
    otherChannel = second.body.id;
    expect(
      (
        await request('/chat/channels/' + otherChannel + '/messages', teacher, 'POST', {
          content: 'Forged reply',
          replyToId: privateMessage,
        })
      ).status
    ).toBe(400);
  });
  it('returns the latest bounded chat history and preserves simultaneous reactions', async () => {
    for (const content of ['second', 'third'])
      expect(
        (
          await request('/chat/channels/' + privateChannel + '/messages', teacher, 'POST', {
            content,
          })
        ).status
      ).toBe(201);
    const history = await request(
      '/chat/channels/' + privateChannel + '/messages?limit=2',
      teacher
    );
    expect(history.body.map((m: any) => m.content)).toEqual(['second', 'third']);
    expect(
      (await request('/chat/channels/' + privateChannel + '/messages?limit=-1', teacher)).status
    ).toBe(400);
    await Promise.all(
      [teacher, otherTeacher].map((u) =>
        request(
          '/chat/channels/' + privateChannel + '/messages/' + privateMessage + '/reactions',
          u,
          'POST',
          { emoji: '👍' }
        )
      )
    );
    expect(
      (await db.chatMessage.findUniqueOrThrow({ where: { id: privateMessage } })).reactions
    ).toEqual({ '👍': expect.arrayContaining([teacher, otherTeacher]) });
  });
  it('keeps family contacts limited to staff and direct conversations single-instance under retry', async () => {
    const contacts = await request('/chat/contacts', parent);
    expect(contacts.body.some((u: any) => ['PARENT', 'STUDENT'].includes(u.role))).toBe(false);
    expect(
      (await request('/chat/direct', parent, 'POST', { targetUserId: otherParent })).status
    ).toBe(403);
    const results = await Promise.all(
      [1, 2].map(() => request('/chat/direct', parent, 'POST', { targetUserId: teacher }))
    );
    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(results[0].body.channelId).toBe(results[1].body.channelId);
  });
  it('signs real QR JWTs and binds scans and session metadata to the actor', async () => {
    const created = await request('/attendance/qr/generate-token', teacher, 'POST', {
      classId: cls,
      type: 'class_attendance',
    });
    expect(created.status).toBe(201);
    expect(jwt.verify(created.body.token).classId).toBe(cls);
    expect(
      (await request('/attendance/qr/session/' + created.body.sessionId, otherTeacher)).status
    ).toBe(401);
    expect(
      (
        await request('/attendance/qr/scan', studentUser, 'POST', {
          token: created.body.token,
          studentId: otherChild,
        })
      ).status
    ).toBe(403);
  });
  it('rejects nonexistent calendar dates and cross-class student timetables', async () => {
    expect((await request('/attendance/students/single', principal, 'POST', {
      studentId: child, date: '2026-02-30', status: 'PRESENT',
    })).status).toBe(400);
    expect((await request('/attendance/students?date=2026-02-30', principal)).status).toBe(400);
    expect((await request('/attendance/staff/single', principal, 'POST', {
      staffId: staff, date: '2026-02-30', status: 'PRESENT',
    })).status).toBe(400);
    expect(
      (
        await request('/workspace/events', principal, 'POST', {
          data: {
            title: 'Invalid date',
            eventType: 'HOLIDAY',
            category: 'HOLIDAY',
            startDate: '2027-02-30',
            endDate: '2027-03-02',
          },
        })
      ).status
    ).toBe(400);
    expect((await request('/timetable/class/' + otherClass, studentUser)).status).toBe(403);
    expect((await request('/timetable/class/' + cls, studentUser)).status).toBe(200);
  });
  it('restricts guardian directories to assigned classes and omits sensitive staff identity fields', async () => {
    const directory = await request('/guardians', teacher);
    expect(directory.status).toBe(200);
    const expected = await db.guardian.findMany({ where: { tenantId: tenant, studentLinks: { some: { student: { currentClassId: cls, deletedAt: null } } } }, select: { id: true } });
    expect(directory.body.map((g: any) => g.id).sort()).toEqual(expected.map(g => g.id).sort());
    expect((await request('/guardians/' + otherGuardian, teacher)).status).toBe(404);
    const people = await request('/staff', teacher);
    expect(people.status).toBe(200);
    expect(
      people.body.data.every(
        (s: any) => !('panNumber' in s) && !('aadhaarLast4' in s) && !('address' in s)
      )
    ).toBe(true);
  });
  it('binds payment initiation and status to the linked family and keeps UPI intents pending', async () => {
    const t = await newTerm();
    const inv = await createInvoice(child, t.id);
    const payload = { invoiceId: inv.body.id, amount: 10000, gateway: 'UPI' };
    expect((await request('/payments-gateway/initiate', otherParent, 'POST', payload)).status).toBe(
      403
    );
    const order = await request('/payments-gateway/initiate', parent, 'POST', payload);
    expect(order.status).toBe(201);
    expect(order.body.upiIntentUri).toContain('pa=fixture-school%40upi');
    expect(
      (
        await request('/payments-gateway/status', otherParent, 'POST', {
          gatewayOrderId: order.body.gatewayOrderId,
        })
      ).status
    ).toBe(403);
    const status = await request('/payments-gateway/status', parent, 'POST', {
      gatewayOrderId: order.body.gatewayOrderId,
    });
    expect(status.status).toBe(201);
    expect(status.body.status).toBe('PENDING');
    expect((await request('/fees/invoices/' + inv.body.id)).body.paidAmount).toBe(0);
  });
  it('keeps billed school routing after a pupil transfers and blocks cross-school reconciliation', async () => {
    const schoolB = await db.school.create({ data: { tenantId: tenant, name: 'Separate receiving school', schoolType: 'PRIVATE',
      educationLevel: ['PRIMARY'], address: 'Test', city: 'Test', email: 'separate@example.test', phone: '0000000000' } });
    const classB = await db.class.create({ data: { tenantId: tenant, schoolId: schoolB.id, name: 'Separate class',
      level: 'Class 1', educationLevel: 'PRIMARY' } });
    const settings = { expectedAccountId: '', merchantName: 'Separate school fees', razorpayEnabled: false, upiVpa: 'separate-school@upi' };
    expect((await request('/payments-gateway/school-accounts/' + schoolB.id, parent, 'PUT', settings)).status).toBe(403);
    const configured = await request('/payments-gateway/school-accounts/' + schoolB.id, principal, 'PUT', settings);
    expect(configured.status).toBe(200);
    expect(configured.body).not.toHaveProperty('razorpayKeySecret');
    const oldTerm = await newTerm(), nextTerm = await newTerm();
    const original = await db.student.findUniqueOrThrow({ where: { id: child } });
    const oldInvoice = await createInvoice(child, oldTerm.id);
    expect(oldInvoice.body.paymentSchoolId).toBe(school);
    try {
      await db.student.update({ where: { id: child }, data: { currentClassId: classB.id, currentStreamId: null } });
      const nextInvoice = await createInvoice(child, nextTerm.id);
      expect(nextInvoice.body.paymentSchoolId).toBe(schoolB.id);
      const oldOrder = await request('/payments-gateway/initiate', parent, 'POST', { invoiceId: oldInvoice.body.id, gateway: 'UPI', amount: 10000 });
      const newOrder = await request('/payments-gateway/initiate', parent, 'POST', { invoiceId: nextInvoice.body.id, gateway: 'UPI', amount: 10000 });
      expect(oldOrder.status).toBe(201); expect(newOrder.status).toBe(201);
      expect(oldOrder.body.upiIntentUri).toContain('pa=fixture-school%40upi');
      expect(newOrder.body.upiIntentUri).toContain('pa=separate-school%40upi');
      const stored = await db.paymentGatewayTransaction.findFirstOrThrow({ where: { gatewayOrderId: newOrder.body.gatewayOrderId } });
      expect(stored.paymentAccountId).toBe(configured.body.id);
      expect((await request('/payments-gateway/options?invoiceId=' + nextInvoice.body.id, otherParent)).status).toBe(403);
      expect((await request('/payments-gateway/reconcile/manual', principal, 'POST', { transactionId: stored.id, invoiceId: oldInvoice.body.id })).status).toBe(400);
      expect(await db.payment.count({ where: { invoiceId: oldInvoice.body.id } })).toBe(0);
      expect(await db.payment.count({ where: { invoiceId: nextInvoice.body.id } })).toBe(0);
      expect((await request('/payments-gateway/school-accounts/' + schoolB.id, principal, 'PUT', settings)).status).toBe(409);
    } finally {
      await db.student.update({ where: { id: child }, data: { currentClassId: original.currentClassId, currentStreamId: original.currentStreamId } });
    }
  });
  it('commits captured gateway settlement and fee allocation atomically, including webhook retries', async () => {
    const t = await newTerm();
    const inv = await createInvoice(child, t.id);
    const order = await db.paymentGatewayTransaction.create({
      data: {
        tenantId: tenant,
        gateway: 'RAZORPAY',
        transactionType: 'RAZORPAY_ORDER',
        gatewayOrderId: 'order_' + id().replace(/-/g, ''),
        amount: 10000,
        currency: 'INR',
        accountReference: inv.body.id,
        invoiceId: inv.body.id,
        initiatedBy: parent,
      },
    });
    const payload = {
      entity: 'event',
      account_id: 'acc_fixture',
      contains: ['payment'],
      created_at: Math.floor(Date.now() / 1000),
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_' + id(),
            order_id: order.gatewayOrderId!,
            amount: 10000,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    };
    // Real provider envelope and noncanonical JSON bytes through the public HTTP endpoint.
    const raw = JSON.stringify(payload, null, 2);
    const signature = createHmac('sha256', secret).update(raw).digest('hex');
    const deliver = (body: string, signed: string) => fetch(base + '/payments-gateway/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': signed, Connection: 'close' },
      body,
    });
    const rejected = await deliver(raw + ' ', signature);
    expect(rejected.status).toBe(401);
    await rejected.text();
    expect(await db.payment.count({ where: { invoiceId: inv.body.id } })).toBe(0);
    const results = await Promise.all([1, 2].map(() => deliver(raw, signature)));
    for (const result of results) {
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual({ received: true });
    }
    const saved = await db.paymentGatewayTransaction.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved.isReconciled).toBe(true);
    expect(saved.paymentId).toBeTruthy();
    expect(await db.payment.count({ where: { invoiceId: inv.body.id } })).toBe(1);
    expect((await request('/fees/invoices/' + inv.body.id)).body.balanceAmount).toBe(0);
  });
  it('rolls back gateway completion when the ledger write fails, so delivery can be retried', async () => {
    const t = await newTerm();
    const inv = await createInvoice(child, t.id);
    const order = await db.paymentGatewayTransaction.create({
      data: {
        tenantId: tenant,
        gateway: 'RAZORPAY',
        transactionType: 'RAZORPAY_ORDER',
        gatewayOrderId: 'order_' + id().replace(/-/g, ''),
        amount: 10000,
        currency: 'INR',
        accountReference: inv.body.id,
        invoiceId: inv.body.id,
        initiatedBy: parent,
      },
    });
    const payload = {
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_' + id(),
            order_id: order.gatewayOrderId!,
            amount: 10000,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    };
    const fees = app.get(FeesService),
      service = app.get(PaymentsGatewayService);
    const fault = jest
      .spyOn(fees, 'recordPayment')
      .mockRejectedValueOnce(new Error('Simulated ledger connection failure'));
    try {
      await expect(inTenant(() => service.handleWebhook(payload))).rejects.toThrow(
        'Simulated ledger connection failure'
      );
    } finally {
      fault.mockRestore();
    }
    expect(
      (await db.paymentGatewayTransaction.findUniqueOrThrow({ where: { id: order.id } }))
        .callbackReceived
    ).toBe(false);
    expect((await request('/fees/invoices/' + inv.body.id)).body.paidAmount).toBe(0);
    await inTenant(() => service.handleWebhook(payload));
    expect((await request('/fees/invoices/' + inv.body.id)).body.paidAmount).toBe(10000);
  });
  it('creates student records with real date-only form values and handles duplicate admission numbers', async () => {
    const admissionNumber = 'QA' + id().replace(/-/g, '').slice(0, 12).toUpperCase();
    const payload = { admissionNumber, firstName: 'New', lastName: 'Student', dateOfBirth: '2020-02-01', gender: 'FEMALE', admissionDate: '2026-04-01', currentClassId: cls, guardians: [{ guardianId: guardian, firstName: 'Test', lastName: 'Parent', phone: '9847012345', relationship: 'MOTHER' }] };
    const created = await request('/students', principal, 'POST', payload);
    expect(created.status).toBe(201); expect(created.body.dateOfBirth.slice(0,10)).toBe('2020-02-01');
    expect((await request('/students', principal, 'POST', payload)).status).toBe(409);
    expect((await request('/students', principal, 'POST', { ...payload, admissionNumber: admissionNumber + 'X', dateOfBirth: '2020-02-30' })).status).toBe(400);
    expect((await request('/students/' + created.body.id, principal, 'PATCH', { dateOfBirth: '2020-02-02' })).status).toBe(200);
    await request('/students/' + created.body.id + '/assign-class', principal, 'POST', { classId: cls });
    await request('/students/' + created.body.id + '/assign-class', principal, 'POST', { classId: cls });
    expect(await db.enrollment.count({ where: { tenantId: tenant, studentId: created.body.id } })).toBe(1);
  });
  it('shares class chats with current families and revokes access after a class change', async () => {
    const result = await request('/chat/channels', teacher, 'POST', { name: 'Class learning', type: 'CLASS', classId: cls });
    expect(result.status).toBe(201); const channelId = result.body.id;
    expect((await request('/chat/channels', parent)).body.some((c: any) => c.id === channelId)).toBe(true);
    expect((await request('/chat/channels/' + channelId + '/messages', parent)).status).toBe(200);
    expect((await request('/chat/channels/' + channelId + '/messages', otherParent)).status).toBe(403);
    expect((await request('/chat/channels', teacher, 'POST', { name: 'Wrong class', type: 'CLASS', classId: otherClass })).status).toBe(403);
    await db.student.update({ where: { id: child }, data: { currentClassId: otherClass } });
    // The new enrollment from the previous test still belongs to this family;
    // revoke its link too before checking that stored channel membership grants nothing.
    const links = await db.guardianStudentLink.findMany({ where: { guardianId: guardian }, select: { studentId: true } });
    const placements = await db.student.findMany({ where: { id: { in: links.map(link => link.studentId) } }, select: { id: true, currentClassId: true } });
    // Restore shared fixtures even when a revocation assertion fails.
    try {
      for (const link of links) await db.student.update({ where: { id: link.studentId }, data: { currentClassId: otherClass } });
      expect((await request('/chat/channels/' + channelId + '/messages', parent)).status).toBe(403);
      expect((await request('/chat/channels', parent)).body.some((c: any) => c.id === channelId)).toBe(false);
    } finally {
      for (const placement of placements) await db.student.update({ where: { id: placement.id }, data: { currentClassId: placement.id === child ? cls : placement.currentClassId } });
    }
  });

  it('preserves teacher access after a partial staff edit',async()=>{
    expect((await request('/workspace/staff/'+staff,principal,'PATCH',{data:{phone:'9847012345'}})).status).toBe(200);
    expect((await db.staff.findUniqueOrThrow({where:{id:staff}})).isTeacher).toBe(true);
  });

  it('uploads chat files through membership checks and signs private links when messages are read',async()=>{
    const created=await request('/chat/channels',teacher,'POST',{name:'Private attachment test',type:'GROUP',memberUserIds:[parent]});
    expect(created.status).toBe(201);const channelId=created.body.id;
    const upload=async(userId:string,bytes:string)=>{
      const body=new FormData();body.append('file',new Blob([bytes],{type:'application/pdf'}),'class-notes.pdf');
      const response=await fetch(base+'/chat/channels/'+channelId+'/attachments',{method:'POST',body,headers:{Authorization:'Bearer '+jwt.sign({sub:userId,ver:0,type:'access'},{expiresIn:'5m'}),Connection:'close'}});
      return {status:response.status,body:await response.json() as {name:string;type:string;size:number;storageKey:string;url:string}};
    };
    expect((await upload(otherParent,'%PDF-1.4 fixture')).status).toBe(403);
    expect((await upload(teacher,'invalid bytes')).status).toBe(400);
    const uploaded=await upload(teacher,'%PDF-1.4 fixture');expect(uploaded.status).toBe(201);
    expect(uploaded.body.url).toBe('');
    const sent=await request('/chat/channels/'+channelId+'/messages',teacher,'POST',{content:'Class notes',attachments:[uploaded.body]});
    expect(sent.status).toBe(201);expect(sent.body.attachments[0].url).toContain('?signed=fixture');
    const stored=await db.chatMessage.findUniqueOrThrow({where:{id:sent.body.id}});
    expect((stored.attachments as any)[0].url).toBe('');
    const read=await request('/chat/channels/'+channelId+'/messages',parent);expect(read.status).toBe(200);expect(read.body[0].attachments[0].url).toContain('?signed=fixture');
    expect((await request('/chat/channels/'+channelId+'/messages',otherParent)).status).toBe(403);
    expect((await request('/chat/channels/'+channelId+'/messages',teacher,'POST',{content:'Invalid scope',attachments:[{...uploaded.body,storageKey:uploaded.body.storageKey.replace('chat-'+channelId,'chat-'+id())}]})).status).toBe(400);
    expect((await request('/chat/channels/'+channelId+'/messages',teacher,'POST',{content:'Invalid attachment',attachments:[null]})).status).toBe(400);
  });

  it('saves admission enrollment history and prevents duplicate enrollment on retry',async()=>{
    const created=await request('/operations/admissions',principal,'POST',{data:{schoolId:school,firstName:'Admitted',lastName:'Child',dateOfBirth:'2020-02-01',gender:'FEMALE',grade:'Class 1',guardianName:'New Parent',guardianEmail:'new-parent@example.test',guardianPhone:'9847012345'}});
    expect(created.status).toBe(201);
    const applicationId=created.body.id;
    expect((await request('/operations/admissions/'+applicationId+'/accept',principal,'POST',{data:{}})).status).toBe(201);
    expect((await request('/operations/admissions/'+applicationId+'/admit',principal,'POST',{data:{classId:cls,admissionNumber:'FLOW-'+id()}})).status).toBe(201);
    const application=await db.admissionRecord.findUniqueOrThrow({where:{id:applicationId}});
    expect(application.stage).toBe('ADMITTED');
    const access=application.portalAccess as any;
    expect(access.parent.status).toBe('SENT');expect(access.student.status).toBe('SENT');
    const admitted=await db.student.findUniqueOrThrow({where:{id:application.studentId!},include:{guardianLinks:{include:{guardian:true}}}});
    expect(admitted.userId).toBe(access.student.userId);
    expect(admitted.guardianLinks[0].guardian.userId).toBe(access.parent.userId);
    expect((await request('/operations/options',access.parent.userId)).body.students.map((s:any)=>s.id)).toContain(admitted.id);
    expect((await request('/operations/options',access.student.userId)).body.students.map((s:any)=>s.id)).toEqual([admitted.id]);
    expect(await db.enrollment.findMany({where:{studentId:application.studentId!}})).toEqual([expect.objectContaining({tenantId:tenant,classId:cls,academicYearId:year})]);
    expect((await request('/operations/admissions/'+applicationId+'/admit',principal,'POST',{data:{classId:cls,admissionNumber:'RETRY-'+id()}})).status).toBe(409);
    expect(await db.enrollment.count({where:{studentId:application.studentId!}})).toBe(1);
  });

  it('keeps school directory class changes and enrollment history consistent',async()=>{
    const created=await request('/workspace/students',principal,'POST',{data:{admissionNumber:'DIRECTORY-'+id(),firstName:'Directory',lastName:'Learner',dateOfBirth:'2020-01-01',admissionDate:'2026-04-01',gender:'FEMALE',currentClassId:cls}});
    expect(created.status).toBe(201);
    const studentId=created.body.id;
    expect(await db.enrollment.count({where:{studentId}})).toBe(1);
    const stream=await db.stream.create({data:{tenantId:tenant,schoolId:school,classId:cls,name:'History '+id(),capacity:30}});
    expect((await request('/workspace/streams/'+stream.id,principal,'PATCH',{data:{name:'Updated stream'}})).status).toBe(200);
    await db.student.update({where:{id:studentId},data:{currentStreamId:stream.id}});
    const transfers=await Promise.all([1,2].map(()=>request('/workspace/students/'+studentId,principal,'PATCH',{data:{currentClassId:otherClass}})));
    expect(transfers.map(r=>r.status)).toEqual([200,200]);
    expect(await db.student.findUniqueOrThrow({where:{id:studentId}})).toMatchObject({currentClassId:otherClass,currentStreamId:null});
    expect(await db.enrollment.count({where:{studentId,classId:otherClass}})).toBe(1);
    expect((await request('/workspace/students/'+studentId,principal,'PATCH',{data:{currentClassId:null}})).status).toBe(200);
    expect(await db.student.findUniqueOrThrow({where:{id:studentId}})).toMatchObject({currentClassId:null,currentStreamId:null});
    expect(await db.enrollment.count({where:{studentId}})).toBe(2);
    expect((await request('/students/'+studentId,principal,'PATCH',{currentClassId:cls})).status).toBe(200);
    expect(await db.enrollment.count({where:{studentId}})).toBe(2);
    expect((await request('/students/'+studentId,principal,'PATCH',{currentClassId:otherClass,currentStreamId:stream.id})).status).toBe(400);
  });

  it('provides scoped portal choices and lets reception staff link or remove parent accounts',async()=>{
    const receptionist=id();
    await db.user.create({data:{id:receptionist,tenantId:tenant,email:receptionist+'@example.test',firstName:'Reception',lastName:'Staff',role:'RECEPTIONIST',passwordHash:'unused'}});
    const additionalStudent=id(),inactiveStudent=id(),foreignStudent=id();
    await db.user.createMany({data:[
      {id:additionalStudent,tenantId:tenant,isActive:true},
      {id:inactiveStudent,tenantId:tenant,isActive:false},
      {id:foreignStudent,tenantId:foreignTenant,isActive:true},
    ].map(account=>({...account,email:account.id+'@example.test',firstName:'Directory',lastName:'Student',role:'STUDENT' as const,passwordHash:'unused'}))});
    const choices=await request('/workspace/guardian-accounts',receptionist);
    expect(choices.status).toBe(200);
    expect(choices.body.every((u:any)=>u.role==='PARENT'&&!('passwordHash' in u))).toBe(true);
    expect(choices.body.map((u:any)=>u.id)).toContain(parent);
    expect((await request('/workspace/staff-accounts',receptionist)).status).toBe(403);
    const studentChoices=await request('/workspace/student-accounts',receptionist);
    expect(studentChoices.status).toBe(200);
    expect(studentChoices.body.every((u:any)=>u.role==='STUDENT'&&!('passwordHash' in u))).toBe(true);
    const studentChoiceIds=studentChoices.body.map((u:any)=>u.id);
    expect(studentChoiceIds).toEqual(expect.arrayContaining([studentUser,additionalStudent]));
    expect(studentChoiceIds).not.toContain(inactiveStudent);
    expect(studentChoiceIds).not.toContain(foreignStudent);
    expect(studentChoiceIds).not.toContain(parent);
    expect((await request('/workspace/guardian-accounts',parent)).status).toBe(403);
    const created=await request('/workspace/guardians',receptionist,'POST',{data:{firstName:'New',lastName:'Guardian',phone:'9847012345',email:'clear@example.test',userId:parent}});
    expect(created.status).toBe(201);
    expect((await request('/workspace/guardians/'+created.body.id,receptionist,'PATCH',{data:{email:null,userId:null}})).status).toBe(200);
    expect(await db.guardian.findUniqueOrThrow({where:{id:created.body.id}})).toMatchObject({email:null,userId:null});
  });

  it('lets operational staff open their own support requests without editing other staff tickets',async()=>{
    const receptionist=await db.user.findFirstOrThrow({where:{tenantId:tenant,role:'RECEPTIONIST'}});
    const created=await request('/workspace/tickets',receptionist.id,'POST',{data:{subject:'Portal access',description:'Please check our portal account.',priority:'HIGH'}});
    expect(created.status).toBe(201);
    const adminTicket=await request('/workspace/tickets',principal,'POST',{data:{subject:'Admin support',description:'Admin details'}});
    expect(adminTicket.status).toBe(201);
    const own=await request('/workspace/tickets',receptionist.id);
    expect(own.body.map((ticket:any)=>ticket.id)).toEqual([created.body.id]);
    expect((await request('/workspace/tickets/'+adminTicket.body.id,receptionist.id,'PATCH',{data:{subject:'Unauthorized'}})).status).toBe(404);
    expect((await request('/workspace/tickets',parent,'POST',{data:{subject:'Denied',description:'Denied'}})).status).toBe(403);
  });

  it('checks partial calendar edits against the saved date range',async()=>{
    const event=await request('/workspace/events',principal,'POST',{data:{title:'Range test',eventType:'ACADEMIC',category:'ACADEMIC',startDate:'2027-01-10',endDate:'2027-01-12'}});
    expect(event.status).toBe(201);
    expect((await request('/workspace/events/'+event.body.id,principal,'PATCH',{data:{startDate:'2027-01-13'}})).status).toBe(400);
    expect((await request('/workspace/events/'+event.body.id,principal,'PATCH',{data:{endDate:'2027-01-09'}})).status).toBe(400);
    expect((await request('/workspace/events/'+event.body.id,principal,'PATCH',{data:{endDate:'2027-01-15'}})).status).toBe(200);
  });

  it('keeps library stock correct under concurrent borrowing and repeated returns',async()=>{
    const book=await request('/workspace/books',principal,'POST',{data:{title:'One copy',author:'Author',quantity:1}});
    expect(book.status).toBe(201);
    const borrowing=()=>request('/workspace/borrowings',principal,'POST',{data:{bookId:book.body.id,borrowerId:child,dueDate:'2030-01-01'}});
    const results=await Promise.all([borrowing(),borrowing()]);
    expect(results.map(r=>r.status).sort()).toEqual([201,400]);
    const loan=results.find(r=>r.status===201)!.body;
    const list=await request('/workspace/borrowings',principal);
    expect(list.body.find((r:any)=>r.id===loan.id).borrowerName).toBeTruthy();
    expect(list.body.find((r:any)=>r.id===loan.id).borrowerName).not.toBe(child);
    await Promise.all([1,2].map(()=>request('/workspace/borrowings/'+loan.id+'/return',principal,'POST')));
    expect(await db.book.findUniqueOrThrow({where:{id:book.body.id}})).toMatchObject({available:1,quantity:1});
    expect((await request('/workspace/books/'+book.body.id,principal,'PATCH',{data:{author:null}})).status).toBe(200);
  });

  it('connects copy barcodes, reservation queues, renewals and fine receipts to durable library and finance records',async()=>{
    const policy={dailyFine:250,graceDays:1,fineCap:1000,loanDays:14,renewalDays:7,maxRenewals:1,holdDays:3};
    expect((await request('/library/overview',librarian)).status).toBe(200);
    expect((await request('/library/policy',principal,'POST',policy)).status).toBe(201);
    expect((await request('/library/policy',studentUser,'POST',policy)).status).toBe(403);
    const title=await request('/workspace/books',principal,'POST',{data:{title:'Barcode library test',quantity:1}});expect(title.status).toBe(201);
    const overview=(await request('/library/overview')).body;
    const book=overview.books.find((b:any)=>b.id===title.body.id),copy=book.copies[0];
    expect(book.copies).toHaveLength(1);expect(copy.accessionNumber).toBeTruthy();expect(copy.barcode).toBeTruthy();
    expect((await request('/library/copies/'+copy.id,principal,'PATCH',{bookId:book.id,accessionNumber:'ACC-'+id(),barcode:'SCAN-'+copy.id})).status).toBe(200);
    const label=(await db.bookCopy.findUniqueOrThrow({where:{id:copy.id}}));
    expect((await request('/library/copies',principal,'POST',{bookId:book.id,accessionNumber:label.accessionNumber,barcode:'DUP-'+id()})).status).toBe(409);
    expect((await request('/library/loans',studentUser,'POST',{barcode:label.barcode,borrowerId:child})).status).toBe(403);
    expect((await request('/library/loans',outsider,'POST',{barcode:label.barcode,borrowerId:child})).status).toBe(404);
    const issue=await request('/library/loans',librarian,'POST',{barcode:label.barcode,borrowerId:child});expect(issue.status).toBe(201);
    let loan=await db.bookBorrowing.findUniqueOrThrow({where:{id:issue.body.id}});
    expect(loan.copyId).toBe(copy.id);expect(loan.dailyFine).toBe(250);
    expect((await request('/library/loans/'+loan.id+'/renew',studentUser,'POST',{expectedUpdatedAt:loan.updatedAt.toISOString()})).status).toBe(201);
    expect((await request('/library/loans/'+loan.id+'/renew',studentUser,'POST',{expectedUpdatedAt:loan.updatedAt.toISOString()})).status).toBe(409);
    loan=await db.bookBorrowing.findUniqueOrThrow({where:{id:loan.id}});expect(loan.renewalCount).toBe(1);
    expect((await request('/library/loans/'+loan.id+'/renew',studentUser,'POST',{expectedUpdatedAt:loan.updatedAt.toISOString()})).status).toBe(400);
    const reservation=await request('/library/reservations',principal,'POST',{bookId:book.id,studentId:otherChild});expect(reservation.status).toBe(201);
    expect((await request('/library/policy',principal,'POST',{...policy,maxRenewals:2})).status).toBe(201);
    const blockedRenewal=await request('/library/loans/'+loan.id+'/renew',studentUser,'POST',{expectedUpdatedAt:loan.updatedAt.toISOString()});
    expect(blockedRenewal.status).toBe(400);expect(blockedRenewal.body.message).toContain('reserved');
    expect((await request('/library/reservations',principal,'POST',{bookId:book.id,studentId:otherChild})).body.id).toBe(reservation.body.id);
    expect((await request('/library/reservations/'+reservation.body.id+'/cancel',studentUser,'POST')).status).toBe(403);
    await db.bookBorrowing.update({where:{id:loan.id},data:{dueDate:new Date(Date.parse(schoolDay())-5*86400000)}});
    expect((await request('/library/policy',principal,'POST',{...policy,dailyFine:9999})).status).toBe(201);
    const overdue=(await request('/library/overview',studentUser)).body.loans.find((l:any)=>l.id===loan.id);expect(overdue.assessedFine).toBe(1000);expect(overdue.status).toBe('OVERDUE');
    expect((await request('/library/loans/'+loan.id+'/collect',principal,'POST',{amount:1000,paymentMethod:'CASH',idempotencyKey:id()})).status).toBe(400);
    const returned=await Promise.all([request('/workspace/borrowings/'+loan.id+'/return',principal,'POST'),request('/library/loans/'+loan.id+'/return',principal,'POST')]);
    expect(returned.map(r=>r.status)).toEqual([201,201]);
    expect((await db.bookBorrowing.findUniqueOrThrow({where:{id:loan.id}})).fine).toBe(1000);
    expect(await db.libraryReservation.findUniqueOrThrow({where:{id:reservation.body.id}})).toMatchObject({status:'READY',copyId:copy.id});
    expect(await db.book.findUniqueOrThrow({where:{id:book.id}})).toMatchObject({quantity:1,available:0});
    expect((await request('/library/loans',principal,'POST',{barcode:label.barcode,borrowerId:child})).status).toBe(400);
    const mine=(await request('/library/overview',studentUser)).body;
    expect(mine.reservations.some((r:any)=>r.studentId===otherChild)).toBe(false);expect(mine.loans.every((r:any)=>r.borrowerId===child)).toBe(true);
    const payment={amount:400,paymentMethod:'CASH',idempotencyKey:id()};
    const paid=await Promise.all([request('/library/loans/'+loan.id+'/collect',principal,'POST',payment),request('/library/loans/'+loan.id+'/collect',principal,'POST',payment)]);
    expect(paid.map(r=>r.status)).toEqual([201,201]);expect(paid[0].body.id).toBe(paid[1].body.id);
    expect((await request('/library/loans/'+loan.id+'/collect',principal,'POST',{...payment,amount:500})).status).toBe(409);
    expect((await request('/library/loans/'+loan.id+'/collect',principal,'POST',{amount:700,paymentMethod:'CASH',idempotencyKey:id()})).status).toBe(400);
    const remaining={amount:600,paymentMethod:'UPI',reference:'BANK-'+id(),idempotencyKey:id()};
    expect((await request('/library/loans/'+loan.id+'/collect',principal,'POST',{...remaining,reference:''})).status).toBe(400);
    const bank=await db.financeAccount.findUniqueOrThrow({where:{tenantId_code:{tenantId:tenant,code:'1010'}}});
    const closed=await db.financeBankStatement.create({data:{tenantId:tenant,accountId:bank.id,reference:'Library closed period '+id(),startDate:new Date('2020-01-01'),endDate:new Date(Date.now()+86400000),openingBalance:0,closingBalance:0,status:'CLOSED',createdBy:principal}});
    expect((await request('/library/loans/'+loan.id+'/collect',principal,'POST',remaining)).status).toBe(409);
    expect(await db.libraryFinePayment.count({where:{tenantId:tenant,borrowingId:loan.id}})).toBe(1);
    expect((await db.bookBorrowing.findUniqueOrThrow({where:{id:loan.id}})).finePaid).toBe(400);
    await db.financeBankStatement.update({where:{id:closed.id},data:{status:'OPEN'}});
    expect((await request('/library/loans/'+loan.id+'/collect',principal,'POST',remaining)).status).toBe(201);
    expect(await db.libraryFinePayment.count({where:{tenantId:tenant,borrowingId:loan.id}})).toBe(2);
    expect((await db.bookBorrowing.findUniqueOrThrow({where:{id:loan.id}})).finePaid).toBe(1000);
    const journals=await db.financeJournal.findMany({where:{tenantId:tenant,source:'LIBRARY_FINE',sourceId:{in:paid.map(p=>p.body.id)}},include:{lines:true}});
    expect(journals).toHaveLength(1);expect(journals[0].lines.reduce((n,l)=>n+l.debit-l.credit,0)).toBe(0);
    const fulfilled=await request('/library/loans',principal,'POST',{barcode:label.barcode,borrowerId:otherChild});expect(fulfilled.status).toBe(201);
    expect((await db.libraryReservation.findUniqueOrThrow({where:{id:reservation.body.id}})).status).toBe('FULFILLED');
    await request('/library/loans/'+fulfilled.body.id+'/return',principal,'POST');
    const hold=await request('/library/reservations',studentUser,'POST',{bookId:book.id});expect(hold.status).toBe(201);
    const waiting=await request('/library/reservations',principal,'POST',{bookId:book.id,studentId:otherChild});
    await db.libraryReservation.update({where:{id:hold.body.id},data:{expiresAt:new Date(Date.now()-1000)}});
    await request('/library/overview');
    expect((await db.libraryReservation.findUniqueOrThrow({where:{id:hold.body.id}})).status).toBe('EXPIRED');
    expect((await db.libraryReservation.findUniqueOrThrow({where:{id:waiting.body.id}})).status).toBe('READY');
    expect((await request('/library/reservations/'+waiting.body.id+'/cancel',principal,'POST')).status).toBe(201);
    expect((await request('/library/copies/'+copy.id+'/withdraw',principal,'POST')).status).toBe(201);
    expect(await db.book.findUniqueOrThrow({where:{id:book.id}})).toMatchObject({quantity:0,available:0});
    expect((await request('/workspace/books/'+book.id,principal,'PATCH',{data:{title:'Empty catalog title',quantity:0}})).status).toBe(200);
    expect(await db.bookCopy.count({where:{tenantId:tenant,bookId:book.id,status:'AVAILABLE'}})).toBe(0);
    expect((await request('/library/overview',parent)).status).toBe(403);
  });

  it('connects saved transport setup to student assignments, trips and family tracking',async()=>{
    const vehicle=await request('/workspace/vehicles',principal,'POST',{data:{registrationNumber:'QA-'+id(),capacity:20,status:'ACTIVE'}});
    expect(vehicle.status).toBe(201);
    const route=await request('/workspace/routes',principal,'POST',{data:{name:'Saved route',vehicleId:vehicle.body.id}});
    expect(route.status).toBe(201);
    const savedRoutes=await request('/operations-transport/routes',principal);
    expect(savedRoutes.body.find((r:any)=>r.id===route.body.id).vehicle.id).toBe(vehicle.body.id);
    const stop=await request('/operations-transport/stops',principal,'POST',{data:{routeId:route.body.id,name:'Home stop',sequence:1,latitude:9.95,longitude:76.34,scheduledTime:'08:00'}});
    expect(stop.status).toBe(201);
    expect((await request('/operations/travel-assignments',principal,'POST',{data:{studentId:child,routeId:route.body.id,stopId:stop.body.id}})).status).toBe(201);
    const trip=await request('/operations-transport/trips',principal,'POST',{data:{routeId:route.body.id,direction:'MORNING_PICKUP'}});
    expect(trip.status).toBe(201);
    expect((await request('/operations-transport/trips/'+trip.body.id+'/location',principal,'POST',{data:{latitude:9.95,longitude:76.34,accuracy:10,speed:20}})).status).toBe(201);
    expect((await request('/operations-transport/tracking/'+child,parent)).body).toMatchObject({assignment:{routeName:'Saved route'},trip:{id:trip.body.id,latitude:9.95,longitude:76.34}});
    expect((await request('/operations-transport/tracking/'+child,otherParent)).status).toBe(403);
    expect((await request('/operations-transport/trips/'+trip.body.id+'/passenger',principal,'POST',{data:{studentId:child,status:'BOARDED'}})).status).toBe(201);
    expect((await request('/operations-transport/trips/'+trip.body.id+'/end',principal,'POST')).status).toBe(409);
    expect((await request('/operations-transport/trips/'+trip.body.id+'/passenger',principal,'POST',{data:{studentId:child,status:'DROPPED'}})).status).toBe(201);
    expect((await request('/operations-transport/trips/'+trip.body.id+'/end',principal,'POST')).status).toBe(201);
    expect((await request('/operations-transport/tracking/'+child,parent)).body.trip).toBeNull();
  });

  it('saves zero inventory counts and rejects negative stock',async()=>{
    const item=await request('/workspace/inventory',principal,'POST',{data:{name:'Art supplies',quantity:5,reorderLevel:2}});
    expect(item.status).toBe(201);
    expect((await request('/workspace/inventory/'+item.body.id,principal,'PATCH',{data:{quantity:0}})).status).toBe(200);
    expect((await request('/workspace/inventory/'+item.body.id,principal,'PATCH',{data:{quantity:-1}})).status).toBe(400);
    expect(await db.inventoryItem.findUniqueOrThrow({where:{id:item.body.id}})).toMatchObject({quantity:0});
  });

  const browserTest = process.env.SCHOOL_UI_BASE_URL ? it : it.skip;
  browserTest('persists browser-created students and shares saved attendance with the family', async () => {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ headless: true });
    const errors: string[] = [];
    const output = '../../qa/functionality-real-browser';
    await mkdir(output, { recursive: true });
    async function pageFor(user: string) {
      const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 1000 } });
      await context.addCookies([{ name: 'accessToken',
        value: jwt.sign({ sub: user, ver: 0, type: 'access' }, { expiresIn: '10m' }),
        url: process.env.SCHOOL_UI_BASE_URL!, httpOnly: true, sameSite: 'Lax' }]);
      await context.route('**/api/v1/**', async route => {
        const url = new URL(route.request().url());
        const response = await route.fetch({ url: base + url.pathname.replace(/^\/api\/v1/, '') + url.search });
        await route.fulfill({ response });
      });
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      return page;
    }
    try {
      await db.student.update({ where: { id: child }, data: { currentClassId: cls } });
      const page = await pageFor(principal);
      const admissionNumber = 'BROWSER-' + id();
      await page.goto(process.env.SCHOOL_UI_BASE_URL + '/school/students');
      await page.getByRole('button', { name: 'Add student', exact: true }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Admission no.').fill(admissionNumber);
      await dialog.getByLabel('First name').fill('Browser');
      await dialog.getByLabel('Last name').fill('Learner');
      await dialog.getByLabel('Date of birth').fill('2018-04-12');
      await dialog.getByLabel('Admission date').fill('2026-11-18');
      await dialog.getByLabel('Gender').selectOption('FEMALE');
      await dialog.getByRole('button', { name: /More details/ }).click();
      await dialog.getByLabel('Class', { exact: true }).selectOption(cls);
      await dialog.getByRole('button', { name: 'Create record', exact: true }).click();
      await dialog.waitFor({ state: 'hidden' });
      const pupil = await db.student.findUniqueOrThrow({ where: { tenantId_admissionNumber: { tenantId: tenant, admissionNumber } } });
      expect(pupil.currentClassId).toBe(cls);
      expect(await db.enrollment.count({ where: { tenantId: tenant, studentId: pupil.id } })).toBe(1);
      await page.reload();
      await page.getByRole('searchbox', { name: 'Search Students' }).fill(admissionNumber);
      await page.getByRole('button', { name: 'View Browser Learner', exact: true }).waitFor();
      await page.screenshot({ path: output + '/saved-student.png', fullPage: true });

      const date = '2026-12-11';
      await page.goto(process.env.SCHOOL_UI_BASE_URL + '/school/attendance');
      await page.getByLabel('Class', { exact: true }).selectOption(cls);
      await page.getByLabel('Register date').fill(date);
      await page.getByLabel('Attendance for Browser Learner', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Mark all present', exact: true }).click();
      await page.getByRole('button', { name: 'Save register', exact: true }).click();
      await page.getByRole('status').filter({ hasText: 'records saved successfully' }).waitFor();
      expect(await db.attendanceRecord.count({ where: { tenantId: tenant, studentId: { in: [child, pupil.id] }, date: new Date(date), status: 'PRESENT' } })).toBe(2);
      await page.reload();
      await page.getByLabel('Class', { exact: true }).selectOption(cls);
      await page.getByLabel('Register date').fill(date);
      await page.waitForFunction(() => {
        const input = document.querySelector('select[aria-label="Attendance for Browser Learner"]') as HTMLSelectElement | null;
        return input?.value === 'PRESENT';
      });
      const family = await pageFor(parent);
      await family.goto(process.env.SCHOOL_UI_BASE_URL + '/dashboard/attendance');
      await family.getByLabel('Viewing your child', { exact: true }).selectOption(child);
      await family.getByRole('row').filter({ hasText: /11 Dec 2026|Dec 11, 2026|11 Dec, 2026/ }).filter({ hasText: /present/i }).waitFor();
      await family.screenshot({ path: output + '/family-attendance.png', fullPage: true });
      expect(errors).toEqual([]);
      await writeFile(output + '/results.json', JSON.stringify({
        checks: ['Browser record creation persists with enrollment history', 'Reload reads saved student',
          'Attendance saves through real HTTP into PostgreSQL', 'Reload retains attendance', 'Family sees the same saved attendance'],
        records: 'Real disposable PostgreSQL records; API requests forwarded to authenticated Nest controllers',
        authentication: 'Test-issued JWTs; login-provider delivery is not exercised here', errors,
      }, null, 2));
    } finally { await browser.close(); }
  }, 90000);

  const currentBrowserTest = process.env.RUN_CURRENT_E2E === 'true' ? it : it.skip;
  currentBrowserTest('runs current Playwright workflows through the web proxy and real database', async () => {
    if (!process.env.SCHOOL_UI_BASE_URL) throw new Error('SCHOOL_UI_BASE_URL is required');
    // Fixtures belong only to this disposable tenant. No privileged public registration API is needed.
    const entry = await db.timetableEntry.findFirstOrThrow({ where: { tenantId: tenant, teacherId: staff } });
    await db.timetableEntry.deleteMany({ where: { tenantId: tenant, teacherId: otherStaff } });
    const vehicle = await db.vehicle.create({ data: { tenantId: tenant, registrationNumber: 'QA-' + id(), capacity: 20 } });
    const route = await db.route.create({ data: { tenantId: tenant, name: 'Browser school route', vehicleId: vehicle.id } });
    const stop = await db.routeStop.create({ data: { routeId: route.id, name: 'Browser home stop', sequence: 1 } });
    await db.travelAssignment.upsert({
      where: { tenantId_studentId: { tenantId: tenant, studentId: child } },
      create: { tenantId: tenant, studentId: child, routeId: route.id, stopId: stop.id },
      update: { routeId: route.id, stopId: stop.id },
    });
    const monday = new Date();
    monday.setUTCDate(monday.getUTCDate() + ((8 - monday.getUTCDay()) % 7 || 7));
    const actors = { principal, teacher, parent, student: studentUser, outsider, campusApprover, receptionist };
    const campusGraduate = await db.student.create({ data: { tenantId: tenant, admissionNumber: 'CAMPUS-GRAD-' + id(), firstName: 'Browser', lastName: 'Graduate', gender: 'OTHER', dateOfBirth: new Date('2000-01-01'), admissionDate: new Date('2020-01-01'), status: 'GRADUATED', graduationDate: new Date('2025-01-01') } });
    const notebookTask=await db.assignment.create({data:{tenantId:tenant,classId:cls,subjectId:subject,title:'Browser notebook review',description:'Upload your notebook work',dueDate:new Date('2026-12-20'),maxMarks:20,createdBy:teacher}});
    const fineBook=await request('/workspace/books',principal,'POST',{data:{title:'Browser overdue library fixture',quantity:1}});
    expect(fineBook.status).toBe(201);
    const fineCopy=await db.bookCopy.findFirstOrThrow({where:{tenantId:tenant,bookId:fineBook.body.id}});
    const fineLoan=await request('/library/loans',principal,'POST',{copyId:fineCopy.id,borrowerId:child});expect(fineLoan.status).toBe(201);
    await db.bookBorrowing.update({where:{id:fineLoan.body.id},data:{dailyFine:100,graceDays:0,fineCap:500,dueDate:new Date(Date.parse(schoolDay())-5*86400000)}});
    const tokens = Object.fromEntries(Object.entries(actors).map(([role, sub]) => [role, jwt.sign({ sub, ver: 0, type: 'access' }, { expiresIn: '15m' })]));
    const fixture = { tokens, school, classId: cls, child, staff, guardian, graduate: campusGraduate.id, coverStaff: otherStaff, entry: entry.id,
      routeName: route.name, monday: monday.toISOString().slice(0, 10), notebookTask: notebookTask.id, otherChild, fineLoan:fineLoan.body.id };
    const root = resolve(process.cwd(), '../..');
    const browserEnv: NodeJS.ProcessEnv = { ...process.env, SCHOOL_E2E_FIXTURE: JSON.stringify(fixture) };
    delete browserEnv.JEST_WORKER_ID;
    const exitCode = await new Promise<number>((resolveExit, reject) => {
      const childProcess = spawn(process.execPath, [require.resolve('@playwright/test/cli'), 'test', ...JSON.parse(process.env.SCHOOL_E2E_ARGS || '[]')], {
        cwd: root, stdio: 'inherit', env: browserEnv,
      });
      childProcess.once('error', reject);
      childProcess.once('exit', code => resolveExit(code ?? 1));
    });
    expect(exitCode).toBe(0);
    expect(await db.admissionRecord.count({ where: { tenantId: tenant, firstName: 'Browser', stage: 'ACCEPTED' } })).toBe(1);
    expect(await db.substitutionDuty.count({ where: { tenantId: tenant, notes: 'Browser verified cover', teacherId: otherStaff } })).toBe(1);
    expect(await db.parentTeacherBooking.count({ where: { tenantId: tenant, topic: 'Browser learning review', status: 'CONFIRMED' } })).toBe(1);
    expect(await db.transportJourney.count({ where: { tenantId: tenant, routeId: route.id, status: 'COMPLETED' } })).toBe(1);
    expect(await db.attendanceRecord.count({ where: { tenantId: tenant, studentId: child, status: 'PRESENT' } })).toBeGreaterThan(0);
    const notebook=await db.assignmentSubmission.findUniqueOrThrow({where:{assignmentId_studentId:{assignmentId:notebookTask.id,studentId:child}}});
    expect(notebook.status).toBe('GRADED');expect(notebook.score).toBe(17);expect(notebook.feedback).toBe('Notebook reviewed in browser');expect(notebook.attachments).toHaveLength(2);
    const collected=await db.bookBorrowing.findUniqueOrThrow({where:{id:fineLoan.body.id}});
    expect(collected.status).toBe('RETURNED');expect(collected.fine).toBe(500);expect(collected.finePaid).toBe(500);
    expect(await db.libraryFinePayment.count({where:{tenantId:tenant,borrowingId:fineLoan.body.id}})).toBe(1);
    expect((await db.book.findFirstOrThrow({where:{tenantId:tenant,title:'Browser circulation book'}})).available).toBe(0);
    const degree = await db.institutionRecord.findFirstOrThrow({ where: { tenantId: tenant, kind: 'credentials', code: 'UNI-DEGREE-001' } });
    expect(degree.status).toBe('CANCELLED');
    expect(degree.data).toMatchObject({ snapshot: { progress: { eligible: true, earnedCredits: 6, transferCredits: 2, cgpa: 9 } }, revocation: { reason: 'University approval withdrawn in browser' } });
    expect((await db.institutionRecord.findFirstOrThrow({ where: { tenantId: tenant, kind: 'credentials', code: 'UNI-TRANSCRIPT-001' } })).status).toBe('ACTIVE');
    expect(await db.institutionRecord.count({ where: { tenantId: tenant, kind: 'credit-transfers', status: 'ACTIVE', name: 'Browser credit transfer' } })).toBe(1);
    const imported = await db.student.findFirstOrThrow({ where: { tenantId: tenant, admissionNumber: 'BULKUI001' }, include: { guardianLinks: true, enrollments: true } });
    expect(imported.userId).toBeNull(); expect(imported.guardianLinks).toHaveLength(2); expect(imported.enrollments).toHaveLength(1);
    expect(await db.staff.count({ where: { tenantId: tenant, staffNumber: 'BULKSTAFF001' } })).toBe(1);
    for (const [code, status] of [['UI-GATE001', 'COMPLETED'], ['UI-MED001', 'COMPLETED'], ['UI-INCIDENT001', 'COMPLETED'], ['UI-PURCHASE001', 'COMPLETED'], ['UI-ALUMNI001', 'ACTIVE'], ['UI-ENGAGEMENT001', 'COMPLETED'], ['UI-DONATION001', 'COMPLETED'], ['UI-MESSBILL001', 'PAID']]) expect((await db.campusRecord.findFirstOrThrow({ where: { tenantId: tenant, code } })).status).toBe(status);
    const purchase = await db.campusRecord.findFirstOrThrow({ where: { tenantId: tenant, code: 'UI-PURCHASE001' } });
    expect(purchase.data).toMatchObject({ quantity: 5, receivedQuantity: 5, orderTotal: 7750 });
    expect((await db.inventoryItem.findUniqueOrThrow({ where: { id: (purchase.data as any).inventoryItemId } })).quantity).toBe(5);
    const messBill = await db.campusRecord.findFirstOrThrow({ where: { tenantId: tenant, code: 'UI-MESSBILL001' } });
    expect(messBill.data).toMatchObject({ amount: 3100, paidAmount: 3100 });
    expect(await db.campusRecord.count({ where: { tenantId: tenant, parentId: messBill.id, kind: 'receipts' } })).toBe(2);
    const donation = await db.campusRecord.findFirstOrThrow({ where: { tenantId: tenant, code: 'UI-DONATION001' } });
    const browserReceipts = await db.campusRecord.findMany({ where: { tenantId: tenant, kind: 'receipts', parentId: { in: [messBill.id, donation.id] } } });
    expect(browserReceipts).toHaveLength(3);
    expect(await db.financeJournal.count({ where: { tenantId: tenant, source: 'CAMPUS_RECEIPT', sourceId: { in: browserReceipts.map(receipt => receipt.id) } } })).toBe(3);
  }, 600000);

  it('persists private notebook uploads through student submission, teacher review and published feedback', async () => {
    const task=await db.assignment.create({data:{tenantId:tenant,classId:cls,subjectId:subject,title:'Saved notebook task',description:'Show your reasoning',dueDate:new Date('2026-12-20'),maxMarks:20,createdBy:teacher}});
    const upload=async (actor:string,version='new',retained:string[]=[],bytes:Buffer|null=Buffer.from('%PDF-1.4\nNotebook test\n%%EOF'),mime='application/pdf',copies=1)=>{
      const form=new FormData();form.set('assignmentId',task.id);form.set('text','');form.set('retainAttachmentIds',JSON.stringify(retained));form.set('expectedUpdatedAt',version);
      if(bytes)for(let i=0;i<copies;i++)form.append('files',new Blob([new Uint8Array(bytes)],{type:mime}),`Notebook ${i+1}.pdf`);
      const response=await fetch(base+'/workspace/assignment-files',{method:'POST',headers:{Authorization:'Bearer '+jwt.sign({sub:actor,ver:0,type:'access'},{expiresIn:'5m'})},body:form});
      return {status:response.status,body:await response.json() as any};
    };
    expect((await upload(parent)).status).toBe(403);
    expect((await upload(outsider)).status).toBe(403);
    expect((await upload(studentUser,'new',[],Buffer.from('<html>not a PDF</html>'))).status).toBe(400);
    expect((await upload(studentUser,'new',[],Buffer.from('%PDF-1.4'), 'application/pdf',6)).status).toBe(400);
    expect((await upload(studentUser,'new',[],Buffer.alloc(5*1024*1024+1))).status).toBe(413);
    const submitted=await upload(studentUser);expect(submitted.status).toBe(201);
    const persisted=await db.assignmentSubmission.findUniqueOrThrow({where:{assignmentId_studentId:{assignmentId:task.id,studentId:child}}});
    const files=persisted.attachments as any[];expect(files).toHaveLength(1);expect(persisted.text).toBe('');
    expect(storedNotebooks.get(files[0].key)?.toString()).toContain('Notebook test');
    const own=await request('/students/me/assignments',studentUser);
    const saved=own.body.completed.find((row:any)=>row.id===task.id).submission;
    expect(saved.attachments[0].name).toBe('Notebook 1.pdf');expect(saved.attachments[0].key).toBeUndefined();
    const familyDetails=await request(`/homework/assignment/${task.id}/student/${child}/guardian/${guardian}`,parent);
    expect(familyDetails.status).toBe(200);expect(familyDetails.body.submissions[0].attachments[0].key).toBeUndefined();
    const path=`/workspace/assignment-files/${persisted.id}/${files[0].id}`;
    expect((await request(path,studentUser)).status).toBe(200);
    expect((await request(path,teacher)).body.url).toContain('signed=fixture');
    expect((await request(path,otherTeacher)).status).toBe(403);
    expect((await request(path,parent)).status).toBe(403);
    expect((await request(path,outsider)).status).toBe(404);
    expect((await request(`/workspace/assignment-files/${persisted.id}/${id()}`,teacher)).status).toBe(404);
    expect((await upload(studentUser,'new')).status).toBe(409);
    expect((await upload(studentUser,saved.updatedAt,[id()],null)).status).toBe(400);
    const replacement=await upload(studentUser,saved.updatedAt,[],Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]),'image/png');expect(replacement.status).toBe(201);
    expect(storedNotebooks.has(files[0].key)).toBe(false);
    expect((await request(path,teacher)).status).toBe(404);
    const review=(await request('/workspace/submissions',teacher)).body.find((row:any)=>row.id===persisted.id);
    expect(review.attachments).toHaveLength(1);expect(review.attachments[0].mimeType).toBe('image/png');expect(review.attachments[0].key).toBeUndefined();
    expect((await request('/workspace/submissions/'+persisted.id,teacher,'PATCH',{data:{score:19,feedback:'Clear notebook work',expectedUpdatedAt:saved.updatedAt}})).status).toBe(409);
    expect((await request('/workspace/submissions/'+persisted.id,otherTeacher,'PATCH',{data:{score:19}})).status).toBe(403);
    expect((await request('/workspace/submissions/'+persisted.id,teacher,'PATCH',{data:{score:21}})).status).toBe(400);
    expect((await request('/workspace/submissions/'+persisted.id,teacher,'PATCH',{data:{score:19,feedback:'Clear notebook work',expectedUpdatedAt:review.updatedAt}})).status).toBe(200);
    const result=(await request('/students/me/assignments',studentUser)).body.completed.find((row:any)=>row.id===task.id);
    expect(result.status).toBe('GRADED');expect(result.submission.score).toBe(19);expect(result.submission.feedback).toBe('Clear notebook work');expect(result.submission.attachments).toHaveLength(1);
    expect((await upload(studentUser,result.submission.updatedAt)).status).toBe(400);
    expect((await request('/workspace/submissions',studentUser,'POST',{data:{assignmentId:task.id,text:'Overwrite graded work'}})).status).toBe(400);
  });

  it('serializes student revisions against teacher grading without grading unseen work', async()=>{
    const task=await db.assignment.create({data:{tenantId:tenant,classId:cls,subjectId:subject,title:'Concurrent review task',description:'Explain',dueDate:new Date('2026-12-20'),maxMarks:20,createdBy:teacher}});
    expect((await request('/workspace/submissions',studentUser,'POST',{data:{assignmentId:task.id,text:'Reviewed version'}})).status).toBe(201);
    const previous=await db.assignmentSubmission.findUniqueOrThrow({where:{assignmentId_studentId:{assignmentId:task.id,studentId:child}}});
    const [revision,grade]=await Promise.all([
      request('/workspace/submissions',studentUser,'POST',{data:{assignmentId:task.id,text:'Unseen revision'}}),
      request('/workspace/submissions/'+previous.id,teacher,'PATCH',{data:{score:18,feedback:'Reviewed version feedback',expectedUpdatedAt:previous.updatedAt.toISOString()}}),
    ]);
    expect([200,400,409]).toContain(grade.status);expect([201,400,409]).toContain(revision.status);
    expect(revision.status===201&&grade.status===200).toBe(false);
    const saved=await db.assignmentSubmission.findUniqueOrThrow({where:{id:previous.id}});
    if(saved.status==='GRADED')expect(saved.text).toBe('Reviewed version');
    else{expect(saved.text).toBe('Unseen revision');expect(saved.score).toBeNull();}
  });

  it('grants shared school tools to explicitly assigned preschool teachers and revokes them when unassigned',async()=>{
    await db.timetableEntry.deleteMany({where:{teacherId:staff,tenantId:tenant}});
    await db.preschoolStaffAssignment.create({data:{tenantId:tenant,classId:cls,staffId:staff}});
    expect((await request('/workspace/classes',teacher)).body.map((row:any)=>row.id)).toEqual([cls]);
    expect((await request('/operations/options',teacher)).body.classes.map((row:any)=>row.id)).toEqual([cls]);
    await db.student.update({where:{id:child},data:{currentClassId:cls}});
    expect((await request('/operations/portfolio',teacher,'POST',{data:{studentId:child,title:'Class participation',category:'OTHER',achievedOn:'2026-11-17'}})).status).toBe(201);
    await db.preschoolStaffAssignment.deleteMany({where:{tenantId:tenant,staffId:staff}});
    expect((await request('/workspace/classes',teacher)).body).toEqual([]);
    expect((await request('/operations/options',teacher)).body.classes).toEqual([]);
    expect((await request('/operations/portfolio',teacher,'POST',{data:{studentId:child,title:'Unassigned class',category:'OTHER',achievedOn:'2026-11-17'}})).status).toBe(403);
  });

  it('previews and completes one authenticated school-wide rollover with durable history and safe retries', async () => {
    // This is intentionally last: rollover changes the fixture school's current year.
    await db.academicYear.updateMany({where:{tenantId:tenant},data:{isCurrent:false}});
    await db.academicYear.update({where:{id:year},data:{isCurrent:true,startDate:new Date('2026-01-01'),endDate:new Date('2026-12-31')}});
    await db.student.updateMany({where:{tenantId:tenant,status:'ACTIVE',deletedAt:null},data:{currentClassId:cls,currentStreamId:null}});
    const next=await db.academicYear.create({data:{tenantId:tenant,name:'Rollover target '+id(),startDate:new Date('2027-01-01'),endDate:new Date('2027-12-31')}});
    expect((await request('/academic-rollover/options',parent)).status).toBe(403);
    const options=await request('/academic-rollover/options');expect(options.status).toBe(200);
    expect(options.body.students.length).toBeGreaterThan(1);
    const decisions=options.body.students.map((student:any,index:number)=>({studentId:student.id,action:index===0?'PROMOTE':index===1?'GRADUATE':'RETAIN',...(index!==1?{classId:index===0?otherClass:cls}:{})}));
    const plan={sourceYearId:year,targetYearId:next.id,decisions};
    const preview=await request('/academic-rollover/preview',principal,'POST',plan);expect(preview.status).toBe(201);
    expect(await db.academicYearRollover.count({where:{tenantId:tenant}})).toBe(0);
    const firstStudent=decisions[0].studentId;
    await db.student.update({where:{id:firstStudent},data:{updatedAt:new Date(Date.now()+5000)}});
    expect((await request('/academic-rollover/complete',principal,'POST',{...plan,previewToken:preview.body.previewToken})).status).toBe(409);
    const fresh=await request('/academic-rollover/preview',principal,'POST',plan);expect(fresh.status).toBe(201);
    const approved={...plan,previewToken:fresh.body.previewToken};
    const complete=await request('/academic-rollover/complete',principal,'POST',approved);expect(complete.status).toBe(201);
    expect(complete.body.summary.total).toBe(decisions.length);
    const repeat=await request('/academic-rollover/complete',principal,'POST',approved);
    expect(repeat.status).toBe(201);expect(repeat.body.alreadyCompleted).toBe(true);expect(repeat.body.id).toBe(complete.body.id);
    expect(await db.enrollment.count({where:{tenantId:tenant,academicYearId:next.id}})).toBe(decisions.length-1);
    expect(await db.enrollment.count({where:{tenantId:tenant,academicYearId:year,studentId:firstStudent}})).toBeGreaterThan(0);
    expect((await db.student.findUniqueOrThrow({where:{id:decisions[1].studentId}})).status).toBe('GRADUATED');
    expect((await db.academicYear.findUniqueOrThrow({where:{id:next.id}})).isCurrent).toBe(true);
    expect(await db.term.count({where:{tenantId:tenant,isCurrent:true}})).toBe(0);
    expect(await db.academicYearRollover.count({where:{tenantId:tenant,sourceYearId:year}})).toBe(1);
  });
});
