import { UserRole } from '@krypton/types';
import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from '@nestjs/swagger';

import { PortalScope } from '../../../../common/decorators/portal-scope.decorator';
import { Roles } from '../../../../common/decorators/roles.decorator';

import { AttendanceAlertService } from './attendance-alert.service';
import { SendAttendanceAlertsDto } from './dto/send-attendance-alerts.dto';

@ApiTags('WhatsApp - Attendance Alerts')
@ApiBearerAuth()
@PortalScope('school')
@Roles(UserRole.SCHOOL_OWNER, UserRole.PRINCIPAL, UserRole.DEPUTY_PRINCIPAL, UserRole.SCHOOL_ADMIN, UserRole.TEACHER, UserRole.CLASS_TEACHER)
@Controller('whatsapp/attendance-alerts')
export class AttendanceAlertController {
  constructor(
    private readonly attendanceAlertService: AttendanceAlertService,
  ) {}

  @Post('send')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send attendance alerts via WhatsApp' })
  @ApiResponse({
    status: 200,
    description: 'Attendance alerts sent successfully',
    schema: {
      example: {
        totalProcessed: 15,
        successful: 14,
        failed: 1,
        details: [
          {
            studentId: 'uuid',
            studentName: 'Aarav Menon',
            guardianPhone: '+919876543210',
            status: 'ABSENT',
            success: true,
          },
        ],
      },
    },
  })
  async sendAttendanceAlerts(@Body() dto: SendAttendanceAlertsDto) {
    return this.attendanceAlertService.sendAttendanceAlerts({
      date: dto.date ? new Date(dto.date) : new Date(),
      classId: dto.classId,
      studentId: dto.studentId,
      status: dto.status,
      language: dto.language,
    });
  }

  @Post('send-absent')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send alerts for absent students only' })
  @ApiResponse({
    status: 200,
    description: 'Absent student alerts sent',
  })
  async sendAbsentAlerts(
    @Body() dto: { date?: string; classId?: string; language?: 'en' | 'hi' | 'ml' },
  ) {
    return this.attendanceAlertService.sendAttendanceAlerts({
      date: dto.date ? new Date(dto.date) : new Date(),
      classId: dto.classId,
      status: 'ABSENT',
      language: dto.language || 'en',
    });
  }

  @Post('send-late')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send alerts for late arrivals only' })
  @ApiResponse({
    status: 200,
    description: 'Late arrival alerts sent',
  })
  async sendLateAlerts(
    @Body() dto: { date?: string; classId?: string; language?: 'en' | 'hi' | 'ml' },
  ) {
    return this.attendanceAlertService.sendAttendanceAlerts({
      date: dto.date ? new Date(dto.date) : new Date(),
      classId: dto.classId,
      status: 'LATE',
      language: dto.language || 'en',
    });
  }

  @Post('send-daily-summary')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send daily attendance summary to all parents',
  })
  @ApiResponse({
    status: 200,
    description: 'Daily summaries sent',
  })
  async sendDailySummary(
    @Body() dto: { date?: string; language?: 'en' | 'hi' | 'ml' },
  ) {
    return this.attendanceAlertService.sendDailyAttendanceSummary(
      dto.date ? new Date(dto.date) : new Date(),
      dto.language || 'en',
    );
  }

  @Post('instant-alert')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send instant alert for a specific attendance record',
  })
  @ApiResponse({
    status: 200,
    description: 'Instant alert sent',
  })
  async sendInstantAlert(
    @Body() dto: { attendanceId: string; language?: 'en' | 'hi' | 'ml' },
  ) {
    const result = await this.attendanceAlertService.sendInstantAlert(
      dto.attendanceId,
      dto.language || 'en',
    );

    return {
      success: result,
      message: result
        ? 'Instant alert sent successfully'
        : 'Failed to send instant alert',
    };
  }
}

