-- Containment rollback: disable secure clock API and retain all entries/settings.
-- Do not restore legacy direct clock mutations (would reopen the GPS bypass).
-- If a prior app has to be reinstated, it must keep attendance read-only.
begin;
revoke execute on function public.kommee_clock_attendance(uuid,uuid,uuid,text,uuid,double precision,double precision,double precision) from service_role;
update public.site_attendance_settings set enabled=false where enabled;
commit;
