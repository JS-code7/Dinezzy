import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { buildIngredientForecast, type DailyConsumptionPoint } from '@/services/inventory-forecasting';
import type { InventoryUnit } from '@/types';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoAiInsights } from '@/lib/demo-store';

export async function GET() {
  if (!isSupabaseConfigured()) {
    return ok({
      dataSource: 'demo_local',
      modelVersion: 'wma-dow-v1',
      generatedAtUtc: new Date().toISOString(),
      recommendations: getDemoAiInsights(),
    });
  }
  const auth = await requireStaffPermission('ai_insights:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const rId = auth.staff.restaurantId;

  const sinceIso = new Date(Date.now() - 35 * 86400 * 1000).toISOString();

  const [ingRes, lvlRes, movRes] = await Promise.all([
    supabase.from('ingredients').select('*').eq('restaurant_id', rId).eq('is_active', true),
    supabase.from('stock_levels').select('*').eq('restaurant_id', rId),
    supabase
      .from('stock_movements')
      .select('ingredient_id, quantity_delta, created_at')
      .eq('restaurant_id', rId)
      .eq('movement_type', 'sale_deduction')
      .gte('created_at', sinceIso),
  ]);

  const lvlMap = new Map((lvlRes.data ?? []).map((l) => [l.ingredient_id as string, l]));

  // Aggregate actual consumption by ingredient & IST date
  const historyMap = new Map<string, Map<string, number>>();
  for (const m of movRes.data ?? []) {
    const ingId = m.ingredient_id as string;
    const istDate = new Date(m.created_at as string).toLocaleDateString('en-CA', {
      timeZone: 'Asia/Kolkata',
    });
    const inner = historyMap.get(ingId) ?? new Map<string, number>();
    inner.set(istDate, (inner.get(istDate) ?? 0) + Math.abs(Number(m.quantity_delta)));
    historyMap.set(ingId, inner);
  }

  const targetDow = new Date().getDay();
  const recommendations = (ingRes.data ?? []).map((ing) => {
    const lvl = lvlMap.get(ing.id as string);
    const byDate = historyMap.get(ing.id as string);
    const history: DailyConsumptionPoint[] = byDate
      ? Array.from(byDate.entries()).map(([date, quantity]) => ({
          date,
          dayOfWeek: new Date(`${date}T12:00:00+05:30`).getDay(),
          quantity,
        }))
      : [];

    return buildIngredientForecast({
      ingredientId: ing.id as string,
      ingredientName: ing.name as string,
      unit: ing.unit as InventoryUnit,
      onHandQty: lvl ? Number(lvl.on_hand_qty) : 0,
      reservedQty: lvl ? Number(lvl.reserved_qty) : 0,
      reorderPoint: Number(ing.reorder_point),
      parLevel: Number(ing.par_level),
      leadTimeDays: 2,
      history,
      targetStartDayOfWeek: targetDow,
      dataSourceLabel: history.length >= 7 ? 'live_ledger' : 'sparse_history',
    });
  });

  return ok({
    modelVersion: 'wma-dow-v1',
    generatedAtUtc: new Date().toISOString(),
    recommendations,
  });
}
