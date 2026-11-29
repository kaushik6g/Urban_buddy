begin;
create function public.community_dashboard(p_admin uuid) returns jsonb
language sql stable set search_path = '' as $$
  with scope as (
    select community_id from public.users where id = p_admin and role = 'admin'
  ), totals as (
    select count(*) as total,
      count(*) filter (where status='Pending') as pending,
      count(*) filter (where status='Approved') as approved,
      count(*) filter (where status='In Progress') as "inProgress",
      count(*) filter (where status='Resolved') as resolved,
      count(*) filter (where status='Rejected') as rejected
    from public.complaints where community_id=(select community_id from scope)
  ), latest as (
    select id,title,category,status,latitude,longitude,address,created_at,
      coalesce(image_urls->>0,image_url) as image_url
    from public.complaints where community_id=(select community_id from scope)
    order by created_at desc,id desc limit 8
  )
  select jsonb_build_object('stats',to_jsonb(totals),'recent',
    coalesce((select jsonb_agg(to_jsonb(latest) order by created_at desc,id desc) from latest),'[]'::jsonb))
  from totals where (select community_id from scope) is not null;
$$;
revoke all on function public.community_dashboard(uuid) from public, anon, authenticated;
grant execute on function public.community_dashboard(uuid) to service_role;
commit;
