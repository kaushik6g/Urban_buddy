begin;

create or replace function public.capture_report_community() returns trigger
language plpgsql set search_path = '' as $$
declare member_community uuid;
begin
  select community_id into member_community from public.users
    where id = new.created_by for share;
  if member_community is null then
    raise exception using errcode='UB001', message='Join a community before submitting a report.';
  end if;
  if new.community_id is not null and new.community_id <> member_community then
    raise exception using errcode='UB003', message='The report community has changed.';
  end if;
  new.community_id := member_community;
  return new;
end;
$$;

create function public.member_report_summary(p_member uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('counts', (
    select jsonb_build_object('total', count(*), 'Approved', count(*) filter (where status='Approved'),
      'Rejected', count(*) filter (where status='Rejected'), 'inProgress', count(*) filter (where status='In Progress'),
      'resolved', count(*) filter (where status='Resolved'))
    from public.complaints where created_by=p_member
  ), 'recent', coalesce((
    select jsonb_agg(to_jsonb(r) order by r."createdAt" desc, r.id desc) from (
      select id, title, category, status, created_at as "createdAt", admin_note as "rejectNote", progress_note as "progressNote"
      from public.complaints where created_by=p_member order by created_at desc, id desc limit 5
    ) r
  ), '[]'::jsonb));
$$;
revoke all on function public.member_report_summary(uuid) from public, anon, authenticated;
grant execute on function public.member_report_summary(uuid) to service_role;

create table public.report_photo_cleanup (
  photo text primary key,
  available_at timestamptz not null default now()
);
create index report_photo_cleanup_due on public.report_photo_cleanup(available_at);
alter table public.report_photo_cleanup enable row level security;
revoke all on public.report_photo_cleanup from public, anon, authenticated;
grant select, insert, update, delete on public.report_photo_cleanup to service_role;

create function public.queue_deleted_report_photos() returns trigger language plpgsql set search_path='' as $$
begin
  insert into public.report_photo_cleanup(photo)
    select photo from jsonb_array_elements_text(coalesce(old.image_urls,'[]') || jsonb_build_array(old.image_url)) as images(photo)
    where photo <> '' on conflict do nothing;
  return old;
end;
$$;
create trigger queue_deleted_report_photos after delete on public.complaints
for each row execute function public.queue_deleted_report_photos();

-- A crashed worker leaves a finite lease. Storage deletion is idempotent.
create function public.claim_report_photos() returns table(photo text)
language sql volatile set search_path='' as $$
  with due as (
    select q.photo from public.report_photo_cleanup q where q.available_at <= now()
    order by q.available_at, q.photo limit 32 for update skip locked
  )
  update public.report_photo_cleanup q set available_at=now() + interval '5 minutes'
    from due where due.photo=q.photo returning q.photo;
$$;
revoke all on function public.claim_report_photos() from public, anon, authenticated;
grant execute on function public.claim_report_photos() to service_role;
commit;
