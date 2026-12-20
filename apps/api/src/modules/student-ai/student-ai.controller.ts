import { UserRole } from '@krypton/types';
import { Body, Controller, Get, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser, type CurrentUserData } from '../../common/decorators/current-user.decorator';
import { PortalScope } from '../../common/decorators/portal-scope.decorator';
import { Roles } from '../../common/decorators/roles.decorator';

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
  StudentScopeQueryDto,
  UpdateParentAIControlsDto,
  WellbeingCheckinDto,
  WritingCoachDto,
} from './dto/student-ai.dto';
import { StudentAIService } from './student-ai.service';

@ApiTags('student-ai')
@ApiBearerAuth()
@Controller('student-ai')
@PortalScope('school')
@Roles(
  UserRole.STUDENT,
  UserRole.PARENT,
  UserRole.TEACHER,
  UserRole.CLASS_TEACHER,
  UserRole.EXAM_OFFICER,
  UserRole.SCHOOL_OWNER,
  UserRole.PRINCIPAL,
  UserRole.DEPUTY_PRINCIPAL,
  UserRole.SCHOOL_ADMIN,
  UserRole.SUPER_ADMIN,
)
export class StudentAIController {
  constructor(private readonly service: StudentAIService) {}

  @Get('overview')
  @ApiOperation({ summary: 'Get student learning overview, weak topics, upcoming exams and active free AI provider status' })
  overview(@CurrentUser() user: CurrentUserData, @Query() query: StudentScopeQueryDto) {
    return this.service.getOverview(user, query.studentId);
  }

  @Post('doubt-solver')
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @ApiOperation({ summary: 'Multilingual Socratic AI doubt solver grounded in class materials' })
  doubtSolver(@CurrentUser() user: CurrentUserData, @Body() dto: DoubtSolverDto) {
    return this.service.doubtSolver(user, dto);
  }

  @Post('practice-quiz')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Generate targeted self-practice MCQ quiz for weak subjects/topics' })
  practiceQuiz(@CurrentUser() user: CurrentUserData, @Body() dto: PracticeQuizDto) {
    return this.service.generatePracticeQuiz(user, dto);
  }

  @Post('homework-review')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Get formative feedback on homework draft text or notebook photo' })
  homeworkReview(@CurrentUser() user: CurrentUserData, @Body() dto: HomeworkReviewDto) {
    return this.service.reviewHomework(user, dto);
  }

  @Post('revision-plan')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Generate personalized multi-day exam revision timetable and flashcards' })
  revisionPlan(@CurrentUser() user: CurrentUserData, @Body() dto: RevisionPlanDto) {
    return this.service.generateRevisionPlan(user, dto);
  }

  @Post('career-guide')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'NEP 2020 stream & career guidance based on grades and student portfolio' })
  careerGuide(@CurrentUser() user: CurrentUserData, @Body() dto: CareerGuideDto) {
    return this.service.generateCareerGuide(user, dto);
  }

  @Post('progress-digest')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Generate multilingual weekly learning digest (with optional WhatsApp guardian send)' })
  progressDigest(@CurrentUser() user: CurrentUserData, @Body() dto: ProgressDigestDto) {
    return this.service.generateProgressDigest(user, dto);
  }

  @Post('wellbeing-checkin')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Student study wellbeing check-in and optional teacher/counselor support ticket' })
  wellbeingCheckin(@CurrentUser() user: CurrentUserData, @Body() dto: WellbeingCheckinDto) {
    return this.service.submitWellbeingCheckin(user, dto);
  }

  @Post('writing-coach')
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @ApiOperation({ summary: 'Khanmigo-style Socratic essay, story & admissions writing coach (no ghostwriting)' })
  writingCoach(@CurrentUser() user: CurrentUserData, @Body() dto: WritingCoachDto) {
    return this.service.writingCoach(user, dto);
  }

  @Post('debate')
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @ApiOperation({ summary: 'Guided academic debate partner with rebuttal & evidence feedback' })
  debate(@CurrentUser() user: CurrentUserData, @Body() dto: DebateDto) {
    return this.service.debateArena(user, dto);
  }

  @Post('roleplay')
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @ApiOperation({ summary: 'Interactive historical & literary character conversation simulator' })
  roleplay(@CurrentUser() user: CurrentUserData, @Body() dto: RoleplayDto) {
    return this.service.roleplayChat(user, dto);
  }

  @Post('code-tutor')
  @Throttle({ default: { limit: 12, ttl: 60000 } })
  @ApiOperation({ summary: 'Socratic coding & STEM logic debugger without copy-paste spoilers' })
  codeTutor(@CurrentUser() user: CurrentUserData, @Body() dto: CodeTutorDto) {
    return this.service.codeTutor(user, dto);
  }

  @Get('parent/oversight')
  @Roles(
    UserRole.PARENT,
    UserRole.TEACHER,
    UserRole.CLASS_TEACHER,
    UserRole.SCHOOL_OWNER,
    UserRole.PRINCIPAL,
    UserRole.DEPUTY_PRINCIPAL,
    UserRole.SCHOOL_ADMIN,
    UserRole.SUPER_ADMIN,
  )
  @ApiOperation({ summary: 'Parent child AI transcript history, safety moderation alerts, and guardrail status' })
  parentOversight(@CurrentUser() user: CurrentUserData, @Query() query: StudentScopeQueryDto) {
    return this.service.getParentOversight(user, query.studentId);
  }

  @Patch('parent/controls')
  @Roles(
    UserRole.PARENT,
    UserRole.SCHOOL_OWNER,
    UserRole.PRINCIPAL,
    UserRole.DEPUTY_PRINCIPAL,
    UserRole.SCHOOL_ADMIN,
    UserRole.SUPER_ADMIN,
  )
  @ApiOperation({ summary: 'Update parent safety controls & daily AI usage guardrails for linked child' })
  updateParentControls(@CurrentUser() user: CurrentUserData, @Body() dto: UpdateParentAIControlsDto) {
    return this.service.updateParentControls(user, dto);
  }

  @Post('parent/home-activity')
  @Roles(
    UserRole.PARENT,
    UserRole.TEACHER,
    UserRole.CLASS_TEACHER,
    UserRole.SCHOOL_OWNER,
    UserRole.PRINCIPAL,
    UserRole.DEPUTY_PRINCIPAL,
    UserRole.SCHOOL_ADMIN,
    UserRole.SUPER_ADMIN,
  )
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiOperation({ summary: 'Generate parent-child home discussion prompts, activities & college/stream notes' })
  parentHomeActivity(@CurrentUser() user: CurrentUserData, @Body() dto: ParentHomeActivityDto) {
    return this.service.generateParentHomeActivity(user, dto);
  }
}
