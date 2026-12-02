begin;
-- Only ambiguous writes need a cancellation marker. Both paths lock the same
-- report ID before deciding whether a row may still be inserted.
create table public.cancelled_report_writes (id uuid primary key);
alter table public.cancelled_report_writes enable row level security;
revoke all on public.cancelled_report_writes from public, anon, authenticated;
grant select, insert on public.cancelled_report_writes to service_role;

create function public.guard_report_write() returns trigger language plpgsql set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.id::text, 0));
  if exists(select 1 from public.cancelled_report_writes where id=new.id) then
    raise exception using errcode='UB002', message='Report submission was cancelled.';
  end if;
  return new;
end;
$$;
create trigger guard_report_write before insert on public.complaints
for each row execute function public.guard_report_write();

create function public.reconcile_report_write(p_id uuid) returns boolean
language plpgsql volatile set search_path='' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_id::text, 0));
  if exists(select 1 from public.complaints where id=p_id) then return true; end if;
  insert into public.cancelled_report_writes values(p_id) on conflict do nothing;
  return false;
end;
$$;
revoke all on function public.reconcile_report_write(uuid) from public,anon,authenticated;
grant execute on function public.reconcile_report_write(uuid) to service_role;
commit;
