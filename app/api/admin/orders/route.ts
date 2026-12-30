import { z } from 'zod';
import crypto from 'node:crypto';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/env';
import { demoPlaceOrder, getDemoStore } from '@/lib/demo-store';
import { submitOrderSchema } from '@/services/order-validation';
import { hashToken } from '@/services/qr-token';

const staffOrderSchema = submitOrderSchema.extend({
  diningTableId: z.string().uuid(),
});

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const orders = s.orders.map((o) => {
      const tbl = o.dining_table_id ? s.tables.find((t) => t.id === o.dining_table_id) : null;
      return { ...o, table: tbl ? { id: tbl.id, table_code: tbl.table_code, label: tbl.label } : null };
    });
    return ok({ dataSource: 'demo_local', orders });
  }
  const auth = await requireStaffPermission('orders:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get('status');

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from('orders')
    .select(
      'id, order_number, status, payment_status, subtotal, tax_total, service_charge_total, grand_total, special_instructions, cancellation_reason, customer_name, customer_email, placed_at, dining_table_id, table_session_id',
    )
    .eq('restaurant_id', auth.staff.restaurantId)
    .order('placed_at', { ascending: false })
    .limit(100);

  if (statusFilter) {
    query = query.eq('status', statusFilter);
  }

  const [ordersRes, tablesRes, itemsRes] = await Promise.all([
    query,
    supabase.from('dining_tables').select('id, table_code, label').eq('restaurant_id', auth.staff.restaurantId),
    supabase.from('order_items').select('id, order_id, item_name_snapshot, quantity, line_total, notes').eq('restaurant_id', auth.staff.restaurantId),
  ]);

  if (ordersRes.error) return fail('INTERNAL_ERROR', ordersRes.error.message, 500);
  const tableMap = new Map((tablesRes.data ?? []).map((t) => [t.id as string, t]));
  const itemsByOrder = new Map<string, unknown[]>();
  for (const item of itemsRes.data ?? []) {
    const key = item.order_id as string;
    const list = itemsByOrder.get(key) ?? [];
    list.push(item);
    itemsByOrder.set(key, list);
  }

  const enriched = (ordersRes.data ?? []).map((o) => ({
    ...o,
    table: o.dining_table_id ? tableMap.get(o.dining_table_id as string) ?? null : null,
    items: itemsByOrder.get(o.id as string) ?? [],
  }));

  return ok({ orders: enriched });
}

/**
 * QA BUG-005: Staff order entry reusing the exact same Zod validation,
 * server-side price recalculation, KOT generation, and stock reservation service.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = staffOrderSchema.safeParse(body);
  if (!parsed.success) {
    return fail('VALIDATION_ERROR', 'Invalid staff order payload.', 400, parsed.error.flatten());
  }

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const tbl = s.tables.find((t) => t.id === parsed.data.diningTableId);
    if (!tbl) return fail('NOT_FOUND', 'Dining table not found.', 404);
    try {
      const created = demoPlaceOrder({
        idempotencyKey: request.headers.get('Idempotency-Key') || parsed.data.idempotencyKey,
        tableId: tbl.id,
        tableCode: tbl.table_code,
        specialInstructions: parsed.data.specialInstructions,
        customerName: parsed.data.customer?.fullName,
        customerEmail: parsed.data.customer?.email,
        items: parsed.data.items,
      });
      return ok(created, created.idempotentReplay ? 200 : 201);
    } catch (err) {
      return fail('VALIDATION_ERROR', err instanceof Error ? err.message : 'Unable to create order.', 422);
    }
  }

  const auth = await requireStaffPermission('orders:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = createSupabaseAdminClient();
  const rawTrackingToken = crypto.randomBytes(24).toString('base64url');
  const { data: rpcResult, error: rpcErr } = await supabase.rpc('place_order_atomic', {
    p_restaurant_id: auth.staff.restaurantId,
    p_dining_table_id: parsed.data.diningTableId,
    p_table_session_id: null,
    p_idempotency_key: request.headers.get('Idempotency-Key') || parsed.data.idempotencyKey,
    p_tracking_token_hash: hashToken(rawTrackingToken),
    p_items: parsed.data.items,
    p_special_instructions: parsed.data.specialInstructions ?? null,
    p_customer_name: parsed.data.customer?.fullName ?? null,
    p_customer_email: parsed.data.customer?.email ?? null,
    p_reserve_stock: true,
  });

  if (rpcErr) return fail('INTERNAL_ERROR', rpcErr.message, 500);
  return ok({ order: rpcResult, trackingToken: rawTrackingToken }, 201);
}
