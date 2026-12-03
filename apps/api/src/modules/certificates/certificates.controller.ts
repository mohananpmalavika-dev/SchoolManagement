import { Controller, Get, Post, Body, Param, Request, GoneException } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

import { PortalScope } from '../../common/decorators/portal-scope.decorator';
import { Public } from '../../common/decorators/public.decorator';

import { CertificatesService } from './certificates.service';


export class IssueCertificateDto {
  @IsUUID() studentId: string;
  @IsIn(['BONAFIDE', 'TRANSFER', 'CHARACTER', 'ID_CARD']) type: string;
  @IsString() @MinLength(1) @MaxLength(10000) remarks: string;
  @IsOptional() @IsBoolean() forceClearance?: boolean;
}

export class RevokeCertificateDto {
  @IsString() @MinLength(1) @MaxLength(10000) reason: string;
}

@ApiTags('certificates')
@Controller('certificates')
@PortalScope('school')
export class CertificatesController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get('students')
  getStudents(@Request() req: any) {
    return this.certificates.getStudents(req.user);
  }

  @Get('clearance/:studentId')
  getClearance(@Request() req: any, @Param('studentId') studentId: string) {
    return this.certificates.getClearance(req.user, studentId);
  }

  @Get()
  getIssuedRecords(@Request() req: any) {
    return this.certificates.getIssuedRecords(req.user);
  }

  @Post()
  @ApiOperation({ summary: 'Issue and save a certificate for a student in the authenticated school' })
  issue(@Request() req: any, @Body() body: IssueCertificateDto) {
    return this.certificates.issue(req.user, { ...body });
  }

  @Post(':id/revoke')
  revoke(@Request() req: any, @Param('id') id: string, @Body() body: RevokeCertificateDto) {
    return this.certificates.revoke(req.user, id, body.reason);
  }

  @Get(['transfer/:studentId', 'bonafide/:studentId', 'character/:studentId', 'id-card/:studentId', 'school-settings'])
  retiredPreview() {
    throw new GoneException('Certificate previews have been retired. Issue a saved document with POST /certificates or use the school certificate workspace.');
  }

  @Public()
  @Get('verify/:token')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @ApiOperation({ summary: 'Verify a saved, unrevoked certificate using its verification token' })
  verifyCertificate(@Param('token') token: string) {
    return this.certificates.verifyCertificate(token);
  }
}
