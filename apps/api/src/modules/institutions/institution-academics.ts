import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { institutionDay, institutionTranscript } from './institution.rules';

export const academicKinds = ['academic-regulations', 'credit-transfers', 'credentials'];
const live = (row: any) => ['ACTIVE', 'COMPLETED'].includes(row.status);
const round = (value: number) => Math.round((value + Number.EPSILON) * 1000000) / 1000000;
const shown = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
export function academicDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value || value > institutionDay())
    throw new BadRequestException('Choose a valid completion date on or before today');
  return value;
}
export function validateAcademicFields(kind: string, data: any) {
  if (kind === 'academic-regulations' && (data.minimumCredits <= 0 || data.minimumInstitutionCredits > data.minimumCredits || (data.maximumStudyDays && data.maximumStudyDays < data.minimumStudyDays)))
    throw new BadRequestException('Review minimum credits, institutional credits and study duration');
  if (['credit-transfers', 'credentials'].includes(kind)) academicDate(data.completedOn);
}

// Works exclusively with saved published/approved evidence. No university preset is inferred.
export function academicProgress(records: any[], batchId: string, policy: any, cutoff: string) {
  const rules = policy?.data;
  const byId = new Map(records.map(row => [row.id, row]));
  const latest = new Map<string, any>();
  for (const row of records.filter(row => row.kind === 'results' && row.status === 'ACTIVE' && row.data.snapshot?.batchId === batchId && row.data.assessedOn <= cutoff)) {
    const key = row.data.snapshot.courseId, previous = latest.get(key);
    if (!previous || row.data.attempt > previous.data.attempt) latest.set(key, row);
  }
  const courses: any[] = [...latest.values()].map(row => ({
    ...row.data.snapshot, courseCode: row.data.snapshot.courseCode || byId.get(row.data.snapshot.courseId)?.code,
    resultId: row.id, sourceId: row.id, source: 'INSTITUTION', attempt: row.data.attempt,
    assessedOn: row.data.assessedOn, includedInGpa: true,
    marks: { internal: row.data.internal, external: row.data.external, practical: row.data.practical },
  }));
  const transfers = records.filter(row => row.kind === 'credit-transfers' && row.status === 'ACTIVE' && row.data.snapshot?.batchId === batchId && row.data.completedOn <= cutoff);
  const conflicts: string[] = [];
  for (const row of transfers) {
    const s = row.data.snapshot;
    if (courses.some(course => course.courseId === s.courseId)) { conflicts.push('Conflicting local and transferred credit: ' + s.courseName); continue; }
    courses.push({ ...s, sourceId: row.id, resultId: row.id, source: 'TRANSFER', attempt: null,
      grade: row.data.sourceGrade, percentage: null, points: row.data.gradePoints,
      earnedCredits: s.credits, passed: true, assessedOn: row.data.completedOn,
      includedInGpa: rules?.transferGpa === 'INCLUDE',
      sourceInstitution: row.data.sourceInstitution, sourceCourseCode: row.data.sourceCourseCode,
    });
  }
  courses.sort((a, b) => a.semester - b.semester || String(a.courseCode).localeCompare(String(b.courseCode)));
  const totals = (rows: any[]) => {
    const attemptedCredits = round(rows.reduce((sum, row) => sum + row.credits, 0));
    const earnedCredits = round(rows.reduce((sum, row) => sum + row.earnedCredits, 0));
    const gpaCredits = round(rows.filter(row => row.includedInGpa).reduce((sum, row) => sum + row.credits, 0));
    const weightedPoints = rows.filter(row => row.includedInGpa).reduce((sum, row) => sum + row.points * row.credits, 0);
    return { attemptedCredits, earnedCredits, gpaCredits, rawGpa: gpaCredits ? weightedPoints / gpaCredits : null, backlogs: rows.filter(row => !row.passed).length };
  };
  const total = totals(courses);
  const semesters = [...new Set(courses.map(row => row.semester))].map(semester => {
    const { rawGpa, ...values } = totals(courses.filter(row => row.semester === semester));
    return { semester, ...values, sgpa: rawGpa === null ? null : shown(rawGpa) };
  });
  const enrolment = records.find(row => row.kind === 'cohort-enrolments' && live(row) && row.data.batchId === batchId);
  const institutionalCredits = round(courses.filter(row => row.source === 'INSTITUTION').reduce((sum, row) => sum + row.earnedCredits, 0));
  const transferCredits = round(courses.filter(row => row.source === 'TRANSFER').reduce((sum, row) => sum + row.earnedCredits, 0));
  const registrations = records.filter(row => row.kind === 'registrations' && live(row) && byId.get(row.data.offeringId)?.data.batchId === batchId);
  const pendingCourses = [...new Set(registrations.map(row => byId.get(row.data.offeringId)!.data.courseId))].filter(id => !courses.some(course => course.courseId === id && course.passed));
  const expectedSessions = records.filter(row => row.kind === 'sessions' && live(row) && institutionDay(new Date(row.data.startsAt)) <= cutoff && registrations.some(registration => registration.data.offeringId === row.data.offeringId && registration.data.joinedOn <= institutionDay(new Date(row.data.startsAt))));
  const attendance = records.filter(row => row.kind === 'session-attendance' && live(row) && expectedSessions.some(session => session.id === row.data.sessionId));
  const missingAttendance = expectedSessions.filter(session => !attendance.some(row => row.data.sessionId === session.id)).length;
  const recorded = expectedSessions.length - attendance.filter(row => row.data.attendance === 'EXCUSED').length;
  const present = attendance.filter(row => ['PRESENT', 'LATE'].includes(row.data.attendance)).length;
  const attendancePercent = recorded ? present * 100 / recorded : null;
  const internshipHours = records.filter(row => row.kind === 'internships' && row.status === 'COMPLETED' && row.data.batchId === batchId && row.data.endDate <= cutoff).reduce((sum, row) => sum + row.data.completedHours, 0);
  const acceptedProject = records.some(row => row.kind === 'projects' && row.status === 'COMPLETED' && row.data.milestone === 'ACCEPTED' && byId.get(row.data.offeringId)?.data.batchId === batchId && institutionDay(new Date(row.updatedAt)) <= cutoff);
  const studyDays = enrolment ? Math.floor((Date.parse(cutoff) - Date.parse(enrolment.data.joinedOn)) / 86400000) : null;
  const checks: { label: string; passed: boolean; detail: string }[] = [];
  const check = (label: string, passed: boolean, detail: string) => checks.push({ label, passed, detail });
  check('Active reviewed university rules', !!rules && policy.status === 'ACTIVE', rules ? rules.university + ' · ' + rules.regulation : 'Activate university regulations for this cohort');
  check('Cohort enrolment and completion date', studyDays !== null && studyDays >= 0, enrolment ? enrolment.data.joinedOn + ' → ' + cutoff : 'No active/completed cohort enrolment');
  check('Published academic evidence', courses.length > 0, courses.length + ' course(s)');
  check('No outstanding registered courses or backlogs', !pendingCourses.length && !total.backlogs && !conflicts.length, pendingCourses.length + ' pending course(s); ' + total.backlogs + ' backlog(s)' + (conflicts.length ? '; ' + conflicts.join('; ') : ''));
  if (rules) {
    check('Minimum earned credits', total.earnedCredits >= rules.minimumCredits, total.earnedCredits + ' / ' + rules.minimumCredits);
    check('Minimum institutional credits', institutionalCredits >= rules.minimumInstitutionCredits, institutionalCredits + ' / ' + rules.minimumInstitutionCredits);
    check('Transfer credit limit', transferCredits <= rules.maximumTransferCredits, transferCredits + ' / ' + rules.maximumTransferCredits);
    check('Transfer academic standing', courses.filter(row => row.source === 'TRANSFER').every(row => row.points >= rules.minimumTransferGradePoints), 'Minimum approved transfer grade points: ' + rules.minimumTransferGradePoints);
    check('Minimum CGPA', rules.minimumCgpa === 0 || total.rawGpa !== null && total.rawGpa >= rules.minimumCgpa, (total.rawGpa === null ? 'No GPA credits' : shown(total.rawGpa)) + ' / ' + rules.minimumCgpa);
    const missing = (rules.curriculum || []).filter((required: any) => !courses.some(course => course.courseId === required.id && course.passed));
    check('Mandatory curriculum courses', !missing.length, missing.length ? missing.map((row: any) => row.code).join(', ') : 'All mandatory courses passed');
    check('Study duration', studyDays !== null && studyDays >= rules.minimumStudyDays && (!rules.maximumStudyDays || studyDays <= rules.maximumStudyDays), (studyDays ?? 'Missing enrolment') + ' days; permitted ' + rules.minimumStudyDays + '–' + (rules.maximumStudyDays || 'unlimited'));
    check('Recorded session attendance', rules.minimumAttendancePercent === 0 || !missingAttendance && attendancePercent !== null && attendancePercent >= rules.minimumAttendancePercent, (attendancePercent === null ? 'No evidence' : shown(attendancePercent) + '%') + ' / ' + rules.minimumAttendancePercent + '%; ' + missingAttendance + ' missing session record(s)');
    check('Completed internship hours', internshipHours >= rules.minimumInternshipHours, internshipHours + ' / ' + rules.minimumInternshipHours);
    check('Accepted completed project', rules.projectRequired === 'NO' || acceptedProject, acceptedProject ? 'Accepted and completed' : 'No completed accepted project');
  }
  const { rawGpa, ...displayTotals } = total;
  return { batchId, cutoff, ...displayTotals, institutionalCredits, transferCredits, cgpa: rawGpa === null ? null : shown(rawGpa), transferGpa: rules?.transferGpa || 'EXCLUDE', semesters, courses, checks, eligible: checks.every(row => row.passed), regulationId: policy?.id || null, regulationVersion: policy?.version || null };
}

