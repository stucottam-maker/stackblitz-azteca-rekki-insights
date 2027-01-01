-- Test-only. Keep the existing Connect access grant as an explicit per-site,
-- per-employee entitlement; a staff role alone is insufficient. Nothing is
-- added to the main app's employee-facing UI or enabled publicly by this patch.
begin;
create function private.kommee_connect_entitled(p_site uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(
    select 1 from public.sites s
    join public.billing_access b on b.organisation_id=s.organisation_id and b.valid_until>now()
    join public.organisation_members om on om.organisation_id=s.organisation_id and om.user_id=(select auth.uid()) and om.is_staff is true
    join public.site_memberships sm on sm.site_id=s.id and sm.user_id=om.user_id and sm.is_staff is true
      and sm.role in ('manager','chef','member')
    join public.connect_access a on a.site_id=s.id and a.user_id=om.user_id
    where s.id=p_site
  );
$$;
revoke all on function private.kommee_connect_entitled(uuid) from public,anon,authenticated,service_role;
grant execute on function private.kommee_connect_entitled(uuid) to authenticated;
create function private.kommee_connect_channel_readable(p_site uuid,p_channel uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.kommee_connect_entitled(p_site) and exists (
    select 1 from public.connect_channels c where c.site_id=p_site and c.id=p_channel and (
      c.kind in ('general','announcement')
      or (c.kind='management' and exists (select 1 from public.site_memberships m where m.site_id=p_site and m.user_id=(select auth.uid()) and m.role='manager' and m.is_staff is true))
      or (c.kind in ('department','direct') and exists(select 1 from public.connect_channel_members m where m.site_id=p_site and m.channel_id=p_channel and m.user_id=(select auth.uid())))
    )
  );
$$;
revoke all on function private.kommee_connect_channel_readable(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function private.kommee_connect_channel_readable(uuid,uuid) to authenticated;
-- Existing connect_access SELECT policies are permissive (OR); the staff-only
-- one is not sufficient on its own and may reveal colleagues' grants. Intersect
-- with own row, both staff flags, explicit Connect access and subscription.
create policy kommee_connect_access_self_paid on public.connect_access as restrictive for select to authenticated
 using (user_id=(select auth.uid()) and private.kommee_connect_entitled(site_id));
create policy kommee_connect_members_self_paid on public.connect_channel_members as restrictive for select to authenticated
 using (user_id=(select auth.uid()) and private.kommee_connect_channel_readable(site_id,channel_id));
create policy kommee_connect_channels_paid on public.connect_channels as restrictive for select to authenticated
 using (private.kommee_connect_channel_readable(site_id,id));
create policy kommee_connect_messages_paid on public.connect_messages as restrictive for select to authenticated
 using (private.kommee_connect_channel_readable(site_id,channel_id));
-- Test currently has SELECT-only client grants. Preserve this deliberate
-- read-only/beta hold until a service-controlled send flow is reviewed.
do $$
declare t text;
begin
 foreach t in array array['connect_access','connect_channel_members','connect_channels','connect_messages'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public,anon',t);
   execute format('revoke insert,update,delete,truncate,references,trigger on public.%I from authenticated',t);
   execute format('create policy kommee_connect_client_insert_block on public.%I as restrictive for insert to authenticated with check (false)',t);
   execute format('create policy kommee_connect_client_update_block on public.%I as restrictive for update to authenticated using (false) with check (false)',t);
   execute format('create policy kommee_connect_client_delete_block on public.%I as restrictive for delete to authenticated using (false)',t);
   if has_any_column_privilege('authenticated','public.'||t,'INSERT') or has_any_column_privilege('authenticated','public.'||t,'UPDATE')
     or has_table_privilege('authenticated','public.'||t,'DELETE') or has_table_privilege('authenticated','public.'||t,'TRUNCATE')
     or has_any_column_privilege('anon','public.'||t,'SELECT') then
     raise exception 'Unexpected effective Connect client privileges for %',t;
   end if;
 end loop;
end $$;
commit;
