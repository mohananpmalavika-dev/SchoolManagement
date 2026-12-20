import type {
  CodeLanguage,
  DebateGradeBand,
  DebateStance,
  DoubtSolverMode,
  PracticeQuizDifficulty,
  TeachingLanguage,
  WellbeingMood,
  WritingCoachTask,
} from '@krypton/types';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class StudentScopeQueryDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;
}

class ConversationTurnDto {
  @IsIn(['student', 'buddy'])
  role: 'student' | 'buddy';

  @IsString()
  @MaxLength(800)
  text: string;
}

export class DoubtSolverDto extends StudentScopeQueryDto {
  @IsString()
  @MinLength(3)
  @MaxLength(1500)
  question: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  chapter?: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;

  @IsOptional()
  @IsIn(['SOCRATIC_HINT', 'EXPLAIN_CONCEPT'])
  mode?: DoubtSolverMode;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => ConversationTurnDto)
  history?: ConversationTurnDto[];
}

export class PracticeQuizDto extends StudentScopeQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  subject: string;

  @IsString()
  @MinLength(2)
  @MaxLength(150)
  topic: string;

  @IsOptional()
  @IsIn(['FOUNDATION', 'STANDARD', 'CHALLENGE'])
  difficulty?: PracticeQuizDifficulty;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(10)
  questionCount?: number;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class HomeworkReviewDto extends StudentScopeQueryDto {
  @IsOptional()
  @IsUUID()
  assignmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  assignmentTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  draftText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000000)
  imageBase64?: string;

  @IsOptional()
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  imageMimeType?: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class RevisionPlanDto extends StudentScopeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(3)
  @Max(14)
  daysAhead?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(240)
  dailyMinutes?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  focusSubjects?: string[];

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class CareerGuideDto extends StudentScopeQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  interests?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  targetGoal?: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class ProgressDigestDto extends StudentScopeQueryDto {
  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;

  @IsOptional()
  @IsBoolean()
  sendWhatsApp?: boolean;
}

export class WellbeingCheckinDto extends StudentScopeQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  stressLevel: number;

  @IsIn(['GREAT', 'OKAY', 'TIRED', 'STRESSED', 'OVERWHELMED'])
  mood: WellbeingMood;

  @IsOptional()
  @IsString()
  @MaxLength(800)
  note?: string;

  @IsOptional()
  @IsBoolean()
  requestCounselorFollowup?: boolean;

  @IsOptional()
  @IsUUID()
  teacherId?: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class WritingCoachDto extends StudentScopeQueryDto {
  @IsIn(['ESSAY', 'STORY', 'DEBATE_BRIEF', 'ADMISSIONS_ESSAY'])
  taskType: WritingCoachTask;

  @IsString()
  @MinLength(3)
  @MaxLength(200)
  topic: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  draft?: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class DebateDto extends StudentScopeQueryDto {
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  topic: string;

  @IsIn(['PRO', 'CON'])
  stance: DebateStance;

  @IsIn(['FOUNDATION', 'MIDDLE', 'HIGH'])
  gradeBand: DebateGradeBand;

  @IsString()
  @MinLength(5)
  @MaxLength(2500)
  studentArgument: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class RoleplayDto extends StudentScopeQueryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  characterName: string;

  @IsString()
  @MinLength(3)
  @MaxLength(1500)
  message: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class CodeTutorDto extends StudentScopeQueryDto {
  @IsIn(['Python', 'JavaScript', 'HTML/CSS', 'SQL', 'Pseudocode'])
  codeLanguage: CodeLanguage;

  @IsOptional()
  @IsString()
  @MaxLength(6000)
  codeSnippet?: string;

  @IsString()
  @MinLength(3)
  @MaxLength(1500)
  question: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}

export class UpdateParentAIControlsDto extends StudentScopeQueryDto {
  @IsOptional()
  @IsBoolean()
  paused?: boolean;

  @IsOptional()
  @IsBoolean()
  socraticOnly?: boolean;

  @IsOptional()
  @IsBoolean()
  allowRoleplay?: boolean;

  @IsOptional()
  @IsBoolean()
  allowDebate?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  dailyPromptLimit?: number;
}

export class ParentHomeActivityDto extends StudentScopeQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  subject?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  goalFocus?: string;

  @IsIn(['English', 'Hindi', 'Malayalam'])
  language: TeachingLanguage;
}
