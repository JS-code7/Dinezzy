import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';

export async function GET() {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const tickets = s.kots
      .filter((k) => ['queued', 'preparing', 'ready'].includes(k.status))
      .map((k) => {
        const ord = s.orders.find((o) => o.id === k.order_id);
        const tbl = ord?.dining_table_id ? s.tables.find((t) => t.id === ord.dining_table_id) : null;
        return {
          ...k,
          orderNumber: ord?.order_number ?? null,
          specialInstructions: ord?.special_instructions ?? null,
          tableCode: tbl?.table_code ?? 'Counter',
          tableLabel: tbl?.label ?? 'Counter',
          items: (ord?.items ?? []).map((it) => ({
            id: it.id,
            item_name_snapshot: it.item_name_snapshot,
            quantity: it.quantity,
            notes: it.notes,
          })),
        };
      });
    return ok({ dataSource: 'demo_local', restaurantId: s.restaurant.id, tickets });
  }
  const auth = await requireStaffPermission('kitchen:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const rId = auth.staff.restaurantId;

  const [kotsRes, itemsRes, ordersRes, tablesRes] = await Promise.all([
    supabase
      .from('kot_tickets')
      .select('id, order_id, kot_number, station, status, priority, started_at, ready_at, served_at, accepted_at, created_at')
      .eq('restaurant_id', rId)
      .in('status', ['queued', 'preparing', 'ready'])
      .order('created_at', { ascending: true }),
    supabase
      .from('kot_ticket_items')
      .select('id, kot_ticket_id, order_item_id, item_name_snapshot, quantity, notes, status')
      .eq('restaurant_id', rId),
    supabase
      .from('orders')
      .select('id, order_number, dining_table_id, special_instructions, placed_at')
      .eq('restaurant_id', rId),
    supabase
      .from('dining_tables')
      .select('id, table_code, label')
      .eq('restaurant_id', rId),
  ]);

  if (kotsRes.error) return fail('INTERNAL_ERROR', kotsRes.error.message, 500);

  const orderMap = new Map((ordersRes.data ?? []).map((o) => [o.id as string, o]));
  const tableMap = new Map((tablesRes.data ?? []).map((t) => [t.id as string, t]));
  const itemsByKot = new Map<string, unknown[]>();
  for (const it of itemsRes.data ?? []) {
    const key = it.kot_ticket_id as string;
    const arr = itemsByKot.get(key) ?? [];
    arr.push(it);
    itemsByKot.set(key, arr);
  }

  const tickets = (kotsRes.data ?? []).map((k) => {
    const ord = orderMap.get(k.order_id as string);
    const tbl = ord?.dining_table_id ? tableMap.get(ord.dining_table_id as string) : null;
    return {
      ...k,
      orderNumber: ord?.order_number ?? null,
      specialInstructions: ord?.special_instructions ?? null,
      tableCode: tbl?.table_code ?? 'Counter',
      tableLabel: tbl?.label ?? 'Counter',
      items: itemsByKot.get(k.id as string) ?? [],
    };
  });

  return ok({ restaurantId: rId, tickets });
}
