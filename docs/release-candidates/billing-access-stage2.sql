-- Candidate only. Never apply before verified Stripe Test-mode customer links.
-- Supersedes the combined 20261221120000_stripe_access.sql on the staged ledger.
begin;
set local lock_timeout = '3s';
do $$
begin
  if to_regclass('public.billing_access') is null
     or to_regprocedure('private.is_org_member(uuid)') is null
     or to_regprocedure('private.has_subscription(uuid)') is not null
     or exists (select 1 from pg_policies where schemaname='public'
                and policyname in ('paid_access','kommee_billing_deny_anon')) then
    raise exception 'Unexpected billing schema: stop and reconcile';
  end if;
  if not exists (select from public.billing_access where valid_until > now()) then
    raise exception 'No verified active ledger available: stop; stage 2 would lock out all workspaces';
  end if;
  if not exists (select from pg_class where oid='public.billing_access'::regclass and relrowsecurity)
     or has_table_privilege('authenticated','public.billing_access','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
     or has_table_privilege('anon','public.billing_access','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') then
    raise exception 'Billing ledger is not server-only: stop and reconcile';
  end if;
end $$;
create function private.has_subscription(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_org_member(org) and exists (
    select from public.billing_access where organisation_id = org and valid_until > now()
  )
$$;
revoke all on function private.has_subscription(uuid) from public, anon, authenticated;
grant execute on function private.has_subscription(uuid) to authenticated;
-- Existing organisation and active-site policies are preserved. Restrictive
-- policies cannot confer new privileges; anonymous access is explicitly denied.
do $$
declare relation text; relation_oid regclass;
begin
  foreach relation in array array['workspace_state','ingredients','suppliers','supplier_products',
    'ingredient_prices','invoices','invoice_extraction_jobs','compliance_checks',
    'compliance_checklist_submissions','inbound_invoice_routes','inbound_invoice_emails',
    'compliance_equipment','compliance_extra_records','invoice_lines','inbound_invoice_attachments']
  loop
    relation_oid := to_regclass('public.' || relation);
    if relation_oid is null then
      if relation in ('compliance_equipment','compliance_extra_records') then continue; end if;
      raise exception 'Missing expected relation: %', relation;
    end if;
    if not exists(select from pg_class where oid=relation_oid and relrowsecurity)
       or has_table_privilege('authenticated',relation_oid,'TRUNCATE')
       or has_table_privilege('anon',relation_oid,'TRUNCATE') then
      raise exception 'Unexpected RLS or truncate grants: %', relation;
    end if;
    if relation = 'invoice_lines' then
      execute 'create policy paid_access on public.invoice_lines as restrictive for all to authenticated
        using (exists (select from public.invoices i where i.id = invoice_lines.invoice_id))
        with check (exists (select from public.invoices i where i.id = invoice_lines.invoice_id))';
    elsif relation = 'inbound_invoice_attachments' then
      execute 'create policy paid_access on public.inbound_invoice_attachments as restrictive for all to authenticated
        using (exists (select from public.inbound_invoice_emails e where e.id = inbound_invoice_attachments.inbound_email_id))
        with check (exists (select from public.inbound_invoice_emails e where e.id = inbound_invoice_attachments.inbound_email_id))';
    else
      execute format('create policy paid_access on public.%I as restrictive for all to authenticated
                      using (private.has_subscription(organisation_id))
                      with check (private.has_subscription(organisation_id))', relation);
    end if;
    execute format('create policy kommee_billing_deny_anon on public.%I as restrictive for all to anon using (false) with check (false)',relation);
  end loop;
end $$;
commit;
