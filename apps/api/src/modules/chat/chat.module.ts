import { Module } from '@nestjs/common';

import { StorageService } from '../../common/services/storage.service';
import { DatabaseModule } from '../../database/database.module';

import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { CollaborationController } from './collaboration.controller';
import { CollaborationService } from './collaboration.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ChatController,CollaborationController],
  providers: [ChatService, StorageService,CollaborationService],
  exports: [ChatService],
})
export class ChatModule {}
