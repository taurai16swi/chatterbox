begin;

create table public.post_views (
  post_id uuid not null references public.posts (id) on delete cascade,
  viewer_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default pg_catalog.now(),
  primary key (post_id, viewer_id)
);
create index post_views_viewer_recent_idx on public.post_views (viewer_id, created_at desc);
alter table public.post_views enable row level security;
revoke all on public.post_views from public, anon, authenticated;

create or replace function public.record_reel_view(target_post_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := (select auth.uid());
begin
  if current_user_id is null or not public.can_view_post(target_post_id) then
    return false;
  end if;

  insert into public.post_views (post_id, viewer_id)
  select post.id, current_user_id
  from public.posts post
  where post.id = target_post_id
    and post.post_type = 'reel'
    and post.archived_at is null
    and post.user_id <> current_user_id
  on conflict (post_id, viewer_id) do nothing;

  return found;
end;
$$;
revoke all on function public.record_reel_view(uuid) from public, anon;
grant execute on function public.record_reel_view(uuid) to authenticated;

create or replace function public.list_visible_reel_view_counts(requested_post_ids uuid[])
returns table (post_id uuid, view_count integer)
language sql
stable
security definer
set search_path = ''
as $$
  select post.id, pg_catalog.count(views.viewer_id)::integer
  from public.posts post
  left join public.post_views views on views.post_id = post.id
  where post.id = any(coalesce(requested_post_ids, array[]::uuid[]))
    and post.post_type = 'reel'
    and public.can_view_post(post.id)
  group by post.id;
$$;
revoke all on function public.list_visible_reel_view_counts(uuid[]) from public, anon;
grant execute on function public.list_visible_reel_view_counts(uuid[]) to authenticated;

commit;
