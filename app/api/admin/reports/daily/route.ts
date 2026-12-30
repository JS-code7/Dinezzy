import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';

export async function GET() {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const topItemsMap = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const o of s.orders) {
      if (o.status === 'cancelled') continue;
      for (const it of o.items) {
        const entry = topItemsMap.get(it.item_name_snapshot) ?? { name: it.item_name_snapshot, quantity: 0, revenue: 0 };
        entry.quantity += it.quantity;
        entry.revenue = Number((entry.revenue + Number(it.line_total)).toFixed(2));
        topItemsMap.set(it.item_name_snapshot, entry);
      }
    }
    // QA BUG-011: Strictly separate collected tax (paid invoices) vs unpaid billed tax
    let collectedTaxTotal = 0;
    let unpaidBilledTaxTotal = 0;
    for (const inv of s.invoices) {
      const invTax = Number(inv.cgst_total) + Number(inv.sgst_total);
      if (inv.status === 'paid') {
        collectedTaxTotal += invTax;
      } else if (inv.status === 'issued' || inv.status === 'partially_paid') {
        unpaidBilledTaxTotal += invTax;
      }
    }
    return ok({
      dataSource: 'demo_local',
      taxReconciliation: {
        collectedTaxTotal: Number(collectedTaxTotal.toFixed(2)),
        unpaidBilledTaxTotal: Number(unpaidBilledTaxTotal.toFixed(2)),
        basis: 'cash_payment_ledger_vs_issued_invoices',
      },
      dailySeries: s.dailySalesHistory,
      topItems: Array.from(topItemsMap.values()).sort((a, b) => b.quantity - a.quantity),
      recentMovements: s.movements,
    });
  }
  const auth = await requireStaffPermission('reports:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const rId = auth.staff.restaurantId;

  const [ordersRes, orderItemsRes, movementsRes] = await Promise.all([
    supabase
      .from('orders')
      .select('id, status, grand_total, tax_total, placed_at')
      .eq('restaurant_id', rId)
      .order('placed_at', { ascending: true })
      .limit(500),
    supabase
      .from('order_items')
      .select('item_name_snapshot, quantity, line_total')
      .eq('restaurant_id', rId)
      .limit(1000),
    supabase
      .from('stock_movements')
      .select('id, ingredient_id, movement_type, quantity_delta, reason, created_at')
      .eq('restaurant_id', rId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  const dailyMap = new Map<string, { date: string; revenue: number; orders: number }>();
  for (const o of ordersRes.data ?? []) {
    if (o.status === 'cancelled') continue;
    const istDate = new Date(o.placed_at as string).toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });
    const entry = dailyMap.get(istDate) ?? { date: istDate, revenue: 0, orders: 0 };
    entry.revenue = Number((entry.revenue + Number(o.grand_total)).toFixed(2));
    entry.orders += 1;
    dailyMap.set(istDate, entry);
  }

  const topItemsMap = new Map<string, { name: string; quantity: number; revenue: number }>();
  for (const it of orderItemsRes.data ?? []) {
    const name = it.item_name_snapshot as string;
    const entry = topItemsMap.get(name) ?? { name, quantity: 0, revenue: 0 };
    entry.quantity += Number(it.quantity);
    entry.revenue = Number((entry.revenue + Number(it.line_total)).toFixed(2));
    topItemsMap.set(name, entry);
  }

  const topItems = Array.from(topItemsMap.values())
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 10);

  return ok({
    dailySeries: Array.from(dailyMap.values()),
    topItems,
    recentMovements: movementsRes.data ?? [],
  });
}
