-- Candidate migration. Apply only to Kommee Test after preflight/CI.
-- No attendance rows are deleted or rewritten. Existing direct mutations are
-- deliberately disabled; legacy clients must use the verified server flow.
begin;

create table public.site_attendance_settings (
  site_id uuid primary key references public.sites(id) on delete cascade,
  latitude double precision not null check(latitude between -90 and 90),
  longitude double precision not null check(longitude between -180 and 180),
  radius_metres integer not null check(radius_metres between 25 and 250),
  enabled boolean not null default false
);
alter table public.site_attendance_settings enable row level security;
revoke all on table public.site_attendance_settings from public, anon, authenticated, service_role;
grant select, insert, update on table public.site_attendance_settings to service_role;

-- An explicit, service-only RPC. The user ID is established by server-side
-- supabase.auth.getUser(token), never from the request body. Recheck the full
-- scope, staff flags and billing inside the database transaction.
create function public.kommee_clock_attendance(
  p_organisation_id uuid,
  p_site_id uuid,
  p_user_id uuid,
  p_action text,
  p_expected_entry_id uuid,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy double precision
) returns uuid
language plpgsql security invoker set search_path = ''
as $function$
declare
  cfg record;
  active_entry record;
  server_time timestamptz;
  entry_id uuid;
  a double precision;
  distance_metres double precision;
begin
  if current_user <> 'service_role' then
    raise exception using errcode='42501', message='attendance_not_allowed';
  end if;
  if p_action is null or p_action not in ('in','out')
     or p_organisation_id is null or p_site_id is null or p_user_id is null
     or (p_action='in' and p_expected_entry_id is not null)
     or (p_action='out' and p_expected_entry_id is null) then
    raise exception using errcode='P0001', message='attendance_invalid_action';
  end if;

  -- Serialise attendance for one person within the organisation, including
  -- workers assigned to multiple sites. The existing partial unique index
  -- independently prevents duplicate open entries at the same site.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    p_organisation_id::text || ':' || p_user_id::text, 0
  ));

  -- Lock membership rows while checking to prevent concurrent revocation.
  perform 1 from public.organisation_members om
    join public.sites s on s.organisation_id=om.organisation_id
    join public.site_memberships sm on sm.site_id=s.id and sm.user_id=om.user_id
    where om.organisation_id=p_organisation_id and s.id=p_site_id
      and om.user_id=p_user_id and om.is_staff is true and sm.is_staff is true
    for share of om, s, sm;
  if not found then
    raise exception using errcode='P0001', message='attendance_not_allowed';
  end if;

  perform 1 from public.billing_access b
    where b.organisation_id=p_organisation_id and b.valid_until > pg_catalog.clock_timestamp()
    for share of b;
  if not found then
    raise exception using errcode='P0001', message='attendance_subscription_required';
  end if;

  select f.latitude, f.longitude, f.radius_metres into cfg
    from public.site_attendance_settings f where f.site_id=p_site_id and f.enabled is true
    for share of f;
  if not found then
    raise exception using errcode='P0001', message='attendance_not_configured';
  end if;
  if p_latitude is null or not (p_latitude between -90 and 90)
     or p_longitude is null or not (p_longitude between -180 and 180)
     or p_accuracy is null or not (p_accuracy > 0 and p_accuracy <= 50) then
    raise exception using errcode='P0001', message='attendance_location_invalid';
  end if;

  -- Haversine distance; require the reported uncertainty circle to fit within
  -- the approved geofence. Coordinates are never written to attendance rows.
  a := pg_catalog.power(pg_catalog.sin(pg_catalog.radians(p_latitude - cfg.latitude) / 2), 2)
    + pg_catalog.cos(pg_catalog.radians(cfg.latitude)) * pg_catalog.cos(pg_catalog.radians(p_latitude))
    * pg_catalog.power(pg_catalog.sin(pg_catalog.radians(p_longitude - cfg.longitude) / 2), 2);
  distance_metres := 6371000 * 2 * pg_catalog.asin(pg_catalog.sqrt(least(1.0, greatest(0.0, a))));
  if distance_metres + p_accuracy > cfg.radius_metres then
    raise exception using errcode='P0001', message='attendance_outside_zone';
  end if;

  server_time := pg_catalog.clock_timestamp();
  -- Recheck expiry immediately before writing, including after lock waits.
  if not exists (select 1 from public.billing_access b where b.organisation_id=p_organisation_id and b.valid_until > server_time) then
    raise exception using errcode='P0001', message='attendance_subscription_required';
  end if;

  if p_action='in' then
    if exists (select 1 from public.time_entries t where t.organisation_id=p_organisation_id
      and t.user_id=p_user_id and t.clocked_out_at is null) then
      raise exception using errcode='P0001', message='attendance_already_open';
    end if;
    insert into public.time_entries(organisation_id,site_id,user_id,clocked_in_at,created_at,updated_at)
      values(p_organisation_id,p_site_id,p_user_id,server_time,server_time,server_time)
      returning id into entry_id;
  else
    select t.id,t.clocked_in_at into active_entry from public.time_entries t
      where t.id=p_expected_entry_id and t.organisation_id=p_organisation_id
        and t.site_id=p_site_id and t.user_id=p_user_id and t.clocked_out_at is null for update;
    if not found then
      raise exception using errcode='P0001', message='attendance_stale_entry';
    end if;
    if server_time < active_entry.clocked_in_at then
      raise exception using errcode='P0001', message='attendance_invalid_sequence';
    end if;
    update public.time_entries set clocked_out_at=server_time,updated_at=server_time
      where id=active_entry.id returning id into entry_id;
  end if;
  return entry_id;
end
$function$;

revoke all on function public.kommee_clock_attendance(uuid,uuid,uuid,text,uuid,double precision,double precision,double precision) from public, anon, authenticated, service_role;
grant execute on function public.kommee_clock_attendance(uuid,uuid,uuid,text,uuid,double precision,double precision,double precision) to service_role;
revoke insert, update, delete, truncate on table public.time_entries from public, anon, authenticated;
-- Validate effective, not merely individual, grants before committing.
do $$
begin
  if has_table_privilege('authenticated','public.time_entries','INSERT')
    or has_table_privilege('authenticated','public.time_entries','UPDATE')
    or has_table_privilege('anon','public.time_entries','INSERT')
    or has_table_privilege('anon','public.time_entries','UPDATE')
    or has_any_column_privilege('authenticated','public.time_entries','INSERT')
    or has_any_column_privilege('authenticated','public.time_entries','UPDATE')
    or has_any_column_privilege('anon','public.time_entries','INSERT')
    or has_any_column_privilege('anon','public.time_entries','UPDATE')
    or has_any_column_privilege('authenticated','public.site_attendance_settings','SELECT')
    or has_any_column_privilege('anon','public.site_attendance_settings','SELECT')
    or has_function_privilege('authenticated','public.kommee_clock_attendance(uuid,uuid,uuid,text,uuid,double precision,double precision,double precision)','EXECUTE')
    or has_function_privilege('anon','public.kommee_clock_attendance(uuid,uuid,uuid,text,uuid,double precision,double precision,double precision)','EXECUTE')
    or not has_function_privilege('service_role','public.kommee_clock_attendance(uuid,uuid,uuid,text,uuid,double precision,double precision,double precision)','EXECUTE')
  then raise exception 'Attendance effective grants did not match expected boundary'; end if;
end $$;
commit;
