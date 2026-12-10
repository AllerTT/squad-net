-- SQUAD_NET initial schema, RLS policies, and atomic PTS RPCs
-- 001_init.sql

create extension if not exists pgcrypto;

-- 1. PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  handle text unique not null check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null,
  avatar_url text,
  status text not null default 'online' check (status in ('online', 'away', 'dnd', 'offline', 'playing')),
  custom_status text,
  bio text,
  pts_balance integer not null default 500 check (pts_balance >= 0),
  last_daily_claim_at timestamptz,
  active_theme text not null default 'retro-tactile',
  steam_id text,
  active_frame text,
  active_title text,
  profile_track_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Guard sensitive profile columns against direct client tampering
create or replace function public.guard_profile_sensitive_columns()
returns trigger
language plpgsql
as $$
begin
  if current_setting('app.bypass_profile_guard', true) is distinct from 'on'
     and current_user <> 'postgres' then
    if new.pts_balance is distinct from old.pts_balance
       or new.last_daily_claim_at is distinct from old.last_daily_claim_at
       or new.handle is distinct from old.handle then
      raise exception 'Недостаточно прав для изменения защищённых полей профиля';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_sensitive on public.profiles;
create trigger trg_guard_profile_sensitive
  before update on public.profiles
  for each row execute function public.guard_profile_sensitive_columns();

-- 2. FRIENDSHIPS
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> addressee_id)
);

create unique index if not exists idx_friendships_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- 3. ROOMS
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text,
  type text not null check (type in ('dm', 'group')),
  created_by uuid references public.profiles(id) on delete set null,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- 4. ROOM MEMBERS
create table if not exists public.room_members (
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  last_read_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- 5. MESSAGES
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_id uuid references public.profiles(id) on delete set null,
  content text,
  message_type text not null default 'text' check (message_type in ('text', 'image', 'sticker', 'meme', 'system', 'bet', 'track')),
  attachment_url text,
  metadata jsonb not null default '{}'::jsonb,
  reply_to_id uuid references public.messages(id) on delete set null,
  edited_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_messages_room_created on public.messages (room_id, created_at desc);

-- 6. MESSAGE REACTIONS
create table if not exists public.message_reactions (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  emoji text not null,
  created_at timestamptz not null default now(),
  unique (message_id, user_id, emoji)
);

-- 7. STICKERS AND MEMES
create table if not exists public.stickers_and_memes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.profiles(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete cascade,
  title text not null,
  kind text not null default 'sticker' check (kind in ('sticker', 'meme')),
  image_url text not null,
  is_shared boolean not null default false,
  created_at timestamptz not null default now()
);

-- 8. USER GAMES
create table if not exists public.user_games (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  platform text,
  status text not null default 'playing' check (status in ('playing', 'completed', 'wishlist', 'dropped')),
  hours_played numeric(8, 1) not null default 0,
  rating integer check (rating between 1 and 10),
  cover_url text,
  is_favorite boolean not null default false,
  created_at timestamptz not null default now()
);

-- 9. TRACKS
create table if not exists public.tracks (
  id uuid primary key default gen_random_uuid(),
  uploader_id uuid references public.profiles(id) on delete set null,
  title text not null,
  artist text not null,
  duration_sec integer not null default 0,
  source_url text not null,
  cover_url text,
  is_public boolean not null default true,
  plays_count integer not null default 0,
  created_at timestamptz not null default now()
);

-- 10. PLAYLISTS
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  cover_url text,
  is_public boolean not null default false,
  created_at timestamptz not null default now()
);

-- 11. PLAYLIST TRACKS
create table if not exists public.playlist_tracks (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (playlist_id, track_id)
);

-- 12. BETS
create table if not exists public.bets (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade,
  creator_id uuid not null references public.profiles(id) on delete cascade,
  opponent_id uuid references public.profiles(id) on delete set null,
  title text not null,
  amount integer not null check (amount > 0),
  status text not null default 'open' check (status in ('open', 'accepted', 'settled', 'refunded', 'cancelled')),
  winner_id uuid references public.profiles(id) on delete set null,
  expires_at timestamptz not null default (now() + interval '24 hours'),
  settled_at timestamptz,
  created_at timestamptz not null default now()
);

