-- ============================================================================
-- Smart Restaurant Ecosystem — 3D/AR Model Asset Metadata (Migration 00003)
-- Adds explicit 3D enable flag, calibrated physical width, and asset version
-- for Tripo AI GLB/USDZ food models.
-- ============================================================================

alter table public.menu_item_models
  add column if not exists is_3d_enabled boolean not null default false,
  add column if not exists physical_width_m numeric(6, 3) check (physical_width_m is null or physical_width_m > 0),
  add column if not exists asset_version text not null default '1.0.0';

-- Ensure anonymous public read only exposes genuinely verified 3D/AR assets
drop policy if exists "public_read_verified_menu_item_models" on public.menu_item_models;

create policy "public_read_verified_menu_item_models"
  on public.menu_item_models for select
  using (
    verification_status = 'verified'
    and (is_3d_enabled = true or ar_ready = true)
    and (glb_url is not null or gltf_url is not null)
  );
