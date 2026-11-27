import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { GovernmentPortalMapping } from '@prisma/client';

import {
  CreatePortalMappingDto,
  PortalColumnDto,
  ReviewPortalMappingDto,
  PORTAL_TEMPLATES,
} from '../dto/portal-mapping.dto';
import type { Cell } from '../utils/workbook';

import { append, Db, json, parseDate, sha, stable } from './compliance-core';

export const mappingSources = {
  ENROLLMENT_STATISTICS: [
    'admissionNumber',
    'name',
    'fatherName',
    'motherName',
    'dateOfBirth',
    'gender',
    'className',
    'academicYearId',
    'enrolledOn',
    'penNumber',
    'apaarId',
    'aadhaarLast4',
    'birthCertNumber',
    'schoolName',
    'udiseSchoolCode',
    'affiliationNumber',
  ],
  TEACHER_DATA_REPORT: [
    'staffNumber',
    'teacherCode',
    'name',
    'gender',
    'email',
    'phone',
    'department',
    'employmentType',
    'hireDate',
  ],
  EXAMINATION_ANALYSIS: [
    'admissionNumber',
    'name',
    'examName',
    'subjectCode',
    'subject',
    'marks',
    'totalMarks',
    'percentage',
    'passed',
  ],
} as const;
export const portalTargets = PORTAL_TEMPLATES.map((templateId) => ({
  templateId,
  reportType:
    templateId === 'TEACHER_MANDATORY_DISCLOSURE'
      ? 'TEACHER_DATA_REPORT'
      : templateId === 'EXAM_BOARD_REGISTER'
        ? 'EXAMINATION_ANALYSIS'
        : 'ENROLLMENT_STATISTICS',
  directSubmission: 'AUTHORIZED_ACCESS_REQUIRED',
}));
type Definition = { columns: PortalColumnDto[] };
export const mappingToday = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
export const mappingHash = (value: {
  templateId: string;
  officialVersion: string;
  officialSourceUrl: string;
  validFrom: Date | string;
  validUntil: Date | string;
  definition: unknown;
}) =>
  sha(
    stable({
      templateId: value.templateId,
      officialVersion: value.officialVersion,
      officialSourceUrl: value.officialSourceUrl,
      validFrom: new Date(value.validFrom).toISOString().slice(0, 10),
      validUntil: new Date(value.validUntil).toISOString().slice(0, 10),
      definition: value.definition,
    })
  );

export function validateMappingDefinition(dto: CreatePortalMappingDto) {
  if (dto.name.trim().length < 3 || !dto.officialVersion.trim())
    throw new BadRequestException('Enter a mapping name and the authority’s template version');
  const target = portalTargets.find((t) => t.templateId === dto.templateId);
  if (!target) throw new BadRequestException('Unsupported portal');
  let source: URL;
  try {
    source = new URL(dto.officialSourceUrl);
  } catch {
    throw new BadRequestException('Enter a valid HTTPS source link');
  }
  if (
    source.protocol !== 'https:' ||
    source.username ||
    source.password ||
    !source.hostname.includes('.')
  )
    throw new BadRequestException(
      'Use the HTTPS source link for the authority’s template or instructions'
    );
  const validFrom = parseDate(dto.validFrom),
    validUntil = parseDate(dto.validUntil);
  if (validFrom > validUntil) throw new BadRequestException('Mapping validity dates are reversed');
  const allowed = mappingSources[
    target.reportType as keyof typeof mappingSources
  ] as readonly string[];
  const headers = new Set<string>();
  if (!dto.columns.length || dto.columns.length > 150)
    throw new BadRequestException('Use 1–150 target columns');
  for (const col of dto.columns) {
    if (
      !col.header.trim() ||
      col.header !== col.header.trim() ||
      headers.has(col.header.toLocaleLowerCase())
    )
      throw new BadRequestException(
        'Column headings must be nonblank, unique and copied exactly without surrounding spaces'
      );
    headers.add(col.header.toLocaleLowerCase());
    if (col.sourceField !== 'UNAVAILABLE' && !allowed.includes(col.sourceField))
      throw new BadRequestException(
        'Choose an available saved school field, or mark the field unavailable'
      );
    if (col.valueMap) {
      if (
        Object.entries(col.valueMap).length > 500 ||
        Object.entries(col.valueMap).some(
          ([key, value]) =>
            !key.length || key.length > 200 || typeof value !== 'string' || value.length > 200
        )
      )
        throw new BadRequestException('Value translations must contain at most 500 text pairs');
    }
    if (
      col.dateFormat &&
      col.dateFormat !== 'NONE' &&
      !['dateOfBirth', 'enrolledOn', 'hireDate'].includes(col.sourceField)
    )
      throw new BadRequestException('Date formatting requires a saved date field');
    if (col.valueMap && col.dateFormat && col.dateFormat !== 'NONE')
      throw new BadRequestException(
        'Choose either date formatting or value translations for a column'
      );
  }
  return { validFrom, validUntil, definition: { columns: dto.columns } };
}

