-- Test-only rollback. Do not undo the privacy/entitlement restrictions in
-- production; keep the Connect UI gated off if rollback is needed.
begin;
do $$
declare p record;
begin
 for p in select tablename,policyname from pg_policies where schemaname='public'
   and tablename in ('connect_access','connect_channel_members','connect_channels','connect_messages')
   and policyname like 'kommee_connect_%'
 loop execute format('drop policy %I on public.%I',p.policyname,p.tablename);end loop;
end $$;
drop function private.kommee_connect_channel_readable(uuid,uuid);
drop function private.kommee_connect_entitled(uuid);
-- Existing read-only grants are unchanged. No new write grants.
commit;
