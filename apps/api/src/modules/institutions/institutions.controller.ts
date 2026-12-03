import { Body, Controller, Get, Header, Param, Patch, Post, Query, Request } from '@nestjs/common';
import { IsObject, IsInt, Min, IsString, IsOptional, MaxLength } from 'class-validator';

import { PortalScope } from '../../common/decorators/portal-scope.decorator';

import { InstitutionsService } from './institutions.service';
class InstitutionPayload {
  @IsObject() data: Record<string, any>;
}
class InstitutionAction {
  @IsInt() @Min(1) version: number;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
class PlacementApplication {
  @IsString() opportunityId: string;
}
@Controller('institutions')
@PortalScope('school')
export class InstitutionsController {
  constructor(private service: InstitutionsService) {}
  @Get('profile') profile(@Request() req: any) {
    return this.service.profile(req.user);
  }
  @Post('profile') saveProfile(@Request() req: any, @Body() body: InstitutionPayload) {
    return this.service.saveProfile(req.user, body.data);
  }
  @Get('options') options(@Request() req: any) {
    return this.service.options(req.user);
  }
  @Get('choices/:source') choices(
    @Request() req: any,
    @Param('source') source: string,
    @Query('search') search?: string,
    @Query('offeringId') offeringId?: string
  ) {
    return this.service.choices(req.user, source, search, offeringId);
  }
  @Get('mis') report(@Request() req: any) {
    return this.service.report(req.user);
  }
  @Get('personal') personal(@Request() req: any, @Query('studentId') studentId?: string) {
    return this.service.personal(req.user, studentId);
  }
  @Get('eligibility') @Header('Cache-Control', 'private, no-store') eligibility(@Request() req: any, @Query('studentId') studentId: string, @Query('batchId') batchId: string, @Query('completedOn') completedOn?: string) {
    return this.service.academicEligibility(req.user, studentId, batchId, completedOn);
  }
  @Get('credentials/:id') @Header('Cache-Control', 'private, no-store') credential(@Request() req: any, @Param('id') id: string) {
    return this.service.credential(req.user, id);
  }
  @Post('apply') apply(@Request() req: any, @Body() body: PlacementApplication) {
    return this.service.apply(req.user, body.opportunityId);
  }
  @Get('records/:kind') list(
    @Request() req: any,
    @Param('kind') kind: string,
    @Query('cursor') cursor?: string,
    @Query('search') search?: string
  ) {
    return this.service.list(req.user, kind, { cursor, search });
  }
  @Post('records/:kind') create(
    @Request() req: any,
    @Param('kind') kind: string,
    @Body() body: InstitutionPayload
  ) {
    return this.service.save(req.user, kind, body.data);
  }
  @Patch('records/:kind/:id') save(
    @Request() req: any,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Body() body: InstitutionPayload
  ) {
    return this.service.save(req.user, kind, body.data, id);
  }
  @Post('records/:kind/:id/:action') action(
    @Request() req: any,
    @Param('kind') kind: string,
    @Param('id') id: string,
    @Param('action') action: string,
    @Body() body: InstitutionAction
  ) {
    if (kind === 'intakes' && action === 'admit')
      return this.service.admit(req.user, id, body.version);
    return this.service.action(req.user, kind, id, action, body.version, body.reason);
  }
}
