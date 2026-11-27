import 'reflect-metadata';
import type { GovernmentPortalMapping } from '@prisma/client';

import { CreatePortalMappingDto, PORTAL_TEMPLATES } from './dto/portal-mapping.dto';
import { Db } from './services/compliance-core';
import {
  mappedExport,
  mappingHash,
  mappingToday,
  portalTargets,
  reviewMapping,
  usableMapping,
  validateMappingDefinition,
} from './services/portal-mappings';

const dto = (change: Partial<CreatePortalMappingDto> = {}): CreatePortalMappingDto => ({
  templateId: 'CBSE_OASIS_LOC',
  name: 'Reviewed school format',
  officialVersion: '2026-27 revision 1',
  officialSourceUrl: 'https://authority.example.test/current-format',
  validFrom: '2026-01-01',
  validUntil: '2026-12-31',
  columns: [{ header: 'Pupil name', sourceField: 'name', required: true }],
  ...change,
});
const profile = (change: Partial<GovernmentPortalMapping> = {}): GovernmentPortalMapping => {
  const input = dto();
  const base = {
    id: 'mapping',
    tenantId: 'school',
    templateId: input.templateId,
    name: input.name,
    officialVersion: input.officialVersion,
    officialSourceUrl: input.officialSourceUrl,
    validFrom: new Date(input.validFrom),
    validUntil: new Date(input.validUntil),
    revision: 1,
    definition: { columns: input.columns },
    status: 'APPROVED',
    createdBy: 'maker',
    approvedBy: 'reviewer',
    approvedAt: new Date('2026-01-01'),
    retiredAt: null,
    createdAt: new Date('2026-01-01'),
    definitionHash: '',
    ...change,
  } as GovernmentPortalMapping;
  base.definitionHash = mappingHash(base);
  return base;
};
describe('Reviewed portal mapping formats', () => {
  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-26T12:00:00Z'));
  });
  afterEach(() => jest.useRealTimers());
  it.each(PORTAL_TEMPLATES)('supports %s without inventing an official layout', (templateId) => {
    const p = profile({ templateId });
    const reportType = portalTargets.find((t) => t.templateId === templateId)!.reportType;
    const result = mappedExport(
      { reportType, reportData: { rows: [{ id: 'pupil', name: 'Anu' }] } },
      p
    );
    expect(result.table).toEqual([['Pupil name'], ['Anu']]);
    expect(result.validation).toMatchObject({
      ready: true,
      complianceVerified: false,
      mapping: { definitionHash: p.definitionHash },
    });
  });
  it('keeps exact column order, zero-prefixed identifiers, reviewed codes and date format', () => {
    const p = profile({
      definition: {
        columns: [
          { header: 'PEN', sourceField: 'penNumber', required: true, unique: true },
          { header: 'SEX', sourceField: 'gender', required: true, valueMap: { FEMALE: '2' } },
          { header: 'DOB', sourceField: 'dateOfBirth', required: true, dateFormat: 'DD/MM/YYYY' },
        ],
      },
    });
    const result = mappedExport(
      {
        reportType: 'ENROLLMENT_STATISTICS',
        reportData: {
          rows: [
            { id: 'pupil', penNumber: '000123456789', gender: 'FEMALE', dateOfBirth: '2015-03-02' },
          ],
        },
      },
      p
    );
    expect(result.table).toEqual([
      ['PEN', 'SEX', 'DOB'],
      ['000123456789', '2', '02/03/2015'],
    ]);
    expect(result.validation.ready).toBe(true);
  });
  it('rejects unknown code translations rather than passing local codes to a portal', () => {
    const p = profile({
      definition: {
        columns: [
          { header: 'SEX', sourceField: 'gender', required: true, valueMap: { MALE: '1' } },
        ],
      },
    });
    const result = mappedExport(
      { reportType: 'ENROLLMENT_STATISTICS', reportData: { rows: [{ gender: 'FEMALE' }] } },
      p
    );
    expect(result.validation.ready).toBe(false);
    expect(result.table[1]).toEqual(['']);
  });
  it('blocks unsupported required fields and missing source values', () => {
    const p = profile({
      definition: {
        columns: [
          { header: 'Authority-only field', sourceField: 'UNAVAILABLE', required: true },
          { header: 'PEN', sourceField: 'penNumber', required: true },
        ],
      },
    });
    const result = mappedExport(
      { reportType: 'ENROLLMENT_STATISTICS', reportData: { rows: [{ id: 'pupil' }] } },
      p
    );
    expect(result.validation.errors).toBe(2);
    expect(result.table[1]).toEqual(['', '']);
  });
  it('rejects invalid calendar dates and duplicates in a unique identifier column', () => {
    const p = profile({
      definition: {
        columns: [
          { header: 'PEN', sourceField: 'penNumber', required: true, unique: true },
          { header: 'DOB', sourceField: 'dateOfBirth', required: true, dateFormat: 'DD-MM-YYYY' },
        ],
      },
    });
    const result = mappedExport(
      {
        reportType: 'ENROLLMENT_STATISTICS',
        reportData: {
          rows: [
            { penNumber: '001', dateOfBirth: '2015-02-31' },
            { penNumber: '001', dateOfBirth: '2015-03-01' },
          ],
        },
      },
      p
    );
    expect(result.validation.errors).toBe(2);
  });
  it('preserves genuine zero marks and never substitutes a different report type', () => {
    const p = profile({
      templateId: 'EXAM_BOARD_REGISTER',
      definition: { columns: [{ header: 'Marks', sourceField: 'marks', required: true }] },
    });
    expect(
      mappedExport({ reportType: 'EXAMINATION_ANALYSIS', reportData: { rows: [{ marks: 0 }] } }, p)
        .table[1]
    ).toEqual([0]);
    expect(() =>
      mappedExport({ reportType: 'ENROLLMENT_STATISTICS', reportData: { rows: [] } }, p)
    ).toThrow('matching');
  });
  it('caps displayed issues while keeping the full blocking error count', () => {
    const result = mappedExport(
      {
        reportType: 'ENROLLMENT_STATISTICS',
        reportData: { rows: Array.from({ length: 250 }, () => ({})) },
      },
      profile()
    );
    expect(result.validation.errors).toBe(250);
    expect(result.validation.issues).toHaveLength(200);
  });
  it('uses the Indian calendar date for expiry boundaries', () =>
    expect(mappingToday(new Date('2026-11-25T20:00:00Z'))).toBe('2026-11-26'));
  it.each([
    dto({ officialSourceUrl: 'https://[invalid' }),
    dto({ officialSourceUrl: 'http://authority.example.test/format' }),
    dto({ validUntil: '2025-12-31' }),
    dto({
      columns: [
        { header: 'Name', sourceField: 'name', required: true },
        { header: 'NAME', sourceField: 'name', required: true },
      ],
    }),
    dto({
      columns: [{ header: 'Private field', sourceField: 'fullAadhaarNumber', required: true }],
    }),
    dto({
      columns: [{ header: 'Name', sourceField: 'name', required: true, dateFormat: 'DD/MM/YYYY' }],
    }),
  ])('rejects an invalid mapping definition %#', (input) =>
    expect(() => validateMappingDefinition(input)).toThrow()
  );
  it('requires an independent reviewer and binds review to the exact definition', async () => {
    const p = profile({ status: 'DRAFT', approvedBy: null, approvedAt: null });
    const tx = {
      governmentPortalMapping: { findFirst: jest.fn().mockResolvedValue(p), update: jest.fn() },
    } as unknown as Db;
    const review = {
      action: 'APPROVE' as const,
      definitionHash: p.definitionHash,
      notes: 'Reviewed every official column',
    };
    await expect(reviewMapping(tx, 'school', 'maker', p.id, review)).rejects.toThrow('different');
    await expect(
      reviewMapping(tx, 'school', 'reviewer', p.id, { ...review, definitionHash: '0'.repeat(64) })
    ).rejects.toThrow('evidence changed');
    expect(tx.governmentPortalMapping.update).not.toHaveBeenCalled();
  });
  it.each([
    { status: 'DRAFT' },
    { status: 'RETIRED' },
    { validUntil: new Date('2026-11-25') },
    { validFrom: new Date('2026-11-27') },
    { approvedBy: 'maker' },
  ])('blocks unreviewed, retired, expired or not-yet-effective mappings %#', async (change) => {
    const p = profile(change);
    const tx = {
      governmentPortalMapping: { findFirst: jest.fn().mockResolvedValue(p) },
    } as unknown as Db;
    await expect(usableMapping(tx, 'school', p.id, p.templateId)).rejects.toThrow();
  });
  it('rejects foreign mappings and modified stored definitions', async () => {
    const lookup = jest.fn().mockResolvedValue(null);
    const tx = { governmentPortalMapping: { findFirst: lookup } } as unknown as Db;
    await expect(usableMapping(tx, 'school', 'foreign', 'CBSE_OASIS_LOC')).rejects.toThrow(
      'not found'
    );
    expect(lookup).toHaveBeenCalledWith({ where: { id: 'foreign', tenantId: 'school' } });
    const p = profile();
    p.definition = { columns: [] };
    lookup.mockResolvedValue(p);
    await expect(usableMapping(tx, 'school', p.id, p.templateId)).rejects.toThrow('integrity');
  });
});
