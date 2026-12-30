import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { canTransitionKotStatus } from '@/services/order-state-machine';
import type { KotStatus } from '@/types';
import { isSupabaseConfigured } from '@/lib/env';
import { demoTransitionKot } from '@/lib/demo-store';

const kotStatusSchema = z.object({
  status: z.enum(['queued', 'preparing', 'ready', 'served', 'cancelled']),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const body = await request.json().catch(() => null);
  const parsed = kotStatusSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid KOT status.', 400);

  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    const res = demoTransitionKot(id, parsed.data.status);
    if ('error' in res && res.error) return fail('INVALID_STATE_TRANSITION', res.error, res.status);
    return ok({ dataSource: 'demo_local', kot: res.kot });
  }

  const auth = await requireStaffPermission('kitchen:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = createSupabaseAdminClient();

  const { data: current } = await supabase
    .from('kot_tickets')
    .select('id, order_id, status')
    .eq('id', id)
    .eq('restaurant_id', auth.staff.restaurantId)
    .maybeSingle();

  if (!current) return fail('NOT_FOUND', 'KOT ticket not found.', 404);
  if (!canTransitionKotStatus(current.status as KotStatus, parsed.data.status)) {
    return fail('INVALID_STATE_TRANSITION', `Cannot move KOT from ${current.status} to ${parsed.data.status}.`, 422);
  }

  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = { status: parsed.data.status };
  if (parsed.data.status === 'preparing') patch.started_at = nowIso;
  if (parsed.data.status === 'ready') patch.ready_at = nowIso;
  if (parsed.data.status === 'served') patch.served_at = nowIso;

  const { data: updated, error } = await supabase
    .from('kot_tickets')
    .update(patch)
    .eq('id', id)
    .eq('restaurant_id', auth.staff.restaurantId)
    .select('*')
    .single();

  if (error) return fail('INTERNAL_ERROR', error.message, 500);

  // Sync KOT items & order status for customer live tracking
  await supabase
    .from('kot_ticket_items')
    .update({ status: parsed.data.status })
    .eq('kot_ticket_id', id)
    .eq('restaurant_id', auth.staff.restaurantId);

  if (['preparing', 'ready', 'served'].includes(parsed.data.status)) {
    await supabase
      .from('orders')
      .update({
        status: parsed.data.status,
        ...(parsed.data.status === 'served' ? { served_at: nowIso } : {}),
      })
      .eq('id', current.order_id)
      .eq('restaurant_id', auth.staff.restaurantId);

    await supabase.from('order_events').insert({
      restaurant_id: auth.staff.restaurantId,
      order_id: current.order_id,
      from_status: current.status === 'queued' ? 'confirmed' : current.status,
      to_status: parsed.data.status,
      actor_profile_id: auth.staff.userId,
      note: `Kitchen updated KOT to ${parsed.data.status}`,
    });

    if (parsed.data.status === 'ready') {
      await supabase.rpc('consume_order_reservations_atomic', {
        p_restaurant_id: auth.staff.restaurantId,
        p_order_id: current.order_id,
        p_actor_profile_id: auth.staff.userId,
      });
    }
  }

  return ok({ kot: updated });
}
