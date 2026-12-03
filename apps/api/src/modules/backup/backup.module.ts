import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { EmailService } from '../../common/services/email.service';

import { BackupController } from './backup.controller';
import { BackupScheduler } from './backup.scheduler';
import { BackupService } from './backup.service';


@Module({
  imports: [ConfigModule],
  providers: [BackupService, BackupScheduler, EmailService],
  controllers: [BackupController],
  exports: [BackupService],
})
export class BackupModule {}
