-- SQUAD_NET Expanded PTS Economy, Mon-Sun Weekly Streak, Rewards & Transfers
-- 002_economy_and_shop.sql (Idempotent additive migration)

-- 1. PROFILES: weekly streak & claim date columns
alter table public.profiles
  add column if not exists daily_streak_days integer not null default 0,
  add column if not exists streak_week_start date,
  add column if not exists last_claim_date date;

-- Extend guard_profile_sensitive_columns to also protect streak & claim columns
create or replace function public.guard_profile_sensitive_columns()
returns trigger
language plpgsql
as $$
begin
  if current_setting('app.bypass_profile_guard', true) is distinct from 'on'
     and current_user <> 'postgres' then
    if new.pts_balance is distinct from old.pts_balance
       or new.last_daily_claim_at is distinct from old.last_daily_claim_at
       or new.daily_streak_days is distinct from old.daily_streak_days
       or new.streak_week_start is distinct from old.streak_week_start
       or new.last_claim_date is distinct from old.last_claim_date
       or new.handle is distinct from old.handle then
      raise exception 'Недостаточно прав для изменения защищённых полей профиля';
    end if;
  end if;
  return new;
end;
$$;

-- 2. CLAIM_DAILY_PTS(): Mon-Sun weekly streak (+100 PTS daily, +500 PTS on Sunday 7/7)
create or replace function public.claim_daily_pts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  today date := (now() at time zone 'Europe/Moscow')::date;
  current_monday date := date_trunc('week', (now() at time zone 'Europe/Moscow')::date)::date;
  new_streak integer;
  weekly_bonus integer := 0;
  balance_after_daily integer;
  daily_delta integer;
  new_balance integer;
  total_delta integer;
  claim_ts timestamptz := now();
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  select * into prof
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if prof.last_claim_date = today then
    return jsonb_build_object(
      'pts_balance', prof.pts_balance,
      'delta', 0,
      'already_claimed', true,
      'daily_streak_days', prof.daily_streak_days,
      'streak_week_start', prof.streak_week_start,
      'last_claim_date', prof.last_claim_date,
      'last_daily_claim_at', prof.last_daily_claim_at,
      'weekly_bonus_awarded', false
    );
  end if;

  if prof.streak_week_start = current_monday
     and prof.last_claim_date = (today - 1) then
    new_streak := prof.daily_streak_days + 1;
  else
    new_streak := 1;
  end if;

  if extract(isodow from today) = 7 and new_streak = 7 then
    weekly_bonus := 500;
  end if;

  balance_after_daily := greatest(100, prof.pts_balance + 100);
  daily_delta := balance_after_daily - prof.pts_balance;
  new_balance := balance_after_daily + weekly_bonus;
  total_delta := new_balance - prof.pts_balance;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      daily_streak_days = new_streak,
      streak_week_start = current_monday,
      last_claim_date = today,
      last_daily_claim_at = claim_ts,
      updated_at = claim_ts
  where id = uid;

  insert into public.pts_ledger (user_id, delta, balance_after, reason)
  values (uid, daily_delta, balance_after_daily, 'daily_claim');

  if weekly_bonus > 0 then
    insert into public.pts_ledger (user_id, delta, balance_after, reason)
    values (uid, weekly_bonus, new_balance, 'weekly_streak_bonus');
  end if;

  return jsonb_build_object(
    'pts_balance', new_balance,
    'delta', total_delta,
    'already_claimed', false,
    'daily_streak_days', new_streak,
    'streak_week_start', current_monday,
    'last_claim_date', today,
    'last_daily_claim_at', claim_ts,
    'weekly_bonus_awarded', weekly_bonus > 0
  );
end;
$$;

-- 3. REACTION PTS CLAIMS (+15 PTS to message sender, once per (message, reactor))
create table if not exists public.reaction_pts_claims (
  message_id uuid not null references public.messages(id) on delete cascade,
  reactor_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id, reactor_id)
);

alter table public.reaction_pts_claims enable row level security;

