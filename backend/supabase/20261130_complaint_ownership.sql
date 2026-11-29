begin;

-- Older rows have no reliable membership history. Keep their ownership unknown
-- until an operator verifies the original community from independent records.
alter table public.complaints add column community_id uuid references public.communities(id);
create index complaints_community_recent on public.complaints(community_id, created_at desc, id desc);

create function public.capture_report_community() returns trigger
language plpgsql set search_path = '' as $$
begin
  select community_id into new.community_id from public.users
  where id = new.created_by for share;
  return new;
end;
$$;
create trigger capture_report_community before insert on public.complaints
for each row execute function public.capture_report_community();

create or replace function public.review_community_complaint(
  p_admin uuid, p_report uuid, p_expected text, p_status text, p_note text
) returns setof public.complaints language plpgsql security invoker set search_path = '' as $$
declare
  reviewer_community uuid;
begin
  select community_id into reviewer_community from public.users
  where id = p_admin and role = 'admin' for share;
  if reviewer_community is null then return; end if;
  return query update public.complaints set
    status = p_status,
    reviewed_at = case when p_expected = 'Pending' then now() else reviewed_at end,
    updated_at = now(),
    admin_note = case when p_status = 'Rejected' then p_note else admin_note end,
    progress_note = case when p_expected <> 'Pending' then p_note else progress_note end
  where id = p_report and community_id = reviewer_community and status = p_expected returning *;
end; $$;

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
    for report_id in select id from public.complaints where created_by = member_id order by id loop
      perform public.archive_complaint(report_id, member_id);
    end loop;
  end if;
  update public.users set community_id = target_id where id = member_id;
  return 'updated';
end;
$$;

commit;
