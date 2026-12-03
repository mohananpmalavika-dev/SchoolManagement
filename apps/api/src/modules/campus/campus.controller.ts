import { Body, Controller, Get, Header, Param, Patch, Post, Query, Request, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsInt, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';

import { PortalScope } from '../../common/decorators/portal-scope.decorator';

import { CampusService } from './campus.service';
import { DirectoryImportService } from './directory-import.service';
class CampusPayload {
  @IsString() @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(80) code?: string;
  @IsObject() data: Record<string, any>;
  @IsOptional() @IsInt() @Min(1) version?: number;
}
class CampusActionPayload {
  @IsInt() @Min(1) version: number;
  @IsObject() data: Record<string, any>;
  @IsOptional() @IsString() @MaxLength(36) idempotencyKey?: string;
}
class ImportActionPayload { @IsInt() @Min(1) version: number; }
class ImportUploadPayload { @IsString() @MaxLength(5) duplicateMode: string; }
@Controller('campus')
@PortalScope('school')
export class CampusController {
  constructor(private service: CampusService, private imports: DirectoryImportService) {}
  @Get('capabilities') capabilities(@Request() req: any) { return this.service.capabilities(req.user); }
  @Get('imports') @Header('Cache-Control', 'private, no-store') listImports(@Request() req: any) { return this.imports.list(req.user); }
  @Get('imports/template/:kind') template(@Request() req: any, @Param('kind') kind: string, @Res() res: any) {
    const csv = this.imports.template(req.user, kind); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', 'attachment; filename="' + kind + '-template.csv"'); res.send(csv);
  }
  @Post('imports/:kind/preview')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1 } }))
  preview(@Request() req: any, @Param('kind') kind: string, @Body() body: ImportUploadPayload, @UploadedFile() file: any) { return this.imports.preview(req.user, kind, body.duplicateMode, file); }
  @Get('imports/:id/report') async report(@Request() req: any, @Param('id') id: string, @Res() res: any) {
    const csv = await this.imports.report(req.user, id); res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Content-Type', 'text/csv; charset=utf-8'); res.setHeader('Content-Disposition', 'attachment; filename="import-report.csv"'); res.send(csv);
  }
  @Get('imports/:id') @Header('Cache-Control', 'private, no-store') getImport(@Request() req: any, @Param('id') id: string) { return this.imports.get(req.user, id); }
  @Post('imports/:id/:action') importAction(@Request() req: any, @Param('id') id: string, @Param('action') action: string, @Body() body: ImportActionPayload) { return this.imports.action(req.user, id, action, body.version); }
  @Get('choices/:kind/:source') @Header('Cache-Control', 'private, no-store') choices(@Request() req: any, @Param('kind') kind: string, @Param('source') source: string, @Query('search') search?: string, @Query('studentId') studentId?: string) { return this.service.choices(req.user, kind, source, search, studentId); }
  @Get('records/:kind') @Header('Cache-Control', 'private, no-store') list(@Request() req: any, @Param('kind') kind: string, @Query() query: any) { return this.service.list(req.user, kind, query); }
  @Get('records/:kind/:id') @Header('Cache-Control', 'private, no-store') details(@Request() req: any, @Param('kind') kind: string, @Param('id') id: string) { return this.service.details(req.user, kind, id); }
  @Post('records/:kind') create(@Request() req: any, @Param('kind') kind: string, @Body() body: CampusPayload) { return this.service.save(req.user, kind, body); }
  @Patch('records/:kind/:id') edit(@Request() req: any, @Param('kind') kind: string, @Param('id') id: string, @Body() body: CampusPayload) { return this.service.save(req.user, kind, body, id); }
  @Post('records/:kind/:id/:action') action(@Request() req: any, @Param('kind') kind: string, @Param('id') id: string, @Param('action') action: string, @Body() body: CampusActionPayload) { return this.service.action(req.user, kind, id, action, body.version, body.data, body.idempotencyKey); }
}
