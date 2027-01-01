# Billing access stage 2 — release candidate, 1 January 2027

Actual Kommee Test catalogue on 1 January: stage-1 billing_access exists and is server-only; zero ledger rows. All 15 listed tables exist and have RLS enabled; authenticated/anon have no TRUNCATE. On seven legacy tables anon retains some table grants but the inspected permitted read policies address authenticated only. Three inbound metadata tables and extraction jobs have no client grants. Stage 2 preserves all existing grants, site/organisation policies and data, while adding restrictive paid access and explicit anonymous denial even against future permissive policy drift. The migration refuses an empty active ledger and unexpected RLS, grants or duplicate install. It does not create or replace the existing ledger. The older combined 20261221120000_stripe_access.sql is retained for disposable regression only; **never replay it on this staged database**. For actual rollout, reconcile migration history with the separately applied stage 1 and reviewed stage 2.

Do not run this migration in Kommee Test or production until:
- original Kommee Stripe **Test** credentials are securely configured (not a live secret or the separate verification-restricted sandbox);
- verified synthetic test customer / organisation links and active/expired lifecycle have been reconciled through signed Stripe events;
- the actual organisations expected to retain access have been independently checked (a nonempty ledger guard alone cannot prove coverage);
- test-only preview deployment and baseline checks have been reviewed, with the founder-approved release plan, rollback and monitoring.

This candidate covers direct DB reads/writes on these 15 relations, not every possible server, storage or external integration route. No real provider test, test customer, payment, checkout or production mutation was performed. Synthetic PGlite tests exercise access and prepare rollback only; the actual entitlement rollout remains blocked by Test credentials and verified mapping.
