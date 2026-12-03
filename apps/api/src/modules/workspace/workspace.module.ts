import { Module } from '@nestjs/common';

import { StorageService } from '../../common/services/storage.service';
import { ExaminationsModule } from '../examinations/examinations.module';
import { FeesModule } from '../fees/fees.module';
import { LibraryModule } from '../library/library.module';
import { ParentEngagementNotificationsModule } from '../parent-engagement-notifications/parent-engagement-notifications.module';
import { PaymentsGatewayModule } from '../payments-gateway/payments-gateway.module';
import { TimetableModule } from '../timetable/timetable.module';

import { AssignmentFilesController } from './assignment-files.controller';
import { AssignmentFilesService } from './assignment-files.service';
import { MisService } from './mis.service';
import { WorkspaceController } from './workspace.controller';
import { WorkspaceService } from './workspace.service';



@Module({
  imports: [ParentEngagementNotificationsModule, ExaminationsModule, FeesModule, PaymentsGatewayModule, TimetableModule, LibraryModule],
  controllers: [AssignmentFilesController, WorkspaceController],
  providers: [WorkspaceService, MisService, AssignmentFilesService, StorageService],
})
export class WorkspaceModule {}
