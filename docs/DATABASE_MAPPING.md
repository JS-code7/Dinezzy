# Database Mapping — The Garden Table Demo & Live App

All business tables live in PostgreSQL `public` schema with `restaurant_id` isolation, UUID primary keys, `NUMERIC(12,2)` monetary columns, UTC `TIMESTAMPTZ`, and Row Level Security enabled.

| Domain | Tables | Primary API / RPC | Android / Web View |
| --- | --- | --- | --- |
| Restaurant & Access | `restaurants`, `restaurant_settings`, `profiles`, `restaurant_memberships`, `audit_logs` | `lib/auth.ts`, `GET/PATCH /api/admin/settings` | Admin Login & Settings |
| Tables & QR | `dining_tables`, `table_sessions`, `table_qr_tokens` | `POST /api/public/qr/resolve`, `GET/POST/PATCH /api/admin/tables`, `POST /api/admin/qr-tokens` | Floor Plan, QR Manager, QR Entry |
| Menu & 3D | `menu_categories`, `menu_items`, `menu_item_options`, `menu_item_option_values`, `menu_item_ingredients`, `menu_item_models`, `allergens`, `menu_item_allergens` | `GET /api/public/restaurants/[slug]/menu`, `GET/POST /api/admin/menu/items`, `GET /api/public/models/status` | Menu, Dish Detail, 3D/AR Viewer |
| Ordering & Kitchen | `customers`, `orders`, `order_items`, `order_item_options`, `order_events`, `kot_tickets`, `kot_ticket_items` | `POST /api/public/orders` (`place_order_atomic`), `GET /api/admin/orders`, `GET/PATCH /api/admin/kitchen/kots` | Cart, Checkout, Tracking, Orders, KDS |
| Billing & Payments | `invoices`, `invoice_items`, `payments` | `GET/POST /api/admin/invoices`, `POST /api/admin/payments` (`settle_invoice_payment_atomic`) | Billing & Printable Receipts |
| Inventory & Procurement | `ingredients`, `recipes`, `recipe_ingredients`, `stock_levels`, `stock_movements`, `stock_reservations`, `suppliers`, `purchase_orders`, `purchase_order_items` | `GET/POST /api/admin/inventory/ingredients`, `POST /api/admin/inventory/movements` (`record_stock_movement_atomic`) | Inventory & Stock Ledger |
| Analytics & AI | `sales_daily_summaries`, `ingredient_consumption_summaries` *(added in `20261230000001`)*, `inventory_forecasts`, `inventory_recommendations` | `GET /api/admin/ai-insights`, `GET /api/admin/reports/daily` | AI Insights & Reports |
