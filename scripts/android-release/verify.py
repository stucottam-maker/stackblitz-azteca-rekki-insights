"""Check the actual packaged Capacitor configuration before any artifact delivery."""
import argparse
import json
from pathlib import Path
from zipfile import ZipFile
from environment import validate, PRODUCTION_ORIGIN


def verify(path, kind):
    with ZipFile(path) as archive:
        names = archive.namelist()
        candidates = [name for name in names if name.endswith("/assets/capacitor.config.json") or name == "assets/capacitor.config.json"]
        if len(candidates) != 1:
            raise ValueError("Missing or ambiguous packaged Capacitor configuration")
        config = json.loads(archive.read(candidates[0]))
        if validate(config) != kind:
            raise ValueError("Artifact target mismatch")
        dex = [name for name in names if name.endswith(".dex")]
        if not dex:
            raise ValueError("Missing native executable")
        expected_origin = config["server"]["url"].encode()
        if not any(expected_origin in archive.read(name) for name in dex):
            raise ValueError("Widget route does not contain expected build origin")
        if kind == "test" and any(PRODUCTION_ORIGIN.encode() in archive.read(name) for name in dex):
            raise ValueError("Test native executable contains production origin")
        return config


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("artifact", type=Path)
    parser.add_argument("--kind", choices=["production", "test"], required=True)
    args = parser.parse_args()
    config = verify(args.artifact, args.kind)
    print(f"verified {args.kind}: {config['appId']} -> {config['server']['url']}")


if __name__ == "__main__":
    main()
