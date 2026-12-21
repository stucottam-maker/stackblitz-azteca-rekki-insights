"""Prepare the unsigned Play shell in a fresh directory using the existing CI branding."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import yaml

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("--version-code", required=True, type=int)
args = parser.parse_args()
out = args.directory.resolve()
if not 1 <= args.version_code <= 2100000000:
    parser.error("Invalid Play version code")
config = json.loads((root / "capacitor.config.json").read_text())
if (config["appId"] != "uk.co.kommee.app" or
    config["server"] != {"url": "https://kommee.co.uk", "cleartext": False} or
    config["android"]["webContentsDebuggingEnabled"] or config["android"]["allowMixedContent"]):
    parser.error("Invalid production shell settings")
out.mkdir()
for name in ("package.json", "package-lock.json"):
    shutil.copy(root / "scripts/android-release" / name, out)
shutil.copy(root / "capacitor.config.json", out)
shutil.copytree(root / "capacitor-shell", out / "capacitor-shell")
(out / "scripts").mkdir()
shutil.copy(root / "scripts/android-widget-patch.py", out / "scripts")
subprocess.run(["npm", "ci", "--ignore-scripts"], cwd=out, check=True)
subprocess.run(["node_modules/.bin/cap", "add", "android"], cwd=out, check=True)
steps = yaml.safe_load((root / ".github/workflows/android-debug.yml").read_text())["jobs"]["build-android-debug"]["steps"]
for label in ("Enforce Kommee native application identity", "Declare Android camera permission",
              "Apply Kommee Android branding", "Add Kommee Android home widgets"):
    command = next(step["run"] for step in steps if step.get("name") == label)
    subprocess.run(["bash", "-eu", "-c", command], cwd=out, check=True)
gradle = out / "android/app/build.gradle"
source = gradle.read_text()
if source.count("versionCode 1\n") != 1 or source.count('versionName "1.0"') != 1:
    raise ValueError("Unexpected Android template")
gradle.write_text(source.replace("versionCode 1\n", f"versionCode {args.version_code}\n")
                  .replace('versionName "1.0"', 'versionName "1.0.0"'))
