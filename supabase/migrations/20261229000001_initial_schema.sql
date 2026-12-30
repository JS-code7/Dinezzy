-- ============================================================================
-- Smart Restaurant Ecosystem — Initial Normalized Schema (Milestone 1)
-- Bundals x New LJ Hackathon (30 December 2026)
--
-- Conventions:
--   - UUID primary keys (gen_random_uuid())
--   - Every business entity is scoped to restaurant_id
--   - Monetary values use NUMERIC(12, 2); rates use NUMERIC(6, 3)
--   - All timestamps stored as TIMESTAMPTZ in UTC (display in Asia/Kolkata)
--   - Row Level Security (RLS) enabled on every table
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
create type public.membership_role as enum (
  'owner',
  'admin',
  'manager',
  'kitchen',
  'cashier',
  'waiter'
);

create type public.table_status as enum (
  'available',
  'occupied',
  'reserved',
  'cleaning',
  'inactive'
);

create type public.table_session_status as enum (
  'active',
  'billing',
  'closed',
  'expired'
);

create type public.dietary_type as enum (
  'veg',
  'vegan',
  'non_veg',
  'egg',
  'jain'
);

create type public.model_verification_status as enum (
  'pending',
  'verified',
  'rejected',
  'missing'
);

create type public.order_status as enum (
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'served',
  'completed',
  'cancelled'
);

create type public.kot_status as enum (
  'queued',
  'preparing',
  'ready',
  'served',
  'cancelled'
);

create type public.invoice_status as enum (
  'draft',
  'issued',
  'partially_paid',
  'paid',
  'void'
);

create type public.payment_method as enum (
  'cash',
  'upi',
  'card',
  'online'
);

create type public.payment_status as enum (
  'pending',
  'authorized',
  'captured',
  'failed',
  'refunded'
);

create type public.inventory_unit as enum (
  'g',
  'kg',
  'ml',
  'l',
  'pcs'
);

create type public.stock_movement_type as enum (
  'opening_balance',
  'purchase',
  'sale_deduction',
  'waste',
  'adjustment',
  'return',
  'transfer'
);

create type public.reservation_status as enum (
  'active',
  'consumed',
  'released'
);

create type public.purchase_order_status as enum (
  'draft',
  'ordered',
  'partially_received',
  'received',
  'cancelled'
);

create type public.email_status as enum (
  'pending',
  'sending',
  'sent',
  'failed'
);

create type public.recommendation_status as enum (
  'open',
  'accepted',
  'dismissed',
  'expired'
);

-- ----------------------------------------------------------------------------
-- Utility trigger for updated_at
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Platform & Identity
-- ----------------------------------------------------------------------------
create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  phone text,
  email text,
  address text,
  city text not null default 'Ahmedabad',
  country text not null default 'IN',
  currency text not null default 'INR',
  timezone text not null default 'Asia/Kolkata',
  logo_url text,
  cover_image_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.restaurant_settings (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null unique references public.restaurants(id) on delete cascade,
  gst_rate_percent numeric(6, 3) not null default 5.000,
  service_charge_percent numeric(6, 3) not null default 0.000,
  allow_customer_ordering boolean not null default true,
  require_staff_order_confirmation boolean not null default false,
  auto_generate_kot boolean not null default true,
  invoice_prefix text not null default 'INV',
  kot_prefix text not null default 'KOT',
  order_prefix text not null default 'ORD',
  notification_email text,
  brand_primary_hex text not null default '#6B432E',
  brand_accent_hex text not null default '#D49B54',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text,
  phone text,
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.restaurant_memberships (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role public.membership_role not null,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, profile_id)
);

create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  actor_profile_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  created_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 2. Tables & QR Access
-- ----------------------------------------------------------------------------
create table public.dining_tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  table_code text not null,
  label text not null,
  zone text not null default 'Main Dining',
  capacity integer not null check (capacity > 0 and capacity <= 30),
  status public.table_status not null default 'available',
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, table_code)
);

create table public.table_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  dining_table_id uuid not null references public.dining_tables(id) on delete restrict,
  session_token_hash text not null unique,
  guest_count integer check (guest_count is null or guest_count > 0),
  status public.table_session_status not null default 'active',
  opened_at timestamptz not null default timezone('utc', now()),
  closed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.table_qr_tokens (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  dining_table_id uuid not null references public.dining_tables(id) on delete cascade,
  token_hash text not null unique,
  token_prefix text not null,
  label text,
  is_active boolean not null default true,
  expires_at timestamptz,
  revoked_at timestamptz,
  scan_count integer not null default 0,
  last_scanned_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 3. Menu, Ingredients, Allergens & 3D/AR Models
-- ----------------------------------------------------------------------------
create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  slug text not null,
  description text,
  display_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, slug)
);

