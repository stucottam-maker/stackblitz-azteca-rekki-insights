"""Sign a verified production APK with an existing key; never generate or change a key."""
import argparse
import os
from pathlib import Path
import re
import subprocess
from verify import verify

parser = argparse.ArgumentParser()
parser.add_argument("unsigned_apk", type=Path)
parser.add_argument("output_apk", type=Path)
parser.add_argument("--apksigner", required=True, type=Path)
parser.add_argument("--aapt", required=True, type=Path)
parser.add_argument("--keystore", required=True, type=Path)
parser.add_argument("--alias", required=True)
parser.add_argument("--cert-sha256", required=True, help="Previously registered signing/upload certificate SHA-256")
parser.add_argument("--version-code", required=True, type=int)
args = parser.parse_args()
fingerprint = re.sub(r"[:\s]", "", args.cert_sha256).lower()
if not re.fullmatch(r"[a-f0-9]{64}", fingerprint):
    parser.error("Expected an existing certificate fingerprint")
if args.version_code <= 102:
    parser.error("Version code must exceed observed Play version 102; check latest Play upload first")
if args.output_apk.exists() or not args.keystore.is_file():
    parser.error("Output must not exist and original key must be available")
if not all(os.environ.get(name) for name in ("KOMMEE_KEYSTORE_PASSWORD", "KOMMEE_KEY_PASSWORD")):
    parser.error("Missing secure signing password environment variables")
verify(args.unsigned_apk, "production")
badging = subprocess.check_output([args.aapt, "dump", "badging", args.unsigned_apk], text=True)
if f"package: name='uk.co.kommee.app' versionCode='{args.version_code}'" not in badging:
    parser.error("Production package or version mismatch")
# Check the original key's public certificate before any signature is produced.
public_cert = subprocess.check_output([
    "keytool", "-exportcert", "-keystore", args.keystore,
    "-alias", args.alias, "-storepass:env", "KOMMEE_KEYSTORE_PASSWORD",
])
import hashlib
if hashlib.sha256(public_cert).hexdigest() != fingerprint:
    parser.error("Certificate does not match the previously registered key")
try:
    subprocess.run([
        args.apksigner, "sign", "--ks", args.keystore, "--ks-key-alias", args.alias,
        "--ks-pass", "env:KOMMEE_KEYSTORE_PASSWORD", "--key-pass", "env:KOMMEE_KEY_PASSWORD",
        "--out", args.output_apk, args.unsigned_apk,
    ], check=True)
    signature = subprocess.check_output([args.apksigner, "verify", "--verbose", "--print-certs", args.output_apk], text=True)
    actual = re.findall(r"certificate SHA-256 digest:\s*([0-9a-fA-F]+)", signature)
    if [x.lower() for x in actual] != [fingerprint]:
        raise ValueError("APK signer fingerprint mismatch")
    verify(args.output_apk, "production")
except Exception:
    args.output_apk.unlink(missing_ok=True)
    raise
print("Verified production APK signature, certificate, package, version and packaged origin.")