create or replace function public.award_reaction_pts(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  msg public.messages%rowtype;
  inserted_msg_id uuid;
  new_bal integer;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  select * into msg
  from public.messages
  where id = p_message_id;

  if not found then
    raise exception 'Сообщение не найдено';
  end if;

  if not public.is_room_member(msg.room_id) then
    raise exception 'Нет доступа к комнате';
  end if;

  if msg.sender_id is null or msg.sender_id = uid then
    return jsonb_build_object('awarded', false, 'delta', 0, 'reason', 'self_or_system');
  end if;

  if not exists (
    select 1
    from public.message_reactions mr
    where mr.message_id = p_message_id
      and mr.user_id = uid
  ) then
    return jsonb_build_object('awarded', false, 'delta', 0, 'reason', 'reaction_not_found');
  end if;

  insert into public.reaction_pts_claims (message_id, reactor_id)
  values (p_message_id, uid)
  on conflict (message_id, reactor_id) do nothing
  returning message_id into inserted_msg_id;

  if inserted_msg_id is null then
    return jsonb_build_object('awarded', false, 'delta', 0, 'reason', 'already_claimed');
  end if;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = pts_balance + 15,
      updated_at = now()
  where id = msg.sender_id
  returning pts_balance into new_bal;

  if not found then
    return jsonb_build_object('awarded', false, 'delta', 0, 'reason', 'sender_not_found');
  end if;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (msg.sender_id, 15, new_bal, 'reaction_reward', p_message_id);

  return jsonb_build_object(
    'awarded', true,
    'delta', 15,
    'recipient_id', msg.sender_id,
    'pts_balance', new_bal
  );
end;
$$;

-- 4. QUOTE PTS CLAIMS (+50 PTS to message sender, once per message)
create table if not exists public.quote_pts_claims (
  message_id uuid primary key references public.messages(id) on delete cascade,
  claimed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.quote_pts_claims enable row level security;

create or replace function public.award_quote_pts(p_message_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  msg public.messages%rowtype;
  inserted_msg_id uuid;
  new_bal integer;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  select * into msg
  from public.messages
  where id = p_message_id;

  if not found then
    raise exception 'Сообщение не найдено';
  end if;

  if not public.is_room_member(msg.room_id) then
    raise exception 'Нет доступа к комнате';
  end if;

  if msg.sender_id is null or msg.sender_id = uid then
    return jsonb_build_object('awarded', false, 'delta', 0, 'reason', 'self_or_system');
  end if;

  if not exists (
    select 1
    from public.profile_quotes pq
    where pq.profile_id = msg.sender_id
      and pq.author_id = uid
      and pq.quote_text = trim(coalesce(msg.content, ''))
  ) then
    return jsonb_build_object('awarded', false, 'delta', 0, 'reason', 'quote_not_found');
  end if;

  insert into public.quote_pts_claims (message_id, claimed_by)
  values (p_message_id, uid)
  on conflict (message_id) do nothing
  returning message_id into inserted_msg_id;

  if inserted_msg_id is null then
    return jsonb_build_object('awarded', false, 'delta', 0, 'reason', 'already_claimed');
  end if;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = pts_balance + 50,
      updated_at = now()
  where id = msg.sender_id
  returning pts_balance into new_bal;

  if not found then
    return jsonb_build_object('awarded', false, 'delta', 0, 'reason', 'sender_not_found');
  end if;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (msg.sender_id, 50, new_bal, 'quote_reward', p_message_id);

  return jsonb_build_object(
    'awarded', true,
    'delta', 50,
    'recipient_id', msg.sender_id,
    'pts_balance', new_bal
  );
end;
$$;

-- 5. GAME INVITE PTS CLAIMS & RESPOND_TO_GAME_INVITE(): +45 PTS to organizer when 3+ other unique users join
create table if not exists public.game_invite_pts_claims (
  message_id uuid primary key references public.messages(id) on delete cascade,
  organizer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.game_invite_pts_claims enable row level security;

create or replace function public.respond_to_game_invite(
  p_message_id uuid,
  p_choice text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  msg public.messages%rowtype;
  new_metadata jsonb;
  join_count integer := 0;
  inserted_claim_msg_id uuid;
  org_bal integer;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if p_choice not in ('join', 'later', 'pass') then
    raise exception 'Недопустимый вариант ответа';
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

  if coalesce(msg.metadata ->> 'kind', '') <> 'game_invite' then
    raise exception 'Сообщение не является приглашением в игру';
  end if;

  new_metadata := jsonb_set(
    coalesce(msg.metadata, '{}'::jsonb),
    '{responses}',
    coalesce(msg.metadata -> 'responses', '{}'::jsonb) || jsonb_build_object(uid::text, p_choice),
    true
  );

  if msg.sender_id is not null then
    select count(*) into join_count
    from jsonb_each_text(coalesce(new_metadata -> 'responses', '{}'::jsonb)) as r(k, v)
    where r.v = 'join'
      and r.k <> msg.sender_id::text;

    if join_count >= 3 then
      insert into public.game_invite_pts_claims (message_id, organizer_id)
      values (p_message_id, msg.sender_id)
      on conflict (message_id) do nothing
      returning message_id into inserted_claim_msg_id;

      if inserted_claim_msg_id is not null then
        perform set_config('app.bypass_profile_guard', 'on', true);

        update public.profiles
        set pts_balance = pts_balance + 45,
            updated_at = now()
        where id = msg.sender_id
        returning pts_balance into org_bal;

        if found then
          insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
          values (msg.sender_id, 45, org_bal, 'party_invite_reward', p_message_id);
        end if;

        new_metadata := jsonb_set(new_metadata, '{organizer_rewarded}', 'true'::jsonb, true);
      end if;
    end if;
  end if;

  update public.messages
  set metadata = new_metadata
  where id = p_message_id;

  return new_metadata;
end;
$$;

-- 6. SETTLE_BET(): add +10 PTS winner bonus on top of the pot
create or replace function public.settle_bet(p_bet_id uuid, p_winner_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b public.bets%rowtype;
  payout integer;
  winner_bonus integer := 10;
  bal_after_payout integer;
  new_win_bal integer;
  new_creator_bal integer;
  new_opp_bal integer;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  select * into b
  from public.bets
  where id = p_bet_id
  for update;

  if not found then
    raise exception 'Ставка не найдена';
  end if;

  if b.status not in ('open', 'accepted') then
    raise exception 'Ставка уже закрыта';
  end if;

  if uid is distinct from b.creator_id
     and uid is distinct from b.opponent_id
     and not (b.room_id is not null and public.is_room_admin(b.room_id)) then
    raise exception 'Нет прав для завершения ставки';
  end if;

  -- Refund path: creator cancels an open unaccepted bet OR 24h timeout expired
  if p_winner_id is null then
    if not ((b.status = 'open' and uid = b.creator_id) or now() >= b.expires_at) then
      raise exception 'Возврат доступен только при отмене открытой ставки создателем или после истечения 24 часов';
    end if;

    perform set_config('app.bypass_profile_guard', 'on', true);

    update public.profiles
    set pts_balance = pts_balance + b.amount,
        updated_at = now()
    where id = b.creator_id
    returning pts_balance into new_creator_bal;

    insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
    values (b.creator_id, b.amount, new_creator_bal, 'bet_refund', b.id);

    if b.status = 'accepted' and b.opponent_id is not null then
      update public.profiles
      set pts_balance = pts_balance + b.amount,
          updated_at = now()
      where id = b.opponent_id
      returning pts_balance into new_opp_bal;

      insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
      values (b.opponent_id, b.amount, new_opp_bal, 'bet_refund', b.id);
    end if;

    update public.bets
    set status = 'refunded',
        settled_at = now()
    where id = b.id;

    return jsonb_build_object('status', 'refunded', 'bet_id', b.id);
  end if;

  -- Settlement path
  if b.status <> 'accepted' or b.opponent_id is null then
    raise exception 'Ставка ещё не принята оппонентом';
  end if;

  if p_winner_id <> b.creator_id and p_winner_id <> b.opponent_id then
    raise exception 'Победитель должен быть участником ставки';
  end if;

  payout := b.amount * 2;
  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = pts_balance + payout + winner_bonus,
      updated_at = now()
  where id = p_winner_id
  returning pts_balance into new_win_bal;

  bal_after_payout := new_win_bal - winner_bonus;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (p_winner_id, payout, bal_after_payout, 'bet_win', b.id);

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (p_winner_id, winner_bonus, new_win_bal, 'bet_win_bonus', b.id);

  update public.bets
  set status = 'settled',
      winner_id = p_winner_id,
      settled_at = now()
  where id = b.id;

  return jsonb_build_object(
    'status', 'settled',
    'bet_id', b.id,
    'winner_id', p_winner_id,
    'payout', payout,
    'bonus', winner_bonus,
    'total_credit', payout + winner_bonus
  );
end;
$$;

-- 7. TRANSFER_PTS(p_to_user_id, p_amount): atomic P2P PTS transfer with deterministic row locking
create or replace function public.transfer_pts(p_to_user_id uuid, p_amount integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  first_id uuid;
  second_id uuid;
  sender_prof public.profiles%rowtype;
  recip_prof public.profiles%rowtype;
  new_sender_bal integer;
  new_recip_bal integer;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Сумма перевода должна быть больше нуля';
  end if;

  if p_to_user_id is null or p_to_user_id = uid then
    raise exception 'Нельзя перевести PTS самому себе';
  end if;

  -- Lock both profiles in deterministic UUID order to prevent deadlocks
  first_id := least(uid, p_to_user_id);
  second_id := greatest(uid, p_to_user_id);

  perform 1 from public.profiles where id = first_id for update;
  perform 1 from public.profiles where id = second_id for update;

  select * into sender_prof from public.profiles where id = uid;
  if not found then
    raise exception 'Профиль отправителя не найден';
  end if;

  select * into recip_prof from public.profiles where id = p_to_user_id;
  if not found then
    raise exception 'Получатель не найден';
  end if;

  if sender_prof.pts_balance < p_amount then
    raise exception 'Недостаточно PTS для перевода';
  end if;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = pts_balance - p_amount,
      updated_at = now()
  where id = uid
  returning pts_balance into new_sender_bal;

  update public.profiles
  set pts_balance = pts_balance + p_amount,
      updated_at = now()
  where id = p_to_user_id
  returning pts_balance into new_recip_bal;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, -p_amount, new_sender_bal, 'transfer_out', p_to_user_id);

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (p_to_user_id, p_amount, new_recip_bal, 'transfer_in', uid);

  return jsonb_build_object(
    'sender_balance', new_sender_bal,
    'recipient_balance', new_recip_bal,
    'amount', p_amount,
    'to_user_id', p_to_user_id
  );
end;
$$;
