"""Wires inroad-intelligence into the local stack's service-token trust, in
the repos' own .env files (all gitignored). Idempotent; prints which files
changed, never a key.

- inroad-intelligence gets its own signing key (generated once) and trusts
  inroad-api's public key, derived from inroad-api's private key.
- inroad-sourcing trusts inroad-intelligence's public key.

Run with inroad-intelligence's interpreter (it has `cryptography`):
  introlee-intelligence/.venv/bin/python introlee-docs/local/link-intelligence.py
"""

from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

ROOT = Path(__file__).resolve().parents[2]
API_ENV = ROOT / "introlee-api" / ".env"
INTEL_ENV = ROOT / "introlee-intelligence" / ".env"
SOURCING_ENV = ROOT / "introlee-sourcing" / ".env"
TRUSTED = "SERVICE_AUTH_TRUSTED_ISSUERS"

sys.path.insert(0, str(ROOT / "introlee-intelligence"))
from app.core.service_tokens import generate_keypair  # noqa: E402


def read(path: Path) -> dict[str, str]:
    values = {}
    for line in path.read_text().splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip("'\"")
    return values


def write(path: Path, updates: dict[str, str]) -> bool:
    lines = path.read_text().splitlines()
    current = read(path)
    if all(current.get(k) == v for k, v in updates.items()):
        return False
    remaining = dict(updates)
    for i, line in enumerate(lines):
        key = line.split("=", 1)[0].strip()
        if key in remaining and not line.lstrip().startswith("#"):
            lines[i] = f"{key}='{remaining.pop(key)}'"
    lines += [f"{key}='{value}'" for key, value in remaining.items()]
    path.write_text("\n".join(lines) + "\n")
    path.chmod(0o600)
    return True


def public_key(private_b64: str) -> str:
    raw = base64.urlsafe_b64decode(private_b64 + "=" * (-len(private_b64) % 4))
    public = Ed25519PrivateKey.from_private_bytes(raw).public_key()
    return base64.urlsafe_b64encode(public.public_bytes(Encoding.Raw, PublicFormat.Raw)).decode().rstrip("=")


def with_issuer(raw: str, issuer: str, key_id: str, key: str) -> str:
    entries = [e for e in (json.loads(raw) if raw else []) if e["issuer"] != issuer]
    entries.append({"issuer": issuer, "subjects": [issuer], "keys": {key_id: key}})
    return json.dumps(entries, separators=(",", ":"))


def main() -> None:
    api = read(API_ENV)
    intel = read(INTEL_ENV)
    if not api.get("INROAD_SERVICE_TOKEN_PRIVATE_KEY"):
        sys.exit("introlee-api/.env has no INROAD_SERVICE_TOKEN_PRIVATE_KEY")

    key_id, private_key = intel.get("SERVICE_TOKEN_KEY_ID"), intel.get("SERVICE_TOKEN_PRIVATE_KEY")
    if not (key_id and private_key):
        key_id, private_key, _ = generate_keypair()

    changed = []
    if write(
        INTEL_ENV,
        {
            "SERVICE_TOKEN_ISSUER": "inroad-intelligence",
            "SERVICE_TOKEN_KEY_ID": key_id,
            "SERVICE_TOKEN_PRIVATE_KEY": private_key,
            TRUSTED: with_issuer(
                intel.get(TRUSTED, ""),
                "inroad-api",
                api["INROAD_SERVICE_TOKEN_KEY_ID"],
                public_key(api["INROAD_SERVICE_TOKEN_PRIVATE_KEY"]),
            ),
            "INTELLIGENCE_CALLERS": '["inroad-api"]',
        },
    ):
        changed.append("introlee-intelligence/.env")
    sourcing = read(SOURCING_ENV)
    trusted = with_issuer(
        sourcing.get(TRUSTED, ""), "inroad-intelligence", key_id, public_key(private_key)
    )
    if write(SOURCING_ENV, {TRUSTED: trusted}):
        changed.append("introlee-sourcing/.env")
    print("updated: " + (", ".join(changed) if changed else "nothing, already linked"))


if __name__ == "__main__":
    main()
