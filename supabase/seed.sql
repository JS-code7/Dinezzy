-- ============================================================================
-- Seed Data (Development & Hackathon Demo — Zero Real Credentials / Zero PII)
-- Restaurant: The Terracotta Table (Ahmedabad, INR, Asia/Kolkata)
-- ============================================================================

insert into public.restaurants (slug, name, description, phone, city, currency, timezone)
values (
  'terracotta-table',
  'The Terracotta Table',
  'Warm, contemporary Indian-Mediterranean bistro with QR digital dining and interactive 3D dish previews.',
  '+91-79-4000-2026',
  'Ahmedabad',
  'INR',
  'Asia/Kolkata'
)
on conflict (slug) do nothing;

insert into public.restaurant_settings (
  restaurant_id, gst_rate_percent, service_charge_percent,
  allow_customer_ordering, require_staff_order_confirmation, auto_generate_kot
)
select id, 5.000, 0.000, true, false, true
from public.restaurants
where slug = 'terracotta-table'
on conflict (restaurant_id) do nothing;

insert into public.dining_tables (restaurant_id, table_code, label, zone, capacity, status, pos_x, pos_y)
select r.id, t.code, t.label, t.zone, t.capacity, t.status::public.table_status, t.x, t.y
from public.restaurants r
cross join (
  values
    ('T-01', 'Table 1', 'Window', 2, 'available', 0, 0),
    ('T-02', 'Table 2', 'Main Dining', 4, 'available', 1, 0),
    ('T-03', 'Table 3', 'Main Dining', 4, 'available', 2, 0),
    ('T-04', 'Table 4', 'Courtyard', 6, 'available', 0, 1),
    ('T-05', 'Table 5', 'Courtyard', 4, 'available', 1, 1),
    ('T-06', 'Table 6', 'Chef Counter', 2, 'available', 2, 1)
) as t(code, label, zone, capacity, status, x, y)
where r.slug = 'terracotta-table'
on conflict (restaurant_id, table_code) do nothing;

-- Pre-seeded demo QR token for Table 1 (raw token: "demo-table-1-terracotta-2026")
-- SHA-256 hash stored only; rotate immediately before production!
insert into public.table_qr_tokens (restaurant_id, dining_table_id, token_hash, token_prefix, label, is_active)
select r.id, dt.id,
       encode(digest('demo-table-1-terracotta-2026', 'sha256'), 'hex'),
       'demo-tab',
       'Hackathon Demo Standee — Table 1',
       true
from public.restaurants r
join public.dining_tables dt on dt.restaurant_id = r.id and dt.table_code = 'T-01'
where r.slug = 'terracotta-table'
on conflict (token_hash) do nothing;

insert into public.allergens (restaurant_id, code, name, description)
select r.id, a.code, a.name, a.description
from public.restaurants r
cross join (
  values
    ('dairy', 'Dairy', 'Contains milk, butter, cream, paneer, yogurt, or cheese.'),
    ('nuts', 'Tree Nuts', 'Contains cashews, almonds, pistachios, or walnuts.'),
    ('gluten', 'Gluten', 'Contains wheat, barley, or rye.'),
    ('soy', 'Soy', 'Contains soy sauce or soy-derived ingredients.')
) as a(code, name, description)
where r.slug = 'terracotta-table'
on conflict (restaurant_id, code) do nothing;

insert into public.ingredients (restaurant_id, sku, name, category, unit, unit_cost, par_level, reorder_point, is_perishable)
select r.id, i.sku, i.name, i.category, i.unit::public.inventory_unit, i.cost, i.par, i.reorder, i.perishable
from public.restaurants r
cross join (
  values
    ('ING-PANEER', 'Fresh Malai Paneer', 'Dairy', 'g', 0.42, 5000.000, 1500.000, true),
    ('ING-CAPSICUM', 'Green Capsicum', 'Produce', 'g', 0.12, 2000.000, 600.000, true),
    ('ING-ONION', 'Red Onion', 'Produce', 'g', 0.05, 4000.000, 1000.000, true),
    ('ING-YOGURT', 'Hung Curd / Yogurt', 'Dairy', 'g', 0.16, 2500.000, 750.000, true),
    ('ING-BASMATI', 'Aged Basmati Rice', 'Grains', 'g', 0.14, 10000.000, 2500.000, false),
    ('ING-FLOUR', 'Sourdough Bread Flour', 'Bakery', 'g', 0.08, 8000.000, 2000.000, false),
    ('ING-KOKUM', 'Kokum Syrup Reduction', 'Beverages', 'ml', 0.28, 3000.000, 800.000, false),
    ('ING-TOMATO', 'Roma Tomato', 'Produce', 'g', 0.07, 4000.000, 1200.000, true)
) as i(sku, name, category, unit, cost, par, reorder, perishable)
where r.slug = 'terracotta-table'
on conflict (restaurant_id, sku) do nothing;

