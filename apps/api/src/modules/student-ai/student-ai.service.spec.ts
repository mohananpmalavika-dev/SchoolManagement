import { ForbiddenException, BadRequestException } from '@nestjs/common';

import { AIProviderService } from '../teacher-ai/ai-provider.service';

import { StudentAIService } from './student-ai.service';

describe('StudentAIService (Free AI Learning Companion)', () => {
  const tenantId = 'tenant-1';
  const studentRecord = {
    id: 'student-1',
    tenantId,
    userId: 'user-student-1',
    firstName: 'Aarav',
    lastName: 'Menon',
    admissionNumber: 'ADM-101',
    currentClassId: 'class-9a',
    currentClass: { id: 'class-9a', name: 'Class 9-A' },
    guardianLinks: [
      { isPrimary: true, guardian: { id: 'guard-1', userId: 'user-parent-1', phone: '+919876543210' } },
    ],
  };

  function makeHarness() {
    const prisma: any = {
      student: {
        findFirst: jest.fn().mockResolvedValue(studentRecord),
      },
      attendanceRecord: {
        findMany: jest.fn().mockResolvedValue([
          { status: 'PRESENT' },
          { status: 'PRESENT' },
          { status: 'ABSENT' },
          { status: 'PRESENT' },
        ]),
      },
      grade: {
        findMany: jest.fn().mockResolvedValue([
          {
            score: 42,
            marks: 42,
            totalMarks: 100,
            percentage: 42,
            subject: { name: 'Mathematics' },
            examination: { name: 'Unit Test 1' },
          },
          {
            score: 88,
            marks: 88,
            totalMarks: 100,
            percentage: 88,
            subject: { name: 'Science' },
            examination: { name: 'Unit Test 1' },
          },
        ]),
      },
      assignment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'assign-1',
            title: 'Quadratic Equations Worksheet',
            description: 'Solve 5 quadratic problems with steps.',
            dueDate: new Date('2026-12-10T00:00:00Z'),
            maxMarks: 20,
            subject: { name: 'Mathematics' },
            submissions: [],
          },
        ]),
        findFirst: jest.fn().mockResolvedValue({
          id: 'assign-1',
          title: 'Quadratic Equations Worksheet',
          description: 'Solve 5 quadratic problems with steps.',
          subject: { name: 'Mathematics' },
        }),
      },
      examination: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'exam-1', name: 'Term 2 Finals', examType: 'ENDTERM', startDate: new Date('2027-02-15T00:00:00Z') },
        ]),
      },
      portfolioEntry: {
        findMany: jest.fn().mockResolvedValue([
          { title: 'District Science Fair Winner', category: 'ACADEMIC' },
        ]),
      },
      learningMaterial: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'mat-1', title: 'Quadratic Formula Notes', description: 'Mathematics chapter 4', url: 'https://example.org/notes' },
        ]),
      },
      staff: {
        findMany: jest.fn().mockResolvedValue([{ id: 'staff-1', firstName: 'Meera', lastName: 'Nair' }]),
        findFirst: jest.fn().mockResolvedValue({ id: 'staff-1', firstName: 'Meera', lastName: 'Nair' }),
      },
      timetableEntry: {
        findFirst: jest.fn().mockResolvedValue({ id: 'tt-1' }),
      },
      supportTicket: {
        create: jest.fn().mockResolvedValue({ id: 'ticket-1' }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-1' }),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
      communication: {
        create: jest.fn().mockResolvedValue({ id: 'comm-1' }),
      },
    };

    const tenants: any = {
      getTenantId: () => tenantId,
      requireTenantContext: () => tenantId,
    };

    const config: any = {
      get: (key: string, fallback?: string) => ({ AI_TEACHER_ENABLED: 'true', NODE_ENV: 'test' } as Record<string, string>)[key] ?? fallback,
    };

    const ai = new AIProviderService(config);
    const whatsApp: any = {
      sendMessage: jest.fn().mockResolvedValue({ sid: 'wa-1', status: 'SENT', provider: 'WHATSAPP_WEB' }),
    };

    const service = new StudentAIService(prisma, tenants, ai, whatsApp);
    return { prisma, whatsApp, service };
  }

  const studentUser: any = { userId: 'user-student-1', tenantId, role: 'STUDENT' };
  const parentUser: any = { userId: 'user-parent-1', tenantId, role: 'PARENT' };

  it('enforces student own-profile isolation', async () => {
    const { service } = makeHarness();
    await expect(service.getOverview(studentUser, 'other-student-id')).rejects.toThrow(ForbiddenException);
  });

  it('computes overview and prioritizes weaker subjects without paid APIs', async () => {
    const { service } = makeHarness();
    const overview = await service.getOverview(studentUser);
    expect(overview.aiStatus.provider).toBe('FreeAI');
    expect(overview.student.overallAverage).toBe(65);
    expect(overview.student.attendanceRate).toBe(75);
    expect(overview.weakTopics[0]).toMatchObject({ subject: 'Mathematics', status: 'NEEDS_FOCUS' });
    expect(overview.weakTopics[1]).toMatchObject({ subject: 'Science', status: 'STRONG' });
  });

  it('solves doubts in Malayalam with curriculum resources and Socratic hints', async () => {
    const { service } = makeHarness();
    const res = await service.doubtSolver(studentUser, {
      question: 'How does quadratic formula help find roots?',
      subject: 'Mathematics',
      language: 'Malayalam',
      mode: 'SOCRATIC_HINT',
    });
    expect(res.language).toBe('Malayalam');
    expect(res.socraticHints.length).toBe(3);
    expect(res.relatedMaterials[0].title).toBe('Quadratic Formula Notes');
    expect(res.answerSummary).toContain('Mathematics');
  });

  it('generates targeted interactive practice quizzes', async () => {
    const { service } = makeHarness();
    const quiz = await service.generatePracticeQuiz(studentUser, {
      subject: 'Mathematics',
      topic: 'Quadratic Equations',
      difficulty: 'STANDARD',
      questionCount: 5,
      language: 'English',
    });
    expect(quiz.questions).toHaveLength(5);
    for (const q of quiz.questions) {
      expect(q.options).toHaveLength(4);
      expect(q.options).toContain(q.correctAnswer);
    }
  });

  it('reviews homework drafts and validates non-empty submission', async () => {
    const { service } = makeHarness();
    await expect(
      service.reviewHomework(studentUser, { language: 'English', draftText: '   ' }),
    ).rejects.toThrow(BadRequestException);

    const review = await service.reviewHomework(studentUser, {
      assignmentId: 'assign-1',
      draftText: 'First we identify coefficients a, b, and c from ax^2 + bx + c = 0. Next we compute discriminant b^2 - 4ac and verify both roots.',
      language: 'English',
    });
    expect(review.assignmentTitle).toBe('Quadratic Equations Worksheet');
    expect(review.readinessScore).toBeGreaterThanOrEqual(50);
    expect(review.checklist.length).toBeGreaterThan(0);
  });

  it('creates multi-day revision plan, flashcards, and NEP 2020 career guide', async () => {
    const { service } = makeHarness();
    const plan = await service.generateRevisionPlan(studentUser, {
      daysAhead: 5,
      dailyMinutes: 60,
      language: 'Hindi',
    });
    expect(plan.schedule).toHaveLength(5);
    expect(plan.flashcards.length).toBeGreaterThan(0);

    const career = await service.generateCareerGuide(studentUser, {
      interests: 'coding and robotics',
      language: 'English',
    });
    expect(career.recommendedStreams.length).toBeGreaterThan(0);
    expect(career.skillActionPlan.length).toBe(3);
  });

  it('supports parent WhatsApp progress digest while blocking direct student WhatsApp blasts', async () => {
    const { service, whatsApp, prisma } = makeHarness();
    await expect(
      service.generateProgressDigest(studentUser, { language: 'English', sendWhatsApp: true }),
    ).rejects.toThrow(ForbiddenException);

    const digest = await service.generateProgressDigest(parentUser, {
      studentId: 'student-1',
      language: 'Malayalam',
      sendWhatsApp: true,
    });
    expect(digest.sentToGuardianPhone).toBe('+919876543210');
    expect(whatsApp.sendMessage).toHaveBeenCalledTimes(1);
    expect(prisma.communication.create).toHaveBeenCalledTimes(1);
  });

  it('logs wellbeing check-in and opens counselor support ticket when requested', async () => {
    const { service, prisma } = makeHarness();
    const reply = await service.submitWellbeingCheckin(studentUser, {
      stressLevel: 4,
      mood: 'STRESSED',
      note: 'Too many exams this week',
      requestCounselorFollowup: true,
      teacherId: 'staff-1',
      language: 'English',
    });
    expect(reply.counselorRecommended).toBe(true);
    expect(reply.ticketId).toBe('ticket-1');
    expect(prisma.supportTicket.create).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('supports Khanmigo writing coach, guided debate, historical roleplay, and coding tutor', async () => {
    const { service, prisma } = makeHarness();

    const writing = await service.writingCoach(studentUser, {
      taskType: 'ADMISSIONS_ESSAY',
      topic: 'How rural science fairs inspired my curiosity',
      draft: 'Growing up in Kerala, building a solar water purifier taught me patience and teamwork.',
      language: 'English',
    });
    expect(writing.outline.length).toBeGreaterThanOrEqual(3);
    expect(writing.revisionQuestions.length).toBeGreaterThan(0);

    const debate = await service.debateArena(studentUser, {
      topic: 'Solar panels should be mandatory in schools',
      stance: 'PRO',
      gradeBand: 'HIGH',
      studentArgument: 'Because rooftop solar cuts electricity bills by 40 percent over five years and teaches sustainability.',
      language: 'English',
    });
    expect(debate.argumentScore).toBeGreaterThanOrEqual(70);
    expect(debate.aiCounterArgument.length).toBeGreaterThan(15);

    const roleplay = await service.roleplayChat(studentUser, {
      characterName: 'Dr. A.P.J. Abdul Kalam',
      message: 'How did you overcome failure in your early rocket launches?',
      language: 'Malayalam',
    });
    expect(roleplay.eraOrWork).toContain('President of India');
    expect(roleplay.suggestedQuestions.length).toBeGreaterThanOrEqual(2);

    const code = await service.codeTutor(studentUser, {
      codeLanguage: 'Python',
      codeSnippet: 'def add(a, b):\n  c = a + b',
      question: 'Why does add(2, 3) return None?',
      language: 'English',
    });
    expect(code.socraticDebuggingHints.some(h => h.includes('return'))).toBe(true);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(4);
  });

  it('enforces parent guardrails, flags unsafe prompts, and generates parent home activities', async () => {
    const { service, prisma } = makeHarness();

    // Flagged academic integrity prompt gets recorded
    const flagged = await service.doubtSolver(studentUser, {
      question: 'Please just give me the answer and write my entire essay for me',
      subject: 'English',
      language: 'English',
    });
    expect(flagged.flagged).toBe(true);
    expect(flagged.flagReason).toBe('SOCRATIC_INTEGRITY_REDIRECT');

    // Students cannot alter parent controls
    await expect(
      service.updateParentControls(studentUser, { paused: true }),
    ).rejects.toThrow(ForbiddenException);

    // Parent updates controls and pauses roleplay / student access
    const saved = await service.updateParentControls(parentUser, {
      studentId: 'student-1',
      paused: false,
      socraticOnly: true,
      allowRoleplay: false,
      allowDebate: true,
      dailyPromptLimit: 25,
    });
    expect(saved.socraticOnly).toBe(true);
    expect(saved.allowRoleplay).toBe(false);

    prisma.auditLog.findFirst.mockResolvedValue({
      changes: saved,
      createdAt: new Date('2026-12-20T10:00:00Z'),
    });

    await expect(
      service.roleplayChat(studentUser, {
        characterName: 'Marie Curie',
        message: 'Tell me about radium.',
        language: 'English',
      }),
    ).rejects.toThrow(ForbiddenException);

    prisma.auditLog.findMany.mockResolvedValue([
      {
        id: 'log-1',
        createdAt: new Date(),
        changes: {
          tool: 'Doubt Solver',
          subject: 'English',
          promptPreview: 'write my entire essay',
          replySummary: 'Step-by-step guidance',
          flagged: true,
          flagReason: 'SOCRATIC_INTEGRITY_REDIRECT',
        },
      },
    ]);
    const oversight = await service.getParentOversight(parentUser, 'student-1');
    expect(oversight.flaggedCount).toBe(1);
    expect(oversight.activities[0].flagReason).toBe('SOCRATIC_INTEGRITY_REDIRECT');

    const homeAct = await service.generateParentHomeActivity(parentUser, {
      studentId: 'student-1',
      subject: 'Mathematics',
      language: 'Hindi',
    });
    expect(homeAct.discussionPrompts.length).toBeGreaterThanOrEqual(2);
    expect(homeAct.handsOnActivitySteps.length).toBeGreaterThanOrEqual(2);
  });
});
