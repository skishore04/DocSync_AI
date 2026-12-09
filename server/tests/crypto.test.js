import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  decryptSecret,
  encryptSecret,
  generateWebhookSecret,
  verifyGitHubSignature,
} from '../utils/crypto.js';

test('encryptSecret and decryptSecret round-trip sensitive GitHub tokens', () => {
  const original = 'ghp_1234567890abcdef_secretToken';
  const encrypted = encryptSecret(original, 'unit-test-encryption-key');

  assert.notEqual(encrypted, original);
  assert.equal(encrypted.split(':').length, 3);

  const decrypted = decryptSecret(encrypted, 'unit-test-encryption-key');
  assert.equal(decrypted, original);
});

test('decryptSecret throws when tampered or using wrong key', () => {
  const encrypted = encryptSecret('ghp_sensitive', 'correct-key');
  assert.throws(() => decryptSecret(encrypted, 'wrong-key'));
});

test('verifyGitHubSignature validates valid HMAC-SHA256 payloads and rejects invalid ones', () => {
  const secret = generateWebhookSecret();
  assert.equal(secret.length, 64);

  const payload = Buffer.from(JSON.stringify({ ref: 'refs/heads/main', after: 'abc1234' }), 'utf8');
  const validSig =
    'sha256=' + crypto.createHmac('sha256', secret).update(payload).digest('hex');

  assert.equal(verifyGitHubSignature(payload, validSig, secret), true);
  assert.equal(verifyGitHubSignature(payload, 'sha256=deadbeef', secret), false);
  assert.equal(verifyGitHubSignature(payload, '', secret), false);
  assert.equal(verifyGitHubSignature(Buffer.from('tampered'), validSig, secret), false);
});