export async function createMapping(
  tx: Db,
  tenantId: string,
  actorId: string,
  dto: CreatePortalMappingDto
) {
  const { validFrom, validUntil, definition } = validateMappingDefinition(dto);
  const previous = await tx.governmentPortalMapping.findFirst({
    where: { tenantId, templateId: dto.templateId, officialVersion: dto.officialVersion.trim() },
    orderBy: { revision: 'desc' },
  });
  const data = {
    tenantId,
    templateId: dto.templateId,
    name: dto.name.trim(),
    officialVersion: dto.officialVersion.trim(),
    officialSourceUrl: dto.officialSourceUrl,
    validFrom,
    validUntil,
    definition: json(definition),
    status: 'DRAFT',
    createdBy: actorId,
    revision: (previous?.revision || 0) + 1,
  };
  const row = await tx.governmentPortalMapping.create({
    data: { ...data, definitionHash: mappingHash(data) },
  });
  await append(tx, tenantId, actorId, 'PORTAL_MAPPING', row.id, 'MAPPING_CREATED', {
    templateId: row.templateId,
    officialVersion: row.officialVersion,
    revision: row.revision,
    definitionHash: row.definitionHash,
    officialSourceUrl: row.officialSourceUrl,
  });
  return row;
}

export async function reviewMapping(
  tx: Db,
  tenantId: string,
  actorId: string,
  id: string,
  dto: ReviewPortalMappingDto
) {
  const row = await tx.governmentPortalMapping.findFirst({ where: { tenantId, id } });
  if (!row) throw new NotFoundException('Portal mapping not found');
  if (row.definitionHash !== dto.definitionHash || mappingHash(row) !== row.definitionHash)
    throw new ConflictException('Mapping evidence changed. Review the current revision');
  if (dto.action === 'APPROVE') {
    if (row.createdBy === actorId)
      throw new ForbiddenException('A different school manager must review the mapping');
    if (row.status === 'APPROVED') return row;
    if (row.status !== 'DRAFT')
      throw new ConflictException('Create a new mapping revision for a retired format');
    if (row.validUntil.toISOString().slice(0, 10) < mappingToday())
      throw new ConflictException('This mapping has expired');
  } else if (row.status === 'RETIRED') return row;
  const updated = await tx.governmentPortalMapping.update({
    where: { id, tenantId },
    data:
      dto.action === 'APPROVE'
        ? { status: 'APPROVED', approvedBy: actorId, approvedAt: new Date() }
        : { status: 'RETIRED', retiredAt: new Date() },
  });
  await append(tx, tenantId, actorId, 'PORTAL_MAPPING', id, 'MAPPING_' + dto.action, {
    definitionHash: row.definitionHash,
    notes: dto.notes,
  });
  return updated;
}

