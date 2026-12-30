-- ============================================================================
-- THE GARDEN TABLE — Deterministic Idempotent Demo Seed (INR, Asia/Kolkata)
-- Safe to re-run: uses deterministic UUIDs and ON CONFLICT DO NOTHING.
-- Zero real credentials, zero real customer PII, zero fake online payments.
-- ============================================================================

-- 1. Restaurant & Settings
insert into public.restaurants (id, slug, name, description, phone, email, address, city, country, currency, timezone, logo_url, cover_image_url, is_active)
values (
  '10000000-0000-4000-8000-000000000001',
  'the-garden-table',
  'The Garden Table',
  'Warm, contemporary garden bistro in Ahmedabad (DEMONSTRATION DATA).',
  '+91-79-4000-2026',
  'hello@gardentable.demo',
  'Sindhu Bhavan Road, Bodakdev (Demo Address)',
  'Ahmedabad',
  'IN',
  'INR',
  'Asia/Kolkata',
  '/images/restaurant-logo.png',
  '/images/restaurant-cover.png',
  true
)
on conflict (id) do nothing;

insert into public.restaurant_settings (
  restaurant_id, gst_rate_percent, service_charge_percent,
  allow_customer_ordering, require_staff_order_confirmation, auto_generate_kot,
  invoice_prefix, kot_prefix, order_prefix, notification_email
)
values (
  '10000000-0000-4000-8000-000000000001',
  5.000, 0.000, true, false, true, 'INV-GT', 'KOT-GT', 'ORD-GT', 'alerts@gardentable.demo'
)
on conflict (restaurant_id) do nothing;

-- 2. Eight Dining Tables (T-01 through T-08)
insert into public.dining_tables (id, restaurant_id, table_code, label, zone, capacity, status, pos_x, pos_y, is_active)
values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'T-01', 'Table 1', 'Garden Patio', 4, 'occupied', 0, 0, true),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'T-02', 'Table 2', 'Garden Patio', 2, 'occupied', 1, 0, true),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'T-03', 'Table 3', 'Main Dining', 4, 'occupied', 2, 0, true),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'T-04', 'Table 4', 'Main Dining', 6, 'available', 3, 0, true),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'T-05', 'Table 5', 'Window', 4, 'reserved', 0, 1, true),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'T-06', 'Table 6', 'Window', 2, 'available', 1, 1, true),
  ('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', 'T-07', 'Table 7', 'Private Alcove', 4, 'cleaning', 2, 1, true),
  ('20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000001', 'T-08', 'Table 8', 'Courtyard', 8, 'available', 3, 1, true)
on conflict (id) do nothing;

-- Secure hashed demo QR tokens (rotate before production!)
insert into public.table_qr_tokens (id, restaurant_id, dining_table_id, token_hash, token_prefix, label, is_active)
select
  ('21000000-0000-4000-8000-00000000000' || right(dt.table_code, 1))::uuid,
  dt.restaurant_id,
  dt.id,
  encode(digest('garden-table-demo-' || lower(dt.table_code), 'sha256'), 'hex'),
  'gt-' || lower(dt.table_code),
  'Demo QR — ' || dt.label,
  true
from public.dining_tables dt
where dt.restaurant_id = '10000000-0000-4000-8000-000000000001'
on conflict (id) do nothing;

