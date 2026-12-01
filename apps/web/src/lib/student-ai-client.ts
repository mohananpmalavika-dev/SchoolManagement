import type {
  DoubtSolverMode,
  PracticeQuizDifficulty,
  StudentAIOverview,
  StudentCareerGuideResponse,
  StudentDoubtSolverResponse,
  StudentHomeworkReviewResponse,
  StudentPracticeQuizResponse,
  StudentProgressDigestResponse,
  StudentRevisionPlanResponse,
  StudentWellbeingCheckinResponse,
  TeachingLanguage,
  WellbeingMood,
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
