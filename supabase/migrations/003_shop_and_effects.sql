-- SQUAD_NET Temporary Shop, Profile Customization & Chat Effects/Punishments
-- 003_shop_and_effects.sql (Idempotent additive migration)

-- 1. USER PURCHASES (timed personal items)
create table if not exists public.user_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  item_id text not null,
  category text not null check (
    category in (
      'nick_color',
      'avatar_frame',
      'profile_bg',
      'message_fx',
      'custom_prefix',
      'self_challenge_pass',
      'entrance_banner'
    )
  ),
  payload jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_purchases_user_expires
  on public.user_purchases (user_id, expires_at desc);

alter table public.user_purchases enable row level security;

revoke insert, update, delete on public.user_purchases from authenticated;

drop policy if exists "user_purchases_select_authenticated" on public.user_purchases;
create policy "user_purchases_select_authenticated"
  on public.user_purchases for select
  to authenticated
  using (true);

-- 2. ROOM EFFECTS (24h seasonal/atmospheric effects)
create table if not exists public.room_effects (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  effect_id text not null check (
    effect_id in ('snow', 'autumn', 'spring', 'summer', 'rain', 'matrix')
  ),
  applied_by uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_room_effects_room_expires
  on public.room_effects (room_id, expires_at desc);

alter table public.room_effects enable row level security;

revoke insert, update, delete on public.room_effects from authenticated;

drop policy if exists "room_effects_select_member" on public.room_effects;
create policy "room_effects_select_member"
  on public.room_effects for select
  to authenticated
  using (public.is_room_member(room_id));

-- 3. USER PENALTIES (friend punishments in chat/profile)
create table if not exists public.user_penalties (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references public.profiles(id) on delete cascade,
  applied_by uuid references public.profiles(id) on delete set null,
  room_id uuid references public.rooms(id) on delete cascade,
  penalty_type text not null check (
    penalty_type in ('forced_title', 'sticker_mute', 'kick_stun', 'duct_tape')
  ),
  payload jsonb not null default '{}'::jsonb,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_penalties_target_expires
  on public.user_penalties (target_user_id, expires_at desc);

create index if not exists idx_user_penalties_room_expires
  on public.user_penalties (room_id, expires_at desc);

alter table public.user_penalties enable row level security;

revoke insert, update, delete on public.user_penalties from authenticated;

drop policy if exists "user_penalties_select_visible" on public.user_penalties;
create policy "user_penalties_select_visible"
  on public.user_penalties for select
  to authenticated
  using (
    target_user_id = auth.uid()
    or applied_by = auth.uid()
    or (room_id is not null and public.is_room_member(room_id))
  );

-- 4. RPC: purchase_shop_item(p_item_id, p_category, p_cost, p_duration_sec, p_payload)
-- Server-authoritative pricing & duration validation (p_cost is ignored; cost is computed on server).
create or replace function public.purchase_shop_item(
  p_item_id text,
  p_category text,
  p_cost integer,
  p_duration_sec integer,
  p_payload jsonb default '{}'::jsonb
)
returns public.user_purchases
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean_item_id text := trim(coalesce(p_item_id, ''));
  base_cost integer;
  actual_cost integer;
  actual_duration integer;
  current_balance integer;
  new_balance integer;
  clean_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  prefix_text text;
  banner_text text;
  created_row public.user_purchases%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if length(clean_item_id) = 0 then
    raise exception 'Не указан товар магазина';
  end if;

  -- Validate (item_id, category) pair and authoritative 24h base cost
  base_cost := case
    when p_category = 'nick_color' and clean_item_id = 'nick_neon' then 80
    when p_category = 'nick_color' and clean_item_id = 'nick_fire' then 100
    when p_category = 'nick_color' and clean_item_id = 'nick_rainbow' then 140
    when p_category = 'nick_color' and clean_item_id = 'nick_gold' then 120
    when p_category = 'avatar_frame' and clean_item_id = 'frame_pulse_lime' then 90
    when p_category = 'avatar_frame' and clean_item_id = 'frame_gold_glow' then 130
    when p_category = 'avatar_frame' and clean_item_id = 'frame_glitch' then 110
    when p_category = 'avatar_frame' and clean_item_id = 'frame_fire' then 120
    when p_category = 'profile_bg' and clean_item_id = 'bg_cyber_grid' then 100
    when p_category = 'profile_bg' and clean_item_id = 'bg_starfield' then 110
    when p_category = 'profile_bg' and clean_item_id = 'bg_matrix' then 120
    when p_category = 'profile_bg' and clean_item_id = 'bg_retro_sunset' then 110
    when p_category = 'message_fx' and clean_item_id = 'msg_glow' then 70
    when p_category = 'message_fx' and clean_item_id = 'msg_flame' then 90
    when p_category = 'message_fx' and clean_item_id = 'msg_smoke' then 75
    when p_category = 'message_fx' and clean_item_id = 'msg_holo' then 100
    when p_category = 'message_fx' and clean_item_id = 'msg_ice' then 85
    when p_category = 'custom_prefix' and clean_item_id = 'custom_prefix' then 150
    when p_category = 'self_challenge_pass' and clean_item_id = 'self_challenge_pass' then 180
    when p_category = 'entrance_banner' and clean_item_id = 'entrance_banner' then 130
    else null
  end;

  if base_cost is null then
    raise exception 'Неизвестный товар или несоответствие категории';
  end if;

  if p_category = 'self_challenge_pass' then
    if p_duration_sec is distinct from 86400 then
      raise exception 'Пропуск челленджей доступен только на 24 часа';
    end if;
    actual_duration := 86400;
    actual_cost := base_cost;
  else
    if p_duration_sec = 86400 then
      actual_duration := 86400;
      actual_cost := base_cost;
    elsif p_duration_sec = 259200 then
      actual_duration := 259200;
      actual_cost := round(base_cost * 2.5)::integer;
    elsif p_duration_sec = 604800 then
      actual_duration := 604800;
      actual_cost := base_cost * 5;
    else
      raise exception 'Недопустимая длительность товара';
    end if;
  end if;

  if p_category = 'custom_prefix' then
    prefix_text := trim(coalesce(clean_payload ->> 'prefix', ''));
    if length(prefix_text) = 0 or char_length(prefix_text) > 10 then
      raise exception 'Префикс должен содержать от 1 до 10 символов';
    end if;
    clean_payload := jsonb_set(clean_payload, '{prefix}', to_jsonb(prefix_text), true);
  end if;

  if p_category = 'entrance_banner' then
    banner_text := trim(coalesce(clean_payload ->> 'banner', ''));
    if length(banner_text) = 0 or char_length(banner_text) > 15 then
      raise exception 'Баннер входа должен содержать от 1 до 15 символов';
    end if;
    clean_payload := jsonb_set(clean_payload, '{banner}', to_jsonb(banner_text), true);
  end if;

  select pts_balance into current_balance
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if current_balance < actual_cost then
    raise exception 'Недостаточно PTS';
  end if;

  new_balance := current_balance - actual_cost;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      updated_at = now()
  where id = uid;

  insert into public.user_purchases (user_id, item_id, category, payload, expires_at)
  values (
    uid,
    clean_item_id,
    p_category,
    clean_payload,
    now() + make_interval(secs => actual_duration)
  )
  returning * into created_row;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, -actual_cost, new_balance, 'shop_purchase:' || clean_item_id, created_row.id);

  return created_row;
end;
$$;

-- 5. RPC: apply_room_effect(p_room_id, p_effect_id, p_cost, p_duration_sec)
-- Server-authoritative pricing & fixed 24h (86400s) duration.
create or replace function public.apply_room_effect(
  p_room_id uuid,
  p_effect_id text,
  p_cost integer,
  p_duration_sec integer
)
returns public.room_effects
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  actual_cost integer;
  actual_duration integer := 86400;
  current_balance integer;
  new_balance integer;
  created_row public.room_effects%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if p_room_id is null or not public.is_room_member(p_room_id) then
    raise exception 'Нет доступа к комнате';
  end if;

  actual_cost := case p_effect_id
    when 'snow' then 150
    when 'autumn' then 150
    when 'spring' then 150
    when 'summer' then 150
    when 'rain' then 170
    when 'matrix' then 190
    else null
  end;

  if actual_cost is null then
    raise exception 'Неизвестный эффект комнаты';
  end if;

  if p_duration_sec is not null and p_duration_sec is distinct from 86400 then
    raise exception 'Сезонный эффект комнаты доступен только на 24 часа';
  end if;

  select pts_balance into current_balance
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if current_balance < actual_cost then
    raise exception 'Недостаточно PTS';
  end if;

  new_balance := current_balance - actual_cost;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      updated_at = now()
  where id = uid;

  insert into public.room_effects (room_id, effect_id, applied_by, expires_at)
  values (
    p_room_id,
    p_effect_id,
    uid,
    now() + make_interval(secs => actual_duration)
  )
  returning * into created_row;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, -actual_cost, new_balance, 'room_effect:' || p_effect_id, created_row.id);

  return created_row;
