# Kommee 1.0 remediation evidence — 2026-12-05

## Scope and safety

- Baseline: `main` at `e5e254f`.
- Feature freeze observed; work is limited to release hardening.
- No production deployment, database write, supplier email, or payment was performed.
- Builds used synthetic Supabase values for the authorised test project hostname.

## Defects confirmed

1. `PATCH /api/team` allowed the sole organisation owner to be demoted, leaving no owner.
2. `npm ci` failed because `package.json` and `package-lock.json` were out of sync.
3. Next.js 13 is outside the supported LTS window. The current major upgrade needs separate Founder approval because it is a breaking platform upgrade.
4. Invoice extraction created the OpenAI client during module import, so builds without an OpenAI secret failed before the route was invoked.
5. The dependency audit reported 30 vulnerabilities before remediation: 12 moderate, 16 high, and 2 critical.

## Changes in this branch

- Reject demotion of the final owner in the team API.
- Repair both lockfiles and exact-pin the runtime dependencies changed here.
- Move Next.js to the latest available patch in the existing 13.5 line; this reduces exposure but does not make the unsupported major release-ready.
- Update Resend, Supabase JS, React Email render, PostCSS, and the matching Next ESLint config without crossing their major versions.
- Lazy-create the OpenAI client only when invoice extraction is called.

## Verification

- `npm ci --ignore-scripts`: passed after lock repair.
- `npm run lint`: passed with two pre-existing warnings.
- `npm run build`: passed with synthetic test configuration and no external requests.
- `npm audit`: improved from 30 to 22 findings; 2 critical, 11 high, and 9 moderate remain. Most require the separately approved Next/ESLint major upgrade.

## Release blockers

- PR #32 support-only membership protection is still required and needs test-schema parity for `is_staff` before authenticated synthetic E2E.
- The final-owner check in this branch closes the normal single-request path, but a database-atomic owner invariant is still required to eliminate concurrent role/removal races.
- Next.js must move to a supported LTS release (15 or 16 at the time of this audit) under a separately approved upgrade plan.
- Independent Ellis QA has not occurred on any referenced PR.

## Rollback

Revert this branch's commit. No database or production state needs restoration because this branch contains no applied migration and was not deployed.
