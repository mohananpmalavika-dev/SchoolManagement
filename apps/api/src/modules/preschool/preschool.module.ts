import { Module } from '@nestjs/common';

import { EmailService } from '../../common/services/email.service';
import { StorageService } from '../../common/services/storage.service';
import { DatabaseModule } from '../../database/database.module';
import { WhatsAppService } from '../communications/whatsapp/whatsapp.service';
import { ParentEngagementNotificationsModule } from '../parent-engagement-notifications/parent-engagement-notifications.module';
import { AIProviderService } from '../teacher-ai/ai-provider.service';

import { ClassroomCameraService } from './classroom-camera.service';
import { PreschoolAccessService } from './preschool-access.service';
import { PreschoolContentService } from './preschool-content.service';
import { PreschoolMediaService } from './preschool-media.service';
import { PreschoolPickupService } from './preschool-pickup.service';
import { PreschoolController } from './preschool.controller';
import { PreschoolService } from './preschool.service';

@Module({
  imports: [DatabaseModule, ParentEngagementNotificationsModule],
  controllers: [PreschoolController],
  providers: [
    PreschoolAccessService,
    PreschoolPickupService,
    PreschoolService,
    PreschoolContentService,
    ClassroomCameraService,
    PreschoolMediaService,
    StorageService,
    EmailService,
    WhatsAppService,
    AIProviderService,
  ],
})
export class PreschoolModule {}
