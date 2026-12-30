import 'server-only';

import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { calculateOrderTotals } from '@/services/pricing';
import { calculateRecipeRequirements, type RecipeDefinition } from '@/services/recipe-inventory';
import { buildIngredientForecast, type DailyConsumptionPoint } from '@/services/inventory-forecasting';
import { canReleaseReservationOnCancel, canTransitionKotStatus, canTransitionOrderStatus } from '@/services/order-state-machine';
import { hashToken, generateSecureQrToken } from '@/services/qr-token';
import { paiseToNumericString, toPaise } from '@/lib/format';
import { inspectLocalTripoModels } from '@/lib/model-assets';
import type { InventoryUnit, KotStatus, OrderStatus } from '@/types';

/**
 * Clearly labeled LOCAL DEMO FALLBACK store ("The Garden Table").
 * Activates ONLY when Supabase credentials (.env.local) are NOT configured.
 * Every API response using this store includes `dataSource: 'demo_local'`.
 * Never fabricates online gateway payments or missing 3D/AR model assets.
 */

export interface DemoStoreState {
  restaurant: {
    id: string;
    slug: string;
    name: string;
    description: string;
    city: string;
    currency: string;
    timezone: string;
    logo_url: string;
    cover_image_url: string;
  };
  settings: {
    gst_rate_percent: string;
    service_charge_percent: string;
    allow_customer_ordering: boolean;
    require_staff_order_confirmation: boolean;
    auto_generate_kot: boolean;
    invoice_prefix: string;
    kot_prefix: string;
    order_prefix: string;
    notification_email: string;
  };
  tables: Array<{
    id: string;
    table_code: string;
    label: string;
    zone: string;
    capacity: number;
    status: string;
    is_active: boolean;
    pos_x: number;
    pos_y: number;
    merged_into_table_id: string | null;
  }>;
  qrTokens: Array<{
    id: string;
    dining_table_id: string;
    token_prefix: string;
    label: string;
    is_active: boolean;
    scan_count: number;
    last_scanned_at: string | null;
    created_at: string;
  }>;
  categories: Array<{ id: string; name: string; slug: string; description: string; display_order: number }>;
  allergens: Array<{ id: string; code: string; name: string; description: string }>;
  items: Array<{
    id: string;
    category_id: string;
    name: string;
    slug: string;
    short_description: string;
    description: string;
    price: string;
    dietary_type: string;
    spice_level: number;
    prep_time_minutes: number;
    calories: number | null;
    image_url: string | null;
    is_featured: boolean;
    is_available: boolean;
    display_order: number;
  }>;
  options: Array<{ id: string; menu_item_id: string; name: string; is_required: boolean; min_select: number; max_select: number; display_order: number }>;
  optionValues: Array<{ id: string; option_id: string; label: string; price_delta: string; is_default: boolean; is_available: boolean; display_order: number }>;
  itemAllergens: Array<{ menu_item_id: string; allergen_id: string }>;
  itemIngredients: Array<{ menu_item_id: string; display_name: string; is_highlighted: boolean; display_order: number }>;
  ingredients: Array<{
    id: string;
    sku: string;
    name: string;
    category: string;
    unit: InventoryUnit;
    unit_cost: string;
    par_level: string;
    reorder_point: string;
    is_perishable: boolean;
    expiry_date: string | null;
    on_hand_qty: number;
    reserved_qty: number;
  }>;
  recipes: Map<string, RecipeDefinition>;
  movements: Array<{
    id: string;
    ingredient_id: string;
    movement_type: string;
    quantity_delta: string;
    reason: string;
    created_at: string;
  }>;
  reservations: Array<{
    order_id: string;
    ingredient_id: string;
    quantity: number;
    status: 'active' | 'consumed' | 'released';
  }>;
  customers: Array<{ id: string; full_name: string | null; email: string | null; phone: string | null; created_at: string }>;
  orders: Array<{
    id: string;
    order_number: string;
    dining_table_id: string | null;
    customer_id: string | null;
    tracking_token_hash: string;
    raw_tracking_token_demo?: string;
    idempotency_key: string;
    status: OrderStatus;
    payment_status: string;
    subtotal: string;
    tax_total: string;
    service_charge_total: string;
    grand_total: string;
    special_instructions: string | null;
    cancellation_reason: string | null;
    customer_name: string | null;
    customer_email: string | null;
    placed_at: string;
    items: Array<{
      id: string;
      menu_item_id: string;
      item_name_snapshot: string;
      quantity: number;
      unit_price_snapshot: string;
      options_unit_total: string;
      line_total: string;
      notes: string | null;
    }>;
    events: Array<{ id: string; from_status: string | null; to_status: string; note: string; created_at: string }>;
  }>;
  kots: Array<{
    id: string;
    order_id: string;
    kot_number: string;
    station: string;
    status: KotStatus;
    created_at: string;
  }>;
  invoices: Array<{
    id: string;
    order_id: string | null;
    invoice_number: string;
    status: string;
    subtotal: string;
    cgst_total: string;
    sgst_total: string;
    grand_total: string;
    amount_paid: string;
    issued_at: string;
  }>;
  payments: Array<{
    id: string;
    invoice_id: string;
    idempotency_key: string;
    method: string;
    status: string;
    amount: string;
    reference_number: string | null;
    created_at: string;
  }>;
  emailOutbox: Array<{
    id: string;
    to_email: string;
    subject: string;
    status: string;
    last_error: string | null;
    created_at: string;
  }>;
  dailySalesHistory: Array<{ date: string; revenue: number; orders: number }>;
  paneerConsumptionHistory: DailyConsumptionPoint[];
}

const RESTAURANT_ID = '10000000-0000-4000-8000-000000000001';

