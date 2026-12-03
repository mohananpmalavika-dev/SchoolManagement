import { Module } from '@nestjs/common';

import { HrScopeGuard } from './hrms-scope.guard';
import { HrmsController } from './hrms.controller';
import { HrmsService } from './hrms.service';

@Module({
  controllers: [HrmsController],
  providers: [HrmsService, HrScopeGuard],
  exports: [HrmsService],
})
export class HrmsModule {}
