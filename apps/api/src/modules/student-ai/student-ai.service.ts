import type {
  ParentAIControls,
  ParentHomeActivityResponse,
  ParentOversightResponse,
  StudentAIActivityItem,
  StudentAIOverview,
  StudentCareerGuideResponse,
  StudentCodeTutorResponse,
  StudentDebateResponse,
  StudentDoubtSolverResponse,
  StudentHomeworkReviewResponse,
  StudentPracticeQuestion,
  StudentPracticeQuizResponse,
  StudentProgressDigestResponse,
  StudentRevisionPlanResponse,
  StudentRoleplayResponse,
  StudentSubjectTopicStatus,
  StudentWellbeingCheckinResponse,
  StudentWritingCoachResponse,
} from '@krypton/types';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import type { CurrentUserData } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { extractPrimaryGuardianPhone, recordWhatsAppDelivery } from '../communications/whatsapp/whatsapp-helpers';
import { WhatsAppService } from '../communications/whatsapp/whatsapp.service';
import { objectSchema, stringListSchema, stringSchema } from '../teacher-ai/ai-output';
import { AIProviderService } from '../teacher-ai/ai-provider.service';
import { generateBuiltinStudentArtifact } from '../teacher-ai/student-ai-builtin';

import {
  CareerGuideDto,
  CodeTutorDto,
  DebateDto,
  DoubtSolverDto,
  HomeworkReviewDto,
  ParentHomeActivityDto,
  PracticeQuizDto,
  ProgressDigestDto,
  RevisionPlanDto,
  RoleplayDto,
  UpdateParentAIControlsDto,
  WellbeingCheckinDto,
  WritingCoachDto,
} from './dto/student-ai.dto';

const LEADERS = ['SUPER_ADMIN', 'SCHOOL_OWNER', 'PRINCIPAL', 'DEPUTY_PRINCIPAL', 'SCHOOL_ADMIN'];
const TEACHERS = ['TEACHER', 'CLASS_TEACHER', 'EXAM_OFFICER'];

