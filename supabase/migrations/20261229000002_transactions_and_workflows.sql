-- ============================================================================
-- Smart Restaurant Ecosystem — Transactional RPCs, Realtime & Extensions
-- Migration 00002
-- ============================================================================

-- Add workflow columns requested across ordering, billing, inventory, and AR
alter table public.orders
  add column if not exists payment_status text not null default 'unpaid'
    check (payment_status in ('unpaid', 'partially_paid', 'paid', 'refunded')),
  add column if not exists cancellation_reason text,
  add column if not exists customer_name text,
  add column if not exists customer_email text;

alter table public.ingredients
  add column if not exists expiry_date date;

alter table public.stock_movements
  add column if not exists expiry_date date;

alter table public.menu_item_models
  add column if not exists physical_scale text not null default '1 1 1';

alter table public.dining_tables
  add column if not exists pos_x integer not null default 0,
  add column if not exists pos_y integer not null default 0,
  add column if not exists merged_into_table_id uuid references public.dining_tables(id) on delete set null;

alter table public.table_sessions
  add column if not exists qr_token_id uuid references public.table_qr_tokens(id) on delete set null,
  add column if not exists expires_at timestamptz;

alter table public.kot_tickets
  add column if not exists accepted_at timestamptz;

-- ----------------------------------------------------------------------------
-- Enable Supabase Realtime publication for live tables (idempotent)
-- ----------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach tbl in array array[
      'orders',
      'order_events',
      'kot_tickets',
      'kot_ticket_items',
      'dining_tables',
      'stock_levels',
      'notifications'
    ]
    loop
      if not exists (
        select 1
        from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = tbl
      ) then
        execute format('alter publication supabase_realtime add table public.%I;', tbl);
      end if;
    end loop;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Atomic Stock Movement Ledger Helper
-- Locks stock_levels row FOR UPDATE to prevent race conditions.
-- ----------------------------------------------------------------------------
create or replace function public.record_stock_movement_atomic(
  p_restaurant_id uuid,
  p_ingredient_id uuid,
  p_movement_type public.stock_movement_type,
  p_quantity_delta numeric(12, 3),
  p_unit_cost numeric(12, 2) default null,
  p_reference_type text default null,
  p_reference_id uuid default null,
  p_reason text default null,
  p_actor_profile_id uuid default null,
  p_expiry_date date default null
)
returns public.stock_movements
language plpgsql
security definer
set search_path = public
as $$
declare
  v_level public.stock_levels;
  v_new_on_hand numeric(12, 3);
  v_movement public.stock_movements;
begin
  if p_quantity_delta = 0 then
    raise exception 'Stock movement delta cannot be zero';
  end if;

  insert into public.stock_levels (restaurant_id, ingredient_id, on_hand_qty, reserved_qty)
  values (p_restaurant_id, p_ingredient_id, 0, 0)
  on conflict (restaurant_id, ingredient_id) do nothing;

  select * into v_level
  from public.stock_levels
  where restaurant_id = p_restaurant_id
    and ingredient_id = p_ingredient_id
  for update;

  v_new_on_hand := v_level.on_hand_qty + p_quantity_delta;
  if v_new_on_hand < 0 then
    raise exception 'INSUFFICIENT_STOCK: ingredient % would drop below zero (on_hand=%, delta=%)',
      p_ingredient_id, v_level.on_hand_qty, p_quantity_delta;
  end if;

  update public.stock_levels
  set on_hand_qty = v_new_on_hand,
      updated_at = timezone('utc', now())
  where id = v_level.id;

  insert into public.stock_movements (
    restaurant_id, ingredient_id, movement_type, quantity_delta,
    balance_after, unit_cost, reference_type, reference_id,
    reason, actor_profile_id, expiry_date
  ) values (
    p_restaurant_id, p_ingredient_id, p_movement_type, p_quantity_delta,
    v_new_on_hand, p_unit_cost, p_reference_type, p_reference_id,
    p_reason, p_actor_profile_id, p_expiry_date
  )
  returning * into v_movement;

  return v_movement;
end;
$$;

