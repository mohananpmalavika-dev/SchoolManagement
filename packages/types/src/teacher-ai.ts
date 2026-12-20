export type TeachingLanguage = 'English' | 'Hindi' | 'Malayalam';
export type TeacherAIProvider = 'FreeAI' | 'Gemini' | 'Groq' | 'Pollinations' | 'Ollama' | 'OpenAI' | string;
export interface TeacherAIStatus { configured: boolean; provider: TeacherAIProvider; model: string; message: string }
export interface TeacherAIOptions { classes: { id: string; name: string }[]; terms: { id: string; name: string; isCurrent: boolean }[]; status: TeacherAIStatus }
export interface RemarkStudent {
  id: string; name: string; admissionNumber: string;
  average: number | null; attendanceRate: number | null; attendanceDays: number;
  reportCard: { id: string; status: string; updatedAt: string; comment: string | null } | null;
}
export interface TeacherAIRoster { classId: string; termId: string; students: RemarkStudent[] }
export interface GeneratedRemark { studentId: string; text: string; evidence: string[] }
export interface AIRemarkResult { remarks: GeneratedRemark[]; model: string; generatedAt: string }
export interface AIQuestion { type: 'MCQ' | 'SHORT_ANSWER'; question: string; options: string[]; answer: string; explanation: string; marks: number }
export interface AIQuestionPaper { title: string; instructions: string; questions: AIQuestion[]; warnings: string[]; model: string; generatedAt: string }
export interface AIRiskReview { students: { studentId: string; priority: 'HIGH' | 'MODERATE' | 'LOW' | 'INSUFFICIENT_DATA'; reasons: string[]; supportPlan: string[] }[]; model: string; generatedAt: string }
export type DifferentiateMode = 'LEVELER' | 'CHUNK_TEXT' | 'MAKE_RELEVANT';
export type ReadingLevelBand = 'PRIMARY' | 'MIDDLE' | 'HIGH' | 'SIMPLIFIED';
export type TeacherQuickToolMode = 'RUBRIC' | 'EXIT_TICKET' | 'REFRESH_KNOWLEDGE' | 'IEP_SMART_GOALS';

export interface TeacherDifferentiateResponse {
  mode: DifferentiateMode;
  targetLevel: ReadingLevelBand;
  title: string;
  adaptedText: string;
  sections: { heading: string; content: string; checkQuestion: string }[];
  vocabularySupport: { term: string; simpleMeaning: string }[];
  teacherTip: string;
  language: TeachingLanguage;
  model: string;
  generatedAt: string;
}

export interface TeacherQuickToolResponse {
  mode: TeacherQuickToolMode;
  title: string;
  summary: string;
  rubricRows?: { criterion: string; exceeding: string; meeting: string; approaching: string; developing: string }[];
  items: { label: string; detail: string; answerOrMetric?: string }[];
  language: TeachingLanguage;
  model: string;
  generatedAt: string;
}
