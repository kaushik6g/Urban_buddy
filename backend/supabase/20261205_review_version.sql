begin;

alter table public.complaints add column review_version integer not null default 0;

create function public.advance_review_version() returns trigger language plpgsql set search_path='' as $$
begin
  new.review_version := old.review_version + 1;
  return new;
end;
$$;
create trigger advance_review_version before update on public.complaints
for each row execute function public.advance_review_version();

create function public.review_versioned_complaint(
  p_admin uuid, p_report uuid, p_expected text, p_status text, p_note text, p_version integer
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
  where id = p_report and community_id = reviewer_community and status = p_expected and review_version = p_version returning *;
end; $$;

revoke all on function public.review_versioned_complaint(uuid,uuid,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.review_versioned_complaint(uuid,uuid,text,text,text,integer) to service_role;
commit;
