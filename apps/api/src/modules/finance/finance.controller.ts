import { UserRole } from '@krypton/types';
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';

import { CurrentUser, CurrentUserData } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { TenantGuard } from '../../common/guards/tenant.guard';

import { FinanceScopeGuard } from './finance-scope.guard';
import {
  FinanceAccountDto,
  FinanceAdjustmentDto,
  FinanceBankDetailsDto,
  FinanceBankVerificationDto,
  FinanceExecutionDto,
  FinanceExpenseDto,
  FinanceJournalDto,
  FinanceLedgerQuery,
  FinanceMatchDto,
  FinanceReasonDto,
  FinanceStatementDto,
} from './finance.dto';
import { FinanceService } from './finance.service';

export const financeWriters = [
  UserRole.SUPER_ADMIN,
  UserRole.SCHOOL_OWNER,
  UserRole.PRINCIPAL,
  UserRole.SCHOOL_ADMIN,
  UserRole.ACCOUNTANT,
];
const financeManagers = financeWriters.filter((r) => r !== UserRole.ACCOUNTANT);
@ApiTags('finance')
@ApiBearerAuth()
@Controller('finance')
@UseGuards(JwtAuthGuard, TenantGuard, RolesGuard, FinanceScopeGuard)
@Roles(...financeWriters, UserRole.AUDITOR)
export class FinanceController {
  constructor(private readonly service: FinanceService) {}

  @Get() overview() {
    return this.service.overview();
  }
  @Get('ledger') ledger(@Query() query: FinanceLedgerQuery) {
    return this.service.ledger(query);
  }
  @Post('initialize') @Roles(...financeWriters) initialize(@CurrentUser() u: CurrentUserData) {
    return this.service.initialize(u);
  }
  @Post('sync') @Roles(...financeWriters) sync(@CurrentUser() u: CurrentUserData) {
    return this.service.sync(u);
  }
  @Post('accounts') @Roles(...financeWriters) account(
    @CurrentUser() u: CurrentUserData,
    @Body() dto: FinanceAccountDto
  ) {
    return this.service.account(u, dto);
  }
  @Post('journals') @Roles(...financeWriters) journal(
    @CurrentUser() u: CurrentUserData,
    @Body() dto: FinanceJournalDto
  ) {
    return this.service.journal(u, dto);
  }
  @Post('journals/:id/reverse') @Roles(...financeWriters) reverse(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinanceReasonDto
  ) {
    return this.service.reverse(u, id, dto.reason);
  }
  @Post('invoices/:id/credit-notes') @Roles(...financeWriters) credit(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinanceAdjustmentDto
  ) {
    return this.service.credit(u, id, dto);
  }
  @Post('payments/:id/refunds') @Roles(...financeWriters) refund(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinanceAdjustmentDto
  ) {
    return this.service.refund(u, id, dto);
  }
  @Post('expenses') @Roles(...financeWriters) expense(
    @CurrentUser() u: CurrentUserData,
    @Body() dto: FinanceExpenseDto
  ) {
    return this.service.expense(u, dto);
  }
  @Post('expenses/:id/post') @Roles(...financeWriters) postExpense(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.service.postExpense(u, id);
  }
  @Post('expenses/:id/void') @Roles(...financeWriters) voidExpense(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinanceReasonDto
  ) {
    return this.service.voidExpense(u, id, dto.reason);
  }
  @Post('payroll/:id/execute') @Roles(...financeWriters) execute(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinanceExecutionDto
  ) {
    return this.service.executePayroll(u, id, dto);
  }
  @Post('employees/:id/bank-details') @Roles(...financeWriters) bankDetails(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinanceBankDetailsDto
  ) {
    return this.service.bankDetails(u, id, dto);
  }
  @Get('employees/:id/bank-details')
  @Header('Cache-Control', 'no-store')
  @Roles(...financeWriters)
  getBankDetails(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.getBankDetails(id);
  }
  @Post('employees/:id/bank-details/verify') @Roles(...financeManagers) verifyBank(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinanceBankVerificationDto
  ) {
    return this.service.verifyBankDetails(u, id, dto.updatedAt);
  }
  @Get('payroll/:id/bank-file') @Roles(...financeWriters) async bankFile(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response
  ) {
    const csv = await this.service.payrollBankFile(u, id);
    res.setHeader('Cache-Control', 'no-store');
    res
      .type('text/csv')
      .attachment('payroll-bank-' + id + '.csv')
      .send(csv);
  }
  @Post('statements') @Roles(...financeWriters) statement(
    @CurrentUser() u: CurrentUserData,
    @Body() dto: FinanceStatementDto
  ) {
    return this.service.statement(u, dto);
  }
  @Get('statements/:id') statementDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.statementDetail(id);
  }
  @Post('statements/:id/lines/:lineId/match') @Roles(...financeWriters) match(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body() dto: FinanceMatchDto
  ) {
    return this.service.match(u, id, lineId, dto.journalLineId);
  }
  @Post('statements/:id/close') @Roles(...financeWriters) close(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string
  ) {
    return this.service.closeStatement(u, id);
  }
  @Post('statements/:id/cancel') @Roles(...financeWriters) cancel(
    @CurrentUser() u: CurrentUserData,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FinanceReasonDto
  ) {
    return this.service.cancelStatement(u, id, dto.reason);
  }
}
