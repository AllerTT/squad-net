-- SQUAD_NET Chat Media, Room Invite Codes & Memes TTL Exemption
-- 004_updates_and_titles.sql (Idempotent additive migration)

-- 1. Allow 'audio' message_type in messages
alter table public.messages drop constraint if exists messages_message_type_check;
alter table public.messages add constraint messages_message_type_check
  check (message_type in ('text', 'image', 'sticker', 'meme', 'system', 'bet', 'track', 'audio'));

-- 2. RPC: join_room_by_code(p_code)
-- Joins a group room by full UUID or 6+ hex character prefix (case-insensitive).
create or replace function public.join_room_by_code(p_code text)
returns public.rooms
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  raw_code text := lower(trim(coalesce(p_code, '')));
  clean_hex text := replace(raw_code, '-', '');
  target_room public.rooms%rowtype;
  match_count integer := 0;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if length(clean_hex) < 6 then
    raise exception 'Код комнаты должен содержать минимум 6 символов';
  end if;

  if raw_code ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into target_room
    from public.rooms
    where id = raw_code::uuid
      and type = 'group'
    limit 1;
  elsif clean_hex ~ '^[0-9a-f]{6,32}$' then
    select count(*) into match_count
    from public.rooms
    where type = 'group'
      and replace(id::text, '-', '') like clean_hex || '%';

    if match_count > 1 then
      raise exception 'Найдено несколько комнат с таким префиксом, введите полный код';
    end if;

    select * into target_room
    from public.rooms
    where type = 'group'
      and replace(id::text, '-', '') like clean_hex || '%'
    limit 1;
  else
    raise exception 'Некорректный формат кода комнаты';
  end if;

  if target_room.id is null then
    raise exception 'Комната с таким кодом не найдена';
  end if;

  insert into public.room_members (room_id, user_id, role)
  values (target_room.id, uid, 'member')
  on conflict (room_id, user_id) do nothing;

  return target_room;
end;
$$;

-- 3. RPC: exempt_media_from_expiry(p_message_id)
-- Clears 24h TTL on a message attachment and marks metadata.saved_to_memes = true.
create or replace function public.exempt_media_from_expiry(p_message_id uuid)
returns public.messages
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  msg public.messages%rowtype;
  updated_meta jsonb;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  select * into msg
  from public.messages
  where id = p_message_id
  for update;

  if not found then
    raise exception 'Сообщение не найдено';
  end if;

  if not public.is_room_member(msg.room_id) then
    raise exception 'Нет доступа к комнате';
  end if;

  updated_meta := jsonb_set(
    coalesce(msg.metadata, '{}'::jsonb) - 'expires_at',
    '{saved_to_memes}',
    'true'::jsonb,
    true
  );

  update public.messages
  set expires_at = null,
      metadata = updated_meta
  where id = p_message_id
  returning * into msg;

  return msg;
end;
$$;

-- 4. RPC: save_chat_media_to_memes(p_message_id, p_title)
-- Atomically saves a chat image/GIF to stickers_and_memes and exempts it from 24h expiry.
create or replace function public.save_chat_media_to_memes(
  p_message_id uuid,
  p_title text default null
)
returns public.stickers_and_memes
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  msg public.messages%rowtype;
  clean_title text;
  created_meme public.stickers_and_memes%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  select * into msg
  from public.messages
  where id = p_message_id
  for update;

  if not found then
    raise exception 'Сообщение не найдено';
  end if;

  if not public.is_room_member(msg.room_id) then
    raise exception 'Нет доступа к комнате';
  end if;

  if msg.attachment_url is null or length(trim(msg.attachment_url)) = 0 then
    raise exception 'В сообщении нет медиафайла';
  end if;

  clean_title := coalesce(
    nullif(trim(p_title), ''),
    nullif(trim(msg.content), ''),
    'Мем из чата'
  );

  insert into public.stickers_and_memes (
    owner_id,
    room_id,
    title,
    kind,
    image_url,
    is_shared
  )
  values (
    uid,
    msg.room_id,
    clean_title,
    'meme',
    msg.attachment_url,
    false
  )
  returning * into created_meme;

  perform public.exempt_media_from_expiry(p_message_id);

  return created_meme;
end;
$$;

