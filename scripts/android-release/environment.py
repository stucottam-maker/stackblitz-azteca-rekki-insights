"""Fail-closed native build targets. Approved preview origins must be verified against Kommee Test before addition."""
import argparse
import copy
import json
from pathlib import Path

PRODUCTION_ORIGIN = "https://kommee.co.uk"
PRODUCTION_APP_ID = "uk.co.kommee.app"
TEST_APP_ID = "uk.co.kommee.app.preview"
# Existing dashboard preview: verified as a Vercel preview deployment using the Kommee Test environment.
APPROVED_TEST_ORIGINS = frozenset({
    "https://stackblitz-azteca-rekki-insights-2f3t1likr.vercel.app",
})


def configure(source, kind, preview_url=None):
    config = copy.deepcopy(source)
    if kind == "production":
        if preview_url is not None:
            raise ValueError("Production cannot use a preview origin")
        app_id, name, origin = PRODUCTION_APP_ID, "Kommee", PRODUCTION_ORIGIN
    elif kind == "test":
        if preview_url not in APPROVED_TEST_ORIGINS:
            raise ValueError("Test requires an explicitly approved Kommee Test origin; no production fallback")
        app_id, name, origin = TEST_APP_ID, "Kommee Test", preview_url
    else:
        raise ValueError("Unknown build target")
    config.update(appId=app_id, appName=name, loggingBehavior="none")
    config["server"] = {"url": origin, "cleartext": False}
    config["android"].update(allowMixedContent=False, webContentsDebuggingEnabled=False)
    return config


def validate(config):
    kind = ("production" if config.get("appId") == PRODUCTION_APP_ID else
            "test" if config.get("appId") == TEST_APP_ID else None)
    if not kind:
        raise ValueError("Unexpected native package")
    expected = configure(config, kind, config["server"]["url"] if kind == "test" else None)
    for field in ("appId", "appName", "server", "loggingBehavior"):
        if config.get(field) != expected[field]:
            raise ValueError(f"Unexpected native {field}")
    if config["android"] != expected["android"]:
        raise ValueError("Insecure native Android settings")
    return kind


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("config", type=Path)
    parser.add_argument("--kind", choices=["production", "test"], required=True)
    parser.add_argument("--preview-url")
    args = parser.parse_args()
    try:
        result = configure(json.loads(args.config.read_text()), args.kind, args.preview_url)
        validate(result)
    except ValueError as exc:
        parser.error(str(exc))
    args.config.write_text(json.dumps(result, indent=2) + "\n")
    print(f"{args.kind}: {result['appId']} -> {result['server']['url']}")


if __name__ == "__main__":
    main()
