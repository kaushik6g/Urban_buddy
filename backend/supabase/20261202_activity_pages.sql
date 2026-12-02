begin;
create index updates_by_member_complaint on public.complaint_updates(user_id,complaint_id,id desc);
create index updates_by_member_id on public.complaint_updates(user_id,id desc);
create function public.member_activity_page(p_user uuid,p_before bigint)
returns table(id bigint,complaint_id uuid,title text,status text,note text,points_change integer,created_at timestamptz,previous_status text)
language sql stable set search_path='' as $$
  select e.id,e.complaint_id,e.title,e.status,e.note,e.points_change,e.created_at,
    (select older.status from public.complaint_updates older
     where older.user_id=e.user_id and older.complaint_id=e.complaint_id and older.id<e.id
     order by older.id desc limit 1)
  from public.complaint_updates e
  where e.user_id=p_user and (p_before is null or e.id<p_before)
  order by e.id desc limit 4;
$$;
revoke all on function public.member_activity_page(uuid,bigint) from public,anon,authenticated;
grant execute on function public.member_activity_page(uuid,bigint) to service_role;
commit;
