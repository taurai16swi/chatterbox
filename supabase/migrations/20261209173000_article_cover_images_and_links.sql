begin;

alter table public.posts
  add column article_links text[] not null default '{}'::text[];

create function public.is_valid_article_links(links text[])
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(
    pg_catalog.cardinality(links) <= 5
    and pg_catalog.array_position(links, null) is null
    and coalesce((
      select pg_catalog.bool_and(
        pg_catalog.char_length(link) between 1 and 2048
        and link ~* '^https?://[^[:space:]]+$'
        and link !~* '^https?://[^/?#]+@'
      )
      from pg_catalog.unnest(links) as item(link)
    ), true),
    false
  );
$$;
grant execute on function public.is_valid_article_links(text[]) to authenticated;

alter table public.posts drop constraint posts_content_matches_type;
alter table public.posts add constraint posts_content_matches_type check (
  (post_type = 'article'
    and article_title is not null and pg_catalog.char_length(article_title) between 1 and 180
    and article_body is not null and pg_catalog.char_length(article_body) between 1 and 20000
    and public.is_valid_article_links(article_links)
    and (
      (media_path is null and media_mime_type is null and media_size is null)
      or (
        media_path = user_id::text || '/' || id::text || '/media'
        and media_mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif')
        and media_size between 1 and 52428800
      )
    ))
  or
  (post_type in ('post', 'reel')
    and media_path = user_id::text || '/' || id::text || '/media'
    and media_mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'video/mp4', 'video/webm')
    and media_size between 1 and 52428800
    and article_title is null and article_body is null
    and pg_catalog.cardinality(article_links) = 0)
);

commit;