export function academicTranscripts(records: any[]) {
  const groups = institutionTranscript(records);
  const pairs = new Map<string, { studentId: string; batchId: string }>();
  for (const group of groups) pairs.set(group.studentId + ':' + group.batchId, group);
  for (const row of records.filter(row => row.kind === 'credit-transfers' && row.status === 'ACTIVE')) {
    const batchId = row.data.snapshot.batchId;
    pairs.set(row.studentId + ':' + batchId, { studentId: row.studentId, batchId });
  }
  return [...pairs.values()].map(pair => {
    const own = records.filter(row => !row.studentId || row.studentId === pair.studentId);
    const policy = own.find(row => row.kind === 'academic-regulations' && row.status === 'ACTIVE' && row.data.batchId === pair.batchId)
      || own.find(row => row.kind === 'academic-regulations' && own.some(transfer => transfer.kind === 'credit-transfers' && transfer.status === 'ACTIVE' && transfer.data.snapshot?.regulationId === row.id && transfer.data.snapshot?.batchId === pair.batchId));
    const previous = groups.find(group => group.studentId === pair.studentId && group.batchId === pair.batchId);
    if (!policy && !own.some(row => row.kind === 'credit-transfers' && row.status === 'ACTIVE' && row.data.snapshot?.batchId === pair.batchId)) return previous!;
    const progress = academicProgress(own, pair.batchId, policy, institutionDay());
    const batch = own.find(row => row.kind === 'batches' && row.id === pair.batchId);
    const programme = own.find(row => row.kind === 'programmes' && row.id === batch?.data.programmeId);
    return { ...previous, ...progress, studentId: pair.studentId, batch: batch?.name || previous?.batch, programme: programme?.name || previous?.programme };
  });
}

