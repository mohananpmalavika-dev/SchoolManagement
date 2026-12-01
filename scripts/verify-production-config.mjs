import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { configInventory, settingState } from './lib/live-config-inventory.mjs';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
require('ts-node').register({
  project: fileURLToPath(new URL('../apps/api/tsconfig.json', import.meta.url)),
  transpileOnly: true,
});
const { validateEnvironment } = require('./src/config/environment.ts');

// Configuration checks only: a valid file does not certify provider delivery or a deployment.
export function validateProductionConfig(input) {
  const env = { ...input };
  const checks = [];
  const record = (id, pass, detail) => checks.push({ id, status: pass ? 'PASS' : 'FAIL', detail });
  const core = new Set(['HTTPS deployment', 'Database and Redis', 'Session and encryption',
    'Recovery email', 'Private media storage', 'Offsite backups']);
  for (const group of configInventory(env).filter(group => core.has(group.service))) {
    // An unauthenticated relay is supported; production still requires STARTTLS.
    const required = group.settings.filter(setting => !['SMTP_USER', 'SMTP_PASS'].includes(setting.key));
    const missing = required.filter(setting => setting.state !== 'PRESENT_UNVERIFIED').map(setting => setting.key);
    record(group.service, missing.length === 0, missing.length ? 'Configure: ' + missing.join(', ') : 'Required values present; connectivity unverified');
  }
  let origin;
  try { origin = new URL(env.PUBLIC_ORIGIN); } catch { /* Report an invalid origin below. */ }
  record('public-origin', !!origin && origin.protocol === 'https:' && origin.origin === env.PUBLIC_ORIGIN &&
    !origin.username && !origin.password && !origin.hostname.includes('*') && origin.hostname === env.PUBLIC_HOSTNAME,
    'PUBLIC_ORIGIN must be an exact HTTPS origin matching PUBLIC_HOSTNAME');
  record('tls-contact', /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.TLS_CONTACT_EMAIL || ''),
    'TLS_CONTACT_EMAIL must be a usable certificate contact');
  record('database-password', /^[A-Za-z0-9._~-]{32,}$/.test(env.DB_PASSWORD || ''),
    'DB_PASSWORD must contain at least 32 URL-safe characters; generate hexadecimal bytes rather than URL-encoding a password');
  record('redis-password', typeof env.REDIS_PASSWORD === 'string' && env.REDIS_PASSWORD.length >= 32,
    'REDIS_PASSWORD must contain at least 32 characters');
  record('offsite-backups-required', env.BACKUP_ENABLED !== 'false' && env.BACKUP_REQUIRE_OFFSITE !== 'false',
    'Production backups and offsite recovery must remain enabled');
  record('backup-key-file', settingState(env.BACKUP_KEY_SECRET_FILE) === 'PRESENT_UNVERIFIED',
    'Set BACKUP_KEY_SECRET_FILE to an independently retained secret file on the deployment host');
  let media;
  try { media = new URL(env.S3_PUBLIC_URL || env.S3_ENDPOINT); } catch { /* Fail below. */ }
  record('private-media-https', !!media && media.protocol === 'https:' && !media.username && !media.password && !media.search && !media.hash,
    'Browser media links must use HTTPS');
  try {
    validateEnvironment({ ...env, NODE_ENV: 'production',
      DATABASE_URL: `postgresql://krypton:${env.DB_PASSWORD || ''}@postgres:5432/krypton`,
      WEB_URL: env.PUBLIC_ORIGIN, CORS_ORIGIN: env.PUBLIC_ORIGIN });
    record('api-runtime-settings', true, 'API startup validation passed');
  } catch {
    record('api-runtime-settings', false, 'Invalid API settings: review HTTPS, proxy trust, independent secrets, recovery email and optional provider settings');
  }
  return { configurationValidated: checks.every(check => check.status === 'PASS'), productionVerified: false,
    scope: 'configuration only; provider, host, secret-file custody and device acceptance remain required', checks };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const { parse } = require('dotenv');
    const file = process.argv[2] || '.env.production';
    const result = validateProductionConfig({ ...parse(await readFile(file)), ...process.env });
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.configurationValidated ? 0 : 1;
  } catch {
    console.error('Cannot read the production configuration file. Copy .env.production.example to an ignored deployment file and supply real settings.');
    process.exitCode = 1;
  }
}