-- 5. Extend user_purchases categories for custom_title and title_style
alter table public.user_purchases drop constraint if exists user_purchases_category_check;
alter table public.user_purchases add constraint user_purchases_category_check
  check (
    category in (
      'nick_color',
      'avatar_frame',
      'profile_bg',
      'message_fx',
      'custom_prefix',
      'self_challenge_pass',
      'entrance_banner',
      'custom_title',
      'title_style'
    )
  );

-- 6. Extend purchase_shop_item RPC with custom_title (3h/24h/7d, <=15 chars), title_style, and msg_glow color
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
  title_text text;
  neon_color text;
  title_color_val text;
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
    when p_category = 'custom_title' and clean_item_id = 'custom_title' then 120
    when p_category = 'title_style' and clean_item_id = 'title_color' then 60
    when p_category = 'title_style' and clean_item_id = 'title_neon' then 90
    when p_category = 'title_style' and clean_item_id = 'title_rgb' then 130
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
  elsif p_category = 'custom_title' then
    if p_duration_sec = 10800 then
      actual_duration := 10800;
      actual_cost := 40;
    elsif p_duration_sec = 86400 then
      actual_duration := 86400;
      actual_cost := base_cost;
    elsif p_duration_sec = 604800 then
      actual_duration := 604800;
      actual_cost := base_cost * 5;
    else
      raise exception 'Кастомный титул доступен на 3ч, 24ч или 7д';
    end if;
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

  if p_category = 'custom_title' then
    title_text := trim(coalesce(clean_payload ->> 'title', ''));
    if length(title_text) = 0 or char_length(title_text) > 15 then
      raise exception 'Титул должен содержать от 1 до 15 символов';
    end if;
    clean_payload := jsonb_set(clean_payload, '{title}', to_jsonb(title_text), true);
  end if;

  if clean_item_id = 'msg_glow' then
    neon_color := lower(trim(coalesce(clean_payload ->> 'color', 'lime')));
    if neon_color not in ('cyan', 'lime', 'violet', 'pink', 'orange', 'gold') then
      neon_color := 'lime';
    end if;
    clean_payload := jsonb_set(clean_payload, '{color}', to_jsonb(neon_color), true);
  end if;

  if clean_item_id in ('title_color', 'title_neon') then
    title_color_val := trim(coalesce(clean_payload ->> 'color', '#84CC16'));
    if title_color_val !~ '^#[0-9A-Fa-f]{6}$' then
      title_color_val := '#84CC16';
    end if;
    clean_payload := jsonb_set(clean_payload, '{color}', to_jsonb(title_color_val), true);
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

-- 7. RPC: update_custom_title_text(p_purchase_id, p_title)
-- Allows editing an active custom_title (<= 15 chars) without re-buying.
create or replace function public.update_custom_title_text(
  p_purchase_id uuid,
  p_title text
)
returns public.user_purchases
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean_title text := trim(coalesce(p_title, ''));
  updated_row public.user_purchases%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if length(clean_title) = 0 or char_length(clean_title) > 15 then
    raise exception 'Титул должен содержать от 1 до 15 символов';
  end if;

  update public.user_purchases
  set payload = jsonb_set(coalesce(payload, '{}'::jsonb), '{title}', to_jsonb(clean_title), true)
  where id = p_purchase_id
    and user_id = uid
    and category = 'custom_title'
    and expires_at > now()
  returning * into updated_row;

  if not found then
    raise exception 'Активный кастомный титул не найден';
  end if;

  return updated_row;
end;
$$;

-- 8. RPC: deactivate_user_purchase(p_purchase_id)
-- Used when replacing an active effect in the same category.
create or replace function public.deactivate_user_purchase(p_purchase_id uuid)
returns public.user_purchases
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  updated_row public.user_purchases%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  update public.user_purchases
  set expires_at = now()
  where id = p_purchase_id
    and user_id = uid
    and expires_at > now()
  returning * into updated_row;

  return updated_row;
end;
$$;

