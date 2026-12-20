import type { TeacherAIStatus, TeachingLanguage } from './teacher-ai';

export type DoubtSolverMode = 'SOCRATIC_HINT' | 'EXPLAIN_CONCEPT';
export type PracticeQuizDifficulty = 'FOUNDATION' | 'STANDARD' | 'CHALLENGE';
export type WellbeingMood = 'GREAT' | 'OKAY' | 'TIRED' | 'STRESSED' | 'OVERWHELMED';
export type WritingCoachTask = 'ESSAY' | 'STORY' | 'DEBATE_BRIEF' | 'ADMISSIONS_ESSAY';
export type DebateGradeBand = 'FOUNDATION' | 'MIDDLE' | 'HIGH';
export type DebateStance = 'PRO' | 'CON';
export type CodeLanguage = 'Python' | 'JavaScript' | 'HTML/CSS' | 'SQL' | 'Pseudocode';

export interface StudentSubjectTopicStatus {
  subject: string;
  averagePercentage: number | null;
  status: 'NEEDS_FOCUS' | 'BUILDING' | 'STRONG' | 'NO_DATA';
  weakestArea: string;
  assessmentsCount: number;
}

export interface StudentAIOverview {
  student: {
    id: string;
    name: string;
    admissionNumber: string;
    className: string;
    attendanceRate: number;
    overallAverage: number | null;
    pendingAssignmentsCount: number;
  };
  subjects: string[];
  weakTopics: StudentSubjectTopicStatus[];
  pendingAssignments: {
    id: string;
    title: string;
    subject: string;
    dueDate: string;
    maxMarks: number;
  }[];
  upcomingExams: {
    id: string;
    name: string;
    examType: string;
    startDate: string | null;
  }[];
  portfolioCategories: string[];
  teachers: { id: string; name: string }[];
  aiStatus: TeacherAIStatus;
  controls?: ParentAIControls;
}

export interface StudentDoubtSolverResponse {
  answerSummary: string;
  socraticHints: string[];
  keyConceptBullets: string[];
  checkUnderstandingQuestion: string;
  relatedMaterials: { id: string; title: string; url: string }[];
  followUpPrompts: string[];
  flagged?: boolean;
  flagReason?: string | null;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentPracticeQuestion {
  id: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topic: string;
}

export interface StudentPracticeQuizResponse {
  title: string;
  subject: string;
  topic: string;
  difficulty: PracticeQuizDifficulty | string;
  questions: StudentPracticeQuestion[];
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentHomeworkReviewResponse {
  assignmentTitle: string;
  subject: string;
  readinessScore: number;
  strengths: string[];
  missingOrUnclear: string[];
  stepByStepSuggestions: string[];
  grammarAndClarityNotes: string;
  checklist: string[];
  usedVisionAnalysis: boolean;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentRevisionDay {
  day: string;
  focusSubject: string;
  durationMinutes: number;
  tasks: string[];
}

export interface StudentRevisionFlashcard {
  id: string;
  subject: string;
  front: string;
  back: string;
  tip: string;
}

export interface StudentRevisionPlanResponse {
  summary: string;
  schedule: StudentRevisionDay[];
  flashcards: StudentRevisionFlashcard[];
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentCareerStreamOption {
  streamName: string;
  fitReason: string;
  suggestedSubjects: string[];
  careerPaths: string[];
}

export interface StudentCareerGuideResponse {
  overview: string;
  recommendedStreams: StudentCareerStreamOption[];
  strengthsObserved: string[];
  skillActionPlan: string[];
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentProgressDigestResponse {
  studentId: string;
  studentName: string;
  headline: string;
  digestBody: string;
  nextThreeFocusActions: string[];
  whatsAppReadyText: string;
  sentToGuardianPhone?: string | null;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentWellbeingCheckinResponse {
  supportiveMessage: string;
  recommendedBreakPlan: string[];
  counselorRecommended: boolean;
  ticketId?: string | null;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface WritingCoachSection {
  section: string;
  purpose: string;
  guidingQuestion: string;
}

export interface StudentWritingCoachResponse {
  taskType: WritingCoachTask;
  topic: string;
  coachingFeedback: string;
  outline: WritingCoachSection[];
  strengths: string[];
  revisionQuestions: string[];
  styleAndToneTips: string[];
  flagged?: boolean;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentDebateResponse {
  topic: string;
  studentStance: DebateStance;
  gradeBand: DebateGradeBand;
  aiCounterArgument: string;
  argumentScore: number;
  strengthsInYourPoint: string[];
  logicAndEvidenceFeedback: string[];
  nextChallengePrompt: string;
  flagged?: boolean;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentRoleplayResponse {
  characterName: string;
  eraOrWork: string;
  inCharacterReply: string;
  historicalContextNote: string;
  suggestedQuestions: string[];
  flagged?: boolean;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface StudentCodeTutorResponse {
  codeLanguage: CodeLanguage;
  diagnosisSummary: string;
  socraticDebuggingHints: string[];
  traceWalkthrough: string[];
  conceptRefresher: string;
  nextExperimentPrompt: string;
  flagged?: boolean;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}

export interface ParentAIControls {
  paused: boolean;
  socraticOnly: boolean;
  allowRoleplay: boolean;
  allowDebate: boolean;
  dailyPromptLimit: number;
  updatedAt?: string;
}

export interface StudentAIActivityItem {
  id: string;
  tool: string;
  subject?: string;
  promptPreview: string;
  replySummary: string;
  flagged: boolean;
  flagReason?: string | null;
  language?: string;
  createdAt: string;
}

export interface ParentOversightResponse {
  studentId: string;
  studentName: string;
  className: string;
  controls: ParentAIControls;
  todayUsageCount: number;
  flaggedCount: number;
  activities: StudentAIActivityItem[];
}

export interface ParentHomeActivityResponse {
  title: string;
  subject: string;
  discussionPrompts: string[];
  handsOnActivitySteps: string[];
  householdMaterials: string[];
  encouragementTip: string;
  collegeOrStreamNote: string;
  language: TeachingLanguage;
  provider: string;
  generatedAt: string;
}