create table public.allergens (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  code text not null,
  name text not null,
  description text,
  created_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, code)
);

create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  sku text not null,
  name text not null,
  category text not null default 'General',
  unit public.inventory_unit not null default 'g',
  unit_cost numeric(12, 2) not null default 0.00 check (unit_cost >= 0),
  par_level numeric(12, 3) not null default 0.000 check (par_level >= 0),
  reorder_point numeric(12, 3) not null default 0.000 check (reorder_point >= 0),
  is_perishable boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, sku)
);

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  category_id uuid not null references public.menu_categories(id) on delete restrict,
  name text not null,
  slug text not null,
  short_description text,
  description text,
  price numeric(12, 2) not null check (price >= 0),
  dietary_type public.dietary_type not null default 'veg',
  spice_level smallint not null default 0 check (spice_level >= 0 and spice_level <= 3),
  prep_time_minutes integer not null default 15 check (prep_time_minutes > 0),
  calories integer check (calories is null or calories >= 0),
  image_url text,
  is_featured boolean not null default false,
  is_available boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, slug)
);

create table public.menu_item_allergens (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  allergen_id uuid not null references public.allergens(id) on delete cascade,
  unique (menu_item_id, allergen_id)
);

create table public.menu_item_options (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  name text not null,
  is_required boolean not null default false,
  min_select integer not null default 0 check (min_select >= 0),
  max_select integer not null default 1 check (max_select >= 1),
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.menu_item_option_values (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  option_id uuid not null references public.menu_item_options(id) on delete cascade,
  label text not null,
  price_delta numeric(12, 2) not null default 0.00,
  is_default boolean not null default false,
  is_available boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.menu_item_ingredients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null references public.menu_items(id) on delete cascade,
  ingredient_id uuid references public.ingredients(id) on delete set null,
  display_name text not null,
  is_highlighted boolean not null default false,
  display_order integer not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.menu_item_models (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null unique references public.menu_items(id) on delete cascade,
  glb_url text,
  gltf_url text,
  usdz_url text,
  poster_url text,
  scale_override text not null default '1 1 1',
  camera_orbit text,
  ar_ready boolean not null default false,
  verification_status public.model_verification_status not null default 'missing',
  file_size_bytes bigint check (file_size_bytes is null or file_size_bytes >= 0),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 4. Customers, Orders, Events & KOT
-- ----------------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  full_name text,
  phone text,
  email text,
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  dining_table_id uuid references public.dining_tables(id) on delete set null,
  table_session_id uuid references public.table_sessions(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  order_number text not null,
  tracking_token_hash text not null unique,
  idempotency_key text not null,
  status public.order_status not null default 'pending',
  subtotal numeric(12, 2) not null default 0.00 check (subtotal >= 0),
  discount_total numeric(12, 2) not null default 0.00 check (discount_total >= 0),
  tax_total numeric(12, 2) not null default 0.00 check (tax_total >= 0),
  service_charge_total numeric(12, 2) not null default 0.00 check (service_charge_total >= 0),
  grand_total numeric(12, 2) not null default 0.00 check (grand_total >= 0),
  special_instructions text,
  placed_at timestamptz not null default timezone('utc', now()),
  confirmed_at timestamptz,
  served_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, order_number),
  unique (restaurant_id, idempotency_key)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name_snapshot text not null,
  unit_price_snapshot numeric(12, 2) not null check (unit_price_snapshot >= 0),
  options_unit_total numeric(12, 2) not null default 0.00 check (options_unit_total >= 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  notes text,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.order_item_options (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  option_group_name text not null,
  option_value_label text not null,
  price_delta_snapshot numeric(12, 2) not null default 0.00,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status public.order_status,
  to_status public.order_status not null,
  actor_profile_id uuid references public.profiles(id) on delete set null,
  note text,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.kot_tickets (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  kot_number text not null,
  station text not null default 'Main Kitchen',
  status public.kot_status not null default 'queued',
  priority smallint not null default 0,
  started_at timestamptz,
  ready_at timestamptz,
  served_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, kot_number)
);

create table public.kot_ticket_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  kot_ticket_id uuid not null references public.kot_tickets(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  item_name_snapshot text not null,
  quantity integer not null check (quantity > 0),
  notes text,
  status public.kot_status not null default 'queued',
  updated_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- 5. Billing, Invoices & Payments
-- ----------------------------------------------------------------------------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  table_session_id uuid references public.table_sessions(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  invoice_number text not null,
  status public.invoice_status not null default 'draft',
  subtotal numeric(12, 2) not null default 0.00 check (subtotal >= 0),
  discount_total numeric(12, 2) not null default 0.00 check (discount_total >= 0),
  cgst_total numeric(12, 2) not null default 0.00 check (cgst_total >= 0),
  sgst_total numeric(12, 2) not null default 0.00 check (sgst_total >= 0),
  tax_total numeric(12, 2) not null default 0.00 check (tax_total >= 0),
  service_charge_total numeric(12, 2) not null default 0.00 check (service_charge_total >= 0),
  grand_total numeric(12, 2) not null default 0.00 check (grand_total >= 0),
  amount_paid numeric(12, 2) not null default 0.00 check (amount_paid >= 0),
  issued_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, invoice_number)
);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  order_item_id uuid references public.order_items(id) on delete set null,
  description text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete restrict,
  idempotency_key text not null,
  method public.payment_method not null,
  status public.payment_status not null default 'pending',
  amount numeric(12, 2) not null check (amount > 0),
  reference_number text,
  gateway_provider text,
  gateway_payment_id text,
  recorded_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, idempotency_key)
);

-- ----------------------------------------------------------------------------
-- 6. Recipes, Inventory, Suppliers & Purchase Orders
-- ----------------------------------------------------------------------------
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  menu_item_id uuid not null unique references public.menu_items(id) on delete cascade,
  yield_quantity numeric(10, 3) not null default 1.000 check (yield_quantity > 0),
  prep_notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  quantity_required numeric(12, 3) not null check (quantity_required > 0),
  unit public.inventory_unit not null,
  unique (recipe_id, ingredient_id)
);

create table public.stock_levels (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  on_hand_qty numeric(12, 3) not null default 0.000,
  reserved_qty numeric(12, 3) not null default 0.000 check (reserved_qty >= 0),
  available_qty numeric(12, 3) generated always as (on_hand_qty - reserved_qty) stored,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, ingredient_id)
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  movement_type public.stock_movement_type not null,
  quantity_delta numeric(12, 3) not null check (quantity_delta <> 0),
  balance_after numeric(12, 3),
  unit_cost numeric(12, 2),
  reference_type text,
  reference_id uuid,
  reason text,
  actor_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  quantity numeric(12, 3) not null check (quantity > 0),
  status public.reservation_status not null default 'active',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  name text not null,
  contact_name text,
  phone text,
  email text,
  address text,
  lead_time_days integer not null default 2 check (lead_time_days >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  po_number text not null,
  status public.purchase_order_status not null default 'draft',
  total_amount numeric(12, 2) not null default 0.00 check (total_amount >= 0),
  expected_delivery_date date,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, po_number)
);

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  purchase_order_id uuid not null references public.purchase_orders(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete restrict,
  quantity_ordered numeric(12, 3) not null check (quantity_ordered > 0),
  quantity_received numeric(12, 3) not null default 0.000 check (quantity_received >= 0),
  unit_cost numeric(12, 2) not null check (unit_cost >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0)
);

