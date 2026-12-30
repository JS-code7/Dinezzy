import 'server-only';

import crypto from 'node:crypto';

export interface GeneratedQrToken {
  rawToken: string;
  tokenHash: string;
  tokenPrefix: string;
}

/**
 * Generates a cryptographically secure, unguessable QR token.
 * Store only `tokenHash` in PostgreSQL; print `rawToken` into the QR URL.
 */
export function generateSecureQrToken(): GeneratedQrToken {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const tokenPrefix = rawToken.slice(0, 8);

  return { rawToken, tokenHash, tokenPrefix };
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
