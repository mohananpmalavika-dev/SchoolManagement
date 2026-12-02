import { ParentEngagementNotificationsModule } from '../parent-engagement-notifications/parent-engagement-notifications.module';
import { ExaminationsModule } from '../examinations/examinations.module';
import { Module } from '@nestjs/common';
import { WorkspaceController } from './workspace.controller';
import { WorkspaceService } from './workspace.service';
import { MisService } from './mis.service';
import { FeesModule } from '../fees/fees.module';
import { PaymentsGatewayModule } from '../payments-gateway/payments-gateway.module';
import { TimetableModule } from '../timetable/timetable.module';
import { AssignmentFilesService } from './assignment-files.service';
import { AssignmentFilesController } from './assignment-files.controller';
import { StorageService } from '../../common/services/storage.service';
import { LibraryModule } from '../library/library.module';

@Module({
  imports: [ParentEngagementNotificationsModule, ExaminationsModule, FeesModule, PaymentsGatewayModule, TimetableModule, LibraryModule],
  controllers: [AssignmentFilesController, WorkspaceController],
  providers: [WorkspaceService, MisService, AssignmentFilesService, StorageService],
})
export class WorkspaceModule {}