-- ----------------------------------------------------------------------------
-- 7. Communications, Reports & AI Inventory Insights
-- ----------------------------------------------------------------------------
create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  to_email text not null,
  subject text not null,
  template_name text not null,
  payload jsonb not null default '{}'::jsonb,
  status public.email_status not null default 'pending',
  provider_message_id text,
  attempts integer not null default 0,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  recipient_profile_id uuid references public.profiles(id) on delete cascade,
  title text not null,
  body text not null,
  severity text not null default 'info' check (severity in ('info', 'warning', 'critical', 'success')),
  entity_type text,
  entity_id uuid,
  read_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create table public.sales_daily_summaries (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  business_date date not null,
  total_orders integer not null default 0,
  completed_orders integer not null default 0,
  cancelled_orders integer not null default 0,
  gross_sales numeric(12, 2) not null default 0.00,
  tax_total numeric(12, 2) not null default 0.00,
  discount_total numeric(12, 2) not null default 0.00,
  net_sales numeric(12, 2) not null default 0.00,
  average_order_value numeric(12, 2) not null default 0.00,
  computed_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, business_date)
);

create table public.inventory_forecasts (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  forecast_date date not null,
  horizon_days integer not null default 7 check (horizon_days > 0),
  predicted_consumption numeric(12, 3) not null check (predicted_consumption >= 0),
  confidence_score numeric(4, 3) check (confidence_score is null or (confidence_score >= 0 and confidence_score <= 1)),
  model_version text not null default 'baseline-ewma-v1',
  rationale jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, ingredient_id, forecast_date, horizon_days)
);

