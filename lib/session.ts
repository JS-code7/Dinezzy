import 'server-only';

import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const QR_SESSION_COOKIE = 'sre_table_session';

export interface TableSessionCookiePayload {
  sessionId: string;
  restaurantId: string;
  restaurantSlug: string;
  diningTableId: string;
  tableCode: string;
  tableLabel: string;
  exp: number;
}

function getSigningSecret(): string {
  // Uses dedicated secret if set, otherwise derives HMAC key from service-role key or dev fallback
  return (
    process.env.SESSION_SIGNING_SECRET ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    'dev-only-ephemeral-signing-key-change-in-production'
  );
}

export function signTableSession(payload: TableSessionCookiePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyTableSession(token: string): TableSessionCookiePayload | null {
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;

  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8'),
    ) as TableSessionCookiePayload;
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function readTableSessionCookie(): Promise<TableSessionCookiePayload | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(QR_SESSION_COOKIE)?.value;
  if (!raw) return null;
  return verifyTableSession(raw);
}
