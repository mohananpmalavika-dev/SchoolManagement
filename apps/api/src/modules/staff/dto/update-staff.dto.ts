import { PartialType } from '@nestjs/swagger';
import { IsOptional, IsDateString } from 'class-validator';

import { CreateStaffDto } from './create-staff.dto';

export class UpdateStaffDto extends PartialType(CreateStaffDto) {
  @IsOptional()
  @IsDateString()
  terminationDate?: string;
}
