import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module';

import { CampusController } from './campus.controller';
import { CampusService } from './campus.service';
import { DirectoryImportService } from './directory-import.service';
@Module({ imports: [DatabaseModule], controllers: [CampusController], providers: [CampusService, DirectoryImportService], exports: [CampusService, DirectoryImportService] })
export class CampusModule {}