export async function usableMapping(db: Db, tenantId: string, id: string, templateId: string) {
  const row = await db.governmentPortalMapping.findFirst({ where: { id, tenantId } });
  if (!row) throw new NotFoundException('Portal mapping not found');
  if (row.templateId !== templateId)
    throw new BadRequestException('Mapping belongs to another portal template');
  if (row.status !== 'APPROVED' || !row.approvedBy || row.approvedBy === row.createdBy)
    throw new ConflictException('An independently reviewed mapping is required');
  const today = mappingToday();
  if (
    row.validFrom.toISOString().slice(0, 10) > today ||
    row.validUntil.toISOString().slice(0, 10) < today
  )
    throw new ConflictException('The mapping is outside its validity dates');
  if (mappingHash(row) !== row.definitionHash)
    throw new ConflictException('Portal mapping integrity check failed');
  return row;
}

export function mappedExport(
  report: { reportType: string; reportData: unknown },
  mapping: GovernmentPortalMapping
) {
  const target = portalTargets.find((t) => t.templateId === mapping.templateId);
  if (!target || target.reportType !== report.reportType)
    throw new BadRequestException('Choose a report matching the mapping’s source records');
  const rows = (report.reportData as { rows?: Record<string, unknown>[] })?.rows || [];
  const { columns } = mapping.definition as unknown as Definition;
  const issues: { severity: string; entityId?: string; field: string; message: string }[] = [];
  let errors = 0;
  const issue = (field: string, message: string, entityId?: unknown) => {
    errors++;
    if (issues.length < 200)
      issues.push({
        severity: 'ERROR',
        entityId: typeof entityId === 'string' ? entityId : undefined,
        field,
        message,
      });
  };
  if (!rows.length) issue('rows', 'The saved snapshot contains no records');
  const seen = columns.map(() => new Set<string>());
  const table: Cell[][] = [
    columns.map((c) => c.header),
    ...rows.map((row) =>
      columns.map((col, i) => {
        let value = col.sourceField === 'UNAVAILABLE' ? '' : row[col.sourceField];
        if (value !== undefined && value !== null && typeof value === 'object') {
          issue(col.header, 'This source is not a single saved value', row.id);
          value = '';
        }
        if (value === undefined || value === null || value === '') {
          if (col.required)
            issue(
              col.header,
              col.sourceField === 'UNAVAILABLE'
                ? 'Required official field is not stored by the school system; complete it in the portal or add a supported source'
                : 'Required saved value is missing',
              row.id
            );
          return '';
        }
        if (col.valueMap) {
          const key = String(value);
          if (!Object.prototype.hasOwnProperty.call(col.valueMap, key)) {
            issue(col.header, 'No reviewed portal-code translation for this saved value', row.id);
            return '';
          }
          value = col.valueMap[key];
        } else if (col.dateFormat && col.dateFormat !== 'NONE') {
          const text = String(value);
          try {
            if (text.length !== 10) throw new Error();
            parseDate(text);
          } catch {
            issue(col.header, 'Saved value is not a valid calendar date', row.id);
            return '';
          }
          const [y, m, d] = text.split('-');
          value =
            col.dateFormat === 'DD/MM/YYYY'
              ? `${d}/${m}/${y}`
              : col.dateFormat === 'DD-MM-YYYY'
                ? `${d}-${m}-${y}`
                : text;
        }
        if (col.required && String(value).trim() === '')
          issue(col.header, 'Required portal value is blank after translation', row.id);
        if (col.unique && String(value) !== '') {
          if (seen[i].has(String(value)))
            issue(col.header, 'Duplicate value in a column marked unique', row.id);
          seen[i].add(String(value));
        }
        return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
          ? value
          : '';
      })
    ),
  ];
  return {
    table,
    validation: {
      ready: errors === 0,
      errors,
      warnings: 0,
      issues,
      recordCount: rows.length,
      complianceVerified: false,
      mapping: {
        id: mapping.id,
        definitionHash: mapping.definitionHash,
        officialVersion: mapping.officialVersion,
        revision: mapping.revision,
        officialSourceUrl: mapping.officialSourceUrl,
        approvedBy: mapping.approvedBy,
        approvedAt: mapping.approvedAt,
      },
      notice:
        'Columns and codes follow this school’s reviewed mapping. Authority acceptance and direct submission require the official portal; no identifier or missing field has been invented.',
    },
  };
}