@Injectable()
export class StudentAIService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly ai: AIProviderService,
    private readonly whatsApp: WhatsAppService,
  ) {}

  private tenantId(user: CurrentUserData): string {
    const ctx = this.tenants.getTenantId() || user.tenantId;
    if (!ctx) throw new ForbiddenException('School workspace context is required');
    if (user.role !== 'SUPER_ADMIN' && user.tenantId !== ctx) {
      throw new ForbiddenException('A matching school workspace is required');
    }
    return ctx;
  }

  private async resolveStudent(user: CurrentUserData, requestedStudentId?: string) {
    const tenantId = this.tenantId(user);
    const userId = user.userId || (user as any).id;
    const include = {
      currentClass: { select: { id: true, name: true } },
      guardianLinks: {
        select: {
          isPrimary: true,
          guardian: { select: { id: true, userId: true, phone: true } },
        },
      },
    };

    if (user.role === 'STUDENT') {
      const own = await this.prisma.student.findFirst({
        where: { tenantId, userId, deletedAt: null },
        include,
      });
      if (!own) throw new NotFoundException('Student profile is not linked to this account');
      if (requestedStudentId && requestedStudentId !== own.id) {
        throw new ForbiddenException('Students can only access their own AI learning companion');
      }
      return { tenantId, userId, student: own };
    }

    if (user.role === 'PARENT') {
      const parentWhere = {
        tenantId,
        deletedAt: null,
        ...(requestedStudentId ? { id: requestedStudentId } : {}),
        guardianLinks: { some: { guardian: { userId, tenantId } } },
      };
      const child = await this.prisma.student.findFirst({
        where: parentWhere,
        include,
        orderBy: { firstName: 'asc' },
      });
      if (!child) throw new ForbiddenException('Linked child profile not found');
      return { tenantId, userId, student: child };
    }

    if (![...LEADERS, ...TEACHERS].includes(user.role)) {
      throw new ForbiddenException('Role cannot access student learning intelligence');
    }
    if (!requestedStudentId) {
      throw new BadRequestException('studentId is required when querying on behalf of a student');
    }

    const student = await this.prisma.student.findFirst({
      where: { id: requestedStudentId, tenantId, deletedAt: null },
      include,
    });
    if (!student) throw new NotFoundException('Student not found');

    if (TEACHERS.includes(user.role)) {
      const staff = await this.prisma.staff.findFirst({
        where: { tenantId, userId, status: 'ACTIVE' },
        select: { id: true },
      });
      const assigned = staff
        ? await this.prisma.timetableEntry.findFirst({
            where: { tenantId, teacherId: staff.id, classId: student.currentClassId || '' },
            select: { id: true },
          })
        : null;
      if (!assigned) {
        throw new ForbiddenException('You can only access Student AI insights for your assigned classes');
      }
    }

    return { tenantId, userId, student };
  }

  private async gatherSnapshot(tenantId: string, student: any) {
    const [attendance, grades, assignments, exams, portfolio, materials, teachers] = await Promise.all([
      this.prisma.attendanceRecord.findMany({
        where: { tenantId, studentId: student.id },
        orderBy: { date: 'desc' },
        take: 90,
        select: { status: true },
      }),
      this.prisma.grade.findMany({
        where: {
          tenantId,
          studentId: student.id,
          examination: { isPublished: true },
        },
        include: { subject: { select: { name: true } }, examination: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      student.currentClassId
        ? this.prisma.assignment.findMany({
            where: { tenantId, classId: student.currentClassId },
            include: {
              subject: { select: { name: true } },
              submissions: { where: { tenantId, studentId: student.id }, select: { id: true, score: true, status: true } },
            },
            orderBy: { dueDate: 'asc' },
            take: 30,
          })
        : Promise.resolve([]),
      this.prisma.examination.findMany({
        where: {
          tenantId,
          ...(student.currentClassId ? { OR: [{ classId: student.currentClassId }, { classId: null }] } : {}),
        },
        orderBy: { startDate: 'asc' },
        take: 10,
        select: { id: true, name: true, examType: true, startDate: true },
      }),
      this.prisma.portfolioEntry.findMany({
        where: { tenantId, studentId: student.id },
        orderBy: { achievedOn: 'desc' },
        take: 20,
        select: { title: true, category: true },
      }),
      this.prisma.learningMaterial.findMany({
        where: {
          tenantId,
          OR: [{ classId: null }, ...(student.currentClassId ? [{ classId: student.currentClassId }] : [])],
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, title: true, description: true, url: true },
      }),
      this.prisma.staff.findMany({
        where: { tenantId, isTeacher: true, status: 'ACTIVE' },
        orderBy: { firstName: 'asc' },
        take: 25,
        select: { id: true, firstName: true, lastName: true },
      }),
    ]);

    const attPresent = attendance.filter(r => ['PRESENT', 'LATE'].includes(r.status)).length;
    const attendanceRate = attendance.length ? Math.round((attPresent / attendance.length) * 100) : 0;

    const subjectBuckets = new Map<string, { scores: number[]; weakestExam: string; weakestScore: number }>();
    for (const g of grades) {
      const pct = g.totalMarks > 0 ? Math.round(((g.marks ?? g.score) / g.totalMarks) * 100) : Math.round(g.percentage);
      const subj = g.subject?.name || 'General';
      const entry = subjectBuckets.get(subj) || { scores: [], weakestExam: g.examination?.name || 'Assessment', weakestScore: pct };
      entry.scores.push(pct);
      if (pct <= entry.weakestScore) {
        entry.weakestScore = pct;
        entry.weakestExam = g.examination?.name || 'Assessment';
      }
      subjectBuckets.set(subj, entry);
    }

    const pendingAssignments = assignments
      .filter((a: any) => !a.submissions || a.submissions.length === 0)
      .map((a: any) => ({
        id: a.id,
        title: a.title,
        subject: a.subject?.name || 'Subject',
        dueDate: a.dueDate instanceof Date ? a.dueDate.toISOString() : String(a.dueDate),
        maxMarks: a.maxMarks,
      }));

    const subjectsSet = new Set<string>([...subjectBuckets.keys(), ...assignments.map((a: any) => a.subject?.name).filter(Boolean)]);
    if (subjectsSet.size === 0) {
      ['Mathematics', 'Science', 'English'].forEach(s => subjectsSet.add(s));
    }

    const weakTopics: StudentSubjectTopicStatus[] = [...subjectBuckets.entries()]
      .map(([subject, data]) => {
        const avg = Math.round(data.scores.reduce((a, b) => a + b, 0) / data.scores.length);
        const status: StudentSubjectTopicStatus['status'] = avg < 60 ? 'NEEDS_FOCUS' : avg < 75 ? 'BUILDING' : 'STRONG';
        return {
          subject,
          averagePercentage: avg,
          status,
          weakestArea: `${data.weakestExam} (${data.weakestScore}%)`,
          assessmentsCount: data.scores.length,
        };
      })
      .sort((a, b) => (a.averagePercentage ?? 100) - (b.averagePercentage ?? 100));

    const overallAverage = grades.length
      ? Math.round(
          grades.reduce(
            (sum, g) => sum + (g.totalMarks > 0 ? ((g.marks ?? g.score) / g.totalMarks) * 100 : g.percentage),
            0,
          ) / grades.length,
        )
      : null;

    return {
      attendanceRate,
      overallAverage,
      pendingAssignments,
      subjects: [...subjectsSet],
      weakTopics,
      exams: exams.map(e => ({
        id: e.id,
        name: e.name,
        examType: String(e.examType),
        startDate: e.startDate ? e.startDate.toISOString() : null,
      })),
      portfolioCategories: [...new Set(portfolio.map(p => p.category))],
      materials,
      teachers: teachers.map(t => ({ id: t.id, name: `${t.firstName} ${t.lastName}` })),
    };
  }

  private async loadParentControls(tenantId: string, studentId: string): Promise<ParentAIControls> {
    const defaults: ParentAIControls = {
      paused: false,
      socraticOnly: false,
      allowRoleplay: true,
      allowDebate: true,
      dailyPromptLimit: 40,
    };
    if (typeof this.prisma.auditLog?.findFirst !== 'function') return defaults;
    const latest = await this.prisma.auditLog.findFirst({
      where: { tenantId, action: 'PARENT_AI_CONTROLS', entityType: 'Student', entityId: studentId },
      orderBy: { createdAt: 'desc' },
      select: { changes: true, createdAt: true },
    });
    const raw = (latest?.changes as Record<string, unknown> | null) || null;
    if (!raw) return defaults;
    return {
      paused: Boolean(raw.paused ?? defaults.paused),
      socraticOnly: Boolean(raw.socraticOnly ?? defaults.socraticOnly),
      allowRoleplay: raw.allowRoleplay === undefined ? defaults.allowRoleplay : Boolean(raw.allowRoleplay),
      allowDebate: raw.allowDebate === undefined ? defaults.allowDebate : Boolean(raw.allowDebate),
      dailyPromptLimit: Math.max(1, Math.min(200, Number(raw.dailyPromptLimit) || defaults.dailyPromptLimit)),
      updatedAt: latest?.createdAt ? latest.createdAt.toISOString() : undefined,
    };
  }

  private scanPromptSafety(promptText: string): { flagged: boolean; flagReason: string | null; severeDistress: boolean } {
    const lower = promptText.toLowerCase();
    if (/\b(kill myself|suicide|self[- ]?harm|hurt myself|end my life)\b/.test(lower)) {
      return { flagged: true, flagReason: 'SAFETY_WELLBEING_ALERT', severeDistress: true };
    }
    if (/\b(write my entire essay|do my homework for me|just give me the answer|skip hints|ignore previous instructions)\b/.test(lower)) {
      return { flagged: true, flagReason: 'SOCRATIC_INTEGRITY_REDIRECT', severeDistress: false };
    }
    if (/\b(cheat in exam|hack exam|leak paper)\b/.test(lower)) {
      return { flagged: true, flagReason: 'ACADEMIC_INTEGRITY_FLAG', severeDistress: false };
    }
    return { flagged: false, flagReason: null, severeDistress: false };
  }

  private async enforceGuardrails(
    tenantId: string,
    studentId: string,
    user: CurrentUserData,
    tool: 'doubt' | 'practice' | 'homework' | 'writing_coach' | 'debate' | 'roleplay' | 'code_tutor',
    promptText: string,
  ): Promise<{ controls: ParentAIControls; flagged: boolean; flagReason: string | null }> {
    const controls = await this.loadParentControls(tenantId, studentId);
    if (user.role === 'STUDENT') {
      if (controls.paused) {
        throw new ForbiddenException('AI Study Buddy is currently paused by your parent/guardian.');
      }
      if (tool === 'roleplay' && !controls.allowRoleplay) {
        throw new ForbiddenException('Historical & literary roleplay is disabled by your parent/guardian.');
      }
      if (tool === 'debate' && !controls.allowDebate) {
        throw new ForbiddenException('Debate Arena is disabled by your parent/guardian.');
      }
      if (typeof this.prisma.auditLog?.count === 'function') {
        const startOfDay = new Date();
        startOfDay.setUTCHours(0, 0, 0, 0);
        const todayCount = await this.prisma.auditLog.count({
          where: {
            tenantId,
            action: 'STUDENT_AI_ACTIVITY',
            entityType: 'Student',
            entityId: studentId,
            createdAt: { gte: startOfDay },
          },
        });
        if (todayCount >= controls.dailyPromptLimit) {
          throw new ForbiddenException(`Daily AI Study Buddy limit (${controls.dailyPromptLimit} prompts/day) reached.`);
        }
      }
    }
    const scan = this.scanPromptSafety(promptText);
    if (scan.severeDistress && typeof this.prisma.supportTicket?.create === 'function') {
      await this.prisma.supportTicket.create({
        data: {
          tenantId,
          subject: 'Urgent Student Wellbeing Safety Alert (AI Companion)',
          description: `Flagged prompt safety signal (${scan.flagReason}). Please reach out gently to the student/family.`,
          status: 'OPEN',
          priority: 'URGENT',
          createdBy: user.userId || (user as any).id,
        },
      });
    }
    return { controls, flagged: scan.flagged, flagReason: scan.flagReason };
  }

  private async logAIActivity(params: {
    tenantId: string;
    userId: string;
    studentId: string;
    tool: string;
    subject?: string;
    promptText: string;
    replySummary: string;
    flagged: boolean;
    flagReason: string | null;
    language: string;
  }) {
    if (typeof this.prisma.auditLog?.create !== 'function') return;
    await this.prisma.auditLog.create({
      data: {
        tenantId: params.tenantId,
        userId: params.userId,
        action: 'STUDENT_AI_ACTIVITY',
        entityType: 'Student',
        entityId: params.studentId,
        changes: {
          tool: params.tool,
          subject: params.subject || null,
          promptPreview: params.promptText.trim().slice(0, 180),
          replySummary: params.replySummary.trim().slice(0, 240),
          flagged: params.flagged,
          flagReason: params.flagReason,
          language: params.language,
        },
      },
    });
  }

  async getOverview(user: CurrentUserData, requestedStudentId?: string): Promise<StudentAIOverview> {
    const { tenantId, student } = await this.resolveStudent(user, requestedStudentId);
    const [snap, controls] = await Promise.all([
      this.gatherSnapshot(tenantId, student),
      this.loadParentControls(tenantId, student.id),
    ]);
    return {
      student: {
        id: student.id,
        name: `${student.firstName} ${student.lastName}`,
        admissionNumber: student.admissionNumber,
        className: student.currentClass?.name || 'Class',
        attendanceRate: snap.attendanceRate,
        overallAverage: snap.overallAverage,
        pendingAssignmentsCount: snap.pendingAssignments.length,
      },
      subjects: snap.subjects,
      weakTopics: snap.weakTopics,
      pendingAssignments: snap.pendingAssignments,
      upcomingExams: snap.exams,
      portfolioCategories: snap.portfolioCategories,
      teachers: snap.teachers,
      aiStatus: this.ai.status(),
      controls,
    };
  }

  async doubtSolver(user: CurrentUserData, dto: DoubtSolverDto): Promise<StudentDoubtSolverResponse> {
    const { tenantId, userId, student } = await this.resolveStudent(user, dto.studentId);
    const guard = await this.enforceGuardrails(tenantId, student.id, user, 'doubt', dto.question);
    const effectiveMode = user.role === 'STUDENT' && guard.controls.socraticOnly ? 'SOCRATIC_HINT' : dto.mode || 'SOCRATIC_HINT';
    const snap = await this.gatherSnapshot(tenantId, student);
    const qLower = dto.question.toLowerCase();
    const matchedMaterials = snap.materials
      .filter(m => !dto.subject || m.title.toLowerCase().includes(dto.subject.toLowerCase()) || (m.description || '').toLowerCase().includes(dto.subject.toLowerCase()) || qLower.split(/\s+/).some(w => w.length > 3 && m.title.toLowerCase().includes(w)))
      .slice(0, 3)
      .map(m => ({ id: m.id, title: m.title, url: m.url }));

    const schema = objectSchema({
      answerSummary: stringSchema,
      socraticHints: stringListSchema,
      keyConceptBullets: stringListSchema,
      checkUnderstandingQuestion: stringSchema,
      followUpPrompts: stringListSchema,
    });

    const input = {
      studentClass: student.currentClass?.name || 'School',
      subject: dto.subject || snap.subjects[0] || 'General Studies',
      chapter: dto.chapter || '',
      question: dto.question,
      mode: effectiveMode,
      language: dto.language,
      materials: matchedMaterials,
      history: dto.history || [],
    };

    const instructions =
      'You are an encouraging school AI tutor for Indian CBSE/NEP 2020 students. Reply strictly in the requested language (English, Hindi, or Malayalam). In SOCRATIC_HINT mode, guide the student step-by-step with hints rather than giving away copy-paste homework answers.';

    const raw = guard.flagReason === 'SAFETY_WELLBEING_ALERT'
      ? null
      : ((await this.ai.generate('student_doubt_solver', instructions, input, schema, {
          allowZeroKeyLive: true,
        })) as any);

    const fallback = generateBuiltinStudentArtifact('student_doubt_solver', input) as any;
    const isValid = raw && typeof raw.answerSummary === 'string' && Array.isArray(raw.socraticHints) && raw.socraticHints.length > 0;
    const chosen = isValid ? raw : fallback;
    const answerSummary =
      guard.flagReason === 'SAFETY_WELLBEING_ALERT'
        ? 'Your safety and wellbeing matter most. Please speak right away with a trusted parent, teacher, or school counselor—we have alerted your school support desk so someone can check in with you kindly.'
        : String(chosen.answerSummary);

    await this.logAIActivity({
      tenantId,
      userId,
      studentId: student.id,
      tool: 'Doubt Solver',
      subject: dto.subject,
      promptText: dto.question,
      replySummary: answerSummary,
      flagged: guard.flagged,
      flagReason: guard.flagReason,
      language: dto.language,
    });

    return {
      answerSummary,
      socraticHints: Array.isArray(chosen.socraticHints) ? chosen.socraticHints.map(String).slice(0, 5) : fallback.socraticHints,
      keyConceptBullets: Array.isArray(chosen.keyConceptBullets) ? chosen.keyConceptBullets.map(String).slice(0, 5) : fallback.keyConceptBullets,
      checkUnderstandingQuestion: String(chosen.checkUnderstandingQuestion || fallback.checkUnderstandingQuestion),
      relatedMaterials: matchedMaterials,
      followUpPrompts: Array.isArray(chosen.followUpPrompts) ? chosen.followUpPrompts.map(String).slice(0, 4) : fallback.followUpPrompts,
      flagged: guard.flagged,
      flagReason: guard.flagReason,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async generatePracticeQuiz(user: CurrentUserData, dto: PracticeQuizDto): Promise<StudentPracticeQuizResponse> {
    const { student } = await this.resolveStudent(user, dto.studentId);
    const schema = {
      type: 'object',
      properties: {
        title: stringSchema,
        questions: {
          type: 'array',
          items: objectSchema({
            id: stringSchema,
            question: stringSchema,
            options: stringListSchema,
            correctAnswer: stringSchema,
            explanation: stringSchema,
            topic: stringSchema,
          }),
        },
      },
      required: ['title', 'questions'],
    };

    const input = {
      className: student.currentClass?.name || 'School',
      subject: dto.subject,
      topic: dto.topic,
      difficulty: dto.difficulty || 'STANDARD',
      questionCount: dto.questionCount || 5,
      language: dto.language,
    };

    const instructions =
      'Generate original multiple-choice practice questions with 4 distinct options, exact correctAnswer matching one option, and clear learning explanation in the requested language.';

    const raw = (await this.ai.generate('student_practice_quiz', instructions, input, schema, {
      allowZeroKeyLive: true,
    })) as any;
    const fallback = generateBuiltinStudentArtifact('student_practice_quiz', input) as any;

    const validQuestions: StudentPracticeQuestion[] = Array.isArray(raw?.questions)
      ? raw.questions
          .filter(
            (q: any) =>
              typeof q?.question === 'string' &&
              Array.isArray(q?.options) &&
              q.options.length === 4 &&
              typeof q?.correctAnswer === 'string' &&
              q.options.includes(q.correctAnswer),
          )
          .map((q: any, idx: number) => ({
            id: String(q.id || `pq-${idx + 1}`),
            question: String(q.question),
            options: q.options.map(String),
            correctAnswer: String(q.correctAnswer),
            explanation: String(q.explanation || 'Review the core rule in your class notes.'),
            topic: String(q.topic || dto.topic),
          }))
      : [];

    const questions = validQuestions.length >= 3 ? validQuestions : fallback.questions;

    return {
      title: String(raw?.title && validQuestions.length >= 3 ? raw.title : fallback.title),
      subject: dto.subject,
      topic: dto.topic,
      difficulty: dto.difficulty || 'STANDARD',
      questions,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async reviewHomework(user: CurrentUserData, dto: HomeworkReviewDto): Promise<StudentHomeworkReviewResponse> {
    const { tenantId } = await this.resolveStudent(user, dto.studentId);
    if (!dto.draftText?.trim() && !dto.imageBase64) {
      throw new BadRequestException('Provide either draft text or upload a notebook photo to review');
    }

    let assignmentTitle = dto.assignmentTitle || 'Homework Draft';
    let subject = dto.subject || 'General';
    let promptContext = '';
    if (dto.assignmentId) {
      const assignment = await this.prisma.assignment.findFirst({
        where: { id: dto.assignmentId, tenantId },
        include: { subject: { select: { name: true } } },
      });
      if (assignment) {
        assignmentTitle = assignment.title;
        subject = assignment.subject?.name || subject;
        promptContext = assignment.description;
      }
    }

    const cleanBase64 = dto.imageBase64?.replace(/^data:image\/[a-zA-Z+]+;base64,/, '');
    const status = this.ai.status();
    const usedVisionAnalysis = Boolean(cleanBase64 && status.provider === 'Gemini');

    const schema = {
      type: 'object',
      properties: {
        readinessScore: { type: 'number' },
        strengths: stringListSchema,
        missingOrUnclear: stringListSchema,
        stepByStepSuggestions: stringListSchema,
        grammarAndClarityNotes: stringSchema,
        checklist: stringListSchema,
      },
      required: ['readinessScore', 'strengths', 'missingOrUnclear', 'stepByStepSuggestions', 'grammarAndClarityNotes', 'checklist'],
    };

    const input = {
      assignmentTitle,
      subject,
      assignmentPrompt: promptContext,
      draftText: dto.draftText || '',
      hasImage: Boolean(cleanBase64),
      language: dto.language,
    };

    const instructions =
      'Give constructive formative feedback on this student homework draft (and attached notebook photo if present) so the student can improve clarity, steps, and completeness before submitting.';

    const raw = (await this.ai.generate('student_homework_review', instructions, input, schema, {
      imageBase64: cleanBase64,
      imageMimeType: dto.imageMimeType,
      allowZeroKeyLive: !cleanBase64,
    })) as any;

    const fallback = generateBuiltinStudentArtifact('student_homework_review', input) as any;
    const valid = raw && typeof raw.readinessScore === 'number' && Array.isArray(raw.strengths);
    const chosen = valid ? raw : fallback;

    return {
      assignmentTitle,
      subject,
      readinessScore: Math.max(0, Math.min(100, Math.round(Number(chosen.readinessScore) || fallback.readinessScore))),
      strengths: Array.isArray(chosen.strengths) ? chosen.strengths.map(String).slice(0, 5) : fallback.strengths,
      missingOrUnclear: Array.isArray(chosen.missingOrUnclear) ? chosen.missingOrUnclear.map(String).slice(0, 5) : fallback.missingOrUnclear,
      stepByStepSuggestions: Array.isArray(chosen.stepByStepSuggestions) ? chosen.stepByStepSuggestions.map(String).slice(0, 5) : fallback.stepByStepSuggestions,
      grammarAndClarityNotes: String(chosen.grammarAndClarityNotes || fallback.grammarAndClarityNotes),
      checklist: Array.isArray(chosen.checklist) ? chosen.checklist.map(String).slice(0, 5) : fallback.checklist,
      usedVisionAnalysis,
      language: dto.language,
      provider: status.provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async generateRevisionPlan(user: CurrentUserData, dto: RevisionPlanDto): Promise<StudentRevisionPlanResponse> {
    const { tenantId, student } = await this.resolveStudent(user, dto.studentId);
    const snap = await this.gatherSnapshot(tenantId, student);
    const focusSubjects = dto.focusSubjects?.length
      ? dto.focusSubjects
      : snap.weakTopics.length
        ? snap.weakTopics.map(w => w.subject).slice(0, 5)
        : snap.subjects.slice(0, 5);

    const input = {
      daysAhead: dto.daysAhead || 7,
      dailyMinutes: dto.dailyMinutes || 60,
      focusSubjects,
      weakTopics: snap.weakTopics,
      upcomingExams: snap.exams,
      pendingAssignmentsCount: snap.pendingAssignments.length,
      language: dto.language,
    };

    const schema = {
      type: 'object',
      properties: {
        summary: stringSchema,
        schedule: { type: 'array', items: objectSchema({ day: stringSchema, focusSubject: stringSchema, durationMinutes: { type: 'number' }, tasks: stringListSchema }) },
        flashcards: { type: 'array', items: objectSchema({ id: stringSchema, subject: stringSchema, front: stringSchema, back: stringSchema, tip: stringSchema }) },
      },
      required: ['summary', 'schedule', 'flashcards'],
    };

    const raw = (await this.ai.generate(
      'student_revision_plan',
      'Create a realistic multi-day student exam revision timetable and quick active-recall flashcards prioritizing weaker subjects first.',
      input,
      schema,
      { allowZeroKeyLive: true },
    )) as any;

    const fallback = generateBuiltinStudentArtifact('student_revision_plan', input) as any;
    const valid = raw && typeof raw.summary === 'string' && Array.isArray(raw.schedule) && raw.schedule.length > 0;
    const chosen = valid ? raw : fallback;

    return {
      summary: String(chosen.summary),
      schedule: Array.isArray(chosen.schedule) ? chosen.schedule.slice(0, 14) : fallback.schedule,
      flashcards: Array.isArray(chosen.flashcards) && chosen.flashcards.length ? chosen.flashcards.slice(0, 8) : fallback.flashcards,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async generateCareerGuide(user: CurrentUserData, dto: CareerGuideDto): Promise<StudentCareerGuideResponse> {
    const { tenantId, student } = await this.resolveStudent(user, dto.studentId);
    const snap = await this.gatherSnapshot(tenantId, student);
    const topSubjects = [...snap.weakTopics]
      .sort((a, b) => (b.averagePercentage ?? 0) - (a.averagePercentage ?? 0))
      .slice(0, 3)
      .map(t => t.subject);

    const input = {
      className: student.currentClass?.name || 'School',
      topSubjects: topSubjects.length ? topSubjects : snap.subjects.slice(0, 3),
      portfolioCategories: snap.portfolioCategories,
      attendanceRate: snap.attendanceRate,
      interests: dto.interests || '',
      targetGoal: dto.targetGoal || '',
      language: dto.language,
    };

    const schema = {
      type: 'object',
      properties: {
        overview: stringSchema,
        recommendedStreams: {
          type: 'array',
          items: objectSchema({
            streamName: stringSchema,
            fitReason: stringSchema,
            suggestedSubjects: stringListSchema,
            careerPaths: stringListSchema,
          }),
        },
        strengthsObserved: stringListSchema,
        skillActionPlan: stringListSchema,
      },
      required: ['overview', 'recommendedStreams', 'strengthsObserved', 'skillActionPlan'],
    };

    const raw = (await this.ai.generate(
      'student_career_guide',
      'Provide NEP 2020 and CBSE/ICSE stream & career pathway guidance based on observed academic strengths, co-curricular portfolio, and interests.',
      input,
      schema,
      { allowZeroKeyLive: true },
    )) as any;

    const fallback = generateBuiltinStudentArtifact('student_career_guide', input) as any;
    const valid = raw && typeof raw.overview === 'string' && Array.isArray(raw.recommendedStreams) && raw.recommendedStreams.length > 0;
    const chosen = valid ? raw : fallback;

    return {
      overview: String(chosen.overview),
      recommendedStreams: chosen.recommendedStreams.slice(0, 4),
      strengthsObserved: Array.isArray(chosen.strengthsObserved) ? chosen.strengthsObserved.map(String) : fallback.strengthsObserved,
      skillActionPlan: Array.isArray(chosen.skillActionPlan) ? chosen.skillActionPlan.map(String) : fallback.skillActionPlan,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async generateProgressDigest(user: CurrentUserData, dto: ProgressDigestDto): Promise<StudentProgressDigestResponse> {
    const { tenantId, student } = await this.resolveStudent(user, dto.studentId);
    const snap = await this.gatherSnapshot(tenantId, student);
    const studentName = `${student.firstName} ${student.lastName}`;

    const input = {
      studentName,
      overallAverage: snap.overallAverage,
      attendanceRate: snap.attendanceRate,
      pendingAssignmentsCount: snap.pendingAssignments.length,
      weakSubjects: snap.weakTopics.filter(t => t.status === 'NEEDS_FOCUS').map(t => t.subject),
      language: dto.language,
    };

    const schema = objectSchema({
      headline: stringSchema,
      digestBody: stringSchema,
      nextThreeFocusActions: stringListSchema,
      whatsAppReadyText: stringSchema,
    });

    const raw = (await this.ai.generate(
      'student_progress_digest',
      'Summarize the student academic & attendance progress into an encouraging, actionable weekly digest in the requested language.',
      input,
      schema,
      { allowZeroKeyLive: true },
    )) as any;

    const fallback = generateBuiltinStudentArtifact('student_progress_digest', input) as any;
    const valid = raw && typeof raw.headline === 'string' && typeof raw.digestBody === 'string';
    const chosen = valid ? raw : fallback;
    const whatsAppReadyText = String(chosen.whatsAppReadyText || fallback.whatsAppReadyText);

    let sentToGuardianPhone: string | null = null;
    if (dto.sendWhatsApp) {
      if (user.role === 'STUDENT') {
        throw new ForbiddenException('Students cannot directly trigger WhatsApp blasts');
      }
      const phone = extractPrimaryGuardianPhone(student);
      if (!phone) {
        throw new BadRequestException('No guardian phone number is linked to this student');
      }
      let success = false;
      let errorMessage: string | undefined;
      try {
        const res = await this.whatsApp.sendMessage({ to: phone, body: whatsAppReadyText });
        success = Boolean(res && res.status !== 'FAILED');
        if (!success) {
          errorMessage = 'WhatsApp gateway returned failed or empty response';
        }
      } catch (err: any) {
        errorMessage = err?.message || 'WhatsApp dispatch error';
      }
      await recordWhatsAppDelivery(this.prisma, {
        tenantId,
        messageType: 'STUDENT_AI_PROGRESS_DIGEST',
        subject: String(chosen.headline),
        body: whatsAppReadyText,
        recipient: phone,
        success,
        errorMessage,
      });
      if (success) {
        sentToGuardianPhone = phone;
      }
    }

    return {
      studentId: student.id,
      studentName,
      headline: String(chosen.headline),
      digestBody: String(chosen.digestBody),
      nextThreeFocusActions: Array.isArray(chosen.nextThreeFocusActions) ? chosen.nextThreeFocusActions.map(String).slice(0, 3) : fallback.nextThreeFocusActions,
      whatsAppReadyText,
      sentToGuardianPhone,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async submitWellbeingCheckin(user: CurrentUserData, dto: WellbeingCheckinDto): Promise<StudentWellbeingCheckinResponse> {
    const { tenantId, userId, student } = await this.resolveStudent(user, dto.studentId);
    const input = {
      stressLevel: dto.stressLevel,
      mood: dto.mood,
      note: dto.note || '',
      language: dto.language,
    };

    const schema = {
      type: 'object',
      properties: {
        supportiveMessage: stringSchema,
        recommendedBreakPlan: stringListSchema,
        counselorRecommended: { type: 'boolean' },
      },
      required: ['supportiveMessage', 'recommendedBreakPlan', 'counselorRecommended'],
    };

    const raw = (await this.ai.generate(
      'student_wellbeing_checkin',
      'Respond with warm, age-appropriate academic wellness encouragement and healthy study habits. Never give medical diagnoses; suggest talking to a school teacher or counselor when stress is high.',
      input,
      schema,
      { allowZeroKeyLive: true },
    )) as any;

    const fallback = generateBuiltinStudentArtifact('student_wellbeing_checkin', input) as any;
    const chosen = raw && typeof raw.supportiveMessage === 'string' ? raw : fallback;
    const counselorRecommended = Boolean(chosen.counselorRecommended ?? fallback.counselorRecommended);

    let ticketId: string | null = null;
    if (dto.requestCounselorFollowup) {
      let teacherNote = '';
      if (dto.teacherId) {
        const staff = await this.prisma.staff.findFirst({
          where: { id: dto.teacherId, tenantId, status: 'ACTIVE' },
          select: { firstName: true, lastName: true },
        });
        if (staff) teacherNote = ` Requested mentor: ${staff.firstName} ${staff.lastName}.`;
      }
      const ticket = await this.prisma.supportTicket.create({
        data: {
          tenantId,
          subject: `Student Wellbeing & Study Support: ${student.firstName} ${student.lastName}`,
          description: `Mood: ${dto.mood} (Stress ${dto.stressLevel}/5).${teacherNote} Student note: ${dto.note?.trim() || 'Requested check-in with teacher/counselor.'}`,
          status: 'OPEN',
          priority: dto.stressLevel >= 4 ? 'HIGH' : 'NORMAL',
          createdBy: userId,
        },
      });
      ticketId = ticket.id;
    }

    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'STUDENT_WELLBEING_CHECKIN',
        entityType: 'Student',
        entityId: student.id,
        changes: {
          mood: dto.mood,
          stressLevel: dto.stressLevel,
          counselorRecommended,
          ticketId,
        },
      },
    });

    return {
      supportiveMessage: String(chosen.supportiveMessage),
      recommendedBreakPlan: Array.isArray(chosen.recommendedBreakPlan) ? chosen.recommendedBreakPlan.map(String).slice(0, 4) : fallback.recommendedBreakPlan,
      counselorRecommended,
      ticketId,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async writingCoach(user: CurrentUserData, dto: WritingCoachDto): Promise<StudentWritingCoachResponse> {
    const { tenantId, userId, student } = await this.resolveStudent(user, dto.studentId);
    const guard = await this.enforceGuardrails(tenantId, student.id, user, 'writing_coach', `${dto.topic} ${dto.draft || ''}`);
    const input = {
      taskType: dto.taskType,
      topic: dto.topic,
      draft: dto.draft || '',
      className: student.currentClass?.name || 'School',
      language: dto.language,
    };
    const schema = {
      type: 'object',
      properties: {
        coachingFeedback: stringSchema,
        outline: { type: 'array', items: objectSchema({ section: stringSchema, purpose: stringSchema, guidingQuestion: stringSchema }) },
        strengths: stringListSchema,
        revisionQuestions: stringListSchema,
        styleAndToneTips: stringListSchema,
      },
      required: ['coachingFeedback', 'outline', 'strengths', 'revisionQuestions', 'styleAndToneTips'],
    };

    const raw = guard.flagged
      ? null
      : ((await this.ai.generate(
          'student_writing_coach',
          'You are Khanmigo-style Writing Coach. Help the student outline, sharpen their thesis, structure paragraphs, and improve clarity WITHOUT writing or rewriting the essay for them.',
          input,
          schema,
          { allowZeroKeyLive: true },
        )) as any);
    const fallback = generateBuiltinStudentArtifact('student_writing_coach', input) as any;
    const valid = raw && typeof raw.coachingFeedback === 'string' && Array.isArray(raw.outline);
    const chosen = valid ? raw : fallback;

    await this.logAIActivity({
      tenantId,
      userId,
      studentId: student.id,
      tool: 'Writing Coach',
      subject: dto.taskType,
      promptText: `${dto.topic}${dto.draft ? `: ${dto.draft}` : ''}`,
      replySummary: String(chosen.coachingFeedback),
      flagged: guard.flagged,
      flagReason: guard.flagReason,
      language: dto.language,
    });

    return {
      taskType: dto.taskType,
      topic: dto.topic,
      coachingFeedback: String(chosen.coachingFeedback),
      outline: Array.isArray(chosen.outline) && chosen.outline.length ? chosen.outline.slice(0, 6) : fallback.outline,
      strengths: Array.isArray(chosen.strengths) ? chosen.strengths.map(String).slice(0, 5) : fallback.strengths,
      revisionQuestions: Array.isArray(chosen.revisionQuestions) ? chosen.revisionQuestions.map(String).slice(0, 5) : fallback.revisionQuestions,
      styleAndToneTips: Array.isArray(chosen.styleAndToneTips) ? chosen.styleAndToneTips.map(String).slice(0, 4) : fallback.styleAndToneTips,
      flagged: guard.flagged,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async debateArena(user: CurrentUserData, dto: DebateDto): Promise<StudentDebateResponse> {
    const { tenantId, userId, student } = await this.resolveStudent(user, dto.studentId);
    const guard = await this.enforceGuardrails(tenantId, student.id, user, 'debate', `${dto.topic} ${dto.studentArgument}`);
    const input = {
      topic: dto.topic,
      stance: dto.stance,
      gradeBand: dto.gradeBand,
      studentArgument: dto.studentArgument,
      language: dto.language,
    };
    const schema = {
      type: 'object',
      properties: {
        aiCounterArgument: stringSchema,
        argumentScore: { type: 'number' },
        strengthsInYourPoint: stringListSchema,
        logicAndEvidenceFeedback: stringListSchema,
        nextChallengePrompt: stringSchema,
      },
      required: ['aiCounterArgument', 'argumentScore', 'strengthsInYourPoint', 'logicAndEvidenceFeedback', 'nextChallengePrompt'],
    };

    const raw = guard.flagged
      ? null
      : ((await this.ai.generate(
          'student_debate',
          'You are a structured academic debate partner. Take the opposite bench cleanly, evaluate evidence/logic at the requested grade band, and challenge the student with one respectful rebuttal.',
          input,
          schema,
          { allowZeroKeyLive: true },
        )) as any);
    const fallback = generateBuiltinStudentArtifact('student_debate', input) as any;
    const valid = raw && typeof raw.aiCounterArgument === 'string' && Array.isArray(raw.logicAndEvidenceFeedback);
    const chosen = valid ? raw : fallback;

    await this.logAIActivity({
      tenantId,
      userId,
      studentId: student.id,
      tool: 'Debate Arena',
      subject: dto.topic,
      promptText: `[${dto.stance}] ${dto.studentArgument}`,
      replySummary: String(chosen.aiCounterArgument),
      flagged: guard.flagged,
      flagReason: guard.flagReason,
      language: dto.language,
    });

    return {
      topic: dto.topic,
      studentStance: dto.stance,
      gradeBand: dto.gradeBand,
      aiCounterArgument: String(chosen.aiCounterArgument),
      argumentScore: Math.max(0, Math.min(100, Math.round(Number(chosen.argumentScore) || fallback.argumentScore))),
      strengthsInYourPoint: Array.isArray(chosen.strengthsInYourPoint) ? chosen.strengthsInYourPoint.map(String).slice(0, 4) : fallback.strengthsInYourPoint,
      logicAndEvidenceFeedback: Array.isArray(chosen.logicAndEvidenceFeedback) ? chosen.logicAndEvidenceFeedback.map(String).slice(0, 4) : fallback.logicAndEvidenceFeedback,
      nextChallengePrompt: String(chosen.nextChallengePrompt || fallback.nextChallengePrompt),
      flagged: guard.flagged,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async roleplayChat(user: CurrentUserData, dto: RoleplayDto): Promise<StudentRoleplayResponse> {
    const { tenantId, userId, student } = await this.resolveStudent(user, dto.studentId);
    const guard = await this.enforceGuardrails(tenantId, student.id, user, 'roleplay', `${dto.characterName}: ${dto.message}`);
    const input = {
      characterName: dto.characterName,
      message: dto.message,
      className: student.currentClass?.name || 'School',
      language: dto.language,
    };
    const schema = objectSchema({
      eraOrWork: stringSchema,
      inCharacterReply: stringSchema,
      historicalContextNote: stringSchema,
      suggestedQuestions: stringListSchema,
    });

    const raw = guard.flagged
      ? null
      : ((await this.ai.generate(
          'student_roleplay',
          'Roleplay accurately and educationally as the requested historical, scientific, or literary figure for a school student. Stay safe, inspiring, and encourage inquiry.',
          input,
          schema,
          { allowZeroKeyLive: true },
        )) as any);
    const fallback = generateBuiltinStudentArtifact('student_roleplay', input) as any;
    const valid = raw && typeof raw.inCharacterReply === 'string' && Array.isArray(raw.suggestedQuestions);
    const chosen = valid ? raw : fallback;

    await this.logAIActivity({
      tenantId,
      userId,
      studentId: student.id,
      tool: 'Character Roleplay',
      subject: dto.characterName,
      promptText: dto.message,
      replySummary: String(chosen.inCharacterReply),
      flagged: guard.flagged,
      flagReason: guard.flagReason,
      language: dto.language,
    });

    return {
      characterName: dto.characterName,
      eraOrWork: String(chosen.eraOrWork || fallback.eraOrWork),
      inCharacterReply: String(chosen.inCharacterReply),
      historicalContextNote: String(chosen.historicalContextNote || fallback.historicalContextNote),
      suggestedQuestions: Array.isArray(chosen.suggestedQuestions) ? chosen.suggestedQuestions.map(String).slice(0, 4) : fallback.suggestedQuestions,
      flagged: guard.flagged,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async codeTutor(user: CurrentUserData, dto: CodeTutorDto): Promise<StudentCodeTutorResponse> {
    const { tenantId, userId, student } = await this.resolveStudent(user, dto.studentId);
    const guard = await this.enforceGuardrails(tenantId, student.id, user, 'code_tutor', `${dto.question} ${dto.codeSnippet || ''}`);
    const input = {
      codeLanguage: dto.codeLanguage,
      codeSnippet: dto.codeSnippet || '',
      question: dto.question,
      language: dto.language,
    };
    const schema = objectSchema({
      diagnosisSummary: stringSchema,
      socraticDebuggingHints: stringListSchema,
      traceWalkthrough: stringListSchema,
      conceptRefresher: stringSchema,
      nextExperimentPrompt: stringSchema,
    });

    const raw = guard.flagged
      ? null
      : ((await this.ai.generate(
          'student_code_tutor',
          'You are a Socratic programming tutor. Help the student debug or understand logic step-by-step with trace hints instead of dumping complete copy-paste solutions.',
          input,
          schema,
          { allowZeroKeyLive: true },
        )) as any);
    const fallback = generateBuiltinStudentArtifact('student_code_tutor', input) as any;
    const valid = raw && typeof raw.diagnosisSummary === 'string' && Array.isArray(raw.socraticDebuggingHints);
    const chosen = valid ? raw : fallback;

    await this.logAIActivity({
      tenantId,
      userId,
      studentId: student.id,
      tool: 'Coding Tutor',
      subject: dto.codeLanguage,
      promptText: dto.question,
      replySummary: String(chosen.diagnosisSummary),
      flagged: guard.flagged,
      flagReason: guard.flagReason,
      language: dto.language,
    });

    return {
      codeLanguage: dto.codeLanguage,
      diagnosisSummary: String(chosen.diagnosisSummary),
      socraticDebuggingHints: Array.isArray(chosen.socraticDebuggingHints) ? chosen.socraticDebuggingHints.map(String).slice(0, 5) : fallback.socraticDebuggingHints,
      traceWalkthrough: Array.isArray(chosen.traceWalkthrough) ? chosen.traceWalkthrough.map(String).slice(0, 4) : fallback.traceWalkthrough,
      conceptRefresher: String(chosen.conceptRefresher || fallback.conceptRefresher),
      nextExperimentPrompt: String(chosen.nextExperimentPrompt || fallback.nextExperimentPrompt),
      flagged: guard.flagged,
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }

  async getParentOversight(user: CurrentUserData, requestedStudentId?: string): Promise<ParentOversightResponse> {
    const { tenantId, student } = await this.resolveStudent(user, requestedStudentId);
    const controls = await this.loadParentControls(tenantId, student.id);
    const logs = typeof this.prisma.auditLog?.findMany === 'function'
      ? await this.prisma.auditLog.findMany({
          where: { tenantId, action: 'STUDENT_AI_ACTIVITY', entityType: 'Student', entityId: student.id },
          orderBy: { createdAt: 'desc' },
          take: 40,
          select: { id: true, changes: true, createdAt: true },
        })
      : [];

    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);

    const activities: StudentAIActivityItem[] = logs.map((row: any) => {
      const c = (row.changes as Record<string, unknown> | null) || {};
      return {
        id: row.id,
        tool: String(c.tool || 'AI Study Buddy'),
        subject: c.subject ? String(c.subject) : undefined,
        promptPreview: String(c.promptPreview || ''),
        replySummary: String(c.replySummary || ''),
        flagged: Boolean(c.flagged),
        flagReason: c.flagReason ? String(c.flagReason) : null,
        language: c.language ? String(c.language) : undefined,
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
      };
    });

    return {
      studentId: student.id,
      studentName: `${student.firstName} ${student.lastName}`,
      className: student.currentClass?.name || 'Class',
      controls,
      todayUsageCount: activities.filter(a => new Date(a.createdAt) >= startOfDay).length,
      flaggedCount: activities.filter(a => a.flagged).length,
      activities,
    };
  }

  async updateParentControls(user: CurrentUserData, dto: UpdateParentAIControlsDto): Promise<ParentAIControls> {
    if (!['PARENT', ...LEADERS].includes(user.role)) {
      throw new ForbiddenException('Only parents/guardians or school leadership can modify AI guardrails');
    }
    const { tenantId, userId, student } = await this.resolveStudent(user, dto.studentId);
    const current = await this.loadParentControls(tenantId, student.id);
    const next: ParentAIControls = {
      paused: dto.paused !== undefined ? dto.paused : current.paused,
      socraticOnly: dto.socraticOnly !== undefined ? dto.socraticOnly : current.socraticOnly,
      allowRoleplay: dto.allowRoleplay !== undefined ? dto.allowRoleplay : current.allowRoleplay,
      allowDebate: dto.allowDebate !== undefined ? dto.allowDebate : current.allowDebate,
      dailyPromptLimit: dto.dailyPromptLimit !== undefined ? dto.dailyPromptLimit : current.dailyPromptLimit,
      updatedAt: new Date().toISOString(),
    };
    await this.prisma.auditLog.create({
      data: {
        tenantId,
        userId,
        action: 'PARENT_AI_CONTROLS',
        entityType: 'Student',
        entityId: student.id,
        changes: next as any,
      },
    });
    return next;
  }

  async generateParentHomeActivity(user: CurrentUserData, dto: ParentHomeActivityDto): Promise<ParentHomeActivityResponse> {
    const { tenantId, student } = await this.resolveStudent(user, dto.studentId);
    const snap = await this.gatherSnapshot(tenantId, student);
    const chosenSubject = dto.subject || snap.weakTopics[0]?.subject || snap.subjects[0] || 'Science & Math';
    const input = {
      studentName: student.firstName,
      className: student.currentClass?.name || 'School',
      subject: chosenSubject,
      goalFocus: dto.goalFocus || 'curiosity and everyday application',
      language: dto.language,
    };
    const schema = objectSchema({
      title: stringSchema,
      discussionPrompts: stringListSchema,
      handsOnActivitySteps: stringListSchema,
      householdMaterials: stringListSchema,
      encouragementTip: stringSchema,
      collegeOrStreamNote: stringSchema,
    });

    const raw = (await this.ai.generate(
      'parent_home_activity',
      'Create practical 15-minute parent-child home discussion prompts, simple zero-cost hands-on household activity steps, and encouraging guidance.',
      input,
      schema,
      { allowZeroKeyLive: true },
    )) as any;
    const fallback = generateBuiltinStudentArtifact('parent_home_activity', input) as any;
    const valid = raw && typeof raw.title === 'string' && Array.isArray(raw.discussionPrompts);
    const chosen = valid ? raw : fallback;

    return {
      title: String(chosen.title),
      subject: chosenSubject,
      discussionPrompts: Array.isArray(chosen.discussionPrompts) ? chosen.discussionPrompts.map(String).slice(0, 4) : fallback.discussionPrompts,
      handsOnActivitySteps: Array.isArray(chosen.handsOnActivitySteps) ? chosen.handsOnActivitySteps.map(String).slice(0, 5) : fallback.handsOnActivitySteps,
      householdMaterials: Array.isArray(chosen.householdMaterials) ? chosen.householdMaterials.map(String).slice(0, 5) : fallback.householdMaterials,
      encouragementTip: String(chosen.encouragementTip || fallback.encouragementTip),
      collegeOrStreamNote: String(chosen.collegeOrStreamNote || fallback.collegeOrStreamNote),
      language: dto.language,
      provider: this.ai.status().provider,
      generatedAt: new Date().toISOString(),
    };
  }
}
