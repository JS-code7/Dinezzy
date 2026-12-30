import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const lowStock = s.ingredients
      .filter((i) => i.on_hand_qty - i.reserved_qty <= Number(i.reorder_point))
      .map((i) => ({ id: i.id, name: i.name, unit: i.unit, reorder_point: i.reorder_point }));
    const revenue = s.orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + Number(o.grand_total), 0);
    return ok({
      dataSource: 'demo_local',
      role: 'owner (demo preview)',
      resendConfigured: false,
      pendingEmailsCount: s.emailOutbox.length,
      metrics: {
        revenue,
        totalOrders: s.orders.length,
        pendingOrders: s.orders.filter((o) => o.status === 'pending' || o.status === 'confirmed').length,
        preparingOrders: s.orders.filter((o) => o.status === 'preparing').length,
        readyOrders: s.orders.filter((o) => o.status === 'ready').length,
        completedOrders: s.orders.filter((o) => o.status === 'completed' || o.status === 'served').length,
        availableTables: s.tables.filter((t) => t.status === 'available').length,
        occupiedTables: s.tables.filter((t) => t.status === 'occupied').length,
        lowStockCount: lowStock.length,
      },
      lowStockIngredients: lowStock,
      recentOrders: s.orders.slice(0, 10),
    });
  }

  const auth = await requireStaffPermission('dashboard:read');
  if (!auth.ok) {
    return fail(
      auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
      auth.message,
      auth.status,
    );
  }

  const { searchParams } = new URL(request.url);
  const dateFilter = searchParams.get('date'); // YYYY-MM-DD optional

  const supabase = await createSupabaseServerClient();
  const rId = auth.staff.restaurantId;

  let ordersQuery = supabase
    .from('orders')
    .select('id, order_number, status, payment_status, grand_total, placed_at')
    .eq('restaurant_id', rId)
    .order('placed_at', { ascending: false });

  if (dateFilter && /^\d{4}-\d{2}-\d{2}$/.test(dateFilter)) {
    const startUtc = new Date(`${dateFilter}T00:00:00+05:30`).toISOString();
    const endUtc = new Date(`${dateFilter}T23:59:59.999+05:30`).toISOString();
    ordersQuery = ordersQuery.gte('placed_at', startUtc).lte('placed_at', endUtc);
  }

  const [ordersRes, tablesRes, stockRes, ingredientsRes, emailRes] = await Promise.all([
    ordersQuery.limit(200),
    supabase.from('dining_tables').select('id, status').eq('restaurant_id', rId),
    supabase.from('stock_levels').select('ingredient_id, on_hand_qty, reserved_qty, available_qty').eq('restaurant_id', rId),
    supabase.from('ingredients').select('id, name, unit, reorder_point').eq('restaurant_id', rId),
    supabase.from('email_outbox').select('id, status').eq('restaurant_id', rId).eq('status', 'pending'),
  ]);

  const orders = ordersRes.data ?? [];
  const tables = tablesRes.data ?? [];
  const stockMap = new Map((stockRes.data ?? []).map((s) => [s.ingredient_id as string, s]));

  const lowStock = (ingredientsRes.data ?? []).filter((ing) => {
    const lvl = stockMap.get(ing.id as string);
    const available = lvl ? Number(lvl.available_qty) : 0;
    return available <= Number(ing.reorder_point);
  });

  const revenue = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + Number(o.grand_total), 0);

  return ok({
    role: auth.staff.role,
    resendConfigured: Boolean(process.env.RESEND_API_KEY && !process.env.RESEND_API_KEY.startsWith('re_your_')),
    pendingEmailsCount: emailRes.data?.length ?? 0,
    metrics: {
      revenue,
      totalOrders: orders.length,
      pendingOrders: orders.filter((o) => o.status === 'pending' || o.status === 'confirmed').length,
      preparingOrders: orders.filter((o) => o.status === 'preparing').length,
      readyOrders: orders.filter((o) => o.status === 'ready').length,
      completedOrders: orders.filter((o) => o.status === 'completed' || o.status === 'served').length,
      availableTables: tables.filter((t) => t.status === 'available').length,
      occupiedTables: tables.filter((t) => t.status === 'occupied').length,
      lowStockCount: lowStock.length,
    },
    lowStockIngredients: lowStock.slice(0, 8),
    recentOrders: orders.slice(0, 10),
  });
}