-- 13. MISSIONS
create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  room_id uuid references public.rooms(id) on delete set null,
  code text not null,
  title text not null,
  description text,
  reward_pts integer not null default 50,
  progress integer not null default 0,
  target integer not null default 1,
  reward_claimed boolean not null default false,
  completed_at timestamptz,
  mission_date date not null default current_date,
  unique (user_id, code, mission_date)
);

-- 14. DAILY COOP GAMES
create table if not exists public.daily_coop_games (
  id uuid primary key default gen_random_uuid(),
  game_date date not null default current_date,
  title text not null,
  genre text,
  max_players integer not null default 4,
  description text,
  image_url text,
  external_url text,
  created_at timestamptz not null default now(),
  unique (game_date, title)
);

-- 15. PROFILE QUOTES
create table if not exists public.profile_quotes (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  quote_text text not null,
  created_at timestamptz not null default now()
);

-- 16. PTS LEDGER
create table if not exists public.pts_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  delta integer not null,
  balance_after integer not null,
  reason text not null,
  ref_id uuid,
  created_at timestamptz not null default now()
);

create index if not exists idx_pts_ledger_user on public.pts_ledger (user_id, created_at desc);

-- Helper functions for RLS
create or replace function public.is_room_member(target_room_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.room_members rm
    where rm.room_id = target_room_id
      and rm.user_id = auth.uid()
  );
$$;

create or replace function public.is_room_admin(target_room_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.room_members rm
    where rm.room_id = target_room_id
      and rm.user_id = auth.uid()
      and rm.role in ('owner', 'admin')
  ) or exists (
    select 1 from public.rooms r
    where r.id = target_room_id
      and r.created_by = auth.uid()
  );
$$;

-- Enable RLS on all tables
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.messages enable row level security;
alter table public.message_reactions enable row level security;
alter table public.stickers_and_memes enable row level security;
alter table public.user_games enable row level security;
alter table public.tracks enable row level security;
alter table public.playlists enable row level security;
alter table public.playlist_tracks enable row level security;
alter table public.bets enable row level security;
alter table public.missions enable row level security;
alter table public.daily_coop_games enable row level security;
alter table public.profile_quotes enable row level security;
alter table public.pts_ledger enable row level security;

-- PROFILES RLS
create policy "profiles_select_authenticated"
  on public.profiles for select
  to authenticated
  using (true);

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

revoke update on public.profiles from authenticated;
grant update (
  display_name,
  avatar_url,
  status,
  custom_status,
  bio,
  active_theme,
  steam_id,
  active_frame,
  active_title,
  profile_track_id,
  updated_at
) on public.profiles to authenticated;

-- FRIENDSHIPS RLS
create policy "friendships_select_own"
  on public.friendships for select
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

create policy "friendships_insert_requester"
  on public.friendships for insert
  to authenticated
  with check (auth.uid() = requester_id);

create policy "friendships_update_participant"
  on public.friendships for update
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id)
  with check (
    (auth.uid() = requester_id or auth.uid() = addressee_id)
    and (status <> 'accepted' or auth.uid() = addressee_id)
  );

create policy "friendships_delete_participant"
  on public.friendships for delete
  to authenticated
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- ROOMS RLS
create policy "rooms_select_member"
  on public.rooms for select
  to authenticated
  using (public.is_room_member(id) or created_by = auth.uid());

create policy "rooms_insert_authenticated"
  on public.rooms for insert
  to authenticated
  with check (created_by = auth.uid());

create policy "rooms_update_admin"
  on public.rooms for update
  to authenticated
  using (public.is_room_admin(id))
  with check (public.is_room_admin(id));

create policy "rooms_delete_admin"
  on public.rooms for delete
  to authenticated
  using (public.is_room_admin(id));

-- ROOM MEMBERS RLS
create policy "room_members_select_member"
  on public.room_members for select
  to authenticated
  using (public.is_room_member(room_id) or user_id = auth.uid());

create policy "room_members_insert_admin"
  on public.room_members for insert
  to authenticated
  with check (
    public.is_room_admin(room_id)
    and (
      role <> 'owner'
      or exists (
        select 1 from public.rooms r
        where r.id = room_id and r.created_by = auth.uid()
      )
    )
  );

create policy "room_members_update_self_or_admin"
  on public.room_members for update
  to authenticated
  using (user_id = auth.uid() or public.is_room_admin(room_id))
  with check (
    (
      public.is_room_admin(room_id)
      and (
        role <> 'owner'
        or exists (
          select 1 from public.rooms r
          where r.id = room_id and r.created_by = auth.uid()
        )
      )
    )
    or (user_id = auth.uid() and role = 'member')
  );

