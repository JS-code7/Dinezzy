import QRCode from 'qrcode';
import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { generateSecureQrToken } from '@/services/qr-token';
import { getPublicEnv, isSupabaseConfigured } from '@/lib/env';
import { demoGenerateQr } from '@/lib/demo-store';

const createQrSchema = z.object({
  diningTableId: z.string().uuid(),
  label: z.string().max(100).optional(),
  revokePrevious: z.boolean().default(true),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createQrSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid QR generation payload.', 400, parsed.error.flatten());

  if (!isSupabaseConfigured()) {
    try {
      const result = await demoGenerateQr(parsed.data.diningTableId, parsed.data.label);
      return ok({ dataSource: 'demo_local', ...result }, 201);
    } catch (err) {
      return fail('NOT_FOUND', err instanceof Error ? err.message : 'Table not found.', 404);
    }
  }

  const auth = await requireStaffPermission('qr:manage');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();

  if (parsed.data.revokePrevious) {
    await supabase
      .from('table_qr_tokens')
      .update({ is_active: false, revoked_at: new Date().toISOString() })
      .eq('restaurant_id', auth.staff.restaurantId)
      .eq('dining_table_id', parsed.data.diningTableId)
      .eq('is_active', true);
  }

  const { rawToken, tokenHash, tokenPrefix } = generateSecureQrToken();
  const expiresAt = parsed.data.expiresInDays
    ? new Date(Date.now() + parsed.data.expiresInDays * 86400 * 1000).toISOString()
    : null;

  const { data: row, error } = await supabase
    .from('table_qr_tokens')
    .insert({
      restaurant_id: auth.staff.restaurantId,
      dining_table_id: parsed.data.diningTableId,
      token_hash: tokenHash,
      token_prefix: tokenPrefix,
      label: parsed.data.label ?? 'Table QR Standee',
      is_active: true,
      expires_at: expiresAt,
      created_by: auth.staff.userId,
    })
    .select('*')
    .single();

  if (error || !row) return fail('INTERNAL_ERROR', error?.message ?? 'Failed to store QR token.', 500);

  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, '');
  const qrUrl = `${appUrl}/q/${rawToken}`;
  const dataUrl = await QRCode.toDataURL(qrUrl, { width: 320, margin: 2, color: { dark: '#27231F', light: '#FFFCF7' } });

  return ok({ tokenRecord: row, qrUrl, qrDataUrl: dataUrl }, 201);
}
