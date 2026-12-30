import { NextResponse } from 'next/server';
import { readTableSessionCookie } from '@/lib/session';
import { ok } from '@/lib/api-response';

export async function GET() {
  const session = await readTableSessionCookie();
  if (!session) {
    return ok({ active: false, session: null });
  }
  return NextResponse.json({
    success: true,
    data: {
      active: true,
      session: {
        restaurantSlug: session.restaurantSlug,
        tableCode: session.tableCode,
        tableLabel: session.tableLabel,
        expiresAt: new Date(session.exp).toISOString(),
      },
    },
    requestId: crypto.randomUUID(),
  });
}
