-- Reviewed Test-only rollback. Restores pre-stage-2 policies, leaves ledger intact.
-- Do not run if the original combined migration or other release has been applied.
begin;
set local lock_timeout = '3s';
do $$
declare relation text;
begin
  foreach relation in array array['workspace_state','ingredients','suppliers','supplier_products',
    'ingredient_prices','invoices','invoice_extraction_jobs','compliance_checks',
    'compliance_checklist_submissions','inbound_invoice_routes','inbound_invoice_emails',
    'compliance_equipment','compliance_extra_records','invoice_lines','inbound_invoice_attachments']
  loop
    if to_regclass('public.' || relation) is null then continue; end if;
    execute format('drop policy if exists paid_access on public.%I', relation);
    execute format('drop policy if exists kommee_billing_deny_anon on public.%I', relation);
  end loop;
end $$;
drop function private.has_subscription(uuid);
commit;
