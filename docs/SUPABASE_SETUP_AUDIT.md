# Supabase Setup Audit — Smart Restaurant Ecosystem & Android App

**Date:** 30 December 2026  
**Workspace:** `c:\Users\Jeet soni\Downloads\MYNU-main`  
**Android Package:** `com.bundals.smartrestaurant` (`android/`)

## 1. Environment & Access Findings (Honest Status)
| Check | Status | Actual Finding |
| --- | --- | --- |
| Hosted Supabase URL / Publishable Key | **Missing** | No `.env`, `.env.local`, or `android/local.properties` present |
| Supabase CLI (`supabase`) | **Not Installed** | `where.exe supabase` returned not found |
| Docker Desktop Engine | **Stopped** | Client `28.3.2` installed, daemon pipe unreachable (`docker_engine` not running) |
| Android Studio Project Structure | **WebView Wrapper** | `android/` contains `MainActivity.java` + `assets/offline/index.html` built via `android/build-apk.ps1` (no Kotlin/Compose `:app` Gradle module exists in this workspace) |
| Android SDK & JBR | **Available** | `android-34/36/37.0`, build-tools `34.0.0–38.0.0-rc2`, Android Studio JBR |

## 2. Security Compliance
- **No service-role key, DB password, or management token** is embedded in Android code, assets, or APK.
- Created `android/local.properties.example` containing **public client placeholder names only** (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`).
- All 40+ PostgreSQL tables in `supabase/migrations/` have **RLS enabled** and explicit tenant/role policies.
- Customer QR ordering uses server-side atomic RPC (`place_order_atomic`) with SHA-256 token lookup and idempotency.

## 3. Mitigation Strategy Applied
Because neither hosted Supabase credentials nor a running Docker engine are available in this session:
1. Completed the forward migration (`20261230000001_ingredient_consumption_summaries.sql`).
2. Authored a complete, deterministic, idempotent SQL seed (`supabase/seed_garden_table_demo.sql`) for **The Garden Table** plus verification queries (`supabase/verify_garden_table.sql`).
3. Updated the embedded Android offline companion UI (`android/app/src/main/assets/offline/index.html`) with a clearly labeled **DEMO DATA — The Garden Table** fallback so the rebuilt APK immediately renders all 8 tables, 7 categories, 18 dishes, 20 ingredients, low-stock alerts, KOT tickets, invoices, and AI insights — while retaining the **Connect Server** bridge to switch to live Supabase-backed Next.js endpoints once configured.
4. No credentials were invented and no cloud connection is falsely claimed.
