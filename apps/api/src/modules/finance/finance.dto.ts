import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

class ReferenceDto {
  @IsString() @MinLength(3) @MaxLength(120) @Matches(/\S/) reference: string;
}
export class FinanceAdjustmentDto extends ReferenceDto {
  @IsInt() @Min(1) @Max(2147483647) amount: number;
  @IsString() @MinLength(5) @MaxLength(1000) @Matches(/\S/) reason: string;
}
export class FinanceAccountDto {
  @IsString() @Matches(/^[A-Z0-9_-]{3,20}$/) code: string;
  @IsString() @MinLength(3) @MaxLength(120) name: string;
  @IsIn(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']) type: string;
  @IsOptional() @IsBoolean() isBank?: boolean;
}
export class FinanceJournalLineDto {
  @IsUUID() accountId: string;
  @IsInt() @Min(0) @Max(2147483647) debit: number;
  @IsInt() @Min(0) @Max(2147483647) credit: number;
}
export class FinanceJournalDto extends ReferenceDto {
  @IsString() @MinLength(5) @MaxLength(1000) description: string;
  @IsDateString() postingDate: string;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => FinanceJournalLineDto)
  lines: FinanceJournalLineDto[];
}
export class FinanceExpenseDto extends ReferenceDto {
  @IsString() @MinLength(2) @MaxLength(120) payee: string;
  @IsString() @MinLength(5) @MaxLength(1000) description: string;
  @IsInt() @Min(1) @Max(2147483647) amount: number;
  @IsUUID() expenseAccountId: string;
  @IsUUID() settlementAccountId: string;
  @IsDateString() expenseDate: string;
}
export class FinanceExecutionDto extends ReferenceDto {
  @IsUUID() accountId: string;
  @IsDateString() paymentDate: string;
}
export class FinanceStatementLineDto extends ReferenceDto {
  @IsDateString() @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
  @IsInt() @Min(-2147483647) @Max(2147483647) amount: number;
}
export class FinanceStatementDto extends ReferenceDto {
  @IsUUID() accountId: string;
  @IsDateString() @Matches(/^\d{4}-\d{2}-\d{2}$/) startDate: string;
  @IsDateString() @Matches(/^\d{4}-\d{2}-\d{2}$/) endDate: string;
  @IsInt() @Min(-2147483647) @Max(2147483647) openingBalance: number;
  @IsInt() @Min(-2147483647) @Max(2147483647) closingBalance: number;
  @IsArray()
  @ArrayMaxSize(1000)
  @ValidateNested({ each: true })
  @Type(() => FinanceStatementLineDto)
  lines: FinanceStatementLineDto[];
}
export class FinanceMatchDto {
  @IsOptional() @IsUUID() journalLineId?: string | null;
}
export class FinanceReasonDto {
  @IsString() @MinLength(5) @MaxLength(1000) reason: string;
}
export class FinanceBankDetailsDto {
  @IsString() @MinLength(2) @MaxLength(120) accountHolderName: string;
  @IsString() @Matches(/^\d{6,30}$/) accountNumber: string;
  @IsString() @MinLength(2) @MaxLength(120) bankName: string;
  @IsString() @Matches(/^[A-Z]{4}0[A-Z0-9]{6}$/) ifscCode: string;
}
export class FinanceBankVerificationDto {
  @IsDateString() updatedAt: string;
}
export class FinanceLedgerQuery {
  @IsOptional() @IsUUID() accountId?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize = 50;
}
