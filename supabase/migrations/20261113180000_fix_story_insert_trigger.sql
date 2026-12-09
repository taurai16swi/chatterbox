begin;

create or replace function public.prepare_user_story_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or new.user_id is distinct from (select auth.uid()) then
    raise exception using errcode = '42501', message = 'Story author is not allowed';
  end if;

  new.caption := pg_catalog.btrim(coalesce(new.caption, ''));
  new.created_at := pg_catalog.now();
  new.expires_at := new.created_at + interval '24 hours';
  return new;
end;
$$;

commit;
