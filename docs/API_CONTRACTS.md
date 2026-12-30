# API Contracts — Smart Restaurant Ecosystem

All JSON API Route Handlers follow a consistent response envelope:

```ts
export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
}
```

Every endpoint validates inputs with **Zod**, enforces authentication/RBAC (or secure QR/tracking token validation), and never trusts client-supplied prices or `restaurant_id` values.

## 1. System & Distribution

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Liveness & environment readiness summary (never leaks secrets) |
| `GET` | `/downloads/smart-restaurant-ecosystem.apk` | Public | Direct downloadable Android APK artifact |

## 2. Customer Experience Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/q/[token]` | Public QR token | Validates opaque QR token, creates/resumes `table_sessions`, sets `HttpOnly` cookie, redirects to menu |
| `GET` | `/api/public/restaurants/[slug]/menu` | Public | Returns active categories, items, options, allergens, and verified 3D/AR model metadata |
| `POST` | `/api/public/orders` | QR Session Cookie + `Idempotency-Key` | Validates cart with Zod, recalculates all prices/taxes server-side, atomically creates order, order items, events, KOT ticket, and stock reservations |
| `GET` | `/api/public/orders/track/[trackingToken]` | Opaque `trackingToken` | Returns customer-safe live order status timeline (no internal/PII data leakage) |

## 3. Admin & Operations Endpoints (Authenticated + RBAC)

All `/api/admin/*` endpoints require a valid Supabase Auth session and active `restaurant_memberships` record matching required roles.

| Method | Path | Allowed Roles | Purpose |
| --- | --- | --- | --- |
| `GET/POST` | `/api/admin/tables` | `owner, admin, manager, waiter` | List/create dining tables |
| `POST` | `/api/admin/qr-tokens` | `owner, admin, manager` | Generate cryptographically random QR token & return printable QR payload |
| `POST` | `/api/admin/qr-tokens/[id]/revoke` | `owner, admin, manager` | Revoke compromised or retired QR token |
| `GET/POST/PATCH` | `/api/admin/menu/items` | `owner, admin, manager` | Manage dishes, pricing, availability, and 3D model records |
| `GET` | `/api/admin/orders` | `owner, admin, manager, cashier, waiter` | Filterable orders feed |
| `PATCH` | `/api/admin/orders/[id]/status` | `owner, admin, manager, waiter` | Validated order state transition + `order_events` append |
| `GET` | `/api/admin/kitchen/kots` | `owner, admin, manager, kitchen` | Live KOT board data |
| `PATCH` | `/api/admin/kitchen/kots/[id]/status` | `owner, admin, manager, kitchen` | Update KOT/item prep status and broadcast Realtime update |
| `POST` | `/api/admin/invoices` | `owner, admin, manager, cashier` | Atomically generate invoice from order(s) |
| `POST` | `/api/admin/payments` | `owner, admin, manager, cashier` + `Idempotency-Key` | Record verified payment against invoice (cash/UPI/card/verified gateway); never fakes success |
| `GET/POST` | `/api/admin/inventory/ingredients` | `owner, admin, manager` | Manage ingredients & recipes |
| `POST` | `/api/admin/inventory/movements` | `owner, admin, manager` | Append immutable stock movement & update `stock_levels` transactionally |
| `GET` | `/api/admin/ai-insights` | `owner, admin, manager` | Retrieve forecasts & explainable reorder recommendations |
| `GET` | `/api/admin/reports/daily` | `owner, admin, manager, cashier` | Sales daily summary & breakdown (`Asia/Kolkata` business dates) |
| `GET/PATCH` | `/api/admin/settings` | `owner, admin` | Manage restaurant settings, tax rates, and notification preferences |

## 4. Standard Error Codes

- `VALIDATION_ERROR` (400)
- `UNAUTHORIZED` (401)
- `FORBIDDEN` (403)
- `NOT_FOUND` (404)
- `CONFLICT_IDEMPOTENCY` (409)
- `INVALID_STATE_TRANSITION` (422)
- `INSUFFICIENT_STOCK` (409)
- `INTERNAL_ERROR` (500)