create table public.inventory_recommendations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  forecast_id uuid references public.inventory_forecasts(id) on delete set null,
  recommended_qty numeric(12, 3) not null check (recommended_qty > 0),
  urgency text not null default 'medium' check (urgency in ('low', 'medium', 'high', 'critical')),
  reason text not null,
  status public.recommendation_status not null default 'open',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- Indexes
-- ----------------------------------------------------------------------------
create index idx_memberships_profile on public.restaurant_memberships(profile_id, is_active);
create index idx_audit_logs_restaurant_created on public.audit_logs(restaurant_id, created_at desc);
create index idx_dining_tables_restaurant on public.dining_tables(restaurant_id, status);
create index idx_table_sessions_table_status on public.table_sessions(dining_table_id, status);
create index idx_qr_tokens_table_active on public.table_qr_tokens(dining_table_id, is_active);
create index idx_menu_items_restaurant_cat on public.menu_items(restaurant_id, category_id, is_available);
create index idx_orders_restaurant_status on public.orders(restaurant_id, status, placed_at desc);
create index idx_orders_table_session on public.orders(table_session_id);
create index idx_order_items_order on public.order_items(order_id);
create index idx_order_events_order on public.order_events(order_id, created_at asc);
create index idx_kot_tickets_restaurant_status on public.kot_tickets(restaurant_id, status, created_at asc);
create index idx_invoices_restaurant_status on public.invoices(restaurant_id, status, created_at desc);
create index idx_payments_invoice on public.payments(invoice_id, status);
create index idx_stock_movements_ingredient on public.stock_movements(restaurant_id, ingredient_id, created_at desc);
create index idx_stock_reservations_order on public.stock_reservations(order_id, status);
create index idx_email_outbox_status on public.email_outbox(status, created_at asc);
create index idx_notifications_restaurant_unread on public.notifications(restaurant_id, read_at) where read_at is null;
create index idx_forecasts_restaurant_date on public.inventory_forecasts(restaurant_id, forecast_date desc);
create index idx_recommendations_restaurant_status on public.inventory_recommendations(restaurant_id, status);

-- ----------------------------------------------------------------------------
-- updated_at triggers
-- ----------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'restaurants', 'restaurant_settings', 'profiles', 'restaurant_memberships',
    'dining_tables', 'table_sessions', 'menu_categories', 'ingredients',
    'menu_items', 'menu_item_options', 'menu_item_option_values',
    'menu_item_models', 'customers', 'orders', 'kot_tickets', 'invoices',
    'payments', 'recipes', 'stock_levels', 'stock_reservations', 'suppliers',
    'purchase_orders', 'email_outbox', 'inventory_recommendations'
  ]
  loop
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();',
      tbl, tbl
    );
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- RLS Helper Functions
-- ----------------------------------------------------------------------------
create or replace function public.is_restaurant_member(target_restaurant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurant_memberships rm
    where rm.restaurant_id = target_restaurant_id
      and rm.profile_id = auth.uid()
      and rm.is_active = true
  );
$$;

create or replace function public.has_restaurant_role(
  target_restaurant_id uuid,
  allowed_roles public.membership_role[]
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.restaurant_memberships rm
    where rm.restaurant_id = target_restaurant_id
      and rm.profile_id = auth.uid()
      and rm.is_active = true
      and rm.role = any(allowed_roles)
  );
$$;

-- ----------------------------------------------------------------------------
-- Enable RLS on all tables
-- ----------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'restaurants', 'restaurant_settings', 'profiles', 'restaurant_memberships',
    'audit_logs', 'dining_tables', 'table_sessions', 'table_qr_tokens',
    'menu_categories', 'allergens', 'ingredients', 'menu_items',
    'menu_item_allergens', 'menu_item_options', 'menu_item_option_values',
    'menu_item_ingredients', 'menu_item_models', 'customers', 'orders',
    'order_items', 'order_item_options', 'order_events', 'kot_tickets',
    'kot_ticket_items', 'invoices', 'invoice_items', 'payments', 'recipes',
    'recipe_ingredients', 'stock_levels', 'stock_movements', 'stock_reservations',
    'suppliers', 'purchase_orders', 'purchase_order_items', 'email_outbox',
    'notifications', 'sales_daily_summaries', 'inventory_forecasts',
    'inventory_recommendations'
  ]
  loop
    execute format('alter table public.%I enable row level security;', tbl);
  end loop;
end $$;

-- Public catalog read policies (non-sensitive active data only)
create policy "public_read_active_restaurants"
  on public.restaurants for select
  using (is_active = true);

