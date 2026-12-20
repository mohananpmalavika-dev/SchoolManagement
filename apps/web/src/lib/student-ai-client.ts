import type {
  CodeLanguage,
  DebateGradeBand,
  DebateStance,
  DoubtSolverMode,
  ParentAIControls,
  ParentHomeActivityResponse,
  ParentOversightResponse,
  PracticeQuizDifficulty,
  StudentAIOverview,
  StudentCareerGuideResponse,
  StudentCodeTutorResponse,
  StudentDebateResponse,
  StudentDoubtSolverResponse,
  StudentHomeworkReviewResponse,
  StudentPracticeQuizResponse,
  StudentProgressDigestResponse,
  StudentRevisionPlanResponse,
  StudentRoleplayResponse,
  StudentWellbeingCheckinResponse,
  StudentWritingCoachResponse,
  TeachingLanguage,
  WellbeingMood,
  WritingCoachTask,
} from '@krypton/types';
import { apiClient } from './api-client';

export async function fetchStudentAIOverview(studentId?: string, signal?: AbortSignal): Promise<StudentAIOverview> {
  const { data } = await apiClient.get<StudentAIOverview>('/student-ai/overview', {
    params: studentId ? { studentId } : undefined,
    signal,
  });
  return data;
}

export async function askDoubtSolver(payload: {
  studentId?: string;
  question: string;
  subject?: string;
  chapter?: string;
  language: TeachingLanguage;
  mode?: DoubtSolverMode;
  history?: { role: 'student' | 'buddy'; text: string }[];
}): Promise<StudentDoubtSolverResponse> {
  const { data } = await apiClient.post<StudentDoubtSolverResponse>('/student-ai/doubt-solver', payload, { timeout: 45000 });
  return data;
}

export async function generatePracticeQuiz(payload: {
  studentId?: string;
  subject: string;
  topic: string;
  difficulty?: PracticeQuizDifficulty;
  questionCount?: number;
  language: TeachingLanguage;
}): Promise<StudentPracticeQuizResponse> {
  const { data } = await apiClient.post<StudentPracticeQuizResponse>('/student-ai/practice-quiz', payload, { timeout: 45000 });
  return data;
}

export async function reviewHomeworkDraft(payload: {
  studentId?: string;
  assignmentId?: string;
  subject?: string;
  assignmentTitle?: string;
  draftText?: string;
  imageBase64?: string;
  imageMimeType?: string;
  language: TeachingLanguage;
}): Promise<StudentHomeworkReviewResponse> {
  const { data } = await apiClient.post<StudentHomeworkReviewResponse>('/student-ai/homework-review', payload, { timeout: 45000 });
  return data;
}

export async function createRevisionPlan(payload: {
  studentId?: string;
  daysAhead?: number;
  dailyMinutes?: number;
  focusSubjects?: string[];
  language: TeachingLanguage;
}): Promise<StudentRevisionPlanResponse> {
  const { data } = await apiClient.post<StudentRevisionPlanResponse>('/student-ai/revision-plan', payload, { timeout: 45000 });
  return data;
}

export async function fetchCareerGuide(payload: {
  studentId?: string;
  interests?: string;
  targetGoal?: string;
  language: TeachingLanguage;
}): Promise<StudentCareerGuideResponse> {
  const { data } = await apiClient.post<StudentCareerGuideResponse>('/student-ai/career-guide', payload, { timeout: 45000 });
  return data;
}

export async function fetchProgressDigest(payload: {
  studentId?: string;
  language: TeachingLanguage;
  sendWhatsApp?: boolean;
}): Promise<StudentProgressDigestResponse> {
  const { data } = await apiClient.post<StudentProgressDigestResponse>('/student-ai/progress-digest', payload, { timeout: 45000 });
  return data;
}

export async function sendWellbeingCheckin(payload: {
  studentId?: string;
  stressLevel: number;
  mood: WellbeingMood;
  note?: string;
  requestCounselorFollowup?: boolean;
  teacherId?: string;
  language: TeachingLanguage;
}): Promise<StudentWellbeingCheckinResponse> {
  const { data } = await apiClient.post<StudentWellbeingCheckinResponse>('/student-ai/wellbeing-checkin', payload, { timeout: 30000 });
  return data;
}

export async function runWritingCoach(payload: {
  studentId?: string;
  taskType: WritingCoachTask;
  topic: string;
  draft?: string;
  language: TeachingLanguage;
}): Promise<StudentWritingCoachResponse> {
  const { data } = await apiClient.post<StudentWritingCoachResponse>('/student-ai/writing-coach', payload, { timeout: 45000 });
  return data;
}

export async function runDebateTurn(payload: {
  studentId?: string;
  topic: string;
  stance: DebateStance;
  gradeBand: DebateGradeBand;
  studentArgument: string;
  language: TeachingLanguage;
}): Promise<StudentDebateResponse> {
  const { data } = await apiClient.post<StudentDebateResponse>('/student-ai/debate', payload, { timeout: 45000 });
  return data;
}

export async function runRoleplayChat(payload: {
  studentId?: string;
  characterName: string;
  message: string;
  language: TeachingLanguage;
}): Promise<StudentRoleplayResponse> {
  const { data } = await apiClient.post<StudentRoleplayResponse>('/student-ai/roleplay', payload, { timeout: 45000 });
  return data;
}

export async function runCodeTutor(payload: {
  studentId?: string;
  codeLanguage: CodeLanguage;
  codeSnippet?: string;
  question: string;
  language: TeachingLanguage;
}): Promise<StudentCodeTutorResponse> {
  const { data } = await apiClient.post<StudentCodeTutorResponse>('/student-ai/code-tutor', payload, { timeout: 45000 });
  return data;
}

export async function fetchParentOversight(studentId?: string, signal?: AbortSignal): Promise<ParentOversightResponse> {
  const { data } = await apiClient.get<ParentOversightResponse>('/student-ai/parent/oversight', {
    params: studentId ? { studentId } : undefined,
    signal,
  });
  return data;
}

export async function saveParentAIControls(payload: Partial<ParentAIControls> & { studentId?: string }): Promise<ParentAIControls> {
  const { data } = await apiClient.patch<ParentAIControls>('/student-ai/parent/controls', payload);
  return data;
}

export async function generateParentHomeActivity(payload: {
  studentId?: string;
  subject?: string;
  goalFocus?: string;
  language: TeachingLanguage;
}): Promise<ParentHomeActivityResponse> {
  const { data } = await apiClient.post<ParentHomeActivityResponse>('/student-ai/parent/home-activity', payload, { timeout: 45000 });
  return data;
}
