# Database Schema — Smart Restaurant Ecosystem

All entities live in the PostgreSQL `public` schema inside Supabase. Every business entity is scoped by `restaurant_id` (referencing `restaurants.id`), uses UUID primary keys (`gen_random_uuid()`), stores money as `NUMERIC(12, 2)` (rates as `NUMERIC(6, 3)`), and records timestamps as `TIMESTAMPTZ` in UTC (displayed in `Asia/Kolkata`).

Initial migration: [`supabase/migrations/20261229000001_initial_schema.sql`](../supabase/migrations/20261229000001_initial_schema.sql)

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    restaurants ||--|| restaurant_settings : configures
    restaurants ||--o{ restaurant_memberships : grants
    profiles ||--o{ restaurant_memberships : holds
    restaurants ||--o{ dining_tables : owns
    dining_tables ||--o{ table_sessions : hosts
    dining_tables ||--o{ table_qr_tokens : authenticates

    restaurants ||--o{ menu_categories : defines
    menu_categories ||--o{ menu_items : contains
    menu_items ||--o{ menu_item_options : customizes
    menu_item_options ||--o{ menu_item_option_values : lists
    menu_items ||--o{ menu_item_models : visualizes
    menu_items ||--o{ menu_item_ingredients : uses
    ingredients ||--o{ menu_item_ingredients : linked_to
    allergens ||--o{ menu_item_allergens : tags
    menu_items ||--o{ menu_item_allergens : warns

    restaurants ||--o{ customers : serves
    table_sessions ||--o{ orders : places
    customers ||--o{ orders : submits
    orders ||--o{ order_items : includes
    order_items ||--o{ order_item_options : selects
    orders ||--o{ order_events : logs
    orders ||--o{ kot_tickets : dispatches
    kot_tickets ||--o{ kot_ticket_items : prepares

    orders ||--o{ invoices : bills
    invoices ||--o{ invoice_items : itemizes
    invoices ||--o{ payments : settles

    menu_items ||--o| recipes : defines
    recipes ||--o{ recipe_ingredients : requires
    ingredients ||--o{ recipe_ingredients : consumed_by
    ingredients ||--|| stock_levels : tracks
    ingredients ||--o{ stock_movements : audits
    ingredients ||--o{ stock_reservations : holds

    suppliers ||--o{ purchase_orders : fulfills
    purchase_orders ||--o{ purchase_order_items : orders
    ingredients ||--o{ purchase_order_items : replenishes

    restaurants ||--o{ sales_daily_summaries : summarizes
    ingredients ||--o{ inventory_forecasts : predicts
    ingredients ||--o{ inventory_recommendations : advises
```

## 2. Table Catalog (39 Core Entities + `menu_item_allergens` Join)

### Platform & Identity
1. `restaurants` — Tenant root (`slug`, `name`, `currency`, `timezone`, `is_active`).
2. `restaurant_settings` — Tax/GST %, service charge %, branding palette overrides, contact & email settings.
3. `profiles` — Mirrors `auth.users(id)` with display name, phone, avatar.
4. `restaurant_memberships` — Maps `profile_id` ↔ `restaurant_id` with role (`owner`, `admin`, `manager`, `kitchen`, `cashier`, `waiter`).
5. `audit_logs` — Immutable security & operational log (`actor_id`, `action`, `entity_type`, `entity_id`, `metadata`).

### Tables & QR Access
6. `dining_tables` — Physical table code, label, capacity, zone, active status.
7. `table_sessions` — Active or closed dining session anchored to a table.
8. `table_qr_tokens` — Cryptographically random `token_hash` / `token_prefix`, revocation, expiry, scan count.

### Menu & 3D/AR
9. `menu_categories` — Ordered categories per restaurant.
10. `menu_items` — Dish metadata, base price (`NUMERIC(12,2)`), veg/dietary tags, prep time, availability, image URL.
11. `menu_item_options` — Option groups (single/multi select, required, min/max).
12. `menu_item_option_values` — Selectable options with `price_delta` (`NUMERIC(12,2)`).
13. `menu_item_ingredients` — Customer-facing ingredient breakdown & garnish flags.
14. `menu_item_models` — Verified 3D/AR assets (`glb_url`, `gltf_url`, `usdz_url`, `poster_url`, `ar_ready`, `verification_status`).
15. `allergens` — Standardized allergen catalog (Dairy, Nuts, Gluten, Shellfish, Soy, etc.).
16. `menu_item_allergens` — Join table linking `menu_items` and `allergens`.

### Ordering & Kitchen
17. `customers` — Optional diner profile (name, phone, email) scoped to restaurant.
18. `orders` — Order number, `tracking_token`, `idempotency_key` (unique per restaurant), server-calculated monetary totals, lifecycle status.
19. `order_items` — Snapshotted item name, quantity, unit price, options total, line total, notes.
20. `order_item_options` — Snapshotted option selections & deltas at order time.
21. `order_events` — Append-only timeline of order state changes.
22. `kot_tickets` — Kitchen Order Ticket per station/order (`queued`, `preparing`, `ready`, `served`, `cancelled`).
23. `kot_ticket_items` — Per-item kitchen preparation status.

### Billing & Payments
24. `invoices` — Sequential invoice number, subtotal, tax breakdown (CGST/SGST/tax total), service charge, discount, grand total, status.
25. `invoice_items` — Immutable billed line items.
26. `payments` — Payment records (`cash`, `upi`, `card`, `online`), `idempotency_key`, gateway/reference ID, `status`, `recorded_by`. Never fabricated.

### Inventory, Recipes & Procurement
27. `ingredients` — Master ingredients with base unit (`g`, `kg`, `ml`, `l`, `pcs`), par level, reorder point, unit cost.
28. `recipes` — Bill of materials linked 1:1 with `menu_items` (yield quantity, prep notes).
29. `recipe_ingredients` — Quantity of each ingredient consumed per recipe yield.
30. `stock_levels` — Current `on_hand_qty`, `reserved_qty`, generated/computed availability per restaurant + ingredient.
31. `stock_movements` — Immutable ledger (`purchase`, `sale_deduction`, `waste`, `adjustment`, `return`, `transfer`).
32. `stock_reservations` — Temporary inventory holds linked to active orders prior to completion/deduction.
33. `suppliers` — Vendor master records.
34. `purchase_orders` — Purchase order header with status workflow.
35. `purchase_order_items` — Line items, ordered/received qty, unit cost.

### Communications, Analytics & AI Insights
36. `email_outbox` — Reliable outbox queue for Resend emails (`pending`, `sent`, `failed`, retry count).
37. `notifications` — In-app staff/admin alerts (low stock, new order, payment recorded).
38. `sales_daily_summaries` — Aggregated daily KPIs per restaurant (IST business date).
39. `inventory_forecasts` — Predicted ingredient consumption over horizon windows with confidence score and model version.
40. `inventory_recommendations` — Actionable reorder/prep suggestions tied to forecast records and dismissal/acceptance state.

## 3. Row Level Security Strategy

- RLS is **enabled** on every table.
- Helper SQL functions:
  - `public.is_restaurant_member(target_restaurant_id uuid)`
  - `public.has_restaurant_role(target_restaurant_id uuid, allowed_roles public.membership_role[])`
- Anonymous public users cannot query tenant business tables directly unless explicitly permitted for published catalog views (e.g., active `restaurants`, `menu_categories`, `menu_items`, `menu_item_options`, `menu_item_option_values`, `menu_item_models` where `ar_ready`/`active`, `allergens`).
- Orders, KOTs, payments, invoices, stock movements, and audit logs are strictly gated by authenticated membership roles on the client, with customer order creation and tracking routed exclusively through server-side validated Route Handlers / Server Actions.
