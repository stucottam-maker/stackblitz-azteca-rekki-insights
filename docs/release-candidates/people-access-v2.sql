-- Test-only until deployment review. Add restrictive policies to intersect every
-- existing permissive policy, not a replacement that might weaken legacy RLS.
begin;

create function private.kommee_people_scope(p_org uuid,p_site uuid,p_target uuid,p_mode text)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(exists(
    select 1 from public.sites site
    join public.billing_access billing on billing.organisation_id=site.organisation_id and billing.valid_until > now()
    join public.organisation_members actor on actor.organisation_id=site.organisation_id and actor.user_id=(select auth.uid())
    left join public.site_memberships assignment on assignment.site_id=site.id and assignment.user_id=actor.user_id
    join public.organisation_members target on target.organisation_id=site.organisation_id and target.user_id=p_target and target.is_staff is true
    join public.site_memberships target_assignment on target_assignment.site_id=site.id and target_assignment.user_id=target.user_id and target_assignment.is_staff is true
    where site.id=p_site and site.organisation_id=p_org
      and (actor.role in ('owner','admin') or assignment.user_id is not null)
      and case p_mode
        when 'manager' then actor.role in ('owner','admin','manager') or assignment.role='manager'
        when 'self' then actor.user_id=p_target and actor.is_staff is true and assignment.is_staff is true
        when 'private' then (actor.role in ('owner','admin','manager') or assignment.role='manager')
          or (actor.user_id=p_target and actor.is_staff is true and assignment.is_staff is true)
        when 'shared' then (actor.role in ('owner','admin','manager') or assignment.role='manager')
          or (actor.is_staff is true and assignment.is_staff is true)
        else false end
  ),false);
$$;
revoke all on function private.kommee_people_scope(uuid,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function private.kommee_people_scope(uuid,uuid,uuid,text) to authenticated;

-- Independent restrictions for all operations. Additional manager permissive
-- policies restore owner/admin rights even without a staff/site assignment;
-- the restrictive policy still enforces valid site, target staff and billing.
alter table public.rota_shifts enable row level security;
create policy kommee_people_rota_read on public.rota_shifts as restrictive for select to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,case when status='published' then 'shared' else 'manager' end));
create policy kommee_people_rota_manager_read on public.rota_shifts for select to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'));
create policy kommee_people_rota_insert on public.rota_shifts as restrictive for insert to authenticated
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'manager') and created_by=(select auth.uid()) and status='draft');
create policy kommee_people_rota_manager_insert on public.rota_shifts for insert to authenticated
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'manager') and created_by=(select auth.uid()) and status='draft');
create policy kommee_people_rota_update on public.rota_shifts as restrictive for update to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'))
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'));
create policy kommee_people_rota_manager_update on public.rota_shifts for update to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'))
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'));
create policy kommee_people_rota_delete on public.rota_shifts as restrictive for delete to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'));
create policy kommee_people_rota_manager_delete on public.rota_shifts for delete to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'));

-- Ordinary published rota consumers must not be able to query private notes or
-- creator IDs via the direct API. The restored People UI never reads them.
-- The verified server route writes notes on authorised manager actions.
revoke select, update on table public.rota_shifts from authenticated;
grant select(id,organisation_id,site_id,user_id,starts_at,ends_at,role_label,status,created_at,updated_at)
  on table public.rota_shifts to authenticated;
grant update(starts_at,ends_at,role_label,notes,status,updated_at) on table public.rota_shifts to authenticated;

alter table public.staff_availability enable row level security;
create policy kommee_people_availability_read on public.staff_availability as restrictive for select to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'private'));
create policy kommee_people_availability_manager_read on public.staff_availability for select to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'));
create policy kommee_people_availability_insert on public.staff_availability as restrictive for insert to authenticated
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'self'));
create policy kommee_people_availability_update on public.staff_availability as restrictive for update to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'self'))
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'self'));
create policy kommee_people_availability_delete on public.staff_availability as restrictive for delete to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'self'));

alter table public.time_off_requests enable row level security;
revoke all on table public.time_off_requests from public,anon;
create policy kommee_people_leave_read on public.time_off_requests as restrictive for select to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'private'));
create policy kommee_people_leave_manager_read on public.time_off_requests for select to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'));
create policy kommee_people_leave_insert on public.time_off_requests as restrictive for insert to authenticated
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'self') and status='pending'
   and reviewed_by is null and reviewed_at is null);
create policy kommee_people_leave_update on public.time_off_requests as restrictive for update to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager') and status='pending')
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'manager') and status in ('approved','declined')
   and reviewed_by = (select auth.uid()) and reviewed_at is not null);
create policy kommee_people_leave_manager_update on public.time_off_requests for update to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager') and status='pending')
 with check (private.kommee_people_scope(organisation_id,site_id,user_id,'manager') and status in ('approved','declined')
   and reviewed_by=(select auth.uid()) and reviewed_at is not null);
create policy kommee_people_leave_delete on public.time_off_requests as restrictive for delete to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'self') and status='pending');
revoke update on table public.time_off_requests from authenticated;
grant update(status,reviewed_by,reviewed_at,updated_at) on table public.time_off_requests to authenticated;

-- Protect review audit fields even when a malicious direct API client supplies
-- an arbitrary reviewed_by or timestamp. No alteration of existing records.
create function private.kommee_people_leave_review() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if current_user='authenticated' then
    if old.status <> 'pending' or new.status not in ('approved','declined') or (select auth.uid()) is null then
      raise exception using errcode='42501',message='Only pending time-off requests can be reviewed';
    end if;
    new.reviewed_by := (select auth.uid());
    new.reviewed_at := pg_catalog.clock_timestamp();
    new.updated_at := new.reviewed_at;
  end if;
  return new;
end $$;
revoke all on function private.kommee_people_leave_review() from public,anon,authenticated,service_role;
create trigger kommee_people_leave_review before update on public.time_off_requests for each row execute function private.kommee_people_leave_review();

alter table public.time_entries enable row level security;
create policy kommee_people_time_read on public.time_entries as restrictive for select to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'private'));
create policy kommee_people_time_manager_read on public.time_entries for select to authenticated
 using (private.kommee_people_scope(organisation_id,site_id,user_id,'manager'));
-- Enforce direct attendance writes remain denied even if grants drift.
create policy kommee_people_time_insert_block on public.time_entries as restrictive for insert to authenticated with check (false);
create policy kommee_people_time_update_block on public.time_entries as restrictive for update to authenticated using (false) with check (false);
create policy kommee_people_time_delete_block on public.time_entries as restrictive for delete to authenticated using (false);

do $$
begin
  if has_column_privilege('authenticated','public.rota_shifts','notes','SELECT')
     or has_column_privilege('authenticated','public.rota_shifts','created_by','SELECT')
     or has_column_privilege('authenticated','public.rota_shifts','user_id','UPDATE')
     or has_column_privilege('authenticated','public.time_off_requests','reason','UPDATE')
     or has_any_column_privilege('anon','public.time_off_requests','SELECT') then
    raise exception 'People effective grants did not match the required boundary';
  end if;
end $$;
commit;
