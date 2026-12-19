# Kommee 1.0: privacy and Android release gates

Status: draft for founder review, 5 December 2026. This is an operational runbook, not a certification or a completed deletion test.

## Account deletion: manual controlled workflow

Public request page: https://kommee.co.uk/delete-account
In-app entry: More > Account > Request account deletion.
Privacy notice: https://kommee.co.uk/privacy-policy.

1. Monitor the published business mailbox. Record requests in a restricted support register with request date, case reference, deadline, identity-verification status and resolution. Do not place personal information in GitHub issues.
2. Verify the registered account through an existing authenticated channel or a proportionate identity check. Never ask for a password or full payment details.
3. Aim to acknowledge promptly and resolve within 28 days, subject to the applicable legal deadline and permitted extensions. Record any extension and notify the requester as required.
4. Establish whether Kommee or the restaurant controls the relevant records. Inventory Auth, user profiles, memberships, team/employee records, workspace state, uploads, provider logs, backups and billing references. Do not assume an auth-user delete removes all personal information.
5. Check ownership of every restaurant, subscriptions, storage ownership and foreign-key effects before a destructive action. Agree ownership transfer or cancellation where needed. Do not delete shared invoices, other employees' data, or whole restaurant workspaces as a side effect of account deletion.
6. Prepare a scoped plan, list legal retention exceptions and obtain the required approval. Remove or anonymise personal information that is no longer lawfully needed. Revoke access and sessions, and verify that former tokens and restaurant permissions no longer grant access. Handle third-party copies and backups according to verified retention and contractual obligations.
7. Confirm the outcome, retained categories, reasons and applicable retention periods to the requester. Keep only proportionate evidence of compliance in the restricted register.

Test in the isolated test project with a disposable account, never a live customer or the founder. Test mailbox receipt, identity verification, one member and one sole-owner scenario, session revocation, access denied after deletion, other tenants unaffected, storage handling, and audit evidence. Do not execute destructive tests in production. Actual operator and test evidence remain outstanding.

## Privacy / Data Safety review

Confirm the published notice matches the actual release and processing: account identifiers, uploaded documents/photos, user and supplier contacts, employee information, financial records, device/error data, authentication, invoice extraction, email, payments and any telemetry. Confirm provider contracts and international transfer safeguards, retention schedules, backups and the correct business contact. Verify whether data is collected/shared under Google's definitions, including service-provider exceptions, required/optional categories, encryption in transit and deletion availability. Do not assert that all processing is ephemeral, all data is encrypted at rest, or that no data is shared without evidence.

## Android build and release

- Preserve application ID uk.co.kommee.app. Target Android 16/API 36 or higher for new uploads (Google Play current requirement). Verify merged manifest and AAB, including native libraries and 16 KB compatibility; check final permissions and SDK disclosures.
- Production WebView debugging and debug logging disabled. Use only the intended production HTTPS origin. Never use preview credentials or customer data for test builds. Confirm widget deep links do not switch origin and private widget data clears on sign-out and workspace changes.
- Consumption-only Android navigation: no in-app Stripe purchase links or acquisition/checkout routes. Verify actual WebView behaviour including deep links, login, legal pages, and any programmatic redirects. User-agent checks are not security authorization.
- Reconcile the existing Android release workflow branch with current main rather than merging the stale branch wholesale. Use reviewed dependencies, versionCode greater than any prior Play upload, and secure local upload-key signing or protected CI. No signing secrets in GitHub or chat.
- Generate and verify signed AAB, test on an internal Play track with isolated reviewer/test account. Verify login, permissions, restaurant switching, invoices, orders, stock, rotas, camera denial, logout and error recovery. Confirm Play Console Data Safety, content rating, reviewer access and store listing. Do not submit to production without founder approval and QA evidence.

References:
- https://support.google.com/googleplay/android-developer/answer/13327111
- https://support.google.com/googleplay/android-developer/answer/10144311
- https://support.google.com/googleplay/android-developer/answer/11926878
- https://support.google.com/googleplay/android-developer/answer/10281818
- https://developer.android.com/guide/practices/page-sizes
- https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-erasure/
