#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1 || ! command -v npx >/dev/null 2>&1; then
  echo "Node.js/npm/npx are required. Install Node first, then rerun this script."
  exit 1
fi

echo "Installing/pinning Capacitor Android tooling..."
npm install --no-save --ignore-scripts --package-lock=false \
  @capacitor/core@8 \
  @capacitor/cli@8 \
  @capacitor/android@8 \
  @capacitor/camera@8 \
  @capacitor/filesystem@8

if [ ! -d android ]; then
  echo "Generating Android project..."
  npx cap add android
else
  echo "Android project already exists."
fi

echo "Syncing Capacitor web shell and native plugins..."
npx cap sync android

echo "Applying Kommee native identity and permissions..."
python3 - <<'PY'
from pathlib import Path
import re

root = Path("android/app/src/main")
res = root / "res"

for path in res.glob("values*/strings.xml"):
    contents = path.read_text()
    contents, count = re.subn(r'(<string name="app_name">).*?(</string>)', r'\g<1>Kommee\g<2>', contents)
    if count == 0:
        contents = contents.replace("</resources>", '    <string name="app_name">Kommee</string>\n</resources>')
    path.write_text(contents)

manifest = root / "AndroidManifest.xml"
contents = manifest.read_text()
contents = re.sub(r'android:label="[^"]*"', 'android:label="Kommee"', contents, count=1)

additions = []
if "android.permission.CAMERA" not in contents:
    additions.append('    <uses-permission android:name="android.permission.CAMERA" />')
if "android.hardware.camera.any" not in contents:
    additions.append('    <uses-feature android:name="android.hardware.camera.any" android:required="false" />')

if additions:
    marker = "    <application"
    if marker not in contents:
        raise SystemExit("Could not locate <application> in AndroidManifest.xml")
    contents = contents.replace(marker, "\n".join(additions) + "\n\n" + marker, 1)

manifest.write_text(contents)
print("Kommee identity and camera permission applied.")
PY

echo "Applying Kommee launcher and splash branding..."
RES="android/app/src/main/res"
mkdir -p "$RES/values" "$RES/drawable" "$RES/mipmap-anydpi" "$RES/mipmap-anydpi-v26" "$RES/mipmap-anydpi-v33"

cat > "$RES/values/kommee_colors.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="kommee_forest">#315C46</color>
    <color name="kommee_cream">#F7F5ED</color>
    <color name="kommee_sage">#A9C9B4</color>
    <color name="kommee_coral">#F08C72</color>
</resources>
EOF

cat > "$RES/drawable/kommee_launcher_foreground.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <path
        android:fillColor="@android:color/transparent"
        android:strokeColor="#A9C9B4"
        android:strokeWidth="12"
        android:strokeLineCap="round"
        android:pathData="M37,29 L37,79" />
    <path
        android:fillColor="@android:color/transparent"
        android:strokeColor="#F7F5ED"
        android:strokeWidth="11.5"
        android:strokeLineCap="round"
        android:pathData="M74,31 L49,54" />
    <path
        android:fillColor="@android:color/transparent"
        android:strokeColor="#F08C72"
        android:strokeWidth="11.5"
        android:strokeLineCap="round"
        android:pathData="M50,55 L76,78" />
</vector>
EOF

cat > "$RES/mipmap-anydpi/ic_launcher.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="rectangle">
            <solid android:color="@color/kommee_forest" />
        </shape>
    </item>
    <item android:drawable="@drawable/kommee_launcher_foreground" />
</layer-list>
EOF
cp "$RES/mipmap-anydpi/ic_launcher.xml" "$RES/mipmap-anydpi/ic_launcher_round.xml"

cat > "$RES/mipmap-anydpi-v26/ic_launcher.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/kommee_forest" />
    <foreground android:drawable="@drawable/kommee_launcher_foreground" />
</adaptive-icon>
EOF
cp "$RES/mipmap-anydpi-v26/ic_launcher.xml" "$RES/mipmap-anydpi-v26/ic_launcher_round.xml"

cat > "$RES/mipmap-anydpi-v33/ic_launcher.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/kommee_forest" />
    <foreground android:drawable="@drawable/kommee_launcher_foreground" />
</adaptive-icon>
EOF
cp "$RES/mipmap-anydpi-v33/ic_launcher.xml" "$RES/mipmap-anydpi-v33/ic_launcher_round.xml"

cat > "$RES/drawable/kommee_splash.xml" <<'EOF'
<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
    <item>
        <shape android:shape="rectangle">
            <solid android:color="@color/kommee_forest" />
        </shape>
    </item>
    <item
        android:width="144dp"
        android:height="144dp"
        android:gravity="center"
        android:drawable="@drawable/kommee_launcher_foreground" />
</layer-list>
EOF

python3 - <<'PY'
from pathlib import Path

res = Path("android/app/src/main/res")
for styles in res.glob("values*/styles.xml"):
    text = styles.read_text()
    text = text.replace("@drawable/splash", "@drawable/kommee_splash")
    text = text.replace(
        '<item name="android:windowSplashScreenBackground">@color/colorPrimary</item>',
        '<item name="android:windowSplashScreenBackground">@color/kommee_forest</item>',
    )
    text = text.replace(
        '<item name="android:statusBarColor">@color/colorPrimaryDark</item>',
        '<item name="android:statusBarColor">@color/kommee_forest</item>',
    )
    styles.write_text(text)
print("Kommee launcher and splash branding applied.")
PY

echo "Applying Kommee Android home widgets..."
python3 scripts/android-widget-patch.py

echo
echo "Kommee Android project is ready."
echo "Open it with:"
echo '  open -a "Android Studio" android'
echo
echo "For a local debug build:"
echo "  cd android && ./gradlew assembleDebug"
