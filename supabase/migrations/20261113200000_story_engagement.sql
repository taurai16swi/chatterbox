begin;

create table public.story_views (
  story_id uuid not null references public.user_stories (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key (story_id, viewer_id)
);
create index story_views_viewer_idx on public.story_views (viewer_id, story_id);

create function public.prepare_story_view_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or new.viewer_id is distinct from (select auth.uid()) then
    raise exception using errcode = '42501', message = 'Story viewer is not allowed';
  end if;

  if not exists (
    select 1
    from public.user_stories as story
    where story.id = new.story_id
      and story.user_id <> new.viewer_id
      and public.can_view_user_story(story.user_id, story.expires_at)
  ) then
    raise exception using errcode = '42501', message = 'Story is unavailable';
  end if;

  new.viewed_at := pg_catalog.now();
  return new;
end;
$$;
create trigger story_views_prepare_insert
  before insert on public.story_views
  for each row execute function public.prepare_story_view_insert();

alter table public.story_views enable row level security;
revoke all on public.story_views from public, anon, authenticated;
grant select, insert on public.story_views to authenticated;

create policy "story authors and viewers read active views"
  on public.story_views for select to authenticated
  using (
    exists (
      select 1
      from public.user_stories as story
      where story.id = story_views.story_id
        and story.expires_at > (select pg_catalog.now())
        and public.can_view_user_story(story.user_id, story.expires_at)
        and (story.user_id = (select auth.uid()) or story_views.viewer_id = (select auth.uid()))
    )
  );
create policy "contacts record their story views"
  on public.story_views for insert to authenticated
  with check (
    viewer_id = (select auth.uid())
    and exists (
      select 1
      from public.user_stories as story
      where story.id = story_views.story_id
        and story.user_id <> (select auth.uid())
        and public.can_view_user_story(story.user_id, story.expires_at)
    )
  );

create table public.story_reactions (
  story_id uuid not null references public.user_stories (id) on delete cascade,
  reactor_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null check (reaction in ('❤️', '😂', '🔥', '👏', '👍', '🥰', '😮', '🎉')),
  created_at timestamptz not null default now(),
  primary key (story_id, reactor_id)
);
create index story_reactions_reactor_idx on public.story_reactions (reactor_id, story_id);

alter table public.story_reactions enable row level security;
revoke all on public.story_reactions from public, anon, authenticated;
grant select on public.story_reactions to authenticated;

create policy "authors and reactors read active story reactions"
  on public.story_reactions for select to authenticated
  using (
    exists (
      select 1
      from public.user_stories as story
      where story.id = story_reactions.story_id
        and story.expires_at > (select pg_catalog.now())
        and public.can_view_user_story(story.user_id, story.expires_at)
        and (story.user_id = (select auth.uid()) or story_reactions.reactor_id = (select auth.uid()))
    )
  );

create function public.toggle_story_reaction(target_story_id uuid, requested_reaction text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := auth.uid();
  author_id uuid;
  expiration timestamptz;
  current_reaction text;
begin
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if requested_reaction is null or requested_reaction not in ('❤️', '😂', '🔥', '👏', '👍', '🥰', '😮', '🎉') then
    raise exception using errcode = '22023', message = 'Reaction is not supported';
  end if;

  select story.user_id, story.expires_at
    into author_id, expiration
    from public.user_stories as story
    where story.id = target_story_id;
  if author_id is null
    or author_id = actor_id
    or expiration <= pg_catalog.now()
    or not public.can_view_user_story(author_id, expiration)
  then
    raise exception using errcode = '42501', message = 'Story is unavailable';
  end if;

  select story_reaction.reaction
    into current_reaction
    from public.story_reactions as story_reaction
    where story_reaction.story_id = target_story_id
      and story_reaction.reactor_id = actor_id;

  if current_reaction = requested_reaction then
    delete from public.story_reactions
      where story_id = target_story_id and reactor_id = actor_id;
    return null;
  end if;

  insert into public.story_reactions (story_id, reactor_id, reaction)
  values (target_story_id, actor_id, requested_reaction)
  on conflict (story_id, reactor_id)
  do update set reaction = excluded.reaction, created_at = pg_catalog.now();
  return requested_reaction;
end;
$$;
revoke all on function public.toggle_story_reaction(uuid, text) from public, anon;
grant execute on function public.toggle_story_reaction(uuid, text) to authenticated;

commit;
