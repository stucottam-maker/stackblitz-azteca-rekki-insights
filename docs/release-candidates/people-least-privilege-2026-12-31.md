# People data least-privilege hardening — 31 Dec 2026

Test migration people_remove_redundant_anonymous_grants_20261231 completed; catalog confirmed no anonymous privileges, authenticated legitimate SELECT/INSERT/UPDATE preserved; manager rota deletion and employee own availability deletion preserved, time-entry DELETE denied. Test RLS policy counts unchanged 4/4/3. Service-role access retained. Production initially has additional TRUNCATE/REFERENCES/TRIGGER grants for anon and authenticated; those are already absent for Test client roles. Candidate production change makes ACLs match verified Test. No data changes, no new policies, no change to staff visibility. Actual phone workflows remain untested. Production ACL preflight exact, rollback has exact prior grants. Do not assume this fixes client-controlled attendance timestamps or GPS.

## Production candidate

```sql
-- Production-specific, based on tested Kommee Test shape. Manual, NOT auto migration.
begin;
set local lock_timeout='3s';
do $$
declare t text; expected integer;
begin
  foreach t in array array['rota_shifts','staff_availability','time_entries'] loop
    expected:=case when t='time_entries' then 3 else 4 end;
    if not exists(select 1 from pg_class where oid=to_regclass('public.'||t) and relrowsecurity and relacl::text='{postgres=arwdDxtm/postgres,anon=arwdDxtm/postgres,authenticated=arwdDxtm/postgres,service_role=arwdDxtm/postgres}') then raise exception 'Unexpected production ACL or RLS on %',t; end if;
    if (select count(*) from pg_policies where schemaname='public' and tablename=t)<>expected or exists(select 1 from pg_policies where schemaname='public' and tablename=t and ('anon'=any(roles) or 'public'=any(roles))) then raise exception 'Unexpected RLS policy on %',t; end if;
  end loop;
  if exists(select 1 from pg_policies where schemaname='public' and tablename='time_entries' and cmd in ('DELETE','ALL') and ('authenticated'=any(roles) or 'public'=any(roles))) then raise exception 'Unexpected time entry delete policy'; end if;
end $$;
revoke all on public.rota_shifts,public.staff_availability,public.time_entries from anon;
revoke truncate,references,trigger on public.rota_shifts,public.staff_availability,public.time_entries from authenticated;
revoke delete on public.time_entries from authenticated;
commit;
```

## Production rollback (only after incident review; restores unnecessary access)

```sql
-- Only if explicitly approved following an observed legitimate regression.
begin;
set local lock_timeout='3s';
grant select,insert,update,delete,truncate,references,trigger,maintain
on public.rota_shifts,public.staff_availability,public.time_entries to anon;
grant truncate,references,trigger on public.rota_shifts,public.staff_availability,public.time_entries to authenticated;
grant delete on public.time_entries to authenticated;
commit;
```
