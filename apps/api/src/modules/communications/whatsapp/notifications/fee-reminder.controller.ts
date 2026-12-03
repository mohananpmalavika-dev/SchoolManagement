import { UserRole } from '@krypton/types';
import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';

import { PortalScope } from '../../../../common/decorators/portal-scope.decorator';
import { Roles } from '../../../../common/decorators/roles.decorator';

import { SendFeeRemindersDto } from './dto/send-fee-reminders.dto';
import { FeeReminderService } from './fee-reminder.service';

@ApiTags('WhatsApp - Fee Reminders')
@ApiBearerAuth()
@PortalScope('school')
@Roles(UserRole.SCHOOL_OWNER, UserRole.PRINCIPAL, UserRole.DEPUTY_PRINCIPAL, UserRole.SCHOOL_ADMIN, UserRole.ACCOUNTANT)
@Controller('whatsapp/fee-reminders')
export class FeeReminderController {
  constructor(private readonly feeReminderService: FeeReminderService) {}

  @Post('send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send fee reminders via WhatsApp' })
  @ApiResponse({
    status: 200,
    description: 'Fee reminders sent successfully',
    schema: {
      example: {
        totalProcessed: 25,
        successful: 23,
        failed: 2,
        details: [
          {
            studentId: 'uuid',
            studentName: 'Aarav Menon',
            guardianPhone: '+919876543210',
            success: true,
          },
        ],
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid request parameters',
  })
  async sendFeeReminders(@Body() dto: SendFeeRemindersDto) {
    return this.feeReminderService.sendFeeReminders({
      invoiceId: dto.invoiceId,
      classId: dto.classId,
      studentId: dto.studentId,
      daysBeforeDue: dto.daysBeforeDue,
      overdueOnly: dto.overdueOnly,
      language: dto.language,
    });
  }

  @Post('send-overdue')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send reminders for all overdue fees' })
  @ApiResponse({
    status: 200,
    description: 'Overdue fee reminders sent',
  })
  async sendOverdueReminders(@Body() dto: { language?: 'en' | 'hi' | 'ml' }) {
    return this.feeReminderService.sendFeeReminders({
      overdueOnly: true,
      language: dto.language || 'en',
    });
  }

  @Post('send-upcoming')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send reminders for fees due soon' })
  @ApiResponse({
    status: 200,
    description: 'Upcoming fee reminders sent',
  })
  async sendUpcomingReminders(
    @Body() dto: { days?: number; language?: 'en' | 'hi' | 'ml' },
  ) {
    return this.feeReminderService.sendFeeReminders({
      daysBeforeDue: dto.days || 7, // Default 7 days before due
      language: dto.language || 'en',
    });
  }

  @Post('payment-confirmation')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send payment confirmation via WhatsApp' })
  @ApiResponse({
    status: 200,
    description: 'Payment confirmation sent',
  })
  async sendPaymentConfirmation(
    @Body() dto: { paymentId: string; language?: 'en' | 'hi' | 'ml' },
  ) {
    const result = await this.feeReminderService.sendPaymentConfirmation(
      dto.paymentId,
      dto.language || 'en',
    );

    return {
      success: result,
      message: result
        ? 'Payment confirmation sent successfully'
        : 'Failed to send payment confirmation',
    };
  }
}

