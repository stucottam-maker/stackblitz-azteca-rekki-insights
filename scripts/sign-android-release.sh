#!/usr/bin/env bash
# Sign a reviewed unsigned Kommee release locally. No secret material is copied to GitHub.
set -euo pipefail
umask 077
if [[ $# -ne 4 ]]; then
  echo "Usage: bash scripts/sign-android-release.sh <upload-keystore> <alias> <unsigned-aab> <unsigned-apk>" >&2
  exit 2
fi
keystore="$1"; alias="$2"; aab="$3"; apk="$4"
for f in "$keystore" "$aab" "$apk"; do [[ -f "$f" ]] || { echo "Input file missing: $f" >&2; exit 2; }; done
[[ ! -e kommee.aab && ! -e kommee.apk ]] || { echo "Refusing to overwrite signed output" >&2; exit 2; }
: "${ANDROID_HOME:?Set ANDROID_HOME to the installed Android SDK}"
command -v jarsigner >/dev/null
command -v keytool >/dev/null
tools="$(find "$ANDROID_HOME/build-tools" -type f -name apksigner | sort -V | tail -n 1)"
[[ -x "$tools" ]] || { echo "Install Android SDK build-tools" >&2; exit 2; }
zipalign="$(dirname "$tools")/zipalign"
[[ -x "$zipalign" ]] || exit 2
echo "Confirm the certificate fingerprint matches your registered Google Play upload key (if already configured)."
keytool -list -v -keystore "$keystore" -alias "$alias"
read -r -p "Continue with this upload key? [yes/no] " confirmed
[[ "$confirmed" = yes ]] || exit 2
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
# Both tools request passwords interactively; never use command-line secrets or a repository file.
jarsigner -keystore "$keystore" -signedjar "$tmp/kommee.aab" "$aab" "$alias"
jarsigner -verify "$tmp/kommee.aab"
"$zipalign" -P 16 -f 4 "$apk" "$tmp/aligned.apk"
"$tools" sign --ks "$keystore" --ks-key-alias "$alias" --out "$tmp/kommee.apk" "$tmp/aligned.apk"
"$tools" verify --verbose --print-certs "$tmp/kommee.apk"
mv "$tmp/kommee.aab" kommee.aab
mv "$tmp/kommee.apk" kommee.apk
echo "Created signed kommee.aab and kommee.apk. The APK uses the upload key, not the Play app-signing key."
