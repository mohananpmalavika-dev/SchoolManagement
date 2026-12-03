import { Module } from '@nestjs/common';

import { RedisService } from '../../common/services/redis.service';
import { DatabaseModule } from '../../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { WhatsAppService } from '../communications/whatsapp/whatsapp.service';

import { AcademicRolloverController } from './academic-rollover.controller';
import { AcademicRolloverService } from './academic-rollover.service';
import { AdmissionAccountsService } from './admission-accounts.service';
import { CheckInController } from './check-in.controller';
import { CheckInService } from './check-in.service';
import { OperationsController, SchoolPublicController } from './operations.controller';
import { OperationsService } from './operations.service';
import { SchedulePlannerController } from './schedule-planner.controller';
import { SchedulePlannerService } from './schedule-planner.service';
import { SchoolMessagingController } from './school-messaging.controller';
import { SavedTransportController } from './transport.controller';
import { SavedTransportService } from './transport.service';
@Module({imports:[DatabaseModule,AuthModule],controllers:[OperationsController,SchoolPublicController,SavedTransportController,CheckInController,SchedulePlannerController,SchoolMessagingController,AcademicRolloverController],providers:[OperationsService,AdmissionAccountsService,SavedTransportService,CheckInService,RedisService,SchedulePlannerService,WhatsAppService,AcademicRolloverService],exports:[OperationsService]})
export class OperationsModule {}
