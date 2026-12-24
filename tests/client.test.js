import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSha256, validateHttpsUrl, STUDIONET_CHAIN_ID_HEX } from '../docs/client-core.js';

test('validateSha256 accepts 64-hex and rejects malformed', () => {
  assert.equal(validateSha256('a'.repeat(64)), true);
  assert.equal(validateSha256('xyz'), false);
  assert.equal(validateSha256('a'.repeat(63)), false);
});

test('validateHttpsUrl enforces HTTPS without userinfo', () => {
  assert.equal(validateHttpsUrl('https://klopp78.github.io/apibreak-desk-genlayer/examples/v1_spec.md'), true);
  assert.equal(validateHttpsUrl('http://example.com/a'), false);
  assert.equal(validateHttpsUrl('https://user:pass@example.com/a'), false);
  assert.equal(validateHttpsUrl('https://localhost/a'), false);
});

test('Studionet chain ID matches 61999', () => {
  assert.equal(parseInt(STUDIONET_CHAIN_ID_HEX, 16), 61999);
});
