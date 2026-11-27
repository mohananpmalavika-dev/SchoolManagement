import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configInventory, settingState } from './lib/live-config-inventory.mjs';

test('distinguishes missing, sample and unverified present values', () => {
  assert.equal(settingState('  '), 'MISSING');
  for (const value of [
    'change-me',
    'https://school.your-domain.com',
    'user@example.test',
    '<secret>',
    'dummy-value',
  ])
    assert.equal(settingState(value), 'PLACEHOLDER');
  assert.equal(settingState('unique-random-value'), 'PRESENT_UNVERIFIED');
});
test('never includes configuration values or promotes presence to verified', () => {
  const inventory = configInventory({
    S3_SECRET_KEY: 'do-not-expose-secret',
    S3_ACCESS_KEY: 'hidden-key',
  });
  assert.ok(!JSON.stringify(inventory).includes('do-not-expose-secret'));
  assert.ok(!JSON.stringify(inventory).includes('hidden-key'));
  assert.equal(
    inventory.find((row) => row.service === 'Private media storage').status,
    'INCOMPLETE'
  );
  assert.ok(inventory.every((row) => row.status !== 'PASS'));
});