insert into public.stock_levels (restaurant_id, ingredient_id, on_hand_qty, reserved_qty)
select i.restaurant_id, i.id,
       case i.sku
         when 'ING-PANEER' then 1800.000
         when 'ING-CAPSICUM' then 900.000
         when 'ING-ONION' then 2400.000
         when 'ING-YOGURT' then 620.000
         when 'ING-BASMATI' then 6500.000
         when 'ING-FLOUR' then 5200.000
         when 'ING-KOKUM' then 1400.000
         else 2200.000
       end,
       0.000
from public.ingredients i
join public.restaurants r on r.id = i.restaurant_id
where r.slug = 'terracotta-table'
on conflict (restaurant_id, ingredient_id) do nothing;

insert into public.menu_categories (restaurant_id, name, slug, description, display_order)
select r.id, c.name, c.slug, c.description, c.display_order
from public.restaurants r
cross join (
  values
    ('Small Plates', 'small-plates', 'Artisanal starters crafted for sharing.', 1),
    ('Signatures', 'signatures', 'Wood-fired mains and slow-simmered classics.', 2),
    ('Artisan Breads', 'artisan-breads', 'Tandoor-baked sourdough and flatbreads.', 3),
    ('Desserts', 'desserts', 'House-baked sweets and chilled accompaniments.', 4),
    ('Beverages', 'beverages', 'Botanical coolers, espresso, and house tonics.', 5)
) as c(name, slug, description, display_order)
where r.slug = 'terracotta-table'
on conflict (restaurant_id, slug) do nothing;

insert into public.menu_items (
  restaurant_id, category_id, name, slug, short_description, description,
  price, dietary_type, spice_level, prep_time_minutes, calories, is_featured, is_available, display_order
)
select r.id, mc.id, m.name, m.slug, m.short_desc, m.full_desc,
       m.price, m.diet::public.dietary_type, m.spice, m.prep, m.cal, m.featured, true, m.ord
from public.restaurants r
join public.menu_categories mc on mc.restaurant_id = r.id
join (
  values
    ('small-plates', 'Paneer Tikka', 'paneer-tikka', 'Charcoal-grilled malai paneer skewers with capsicum & onion.', 'Hand-cut malai paneer marinated overnight in hung curd, Kashmiri chilli, and roasted ajwain, finished over live charcoal with charred capsicum and red onion.', 340.00, 'veg', 2, 16, 420, true, 1),
    ('small-plates', 'Charred Tomato Crostini', 'charred-tomato-crostini', 'Blistered Roma tomatoes on sourdough with confit garlic.', 'Crisp tandoor sourdough topped with charred Roma tomato relish, cold-pressed olive oil, and basil.', 260.00, 'vegan', 1, 10, 290, false, 2),
    ('signatures', 'Margherita Pizza', 'margherita-pizza', 'Wood-fired sourdough base, San Marzano tomato sauce & fresh basil.', 'Blistered 24-hour fermented pizza dough topped with crushed Roma tomatoes, fresh mozzarella, extra-virgin olive oil, and sweet basil leaves.', 420.00, 'veg', 0, 14, 680, true, 1),
    ('signatures', 'Terracotta Dum Handi', 'terracotta-dum-handi', 'Slow-cooked seasonal vegetables with aged basmati rice.', 'Sealed clay-pot biryani layered with saffron-infused basmati, spiced yogurt, caramelized onions, and roasted vegetables.', 480.00, 'veg', 2, 22, 610, true, 2),
    ('artisan-breads', 'Wood-Fired Herb Flatbread', 'wood-fired-herb-flatbread', 'Blistered sourdough flatbread brushed with roasted garlic.', 'Naturally leavened 24-hour dough baked on scorching clay walls and finished with house herb oil.', 180.00, 'vegan', 0, 8, 250, false, 1),
    ('desserts', 'Brownie with Vanilla Ice Cream', 'brownie-vanilla-ice-cream', 'Warm dark chocolate brownie served with vanilla bean gelato.', 'Rich fudgy Belgian dark chocolate brownie baked to order and topped with chilled vanilla bean ice cream.', 290.00, 'egg', 0, 10, 540, true, 1),
    ('beverages', 'Smoked Kokum Tonic', 'smoked-kokum-tonic', 'Botanical kokum reduction over crisp tonic and lime mist.', 'Small-batch Goan kokum steeped with black peppercorn, shaken cold and topped with tonic water.', 185.00, 'vegan', 0, 5, 110, true, 1)
) as m(cat_slug, name, slug, short_desc, full_desc, price, diet, spice, prep, cal, featured, ord)
  on m.cat_slug = mc.slug
