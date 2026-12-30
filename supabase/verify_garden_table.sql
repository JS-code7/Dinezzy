-- ============================================================================
-- Verification Queries — The Garden Table Demo Seed
-- Run after applying migrations 00001..00004 and seed_garden_table_demo.sql
-- ============================================================================

select 'restaurant' as entity, count(*) as count from public.restaurants where slug = 'the-garden-table'
union all select 'dining_tables', count(*) from public.dining_tables where restaurant_id = '10000000-0000-4000-8000-000000000001'
union all select 'menu_categories', count(*) from public.menu_categories where restaurant_id = '10000000-0000-4000-8000-000000000001'
union all select 'menu_items', count(*) from public.menu_items where restaurant_id = '10000000-0000-4000-8000-000000000001'
union all select 'ingredients', count(*) from public.ingredients where restaurant_id = '10000000-0000-4000-8000-000000000001'
union all select 'recipes', count(*) from public.recipes where restaurant_id = '10000000-0000-4000-8000-000000000001'
union all select 'orders', count(*) from public.orders where restaurant_id = '10000000-0000-4000-8000-000000000001'
union all select 'kot_tickets', count(*) from public.kot_tickets where restaurant_id = '10000000-0000-4000-8000-000000000001'
union all select 'invoices', count(*) from public.invoices where restaurant_id = '10000000-0000-4000-8000-000000000001'
union all select 'sales_daily_summaries (demo)', count(*) from public.sales_daily_summaries where restaurant_id = '10000000-0000-4000-8000-000000000001' and is_simulated_demo = true;

-- Confirm low-stock alerts are visible
select i.name, sl.on_hand_qty, sl.reserved_qty, sl.available_qty, i.reorder_point, i.unit
from public.ingredients i
join public.stock_levels sl on sl.ingredient_id = i.id
where i.restaurant_id = '10000000-0000-4000-8000-000000000001'
  and sl.available_qty <= i.reorder_point;

-- Confirm RLS is enabled on every public table
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;
