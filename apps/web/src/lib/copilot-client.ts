import { apiClient } from './api-client';
import type {
  SchemeOfWorkRequest,
  SchemeOfWorkResponse,
  ERPCopilotQueryResponse,
  LessonPlanRequest,
  LessonPlanResponse,
  PredictiveAnalyticsReport,
  ShareLessonToChatRequest,
  ShareLessonToChatResponse,
  TeacherDifferentiateResponse,
  TeacherQuickToolResponse,
  DifferentiateMode,
  ReadingLevelBand,
  TeacherQuickToolMode,
  TeachingLanguage,
} from '@krypton/types';

export async function runCopilotQuery(query: string, language: TeachingLanguage = 'English', signal?: AbortSignal): Promise<ERPCopilotQueryResponse> {
  const { data } = await apiClient.post<ERPCopilotQueryResponse>('/teacher-ai/copilot-query', {query, language}, {timeout:45000, signal});
  return data;
}

export async function generateLessonPlan(params: LessonPlanRequest, signal?: AbortSignal): Promise<LessonPlanResponse> {
  const { data } = await apiClient.post<LessonPlanResponse>('/teacher-ai/lesson-plan', params, {timeout:60000, signal});
  return data;
}

export async function generateSchemeOfWork(params: SchemeOfWorkRequest, signal?: AbortSignal): Promise<SchemeOfWorkResponse> {
  const { data } = await apiClient.post<SchemeOfWorkResponse>('/teacher-ai/scheme-of-work', params, {timeout:60000, signal});
  return data;
}

export async function shareLessonToChat(params: ShareLessonToChatRequest, signal?: AbortSignal): Promise<ShareLessonToChatResponse> {
  const { data } = await apiClient.post<ShareLessonToChatResponse>('/teacher-ai/share-to-chat', params, {timeout:30000, signal});
  return data;
}

export async function fetchAtRiskStudents(signal?: AbortSignal): Promise<PredictiveAnalyticsReport> {
  const { data } = await apiClient.get<PredictiveAnalyticsReport>('/teacher-ai/at-risk', {signal});
  return data;
}

export async function differentiateClassroomText(params: {
  mode: DifferentiateMode;
  targetLevel?: ReadingLevelBand;
  subject: string;
  sourceText: string;
  studentInterest?: string;
  language: TeachingLanguage;
}): Promise<TeacherDifferentiateResponse> {
  const { data } = await apiClient.post<TeacherDifferentiateResponse>('/teacher-ai/differentiate', params, { timeout: 45000 });
  return data;
}

export async function runTeacherQuickTool(params: {
  mode: TeacherQuickToolMode;
  subject: string;
  topic: string;
  gradeLevel?: string;
  language: TeachingLanguage;
}): Promise<TeacherQuickToolResponse> {
  const { data } = await apiClient.post<TeacherQuickToolResponse>('/teacher-ai/quick-tool', params, { timeout: 45000 });
  return data;
}

