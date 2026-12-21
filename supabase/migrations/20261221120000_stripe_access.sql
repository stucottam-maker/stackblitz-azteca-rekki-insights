-- Apply in isolation first. Populate verified customer links before rollout.
begin;
create table public.billing_access (
  organisation_id uuid primary key references public.organisations(id) on delete cascade,
  customer_id text unique not null check (customer_id ~ '^cus_[A-Za-z0-9]+$'),
  valid_until timestamptz,
  revision bigint not null default 0
);
alter table public.billing_access enable row level security;
revoke all on public.billing_access from public, anon, authenticated;
grant select, insert, update, delete on public.billing_access to service_role;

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
    'compliance_equipment','compliance_extra_records']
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
