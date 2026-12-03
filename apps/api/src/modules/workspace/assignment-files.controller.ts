import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Request, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

import { PortalScope } from '../../common/decorators/portal-scope.decorator';

import { AssignmentFilesService } from './assignment-files.service';

class FileSubmissionDto {
  @IsUUID() assignmentId: string;
  @IsOptional() @IsString() @MaxLength(10000) text?: string;
  @IsString() @MaxLength(500) retainAttachmentIds: string;
  @IsString() @MaxLength(40) expectedUpdatedAt: string;
}

@PortalScope('school')
@Controller('workspace/assignment-files')
export class AssignmentFilesController {
  constructor(private service: AssignmentFilesService) {}
  @Post()
  @UseInterceptors(FilesInterceptor('files', 5, { limits: { fileSize: 5 * 1024 * 1024, files: 5, fields: 4, fieldSize: 40000 } }))
  submit(@Request() req: any, @Body() dto: FileSubmissionDto, @UploadedFiles() files: Express.Multer.File[]) { return this.service.submit(req.user, dto, files || []); }

  @Get(':submissionId/:attachmentId')
  @Header('Cache-Control', 'private, no-store')
  open(@Request() req: any, @Param('submissionId', ParseUUIDPipe) submissionId: string, @Param('attachmentId', ParseUUIDPipe) attachmentId: string) { return this.service.open(req.user, submissionId, attachmentId); }
}
