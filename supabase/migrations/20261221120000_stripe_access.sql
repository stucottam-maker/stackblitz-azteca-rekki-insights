-- Stage 1 for a new, isolated database only. Skip when the verified ledger already exists.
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
commit;
