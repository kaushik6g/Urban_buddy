begin;
create function public.register_community_admin(p_name text, p_email text, p_hash text,
  p_community text, p_code text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  account public.users;
  community public.communities;
begin
  insert into public.users(name,email,password,role) values(p_name,p_email,p_hash,'admin') returning * into account;
  insert into public.communities(name,code,created_by) values(p_community,p_code,account.id) returning * into community;
  update public.users set community_id=community.id where id=account.id;
  return jsonb_build_object('id',account.id,'name',account.name,'email',account.email,'role',account.role,
    'points',account.points,'password_version',account.password_version,'created_at',account.created_at,
    'community_id',community.id,'communities',jsonb_build_object('id',community.id,'name',community.name,'code',community.code));
end;
$$;
revoke all on function public.register_community_admin(text,text,text,text,text) from public, anon, authenticated;
grant execute on function public.register_community_admin(text,text,text,text,text) to service_role;
commit;
