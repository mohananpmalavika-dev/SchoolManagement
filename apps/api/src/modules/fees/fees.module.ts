import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';

import { FeesController } from './fees.controller';
import { FeesService } from './fees.service';

@Module({
  imports: [DatabaseModule],
  controllers: [FeesController],
  providers: [FeesService],
  exports: [FeesService],
})
export class FeesModule {}