create policy "room_members_delete_self_or_admin"
  on public.room_members for delete
  to authenticated
  using (user_id = auth.uid() or public.is_room_admin(room_id));

revoke update on public.room_members from authenticated;
grant update (role, last_read_at) on public.room_members to authenticated;

-- MESSAGES RLS
create policy "messages_select_member"
  on public.messages for select
  to authenticated
  using (public.is_room_member(room_id));

create policy "messages_insert_member"
  on public.messages for insert
  to authenticated
  with check (public.is_room_member(room_id) and sender_id = auth.uid());

create policy "messages_update_sender"
  on public.messages for update
  to authenticated
  using (sender_id = auth.uid() and public.is_room_member(room_id));

create policy "messages_delete_sender_or_admin"
  on public.messages for delete
  to authenticated
  using (sender_id = auth.uid() or public.is_room_admin(room_id));

-- MESSAGE REACTIONS RLS
create policy "reactions_select_member"
  on public.message_reactions for select
  to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_room_member(m.room_id)
    )
  );

create policy "reactions_insert_member"
  on public.message_reactions for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_room_member(m.room_id)
    )
  );

create policy "reactions_delete_own"
  on public.message_reactions for delete
  to authenticated
  using (user_id = auth.uid());

-- STICKERS AND MEMES RLS
create policy "stickers_select_own_or_room"
  on public.stickers_and_memes for select
  to authenticated
  using (
    owner_id = auth.uid()
    or (is_shared = true and room_id is not null and public.is_room_member(room_id))
  );

create policy "stickers_insert_own_or_admin"
  on public.stickers_and_memes for insert
  to authenticated
  with check (
    owner_id = auth.uid()
    and (room_id is null or public.is_room_member(room_id))
    and (not is_shared or (room_id is not null and public.is_room_admin(room_id)))
  );

create policy "stickers_update_owner_or_admin"
  on public.stickers_and_memes for update
  to authenticated
  using (
    owner_id = auth.uid()
    or (room_id is not null and public.is_room_admin(room_id))
  )
  with check (
    (
      owner_id = auth.uid()
      or (room_id is not null and public.is_room_admin(room_id))
    )
    and (not is_shared or (room_id is not null and public.is_room_admin(room_id)))
  );

create policy "stickers_delete_owner_or_admin"
  on public.stickers_and_memes for delete
  to authenticated
  using (
    owner_id = auth.uid()
    or (room_id is not null and public.is_room_admin(room_id))
  );

-- USER GAMES RLS
create policy "user_games_select_authenticated"
  on public.user_games for select
  to authenticated
  using (true);

create policy "user_games_write_own"
  on public.user_games for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- TRACKS RLS
create policy "tracks_select_public_or_own"
  on public.tracks for select
  to authenticated
  using (is_public = true or uploader_id = auth.uid());

create policy "tracks_insert_own"
  on public.tracks for insert
  to authenticated
  with check (uploader_id = auth.uid());

create policy "tracks_update_own"
  on public.tracks for update
  to authenticated
  using (uploader_id = auth.uid());

create policy "tracks_delete_own"
  on public.tracks for delete
  to authenticated
  using (uploader_id = auth.uid());

-- PLAYLISTS & PLAYLIST TRACKS RLS
create policy "playlists_select_public_or_own"
  on public.playlists for select
  to authenticated
  using (is_public = true or owner_id = auth.uid());

create policy "playlists_write_own"
  on public.playlists for all
  to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

create policy "playlist_tracks_select_accessible"
  on public.playlist_tracks for select
  to authenticated
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and (p.is_public = true or p.owner_id = auth.uid())
    )
  );

create policy "playlist_tracks_write_own"
  on public.playlist_tracks for all
  to authenticated
  using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and p.owner_id = auth.uid()
    )
  );

-- BETS RLS (writes only via atomic SECURITY DEFINER RPCs)
revoke insert, update, delete on public.bets from authenticated;

create policy "bets_select_room_or_participant"
  on public.bets for select
  to authenticated
  using (
    creator_id = auth.uid()
    or opponent_id = auth.uid()
    or (room_id is not null and public.is_room_member(room_id))
  );

