-- Manual stage 2 only. Verify mapping, schema and customer coverage first.
-- Remove only the paid_access policies in this script to roll back enforcement.
-- Preserve the ledger and existing tenant policies.
begin;
set local lock_timeout='3s';
do $$
begin
  if exists (
    select from public.organisations o
    where not exists (select from public.billing_access b where b.organisation_id=o.id)
  ) then raise exception 'Reconcile unmapped restaurants before enabling billing'; end if;
end $$;

create function private.has_subscription(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_org_member(org) and exists (
    select from public.billing_access where organisation_id = org and valid_until > now()
  )
$$;
revoke all on function private.has_subscription(uuid) from public;
grant execute on function private.has_subscription(uuid) to authenticated;

-- Restrictive policies intersect with the existing membership and site policies.
do $$
declare relation text;
begin
  foreach relation in array array['workspace_state','ingredients','suppliers','supplier_products',
    'ingredient_prices','invoices','invoice_extraction_jobs','compliance_checks',
    'compliance_checklist_submissions','inbound_invoice_routes','inbound_invoice_emails',
    'compliance_equipment','compliance_extra_records',
    'rota_shifts','staff_availability','time_entries','time_off_requests']
  loop
    -- These two legacy extensions are present only in some installations.
    if relation in ('compliance_equipment','compliance_extra_records')
       and to_regclass('public.' || relation) is null then continue; end if;
    execute format('alter table public.%I enable row level security', relation);
    execute format('create policy paid_access on public.%I as restrictive for all to authenticated
                    using (private.has_subscription(organisation_id))
                    with check (private.has_subscription(organisation_id))', relation);
  end loop;
end $$;
alter table public.invoice_lines enable row level security;
create policy paid_access on public.invoice_lines as restrictive for all to authenticated
  using (exists (select from public.invoices i where i.id = invoice_id));
alter table public.inbound_invoice_attachments enable row level security;
create policy paid_access on public.inbound_invoice_attachments as restrictive for all to authenticated
  using (exists (select from public.inbound_invoice_emails e where e.id = inbound_email_id));
commit;