create policy "public_read_active_categories"
  on public.menu_categories for select
  using (is_active = true);

create policy "public_read_available_menu_items"
  on public.menu_items for select
  using (is_available = true);

create policy "public_read_menu_item_options"
  on public.menu_item_options for select
  using (true);

create policy "public_read_menu_item_option_values"
  on public.menu_item_option_values for select
  using (is_available = true);

create policy "public_read_allergens"
  on public.allergens for select
  using (true);

create policy "public_read_menu_item_allergens"
  on public.menu_item_allergens for select
  using (true);

create policy "public_read_menu_item_ingredients"
  on public.menu_item_ingredients for select
  using (true);

create policy "public_read_verified_menu_item_models"
  on public.menu_item_models for select
  using (verification_status = 'verified' and ar_ready = true);

-- Profiles: users read/update their own profile
create policy "profiles_select_self"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_update_self"
  on public.profiles for update
  using (auth.uid() = id);

-- Staff read policies scoped by restaurant membership
create policy "members_read_memberships"
  on public.restaurant_memberships for select
  using (profile_id = auth.uid() or public.has_restaurant_role(restaurant_id, array['owner','admin']::public.membership_role[]));

create policy "members_read_settings"
  on public.restaurant_settings for select
  using (public.is_restaurant_member(restaurant_id));

create policy "admins_manage_settings"
  on public.restaurant_settings for all
  using (public.has_restaurant_role(restaurant_id, array['owner','admin']::public.membership_role[]));

create policy "members_read_audit_logs"
  on public.audit_logs for select
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "members_read_tables"
  on public.dining_tables for select
  using (public.is_restaurant_member(restaurant_id));

create policy "staff_manage_tables"
  on public.dining_tables for all
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager','waiter']::public.membership_role[]));

create policy "members_read_sessions"
  on public.table_sessions for select
  using (public.is_restaurant_member(restaurant_id));

create policy "managers_manage_qr_tokens"
  on public.table_qr_tokens for all
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "members_read_orders"
  on public.orders for select
  using (public.is_restaurant_member(restaurant_id));

create policy "members_read_order_items"
  on public.order_items for select
  using (public.is_restaurant_member(restaurant_id));

create policy "members_read_order_item_options"
  on public.order_item_options for select
  using (public.is_restaurant_member(restaurant_id));

create policy "members_read_order_events"
  on public.order_events for select
  using (public.is_restaurant_member(restaurant_id));

create policy "kitchen_read_kots"
  on public.kot_tickets for select
  using (public.is_restaurant_member(restaurant_id));

create policy "kitchen_update_kots"
  on public.kot_tickets for update
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager','kitchen']::public.membership_role[]));

create policy "kitchen_read_kot_items"
  on public.kot_ticket_items for select
  using (public.is_restaurant_member(restaurant_id));

create policy "kitchen_update_kot_items"
  on public.kot_ticket_items for update
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager','kitchen']::public.membership_role[]));

create policy "billing_read_invoices"
  on public.invoices for select
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager','cashier']::public.membership_role[]));

create policy "billing_read_invoice_items"
  on public.invoice_items for select
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager','cashier']::public.membership_role[]));

create policy "billing_read_payments"
  on public.payments for select
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager','cashier']::public.membership_role[]));

create policy "inventory_members_read"
  on public.ingredients for select
  using (public.is_restaurant_member(restaurant_id));

create policy "inventory_managers_manage"
  on public.ingredients for all
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "stock_levels_read"
  on public.stock_levels for select
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager','kitchen']::public.membership_role[]));

create policy "stock_movements_read"
  on public.stock_movements for select
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "recipes_read"
  on public.recipes for select
  using (public.is_restaurant_member(restaurant_id));

create policy "recipe_ingredients_read"
  on public.recipe_ingredients for select
  using (public.is_restaurant_member(restaurant_id));

create policy "suppliers_manage"
  on public.suppliers for all
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "po_manage"
  on public.purchase_orders for all
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "po_items_manage"
  on public.purchase_order_items for all
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "reports_read"
  on public.sales_daily_summaries for select
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager','cashier']::public.membership_role[]));

create policy "forecasts_read"
  on public.inventory_forecasts for select
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "recommendations_manage"
  on public.inventory_recommendations for all
  using (public.has_restaurant_role(restaurant_id, array['owner','admin','manager']::public.membership_role[]));

create policy "notifications_read_self_or_restaurant"
  on public.notifications for select
  using (
    public.is_restaurant_member(restaurant_id)
    and (recipient_profile_id is null or recipient_profile_id = auth.uid())
  );
