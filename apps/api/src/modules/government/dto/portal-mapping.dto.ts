import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

export const PORTAL_TEMPLATES = [
  'CBSE_OASIS_LOC',
  'ICSE_COUNCIL_RETURN',
  'STATE_BOARD_ANNUAL_RETURN',
  'UDISE_PLUS_SDMIS',
  'APAAR_PEN_REGISTRY',
  'TEACHER_MANDATORY_DISCLOSURE',
  'EXAM_BOARD_REGISTER',
];
export class PortalColumnDto {
  @IsString() @MinLength(1) @MaxLength(120) header: string;
  @IsString() @MinLength(1) @MaxLength(100) sourceField: string;
  @IsBoolean() required: boolean;
  @IsOptional() @IsObject() valueMap?: Record<string, string>;
  @IsOptional() @IsIn(['NONE', 'YYYY-MM-DD', 'DD/MM/YYYY', 'DD-MM-YYYY']) dateFormat?: string;
  @IsOptional() @IsBoolean() unique?: boolean;
}
export class CreatePortalMappingDto {
  @IsIn(PORTAL_TEMPLATES) templateId: string;
  @IsString() @MinLength(3) @MaxLength(120) name: string;
  @IsString() @MinLength(1) @MaxLength(100) officialVersion: string;
  @IsString() @Matches(/^https:\/\/\S+$/i) @MaxLength(1000) officialSourceUrl: string;
  @IsDateString() @Matches(/^\d{4}-\d{2}-\d{2}$/) validFrom: string;
  @IsDateString() @Matches(/^\d{4}-\d{2}-\d{2}$/) validUntil: string;
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(150)
  @ValidateNested({ each: true })
  @Type(() => PortalColumnDto)
  columns: PortalColumnDto[];
}
export class ReviewPortalMappingDto {
  @IsIn(['APPROVE', 'RETIRE']) action: 'APPROVE' | 'RETIRE';
  @IsString() @Matches(/^[a-f0-9]{64}$/) definitionHash: string;
  @IsString() @MinLength(10) @MaxLength(2000) notes: string;
}
export class PortalValidationQuery {
  @IsOptional() @IsString() templateId = 'SCHOOL_REPORT';
  @IsOptional() @IsUUID() mappingId?: string;
}
