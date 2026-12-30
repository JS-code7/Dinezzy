# System Architecture — Smart Restaurant Ecosystem

## 1. High-Level Architecture

Smart Restaurant Ecosystem is built as a **single modular monolith** on Next.js App Router backed by **Supabase** (PostgreSQL, Auth, Storage, Realtime), **Resend** for transactional emails, and an **Android WebView wrapper** packaged as a downloadable APK.

```mermaid
flowchart TD
    subgraph Clients["Client Layer"]
        CustomerWeb["Customer Mobile Web\n(/q, /r/[slug]/**)"]
        AdminWeb["Admin & KDS Web\n(/admin/**)"]
        AndroidAPK["Android App (APK)\nWebView + AR Scene Viewer"]
    end

    subgraph NextApp["Next.js App Router (Vercel)"]
        AppRoutes["App Routes & Layouts\n(RSC + Client Components)"]
        ServerActions["Server Actions & Route Handlers\n(Zod Validation + RBAC + Idempotency)"]
        DomainServices["Server Domain Services\n(Pricing, KOT, Billing, Inventory, AI Insights)"]
        EmailAdapter["Resend Email Outbox Processor"]
    end

    subgraph Supabase["Supabase Platform"]
        Auth["Supabase Auth (JWT + SSR Cookies)"]
        Postgres["PostgreSQL + RLS + Atomic RPCs\n(39 Normalized Entities)"]
        Storage["Supabase Storage\n(Dish Photos, GLB/GLTF, USDZ, Invoices)"]
        Realtime["Supabase Realtime\n(Orders, KOT, Table Sessions)"]
    end

    CustomerWeb --> AppRoutes
    AdminWeb --> AppRoutes
    AndroidAPK --> AppRoutes

    AppRoutes --> ServerActions
    ServerActions --> DomainServices
    DomainServices --> Postgres
    DomainServices --> Storage
    DomainServices --> EmailAdapter
    ServerActions --> Auth
    Postgres --> Realtime
    Realtime --> CustomerWeb
    Realtime --> AdminWeb
```

## 2. Repository Layout

```text
.
├── app/                     # Next.js App Router pages, layouts, API routes
│   ├── q/[token]/           # Secure QR token resolver
│   ├── r/[restaurantSlug]/  # Customer dining experience
│   ├── admin/               # Staff POS/Admin/KDS experience
│   └── api/                 # Health, QR, order/payment webhooks & endpoints
├── components/              # Shared UI primitives & brand layout components
│   └── ui/                  # shadcn-compatible accessible primitives
├── features/                # Domain-focused UI modules
├── lib/                     # Env config, Supabase clients, formatting, design tokens
│   └── supabase/            # client.ts, server.ts, admin.ts (server-only)
├── services/                # Server-side business logic & transactional services
├── types/                   # Shared TypeScript domain types & DTOs
├── hooks/                   # Client hooks (cart, realtime, etc.)
├── public/                  # Static media, 3D models, downloadable APK
├── supabase/                # config.toml, SQL migrations, seed.sql
├── docs/                    # Architecture, schema, API, workflows, plan
├── tests/                   # Vitest unit/integration & Playwright E2E
├── android/                 # Native Android WebView APK project
├── AGENTS.md                # Persistent security & engineering rules
└── .env.example             # Environment variable placeholders
```

## 3. Data & Security Boundaries

1. **Public QR Entry (`/q/[token]`):** Validates opaque random token against `table_qr_tokens` server-side, creates or attaches an active `table_sessions` row, sets an `HttpOnly`, `SameSite=Lax` signed session cookie, and redirects to `/r/[restaurantSlug]/menu`.
2. **Server-Side Authority:** All monetary totals (item price + option modifiers + taxes + service charge - discounts) are recomputed inside `services/` and verified inside PostgreSQL transaction RPCs.
3. **Tenant Isolation:** Every business row carries `restaurant_id`. Supabase RLS policies verify membership in `restaurant_memberships` for staff access and scoped session tokens for customer actions.
4. **Realtime Synchronization:** Kitchen Display System (`/admin/kitchen`), order board (`/admin/orders`), and customer tracking (`/r/[restaurantSlug]/order/[trackingToken]`) subscribe to filtered Postgres Changes channels.
5. **3D & AR Pipeline:** Dish GLB/GLTF (and optional USDZ for iOS) files live in Supabase Storage or `public/models/`. `model-viewer` only mounts when `menu_item_models` contains a verified active asset. On Android APK, `intent://` / AR Scene Viewer links open natively via Android WebView intent handling.
6. **Transactional Email Outbox:** State transitions enqueue rows in `email_outbox`; a server-side worker sends via Resend and records delivery status, preventing SMTP failures from rolling back orders or invoices.

## 4. Key Architecture Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| App topology | Single Next.js monorepo app | Shared types, DB client, design tokens, and faster hackathon delivery |
| Database | Supabase PostgreSQL with RLS | Strong relational integrity for POS/inventory + built-in Auth, Storage, Realtime |
| Styling | Tailwind CSS v4 + CSS variables | Exact brand palette tokens with rapid component development |
| 3D / AR | Google `<model-viewer>` | Standards-based Web Component supporting GLB/GLTF, WebXR, Scene Viewer, Quick Look |
| Validation | Zod at every boundary | Guarantees runtime type safety across Server Actions and API routes |
| Mobile APK | Native Android Gradle WebView shell | Fast, reproducible local APK build using installed Android SDK without extra runtime bloat; supports camera/AR intents + configurable server URL + offline preview page |
| Money & Time | `NUMERIC(12,2)` & UTC `TIMESTAMPTZ` | Zero floating-point drift; display formatted in `Asia/Kolkata` |
