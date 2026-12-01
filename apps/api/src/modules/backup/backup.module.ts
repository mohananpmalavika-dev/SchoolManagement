import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { BackupService } from './backup.service';
import { BackupController } from './backup.controller';
import { BackupScheduler } from './backup.scheduler';
import { EmailService } from '../../common/services/email.service';

@Module({
  imports: [ConfigModule],
  providers: [BackupService, BackupScheduler, EmailService],
  controllers: [BackupController],
  exports: [BackupService],
})
export class BackupModule {}
