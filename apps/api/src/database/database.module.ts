import { Global, Module } from '@nestjs/common';

import { SchoolRecordAccessGuard } from '../common/guards/school-record-access.guard';

import { PrismaService } from './prisma.service';
import { TenantService } from './tenant.service';

@Global()
@Module({
  providers: [PrismaService, TenantService, SchoolRecordAccessGuard],
  exports: [PrismaService, TenantService, SchoolRecordAccessGuard],
})
export class DatabaseModule {}
