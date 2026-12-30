import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { canReleaseReservationOnCancel, canTransitionOrderStatus } from '@/services/order-state-machine';
import type { OrderStatus } from '@/types';
import { isSupabaseConfigured } from '@/lib/env';
import { demoTransitionOrder } from '@/lib/demo-store';

const statusSchema = z.object({
  status: z.enum(['pending', 'confirmed', 'preparing', 'ready', 'served', 'completed', 'cancelled']),
  reason: z.string().max(300).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const body = await request.json().catch(() => null);
  const parsed = statusSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid order status update.', 400, parsed.error.flatten());

  const { id } = await context.params;
  if (!isSupabaseConfigured()) {
    const res = demoTransitionOrder(id, parsed.data.status, parsed.data.reason);
    if ('error' in res && res.error) return fail('INVALID_STATE_TRANSITION', res.error, res.status);
    return ok({ dataSource: 'demo_local', order: res.order });
  }

  const perm = parsed.data.status === 'cancelled' ? 'orders:cancel' : 'orders:write';
  const auth = await requireStaffPermission(perm);
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = createSupabaseAdminClient();

  const { data: current, error: fetchErr } = await supabase
    .from('orders')
    .select('id, status')
    .eq('id', id)
    .eq('restaurant_id', auth.staff.restaurantId)
    .maybeSingle();

  if (fetchErr || !current) return fail('NOT_FOUND', 'Order not found.', 404);

  const fromStatus = current.status as OrderStatus;
  if (!canTransitionOrderStatus(fromStatus, parsed.data.status)) {
    return fail(
      'INVALID_STATE_TRANSITION',
      `Cannot transition order from "${fromStatus}" to "${parsed.data.status}".`,
      422,
    );
  }

  const updateFields: Record<string, unknown> = { status: parsed.data.status };
  const nowIso = new Date().toISOString();
  if (parsed.data.status === 'confirmed') updateFields.confirmed_at = nowIso;
  if (parsed.data.status === 'served') updateFields.served_at = nowIso;
  if (parsed.data.status === 'completed') updateFields.completed_at = nowIso;
  if (parsed.data.status === 'cancelled') {
    updateFields.cancelled_at = nowIso;
    updateFields.cancellation_reason = parsed.data.reason ?? 'Cancelled by staff';
  }

  const { data: updated, error: updateErr } = await supabase
    .from('orders')
    .update(updateFields)
    .eq('id', id)
    .eq('restaurant_id', auth.staff.restaurantId)
    .select('*')
    .single();

  if (updateErr) return fail('INTERNAL_ERROR', updateErr.message, 500);

  await supabase.from('order_events').insert({
    restaurant_id: auth.staff.restaurantId,
    order_id: id,
    from_status: fromStatus,
    to_status: parsed.data.status,
    actor_profile_id: auth.staff.userId,
    note: parsed.data.reason ?? `Status changed to ${parsed.data.status}`,
  });

  if (parsed.data.status === 'confirmed') {
    await supabase.rpc('reserve_order_stock_atomic', {
      p_restaurant_id: auth.staff.restaurantId,
      p_order_id: id,
    });
  } else if (parsed.data.status === 'ready' || parsed.data.status === 'completed') {
    await supabase.rpc('consume_order_reservations_atomic', {
      p_restaurant_id: auth.staff.restaurantId,
      p_order_id: id,
      p_actor_profile_id: auth.staff.userId,
    });
  } else if (parsed.data.status === 'cancelled' && canReleaseReservationOnCancel(fromStatus)) {
    await supabase.rpc('release_order_reservations_atomic', {
      p_restaurant_id: auth.staff.restaurantId,
      p_order_id: id,
    });
  }

  return ok({ order: updated });
}