end;
$$;

-- 6. RPC: apply_user_penalty(p_target_user_id, p_room_id, p_penalty_type, p_cost, p_duration_sec, p_payload)
-- Server-authoritative pricing, fixed durations, and strict room membership for both caller and target.
create or replace function public.apply_user_penalty(
  p_target_user_id uuid,
  p_room_id uuid,
  p_penalty_type text,
  p_cost integer,
  p_duration_sec integer,
  p_payload jsonb default '{}'::jsonb
)
returns public.user_penalties
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  actual_cost integer;
  actual_duration integer;
  current_balance integer;
  new_balance integer;
  clean_payload jsonb := coalesce(p_payload, '{}'::jsonb);
  forced_text text;
  created_row public.user_penalties%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if p_target_user_id is null then
    raise exception 'Не указан получатель';
  end if;

  if p_target_user_id = uid then
    raise exception 'Нельзя применить наказание к самому себе';
  end if;

  if p_room_id is null or not public.is_room_member(p_room_id) then
    raise exception 'Нет доступа к комнате';
  end if;

  if not exists (
    select 1
    from public.room_members rm
    where rm.room_id = p_room_id
      and rm.user_id = p_target_user_id
  ) then
    raise exception 'Цель не состоит в этой комнате';
  end if;

  case p_penalty_type
    when 'forced_title' then
      actual_cost := 140;
      actual_duration := 86400;
    when 'sticker_mute' then
      actual_cost := 90;
      actual_duration := 180;
    when 'kick_stun' then
      actual_cost := 60;
      actual_duration := 10;
    when 'duct_tape' then
      actual_cost := 110;
      actual_duration := 60;
    else
      raise exception 'Недопустимый тип наказания';
  end case;

  if p_duration_sec is not null and p_duration_sec is distinct from actual_duration then
    raise exception 'Недопустимая длительность наказания';
  end if;

  if p_penalty_type = 'forced_title' then
    forced_text := trim(coalesce(clean_payload ->> 'title', '[ГЛАВНЫЙ ФИДЕР]'));
    if length(forced_text) = 0 then
      forced_text := '[ГЛАВНЫЙ ФИДЕР]';
    end if;
    if char_length(forced_text) > 18 then
      raise exception 'Принудительный титул не должен превышать 18 символов';
    end if;
    clean_payload := jsonb_set(clean_payload, '{title}', to_jsonb(forced_text), true);
  end if;

  select pts_balance into current_balance
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if current_balance < actual_cost then
    raise exception 'Недостаточно PTS';
  end if;

  new_balance := current_balance - actual_cost;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      updated_at = now()
  where id = uid;

  insert into public.user_penalties (
    target_user_id,
    applied_by,
    room_id,
    penalty_type,
    payload,
    expires_at
  )
  values (
    p_target_user_id,
    uid,
    p_room_id,
    p_penalty_type,
    clean_payload,
    now() + make_interval(secs => actual_duration)
  )
  returning * into created_row;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, -actual_cost, new_balance, 'penalty:' || p_penalty_type, created_row.id);

  return created_row;
end;
$$;
