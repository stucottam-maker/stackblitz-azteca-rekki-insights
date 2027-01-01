# Kommee device sign-off

Record the branch commit, web deployment ID, package name, version code, device, Android version and result with each run. Use fictitious data and a capture mailbox. Keep credentials and real staff, supplier and customer records out of screenshots.

## Build record for 1 January 2027

Play Console showed 103 (1.0.0) in the internal testing draft, with 102 in the previous release. Leave the draft in place. Check the highest uploaded version across all tracks before choosing a fresh code, provisionally 104. The protected workflow requires the registered upload key. Compare the signed bundle manifest, package, SDK, version, certificate and SHA-256 against the run record before any upload.

| Record | Phone | Tablet |
| --- | --- | --- |
| Model, Android version, screen size | Pending | Pending |
| Preview build and web commit | Pending | Pending |
| Fresh install and update from Play | Pending | Pending |
| Portrait, landscape and large text | Pending | Pending |
| Test owner, restricted staff and reviewer | Pending | Pending |
| Defect reference and retest result | Pending | Pending |

## Before you start

1. Confirm the exact candidate is on an approved preview that points to Kommee Test. Use the separate preview package with that origin. Production build 103 points to the public site and cannot validate unpublished code.
2. Run on a phone and a tablet in portrait and landscape. Include a cold start, a resume after closing and an update over the previous version. Check a 16 KB Android environment if available.
3. Use a test owner, a manager with one assigned site, a staff member and a restricted reviewer. Use two sample restaurants with different staff, invoices and price lists.

Use a verified test subscription for each entitled organisation. Check the demo login twice on a clean install. Stop if all workspaces show a subscription error. Record the affected test role and verify the customer link in Kommee Test before continuing.

## Run on each device

- [ ] Dashboard loads after login. Tap the Kommee logo from Orders, Invoices, Settings and People. Confirm the dashboard opens each time. Check mobile More, tablet sidebar, Android Back, keyboard, text scaling and offline recovery.
- [ ] Check the official logo, loading/error states and bottom controls. Record clipping, overlapping taps, debug labels or beta wording. Check Help, Privacy and Delete account routes. Check Android navigation excludes web checkout.
- [ ] Switch restaurants while a request is pending. No previous site figures, rota, invoices, orders or widgets should be visible after switching. Reopen an old draft and confirm another site cannot send it.
- [ ] Check People & Rotas with a published shift, an overnight shift, a draft and an empty week. Only authorised managers should see drafts. Compare with the original preview. Editing, publishing, availability and time off require separate recovery and verification.
- [ ] Try owner removal, role changes and repeated invitations with disposable members. Check support access is hidden, the final owner survives competing requests and site access stays within the selected organisation.
- [ ] Submit a synthetic supplier order to a controlled test inbox. Check provider acceptance, delivery event, inbox, PDF lines and total, retry and duplicate prevention. Check an invalid address, a changed address and a timeout. Never use a real supplier.
- [ ] Upload a sample invoice twice. Deny camera permission and retry. Review missing dates, negative values and duplicate lines. Check a £12 pack of 2 × 1 kg costs £3 for 500 g. Check missing ingredients prevent a full cost. Compare stock, recipe and reporting totals.
- [ ] With original Stripe Test mode verified, check 14-day trial, conversion, renewal, declined payment, retry, cancellation, expiry and tenant switching. Confirm entitled, expired and unrelated accounts in both UI and API. Never use live details.
- [ ] Sign in with the reviewer credentials on a clean install. Check only Demo Kitchen is accessible, sample data loads, setup tools are hidden and no real orders, invitations or uploads leave the demo. Check logout, second login, password recovery and account deletion instructions.
- [ ] Record any crash or cross-restaurant access as an immediate stop. Retest the exact signed Play draft after approved changes. Confirm store declarations, app-access instructions and the registered upload certificate before release.

## Stop conditions

Stop on a crash, a draft visible to ordinary staff, access to another restaurant, a duplicate order, a wrong supplier, an incorrect price or a checkout that opens from Android. Keep the failing version and a redacted screenshot. Repeat the failed case on both devices after the fix.

## Rollback

Keep the last working release and site deployment available. Before deployment, rollback is to discard this candidate or revert its commits in reverse order. If billing enforcement is ever approved, verify a restore point and the baseline policies first. Roll back only the restrictive paid_access policies introduced by the reviewed second stage. Preserve the billing ledger and existing tenant restrictions. Android rollback requires an approved rebuild with a fresh version code.