-- MISSIONS RLS
create policy "missions_select_own_or_room"
  on public.missions for select
  to authenticated
  using (
    user_id = auth.uid()
    or (room_id is not null and public.is_room_member(room_id))
  );

create policy "missions_write_own"
  on public.missions for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- DAILY COOP GAMES RLS
create policy "daily_coop_games_select_authenticated"
  on public.daily_coop_games for select
  to authenticated
  using (true);

-- PROFILE QUOTES RLS
create policy "profile_quotes_select_authenticated"
  on public.profile_quotes for select
  to authenticated
  using (true);

create policy "profile_quotes_insert_authenticated"
  on public.profile_quotes for insert
  to authenticated
  with check (author_id = auth.uid());

create policy "profile_quotes_delete_owner_or_author"
  on public.profile_quotes for delete
  to authenticated
  using (profile_id = auth.uid() or author_id = auth.uid());

-- PTS LEDGER RLS
create policy "pts_ledger_select_own"
  on public.pts_ledger for select
  to authenticated
  using (user_id = auth.uid());

-- ATOMIC POSTGRES FUNCTIONS & TRIGGERS

-- Trigger: create profile with 500 PTS on auth.users insert
create or replace function public.on_auth_user_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_handle text;
  clean_handle text;
  disp_name text;
begin
  raw_handle := coalesce(new.raw_user_meta_data ->> 'handle', '');
  clean_handle := lower(regexp_replace(raw_handle, '^@+', ''));
  if clean_handle !~ '^[a-z0-9_]{3,24}$' then
    clean_handle := 'user_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;

  disp_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    '@' || clean_handle
  );

  insert into public.profiles (id, handle, display_name, pts_balance)
  values (new.id, clean_handle, disp_name, 500);

  insert into public.pts_ledger (user_id, delta, balance_after, reason)
  values (new.id, 500, 500, 'starting_bonus');

  return new;
end;
$$;

drop trigger if exists trg_on_auth_user_created on auth.users;
create trigger trg_on_auth_user_created
  after insert on auth.users
  for each row execute function public.on_auth_user_created();

-- RPC: claim_daily_pts() -> +50 PTS/24h + safety floor to 100 PTS if balance is 0
create or replace function public.claim_daily_pts()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  prof public.profiles%rowtype;
  new_balance integer;
  delta_pts integer;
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

  if prof.last_daily_claim_at is not null
     and prof.last_daily_claim_at > now() - interval '24 hours' then
    raise exception 'Ежедневный бонус уже получен. Попробуйте позже';
  end if;

  if prof.pts_balance = 0 then
    new_balance := 100;
  else
    new_balance := prof.pts_balance + 50;
  end if;

  delta_pts := new_balance - prof.pts_balance;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      last_daily_claim_at = now(),
      updated_at = now()
  where id = uid;

  insert into public.pts_ledger (user_id, delta, balance_after, reason)
  values (uid, delta_pts, new_balance, 'daily_claim');

  return jsonb_build_object(
    'pts_balance', new_balance,
    'delta', delta_pts,
    'last_daily_claim_at', now()
  );
end;
$$;

-- RPC: spend_pts(amount, reason) -> atomic deduction, throws if insufficient
create or replace function public.spend_pts(amount integer, reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  current_balance integer;
  new_balance integer;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if amount is null or amount <= 0 then
    raise exception 'Сумма списания должна быть положительной';
  end if;

  select pts_balance into current_balance
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if current_balance < amount then
    raise exception 'Недостаточно PTS';
  end if;

  new_balance := current_balance - amount;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      updated_at = now()
  where id = uid;

  insert into public.pts_ledger (user_id, delta, balance_after, reason)
  values (uid, -amount, new_balance, coalesce(nullif(trim(reason), ''), 'spend'));

  return new_balance;
end;
$$;

-- RPC: create_bet(room_id, opponent_id, condition, amount) -> atomic escrow deduction
create or replace function public.create_bet(
  p_room_id uuid,
  p_opponent_id uuid,
  p_condition text,
  p_amount integer
)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  current_balance integer;
  new_balance integer;
  created_bet public.bets%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Сумма ставки должна быть положительной';
  end if;

  if p_opponent_id is not null and p_opponent_id = uid then
    raise exception 'Нельзя заключить ставку с самим собой';
  end if;

  if p_room_id is not null and not public.is_room_member(p_room_id) then
    raise exception 'Нет доступа к выбранной комнате';
  end if;

  select pts_balance into current_balance
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if current_balance < p_amount then
    raise exception 'Недостаточно PTS для создания ставки';
  end if;

  new_balance := current_balance - p_amount;
  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      updated_at = now()
  where id = uid;

  insert into public.bets (room_id, creator_id, opponent_id, title, amount, status)
  values (p_room_id, uid, p_opponent_id, coalesce(nullif(trim(p_condition), ''), 'Ставка'), p_amount, 'open')
  returning * into created_bet;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, -p_amount, new_balance, 'bet_escrow', created_bet.id);

  return created_bet;