-- 3. Allergens
insert into public.allergens (id, restaurant_id, code, name, description)
values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'dairy', 'Dairy', 'Contains milk, butter, cream, yogurt, paneer, or cheese.'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'gluten', 'Gluten', 'Contains wheat flour, pasta, or bread.'),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'nuts', 'Tree Nuts', 'May contain cashews, almonds, or pistachios.'),
  ('30000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'soy', 'Soy', 'Contains soy sauce or soy-derived seasoning.')
on conflict (id) do nothing;

-- 4. Seven Food Categories
insert into public.menu_categories (id, restaurant_id, name, slug, description, display_order)
values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Starters', 'starters', 'Crisp & grilled small plates.', 1),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Indian Main Course', 'indian-main-course', 'Slow-simmered curries & fragrant biryanis.', 2),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Italian', 'italian', 'Wood-fired pizzas & artisan pastas.', 3),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'Chinese', 'chinese', 'Wok-tossed Indo-Chinese favorites.', 4),
  ('40000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'Desserts', 'desserts', 'Warm sweets & chilled classics.', 5),
  ('40000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'Beverages', 'beverages', 'Coolers, shakes, and house coffee.', 6),
  ('40000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', 'Chef Specials', 'chef-specials', 'Seasonal signatures from our kitchen.', 7)
on conflict (id) do nothing;

-- 5. Eighteen Exact Menu Items
insert into public.menu_items (id, restaurant_id, category_id, name, slug, short_description, description, price, dietary_type, spice_level, prep_time_minutes, image_url, is_featured, is_available, display_order)
values
  ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Paneer Tikka', 'paneer-tikka', 'Charcoal-grilled malai paneer skewers.', 'Marinated paneer roasted with capsicum, onion, yogurt, and tikka spice mix.', 240.00, 'veg', 2, 16, '/images/dishes/paneer-tikka.png', true, true, 1),
  ('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Veg Spring Rolls', 'veg-spring-rolls', 'Crispy golden rolls with seasoned vegetables.', 'Hand-rolled pastry stuffed with crunchy cabbage, carrot, and capsicum.', 190.00, 'veg', 1, 12, null, false, true, 2),
  ('50000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Crispy Corn', 'crispy-corn', 'Tossed sweet corn with cracked pepper & herbs.', 'Crisp fried sweet corn kernels tossed with onion, capsicum, and chili flakes.', 180.00, 'vegan', 1, 10, null, false, true, 3),
  ('50000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Chicken Tikka', 'chicken-tikka', 'Smoky tandoor-roasted spiced chicken bites.', 'Boneless chicken marinated in hung curd, ginger-garlic paste, and tikka spices.', 280.00, 'non_veg', 2, 18, null, true, true, 4),
  ('50000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'Paneer Butter Masala', 'paneer-butter-masala', 'Velvety tomato-butter gravy with soft paneer.', 'Simmered tomato makhani gravy enriched with butter and fresh cream.', 290.00, 'veg', 1, 18, null, true, true, 1),
  ('50000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'Dal Makhani', 'dal-makhani', 'Slow-simmered black lentils finished with cream.', 'Overnight cooked black lentils tempered with butter, tomato, and ginger-garlic.', 240.00, 'veg', 1, 20, '/images/dishes/dal-makhani.png', true, true, 2),
  ('50000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'Veg Biryani', 'veg-biryani', 'Fragrant dum-cooked basmati with garden veg.', 'Layered aged basmati rice with spiced vegetables, mint, and caramelized onion.', 250.00, 'veg', 2, 22, null, false, true, 3),
  ('50000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', 'Chicken Biryani', 'chicken-biryani', 'Classic sealed-pot basmati biryani.', 'Slow-cooked marinated chicken layered with saffron basmati and yogurt.', 320.00, 'non_veg', 2, 25, '/images/dishes/lamb-biryani.png', true, true, 4),
  ('50000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003', 'Margherita Pizza', 'margherita-pizza', 'Classic tomato, fresh mozzarella & basil.', 'Hand-stretched wheat dough topped with pizza sauce, mozzarella, and fresh basil.', 299.00, 'veg', 0, 14, null, true, true, 1),
  ('50000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003', 'Alfredo Pasta', 'alfredo-pasta', 'Creamy garlic-parmesan sauce over penne.', 'Al dente pasta tossed in butter, cream, milk, and herbs.', 279.00, 'veg', 0, 15, null, false, true, 2),
  ('50000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000003', 'Arrabbiata Pasta', 'arrabbiata-pasta', 'Spicy roasted tomato & basil penne.', 'Tangy tomato sauce simmered with chili, garlic, and fresh basil.', 269.00, 'vegan', 2, 15, null, false, true, 3),
  ('50000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000004', 'Veg Hakka Noodles', 'veg-hakka-noodles', 'High-flame wok noodles with crisp veggies.', 'Stir-fried noodles with capsicum, onion, cabbage, and aromatic seasoning.', 220.00, 'veg', 1, 14, '/images/dishes/hakka-noodles.png', false, true, 1),
  ('50000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000005', 'Brownie with Vanilla Ice Cream', 'brownie-vanilla-ice-cream', 'Warm chocolate brownie & chilled vanilla scoop.', 'Rich wheat-flour cocoa brownie served warm with milk-based vanilla ice cream.', 180.00, 'veg', 0, 10, null, true, true, 1),
  ('50000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000005', 'Gulab Jamun', 'gulab-jamun', 'Warm khoya dumplings in cardamom syrup.', 'Soft milk-solid dumplings steeped gently in warm sugar syrup.', 120.00, 'veg', 0, 8, null, false, true, 2),
  ('50000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000006', 'Fresh Lime Soda', 'fresh-lime-soda', 'Sparkling sweet-or-salted citrus refresher.', 'Freshly squeezed lime with chilled soda and sugar syrup.', 90.00, 'vegan', 0, 4, null, false, true, 1),
  ('50000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000006', 'Cold Coffee', 'cold-coffee', 'Whipped iced espresso with chilled milk.', 'Rich coffee blended with chilled milk and sugar until frothy.', 150.00, 'veg', 0, 5, null, true, true, 2),
  ('50000000-0000-4000-8000-000000000017', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000006', 'Mango Shake', 'mango-shake', 'Thick seasonal mango & chilled milk blend.', 'Creamy mango pulp blended smooth with chilled milk.', 160.00, 'veg', 0, 5, '/images/dishes/mango-lassi.png', false, true, 3),
  ('50000000-0000-4000-8000-000000000018', '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000006', 'Masala Chaas', 'masala-chaas', 'Spiced cooling buttermilk.', 'Traditional yogurt buttermilk with roasted cumin and herbs.', 70.00, 'veg', 0, 3, '/images/dishes/masala-chai.png', false, true, 4)
on conflict (id) do nothing;

-- Allergen declarations based strictly on configured ingredients
insert into public.menu_item_allergens (restaurant_id, menu_item_id, allergen_id)
values
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000004', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000005', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000006', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000009', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000009', '30000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000010', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000010', '30000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000011', '30000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000012', '30000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000013', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000013', '30000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000014', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000016', '30000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000017', '30000000-0000-4000-8000-000000000001')
on conflict (menu_item_id, allergen_id) do nothing;

-- 6. Twenty Ingredients + Stock Levels (with Paneer, Mozzarella, Fresh Basil intentionally low)
insert into public.ingredients (id, restaurant_id, sku, name, category, unit, unit_cost, par_level, reorder_point, is_perishable, expiry_date)
values
  ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'GT-PANEER', 'Paneer', 'Dairy', 'g', 0.42, 5000, 1500, true, current_date + 4),
  ('60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'GT-CAPSICUM', 'Capsicum', 'Produce', 'g', 0.12, 2000, 600, true, current_date + 5),
  ('60000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'GT-ONION', 'Onion', 'Produce', 'g', 0.05, 5000, 1200, true, current_date + 14),
  ('60000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', 'GT-YOGURT', 'Yogurt', 'Dairy', 'g', 0.16, 2500, 750, true, current_date + 3),
  ('60000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', 'GT-GGPASTE', 'Ginger garlic paste', 'Spices', 'g', 0.20, 1500, 400, true, current_date + 10),
  ('60000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', 'GT-TIKKAMIX', 'Tikka spice mix', 'Spices', 'g', 0.65, 1000, 250, false, current_date + 120),
  ('60000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', 'GT-TOMATO', 'Tomato', 'Produce', 'g', 0.07, 5000, 1500, true, current_date + 6),
  ('60000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000001', 'GT-BUTTER', 'Butter', 'Dairy', 'g', 0.55, 2500, 700, true, current_date + 20),
  ('60000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000001', 'GT-CREAM', 'Cream', 'Dairy', 'ml', 0.28, 3000, 800, true, current_date + 5),
  ('60000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000001', 'GT-LENTILS', 'Black lentils', 'Grains', 'g', 0.18, 6000, 1500, false, current_date + 180),
  ('60000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000001', 'GT-BASMATI', 'Basmati rice', 'Grains', 'g', 0.14, 12000, 3000, false, current_date + 180),
  ('60000000-0000-4000-8000-000000000012', '10000000-0000-4000-8000-000000000001', 'GT-FLOUR', 'Wheat flour', 'Bakery', 'g', 0.06, 10000, 2500, false, current_date + 90),
  ('60000000-0000-4000-8000-000000000013', '10000000-0000-4000-8000-000000000001', 'GT-MOZZ', 'Mozzarella', 'Dairy', 'g', 0.52, 3500, 1000, true, current_date + 7),
  ('60000000-0000-4000-8000-000000000014', '10000000-0000-4000-8000-000000000001', 'GT-PIZZASAUCE', 'Pizza sauce', 'Condiments', 'g', 0.19, 3000, 800, true, current_date + 21),
  ('60000000-0000-4000-8000-000000000015', '10000000-0000-4000-8000-000000000001', 'GT-PASTA', 'Pasta', 'Grains', 'g', 0.16, 5000, 1200, false, current_date + 240),
  ('60000000-0000-4000-8000-000000000016', '10000000-0000-4000-8000-000000000001', 'GT-BASIL', 'Fresh basil', 'Herbs', 'g', 0.90, 400, 150, true, current_date + 2),
  ('60000000-0000-4000-8000-000000000017', '10000000-0000-4000-8000-000000000001', 'GT-MILK', 'Milk', 'Dairy', 'ml', 0.07, 8000, 2000, true, current_date + 2),
  ('60000000-0000-4000-8000-000000000018', '10000000-0000-4000-8000-000000000001', 'GT-COFFEE', 'Coffee', 'Beverages', 'g', 1.20, 1000, 250, false, current_date + 150),
  ('60000000-0000-4000-8000-000000000019', '10000000-0000-4000-8000-000000000001', 'GT-SUGAR', 'Sugar', 'Pantry', 'g', 0.05, 5000, 1200, false, current_date + 365),
  ('60000000-0000-4000-8000-000000000020', '10000000-0000-4000-8000-000000000001', 'GT-OIL', 'Cooking oil', 'Pantry', 'ml', 0.14, 10000, 2500, false, current_date + 200)
on conflict (id) do nothing;

insert into public.stock_levels (restaurant_id, ingredient_id, on_hand_qty, reserved_qty)
values
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 1250, 200), -- LOW (avail 1050 <= 1500)
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000002', 1400, 50),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000003', 3800, 40),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000004', 900, 30),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000005', 820, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000006', 640, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000007', 3400, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000008', 1650, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000009', 1800, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000010', 4200, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000011', 8900, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000012', 7100, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000013', 820, 120), -- LOW (avail 700 <= 1000)
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000014', 2100, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000015', 3600, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000016', 110, 0),  -- LOW (avail 110 <= 150)
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000017', 5400, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000018', 680, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000019', 3800, 0),
  ('10000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000020', 7600, 0)
on conflict (restaurant_id, ingredient_id) do nothing;

-- 7. Opening Balance Stock Movements (reconciled ledger)
insert into public.stock_movements (id, restaurant_id, ingredient_id, movement_type, quantity_delta, balance_after, unit_cost, reason)
select
  ('61000000-0000-4000-8000-' || lpad(right(i.id::text, 12), 12, '0'))::uuid,
  i.restaurant_id, i.id, 'opening_balance'::public.stock_movement_type,
  sl.on_hand_qty, sl.on_hand_qty, i.unit_cost, 'Demo opening balance — The Garden Table'
from public.ingredients i
join public.stock_levels sl on sl.ingredient_id = i.id
where i.restaurant_id = '10000000-0000-4000-8000-000000000001'
on conflict (id) do nothing;

-- 8. Nine Recipes
insert into public.recipes (id, restaurant_id, menu_item_id, yield_quantity, prep_notes)
values
  ('70000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 1, 'Paneer Tikka standard portion'),
  ('70000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000005', 1, 'Paneer Butter Masala standard portion'),
  ('70000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000006', 1, 'Dal Makhani standard portion'),
  ('70000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000007', 1, 'Veg Biryani standard portion'),
  ('70000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000008', 1, 'Chicken Biryani standard portion'),
  ('70000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000009', 1, 'Margherita Pizza 10-inch'),
  ('70000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000010', 1, 'Alfredo Pasta single bowl'),
  ('70000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000013', 1, 'Brownie with Vanilla Ice Cream'),
  ('70000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000016', 1, 'Cold Coffee 300ml glass')
on conflict (id) do nothing;

insert into public.recipe_ingredients (restaurant_id, recipe_id, ingredient_id, quantity_required, unit)
values
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001', 200, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000002', 50, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000003', 40, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000004', 30, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000001', 160, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000007', 120, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000008', 25, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000002', '60000000-0000-4000-8000-000000000009', 40, 'ml'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000010', 120, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000008', 30, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000003', '60000000-0000-4000-8000-000000000009', 35, 'ml'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000004', '60000000-0000-4000-8000-000000000011', 180, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000004', '60000000-0000-4000-8000-000000000003', 60, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000005', '60000000-0000-4000-8000-000000000011', 180, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000005', '60000000-0000-4000-8000-000000000004', 45, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000006', '60000000-0000-4000-8000-000000000012', 180, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000006', '60000000-0000-4000-8000-000000000013', 120, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000006', '60000000-0000-4000-8000-000000000014', 70, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000006', '60000000-0000-4000-8000-000000000016', 10, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000007', '60000000-0000-4000-8000-000000000015', 140, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000007', '60000000-0000-4000-8000-000000000009', 60, 'ml'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000008', '60000000-0000-4000-8000-000000000012', 65, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000008', '60000000-0000-4000-8000-000000000019', 40, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000009', '60000000-0000-4000-8000-000000000017', 220, 'ml'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000009', '60000000-0000-4000-8000-000000000018', 15, 'g'),
  ('10000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000009', '60000000-0000-4000-8000-000000000019', 20, 'g')
on conflict (recipe_id, ingredient_id) do nothing;

-- 9. Five Linked Sessions, Orders, Order Items & KOT Tickets
insert into public.table_sessions (id, restaurant_id, dining_table_id, session_token_hash, guest_count, status)
values
  ('80000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', encode(digest('gt-sess-1', 'sha256'), 'hex'), 3, 'active'),
  ('80000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', encode(digest('gt-sess-2', 'sha256'), 'hex'), 2, 'active'),
  ('80000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', encode(digest('gt-sess-3', 'sha256'), 'hex'), 4, 'active'),
  ('80000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004', encode(digest('gt-sess-4', 'sha256'), 'hex'), 2, 'billing'),
  ('80000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000006', encode(digest('gt-sess-5', 'sha256'), 'hex'), 2, 'closed')
on conflict (id) do nothing;

insert into public.orders (id, restaurant_id, dining_table_id, table_session_id, order_number, tracking_token_hash, idempotency_key, status, payment_status, subtotal, tax_total, service_charge_total, grand_total, customer_name)
values
  ('81000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001', 'ORD-GT-1001', encode(digest('gt-track-1', 'sha256'), 'hex'), 'gt-idem-1001', 'confirmed', 'unpaid', 240.00, 12.00, 0.00, 252.00, 'Demo Guest A'),
  ('81000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-000000000002', 'ORD-GT-1002', encode(digest('gt-track-2', 'sha256'), 'hex'), 'gt-idem-1002', 'preparing', 'unpaid', 299.00, 14.95, 0.00, 313.95, 'Demo Guest B'),
  ('81000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', '80000000-0000-4000-8000-000000000003', 'ORD-GT-1003', encode(digest('gt-track-3', 'sha256'), 'hex'), 'gt-idem-1003', 'ready', 'unpaid', 530.00, 26.50, 0.00, 556.50, 'Demo Guest C'),
  ('81000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000004', '80000000-0000-4000-8000-000000000004', 'ORD-GT-1004', encode(digest('gt-track-4', 'sha256'), 'hex'), 'gt-idem-1004', 'served', 'unpaid', 470.00, 23.50, 0.00, 493.50, 'Demo Guest D'),
  ('81000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000006', '80000000-0000-4000-8000-000000000005', 'ORD-GT-1005', encode(digest('gt-track-5', 'sha256'), 'hex'), 'gt-idem-1005', 'completed', 'paid', 300.00, 15.00, 0.00, 315.00, 'Demo Guest E')
on conflict (id) do nothing;

insert into public.order_items (id, restaurant_id, order_id, menu_item_id, item_name_snapshot, unit_price_snapshot, options_unit_total, quantity, line_total)
values
  ('82000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'Paneer Tikka', 240.00, 0.00, 1, 240.00),
  ('82000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000009', 'Margherita Pizza', 299.00, 0.00, 1, 299.00),
  ('82000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000005', 'Paneer Butter Masala', 290.00, 0.00, 1, 290.00),
  ('82000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000003', '50000000-0000-4000-8000-000000000006', 'Dal Makhani', 240.00, 0.00, 1, 240.00),
  ('82000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000008', 'Chicken Biryani', 320.00, 0.00, 1, 320.00),
  ('82000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000004', '50000000-0000-4000-8000-000000000016', 'Cold Coffee', 150.00, 0.00, 1, 150.00),
  ('82000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000005', '50000000-0000-4000-8000-000000000016', 'Cold Coffee', 150.00, 0.00, 2, 300.00)
on conflict (id) do nothing;

insert into public.kot_tickets (id, restaurant_id, order_id, kot_number, station, status)
values
  ('83000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', 'KOT-GT-1001', 'Tandoor', 'queued'),
  ('83000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000002', 'KOT-GT-1002', 'Oven', 'preparing'),
  ('83000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000003', 'KOT-GT-1003', 'Main Kitchen', 'ready'),
  ('83000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000004', 'KOT-GT-1004', 'Main Kitchen', 'served'),
  ('83000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000005', 'KOT-GT-1005', 'Beverages', 'served')
on conflict (id) do nothing;

-- 10. Invoices & Payments (2 paid cash/UPI + 1 pending)
insert into public.invoices (id, restaurant_id, order_id, table_session_id, invoice_number, status, subtotal, discount_total, cgst_total, sgst_total, tax_total, service_charge_total, grand_total, amount_paid, issued_at, paid_at)
values
  ('90000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000004', '80000000-0000-4000-8000-000000000004', 'INV-GT-1004', 'issued', 470.00, 0.00, 11.75, 11.75, 23.50, 0.00, 493.50, 0.00, timezone('utc', now()), null),
  ('90000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000005', '80000000-0000-4000-8000-000000000005', 'INV-GT-1005', 'paid', 300.00, 0.00, 7.50, 7.50, 15.00, 0.00, 315.00, 315.00, timezone('utc', now()) - interval '2 hours', timezone('utc', now()) - interval '1 hour'),
  ('90000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', null, null, 'INV-GT-1006', 'paid', 540.00, 0.00, 13.50, 13.50, 27.00, 0.00, 567.00, 567.00, timezone('utc', now()) - interval '1 day', timezone('utc', now()) - interval '23 hours')
on conflict (id) do nothing;

insert into public.payments (id, restaurant_id, invoice_id, idempotency_key, method, status, amount, reference_number, verified_at)
values
  ('91000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000005', 'gt-pay-1005', 'cash', 'captured', 315.00, 'DEMO-CASH-1005', timezone('utc', now()) - interval '1 hour'),
  ('91000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000006', 'gt-pay-1006', 'upi', 'captured', 567.00, 'DEMO-UPI-COUNTER-1006', timezone('utc', now()) - interval '23 hours')
on conflict (id) do nothing;

-- 11. 30 Days of Deterministic Simulated Historical Sales & Ingredient Consumption
insert into public.sales_daily_summaries (
  restaurant_id, business_date, total_orders, completed_orders, cancelled_orders,
  gross_sales, tax_total, discount_total, net_sales, average_order_value, is_simulated_demo
)
select
  '10000000-0000-4000-8000-000000000001',
  current_date - g.d,
  24 + ((g.d * 7) % 18),
  23 + ((g.d * 7) % 18),
  (g.d % 3 = 0)::int,
  round((8200 + ((g.d * 530) % 4400))::numeric, 2),
  round(((8200 + ((g.d * 530) % 4400)) * 0.05)::numeric, 2),
  0.00,
  round((8200 + ((g.d * 530) % 4400))::numeric, 2),
  round(((8200 + ((g.d * 530) % 4400)) / (24 + ((g.d * 7) % 18)))::numeric, 2),
  true
from generate_series(1, 30) as g(d)
on conflict (restaurant_id, business_date) do nothing;

insert into public.ingredient_consumption_summaries (
  restaurant_id, ingredient_id, business_date, consumed_qty, wasted_qty, is_simulated_demo
)
select
  '10000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001', -- Paneer
  current_date - g.d,
  400 + ((g.d * 100) % 600),
  20,
  true
from generate_series(1, 30) as g(d)
on conflict (restaurant_id, ingredient_id, business_date) do nothing;
