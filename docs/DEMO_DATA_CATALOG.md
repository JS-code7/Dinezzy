# Demo Data Catalog — The Garden Table

All records in [`supabase/seed_garden_table_demo.sql`](../supabase/seed_garden_table_demo.sql) use **deterministic UUIDs**, are **idempotent** (`ON CONFLICT DO NOTHING` / safe upsert), and are clearly identified as **demonstration data** (never mixed with real restaurant records).

- **Restaurant:** `The Garden Table` (slug: `the-garden-table`, Ahmedabad, Gujarat, `INR`, `Asia/Kolkata`, English)
- **Restaurant UUID:** `10000000-0000-4000-8000-000000000001`
- **Tables (8):** `T-01` (4, Occupied), `T-02` (2, Occupied), `T-03` (4, Occupied), `T-04` (6, Available), `T-05` (4, Reserved), `T-06` (2, Available), `T-07` (4, Cleaning), `T-08` (8, Available)
- **Categories (7):** Starters, Indian Main Course, Italian, Chinese, Desserts, Beverages, Chef Specials
- **Menu Items (18 exact items):** Paneer Tikka (₹240), Veg Spring Rolls (₹190), Crispy Corn (₹180), Chicken Tikka (₹280), Paneer Butter Masala (₹290), Dal Makhani (₹240), Veg Biryani (₹250), Chicken Biryani (₹320), Margherita Pizza (₹299), Alfredo Pasta (₹279), Arrabbiata Pasta (₹269), Veg Hakka Noodles (₹220), Brownie with Vanilla Ice Cream (₹180), Gulab Jamun (₹120), Fresh Lime Soda (₹90), Cold Coffee (₹150), Mango Shake (₹160), Masala Chaas (₹70)
- **Ingredients (20):** Paneer, Capsicum, Onion, Yogurt, Ginger garlic paste, Tikka spice mix, Tomato, Butter, Cream, Black lentils, Basmati rice, Wheat flour, Mozzarella, Pizza sauce, Pasta, Fresh basil, Milk, Coffee, Sugar, Cooking oil — with **Paneer, Mozzarella, and Fresh Basil** deliberately near/below reorder threshold so low-stock alerts are immediately visible.
- **Recipes (9):** Paneer Tikka, Paneer Butter Masala, Dal Makhani, Veg Biryani, Chicken Biryani, Margherita Pizza, Alfredo Pasta, Brownie with Vanilla Ice Cream, Cold Coffee.
- **Linked Orders & KOTs (5):**
  1. `ORD-GT-1001` (`T-01`, `confirmed` / KOT `queued`)
  2. `ORD-GT-1002` (`T-02`, `preparing` / KOT `preparing`)
  3. `ORD-GT-1003` (`T-03`, `ready` / KOT `ready`)
  4. `ORD-GT-1004` (`T-04`, `served` / KOT `served`, invoice `issued`/unpaid)
  5. `ORD-GT-1005` (`T-06`, `completed` / KOT `served`, invoice `paid` via Cash)
- **Billing:** 2 paid invoices (`INV-GT-1005` Cash, `INV-GT-1006` UPI) + 1 pending invoice (`INV-GT-1004` Unpaid). **Zero fake online gateway confirmations.**
- **Historical Data:** 30 days of **simulated demonstration sales** (`sales_daily_summaries`) and **simulated ingredient consumption** (`ingredient_consumption_summaries` with `is_simulated_demo = true`).
