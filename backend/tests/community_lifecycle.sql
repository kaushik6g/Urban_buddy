-- Run after all migrations in an isolated database. No fixture survives.
begin;
do $$
declare
  a jsonb := public.register_community_admin('Admin A','a@example.invalid','fixture','A','TESTA');
  b jsonb := public.register_community_admin('Admin B','b@example.invalid','fixture','B','TESTB');
  member uuid;
  report uuid;
  report_b uuid;
  delayed uuid := gen_random_uuid();
  row_count integer;
  summary jsonb;
begin
  begin
    perform public.register_community_admin('Duplicate','retry@example.invalid','fixture','A2','TESTA');
    raise exception 'duplicate code accepted';
  exception when unique_violation then null;
  end;
  assert not exists(select 1 from public.users where email='retry@example.invalid');
  insert into public.users(name,email,password,community_id)
    values('Member','member@example.invalid','fixture',(a->>'community_id')::uuid) returning id into member;
  insert into public.complaints(title,description,category,latitude,longitude,created_by)
    select 'Report ' || n,'Test description','Other',0,0,member from generate_series(1,10) n;
  select id into strict report from public.complaints where created_by=member and title='Report 1';
  -- Two review tabs read the same initial version.
  insert into public.complaints(title,description,category,latitude,longitude,created_by)
    values ('Version fixture','Description','Other',0,0,member) returning id into report_b;
  assert exists(select from public.review_versioned_complaint((a->>'id')::uuid,report_b,'Pending','Approved','',0));
  assert exists(select from public.review_versioned_complaint((a->>'id')::uuid,report_b,'Approved','In Progress','Working',1));
  assert not exists(select from public.review_versioned_complaint((a->>'id')::uuid,report_b,'In Progress','Resolved','Stale',1));
  delete from public.complaints where id=report_b;
  delete from public.complaint_updates where complaint_id=report_b;
  update public.users set points=0 where id=member;
  assert public.reconcile_report_write(report);
  assert not public.reconcile_report_write(delayed);
  begin
    insert into public.complaints(id,title,description,category,latitude,longitude,created_by)
      values(delayed,'Delayed write','Description','Other',0,0,member);
    raise exception 'Cancelled insert committed';
  exception when sqlstate 'UB002' then null;
  end;
  summary := public.community_dashboard((a->>'id')::uuid);
  assert (summary->'stats'->>'total')::integer=10;
  assert jsonb_array_length(summary->'recent')=8;
  update public.users set community_id=null where id=member;
  begin
    insert into public.complaints(title,description,category,latitude,longitude,created_by)
      values ('No community','Description','Other',0,0,member);
    raise exception 'Expected membership check';
  exception when sqlstate 'UB001' then null;
  end;
  assert public.switch_community(member,(b->>'community_id')::uuid,false)='updated';
  assert (public.community_dashboard((b->>'id')::uuid)->'stats'->>'total')::integer=0;
  select count(*) into row_count from public.review_community_complaint((b->>'id')::uuid,report,'Pending','Approved','');
  assert row_count=0;
  assert not public.has_active_complaint(member,'Report 1','Other',0,0);
  insert into public.complaints(title,description,category,latitude,longitude,created_by)
    values ('Report 1','New community incident','Other',0,0,member) returning id into report_b;
  begin
    insert into public.complaints(title,description,category,latitude,longitude,created_by,community_id)
      values ('Stale form','Description','Other',0,0,member,(a->>'community_id')::uuid);
    raise exception 'Stale form accepted';
  exception when sqlstate 'UB003' then null;
  end;
  update public.complaints set image_urls='["/uploads/transfer.png"]' where id=report_b;
  assert public.has_active_complaint(member,'Report 1','Other',0,0);
  perform public.review_community_complaint((a->>'id')::uuid,report,'Pending','Approved','');
  perform public.review_community_complaint((a->>'id')::uuid,report,'Approved','Resolved','Done');
  assert (select points=50 from public.users where id=member);
  assert (select points=0 from public.community_member_scores where id=member);
  perform public.review_community_complaint((b->>'id')::uuid,report_b,'Pending','Approved','');
  assert (select points=15 from public.community_member_scores where id=member);
  assert public.switch_community(member,(a->>'community_id')::uuid,false)='confirmation_required';
  assert (select count(*)=11 from public.complaints where created_by=member);
  assert public.switch_community(member,(a->>'community_id')::uuid,true)='updated';
  assert (select points=50 from public.users where id=member);
  assert (select count(*)=1 from public.deleted_complaints where created_by=member);
  assert exists(select 1 from public.complaint_updates where complaint_id=report_b and status='Deleted' and points_change=-15);
  assert (select count(*)=4 from public.member_activity_page(member,null));
  assert (select previous_status='Approved' from public.member_activity_page(member,null) where status='Resolved');
  assert (select count(*)=0 from public.member_activity_page(member,(select min(id) from public.complaint_updates where user_id=member)));
  assert (select count(*)=10 from public.complaints where created_by=member and community_id=(a->>'community_id')::uuid);
  assert exists(select from public.report_photo_cleanup where photo='/uploads/transfer.png');
  update public.complaints set image_url='/uploads/ordinary.png' where id=report;
  assert public.archive_complaint(report, member);
  assert exists(select from public.claim_report_photos() where photo='/uploads/ordinary.png');
  assert not exists(select from public.claim_report_photos());
  update public.report_photo_cleanup set available_at=now() where photo='/uploads/ordinary.png';
  assert exists(select from public.claim_report_photos() where photo='/uploads/ordinary.png');
  insert into public.complaints(title,description,category,latitude,longitude,created_by)
    select 'Large history ' || n,'Description','Other',0,0,member from generate_series(1,1001) n;
  summary := public.member_report_summary(member);
  assert (summary->'counts'->>'total')::int=1010;
  assert jsonb_array_length(summary->'recent')=5;
end;
$$;
rollback;
