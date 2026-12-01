import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsUUID,
  IsInt,
  Min,
  IsEnum,
  IsString,
  IsOptional,
  IsDateString,
  IsBoolean,
  MinLength,
} from 'class-validator';
import { PaymentMethod } from '@krypton/types';

export class RecordPaymentDto {
  @ApiProperty({ description: 'Invoice ID to allocate payment to' })
  @IsUUID()
  invoiceId: string;

  @ApiProperty({
    description: 'Payment amount in minor units (paise)',
    example: 500000,
    minimum: 1,
  })
  @IsInt()
  @Min(1)
  amount: number;

  @ApiProperty({
    description: 'Payment method',
    enum: PaymentMethod,
    example: PaymentMethod.UPI,
  })
  @IsEnum(PaymentMethod)
  paymentMethod: PaymentMethod;

  @ApiProperty({
    description: 'Payment reference (UTR, Razorpay payment ID, cheque number, etc.)',
    example: 'UTR428391045612',
  })
  @IsString()
  @MinLength(3)
  reference: string;

  @ApiPropertyOptional({
    description: 'Payment date (defaults to now)',
    example: '2024-01-15',
  })
  @IsOptional()
  @IsDateString()
  paymentDate?: string;

  @ApiPropertyOptional({ description: 'Additional notes' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({
    description: 'Mark cheque/DD/bank transfer payment as pending bank clearing until cleared by finance staff',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  pendingClearance?: boolean;
}

export class BouncePaymentDto {
  @ApiProperty({ description: 'Reason for cheque/payment bounce' })
  @IsString()
  @MinLength(3)
  reason: string;

  @ApiPropertyOptional({ description: 'Optional bank/cheque dishonour fee in minor units (paise)', default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  bounceFee?: number;
}

export class AssessOverdueInvoicesDto {
  @ApiPropertyOptional({ description: 'Optional late fee per overdue invoice in minor units (paise)', default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  lateFee?: number;
}
