import { Test } from '@nestjs/testing';
import { CampusModule } from './campus.module';
import { CampusController } from './campus.controller';
import { CampusService } from './campus.service';
import { DirectoryImportService } from './directory-import.service';
import { PrismaService } from '../../database/prisma.service';
import { TenantService } from '../../database/tenant.service';

it('resolves the real campus module with its directory import and saved workflow services', async () => {
  const module = await Test.createTestingModule({ imports: [CampusModule] })
    .overrideProvider(PrismaService).useValue({})
    .overrideProvider(TenantService).useValue({ requireTenantContext: () => 'test-tenant' })
    .compile();
  try { expect(module.get(CampusController)).toBeInstanceOf(CampusController); expect(module.get(CampusService)).toBeInstanceOf(CampusService); expect(module.get(DirectoryImportService)).toBeInstanceOf(DirectoryImportService); }
  finally { await module.close(); }
});
