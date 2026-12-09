import crypto from 'node:crypto';
import { env } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getEncryptionKey(secret = env.tokenEncryptionKey) {
  return crypto.createHash('sha256').update(String(secret)).digest();
}

/**
 * Encrypts sensitive strings (e.g. GitHub PATs) using AES-256-GCM.
 */
export function encryptSecret(plaintext, secret = env.tokenEncryptionKey) {
  if (!plaintext) return '';
  const iv = crypto.randomBytes(IV_LENGTH);
  const key = getEncryptionKey(secret);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts AES-256-GCM strings created by encryptSecret.
 */
export function decryptSecret(ciphertext, secret = env.tokenEncryptionKey) {
  if (!ciphertext) return '';
  const parts = String(ciphertext).split(':');
  if (parts.length !== 3) {
    throw new Error('Invalid encrypted secret format');
  }

  const [ivHex, authTagHex, encryptedHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  const encrypted = Buffer.from(encryptedHex, 'hex');
  const key = getEncryptionKey(secret);

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

export function generateWebhookSecret() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Constant-time verification of GitHub's X-Hub-Signature-256 header.
 */
export function verifyGitHubSignature(rawBody, signatureHeader, secret) {
  if (!rawBody || !signatureHeader || !secret) {
    return false;
  }

  const expectedDigest = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('hex');

  const expected = Buffer.from(`sha256=${expectedDigest}`, 'utf8');
  const received = Buffer.from(String(signatureHeader).trim(), 'utf8');

  if (expected.length !== received.length) {
    return false;
  }

  return crypto.timingSafeEqual(expected, received);
}
