-- Table allocation and dining sessions.
-- Customers never touch these tables directly: all reads and writes go through
-- server code using the service role, or through the SECURITY DEFINER functions
-- below. RLS is enabled with no anon/authenticated policies, so the public keys
-- cannot read session tokens or claim tables.

create extension if not exists pgcrypto;

create table if not exists public.restaurants (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null,
  created_at timestamptz not null default now()
);

alter table public.restaurants enable row level security;

create table if not exists public.restaurant_tables (
  id            uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  label         text not null check (char_length(label) between 1 and 12),
  capacity      int  not null check (capacity between 1 and 50),
  zone          text not null check (char_length(zone) between 1 and 40),
  shape         text not null check (shape in ('round', 'square', 'booth')),
  status        text not null default 'available'
                check (status in ('available', 'occupied', 'reserved', 'needs-cleaning', 'out-of-service')),
  qr_enabled    boolean not null default true,
  pos_x         numeric not null default 0,
  pos_y         numeric not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (restaurant_id, label)
);

create index if not exists restaurant_tables_restaurant_status_idx
  on public.restaurant_tables (restaurant_id, status);

create table if not exists public.table_sessions (
  id             uuid primary key default gen_random_uuid(),
  token_hash     text not null unique,
  restaurant_id  uuid not null references public.restaurants (id) on delete cascade,
  table_id       uuid not null references public.restaurant_tables (id) on delete restrict,
  guest_count    int  not null check (guest_count between 1 and 50),
  status         text not null default 'active'
                 check (status in ('active', 'closed', 'merged', 'moved')),
  source         text not null check (source in ('walk-in', 'qr', 'staff')),
  request_id     text,
  merged_into    uuid references public.table_sessions (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  ended_at       timestamptz
);

-- At most one active session per table: the database itself rejects double seating.
create unique index if not exists table_sessions_one_active_per_table
  on public.table_sessions (table_id) where status = 'active';

-- Retried confirmations with the same client nonce resolve to the same session.
create unique index if not exists table_sessions_request_id_idx
  on public.table_sessions (restaurant_id, request_id) where request_id is not null;

create index if not exists table_sessions_restaurant_status_idx
  on public.table_sessions (restaurant_id, status);

alter table public.restaurant_tables enable row level security;
alter table public.table_sessions   enable row level security;

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists restaurant_tables_touch on public.restaurant_tables;
create trigger restaurant_tables_touch before update on public.restaurant_tables
  for each row execute function public.touch_updated_at();

drop trigger if exists table_sessions_touch on public.table_sessions;
create trigger table_sessions_touch before update on public.table_sessions
  for each row execute function public.touch_updated_at();

-- Atomically claims an available table. The row lock (FOR UPDATE) serialises
-- concurrent claims for the same table; the loser sees status <> 'available'.
-- p_token_hash is sha256(token) computed on the server; the raw token is only
-- ever returned to the diner who claimed the table.
create or replace function public.allocate_table(
  p_restaurant_id uuid,
  p_table_id      uuid,
  p_guest_count   int,
  p_source        text,
  p_token_hash    text,
  p_request_id    text
) returns public.table_sessions
language plpgsql
security definer
set search_path = public
as $$
declare
  v_table   public.restaurant_tables;
  v_session public.table_sessions;
begin
  if p_request_id is not null then
    select * into v_session from public.table_sessions
      where restaurant_id = p_restaurant_id and request_id = p_request_id;
    if found then
      return v_session;
    end if;
  end if;

  select * into v_table from public.restaurant_tables
    where id = p_table_id and restaurant_id = p_restaurant_id
    for update;

  if not found then
    raise exception 'table-not-found' using errcode = 'P0002';
  end if;
  if v_table.status <> 'available' or not v_table.qr_enabled then
    raise exception 'table-unavailable' using errcode = 'P0001';
  end if;
  if p_guest_count < 1 or p_guest_count > v_table.capacity then
    raise exception 'capacity' using errcode = 'P0001';
  end if;

  insert into public.table_sessions
    (token_hash, restaurant_id, table_id, guest_count, source, request_id)
  values
    (p_token_hash, p_restaurant_id, p_table_id, p_guest_count, p_source, p_request_id)
  returning * into v_session;

  update public.restaurant_tables set status = 'occupied' where id = p_table_id;

  return v_session;
end $$;

revoke all on function public.allocate_table(uuid, uuid, int, text, text, text) from public, anon, authenticated;
grant execute on function public.allocate_table(uuid, uuid, int, text, text, text) to service_role;
