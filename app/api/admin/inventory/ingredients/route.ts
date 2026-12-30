import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';

const ingredientSchema = z.object({
  sku: z.string().min(1).max(40),
  name: z.string().min(1).max(120),
  category: z.string().default('General'),
  unit: z.enum(['g', 'kg', 'ml', 'l', 'pcs']).default('g'),
  unitCost: z.number().nonnegative(),
  parLevel: z.number().nonnegative(),
  reorderPoint: z.number().nonnegative(),
  isPerishable: z.boolean().default(false),
  expiryDate: z.string().optional(),
});

export async function GET() {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    return ok({
      dataSource: 'demo_local',
      ingredients: s.ingredients.map((i) => ({
        ...i,
        stock: {
          on_hand_qty: i.on_hand_qty.toFixed(3),
          reserved_qty: i.reserved_qty.toFixed(3),
          available_qty: (i.on_hand_qty - i.reserved_qty).toFixed(3),
        },
      })),
      movements: s.movements,
      suppliers: [],
    });
  }
  const auth = await requireStaffPermission('inventory:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const rId = auth.staff.restaurantId;

  const [ingRes, lvlRes, movRes, supRes] = await Promise.all([
    supabase.from('ingredients').select('*').eq('restaurant_id', rId).order('name'),
    supabase.from('stock_levels').select('*').eq('restaurant_id', rId),
    supabase.from('stock_movements').select('*').eq('restaurant_id', rId).order('created_at', { ascending: false }).limit(50),
    supabase.from('suppliers').select('*').eq('restaurant_id', rId).order('name'),
  ]);

  const lvlMap = new Map((lvlRes.data ?? []).map((l) => [l.ingredient_id as string, l]));
  const items = (ingRes.data ?? []).map((i) => ({
    ...i,
    stock: lvlMap.get(i.id as string) ?? {
      on_hand_qty: '0.000',
      reserved_qty: '0.000',
      available_qty: '0.000',
    },
  }));

  return ok({ ingredients: items, movements: movRes.data ?? [], suppliers: supRes.data ?? [] });
}

export async function POST(request: Request) {
  const auth = await requireStaffPermission('inventory:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const body = await request.json().catch(() => null);
  const parsed = ingredientSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid ingredient payload.', 400, parsed.error.flatten());

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('ingredients')
    .insert({
      restaurant_id: auth.staff.restaurantId,
      sku: parsed.data.sku,
      name: parsed.data.name,
      category: parsed.data.category,
      unit: parsed.data.unit,
      unit_cost: parsed.data.unitCost.toFixed(2),
      par_level: parsed.data.parLevel.toFixed(3),
      reorder_point: parsed.data.reorderPoint.toFixed(3),
      is_perishable: parsed.data.isPerishable,
      expiry_date: parsed.data.expiryDate ?? null,
    })
    .select('*')
    .single();

  if (error) return fail('INTERNAL_ERROR', error.message, 500);
  return ok({ ingredient: data }, 201);
}