-- ----------------------------------------------------------------------------
-- Atomic Recipe Stock Reservation for an Order
-- ----------------------------------------------------------------------------
create or replace function public.reserve_order_stock_atomic(
  p_restaurant_id uuid,
  p_order_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req record;
  v_level public.stock_levels;
begin
  -- Aggregate all ingredient requirements across the order's items via recipes
  for v_req in
    select
      ri.ingredient_id,
      sum((ri.quantity_required / r.yield_quantity) * oi.quantity) as required_qty
    from public.order_items oi
    join public.recipes r
      on r.menu_item_id = oi.menu_item_id
      and r.restaurant_id = p_restaurant_id
    join public.recipe_ingredients ri
      on ri.recipe_id = r.id
      and ri.restaurant_id = p_restaurant_id
    where oi.order_id = p_order_id
      and oi.restaurant_id = p_restaurant_id
    group by ri.ingredient_id
    order by ri.ingredient_id
  loop
    insert into public.stock_levels (restaurant_id, ingredient_id, on_hand_qty, reserved_qty)
    values (p_restaurant_id, v_req.ingredient_id, 0, 0)
    on conflict (restaurant_id, ingredient_id) do nothing;

    select * into v_level
    from public.stock_levels
    where restaurant_id = p_restaurant_id
      and ingredient_id = v_req.ingredient_id
    for update;

    if (v_level.on_hand_qty - v_level.reserved_qty) < v_req.required_qty then
      raise exception 'INSUFFICIENT_STOCK: ingredient % available %, required %',
        v_req.ingredient_id, (v_level.on_hand_qty - v_level.reserved_qty), v_req.required_qty;
    end if;

    -- Idempotent per (order_id, ingredient_id)
    if not exists (
      select 1 from public.stock_reservations
      where order_id = p_order_id
        and ingredient_id = v_req.ingredient_id
        and status = 'active'
    ) then
      update public.stock_levels
      set reserved_qty = reserved_qty + v_req.required_qty,
          updated_at = timezone('utc', now())
      where id = v_level.id;

      insert into public.stock_reservations (
        restaurant_id, order_id, ingredient_id, quantity, status
      ) values (
        p_restaurant_id, p_order_id, v_req.ingredient_id, v_req.required_qty, 'active'
      );
    end if;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Consume active stock reservations into stock_movements (prevents duplicates)
-- ----------------------------------------------------------------------------
create or replace function public.consume_order_reservations_atomic(
  p_restaurant_id uuid,
  p_order_id uuid,
  p_actor_profile_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res record;
  v_level public.stock_levels;
  v_new_on_hand numeric(12, 3);
begin
  for v_res in
    select *
    from public.stock_reservations
    where restaurant_id = p_restaurant_id
      and order_id = p_order_id
      and status = 'active'
    order by ingredient_id
    for update
  loop
    select * into v_level
    from public.stock_levels
    where restaurant_id = p_restaurant_id
      and ingredient_id = v_res.ingredient_id
    for update;

    v_new_on_hand := greatest(0, v_level.on_hand_qty - v_res.quantity);

    update public.stock_levels
    set on_hand_qty = v_new_on_hand,
        reserved_qty = greatest(0, reserved_qty - v_res.quantity),
        updated_at = timezone('utc', now())
    where id = v_level.id;

    insert into public.stock_movements (
      restaurant_id, ingredient_id, movement_type, quantity_delta,
      balance_after, reference_type, reference_id, reason, actor_profile_id
    ) values (
      p_restaurant_id, v_res.ingredient_id, 'sale_deduction', -v_res.quantity,
      v_new_on_hand, 'order', p_order_id, 'Consumed upon order preparation completion',
      p_actor_profile_id
    );

    update public.stock_reservations
    set status = 'consumed',
        updated_at = timezone('utc', now())
    where id = v_res.id;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Release active stock reservations (e.g. cancelled before preparation)
-- ----------------------------------------------------------------------------
create or replace function public.release_order_reservations_atomic(
  p_restaurant_id uuid,
  p_order_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res record;
begin
  for v_res in
    select *
    from public.stock_reservations
    where restaurant_id = p_restaurant_id
      and order_id = p_order_id
      and status = 'active'
    order by ingredient_id
    for update
  loop
    update public.stock_levels
    set reserved_qty = greatest(0, reserved_qty - v_res.quantity),
        updated_at = timezone('utc', now())
    where restaurant_id = p_restaurant_id
      and ingredient_id = v_res.ingredient_id;

    update public.stock_reservations
    set status = 'released',
        updated_at = timezone('utc', now())
    where id = v_res.id;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Atomic Customer Order Placement
-- Recalculates ALL prices/options/taxes on the server, creates order, items,
-- events, KOT, stock reservations, and optional email outbox entry.
-- ----------------------------------------------------------------------------
create or replace function public.place_order_atomic(
  p_restaurant_id uuid,
  p_dining_table_id uuid,
  p_table_session_id uuid,
  p_idempotency_key text,
  p_tracking_token_hash text,
  p_items jsonb,
  p_special_instructions text default null,
  p_customer_name text default null,
  p_customer_email text default null,
  p_reserve_stock boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.orders;
  v_settings public.restaurant_settings;
  v_order public.orders;
  v_kot public.kot_tickets;
  v_customer_id uuid := null;
  v_subtotal numeric(12, 2) := 0;
  v_service_charge numeric(12, 2) := 0;
  v_tax_total numeric(12, 2) := 0;
  v_grand_total numeric(12, 2) := 0;
  v_order_number text;
  v_kot_number text;
  v_item jsonb;
  v_menu_item public.menu_items;
  v_opt_id uuid;
  v_opt_val public.menu_item_option_values;
  v_opt_group public.menu_item_options;
  v_options_unit_total numeric(12, 2);
  v_qty integer;
  v_line_total numeric(12, 2);
  v_order_item_id uuid;
  v_seq text;
  v_initial_status public.order_status;
begin
  -- Idempotency check
  select * into v_existing
  from public.orders
  where restaurant_id = p_restaurant_id
    and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'order_id', v_existing.id,
      'order_number', v_existing.order_number,
      'status', v_existing.status,
      'grand_total', v_existing.grand_total,
      'idempotent_replay', true
    );
  end if;

  -- Load restaurant settings
  select * into v_settings
  from public.restaurant_settings
  where restaurant_id = p_restaurant_id;

  if not found then
    raise exception 'RESTAURANT_SETTINGS_NOT_FOUND';
  end if;

  if not v_settings.allow_customer_ordering then
    raise exception 'ORDERING_DISABLED';
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ORDER_ITEMS';
  end if;

  -- Optional customer upsert
  if p_customer_email is not null or p_customer_name is not null then
    insert into public.customers (restaurant_id, full_name, email)
    values (p_restaurant_id, p_customer_name, p_customer_email)
    returning id into v_customer_id;
  end if;

  v_seq := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_order_number := v_settings.order_prefix || '-' || to_char(timezone('Asia/Kolkata', now()), 'YYMMDD') || '-' || v_seq;
  v_kot_number := v_settings.kot_prefix || '-' || to_char(timezone('Asia/Kolkata', now()), 'YYMMDD') || '-' || v_seq;
  v_initial_status := case when v_settings.require_staff_order_confirmation then 'pending'::public.order_status else 'confirmed'::public.order_status end;

  insert into public.orders (
    restaurant_id, dining_table_id, table_session_id, customer_id,
    order_number, tracking_token_hash, idempotency_key, status,
    special_instructions, customer_name, customer_email,
    confirmed_at
  ) values (
    p_restaurant_id, p_dining_table_id, p_table_session_id, v_customer_id,
    v_order_number, p_tracking_token_hash, p_idempotency_key, v_initial_status,
    p_special_instructions, p_customer_name, p_customer_email,
    case when v_initial_status = 'confirmed' then timezone('utc', now()) else null end
  )
  returning * into v_order;

  if v_settings.auto_generate_kot then
    insert into public.kot_tickets (
      restaurant_id, order_id, kot_number, station, status
    ) values (
      p_restaurant_id, v_order.id, v_kot_number, 'Main Kitchen', 'queued'
    )
    returning * into v_kot;
  end if;

  -- Process each item strictly from authoritative DB prices
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 50 then
      raise exception 'INVALID_ITEM_QUANTITY';
    end if;

    select * into v_menu_item
    from public.menu_items
    where id = (v_item->>'menuItemId')::uuid
      and restaurant_id = p_restaurant_id
      and is_available = true;

    if not found then
      raise exception 'ITEM_UNAVAILABLE: %', v_item->>'menuItemId';
    end if;

    v_options_unit_total := 0;

    -- First compute authoritative options sum
    if v_item ? 'selectedOptionValueIds' and jsonb_array_length(v_item->'selectedOptionValueIds') > 0 then
      for v_opt_id in
        select (value)::uuid
        from jsonb_array_elements_text(v_item->'selectedOptionValueIds')
      loop
        select * into v_opt_val
        from public.menu_item_option_values
        where id = v_opt_id
          and restaurant_id = p_restaurant_id
          and is_available = true;

        if not found then
          raise exception 'OPTION_UNAVAILABLE: %', v_opt_id;
        end if;

        select * into v_opt_group
        from public.menu_item_options
        where id = v_opt_val.option_id
          and menu_item_id = v_menu_item.id;

        if not found then
          raise exception 'OPTION_MISMATCH: %', v_opt_id;
        end if;

        v_options_unit_total := v_options_unit_total + v_opt_val.price_delta;
      end loop;
    end if;

    v_line_total := round((greatest(0, v_menu_item.price + v_options_unit_total) * v_qty)::numeric, 2);
    v_subtotal := v_subtotal + v_line_total;

    insert into public.order_items (
      restaurant_id, order_id, menu_item_id, item_name_snapshot,
      unit_price_snapshot, options_unit_total, quantity, line_total, notes
    ) values (
      p_restaurant_id, v_order.id, v_menu_item.id, v_menu_item.name,
      v_menu_item.price, v_options_unit_total, v_qty, v_line_total, v_item->>'notes'
    )
    returning id into v_order_item_id;

    -- Snapshot selected options
    if v_item ? 'selectedOptionValueIds' and jsonb_array_length(v_item->'selectedOptionValueIds') > 0 then
      for v_opt_id in
        select (value)::uuid
        from jsonb_array_elements_text(v_item->'selectedOptionValueIds')
      loop
        select * into v_opt_val from public.menu_item_option_values where id = v_opt_id;
        select * into v_opt_group from public.menu_item_options where id = v_opt_val.option_id;
        insert into public.order_item_options (
          restaurant_id, order_item_id, option_group_name, option_value_label, price_delta_snapshot
        ) values (
          p_restaurant_id, v_order_item_id, v_opt_group.name, v_opt_val.label, v_opt_val.price_delta
        );
      end loop;
    end if;

    if v_kot.id is not null then
      insert into public.kot_ticket_items (
        restaurant_id, kot_ticket_id, order_item_id, item_name_snapshot, quantity, notes, status
      ) values (
        p_restaurant_id, v_kot.id, v_order_item_id, v_menu_item.name, v_qty, v_item->>'notes', 'queued'
      );
    end if;
  end loop;

  v_service_charge := round((v_subtotal * v_settings.service_charge_percent / 100.0)::numeric, 2);
  v_tax_total := round((((v_subtotal + v_service_charge) * v_settings.gst_rate_percent) / 100.0)::numeric, 2);
  v_grand_total := v_subtotal + v_service_charge + v_tax_total;

  update public.orders
  set subtotal = v_subtotal,
      service_charge_total = v_service_charge,
      tax_total = v_tax_total,
      grand_total = v_grand_total,
      updated_at = timezone('utc', now())
  where id = v_order.id;

  -- Mark table occupied
  if p_dining_table_id is not null then
    update public.dining_tables
    set status = 'occupied', updated_at = timezone('utc', now())
    where id = p_dining_table_id and restaurant_id = p_restaurant_id;
  end if;

  -- Order event timeline
  insert into public.order_events (
    restaurant_id, order_id, from_status, to_status, note
  ) values (
    p_restaurant_id, v_order.id, null, v_initial_status, 'Order placed by customer via QR menu'
  );

  -- Reserve stock when confirmed and enabled
  if p_reserve_stock and v_initial_status = 'confirmed' then
    perform public.reserve_order_stock_atomic(p_restaurant_id, v_order.id);
  end if;

  -- Create in-app staff notification
  insert into public.notifications (
    restaurant_id, title, body, severity, entity_type, entity_id
  ) values (
    p_restaurant_id,
    'New Order ' || v_order_number,
    'Total ₹' || to_char(v_grand_total, 'FM999999990.00') || ' received.',
    'info',
    'order',
    v_order.id
  );

  -- Queue email outbox if customer provided email
  if p_customer_email is not null and length(trim(p_customer_email)) > 3 then
    insert into public.email_outbox (
      restaurant_id, to_email, subject, template_name, payload, status
    ) values (
      p_restaurant_id,
      p_customer_email,
      'Order Confirmed: ' || v_order_number,
      'order_confirmation',
      jsonb_build_object(
        'order_id', v_order.id,
        'order_number', v_order_number,
        'grand_total', v_grand_total,
        'customer_name', coalesce(p_customer_name, 'Guest')
      ),
      'pending'
    );
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'order_number', v_order_number,
    'kot_id', v_kot.id,
    'kot_number', v_kot_number,
    'status', v_initial_status,
    'subtotal', v_subtotal,
    'service_charge_total', v_service_charge,
    'tax_total', v_tax_total,
    'grand_total', v_grand_total,
    'idempotent_replay', false
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Atomic Payment Recording & Settlement
-- Locks invoice row FOR UPDATE; never fakes success; prevents duplicate payoff.
-- ----------------------------------------------------------------------------
create or replace function public.settle_invoice_payment_atomic(
  p_restaurant_id uuid,
  p_invoice_id uuid,
  p_idempotency_key text,
  p_method public.payment_method,
  p_amount numeric(12, 2),
  p_reference_number text default null,
  p_recorded_by uuid default null,
  p_close_session boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_payment public.payments;
  v_invoice public.invoices;
  v_new_paid numeric(12, 2);
  v_new_status public.invoice_status;
  v_payment public.payments;
begin
  if p_method = 'online' then
    raise exception 'ONLINE_GATEWAY_REQUIRED: online payments cannot be marked paid without verified gateway confirmation';
  end if;

  if p_amount <= 0 then
    raise exception 'INVALID_PAYMENT_AMOUNT';
  end if;

  select * into v_existing_payment
  from public.payments
  where restaurant_id = p_restaurant_id
    and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'payment_id', v_existing_payment.id,
      'status', v_existing_payment.status,
      'idempotent_replay', true
    );
  end if;

  select * into v_invoice
  from public.invoices
  where id = p_invoice_id
    and restaurant_id = p_restaurant_id
  for update;

  if not found then
    raise exception 'INVOICE_NOT_FOUND';
  end if;

  if v_invoice.status = 'paid' then
    raise exception 'INVOICE_ALREADY_PAID';
  end if;

  if v_invoice.status = 'void' then
    raise exception 'INVOICE_VOID';
  end if;

  v_new_paid := v_invoice.amount_paid + p_amount;
  if v_new_paid > v_invoice.grand_total + 0.01 then
    raise exception 'PAYMENT_EXCEEDS_BALANCE';
  end if;

  insert into public.payments (
    restaurant_id, invoice_id, idempotency_key, method, status,
    amount, reference_number, recorded_by, verified_at
  ) values (
    p_restaurant_id, p_invoice_id, p_idempotency_key, p_method, 'captured',
    p_amount, p_reference_number, p_recorded_by, timezone('utc', now())
  )
  returning * into v_payment;

  v_new_status := case
    when v_new_paid >= v_invoice.grand_total - 0.01 then 'paid'::public.invoice_status
    else 'partially_paid'::public.invoice_status
  end;

  update public.invoices
  set amount_paid = v_new_paid,
      status = v_new_status,
      paid_at = case when v_new_status = 'paid' then timezone('utc', now()) else paid_at end,
      updated_at = timezone('utc', now())
  where id = v_invoice.id;

  if v_invoice.order_id is not null then
    update public.orders
    set payment_status = case when v_new_status = 'paid' then 'paid' else 'partially_paid' end,
        status = case when v_new_status = 'paid' and status in ('served', 'ready') then 'completed' else status end,
        completed_at = case when v_new_status = 'paid' and status in ('served', 'ready') then timezone('utc', now()) else completed_at end,
        updated_at = timezone('utc', now())
    where id = v_invoice.order_id;
  end if;

  if v_new_status = 'paid' and p_close_session and v_invoice.table_session_id is not null then
    update public.table_sessions
    set status = 'closed', closed_at = timezone('utc', now()), updated_at = timezone('utc', now())
    where id = v_invoice.table_session_id;

    update public.dining_tables dt
    set status = 'cleaning', updated_at = timezone('utc', now())
    from public.table_sessions ts
    where ts.id = v_invoice.table_session_id
      and dt.id = ts.dining_table_id;
  end if;

  insert into public.audit_logs (
    restaurant_id, actor_profile_id, action, entity_type, entity_id, metadata
  ) values (
    p_restaurant_id, p_recorded_by, 'payment.recorded', 'payment', v_payment.id,
    jsonb_build_object(
      'invoice_id', p_invoice_id,
      'method', p_method,
      'amount', p_amount,
      'reference_number', p_reference_number
    )
  );

  return jsonb_build_object(
    'payment_id', v_payment.id,
    'invoice_status', v_new_status,
    'amount_paid', v_new_paid,
    'idempotent_replay', false
  );
end;
$$;
