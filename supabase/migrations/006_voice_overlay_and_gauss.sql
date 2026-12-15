-- 006_voice_overlay_and_gauss.sql
-- Adds playing_game status, Gauss auto-events per channel, and smart ownership transfer / leave RPCs.

-- 1. Playing game status on profiles
alter table public.profiles
  add column if not exists playing_game text;

grant update (playing_game) on public.profiles to authenticated;

-- 2. Gauss auto-events / polls per room
alter table public.rooms
  add column if not exists gauss_auto_enabled boolean not null default false;

alter table public.rooms
  add column if not exists gauss_last_auto_at timestamptz;

-- 3. Transfer room ownership RPC
create or replace function public.transfer_room_ownership(
  p_room_id uuid,
  p_new_owner_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_is_owner boolean;
  v_target_exists boolean;
begin
  if v_caller is null then
    raise exception 'Требуется авторизация';
  end if;

  select (
    exists (
      select 1 from public.rooms r
      where r.id = p_room_id and r.created_by = v_caller
    )
    or exists (
      select 1 from public.room_members rm
      where rm.room_id = p_room_id and rm.user_id = v_caller and rm.role = 'owner'
    )
  ) into v_is_owner;

  if not coalesce(v_is_owner, false) then
    raise exception 'Только владелец канала может передать права';
  end if;

  if p_new_owner_id = v_caller then
    return;
  end if;

  select exists (
    select 1 from public.room_members rm
    where rm.room_id = p_room_id and rm.user_id = p_new_owner_id
  ) into v_target_exists;

  if not coalesce(v_target_exists, false) then
    raise exception 'Пользователь не является участником канала';
  end if;

  update public.room_members
  set role = 'member'
  where room_id = p_room_id and user_id = v_caller;

  update public.room_members
  set role = 'owner'
  where room_id = p_room_id and user_id = p_new_owner_id;

  update public.rooms
  set created_by = p_new_owner_id
  where id = p_room_id;
end;
$$;

grant execute on function public.transfer_room_ownership(uuid, uuid) to authenticated;

-- 4. Smart leave room RPC (auto-transfers ownership to first invited regular member, ignoring admins)
create or replace function public.leave_room_smart(p_room_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := auth.uid();
  v_is_owner boolean;
  v_next_owner uuid;
begin
  if v_caller is null then
    raise exception 'Требуется авторизация';
  end if;

  select (
    exists (
      select 1 from public.rooms r
      where r.id = p_room_id and r.created_by = v_caller
    )
    or exists (
      select 1 from public.room_members rm
      where rm.room_id = p_room_id and rm.user_id = v_caller and rm.role = 'owner'
    )
  ) into v_is_owner;

  if coalesce(v_is_owner, false) then
    -- Prefer first invited regular member (role = 'member', admins excluded)
    select rm.user_id into v_next_owner
    from public.room_members rm
    where rm.room_id = p_room_id
      and rm.user_id <> v_caller
      and rm.role = 'member'
    order by rm.joined_at asc
    limit 1;

    -- Fallback to any remaining member if no regular members exist
    if v_next_owner is null then
      select rm.user_id into v_next_owner
      from public.room_members rm
      where rm.room_id = p_room_id
        and rm.user_id <> v_caller
      order by rm.joined_at asc
      limit 1;
    end if;

    if v_next_owner is not null then
      update public.room_members
      set role = 'owner'
      where room_id = p_room_id and user_id = v_next_owner;

      update public.rooms
      set created_by = v_next_owner
      where id = p_room_id;

      delete from public.room_members
      where room_id = p_room_id and user_id = v_caller;

      return jsonb_build_object('action', 'transferred', 'new_owner_id', v_next_owner);
    else
      delete from public.rooms
      where id = p_room_id;

      return jsonb_build_object('action', 'deleted_empty');
    end if;
  else
    delete from public.room_members
    where room_id = p_room_id and user_id = v_caller;

    return jsonb_build_object('action', 'left');
  end if;
end;
$$;

grant execute on function public.leave_room_smart(uuid) to authenticated;
