begin;
create index if not exists complaints_member_recent on public.complaints(created_by, created_at desc);
create index if not exists complaints_community_status_recent on public.complaints(community_id, status, created_at desc, id desc);
create index if not exists invites_community_expiry on public.community_invites(community_id, expires_at desc);
create index if not exists complaints_public_recent on public.complaints(created_at desc)
  where status in ('Approved', 'In Progress', 'Resolved');
commit;
