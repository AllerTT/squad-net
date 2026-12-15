-- ============================================================================
-- Migration 008: Add visualizer_fx category & items to user_purchases and
-- purchase_shop_item RPC.
-- ============================================================================

-- 1. Extend user_purchases_category_check to allow 'visualizer_fx'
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
      'title_style',
      'visualizer_fx'
    )
  );

-- 2. Extend purchase_shop_item RPC with visualizer_fx items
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
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_solid_cyan' then 45
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_solid_gold' then 55
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_solid_pink' then 55
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_grad_matrix' then 75
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_grad_ocean' then 75
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_multi_toxic' then 85
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_multi_neon' then 90
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_rgb_shift' then 120
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_glow' then 80
    when p_category = 'visualizer_fx' and clean_item_id = 'vis_bass_pulse' then 95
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

  if clean_item_id in ('title_color', 'title_neon', 'vis_glow', 'vis_bass_pulse') then
    title_color_val := trim(
      coalesce(
        clean_payload ->> 'color',
        case when clean_item_id = 'vis_bass_pulse' then '#FB923C' else '#84CC16' end
      )
    );
    if title_color_val !~ '^#[0-9A-Fa-f]{6}$' then
      title_color_val := case when clean_item_id = 'vis_bass_pulse' then '#FB923C' else '#84CC16' end;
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
