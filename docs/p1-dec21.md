# Kommee release candidate, 21 December

Hold submission. The Android shell loads https://kommee.co.uk and therefore cannot demonstrate changes that have only been built on this branch. Keep the release branch separate from production. The founder reports that the account is exempt from the 14-day closed testing requirement.

## Reproduce the checks

Use Node 24. Run npm ci --ignore-scripts, npm audit, npm run lint -- --max-warnings=0 and node --test --test-isolation=none scripts/test*.mjs. Run npm ci --prefix scripts/billing-check --ignore-scripts and node scripts/billing-check/check.mjs from the repository root for disposable PostgreSQL checks. The fixture grants base membership to both synthetic organisations to isolate the restrictive policies. It exercises both schema variants and the two child tables.

Use the isolated public build variables in the P1 integration workflow with npm run build. Never configure a preview to use production Supabase.

## Billing rollout blockers

Do not apply the access migration to an existing customer environment before reconciling subscriptions. The restrictive policies immediately deny protected rows without an unexpired billing record. Prepare the verified organisation and customer mapping and expiry backfill in the same transaction before rollout. Verify membership and customer ownership independently. Public Payment Links alone cannot establish tenant identity. Never map a customer based solely on a supplied email or browser metadata.

In isolation, use the matching STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_PRICE_IDS (comma-separated recurring price IDs). The handler expects test mode outside Vercel production. The legacy sandbox checkout variables belong to a different branch. MCP account access does not configure application credentials. Register /api/webhooks/stripe for customer.subscription.created, updated, deleted, paused and resumed events in the isolated account. Verify event delivery, retries, expired trials, renewal, cancellation, billing outages and rejected cross-tenant reads. Unknown customers return 503 so operators can resolve mappings and replay events.

Only active recurring subscriptions and valid trials on approved prices qualify. Paused collection, past-due and unpaid states have no grace period in this candidate. Confirm that rule before rollout. Review direct Storage permissions, any security-definer functions and other service-role consumers separately. No remote migration or billing activation is part of these local checks.

## Android handoff

Historical example only. Code 103 is already uploaded. Check Play for the next unused code before a new native build. Use JDK 21, Android API 36, Python with PyYAML, and Node 24. Run python3 scripts/android-release/prepare.py /path/to/new/directory --version-code 104 for the candidate. Check the last Play upload before choosing the final code. From the generated android directory run ./gradlew :app:assembleRelease :app:bundleRelease. The default release output is unsigned. Sign only in the authorised upload-key environment and compare the signing certificate with Play Console. Verify APK signatures with apksigner, AAB signatures with jarsigner and structure with bundletool. Repeat ZIP and ELF alignment checks and run the installed release on a 16 KB device.

Confirm login, tenant switching, widget cleanup, camera denial, order email, logout and deletion request handling. Review the live privacy and deletion URLs, Data Safety declarations, reviewer credentials, content rating, store assets and consumption-only Android navigation against the signed candidate. No public submission is authorised.
