import { Module } from '@nestjs/common';

import { CommunicationsModule } from '../communications/communications.module';
import { TeacherAIModule } from '../teacher-ai/teacher-ai.module';

import { StudentAIController } from './student-ai.controller';
import { StudentAIService } from './student-ai.service';

@Module({
  imports: [TeacherAIModule, CommunicationsModule],
  controllers: [StudentAIController],
  providers: [StudentAIService],
  exports: [StudentAIService],
})
export class StudentAIModule {}
