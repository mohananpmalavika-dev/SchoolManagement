import { UserRole } from '@krypton/types';
import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser, CurrentUserData } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { TenantGuard } from '../../common/guards/tenant.guard';

import { ClassTermDto, CopilotQueryDto, DifferentiateTextDto, GenerateLessonPlanDto, GenerateQuizDto, GenerateRemarksDto, GenerateSchemeOfWorkDto, RiskReviewDto, SaveRemarkDto, ShareLessonToChatDto, TeacherQuickToolDto } from './dto/teacher-ai.dto';
import { TeacherAIService } from './teacher-ai.service';

@ApiTags('teacher-ai')
@ApiBearerAuth()
@Controller('teacher-ai')
@UseGuards(TenantGuard)
@Roles(UserRole.TEACHER, UserRole.CLASS_TEACHER, UserRole.EXAM_OFFICER, UserRole.SCHOOL_OWNER, UserRole.PRINCIPAL, UserRole.DEPUTY_PRINCIPAL, UserRole.SCHOOL_ADMIN)
export class TeacherAIController {
  constructor(private readonly service: TeacherAIService) {}
  @Get('options') options(@CurrentUser() user: CurrentUserData) { return this.service.options(user); }
  @Get('roster') roster(@CurrentUser() user: CurrentUserData, @Query() dto: ClassTermDto) { return this.service.roster(user, dto); }
  @Get('at-risk') classAtRisk(@CurrentUser() user: CurrentUserData) { return this.service.classAtRisk(user); }
  @Post('remarks') @Throttle({ default: { limit: 12, ttl: 60000 } }) remarks(@CurrentUser() user: CurrentUserData, @Body() dto: GenerateRemarksDto) { return this.service.remarks(user, dto); }
  @Post('report-cards') prepare(@CurrentUser() user: CurrentUserData, @Body() dto: ClassTermDto) { return this.service.prepareReports(user, dto); }
  @Post('remarks/save') save(@CurrentUser() user: CurrentUserData, @Body() dto: SaveRemarkDto) { return this.service.saveRemark(user, dto); }
  @Post('quiz') @Throttle({ default: { limit: 8, ttl: 60000 } }) quiz(@CurrentUser() user: CurrentUserData, @Body() dto: GenerateQuizDto) { return this.service.quiz(user, dto); }
  @Post('lesson-plan') @Throttle({ default: { limit: 8, ttl: 60000 } }) lessonPlan(@CurrentUser() user: CurrentUserData, @Body() dto: GenerateLessonPlanDto) { return this.service.lessonPlan(user, dto); }
  @Post('scheme-of-work') @Throttle({ default: { limit: 8, ttl: 60000 } }) schemeOfWork(@CurrentUser() user: CurrentUserData, @Body() dto: GenerateSchemeOfWorkDto) { return this.service.schemeOfWork(user, dto); }
  @Post('share-to-chat') @Throttle({ default: { limit: 20, ttl: 60000 } }) shareToChat(@CurrentUser() user: CurrentUserData, @Body() dto: ShareLessonToChatDto) { return this.service.shareToChat(user, dto); }
  @Post('copilot-query') @Roles(UserRole.TEACHER, UserRole.CLASS_TEACHER, UserRole.EXAM_OFFICER, UserRole.SCHOOL_OWNER, UserRole.PRINCIPAL, UserRole.DEPUTY_PRINCIPAL, UserRole.SCHOOL_ADMIN, UserRole.SUPER_ADMIN) @Throttle({ default: { limit: 20, ttl: 60000 } }) copilotQuery(@CurrentUser() user: CurrentUserData, @Body() dto: CopilotQueryDto) { return this.service.copilotQuery(user, dto); }
  @Post('risk-review') @Roles(UserRole.SCHOOL_OWNER, UserRole.PRINCIPAL, UserRole.DEPUTY_PRINCIPAL, UserRole.SCHOOL_ADMIN)
  @Throttle({ default: { limit: 8, ttl: 60000 } }) risk(@CurrentUser() user: CurrentUserData, @Body() dto: RiskReviewDto) { return this.service.riskReview(user, dto); }
  @Post('differentiate') @Throttle({ default: { limit: 12, ttl: 60000 } }) differentiate(@CurrentUser() user: CurrentUserData, @Body() dto: DifferentiateTextDto) { return this.service.differentiate(user, dto); }
  @Post('quick-tool') @Throttle({ default: { limit: 12, ttl: 60000 } }) quickTool(@CurrentUser() user: CurrentUserData, @Body() dto: TeacherQuickToolDto) { return this.service.quickTool(user, dto); }
}
