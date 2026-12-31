# Kommee P1 release checkpoint — 31 December 2026

Feature freeze remains active. This checkpoint is documentation, not an automatic migration and not release sign-off.

## Verified changes
- Production migration protect_existing_restaurant_owners_20261231 installed the tested owner guard. Trigger keep_restaurant_owner is enabled; function search_path is empty and anonymous/authenticated direct function execution is denied. Existing owners are protected against deleting/demoting the last owner. Existing ownerless demo organisation remains unchanged; no membership edited. The tested body and rollback are in the prior owner branch docs/release-candidates/owner-guard-v2.sql. Actual disposable PostgreSQL concurrency CI: https://github.com/stucottam-maker/stackblitz-azteca-rekki-insights/actions/runs/52735954290 . The production preflight allowed exactly the known existing ownerless demo, unlike the earlier strict zero-ownerless preflight.
- Kommee Test only: billing_access_ledger_stage1_20261231 and billing_ledger_service_role_minimum_20261231 applied. Catalog re-read confirms row-level security enabled, ledger empty, no paid_access policies, no anon/authenticated SELECT/INSERT/UPDATE/DELETE/TRUNCATE, service_role SELECT/INSERT/UPDATE/DELETE only (no TRUNCATE). Ledger's primary key, unique customer ID, customer format check and organisation foreign key verified. Attempted runtime role/compare-and-swap fixture did not return a result because the execution session disconnected; it is not counted as tested. Subsequent read confirms zero rows. No production billing migration or enforcement, no payments.
- Previous isolated candidate code/build CI: commit 35b362efeb2e8d7ea9e35ce5d77ed6fbe3efafa3, https://github.com/stucottam-maker/stackblitz-azteca-rekki-insights/actions/runs/52735701198 . 79 Node, 5 Python, build/lint and zero dependency audit findings at that commit.
- Previous production hardening revoked six redundant client DELETE grants and two unnecessary anonymous privileged RPC executions; staff availability privacy tightened in Test and production. No fresh end-to-end order/invoice test.
- Play v103 accepted by Google and saved as an internal QA draft (not rolled out); v102 remains active. Current production web shell is not equivalent to isolated branch.

## Original People/Rotas source located; not yet recovered
Kommee-Test.apk from the Library has valid ZIP structure and SHA256 f4ddf2a6f14fb533113263d5893afb1bedef852ae196699c812d82534deff8b1, preview application ID uk.co.kommee.app.preview and Vercel host stackblitz-azteca-rekki-insights-2f3t1likr.vercel.app. Source deployment dpl_74PuT2oUxfgm2N8ePb7jjhoPsZrS, team stucottam-makers-projects. Deployment file listing shows src/app/people/{page.tsx,layout.tsx,people.css}, src/kommee-people-dashboard-patch.cjs, src/app/components/{Sidebar.tsx,AppFrame.tsx}, src/app/page.tsx and the People/Rotas migrations. The Vercel connector truncates the large source files. Dashboard opened a login page. Recover full original source via authorised Vercel dashboard/export, or original workspace archive. Do not paste the truncated prefix or reintroduce older security/navigation code. Check migrations, attendance/geofencing and privacy against actual schema before integration. Signed v103 APK SHA256 f3741f04e113a7cfc974ecb9eef88c9e22e860ec2385b56b9946ffd996783ff3 uses uk.co.kommee.app and https://kommee.co.uk. Both have cleartext disabled; local signing not rechecked (Play acceptance recorded).
 
## Billing stage 1 (reference; already applied in Test; NOT to run as an automatic migration)
```sql
begin;
set local lock_timeout = '3s';
do $$
begin
  if to_regclass('public.billing_access') is not null
    or to_regprocedure('private.has_subscription(uuid)') is not null
    or exists(select 1 from pg_policies where schemaname='public' and policyname='paid_access') then
    raise exception 'Unexpected billing schema: stop and reconcile';
  end if;
  if to_regprocedure('private.is_org_member(uuid)') is null then
    raise exception 'Missing organisation membership helper';
  end if;
end $$;
create table public.billing_access(
  organisation_id uuid primary key references public.organisations(id) on delete cascade,
  customer_id text unique not null check (customer_id ~ '^cus_[A-Za-z0-9]+$'),
  valid_until timestamptz,
  revision bigint not null default 0
);
alter table public.billing_access enable row level security;
revoke all on public.billing_access from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.billing_access to service_role;
commit;
```
Rollback only in Test, before use and before enforcement:
```sql
begin;
set local lock_timeout='3s';
lock table public.billing_access in access exclusive mode;
do $$
begin
  if exists(select 1 from public.billing_access)
    or to_regprocedure('private.has_subscription(uuid)') is not null
    or exists(select 1 from pg_policies where schemaname='public' and policyname='paid_access') then
    raise exception 'Rollback refused: ledger used';
  end if;
end $$;
drop table public.billing_access restrict;
commit;
```
The existing candidate migration 20261221120000_stripe_access.sql contains the same table creation plus enforcement. Reconcile/split the migration before applying to Test; never blindly run it against the staged table. Verify exact schema, verified sandbox customer mapping, test trial/active/cancelled/failed/expired/duplicate & out-of-order events, then verify entitlement enforcement with both allowed and denied member fixtures. No real customer subscriptions or live test transactions.

## Still blocking release
- Complete tenant and order/invoice end-to-end tests.
- Restore original People/Rotas securely, reconcile updated Connect source, mobile visual/route regression.
- Stripe connector exposes only live mode; user must authorise sandbox connection. No test payment against live.
- Reconcile demo ownership explicitly; invitation protections must reach the release candidate and be tested end to end.
- Approved test/preview on physical phone and tablet, Play internal track rollout of correct build, data safety/account deletion review, final production release sign-off.