-- 9. RPC: change_neon_color(p_purchase_id, p_color) — 10 PTS atomic color change for msg_glow
create or replace function public.change_neon_color(
  p_purchase_id uuid,
  p_color text
)
returns public.user_purchases
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean_color text := lower(trim(coalesce(p_color, '')));
  current_balance integer;
  new_balance integer;
  updated_row public.user_purchases%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if clean_color not in ('cyan', 'lime', 'violet', 'pink', 'orange', 'gold') then
    raise exception 'Недопустимый цвет неона';
  end if;

  select * into updated_row
  from public.user_purchases
  where id = p_purchase_id
    and user_id = uid
    and item_id = 'msg_glow'
    and expires_at > now()
  for update;

  if not found then
    raise exception 'Активный эффект неона не найден';
  end if;

  select pts_balance into current_balance
  from public.profiles
  where id = uid
  for update;

  if current_balance < 10 then
    raise exception 'Недостаточно PTS (нужно 10 PTS)';
  end if;

  new_balance := current_balance - 10;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      updated_at = now()
  where id = uid;

  update public.user_purchases
  set payload = jsonb_set(coalesce(payload, '{}'::jsonb), '{color}', to_jsonb(clean_color), true)
  where id = p_purchase_id
  returning * into updated_row;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, -10, new_balance, 'change_neon_color:' || clean_color, p_purchase_id);

  return updated_row;
end;
$$;

-- 10. RPC: send_fullscreen_shout(p_room_id, p_text, p_effect, p_sound) — 100 PTS group-only shout
create or replace function public.send_fullscreen_shout(
  p_room_id uuid,
  p_text text,
  p_effect text,
  p_sound text default 'airhorn'
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  clean_text text := trim(coalesce(p_text, ''));
  clean_effect text := lower(trim(coalesce(p_effect, '')));
  room_type text;
  current_balance integer;
  new_balance integer;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if p_room_id is null or not public.is_room_member(p_room_id) then
    raise exception 'Нет доступа к комнате';
  end if;

  select r.type into room_type
  from public.rooms r
  where r.id = p_room_id;

  if room_type is distinct from 'group' then
    raise exception 'Полноэкранный крик доступен только в групповых комнатах';
  end if;

  if length(clean_text) = 0 or char_length(clean_text) > 20 then
    raise exception 'Текст крика должен содержать от 1 до 20 символов';
  end if;

  if clean_effect not in ('fire', 'water', 'smoke') then
    raise exception 'Недопустимый эффект крика';
  end if;

  select pts_balance into current_balance
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if current_balance < 100 then
    raise exception 'Недостаточно PTS (нужно 100 PTS)';
  end if;

  new_balance := current_balance - 100;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      updated_at = now()
  where id = uid;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, -100, new_balance, 'fullscreen_shout:' || clean_effect, p_room_id);

  return new_balance;
end;
$$;

-- 11. RPC: admin_adjust_pts(p_handle, p_delta, p_mode)
-- Service-role-only atomic PTS adjustment for local admin tooling.
create or replace function public.admin_adjust_pts(
  p_handle text,
  p_delta integer,
  p_mode text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_handle text := lower(regexp_replace(trim(coalesce(p_handle, '')), '^@+', ''));
  clean_mode text := lower(trim(coalesce(p_mode, '')));
  target_id uuid;
  current_balance integer;
  next_balance integer;
  actual_delta integer;
begin
  if clean_handle = '' then
    raise exception 'Укажите handle пользователя';
  end if;

  if clean_mode not in ('add', 'sub', 'reset') then
    raise exception 'Недопустимый режим: %', clean_mode;
  end if;

  select id, pts_balance
  into target_id, current_balance
  from public.profiles
  where lower(handle) = clean_handle
  for update;

  if not found then
    raise exception 'Пользователь @% не найден', clean_handle;
  end if;

  if clean_mode = 'add' then
    next_balance := current_balance + abs(coalesce(p_delta, 0));
  elsif clean_mode = 'sub' then
    next_balance := greatest(0, current_balance - abs(coalesce(p_delta, 0)));
  else
    next_balance := 0;
  end if;

  actual_delta := next_balance - current_balance;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = next_balance,
      updated_at = now()
  where id = target_id;

  insert into public.pts_ledger (user_id, delta, balance_after, reason)
  values (target_id, actual_delta, next_balance, 'admin_adjustment');

  return jsonb_build_object(
    'previous_balance', current_balance,
    'pts_balance', next_balance,
    'delta', actual_delta
  );
end;
$$;

revoke all on function public.admin_adjust_pts(text, integer, text) from public, authenticated;
grant execute on function public.admin_adjust_pts(text, integer, text) to service_role;
