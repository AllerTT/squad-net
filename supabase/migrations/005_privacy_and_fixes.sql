-- SQUAD_NET Privacy RLS & Realtime Publication Fixes
-- 005_privacy_and_fixes.sql (Idempotent migration)

-- 1. Restrict user_games SELECT to own games or accepted friends' games
drop policy if exists "user_games_select_authenticated" on public.user_games;
drop policy if exists "user_games_select_own_or_friends" on public.user_games;

create policy "user_games_select_own_or_friends"
  on public.user_games for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
      from public.friendships f
      where f.status = 'accepted'
        and (
          (f.requester_id = auth.uid() and f.addressee_id = user_games.user_id)
          or (f.addressee_id = auth.uid() and f.requester_id = user_games.user_id)
        )
    )
  );

-- 2. Restrict tracks SELECT to own tracks or public tracks of accepted friends
drop policy if exists "tracks_select_public_or_own" on public.tracks;
drop policy if exists "tracks_select_own_or_friends" on public.tracks;

create policy "tracks_select_own_or_friends"
  on public.tracks for select
  to authenticated
  using (
    uploader_id = auth.uid()
    or (
      is_public = true
      and uploader_id is not null
      and exists (
        select 1
        from public.friendships f
        where f.status = 'accepted'
          and (
            (f.requester_id = auth.uid() and f.addressee_id = tracks.uploader_id)
            or (f.addressee_id = auth.uid() and f.requester_id = tracks.uploader_id)
          )
      )
    )
  );

-- 3. Add room_members, friendships (and user_games) to supabase_realtime publication idempotently
do $$
begin
  alter publication supabase_realtime add table public.room_members;
exception
  when duplicate_object then null;
end
$$;

do $$
begin
  alter publication supabase_realtime add table public.friendships;
exception
  when duplicate_object then null;
end
$$;

do $$
begin
  alter publication supabase_realtime add table public.user_games;
exception
  when duplicate_object then null;
end
$$;

-- 4. Fix save_chat_media_to_memes: truncate title to 80 chars and store personal archive with room_id = null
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

  clean_title := left(
    coalesce(
      nullif(trim(p_title), ''),
      nullif(trim(msg.content), ''),
      'Мем из чата'
    ),
    80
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
    null,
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
