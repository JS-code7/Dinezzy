import { ok, fail } from '@/lib/api-response';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { hashToken } from '@/services/qr-token';
import { getDemoStore } from '@/lib/demo-store';

export async function GET(
  _request: Request,
  context: { params: Promise<{ trackingToken: string }> },
) {
  const { trackingToken } = await context.params;
  if (!trackingToken || trackingToken.length < 4) {
    return fail('VALIDATION_ERROR', 'Invalid tracking token.', 400);
  }

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const h = hashToken(trackingToken);
    const o =
      s.orders.find((ord) => ord.tracking_token_hash === h || ord.raw_tracking_token_demo === trackingToken) ??
      (trackingToken.startsWith('demo') ? s.orders[0] : null);
    if (!o) {
      return fail('NOT_FOUND', 'Order not found in local demo preview.', 404);
    }
    const tbl = o.dining_table_id ? s.tables.find((t) => t.id === o.dining_table_id) : null;
    return ok({
      dataSource: 'demo_local',
      order: {
        id: o.id,
        orderNumber: o.order_number,
        status: o.status,
        paymentStatus: o.payment_status,
        subtotal: o.subtotal,
        taxTotal: o.tax_total,
        serviceChargeTotal: o.service_charge_total,
        grandTotal: o.grand_total,
        placedAt: o.placed_at,
        table: tbl ? { table_code: tbl.table_code, label: tbl.label } : null,
        items: o.items,
        events: o.events,
      },
    });
  }

  const supabase = createSupabaseAdminClient();
  const tokenHash = hashToken(trackingToken);

  const { data: order, error } = await supabase
    .from('orders')
    .select(
      'id, restaurant_id, dining_table_id, order_number, status, payment_status, subtotal, tax_total, service_charge_total, grand_total, placed_at, confirmed_at, served_at, completed_at',
    )
    .eq('tracking_token_hash', tokenHash)
    .maybeSingle();

  if (error || !order) {
    return fail('NOT_FOUND', 'Order not found or tracking link is invalid.', 404);
  }

  const [itemsRes, eventsRes, tableRes] = await Promise.all([
    supabase
      .from('order_items')
      .select('id, item_name_snapshot, quantity, unit_price_snapshot, options_unit_total, line_total, notes')
      .eq('order_id', order.id),
    supabase
      .from('order_events')
      .select('id, from_status, to_status, note, created_at')
      .eq('order_id', order.id)
      .order('created_at', { ascending: true }),
    order.dining_table_id
      ? supabase
          .from('dining_tables')
          .select('table_code, label')
          .eq('id', order.dining_table_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return ok({
    order: {
      id: order.id,
      orderNumber: order.order_number,
      status: order.status,
      paymentStatus: order.payment_status,
      subtotal: order.subtotal,
      taxTotal: order.tax_total,
      serviceChargeTotal: order.service_charge_total,
      grandTotal: order.grand_total,
      placedAt: order.placed_at,
      table: tableRes.data,
      items: itemsRes.data ?? [],
      events: eventsRes.data ?? [],
    },
  });
}
