-- TEST-ONLY restoration of verified pre-change policy/grant shape. This loosens
-- privacy/entitlement controls; do not use on production as an automatic rollback.
-- Attendance direct-write containment remains in place.
begin;
drop trigger kommee_people_leave_review on public.time_off_requests;
drop function private.kommee_people_leave_review();
do $$
declare p record;
begin
  for p in select tablename,policyname from pg_policies where schemaname='public'
    and tablename in ('rota_shifts','staff_availability','time_off_requests','time_entries')
    and policyname like 'kommee_people_%'
  loop execute format('drop policy %I on public.%I',p.policyname,p.tablename); end loop;
end $$;
drop function private.kommee_people_scope(uuid,uuid,uuid,text);
revoke select(id,organisation_id,site_id,user_id,starts_at,ends_at,role_label,status,created_at,updated_at) on public.rota_shifts from authenticated;
revoke update(starts_at,ends_at,role_label,notes,status,updated_at) on public.rota_shifts from authenticated;
grant select,update on table public.rota_shifts to authenticated;
revoke update(status,reviewed_by,reviewed_at,updated_at) on public.time_off_requests from authenticated;
grant update on table public.time_off_requests to authenticated;
-- Leave anonymous grants revoked (no authorised user workflow needs them).
commit;
