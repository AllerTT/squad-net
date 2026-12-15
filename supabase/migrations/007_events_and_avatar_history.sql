-- 007_events_and_avatar_history.sql
-- Adds interactive room mission claiming + avatar history with 30-day auto-expiry.

-- 1. Extend missions for shared room events (auto + first-to-win game missions)
alter table public.missions
  add column if not exists kind text not null default 'game',
  add column if not exists auto_rule text,
  add column if not exists claimed_by uuid references public.profiles(id) on delete set null,
  add column if not exists claimed_by_handle text,
  add column if not exists ai_verdict text,
  add column if not exists expires_at timestamptz;

create or replace function public.claim_room_mission(
  p_mission_id uuid,
  p_verdict text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_handle text;
  v_mission public.missions%rowtype;
  v_new_balance integer;
begin
  if v_caller is null then
    raise exception 'Требуется авторизация';
  end if;

  select * into v_mission
  from public.missions
  where id = p_mission_id
  for update;

  if not found then
    raise exception 'Миссия не найдена';
  end if;

  if v_mission.user_id <> v_caller and (
    v_mission.room_id is null or not public.is_room_member(v_mission.room_id)
  ) then
    raise exception 'Нет доступа к этой миссии';
  end if;

  if v_mission.reward_claimed then
    return jsonb_build_object(
      'claimed', false,
      'already_claimed_by', coalesce(v_mission.claimed_by_handle, 'другим игроком')
    );
  end if;

  if v_mission.expires_at is not null and v_mission.expires_at < now() then
    raise exception 'Время на выполнение миссии истекло';
  end if;

  select handle into v_handle from public.profiles where id = v_caller;

  update public.missions
  set
    reward_claimed = true,
    progress = target,
    completed_at = now(),
    claimed_by = v_caller,
    claimed_by_handle = v_handle,
    ai_verdict = p_verdict
  where id = p_mission_id;

  update public.profiles
  set pts_balance = pts_balance + v_mission.reward_pts,
      updated_at = now()
  where id = v_caller
  returning pts_balance into v_new_balance;

  insert into public.pts_ledger (user_id, delta, reason, ref_id)
  values (v_caller, v_mission.reward_pts, 'mission_event', p_mission_id);

  return jsonb_build_object(
    'claimed', true,
    'reward_pts', v_mission.reward_pts,
    'new_balance', v_new_balance,
    'claimed_by_handle', v_handle
  );
end;
$$;

grant execute on function public.claim_room_mission(uuid, text) to authenticated;

-- 2. Avatar history table (30-day expiry for inactive avatars)
create table if not exists public.avatar_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  avatar_url text not null,
  is_current boolean not null default true,
  deactivated_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_avatar_history_user_created
  on public.avatar_history (user_id, created_at desc);

alter table public.avatar_history enable row level security;

drop policy if exists "avatar_history_own" on public.avatar_history;
create policy "avatar_history_own"
  on public.avatar_history for all
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
