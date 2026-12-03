import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Request } from '@nestjs/common';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

import { PortalScope } from '../../common/decorators/portal-scope.decorator';

import { LibraryService } from './library.service';

class CopyDto {
  @IsUUID() bookId: string;
  @IsString() @MaxLength(100) accessionNumber: string;
  @IsString() @MaxLength(64) barcode: string;
}
class IssueDto {
  @IsOptional() @IsUUID() bookId?: string;
  @IsOptional() @IsUUID() copyId?: string;
  @IsOptional() @IsString() @MaxLength(64) barcode?: string;
  @IsUUID() borrowerId: string;
  @IsOptional() @IsString() @MaxLength(10) dueDate?: string;
}
class ReservationDto { @IsUUID() bookId: string; @IsOptional() @IsUUID() studentId?: string; }
class RenewalDto { @IsString() @MaxLength(40) expectedUpdatedAt: string; }
class PolicyDto {
  @IsInt() @Min(0) @Max(100000) dailyFine: number;
  @IsInt() @Min(0) @Max(365) graceDays: number;
  @IsInt() @Min(0) @Max(10000000) fineCap: number;
  @IsInt() @Min(1) @Max(365) loanDays: number;
  @IsInt() @Min(1) @Max(365) renewalDays: number;
  @IsInt() @Min(0) @Max(20) maxRenewals: number;
  @IsInt() @Min(1) @Max(30) holdDays: number;
}
class CollectionDto {
  @IsInt() @Min(1) @Max(2147483647) amount: number;
  @IsIn(['CASH', 'UPI', 'BANK_TRANSFER']) paymentMethod: string;
  @IsOptional() @IsString() @MaxLength(100) reference?: string;
  @IsUUID() idempotencyKey: string;
}
@PortalScope('school')
@Controller('library')
export class LibraryController {
  constructor(private library: LibraryService) {}
  @Get('overview') overview(@Request() req: any) { return this.library.overview(req.user); }
  @Post('copies') copy(@Request() req: any, @Body() dto: CopyDto) { return this.library.saveCopy(req.user, dto); }
  @Patch('copies/:id') label(@Request() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CopyDto) { return this.library.saveCopy(req.user, dto, id); }
  @Post('copies/:id/withdraw') withdraw(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) { return this.library.withdraw(req.user, id); }
  @Post('loans') issue(@Request() req: any, @Body() dto: IssueDto) { return this.library.issue(req.user, dto); }
  @Post('loans/:id/return') returned(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) { return this.library.returnLoan(req.user, id); }
  @Post('loans/:id/renew') renew(@Request() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RenewalDto) { return this.library.renew(req.user, id, dto.expectedUpdatedAt); }
  @Post('loans/:id/collect') collect(@Request() req: any, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CollectionDto) { return this.library.collect(req.user, id, dto); }
  @Post('reservations') reserve(@Request() req: any, @Body() dto: ReservationDto) { return this.library.reserve(req.user, dto.bookId, dto.studentId); }
  @Post('reservations/:id/cancel') cancel(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) { return this.library.cancel(req.user, id); }
  @Post('policy') policy(@Request() req: any, @Body() dto: PolicyDto) { return this.library.savePolicy(req.user, dto); }
}
