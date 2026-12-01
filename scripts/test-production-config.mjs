import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateProductionConfig } from './verify-production-config.mjs';

const valid = {
  PUBLIC_ORIGIN: 'https://school.production.test', PUBLIC_HOSTNAME: 'school.production.test',
  TLS_CONTACT_EMAIL: 'ops@production.test', DB_PASSWORD: 'a'.repeat(64), REDIS_PASSWORD: 'r'.repeat(64),
  JWT_SECRET: 'access-' + 'b'.repeat(64), JWT_REFRESH_SECRET: 'refresh-' + 'c'.repeat(64),
  ENCRYPTION_MASTER_KEY: 'master-' + 'd'.repeat(64), ENCRYPTION_KEY: 'legacy-' + 'e'.repeat(64), ENCRYPTION_SALT: 'f'.repeat(64),
  SMTP_HOST: 'smtp.production.test', EMAIL_FROM: 'school@production.test',
  S3_ENDPOINT: 'https://media.production.test', S3_BUCKET: 'school-private', S3_ACCESS_KEY: 'media-access', S3_SECRET_KEY: 'media-secret',
  BACKUP_S3_ENDPOINT: 'https://backup.production.test', BACKUP_S3_BUCKET: 'school-backups', BACKUP_S3_ACCESS_KEY: 'backup-access', BACKUP_S3_SECRET_KEY: 'backup-secret',
  BACKUP_KEY_SECRET_FILE: '/etc/krypton/backup-key',
};

test('valid deployment settings pass configuration checks while live acceptance remains unverified', () => {
  const report = validateProductionConfig(valid);
  assert.equal(report.configurationValidated, true);
  assert.equal(report.productionVerified, false);
  for (const key of ['JWT_SECRET', 'S3_SECRET_KEY', 'DB_PASSWORD']) assert(!JSON.stringify(report).includes(valid[key]));
});

test('fails closed for missing infrastructure, unsafe origins, reused keys and insecure camera mode', () => {
  for (const change of [
    { PUBLIC_ORIGIN: 'http://school.production.test' }, { PUBLIC_HOSTNAME: 'another.production.test' },
    { PUBLIC_ORIGIN: 'https://operator:private@school.production.test' },
    { DB_PASSWORD: 'contains@reserved:characters-123456789' }, { REDIS_PASSWORD: '' },
    { S3_SECRET_KEY: '' }, { BACKUP_S3_BUCKET: '' }, { BACKUP_REQUIRE_OFFSITE: 'false' },
    { BACKUP_ENABLED: 'false' }, { BACKUP_KEY_SECRET_FILE: '' }, { SMTP_HOST: '' },
    { SMTP_USER: 'school' }, { ENCRYPTION_KEY: valid.JWT_SECRET }, { CCTV_ALLOW_INSECURE_HTTP: 'true' },
    { S3_PUBLIC_URL: 'http://media.production.test' },
    { TRUST_PROXY: 'true' }, { TRUST_PROXY: '0.0.0.0/0' },
  ]) assert.equal(validateProductionConfig({ ...valid, ...change }).configurationValidated, false, JSON.stringify(Object.keys(change)));
  assert.equal(validateProductionConfig({}).configurationValidated, false);
});
