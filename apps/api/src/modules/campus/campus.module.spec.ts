import { Test } from '@nestjs/testing';

import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';

import { CampusController } from './campus.controller';
import { CampusModule } from './campus.module';
import { CampusService } from './campus.service';
import { DirectoryImportService } from './directory-import.service';


it('resolves the real campus module with its directory import and saved workflow services', async () => {
  const module = await Test.createTestingModule({ imports: [CampusModule] })
    .overrideProvider(PrismaService).useValue({})
    .overrideProvider(TenantService).useValue({ requireTenantContext: () => 'test-tenant' })
    .compile();
  try { expect(module.get(CampusController)).toBeInstanceOf(CampusController); expect(module.get(CampusService)).toBeInstanceOf(CampusService); expect(module.get(DirectoryImportService)).toBeInstanceOf(DirectoryImportService); }
  finally { await module.close(); }
});
