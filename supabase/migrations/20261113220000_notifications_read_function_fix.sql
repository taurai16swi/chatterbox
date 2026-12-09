begin;

create or replace function public.mark_my_notifications_read(notification_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  changed_count integer;
begin
  if current_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required';
  end if;
  if notification_ids is not null and pg_catalog.cardinality(notification_ids) > 100 then
    raise exception using errcode = '22023', message = 'Too many notifications were requested';
  end if;

  update public.user_notifications as notification
    set read_at = pg_catalog.now()
    where notification.recipient_id = current_user_id
      and notification.read_at is null
      and (notification_ids is null or notification.id = any(notification_ids));
  get diagnostics changed_count = row_count;
  return changed_count;
end;
$$;

revoke all on function public.mark_my_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_my_notifications_read(uuid[]) to authenticated;

commit;
