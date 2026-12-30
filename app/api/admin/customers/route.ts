import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';

export async function GET() {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    return ok({
      dataSource: 'demo_local',
      customers: s.customers.map((c) => {
        const custOrders = s.orders.filter((o) => o.customer_id === c.id && o.status !== 'cancelled');
        return {
          ...c,
          orderCount: custOrders.length,
          totalSpend: custOrders.reduce((sum, o) => sum + Number(o.grand_total), 0),
        };
      }),
    });
  }
  const auth = await requireStaffPermission('orders:read');
  if (!auth.ok) {
    return fail(
      auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
      auth.message,
      auth.status,
    );
  }

  const supabase = await createSupabaseServerClient();
  const [custRes, ordRes] = await Promise.all([
    supabase
      .from('customers')
      .select('id, full_name, email, phone, created_at')
      .eq('restaurant_id', auth.staff.restaurantId)
      .order('created_at', { ascending: false })
      .limit(150),
    supabase
      .from('orders')
      .select('customer_id, grand_total, status')
      .eq('restaurant_id', auth.staff.restaurantId)
      .not('customer_id', 'is', null),
  ]);

  if (custRes.error) return fail('INTERNAL_ERROR', custRes.error.message, 500);

  const stats = new Map<string, { orderCount: number; totalSpend: number }>();
  for (const o of ordRes.data ?? []) {
    if (!o.customer_id || o.status === 'cancelled') continue;
    const key = o.customer_id as string;
    const entry = stats.get(key) ?? { orderCount: 0, totalSpend: 0 };
    entry.orderCount += 1;
    entry.totalSpend = Number((entry.totalSpend + Number(o.grand_total)).toFixed(2));
    stats.set(key, entry);
  }

  const customers = (custRes.data ?? []).map((c) => ({
    ...c,
    orderCount: stats.get(c.id as string)?.orderCount ?? 0,
    totalSpend: stats.get(c.id as string)?.totalSpend ?? 0,
  }));

  return ok({ customers });
}
