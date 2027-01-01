"""Prepare the unsigned Play shell in a fresh directory using the existing CI branding."""
import argparse
import json
from pathlib import Path
import shutil
import subprocess
import yaml
from environment import configure, validate

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser()
parser.add_argument("directory", type=Path)
parser.add_argument("--version-code", required=True, type=int)
parser.add_argument("--kind", choices=["production", "test"], default="production")
parser.add_argument("--preview-url")
args = parser.parse_args()
out = args.directory.resolve()
if not 1 <= args.version_code <= 2100000000 or (args.kind == "production" and args.version_code <= 103):
    parser.error("Invalid Play version code")
try:
    config = configure(json.loads((root / "capacitor.config.json").read_text()), args.kind, args.preview_url)
    validate(config)
except ValueError as exc:
    parser.error(str(exc))
out.mkdir()
for name in ("package.json", "package-lock.json"):
    shutil.copy(root / "scripts/android-release" / name, out)
(out / "capacitor.config.json").write_text(json.dumps(config, indent=2) + "\n")
shutil.copytree(root / "capacitor-shell", out / "capacitor-shell")
(out / "scripts/android-release").mkdir(parents=True)
shutil.copy(root / "scripts/android-release/environment.py", out / "scripts/android-release")
shutil.copy(root / "scripts/android-widget-patch.py", out / "scripts")
subprocess.run(["npm", "ci", "--ignore-scripts"], cwd=out, check=True)
subprocess.run(["node_modules/.bin/cap", "add", "android"], cwd=out, check=True)
subprocess.run(["node_modules/.bin/cap", "sync", "android"], cwd=out, check=True)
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