where r.slug = 'terracotta-table'
on conflict (restaurant_id, slug) do nothing;

-- Allergen mappings (only factual records)
insert into public.menu_item_allergens (restaurant_id, menu_item_id, allergen_id)
select mi.restaurant_id, mi.id, a.id
from public.menu_items mi
join public.allergens a on a.restaurant_id = mi.restaurant_id
where (mi.slug = 'paneer-tikka' and a.code = 'dairy')
   or (mi.slug = 'terracotta-dum-handi' and a.code = 'dairy')
   or (mi.slug = 'charred-tomato-crostini' and a.code = 'gluten')
   or (mi.slug = 'wood-fired-herb-flatbread' and a.code = 'gluten')
on conflict (menu_item_id, allergen_id) do nothing;

-- Display ingredients for Paneer Tikka
insert into public.menu_item_ingredients (restaurant_id, menu_item_id, ingredient_id, display_name, is_highlighted, display_order)
select mi.restaurant_id, mi.id, i.id, disp.name, disp.hl, disp.ord
from public.menu_items mi
join public.ingredients i on i.restaurant_id = mi.restaurant_id
join (
  values
    ('ING-PANEER', 'Fresh Malai Paneer (200g)', true, 1),
    ('ING-CAPSICUM', 'Green Capsicum (50g)', false, 2),
    ('ING-ONION', 'Red Onion (40g)', false, 3),
    ('ING-YOGURT', 'Hung Curd / Yogurt (30g)', true, 4)
) as disp(sku, name, hl, ord) on disp.sku = i.sku
where mi.slug = 'paneer-tikka';

-- Customization options for Paneer Tikka
insert into public.menu_item_options (restaurant_id, menu_item_id, name, is_required, min_select, max_select, display_order)
select mi.restaurant_id, mi.id, 'Portion Size', true, 1, 1, 1
from public.menu_items mi
where mi.slug = 'paneer-tikka'
and not exists (
  select 1 from public.menu_item_options o where o.menu_item_id = mi.id and o.name = 'Portion Size'
);

insert into public.menu_item_option_values (restaurant_id, option_id, label, price_delta, is_default, display_order)
select o.restaurant_id, o.id, v.label, v.delta, v.is_def, v.ord
from public.menu_item_options o
join public.menu_items mi on mi.id = o.menu_item_id and mi.slug = 'paneer-tikka'
cross join (
  values
    ('Regular (6 pcs)', 0.00, true, 1),
    ('Large Sharing (10 pcs)', 160.00, false, 2)
) as v(label, delta, is_def, ord)
where not exists (
  select 1 from public.menu_item_option_values ov where ov.option_id = o.id and ov.label = v.label
);

-- Recipe BOM for Paneer Tikka (exact specification: Paneer 200g, Capsicum 50g, Onion 40g, Yogurt 30g)
insert into public.recipes (restaurant_id, menu_item_id, yield_quantity, prep_notes)
select mi.restaurant_id, mi.id, 1.000, 'Skewer evenly, roast over charcoal until lightly blistered.'
from public.menu_items mi
where mi.slug = 'paneer-tikka'
on conflict (menu_item_id) do nothing;

