import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const tok = s.qrTokens.find((t) => t.id === id);
    if (!tok) return fail('NOT_FOUND', 'QR token not found.', 404);
    tok.is_active = false;
    return ok({ dataSource: 'demo_local', revoked: tok });
  }

  const auth = await requireStaffPermission('qr:manage');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from('table_qr_tokens')
    .update({ is_active: false, revoked_at: new Date().toISOString() })
    .eq('id', id)
    .eq('restaurant_id', auth.staff.restaurantId)
    .select('id, is_active, revoked_at')
    .single();

  if (error) return fail('INTERNAL_ERROR', error.message, 500);
  return ok({ revoked: data });
}
