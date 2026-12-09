begin;

-- Derive the post author from the authenticated JWT. The INSERT RLS policy
-- still verifies ownership; omitting user_id avoids a mismatch between an
-- app server's user lookup and the JWT PostgREST uses for row security.
alter table public.posts
  alter column user_id set default auth.uid();

commit;
