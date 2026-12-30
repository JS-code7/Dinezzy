import { ok, fail } from '@/lib/api-response';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getDemoMenuPayload } from '@/lib/demo-store';

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;

  if (!isSupabaseConfigured()) {
    return ok(getDemoMenuPayload(slug));
  }

  const supabase = await createSupabaseServerClient();

  const { data: restaurant, error: restErr } = await supabase
    .from('restaurants')
    .select('id, slug, name, description, city, currency, timezone, logo_url, cover_image_url')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (restErr || !restaurant) {
    return fail('NOT_FOUND', 'Restaurant not found or inactive.', 404);
  }

  const [settingsRes, categoriesRes, itemsRes, optionsRes, optValuesRes, allergensRes, itemAllergensRes, ingredientsRes, modelsRes] =
    await Promise.all([
      supabase
        .from('restaurant_settings')
        .select('gst_rate_percent, service_charge_percent, allow_customer_ordering')
        .eq('restaurant_id', restaurant.id)
        .maybeSingle(),
      supabase
        .from('menu_categories')
        .select('id, name, slug, description, display_order')
        .eq('restaurant_id', restaurant.id)
        .eq('is_active', true)
        .order('display_order', { ascending: true }),
      supabase
        .from('menu_items')
        .select('id, category_id, name, slug, short_description, description, price, dietary_type, spice_level, prep_time_minutes, calories, image_url, is_featured, is_available, display_order')
        .eq('restaurant_id', restaurant.id)
        .order('display_order', { ascending: true }),
      supabase
        .from('menu_item_options')
        .select('id, menu_item_id, name, is_required, min_select, max_select, display_order')
        .eq('restaurant_id', restaurant.id)
        .order('display_order', { ascending: true }),
      supabase
        .from('menu_item_option_values')
        .select('id, option_id, label, price_delta, is_default, is_available, display_order')
        .eq('restaurant_id', restaurant.id)
        .eq('is_available', true)
        .order('display_order', { ascending: true }),
      supabase
        .from('allergens')
        .select('id, code, name, description')
        .eq('restaurant_id', restaurant.id),
      supabase
        .from('menu_item_allergens')
        .select('menu_item_id, allergen_id')
        .eq('restaurant_id', restaurant.id),
      supabase
        .from('menu_item_ingredients')
        .select('menu_item_id, display_name, is_highlighted, display_order')
        .eq('restaurant_id', restaurant.id)
        .order('display_order', { ascending: true }),
      supabase
        .from('menu_item_models')
        .select('menu_item_id, glb_url, gltf_url, usdz_url, poster_url, scale_override, physical_scale, physical_width_m, asset_version, is_3d_enabled, camera_orbit, ar_ready, verification_status')
        .eq('restaurant_id', restaurant.id)
        .eq('verification_status', 'verified'),
    ]);

  return ok({
    restaurant,
    settings: settingsRes.data ?? {
      gst_rate_percent: '5.000',
      service_charge_percent: '0.000',
      allow_customer_ordering: true,
    },
    categories: categoriesRes.data ?? [],
    items: itemsRes.data ?? [],
    options: optionsRes.data ?? [],
    optionValues: optValuesRes.data ?? [],
    allergens: allergensRes.data ?? [],
    itemAllergens: itemAllergensRes.data ?? [],
    itemIngredients: ingredientsRes.data ?? [],
    models: modelsRes.data ?? [],
  });
}