export class InstitutionAcademics {
  constructor(private db: any, private tenantId: string) {}
  private async all(where: any): Promise<any[]> {
    const rows: any[] = await this.db.institutionRecord.findMany({ where: { ...where, tenantId: this.tenantId }, take: 20001 });
    if (rows.length > 20000) throw new BadRequestException('Academic history exceeds this report limit');
    return rows;
  }
  async evidence(studentId: string, batchId: string, cutoff = institutionDay()) {
    academicDate(cutoff);
    const student = await this.db.student.findFirst({ where: { id: studentId, tenantId: this.tenantId, deletedAt: null } });
    if (!student) throw new NotFoundException('Student not found');
    const masters = await this.all({ kind: { in: ['batches', 'programmes', 'courses', 'offerings', 'academic-regulations'] } });
    const own = await this.all({ studentId });
    const registrations = own.filter(row => row.kind === 'registrations' && live(row));
    const sessions = registrations.length ? await this.all({ kind: 'sessions', OR: registrations.map(row => ({ data: { path: ['offeringId'], equals: row.data.offeringId } })) }) : [];
    const batch = masters.find(row => row.id === batchId && row.kind === 'batches' && live(row));
    if (!batch) throw new NotFoundException('Active/completed cohort not found');
    const programme = masters.find(row => row.id === batch.data.programmeId && row.kind === 'programmes' && live(row));
    if (!programme || !['ARTS_SCIENCE', 'PROFESSIONAL', 'POLYTECHNIC'].includes(programme.data.institutionType)) throw new BadRequestException('Choose a higher education programme');
    const policy = masters.find(row => row.kind === 'academic-regulations' && row.status === 'ACTIVE' && row.data.batchId === batchId);
    const records = [...masters, ...own, ...sessions];
    return { student, batch, programme, policy, records, progress: academicProgress(records, batchId, policy, cutoff) };
  }
  async activate(row: any, refs: any, userId: string) {
    const { kind, data } = row;
    if (kind === 'academic-regulations') {
      const programme = await this.db.institutionRecord.findFirst({ where: { tenantId: this.tenantId, id: refs.batchId.data.programmeId, kind: 'programmes', status: 'ACTIVE' } });
      if (!programme || !['ARTS_SCIENCE', 'PROFESSIONAL', 'POLYTECHNIC'].includes(programme.data.institutionType)) throw new BadRequestException('University regulations require a college or polytechnic cohort');
      const codes = (data.mandatoryCourseCodes || '').split(/[,\n]+/).map((code: string) => code.trim().toUpperCase()).filter(Boolean);
      if (new Set(codes).size !== codes.length) throw new BadRequestException('Mandatory course codes must be unique');
      const courses = codes.length ? await this.all({ kind: 'courses', status: 'ACTIVE', code: { in: codes } }) : [];
      if (courses.length !== codes.length) throw new BadRequestException('Each mandatory code must identify an active saved course');
      const offerings = await this.all({ kind: 'offerings', status: { in: ['ACTIVE', 'COMPLETED'] } });
      if (courses.some(course => !offerings.some(offering => offering.data.batchId === data.batchId && offering.data.courseId === course.id))) throw new BadRequestException('Mandatory courses need an offering in this cohort');
      data.curriculum = courses.map(course => ({ id: course.id, code: course.code, name: course.name, credits: course.data.credits }));
      data.reviewedAt = new Date().toISOString(); data.reviewedBy = userId;
      await this.db.institutionRecord.updateMany({ where: { tenantId: this.tenantId, kind, status: 'ACTIVE', data: { path: ['batchId'], equals: data.batchId } }, data: { status: 'COMPLETED', version: { increment: 1 } } });
    }
    if (kind === 'results') {
      const approved = await this.all({ kind: 'credit-transfers', studentId: row.studentId, status: 'ACTIVE' });
      if (approved.some(transfer => transfer.data.snapshot?.batchId === data.snapshot.batchId && transfer.data.snapshot?.courseId === data.snapshot.courseId)) throw new ConflictException('Cancel the approved credit transfer before publishing a local result for this course');
    }
    if (kind === 'credit-transfers') {
      const offering = refs.offeringId;
      const context = await this.evidence(row.studentId, offering.data.batchId);
      if (!context.policy) throw new BadRequestException('Activate reviewed university rules first');
      if (!context.records.some(record => record.kind === 'cohort-enrolments' && live(record) && record.studentId === row.studentId && record.data.batchId === context.batch.id)) throw new BadRequestException('Student needs a cohort enrolment');
      const course = context.records.find(record => record.id === offering.data.courseId && record.kind === 'courses' && live(record));
      if (!course || course.data.credits <= 0 || data.sourceCredits < course.data.credits) throw new BadRequestException('Recognised source credits must cover the complete target course');
      if (data.gradePoints < context.policy.data.minimumTransferGradePoints) throw new BadRequestException('Approved transfer grade points are below the university minimum');
      const own = context.records.filter(record => record.studentId === row.studentId);
      if (own.some(record => record.kind === 'results' && record.status === 'ACTIVE' && record.data.snapshot?.courseId === course.id && record.data.snapshot?.batchId === context.batch.id)) throw new ConflictException('A published local attempt already exists for this target course');
      const transfers = own.filter(record => record.kind === kind && record.status === 'ACTIVE');
      if (transfers.some(record => record.data.snapshot?.batchId === context.batch.id && (record.data.snapshot?.courseId === course.id || record.data.sourceInstitution.toLowerCase() === data.sourceInstitution.toLowerCase() && record.data.sourceCourseCode.toLowerCase() === data.sourceCourseCode.toLowerCase()))) throw new ConflictException('This target or source course already has an approved transfer in this cohort');
      const credits = transfers.filter(record => record.data.snapshot?.batchId === context.batch.id).reduce((sum, record) => sum + record.data.snapshot.credits, 0);
      if (round(credits + course.data.credits) > context.policy.data.maximumTransferCredits) throw new BadRequestException('The university transfer credit limit would be exceeded');
      data.snapshot = { courseId: course.id, courseCode: course.code, courseName: course.name, credits: course.data.credits, semester: offering.data.semester, batchId: context.batch.id, batchName: context.batch.name, programmeId: context.programme.id, programmeName: context.programme.name, regulationId: context.policy.id, regulationVersion: context.policy.version, approvedAt: new Date().toISOString(), approvedBy: userId };
    }
    if (kind === 'credentials') {
      const context = await this.evidence(row.studentId, data.batchId, data.completedOn);
      if (!context.policy || !context.progress.checks.find(check => check.label === 'Cohort enrolment and completion date')?.passed || !context.progress.courses.length) throw new BadRequestException('Reviewed rules, cohort enrolment and published/approved academic evidence are required');
      if (data.documentType === 'DEGREE' && !context.progress.eligible) throw new BadRequestException('Degree eligibility failed: ' + context.progress.checks.filter(check => !check.passed).map(check => check.label).join('; '));
      if (data.documentType === 'DEGREE' && context.records.some(record => record.kind === kind && record.status === 'ACTIVE' && record.data.documentType === 'DEGREE' && record.data.batchId === data.batchId)) throw new ConflictException('An active degree is already issued for this student and cohort');
      const school = await this.db.tenant.findUnique({ where: { id: this.tenantId }, select: { name: true } });
      data.snapshot = { documentNumber: row.code, documentType: data.documentType, issuedAt: new Date().toISOString(), issuedBy: userId, institutionName: school?.name || '', student: { id: context.student.id, name: context.student.firstName + ' ' + context.student.lastName, admissionNumber: context.student.admissionNumber }, batch: { id: context.batch.id, name: context.batch.name }, programme: { id: context.programme.id, name: context.programme.name }, regulation: { id: context.policy.id, version: context.policy.version, code: context.policy.code, ...context.policy.data }, approvalReference: data.approvalReference, progress: context.progress };
    }
  }
  async close(row: any, action: string, reason?: string, userId?: string) {
    if (!academicKinds.includes(row.kind)) return;
    if (action === 'complete') throw new BadRequestException('Academic approvals and issued documents cannot be marked complete; issue, supersede or revoke them');
    if (row.kind === 'credit-transfers' && row.status === 'ACTIVE') {
      const documents = await this.all({ kind: 'credentials', studentId: row.studentId, status: 'ACTIVE' });
      if (documents.some(document => document.data.snapshot?.progress.courses.some((course: any) => course.sourceId === row.id))) throw new ConflictException('Revoke documents using this transfer before cancelling the approval');
    }
    if (row.kind === 'credentials' && row.status === 'ACTIVE') {
      if (typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 500) throw new BadRequestException('Provide a revocation reason (5–500 characters)');
      row.data.revocation = { reason: reason.trim(), revokedAt: new Date().toISOString(), revokedBy: userId };
    }
  }
}
