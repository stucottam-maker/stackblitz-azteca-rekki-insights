# Kommee Android environment isolation
- Production: `uk.co.kommee.app`, display name Kommee, exact origin `https://kommee.co.uk`; Vercel production points to project `owwabaoxadjhkxiijbjp`.
- Test: `uk.co.kommee.app.preview`, display name Kommee Test, only an explicitly approved preview origin. Vercel preview points to Kommee Test `zfkzpqqyzjizjxijmpde`. The currently approved origin is the existing dashboard preview; any replacement must be reviewed against its deployed Supabase reference before adding to the allowlist.
- Widget links follow the packaged environment; no implicit production fallback. Both targets disable WebView debugging, mixed content and cleartext.
- Run `python3 scripts/android-release/test_environment.py -v`. This checks configuration, generated widget code and artifact-checker fixtures, not a native build or device.
- Build production using `prepare.py <new-work-dir> --kind production --version-code <verified-next-code>`; then assembleRelease in the generated Android directory. Require version code greater than every Play upload (103 was attached to the internal QA draft on 1 January 2027).
- Build test via Android Debug APK workflow with the explicitly approved preview URL. The isolation branch also triggers unsigned production and debug-test CI builds using candidate version 104; signing is disabled for push events. Test APK uses its own package and cannot replace production. No public rolling release is updated by this workflow.
- Use the original signing/upload keystore only. Do not generate a new key, paste key material in chat, or commit credentials. The protected GitHub environment `android-production-signing` must have required approvers/trusted-branch restrictions and original key material in encrypted secrets named in the workflow. The manual signing workflow must be reviewed and available on the default branch before dispatch via GitHub. It is not a production web deployment.
- The signing script requires the exact SHA-256 of the existing registered certificate, checks the certificate before signing, then checks package, version, embedded origin and signature in the signed output.
- If Play App Signing uses a different app-signing certificate, an APK signed with the upload key cannot update the Play-installed app. Use the signed AAB through the existing approved Play release process for Play-distributed updates; this APK workflow does not upload to Play or release publicly.
- Before handing off a final production APK, confirm native build, certificate, version, runtime production origin, BRIX membership and device update/install. Test side-by-side install and native widget links. Do not declare the whole app launch-ready merely from config verification.


The protected manual job takes the unsigned APK and AAB from the same build.
After the package, APK version, origin and registered certificate checks it signs
the App Bundle with jarsigner and verifies the result against the keystore alias.
Check the actual signed bundle manifest and version with bundletool before upload.
Use the upload certificate registered for this app. If the APK and AAB require
different keys, stop and review the signing configuration. No Play upload occurs.
