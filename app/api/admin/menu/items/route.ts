import { z } from 'zod';
import { ok, fail } from '@/lib/api-response';
import { requireStaffPermission } from '@/lib/auth';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/env';
import { getDemoStore } from '@/lib/demo-store';
import crypto from 'node:crypto';

const createItemSchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().min(1).max(120),
  slug: z.string().min(1).max(120),
  shortDescription: z.string().max(240).optional(),
  description: z.string().max(1200).optional(),
  price: z.number().nonnegative(),
  dietaryType: z.enum(['veg', 'vegan', 'non_veg', 'egg', 'jain']).default('veg'),
  spiceLevel: z.number().int().min(0).max(3).default(0),
  prepTimeMinutes: z.number().int().min(1).max(180).default(15),
  isAvailable: z.boolean().default(true),
  isFeatured: z.boolean().default(false),
  imageUrl: z.string().url().optional(),
  glbUrl: z.string().url().optional(),
  usdzUrl: z.string().url().optional(),
  physicalScale: z.string().max(40).optional(),
});

export async function GET() {
  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    return ok({
      dataSource: 'demo_local',
      categories: s.categories,
      items: s.items,
      models: [],
      recipes: Array.from(s.recipes.values()),
    });
  }
  const auth = await requireStaffPermission('menu:read');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const [catsRes, itemsRes, modelsRes, recipesRes] = await Promise.all([
    supabase.from('menu_categories').select('*').eq('restaurant_id', auth.staff.restaurantId).order('display_order'),
    supabase.from('menu_items').select('*').eq('restaurant_id', auth.staff.restaurantId).order('display_order'),
    supabase.from('menu_item_models').select('*').eq('restaurant_id', auth.staff.restaurantId),
    supabase.from('recipes').select('id, menu_item_id, yield_quantity, prep_notes').eq('restaurant_id', auth.staff.restaurantId),
  ]);

  return ok({
    categories: catsRes.data ?? [],
    items: itemsRes.data ?? [],
    models: modelsRes.data ?? [],
    recipes: recipesRes.data ?? [],
  });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createItemSchema.safeParse(body);
  if (!parsed.success) return fail('VALIDATION_ERROR', 'Invalid menu item payload.', 400, parsed.error.flatten());

  if (!isSupabaseConfigured()) {
    const s = getDemoStore();
    const item = {
      id: crypto.randomUUID(),
      category_id: parsed.data.categoryId,
      name: parsed.data.name,
      slug: parsed.data.slug,
      short_description: parsed.data.shortDescription ?? '',
      description: parsed.data.description ?? '',
      price: parsed.data.price.toFixed(2),
      dietary_type: parsed.data.dietaryType,
      spice_level: parsed.data.spiceLevel,
      prep_time_minutes: parsed.data.prepTimeMinutes,
      calories: null,
      image_url: parsed.data.imageUrl ?? null,
      is_featured: parsed.data.isFeatured,
      is_available: parsed.data.isAvailable,
      display_order: s.items.length + 1,
    };
    s.items.push(item);
    return ok({ dataSource: 'demo_local', item }, 201);
  }

  const auth = await requireStaffPermission('menu:write');
  if (!auth.ok) return fail(auth.status === 503 ? 'INTERNAL_ERROR' : auth.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN', auth.message, auth.status);

  const supabase = await createSupabaseServerClient();
  const { data: item, error } = await supabase
    .from('menu_items')
    .insert({
      restaurant_id: auth.staff.restaurantId,
      category_id: parsed.data.categoryId,
      name: parsed.data.name,
      slug: parsed.data.slug,
      short_description: parsed.data.shortDescription ?? null,
      description: parsed.data.description ?? null,
      price: parsed.data.price.toFixed(2),
      dietary_type: parsed.data.dietaryType,
      spice_level: parsed.data.spiceLevel,
      prep_time_minutes: parsed.data.prepTimeMinutes,
      is_available: parsed.data.isAvailable,
      is_featured: parsed.data.isFeatured,
      image_url: parsed.data.imageUrl ?? null,
    })
    .select('*')
    .single();

  if (error || !item) return fail('INTERNAL_ERROR', error?.message ?? 'Failed to create menu item.', 500);

  if (parsed.data.glbUrl) {
    await supabase.from('menu_item_models').upsert({
      restaurant_id: auth.staff.restaurantId,
      menu_item_id: item.id,
      glb_url: parsed.data.glbUrl,
      usdz_url: parsed.data.usdzUrl ?? null,
      physical_scale: parsed.data.physicalScale ?? '1 1 1',
      ar_ready: true,
      verification_status: 'verified',
    });
  }

  return ok({ item }, 201);
}
