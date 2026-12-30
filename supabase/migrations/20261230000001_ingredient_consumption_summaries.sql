-- ============================================================================
-- Smart Restaurant Ecosystem — Ingredient Consumption Summaries (Migration 00004)
-- Supports explainable AI stock forecasting & distinguishes simulated demo data
-- from real ledger consumption.
-- ============================================================================

create table if not exists public.ingredient_consumption_summaries (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  ingredient_id uuid not null references public.ingredients(id) on delete cascade,
  business_date date not null,
  consumed_qty numeric(12, 3) not null default 0.000 check (consumed_qty >= 0),
  wasted_qty numeric(12, 3) not null default 0.000 check (wasted_qty >= 0),
  is_simulated_demo boolean not null default false,
  computed_at timestamptz not null default timezone('utc', now()),
  unique (restaurant_id, ingredient_id, business_date)
);

alter table public.sales_daily_summaries
  add column if not exists is_simulated_demo boolean not null default false;

create index if not exists idx_ing_consumption_rest_date
  on public.ingredient_consumption_summaries(restaurant_id, business_date desc);

alter table public.ingredient_consumption_summaries enable row level security;

drop policy if exists "consumption_summaries_read" on public.ingredient_consumption_summaries;
create policy "consumption_summaries_read"
  on public.ingredient_consumption_summaries for select
  using (
    public.has_restaurant_role(
      restaurant_id,
      array['owner', 'admin', 'manager', 'kitchen']::public.membership_role[]
    )
  );
