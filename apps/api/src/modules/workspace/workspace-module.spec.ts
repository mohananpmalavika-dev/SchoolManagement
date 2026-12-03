import { Global, Module } from '@nestjs/common';
import { MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { StorageService } from '../../common/services/storage.service';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';
import { LibraryController } from '../library/library.controller';
import { LibraryModule } from '../library/library.module';
import { LibraryService } from '../library/library.service';

import { AssignmentFilesController } from './assignment-files.controller';
import { AssignmentFilesService } from './assignment-files.service';
import { MisService } from './mis.service';
import { WorkspaceModule } from './workspace.module';
import { WorkspaceService } from './workspace.service';

@Module({})
class UnrelatedSchoolModule {}

@Global()
@Module({
  providers: [
    { provide: PrismaService, useValue: {} },
    { provide: TenantService, useValue: { requireTenantContext: () => 'test-school' } },
    { provide: ConfigService, useValue: { get: (_key: string, fallback?: unknown) => fallback } },
  ],
  exports: [PrismaService, TenantService, ConfigService],
})
class SchoolInfrastructure {}

describe('Workspace production notebook provider wiring', () => {
  it('resolves the real file controller, service and private storage in WorkspaceModule', async () => {
    const builder = Test.createTestingModule({ imports: [SchoolInfrastructure, WorkspaceModule] })
      .overrideProvider(WorkspaceService).useValue({})
      .overrideProvider(MisService).useValue({});
    // Keep the actual WorkspaceModule registration. Other school feature modules
    // do not participate in notebook storage and must not start external services.
    for (const imported of Reflect.getMetadata(MODULE_METADATA.IMPORTS, WorkspaceModule))
      if(imported!==LibraryModule)builder.overrideModule(imported).useModule(UnrelatedSchoolModule);
    const module = await builder.compile();
    try {
      expect(module.get(AssignmentFilesController)).toBeInstanceOf(AssignmentFilesController);
      expect(module.get(AssignmentFilesService)).toBeInstanceOf(AssignmentFilesService);
      expect(module.get(StorageService).isConfigured()).toBe(false);
      expect(module.get(LibraryService)).toBeInstanceOf(LibraryService);
      expect(module.get(LibraryController)).toBeInstanceOf(LibraryController);
    } finally { await module.close(); }
  });
});
