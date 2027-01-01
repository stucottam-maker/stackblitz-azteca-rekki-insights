import copy
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from zipfile import ZipFile
from environment import configure, validate, APPROVED_TEST_ORIGINS, PRODUCTION_ORIGIN
from verify import verify

ROOT = Path(__file__).resolve().parents[2]
SOURCE = json.loads((ROOT / "capacitor.config.json").read_text())
PREVIEW = next(iter(APPROVED_TEST_ORIGINS))


class BuildIsolation(unittest.TestCase):
    def test_used_version_is_refused_before_signing(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = subprocess.run([
                sys.executable, ROOT / "scripts/android-release/sign.py", "input.apk", "out.apk",
                "--apksigner", "unused", "--aapt", "unused", "--keystore", "absent",
                "--alias", "unused", "--cert-sha256", "0" * 64, "--version-code", "103",
            ], cwd=tmp, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("103", result.stderr)

    def test_app_bundle_layout(self):
        with tempfile.TemporaryDirectory() as tmp:
            bundle = Path(tmp) / "fixture.aab"
            config = configure(SOURCE, "production")
            with ZipFile(bundle, "w") as archive:
                archive.writestr("base/assets/capacitor.config.json", json.dumps(config))
                archive.writestr("base/dex/classes.dex", PRODUCTION_ORIGIN)
            self.assertEqual(verify(bundle, "production"), config)
            with self.assertRaises(ValueError):
                verify(bundle, "test")


    def test_production(self):
        original = copy.deepcopy(SOURCE)
        c = configure(SOURCE, "production")
        self.assertEqual(validate(c), "production")
        self.assertEqual(c["server"]["url"], PRODUCTION_ORIGIN)
        self.assertEqual(c["appId"], "uk.co.kommee.app")
        self.assertEqual(SOURCE, original)

    def test_test_only_approved_origin(self):
        c = configure(SOURCE, "test", PREVIEW)
        self.assertEqual(validate(c), "test")
        self.assertEqual(c["appId"], "uk.co.kommee.app.preview")
        self.assertEqual(c["appName"], "Kommee Test")
        for wrong in (None, "", PRODUCTION_ORIGIN, PREVIEW + "/", PREVIEW + "?x=1", "https://unapproved.vercel.app"):
            with self.subTest(wrong=wrong), self.assertRaises(ValueError):
                configure(SOURCE, "test", wrong)
        with self.assertRaises(ValueError):
            configure(SOURCE, "production", PREVIEW)

    def test_reject_tampered_config(self):
        for field, value in (("server", {"url": PRODUCTION_ORIGIN, "cleartext": False}),
                             ("appName", "Kommee"), ("loggingBehavior", "debug")):
            c = configure(SOURCE, "test", PREVIEW)
            c[field] = value
            with self.assertRaises(ValueError):
                validate(c)
        c = configure(SOURCE, "production")
        c["android"]["webContentsDebuggingEnabled"] = True
        with self.assertRaises(ValueError):
            validate(c)

    def test_widget_generation_for_both_targets(self):
        for kind, url in (("production", None), ("test", PREVIEW)):
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as tmp:
                out = Path(tmp)
                c = configure(SOURCE, kind, url)
                (out / "capacitor.config.json").write_text(json.dumps(c))
                manifest = out / "android/app/src/main/AndroidManifest.xml"
                manifest.parent.mkdir(parents=True)
                manifest.write_text('<manifest><application android:allowBackup="true"></application></manifest>')
                subprocess.run([sys.executable, ROOT / "scripts/android-widget-patch.py"], cwd=out, check=True, capture_output=True)
                java = manifest.parent / "java" / c["appId"].replace(".", "/") / "MainActivity.java"
                s = java.read_text()
                self.assertIn(f'package {c["appId"]};', s)
                self.assertIn(f'BASE_URL = "{c["server"]["url"]}";', s)
                if kind == "test":
                    self.assertNotIn(PRODUCTION_ORIGIN, s)
                self.assertIn('android:allowBackup="false"', manifest.read_text())

    def test_artifact_checker_rejects_cross_environment(self):
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp) / "fixture.apk"
            for kind, url in (("production", None), ("test", PREVIEW)):
                c = configure(SOURCE, kind, url)
                with ZipFile(p, "w") as archive:
                    archive.writestr("assets/capacitor.config.json", json.dumps(c))
                    archive.writestr("classes.dex", c["server"]["url"])
                self.assertEqual(verify(p, kind), c)
                with self.assertRaises(ValueError):
                    verify(p, "production" if kind == "test" else "test")
            with ZipFile(p, "a") as archive:
                archive.writestr("classes2.dex", PRODUCTION_ORIGIN)
            with self.assertRaises(ValueError):
                verify(p, "test")


if __name__ == "__main__":
    unittest.main()
