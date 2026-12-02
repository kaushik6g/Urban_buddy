begin;

create or replace function public.capture_report_community() returns trigger
language plpgsql set search_path = '' as $$
begin
  select community_id into new.community_id from public.users
  where id = new.created_by for share;
  if new.community_id is null then
    raise exception using errcode='UB001', message='Join a community before submitting a report.';
  end if;
  return new;
end;
$$;
create or replace function public.switch_community(member_id uuid, target_id uuid, confirmed boolean)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  previous_id uuid;
  report_id uuid;
begin
  select community_id into previous_id from public.users
  where id = member_id and role = 'user' for update;
  if not found then return 'forbidden'; end if;
  if previous_id = target_id then return 'unchanged'; end if;
  if previous_id is not null then
    if confirmed is distinct from true then return 'confirmation_required'; end if;
    for report_id in select id from public.complaints where created_by = member_id and community_id = previous_id order by id loop
      perform public.archive_complaint(report_id, member_id);
    end loop;
  end if;
  update public.users set community_id = target_id where id = member_id;
  return 'updated';
end;
$$;

drop index if exists public.complaints_one_active_report;
create unique index complaints_one_active_report
on public.complaints (community_id, created_by, category, pg_catalog.md5(title), latitude, longitude)
where status in ('Pending', 'Approved', 'In Progress');

create or replace function public.has_active_complaint(p_reporter uuid, p_title text, p_category text,
  p_latitude double precision, p_longitude double precision)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists (
    select 1 from public.complaints
    where community_id = (select community_id from public.users where id=p_reporter)
      and created_by = p_reporter and category = p_category
      and pg_catalog.md5(title) = pg_catalog.md5(p_title)
      and title collate "C" = p_title
      and latitude = p_latitude and longitude = p_longitude
      and status in ('Pending', 'Approved', 'In Progress')
  );
$$;

revoke all on function public.has_active_complaint(uuid,text,text,double precision,double precision)
  from public, anon, authenticated;
grant execute on function public.has_active_complaint(uuid,text,text,double precision,double precision)
  to service_role;

create view public.community_member_scores with (security_invoker = true) as
select u.id, u.name, u.community_id, u.created_at, coalesce(sum(c.earned_points),0)::bigint as points
from public.users u left join public.complaints c
  on c.created_by=u.id and c.community_id=u.community_id
where u.role='user' and u.community_id is not null
group by u.id;
revoke all on public.community_member_scores from public, anon, authenticated;
grant select on public.community_member_scores to service_role;
commit;