function createSeededDemoStore(): DemoStoreState {
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();

  const tables = [
    { id: '20000000-0000-4000-8000-000000000001', table_code: 'T-01', label: 'Table 1', zone: 'Garden Patio', capacity: 4, status: 'occupied', is_active: true, pos_x: 0, pos_y: 0, merged_into_table_id: null },
    { id: '20000000-0000-4000-8000-000000000002', table_code: 'T-02', label: 'Table 2', zone: 'Garden Patio', capacity: 2, status: 'occupied', is_active: true, pos_x: 1, pos_y: 0, merged_into_table_id: null },
    { id: '20000000-0000-4000-8000-000000000003', table_code: 'T-03', label: 'Table 3', zone: 'Main Dining', capacity: 4, status: 'occupied', is_active: true, pos_x: 2, pos_y: 0, merged_into_table_id: null },
    { id: '20000000-0000-4000-8000-000000000004', table_code: 'T-04', label: 'Table 4', zone: 'Main Dining', capacity: 6, status: 'available', is_active: true, pos_x: 3, pos_y: 0, merged_into_table_id: null },
    { id: '20000000-0000-4000-8000-000000000005', table_code: 'T-05', label: 'Table 5', zone: 'Window', capacity: 4, status: 'reserved', is_active: true, pos_x: 0, pos_y: 1, merged_into_table_id: null },
    { id: '20000000-0000-4000-8000-000000000006', table_code: 'T-06', label: 'Table 6', zone: 'Window', capacity: 2, status: 'available', is_active: true, pos_x: 1, pos_y: 1, merged_into_table_id: null },
    { id: '20000000-0000-4000-8000-000000000007', table_code: 'T-07', label: 'Table 7', zone: 'Private Alcove', capacity: 4, status: 'cleaning', is_active: true, pos_x: 2, pos_y: 1, merged_into_table_id: null },
    { id: '20000000-0000-4000-8000-000000000008', table_code: 'T-08', label: 'Table 8', zone: 'Courtyard', capacity: 8, status: 'available', is_active: true, pos_x: 3, pos_y: 1, merged_into_table_id: null },
  ];

  const categories = [
    { id: '40000000-0000-4000-8000-000000000001', name: 'Starters', slug: 'starters', description: 'Crisp & grilled small plates.', display_order: 1 },
    { id: '40000000-0000-4000-8000-000000000002', name: 'Indian Main Course', slug: 'indian-main-course', description: 'Slow-simmered curries & fragrant biryanis.', display_order: 2 },
    { id: '40000000-0000-4000-8000-000000000003', name: 'Italian', slug: 'italian', description: 'Wood-fired pizzas & artisan pastas.', display_order: 3 },
    { id: '40000000-0000-4000-8000-000000000004', name: 'Chinese', slug: 'chinese', description: 'Wok-tossed Indo-Chinese favorites.', display_order: 4 },
    { id: '40000000-0000-4000-8000-000000000005', name: 'Desserts', slug: 'desserts', description: 'Warm sweets & chilled classics.', display_order: 5 },
    { id: '40000000-0000-4000-8000-000000000006', name: 'Beverages', slug: 'beverages', description: 'Coolers, shakes, and house coffee.', display_order: 6 },
    { id: '40000000-0000-4000-8000-000000000007', name: 'Chef Specials', slug: 'chef-specials', description: 'Seasonal signatures from our kitchen.', display_order: 7 },
  ];

  const allergens = [
    { id: '30000000-0000-4000-8000-000000000001', code: 'dairy', name: 'Dairy', description: 'Milk, butter, cream, yogurt, paneer, or cheese.' },
    { id: '30000000-0000-4000-8000-000000000002', code: 'gluten', name: 'Gluten', description: 'Wheat flour, pasta, or bread.' },
    { id: '30000000-0000-4000-8000-000000000003', code: 'nuts', name: 'Tree Nuts', description: 'Cashews, almonds, or pistachios.' },
    { id: '30000000-0000-4000-8000-000000000004', code: 'soy', name: 'Soy', description: 'Soy sauce or soy seasoning.' },
  ];

  const items: DemoStoreState['items'] = [
    { id: '50000000-0000-4000-8000-000000000001', category_id: '40000000-0000-4000-8000-000000000001', name: 'Paneer Tikka', slug: 'paneer-tikka', short_description: 'Charcoal-grilled malai paneer skewers.', description: 'Marinated paneer roasted with capsicum, onion, yogurt, and tikka spice mix.', price: '240.00', dietary_type: 'veg', spice_level: 2, prep_time_minutes: 16, calories: 420, image_url: '/images/dishes/paneer-tikka.png', is_featured: true, is_available: true, display_order: 1 },
    { id: '50000000-0000-4000-8000-000000000002', category_id: '40000000-0000-4000-8000-000000000001', name: 'Veg Spring Rolls', slug: 'veg-spring-rolls', short_description: 'Crispy golden rolls with seasoned vegetables.', description: 'Hand-rolled pastry stuffed with crunchy cabbage, carrot, and capsicum.', price: '190.00', dietary_type: 'veg', spice_level: 1, prep_time_minutes: 12, calories: 310, image_url: '/images/dishes/avocado-chaat.png', is_featured: false, is_available: true, display_order: 2 },
    { id: '50000000-0000-4000-8000-000000000003', category_id: '40000000-0000-4000-8000-000000000001', name: 'Crispy Corn', slug: 'crispy-corn', short_description: 'Tossed sweet corn with cracked pepper & herbs.', description: 'Crisp fried sweet corn kernels tossed with onion, capsicum, and chili flakes.', price: '180.00', dietary_type: 'vegan', spice_level: 1, prep_time_minutes: 10, calories: 280, image_url: '/images/dishes/burrata.png', is_featured: false, is_available: true, display_order: 3 },
    { id: '50000000-0000-4000-8000-000000000004', category_id: '40000000-0000-4000-8000-000000000001', name: 'Chicken Tikka', slug: 'chicken-tikka', short_description: 'Smoky tandoor-roasted spiced chicken bites.', description: 'Boneless chicken marinated in hung curd, ginger-garlic paste, and tikka spices.', price: '280.00', dietary_type: 'non_veg', spice_level: 2, prep_time_minutes: 18, calories: 390, image_url: '/images/dishes/chilli-prawns.png', is_featured: true, is_available: true, display_order: 4 },
    { id: '50000000-0000-4000-8000-000000000005', category_id: '40000000-0000-4000-8000-000000000002', name: 'Paneer Butter Masala', slug: 'paneer-butter-masala', short_description: 'Velvety tomato-butter gravy with soft paneer.', description: 'Simmered tomato makhani gravy enriched with butter and fresh cream.', price: '290.00', dietary_type: 'veg', spice_level: 1, prep_time_minutes: 18, calories: 480, image_url: '/images/dishes/butter-chicken.png', is_featured: true, is_available: true, display_order: 1 },
    { id: '50000000-0000-4000-8000-000000000006', category_id: '40000000-0000-4000-8000-000000000002', name: 'Dal Makhani', slug: 'dal-makhani', short_description: 'Slow-simmered black lentils finished with cream.', description: 'Overnight cooked black lentils tempered with butter, tomato, and ginger-garlic.', price: '240.00', dietary_type: 'veg', spice_level: 1, prep_time_minutes: 20, calories: 430, image_url: '/images/dishes/dal-makhani.png', is_featured: true, is_available: true, display_order: 2 },
    { id: '50000000-0000-4000-8000-000000000007', category_id: '40000000-0000-4000-8000-000000000002', name: 'Veg Biryani', slug: 'veg-biryani', short_description: 'Fragrant dum-cooked basmati with garden veg.', description: 'Layered aged basmati rice with spiced vegetables, mint, and caramelized onion.', price: '250.00', dietary_type: 'veg', spice_level: 2, prep_time_minutes: 22, calories: 510, image_url: '/images/dishes/mushroom-risotto.png', is_featured: false, is_available: true, display_order: 3 },
    { id: '50000000-0000-4000-8000-000000000008', category_id: '40000000-0000-4000-8000-000000000002', name: 'Chicken Biryani', slug: 'chicken-biryani', short_description: 'Classic sealed-pot basmati biryani.', description: 'Slow-cooked marinated chicken layered with saffron basmati and yogurt.', price: '320.00', dietary_type: 'non_veg', spice_level: 2, prep_time_minutes: 25, calories: 610, image_url: '/images/dishes/lamb-biryani.png', is_featured: true, is_available: true, display_order: 4 },
    { id: '50000000-0000-4000-8000-000000000009', category_id: '40000000-0000-4000-8000-000000000003', name: 'Margherita Pizza', slug: 'margherita-pizza', short_description: 'Classic tomato, fresh mozzarella & basil.', description: 'Hand-stretched wheat dough topped with pizza sauce, mozzarella, and fresh basil.', price: '299.00', dietary_type: 'veg', spice_level: 0, prep_time_minutes: 14, calories: 680, image_url: null, is_featured: true, is_available: true, display_order: 1 },
    { id: '50000000-0000-4000-8000-000000000010', category_id: '40000000-0000-4000-8000-000000000003', name: 'Alfredo Pasta', slug: 'alfredo-pasta', short_description: 'Creamy garlic-parmesan sauce over penne.', description: 'Al dente pasta tossed in butter, cream, milk, and herbs.', price: '279.00', dietary_type: 'veg', spice_level: 0, prep_time_minutes: 15, calories: 560, image_url: null, is_featured: false, is_available: true, display_order: 2 },
    { id: '50000000-0000-4000-8000-000000000011', category_id: '40000000-0000-4000-8000-000000000003', name: 'Arrabbiata Pasta', slug: 'arrabbiata-pasta', short_description: 'Spicy roasted tomato & basil penne.', description: 'Tangy tomato sauce simmered with chili, garlic, and fresh basil.', price: '269.00', dietary_type: 'vegan', spice_level: 2, prep_time_minutes: 15, calories: 470, image_url: null, is_featured: false, is_available: true, display_order: 3 },
    { id: '50000000-0000-4000-8000-000000000012', category_id: '40000000-0000-4000-8000-000000000004', name: 'Veg Hakka Noodles', slug: 'veg-hakka-noodles', short_description: 'High-flame wok noodles with crisp veggies.', description: 'Stir-fried noodles with capsicum, onion, cabbage, and aromatic seasoning.', price: '220.00', dietary_type: 'veg', spice_level: 1, prep_time_minutes: 14, calories: 420, image_url: '/images/dishes/hakka-noodles.png', is_featured: false, is_available: true, display_order: 1 },
    { id: '50000000-0000-4000-8000-000000000013', category_id: '40000000-0000-4000-8000-000000000005', name: 'Brownie with Vanilla Ice Cream', slug: 'brownie-vanilla-ice-cream', short_description: 'Warm chocolate brownie & chilled vanilla scoop.', description: 'Rich wheat-flour cocoa brownie served warm with milk-based vanilla ice cream.', price: '180.00', dietary_type: 'veg', spice_level: 0, prep_time_minutes: 10, calories: 540, image_url: '/images/dishes/tiramisu.png', is_featured: true, is_available: true, display_order: 1 },
    { id: '50000000-0000-4000-8000-000000000014', category_id: '40000000-0000-4000-8000-000000000005', name: 'Gulab Jamun', slug: 'gulab-jamun', short_description: 'Warm khoya dumplings in cardamom syrup.', description: 'Soft milk-solid dumplings steeped gently in warm sugar syrup.', price: '120.00', dietary_type: 'veg', spice_level: 0, prep_time_minutes: 8, calories: 320, image_url: '/images/dishes/pistachio-kulfi.png', is_featured: false, is_available: true, display_order: 2 },
    { id: '50000000-0000-4000-8000-000000000015', category_id: '40000000-0000-4000-8000-000000000006', name: 'Fresh Lime Soda', slug: 'fresh-lime-soda', short_description: 'Sparkling sweet-or-salted citrus refresher.', description: 'Freshly squeezed lime with chilled soda and sugar syrup.', price: '90.00', dietary_type: 'vegan', spice_level: 0, prep_time_minutes: 4, calories: 85, image_url: null, is_featured: false, is_available: true, display_order: 1 },
    { id: '50000000-0000-4000-8000-000000000016', category_id: '40000000-0000-4000-8000-000000000006', name: 'Cold Coffee', slug: 'cold-coffee', short_description: 'Whipped iced espresso with chilled milk.', description: 'Rich coffee blended with chilled milk and sugar until frothy.', price: '150.00', dietary_type: 'veg', spice_level: 0, prep_time_minutes: 5, calories: 210, image_url: '/images/dishes/masala-chai.png', is_featured: true, is_available: true, display_order: 2 },
    { id: '50000000-0000-4000-8000-000000000017', category_id: '40000000-0000-4000-8000-000000000006', name: 'Mango Shake', slug: 'mango-shake', short_description: 'Thick seasonal mango & chilled milk blend.', description: 'Creamy mango pulp blended smooth with chilled milk.', price: '160.00', dietary_type: 'veg', spice_level: 0, prep_time_minutes: 5, calories: 260, image_url: '/images/dishes/mango-lassi.png', is_featured: false, is_available: true, display_order: 3 },
    { id: '50000000-0000-4000-8000-000000000018', category_id: '40000000-0000-4000-8000-000000000006', name: 'Masala Chaas', slug: 'masala-chaas', short_description: 'Spiced cooling buttermilk.', description: 'Traditional yogurt buttermilk with roasted cumin and herbs.', price: '70.00', dietary_type: 'veg', spice_level: 0, prep_time_minutes: 3, calories: 70, image_url: null, is_featured: false, is_available: true, display_order: 4 },
  ];

  const options = [
    { id: '51000000-0000-4000-8000-000000000001', menu_item_id: '50000000-0000-4000-8000-000000000001', name: 'Portion Size', is_required: true, min_select: 1, max_select: 1, display_order: 1 },
    { id: '51000000-0000-4000-8000-000000000002', menu_item_id: '50000000-0000-4000-8000-000000000001', name: 'Spice Preference', is_required: false, min_select: 0, max_select: 1, display_order: 2 },
  ];

  const optionValues = [
    { id: '52000000-0000-4000-8000-000000000001', option_id: '51000000-0000-4000-8000-000000000001', label: 'Regular (6 pcs)', price_delta: '0.00', is_default: true, is_available: true, display_order: 1 },
    { id: '52000000-0000-4000-8000-000000000002', option_id: '51000000-0000-4000-8000-000000000001', label: 'Large Sharing (10 pcs)', price_delta: '120.00', is_default: false, is_available: true, display_order: 2 },
    { id: '52000000-0000-4000-8000-000000000003', option_id: '51000000-0000-4000-8000-000000000002', label: 'Medium', price_delta: '0.00', is_default: true, is_available: true, display_order: 1 },
    { id: '52000000-0000-4000-8000-000000000004', option_id: '51000000-0000-4000-8000-000000000002', label: 'Extra Smoky & Spicy', price_delta: '0.00', is_default: false, is_available: true, display_order: 2 },
  ];

  const dairy = '30000000-0000-4000-8000-000000000001';
  const gluten = '30000000-0000-4000-8000-000000000002';
  const itemAllergens = [
    { menu_item_id: '50000000-0000-4000-8000-000000000001', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000002', allergen_id: gluten },
    { menu_item_id: '50000000-0000-4000-8000-000000000004', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000005', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000006', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000008', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000009', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000009', allergen_id: gluten },
    { menu_item_id: '50000000-0000-4000-8000-000000000010', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000010', allergen_id: gluten },
    { menu_item_id: '50000000-0000-4000-8000-000000000011', allergen_id: gluten },
    { menu_item_id: '50000000-0000-4000-8000-000000000012', allergen_id: gluten },
    { menu_item_id: '50000000-0000-4000-8000-000000000013', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000013', allergen_id: gluten },
    { menu_item_id: '50000000-0000-4000-8000-000000000014', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000016', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000017', allergen_id: dairy },
    { menu_item_id: '50000000-0000-4000-8000-000000000018', allergen_id: dairy },
  ];

  const itemIngredients = [
    { menu_item_id: '50000000-0000-4000-8000-000000000001', display_name: 'Paneer (200g)', is_highlighted: true, display_order: 1 },
    { menu_item_id: '50000000-0000-4000-8000-000000000001', display_name: 'Capsicum (50g)', is_highlighted: false, display_order: 2 },
    { menu_item_id: '50000000-0000-4000-8000-000000000001', display_name: 'Onion (40g)', is_highlighted: false, display_order: 3 },
    { menu_item_id: '50000000-0000-4000-8000-000000000001', display_name: 'Yogurt (30g)', is_highlighted: true, display_order: 4 },
    { menu_item_id: '50000000-0000-4000-8000-000000000009', display_name: 'Wheat flour (180g)', is_highlighted: false, display_order: 1 },
    { menu_item_id: '50000000-0000-4000-8000-000000000009', display_name: 'Mozzarella (120g)', is_highlighted: true, display_order: 2 },
    { menu_item_id: '50000000-0000-4000-8000-000000000009', display_name: 'Pizza sauce (70g)', is_highlighted: false, display_order: 3 },
    { menu_item_id: '50000000-0000-4000-8000-000000000009', display_name: 'Fresh basil (10g)', is_highlighted: true, display_order: 4 },
    { menu_item_id: '50000000-0000-4000-8000-000000000013', display_name: 'Wheat flour (65g)', is_highlighted: false, display_order: 1 },
    { menu_item_id: '50000000-0000-4000-8000-000000000013', display_name: 'Sugar (40g)', is_highlighted: false, display_order: 2 },
    { menu_item_id: '50000000-0000-4000-8000-000000000013', display_name: 'Vanilla Ice Cream (Milk)', is_highlighted: true, display_order: 3 },
  ];

  const ingredients: DemoStoreState['ingredients'] = [
    { id: '60000000-0000-4000-8000-000000000001', sku: 'GT-PANEER', name: 'Paneer', category: 'Dairy', unit: 'g', unit_cost: '0.42', par_level: '5000', reorder_point: '1500', is_perishable: true, expiry_date: null, on_hand_qty: 1250, reserved_qty: 200 },
    { id: '60000000-0000-4000-8000-000000000002', sku: 'GT-CAPSICUM', name: 'Capsicum', category: 'Produce', unit: 'g', unit_cost: '0.12', par_level: '2000', reorder_point: '600', is_perishable: true, expiry_date: null, on_hand_qty: 1400, reserved_qty: 50 },
    { id: '60000000-0000-4000-8000-000000000003', sku: 'GT-ONION', name: 'Onion', category: 'Produce', unit: 'g', unit_cost: '0.05', par_level: '5000', reorder_point: '1200', is_perishable: true, expiry_date: null, on_hand_qty: 3800, reserved_qty: 40 },
    { id: '60000000-0000-4000-8000-000000000004', sku: 'GT-YOGURT', name: 'Yogurt', category: 'Dairy', unit: 'g', unit_cost: '0.16', par_level: '2500', reorder_point: '750', is_perishable: true, expiry_date: null, on_hand_qty: 900, reserved_qty: 30 },
    { id: '60000000-0000-4000-8000-000000000005', sku: 'GT-GGPASTE', name: 'Ginger garlic paste', category: 'Spices', unit: 'g', unit_cost: '0.20', par_level: '1500', reorder_point: '400', is_perishable: true, expiry_date: null, on_hand_qty: 820, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000006', sku: 'GT-TIKKAMIX', name: 'Tikka spice mix', category: 'Spices', unit: 'g', unit_cost: '0.65', par_level: '1000', reorder_point: '250', is_perishable: false, expiry_date: null, on_hand_qty: 640, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000007', sku: 'GT-TOMATO', name: 'Tomato', category: 'Produce', unit: 'g', unit_cost: '0.07', par_level: '5000', reorder_point: '1500', is_perishable: true, expiry_date: null, on_hand_qty: 3400, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000008', sku: 'GT-BUTTER', name: 'Butter', category: 'Dairy', unit: 'g', unit_cost: '0.55', par_level: '2500', reorder_point: '700', is_perishable: true, expiry_date: null, on_hand_qty: 1650, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000009', sku: 'GT-CREAM', name: 'Cream', category: 'Dairy', unit: 'ml', unit_cost: '0.28', par_level: '3000', reorder_point: '800', is_perishable: true, expiry_date: null, on_hand_qty: 1800, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000010', sku: 'GT-LENTILS', name: 'Black lentils', category: 'Grains', unit: 'g', unit_cost: '0.18', par_level: '6000', reorder_point: '1500', is_perishable: false, expiry_date: null, on_hand_qty: 4200, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000011', sku: 'GT-BASMATI', name: 'Basmati rice', category: 'Grains', unit: 'g', unit_cost: '0.14', par_level: '12000', reorder_point: '3000', is_perishable: false, expiry_date: null, on_hand_qty: 8900, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000012', sku: 'GT-FLOUR', name: 'Wheat flour', category: 'Bakery', unit: 'g', unit_cost: '0.06', par_level: '10000', reorder_point: '2500', is_perishable: false, expiry_date: null, on_hand_qty: 7100, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000013', sku: 'GT-MOZZ', name: 'Mozzarella', category: 'Dairy', unit: 'g', unit_cost: '0.52', par_level: '3500', reorder_point: '1000', is_perishable: true, expiry_date: null, on_hand_qty: 820, reserved_qty: 120 },
    { id: '60000000-0000-4000-8000-000000000014', sku: 'GT-PIZZASAUCE', name: 'Pizza sauce', category: 'Condiments', unit: 'g', unit_cost: '0.19', par_level: '3000', reorder_point: '800', is_perishable: true, expiry_date: null, on_hand_qty: 2100, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000015', sku: 'GT-PASTA', name: 'Pasta', category: 'Grains', unit: 'g', unit_cost: '0.16', par_level: '5000', reorder_point: '1200', is_perishable: false, expiry_date: null, on_hand_qty: 3600, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000016', sku: 'GT-BASIL', name: 'Fresh basil', category: 'Herbs', unit: 'g', unit_cost: '0.90', par_level: '400', reorder_point: '150', is_perishable: true, expiry_date: null, on_hand_qty: 110, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000017', sku: 'GT-MILK', name: 'Milk', category: 'Dairy', unit: 'ml', unit_cost: '0.07', par_level: '8000', reorder_point: '2000', is_perishable: true, expiry_date: null, on_hand_qty: 5400, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000018', sku: 'GT-COFFEE', name: 'Coffee', category: 'Beverages', unit: 'g', unit_cost: '1.20', par_level: '1000', reorder_point: '250', is_perishable: false, expiry_date: null, on_hand_qty: 680, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000019', sku: 'GT-SUGAR', name: 'Sugar', category: 'Pantry', unit: 'g', unit_cost: '0.05', par_level: '5000', reorder_point: '1200', is_perishable: false, expiry_date: null, on_hand_qty: 3800, reserved_qty: 0 },
    { id: '60000000-0000-4000-8000-000000000020', sku: 'GT-OIL', name: 'Cooking oil', category: 'Pantry', unit: 'ml', unit_cost: '0.14', par_level: '10000', reorder_point: '2500', is_perishable: false, expiry_date: null, on_hand_qty: 7600, reserved_qty: 0 },
  ];

  const recipes = new Map<string, RecipeDefinition>([
    [
      '50000000-0000-4000-8000-000000000001',
      {
        menuItemId: '50000000-0000-4000-8000-000000000001',
        yieldQuantity: 1,
        components: [
          { ingredientId: '60000000-0000-4000-8000-000000000001', ingredientName: 'Paneer', quantityRequired: 200, unit: 'g' },
          { ingredientId: '60000000-0000-4000-8000-000000000002', ingredientName: 'Capsicum', quantityRequired: 50, unit: 'g' },
          { ingredientId: '60000000-0000-4000-8000-000000000003', ingredientName: 'Onion', quantityRequired: 40, unit: 'g' },
          { ingredientId: '60000000-0000-4000-8000-000000000004', ingredientName: 'Yogurt', quantityRequired: 30, unit: 'g' },
        ],
      },
    ],
    [
      '50000000-0000-4000-8000-000000000009',
      {
        menuItemId: '50000000-0000-4000-8000-000000000009',
        yieldQuantity: 1,
        components: [
          { ingredientId: '60000000-0000-4000-8000-000000000012', ingredientName: 'Wheat flour', quantityRequired: 180, unit: 'g' },
          { ingredientId: '60000000-0000-4000-8000-000000000013', ingredientName: 'Mozzarella', quantityRequired: 120, unit: 'g' },
          { ingredientId: '60000000-0000-4000-8000-000000000014', ingredientName: 'Pizza sauce', quantityRequired: 70, unit: 'g' },
          { ingredientId: '60000000-0000-4000-8000-000000000016', ingredientName: 'Fresh basil', quantityRequired: 10, unit: 'g' },
        ],
      },
    ],
  ]);

  const dailySalesHistory = Array.from({ length: 14 }, (_, idx) => {
    const d = new Date(now - (14 - idx) * 86400 * 1000);
    return {
      date: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
      orders: 22 + ((idx * 5) % 16),
      revenue: 8200 + ((idx * 730) % 4200),
    };
  });

  const paneerConsumptionHistory: DailyConsumptionPoint[] = Array.from({ length: 14 }, (_, idx) => {
    const d = new Date(now - (14 - idx) * 86400 * 1000);
    return {
      date: d.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
      dayOfWeek: d.getDay(),
      quantity: 500 + ((idx * 120) % 500),
    };
  });

  return {
    restaurant: {
      id: RESTAURANT_ID,
      slug: 'the-garden-table',
      name: 'The Garden Table',
      description: 'Warm, contemporary garden bistro in Ahmedabad (Local Demo Preview).',
      city: 'Ahmedabad',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      logo_url: '/images/restaurant-logo.png',
      cover_image_url: '/images/restaurant-cover.png',
    },
    settings: {
      gst_rate_percent: '5.000',
      service_charge_percent: '0.000',
      allow_customer_ordering: true,
      require_staff_order_confirmation: false,
      auto_generate_kot: true,
      invoice_prefix: 'INV-GT',
      kot_prefix: 'KOT-GT',
      order_prefix: 'ORD-GT',
      notification_email: 'alerts@gardentable.demo',
    },
    tables,
    qrTokens: tables.map((t, i) => ({
      id: `21000000-0000-4000-8000-00000000000${i + 1}`,
      dining_table_id: t.id,
      token_prefix: `gt-${t.table_code.toLowerCase()}`,
      label: `Demo QR — ${t.label}`,
      is_active: true,
      scan_count: 3 + i,
      last_scanned_at: iso(-i * 1800000),
      created_at: iso(-86400000 * 2),
    })),
    categories,
    allergens,
    items,
    options,
    optionValues,
    itemAllergens,
    itemIngredients,
    ingredients,
    recipes,
    movements: [
      { id: crypto.randomUUID(), ingredient_id: '60000000-0000-4000-8000-000000000001', movement_type: 'opening_balance', quantity_delta: '1250', reason: 'Demo opening balance (Paneer)', created_at: iso(-86400000) },
      { id: crypto.randomUUID(), ingredient_id: '60000000-0000-4000-8000-000000000013', movement_type: 'opening_balance', quantity_delta: '820', reason: 'Demo opening balance (Mozzarella)', created_at: iso(-86400000) },
    ],
    reservations: [
      { order_id: '81000000-0000-4000-8000-000000000001', ingredient_id: '60000000-0000-4000-8000-000000000001', quantity: 200, status: 'active' },
      { order_id: '81000000-0000-4000-8000-000000000002', ingredient_id: '60000000-0000-4000-8000-000000000013', quantity: 120, status: 'active' },
    ],
    customers: [
      { id: 'c1', full_name: 'Aarav Patel (Demo)', email: 'aarav@demo.example', phone: '+91-98250-00001', created_at: iso(-7200000) },
      { id: 'c2', full_name: 'Diya Shah (Demo)', email: 'diya@demo.example', phone: '+91-98250-00002', created_at: iso(-3600000) },
    ],
    orders: [
      {
        id: '81000000-0000-4000-8000-000000000001',
        order_number: 'ORD-GT-1001',
        dining_table_id: '20000000-0000-4000-8000-000000000001',
        customer_id: 'c1',
        tracking_token_hash: hashToken('gt-track-1'),
        idempotency_key: 'gt-idem-1001',
        status: 'confirmed',
        payment_status: 'unpaid',
        subtotal: '240.00',
        tax_total: '12.00',
        service_charge_total: '0.00',
        grand_total: '252.00',
        special_instructions: 'Medium spice',
        cancellation_reason: null,
        customer_name: 'Aarav Patel (Demo)',
        customer_email: 'aarav@demo.example',
        placed_at: iso(-900000),
        items: [{ id: 'oi1', menu_item_id: '50000000-0000-4000-8000-000000000001', item_name_snapshot: 'Paneer Tikka', quantity: 1, unit_price_snapshot: '240.00', options_unit_total: '0.00', line_total: '240.00', notes: null }],
        events: [{ id: 'e1', from_status: null, to_status: 'confirmed', note: 'Demo order placed via QR menu', created_at: iso(-900000) }],
      },
      {
        id: '81000000-0000-4000-8000-000000000002',
        order_number: 'ORD-GT-1002',
        dining_table_id: '20000000-0000-4000-8000-000000000002',
        customer_id: 'c2',
        tracking_token_hash: hashToken('gt-track-2'),
        idempotency_key: 'gt-idem-1002',
        status: 'preparing',
        payment_status: 'unpaid',
        subtotal: '299.00',
        tax_total: '14.95',
        service_charge_total: '0.00',
        grand_total: '313.95',
        special_instructions: null,
        cancellation_reason: null,
        customer_name: 'Diya Shah (Demo)',
        customer_email: 'diya@demo.example',
        placed_at: iso(-600000),
        items: [{ id: 'oi2', menu_item_id: '50000000-0000-4000-8000-000000000009', item_name_snapshot: 'Margherita Pizza', quantity: 1, unit_price_snapshot: '299.00', options_unit_total: '0.00', line_total: '299.00', notes: null }],
        events: [{ id: 'e2', from_status: 'confirmed', to_status: 'preparing', note: 'Oven started preparation', created_at: iso(-420000) }],
      },
      {
        id: '81000000-0000-4000-8000-000000000003',
        order_number: 'ORD-GT-1003',
        dining_table_id: '20000000-0000-4000-8000-000000000003',
        customer_id: null,
        tracking_token_hash: hashToken('gt-track-3'),
        idempotency_key: 'gt-idem-1003',
        status: 'ready',
        payment_status: 'unpaid',
        subtotal: '530.00',
        tax_total: '26.50',
        service_charge_total: '0.00',
        grand_total: '556.50',
        special_instructions: null,
        cancellation_reason: null,
        customer_name: 'Demo Guest C',
        customer_email: null,
        placed_at: iso(-1200000),
        items: [
          { id: 'oi3', menu_item_id: '50000000-0000-4000-8000-000000000005', item_name_snapshot: 'Paneer Butter Masala', quantity: 1, unit_price_snapshot: '290.00', options_unit_total: '0.00', line_total: '290.00', notes: null },
          { id: 'oi4', menu_item_id: '50000000-0000-4000-8000-000000000006', item_name_snapshot: 'Dal Makhani', quantity: 1, unit_price_snapshot: '240.00', options_unit_total: '0.00', line_total: '240.00', notes: null },
        ],
        events: [{ id: 'e3', from_status: 'preparing', to_status: 'ready', note: 'Ready at pass', created_at: iso(-180000) }],
      },
      {
        id: '81000000-0000-4000-8000-000000000004',
        order_number: 'ORD-GT-1004',
        dining_table_id: '20000000-0000-4000-8000-000000000004',
        customer_id: null,
        tracking_token_hash: hashToken('gt-track-4'),
        idempotency_key: 'gt-idem-1004',
        status: 'served',
        payment_status: 'unpaid',
        subtotal: '470.00',
        tax_total: '23.50',
        service_charge_total: '0.00',
        grand_total: '493.50',
        special_instructions: null,
        cancellation_reason: null,
        customer_name: 'Demo Guest D',
        customer_email: null,
        placed_at: iso(-2400000),
        items: [
          { id: 'oi5', menu_item_id: '50000000-0000-4000-8000-000000000008', item_name_snapshot: 'Chicken Biryani', quantity: 1, unit_price_snapshot: '320.00', options_unit_total: '0.00', line_total: '320.00', notes: null },
          { id: 'oi6', menu_item_id: '50000000-0000-4000-8000-000000000016', item_name_snapshot: 'Cold Coffee', quantity: 1, unit_price_snapshot: '150.00', options_unit_total: '0.00', line_total: '150.00', notes: null },
        ],
        events: [{ id: 'e4', from_status: 'ready', to_status: 'served', note: 'Served at table', created_at: iso(-900000) }],
      },
      {
        id: '81000000-0000-4000-8000-000000000005',
        order_number: 'ORD-GT-1005',
        dining_table_id: '20000000-0000-4000-8000-000000000006',
        customer_id: null,
        tracking_token_hash: hashToken('gt-track-5'),
        idempotency_key: 'gt-idem-1005',
        status: 'completed',
        payment_status: 'paid',
        subtotal: '300.00',
        tax_total: '15.00',
        service_charge_total: '0.00',
        grand_total: '315.00',
        special_instructions: null,
        cancellation_reason: null,
        customer_name: 'Demo Guest E',
        customer_email: null,
        placed_at: iso(-7200000),
        items: [{ id: 'oi7', menu_item_id: '50000000-0000-4000-8000-000000000016', item_name_snapshot: 'Cold Coffee', quantity: 2, unit_price_snapshot: '150.00', options_unit_total: '0.00', line_total: '300.00', notes: null }],
        events: [{ id: 'e5', from_status: 'served', to_status: 'completed', note: 'Paid cash at counter', created_at: iso(-3600000) }],
      },
    ],
    kots: [
      { id: '83000000-0000-4000-8000-000000000001', order_id: '81000000-0000-4000-8000-000000000001', kot_number: 'KOT-GT-1001', station: 'Tandoor', status: 'queued', created_at: iso(-900000) },
      { id: '83000000-0000-4000-8000-000000000002', order_id: '81000000-0000-4000-8000-000000000002', kot_number: 'KOT-GT-1002', station: 'Oven', status: 'preparing', created_at: iso(-600000) },
      { id: '83000000-0000-4000-8000-000000000003', order_id: '81000000-0000-4000-8000-000000000003', kot_number: 'KOT-GT-1003', station: 'Main Kitchen', status: 'ready', created_at: iso(-1200000) },
    ],
    invoices: [
      { id: '90000000-0000-4000-8000-000000000004', order_id: '81000000-0000-4000-8000-000000000004', invoice_number: 'INV-GT-1004', status: 'issued', subtotal: '470.00', cgst_total: '11.75', sgst_total: '11.75', grand_total: '493.50', amount_paid: '0.00', issued_at: iso(-1200000) },
      { id: '90000000-0000-4000-8000-000000000005', order_id: '81000000-0000-4000-8000-000000000005', invoice_number: 'INV-GT-1005', status: 'paid', subtotal: '300.00', cgst_total: '7.50', sgst_total: '7.50', grand_total: '315.00', amount_paid: '315.00', issued_at: iso(-7200000) },
      { id: '90000000-0000-4000-8000-000000000006', order_id: null, invoice_number: 'INV-GT-1006', status: 'paid', subtotal: '540.00', cgst_total: '13.50', sgst_total: '13.50', grand_total: '567.00', amount_paid: '567.00', issued_at: iso(-86400000) },
    ],
    payments: [
      { id: '91000000-0000-4000-8000-000000000005', invoice_id: '90000000-0000-4000-8000-000000000005', idempotency_key: 'gt-pay-1005', method: 'cash', status: 'captured', amount: '315.00', reference_number: 'DEMO-CASH-1005', created_at: iso(-3600000) },
      { id: '91000000-0000-4000-8000-000000000006', invoice_id: '90000000-0000-4000-8000-000000000006', idempotency_key: 'gt-pay-1006', method: 'upi', status: 'captured', amount: '567.00', reference_number: 'DEMO-UPI-1006', created_at: iso(-82800000) },
    ],
    emailOutbox: [],
    dailySalesHistory,
    paneerConsumptionHistory,
  };
}

const g = globalThis as typeof globalThis & { __sreDemoStore?: DemoStoreState };

export function getDemoStore(): DemoStoreState {
  if (!g.__sreDemoStore) {
    g.__sreDemoStore = createSeededDemoStore();
  }
  return g.__sreDemoStore;
}

export function getDemoMenuPayload(slug: string) {
  const s = getDemoStore();
  const localModels = inspectLocalTripoModels();
  const models = localModels
    .filter((m) => m.existsLocally)
    .map((m) => {
      const item = s.items.find((i) => i.slug === m.menuItemSlug);
      if (!item) return null;
      return {
        menu_item_id: item.id,
        glb_url: m.activeModelUrl,
        gltf_url: null,
        usdz_url: null,
        poster_url: item.image_url,
        scale_override: m.recommendedScale,
        physical_scale: m.recommendedScale,
        physical_width_m: m.recommendedPhysicalWidthM,
        asset_version: m.assetVersion,
        is_3d_enabled: true,
        camera_orbit: null,
        ar_ready: true,
        verification_status: 'verified',
      };
    })
    .filter(Boolean);

  return {
    dataSource: 'demo_local' as const,
    restaurant: { ...s.restaurant, slug },
    settings: {
      gst_rate_percent: s.settings.gst_rate_percent,
      service_charge_percent: s.settings.service_charge_percent,
      allow_customer_ordering: s.settings.allow_customer_ordering,
    },
    categories: s.categories,
    items: s.items,
    options: s.options,
    optionValues: s.optionValues,
    allergens: s.allergens,
    itemAllergens: s.itemAllergens,
    itemIngredients: s.itemIngredients,
    models,
  };
}

export function demoPlaceOrder(input: {
  idempotencyKey: string;
  tableId?: string;
  tableCode?: string;
  specialInstructions?: string;
  customerName?: string;
  customerEmail?: string;
  items: Array<{ menuItemId: string; quantity: number; selectedOptionValueIds: string[]; notes?: string }>;
}) {
  const s = getDemoStore();
  const replay = s.orders.find((o) => o.idempotency_key === input.idempotencyKey);
  if (replay) {
    const rawToken = replay.raw_tracking_token_demo ?? 'gt-track-replay';
    return {
      orderId: replay.id,
      orderNumber: replay.order_number,
      status: replay.status,
      subtotal: replay.subtotal,
      taxTotal: replay.tax_total,
      grandTotal: replay.grand_total,
      paymentStatus: replay.payment_status,
      tableCode: input.tableCode ?? 'T-04',
      trackingToken: rawToken,
      idempotentReplay: true,
      dataSource: 'demo_local' as const,
    };
  }

  const lines = input.items.map((req) => {
    const menuItem = s.items.find((i) => i.id === req.menuItemId);
    if (!menuItem || !menuItem.is_available) {
      throw new Error(`ITEM_UNAVAILABLE: ${req.menuItemId}`);
    }
    const optDeltas = req.selectedOptionValueIds.map((id) => {
      const val = s.optionValues.find((v) => v.id === id);
      return val ? toPaise(val.price_delta) : 0;
    });
    const optUnitPaise = optDeltas.reduce((a, b) => a + b, 0);
    const unitPaise = toPaise(menuItem.price);
    return {
      menuItem,
      req,
      unitPaise,
      optDeltas,
      optUnitPaise,
      lineTotalPaise: (unitPaise + optUnitPaise) * req.quantity,
    };
  });

  const totals = calculateOrderTotals(
    lines.map((l) => ({ unitPricePaise: l.unitPaise, optionDeltasPaise: l.optDeltas, quantity: l.req.quantity })),
    {
      gstRatePercent: Number(s.settings.gst_rate_percent),
      serviceChargePercent: Number(s.settings.service_charge_percent),
    },
  );

  const reqs = calculateRecipeRequirements(
    lines.map((l) => ({ menuItemId: l.menuItem.id, quantity: l.req.quantity })),
    s.recipes,
  );
  for (const r of reqs) {
    const ing = s.ingredients.find((i) => i.id === r.ingredientId);
    if (ing) {
      ing.reserved_qty = Math.round((ing.reserved_qty + r.requiredQty) * 1000) / 1000;
    }
  }

  const orderId = crypto.randomUUID();
  const suffix = orderId.slice(0, 4).toUpperCase();
  const orderNumber = `${s.settings.order_prefix}-${suffix}`;
  const kotNumber = `${s.settings.kot_prefix}-${suffix}`;
  const rawTrackingToken = crypto.randomBytes(20).toString('base64url');
  const nowIso = new Date().toISOString();

  let customerId: string | null = null;
  if (input.customerName || input.customerEmail) {
    customerId = crypto.randomUUID();
    s.customers.unshift({
      id: customerId,
      full_name: input.customerName ?? null,
      email: input.customerEmail ?? null,
      phone: null,
      created_at: nowIso,
    });
  }

  const tableId = input.tableId ?? '20000000-0000-4000-8000-000000000004';
  const tbl = s.tables.find((t) => t.id === tableId);
  if (tbl) tbl.status = 'occupied';

  s.orders.unshift({
    id: orderId,
    order_number: orderNumber,
    dining_table_id: tableId,
    customer_id: customerId,
    tracking_token_hash: hashToken(rawTrackingToken),
    raw_tracking_token_demo: rawTrackingToken,
    idempotency_key: input.idempotencyKey,
    status: 'confirmed',
    payment_status: 'unpaid',
    subtotal: paiseToNumericString(totals.subtotalPaise),
    tax_total: paiseToNumericString(totals.taxPaise),
    service_charge_total: paiseToNumericString(totals.serviceChargePaise),
    grand_total: paiseToNumericString(totals.grandTotalPaise),
    special_instructions: input.specialInstructions ?? null,
    cancellation_reason: null,
    customer_name: input.customerName ?? null,
    customer_email: input.customerEmail ?? null,
    placed_at: nowIso,
    items: lines.map((l) => ({
      id: crypto.randomUUID(),
      menu_item_id: l.menuItem.id,
      item_name_snapshot: l.menuItem.name,
      quantity: l.req.quantity,
      unit_price_snapshot: l.menuItem.price,
      options_unit_total: paiseToNumericString(l.optUnitPaise),
      line_total: paiseToNumericString(l.lineTotalPaise),
      notes: l.req.notes ?? null,
    })),
    events: [{ id: crypto.randomUUID(), from_status: null, to_status: 'confirmed', note: 'Order placed via local demo preview', created_at: nowIso }],
  });

  s.kots.unshift({
    id: crypto.randomUUID(),
    order_id: orderId,
    kot_number: kotNumber,
    station: 'Main Kitchen',
    status: 'queued',
    created_at: nowIso,
  });

  for (const r of reqs) {
    s.reservations.push({ order_id: orderId, ingredient_id: r.ingredientId, quantity: r.requiredQty, status: 'active' });
  }

  if (input.customerEmail) {
    s.emailOutbox.unshift({
      id: crypto.randomUUID(),
      to_email: input.customerEmail,
      subject: `Order Confirmed: ${orderNumber}`,
      status: 'pending',
      last_error: 'Demo mode: RESEND_API_KEY not configured (email preserved in outbox).',
      created_at: nowIso,
    });
  }

  return {
    orderId,
    orderNumber,
    kotNumber,
    status: 'confirmed',
    subtotal: paiseToNumericString(totals.subtotalPaise),
    taxTotal: paiseToNumericString(totals.taxPaise),
    grandTotal: paiseToNumericString(totals.grandTotalPaise),
    paymentStatus: 'unpaid',
    tableCode: tbl?.table_code ?? 'T-04',
    trackingToken: rawTrackingToken,
    idempotentReplay: false,
    dataSource: 'demo_local' as const,
  };
}

export function demoTransitionOrder(orderId: string, toStatus: OrderStatus, reason?: string) {
  const s = getDemoStore();
  const order = s.orders.find((o) => o.id === orderId);
  if (!order) return { error: 'Order not found', status: 404 };
  if (!canTransitionOrderStatus(order.status, toStatus)) {
    return { error: `Cannot transition order from ${order.status} to ${toStatus}.`, status: 422 };
  }
  const from = order.status;
  order.status = toStatus;
  if (toStatus === 'cancelled') order.cancellation_reason = reason ?? 'Cancelled by staff';
  order.events.push({
    id: crypto.randomUUID(),
    from_status: from,
    to_status: toStatus,
    note: reason ?? `Status updated to ${toStatus}`,
    created_at: new Date().toISOString(),
  });

  if (toStatus === 'cancelled' && canReleaseReservationOnCancel(from)) {
    for (const res of s.reservations.filter((r) => r.order_id === orderId && r.status === 'active')) {
      const ing = s.ingredients.find((i) => i.id === res.ingredient_id);
      if (ing) ing.reserved_qty = Math.max(0, ing.reserved_qty - res.quantity);
      res.status = 'released';
    }
  } else if (toStatus === 'ready' || toStatus === 'completed') {
    demoConsumeReservations(orderId);
  }
  return { order };
}

export function demoTransitionKot(kotId: string, toStatus: KotStatus) {
  const s = getDemoStore();
  const kot = s.kots.find((k) => k.id === kotId);
  if (!kot) return { error: 'KOT not found', status: 404 };
  if (!canTransitionKotStatus(kot.status, toStatus)) {
    return { error: `Cannot move KOT from ${kot.status} to ${toStatus}.`, status: 422 };
  }
  kot.status = toStatus;
  const order = s.orders.find((o) => o.id === kot.order_id);
  if (order && ['preparing', 'ready', 'served'].includes(toStatus)) {
    const prev = order.status;
    order.status = toStatus as OrderStatus;
    order.events.push({
      id: crypto.randomUUID(),
      from_status: prev,
      to_status: toStatus,
      note: `Kitchen updated KOT to ${toStatus}`,
      created_at: new Date().toISOString(),
    });
    if (toStatus === 'ready') demoConsumeReservations(order.id);
  }
  return { kot };
}

function demoConsumeReservations(orderId: string) {
  const s = getDemoStore();
  for (const res of s.reservations.filter((r) => r.order_id === orderId && r.status === 'active')) {
    const ing = s.ingredients.find((i) => i.id === res.ingredient_id);
    if (ing) {
      ing.on_hand_qty = Math.max(0, ing.on_hand_qty - res.quantity);
      ing.reserved_qty = Math.max(0, ing.reserved_qty - res.quantity);
      s.movements.unshift({
        id: crypto.randomUUID(),
        ingredient_id: ing.id,
        movement_type: 'sale_deduction',
        quantity_delta: `-${res.quantity}`,
        reason: `Consumed upon kitchen ready (${orderId.slice(0, 8)})`,
        created_at: new Date().toISOString(),
      });
    }
    res.status = 'consumed';
  }
}

export async function demoGenerateQr(diningTableId: string, label?: string) {
  const s = getDemoStore();
  const tbl = s.tables.find((t) => t.id === diningTableId);
  if (!tbl) throw new Error('Table not found');
  for (const tok of s.qrTokens) {
    if (tok.dining_table_id === diningTableId && tok.is_active) tok.is_active = false;
  }
  const { rawToken, tokenPrefix } = generateSecureQrToken();
  const row = {
    id: crypto.randomUUID(),
    dining_table_id: diningTableId,
    token_prefix: tokenPrefix,
    label: label ?? `${tbl.label} QR`,
    is_active: true,
    scan_count: 0,
    last_scanned_at: null,
    created_at: new Date().toISOString(),
  };
  s.qrTokens.unshift(row);
  const qrUrl = `http://127.0.0.1:3000/q/${rawToken}`;
  const qrDataUrl = await QRCode.toDataURL(qrUrl, { width: 300, margin: 2, color: { dark: '#27231F', light: '#FFFCF7' } });
  return { tokenRecord: row, qrUrl, qrDataUrl };
}

export function getDemoAiInsights() {
  const s = getDemoStore();
  const dow = new Date().getDay();
  return s.ingredients.map((ing) =>
    buildIngredientForecast({
      ingredientId: ing.id,
      ingredientName: ing.name,
      unit: ing.unit,
      onHandQty: ing.on_hand_qty,
      reservedQty: ing.reserved_qty,
      reorderPoint: Number(ing.reorder_point),
      parLevel: Number(ing.par_level),
      leadTimeDays: 1,
      history: ing.id === '60000000-0000-4000-8000-000000000001' ? s.paneerConsumptionHistory : [],
      targetStartDayOfWeek: dow,
      dataSourceLabel: ing.id === '60000000-0000-4000-8000-000000000001' ? 'demo_simulation' : 'sparse_history',
    }),
  );
}