insert into public.recipe_ingredients (restaurant_id, recipe_id, ingredient_id, quantity_required, unit)
select r.restaurant_id, r.id, i.id, req.qty, req.unit::public.inventory_unit
from public.recipes r
join public.menu_items mi on mi.id = r.menu_item_id and mi.slug = 'paneer-tikka'
join public.ingredients i on i.restaurant_id = r.restaurant_id
join (
  values
    ('ING-PANEER', 200.000, 'g'),
    ('ING-CAPSICUM', 50.000, 'g'),
    ('ING-ONION', 40.000, 'g'),
    ('ING-YOGURT', 30.000, 'g')
) as req(sku, qty, unit) on req.sku = i.sku
on conflict (recipe_id, ingredient_id) do nothing;

-- Recipe BOM for Terracotta Dum Handi
insert into public.recipes (restaurant_id, menu_item_id, yield_quantity, prep_notes)
select mi.restaurant_id, mi.id, 1.000, 'Seal clay pot with dough and steam gently.'
from public.menu_items mi
where mi.slug = 'terracotta-dum-handi'
on conflict (menu_item_id) do nothing;

insert into public.recipe_ingredients (restaurant_id, recipe_id, ingredient_id, quantity_required, unit)
select r.restaurant_id, r.id, i.id, req.qty, req.unit::public.inventory_unit
from public.recipes r
join public.menu_items mi on mi.id = r.menu_item_id and mi.slug = 'terracotta-dum-handi'
join public.ingredients i on i.restaurant_id = r.restaurant_id
join (
  values
    ('ING-BASMATI', 180.000, 'g'),
    ('ING-YOGURT', 40.000, 'g'),
    ('ING-ONION', 60.000, 'g'),
    ('ING-TOMATO', 50.000, 'g')
) as req(sku, qty, unit) on req.sku = i.sku
on conflict (recipe_id, ingredient_id) do nothing;

-- Supplier sample
insert into public.suppliers (restaurant_id, name, contact_name, phone, email, lead_time_days)
select id, 'Saffron Valley Dairy & Produce', 'Rohan Mehta', '+91-98250-00101', 'orders@saffronvalley.example', 1
from public.restaurants
where slug = 'terracotta-table'
and not exists (
  select 1 from public.suppliers s where s.name = 'Saffron Valley Dairy & Produce'
);

-- Allergens for Margherita Pizza & Brownie with Vanilla Ice Cream
insert into public.menu_item_allergens (restaurant_id, menu_item_id, allergen_id)
select mi.restaurant_id, mi.id, a.id
from public.menu_items mi
join public.allergens a on a.restaurant_id = mi.restaurant_id
where (mi.slug = 'margherita-pizza' and a.code in ('dairy', 'gluten'))
   or (mi.slug = 'brownie-vanilla-ice-cream' and a.code in ('dairy', 'gluten'))
on conflict (menu_item_id, allergen_id) do nothing;

-- Bind real dish photography copied from v0 reference UI
update public.restaurants
set logo_url = '/images/restaurant-logo.png',
    cover_image_url = '/images/restaurant-cover.png'
where slug = 'terracotta-table';

update public.menu_items
set image_url = '/images/dishes/paneer-tikka.png'
where slug = 'paneer-tikka'
  and image_url is null;

-- Prepared Tripo AI 3D model slots (HONESTLY marked missing/disabled until real .glb files are uploaded)
insert into public.menu_item_models (
  restaurant_id, menu_item_id, glb_url, usdz_url, poster_url,
  physical_scale, physical_width_m, asset_version,
  is_3d_enabled, ar_ready, verification_status
)
select mi.restaurant_id, mi.id, null, null, null,
       '1 1 1', m.width_m, '1.0.0',
       false, false, 'missing'::public.model_verification_status
from public.menu_items mi
join (
  values
    ('paneer-tikka', 0.240),
    ('margherita-pizza', 0.300),
    ('brownie-vanilla-ice-cream', 0.180)
) as m(slug, width_m) on m.slug = mi.slug
on conflict (menu_item_id) do nothing;
