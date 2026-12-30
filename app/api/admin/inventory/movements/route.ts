import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';
import crypto from 'node:crypto';

const movementSchema = z.object({
  ingredientId: z.string().uuid(),
  movementType: z.enum(['opening_balance', 'purchase', 'sale_deduction', 'waste', 'adjustment', 'return', 'transfer']),
  quantityDelta: z.number().refine((n) => n !== 0, 'Delta must be non-zero'),
  unitCost: z.number().nonnegative().optional(),
  reason: z.string().min(2).max(240),
  expiryDate: z.string().optional(),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = movementSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid stock movement.', 400, parsed.error.flatten());

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const ing = s.ingredients.find((i) => i.id === parsed.data.ingredientId);
    if (!ing) return fail('NOT_FOUND', 'Ingredient not found.', 404);
    const next = ing.on_hand_qty + parsed.data.quantityDelta;
    if (next < 0) return fail('INSUFFICIENT_STOCK', 'Stock cannot drop below zero.', 409);
    ing.on_hand_qty = next;
    const movement = {
      id: crypto.randomUUID(),
      ingredient_id: ing.id,
      movement_type: parsed.data.movementType,
      quantity_delta: String(parsed.data.quantityDelta),
      reason: parsed.data.reason,
      created_at: new Date().toISOString(),
    };
    s.movements.unshift(movement);
    return ok({ dataSource: 'demo_local', movement }, 201);
  }

  const auth = await requireStaffPermission('inventory:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc('record_stock_movement_atomic', {
    p_restaurant_id: auth.staff.restaurantId,
    p_ingredient_id: parsed.data.ingredientId,
    p_movement_type: parsed.data.movementType,
    p_quantity_delta: parsed.data.quantityDelta,
    p_unit_cost: parsed.data.unitCost ?? null,
    p_reference_type: 'manual_staff_entry',
    p_reference_id: null,
    p_reason: parsed.data.reason,
    p_actor_profile_id: auth.staff.userId,
    p_expiry_date: parsed.data.expiryDate ?? null,
  });

  if (error) {
    if (error.message.includes('INSUFFICIENT_STOCK')) {
      return fail('INSUFFICIENT_STOCK', error.message, 409);
    }
    return fail('INTERNAL_ERROR', error.message, 500);
  }

  return ok({ movement: data }, 201);
}
