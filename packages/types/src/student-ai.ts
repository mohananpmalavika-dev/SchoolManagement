import type { TeacherAIStatus, TeachingLanguage } from './teacher-ai';

export type DoubtSolverMode = 'SOCRATIC_HINT' | 'EXPLAIN_CONCEPT';
export type PracticeQuizDifficulty = 'FOUNDATION' | 'STANDARD' | 'CHALLENGE';
export type WellbeingMood = 'GREAT' | 'OKAY' | 'TIRED' | 'STRESSED' | 'OVERWHELMED';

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
}

export interface StudentDoubtSolverResponse {
  answerSummary: string;
  socraticHints: string[];
  keyConceptBullets: string[];
  checkUnderstandingQuestion: string;
  relatedMaterials: { id: string; title: string; url: string }[];
  followUpPrompts: string[];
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