end;
$$;

-- RPC: accept_bet(bet_id) -> atomic escrow deduction from opponent
create or replace function public.accept_bet(p_bet_id uuid)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  b public.bets%rowtype;
  current_balance integer;
  new_balance integer;
  updated_bet public.bets%rowtype;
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

  if b.status <> 'open' then
    raise exception 'Ставка уже принята или закрыта';
  end if;

  if b.creator_id = uid then
    raise exception 'Нельзя принять собственную ставку';
  end if;

  if b.opponent_id is not null and b.opponent_id <> uid then
    raise exception 'Эта ставка адресована другому игроку';
  end if;

  if b.room_id is not null and not public.is_room_member(b.room_id) then
    raise exception 'Нет доступа к комнате ставки';
  end if;

  select pts_balance into current_balance
  from public.profiles
  where id = uid
  for update;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  if current_balance < b.amount then
    raise exception 'Недостаточно PTS для принятия ставки';
  end if;

  new_balance := current_balance - b.amount;
  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.profiles
  set pts_balance = new_balance,
      updated_at = now()
  where id = uid;

  update public.bets
  set opponent_id = uid,
      status = 'accepted'
  where id = b.id
  returning * into updated_bet;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, -b.amount, new_balance, 'bet_escrow', b.id);

  return updated_bet;
end;
$$;

-- RPC: settle_bet(bet_id, winner_id) -> settles bet or refunds after 24h / creator cancel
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
  new_creator_bal integer;
  new_opp_bal integer;
  new_win_bal integer;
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
  set pts_balance = pts_balance + payout,
      updated_at = now()
  where id = p_winner_id
  returning pts_balance into new_win_bal;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (p_winner_id, payout, new_win_bal, 'bet_win', b.id);

  update public.bets
  set status = 'settled',
      winner_id = p_winner_id,
      settled_at = now()
  where id = b.id;

  return jsonb_build_object(
    'status', 'settled',
    'bet_id', b.id,
    'winner_id', p_winner_id,
    'payout', payout
  );
end;
$$;

-- RPC: respond_to_game_invite(p_message_id, p_choice) -> atomic metadata.responses update for any room member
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

  update public.messages
  set metadata = new_metadata
  where id = p_message_id;

  return new_metadata;
end;
$$;

-- RPC: complete_mission(p_mission_id) -> atomic mission completion + PTS reward
create or replace function public.complete_mission(p_mission_id uuid)
returns public.missions
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  m public.missions%rowtype;
  new_balance integer;
  updated_mission public.missions%rowtype;
begin
  if uid is null then
    raise exception 'Требуется авторизация';
  end if;

  select * into m
  from public.missions
  where id = p_mission_id
  for update;

  if not found then
    raise exception 'Миссия не найдена';
  end if;

  if m.user_id <> uid and (m.room_id is null or not public.is_room_member(m.room_id)) then
    raise exception 'Нет доступа к миссии';
  end if;

  if m.reward_claimed then
    raise exception 'Награда за миссию уже получена';
  end if;

  perform set_config('app.bypass_profile_guard', 'on', true);

  update public.missions
  set completed_at = now(),
      progress = 100,
      reward_claimed = true
  where id = m.id
  returning * into updated_mission;

  update public.profiles
  set pts_balance = pts_balance + m.reward_pts,
      updated_at = now()
  where id = uid
  returning pts_balance into new_balance;

  if not found then
    raise exception 'Профиль не найден';
  end if;

  insert into public.pts_ledger (user_id, delta, balance_after, reason, ref_id)
  values (uid, m.reward_pts, new_balance, 'mission_reward', m.id);

  return updated_mission;
end;
$$;

-- Realtime publication & replica identity
alter table public.messages replica identity full;
alter publication supabase_realtime add table public.messages, public.message_reactions, public.bets, public.profiles;
