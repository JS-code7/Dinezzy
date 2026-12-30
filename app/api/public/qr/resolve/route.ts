import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { hashToken } from '@/services/qr-token';
import { ok, fail } from '@/lib/api-response';
import { QR_SESSION_COOKIE, signTableSession } from '@/lib/session';
import { getDemoStore } from '@/lib/demo-store';

const resolveSchema = z.object({
  token: z.string().min(4).max(200),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail('VALIDATION_ERROR', 'Invalid JSON body.', 400);
  }

  const parsed = resolveSchema.safeParse(body);
  if (!parsed.success) {
    return fail('VALIDATION_ERROR', 'Invalid QR token format.', 400);
  }

  if (!isSupabaseConfigured()) {
    const store = getDemoStore();
    const raw = parsed.data.token.trim().toLowerCase();
    // QA BUG-004: Always validate against the unified QR token registry
    const qrRow = store.qrTokens.find(
      (tok) =>
        tok.token_prefix.toLowerCase() === raw ||
        raw.startsWith(tok.token_prefix.toLowerCase()),
    );
    if (!qrRow) {
      return fail('NOT_FOUND', 'This QR code is invalid or no longer recognized.', 404);
    }
    if (!qrRow.is_active) {
      return fail('FORBIDDEN', 'This QR code has been revoked by the restaurant.', 403);
    }
    const t = store.tables.find((tbl) => tbl.id === qrRow.dining_table_id);
    if (!t || !t.is_active) {
      return fail('FORBIDDEN', 'Dining table is currently inactive.', 403);
    }
    qrRow.scan_count += 1;
    qrRow.last_scanned_at = new Date().toISOString();

    const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000);
    const signed = signTableSession({
      sessionId: `demo-sess-${t.table_code.toLowerCase()}`,
      restaurantId: store.restaurant.id,
      restaurantSlug: store.restaurant.slug,
      diningTableId: t.id,
      tableCode: t.table_code,
      tableLabel: t.label,
      exp: expiresAt.getTime(),
    });
    const resp = ok({
      dataSource: 'demo_local',
      restaurantSlug: store.restaurant.slug,
      restaurantName: store.restaurant.name,
      tableCode: t.table_code,
      tableLabel: t.label,
      redirectTo: `/r/${store.restaurant.slug}/menu`,
    });
    resp.cookies.set(QR_SESSION_COOKIE, signed, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      path: '/',
      expires: expiresAt,
    });
    return resp;
  }

  const supabase = createSupabaseAdminClient();
  const tokenHash = hashToken(parsed.data.token);

  const { data: qrRow, error: qrErr } = await supabase
    .from('table_qr_tokens')
    .select('id, restaurant_id, dining_table_id, is_active, expires_at, revoked_at, scan_count')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (qrErr || !qrRow) {
    return fail('NOT_FOUND', 'This QR code is invalid or no longer recognized.', 404);
  }

  if (!qrRow.is_active || qrRow.revoked_at) {
    return fail('FORBIDDEN', 'This QR code has been revoked by the restaurant.', 403);
  }

  if (qrRow.expires_at && new Date(qrRow.expires_at).getTime() < Date.now()) {
    return fail('FORBIDDEN', 'This QR code has expired. Please request a fresh table code.', 403);
  }

  const [{ data: restaurant }, { data: table }] = await Promise.all([
    supabase
      .from('restaurants')
      .select('id, slug, name, is_active')
      .eq('id', qrRow.restaurant_id)
      .single(),
    supabase
      .from('dining_tables')
      .select('id, table_code, label, is_active')
      .eq('id', qrRow.dining_table_id)
      .single(),
  ]);

  if (!restaurant || !restaurant.is_active || !table || !table.is_active) {
    return fail('FORBIDDEN', 'Restaurant or table is currently inactive.', 403);
  }

  // Reuse active session or create a new one
  const { data: existingSession } = await supabase
    .from('table_sessions')
    .select('id')
    .eq('restaurant_id', restaurant.id)
    .eq('dining_table_id', table.id)
    .eq('status', 'active')
    .order('opened_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let sessionId = existingSession?.id as string | undefined;
  const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000);

  if (!sessionId) {
    const rawSessionSecret = crypto.randomUUID() + crypto.randomUUID();
    const { data: created, error: createErr } = await supabase
      .from('table_sessions')
      .insert({
        restaurant_id: restaurant.id,
        dining_table_id: table.id,
        qr_token_id: qrRow.id,
        session_token_hash: hashToken(rawSessionSecret),
        status: 'active',
        expires_at: expiresAt.toISOString(),
      })
      .select('id')
      .single();

    if (createErr || !created) {
      return fail('INTERNAL_ERROR', 'Unable to open a table session.', 500);
    }
    sessionId = created.id as string;
  }

  await supabase
    .from('table_qr_tokens')
    .update({
      scan_count: (qrRow.scan_count ?? 0) + 1,
      last_scanned_at: new Date().toISOString(),
    })
    .eq('id', qrRow.id);

  const signed = signTableSession({
    sessionId,
    restaurantId: restaurant.id as string,
    restaurantSlug: restaurant.slug as string,
    diningTableId: table.id as string,
    tableCode: table.table_code as string,
    tableLabel: table.label as string,
    exp: expiresAt.getTime(),
  });

  const response = ok({
    restaurantSlug: restaurant.slug,
    restaurantName: restaurant.name,
    tableCode: table.table_code,
    tableLabel: table.label,
    redirectTo: `/r/${restaurant.slug}/menu`,
  });

  response.cookies.set(QR_SESSION_COOKIE, signed, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });

  return NextResponse.json(await response.json(), {
    status: 200,
    headers: response.headers,
  });
}
