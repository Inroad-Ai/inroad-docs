"""Create the local admin service identity and grant only its admin scopes.

Run once with the API virtual environment:

    inroad-api/.venv/bin/python inroad-docs/local/link-admin.py

It edits only ignored .env files.  The private key remains in inroad-api;
sourcing and intelligence receive its public key in their trusted keyrings.
"""

from __future__ import annotations

import base64
import json
import sys
from pathlib import Path

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat

ROOT = Path(__file__).resolve().parents[2]
API_ENV = ROOT / "inroad-api" / ".env"
SOURCING_ENV = ROOT / "inroad-sourcing" / ".env"
INTELLIGENCE_ENV = ROOT / "inroad-intelligence" / ".env"
TRUSTED = "SERVICE_AUTH_TRUSTED_ISSUERS"

sys.path.insert(0, str(ROOT / "inroad-api"))
from app.core.service_tokens import generate_keypair  # noqa: E402


def read(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for line in path.read_text().splitlines():
        if "=" in line and not line.lstrip().startswith("#"):
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip().strip("'\"")
    return values


def write(path: Path, updates: dict[str, str]) -> bool:
    lines = path.read_text().splitlines()
    current = read(path)
    if all(current.get(key) == value for key, value in updates.items()):
        return False
    remaining = dict(updates)
    for index, line in enumerate(lines):
        key = line.split("=", 1)[0].strip()
        if key in remaining and not line.lstrip().startswith("#"):
            lines[index] = f"{key}='{remaining.pop(key)}'"
    lines += [f"{key}='{value}'" for key, value in remaining.items()]
    path.write_text("\n".join(lines) + "\n")
    path.chmod(0o600)
    return True


def public_key(private_b64: str) -> str:
    raw = base64.urlsafe_b64decode(private_b64 + "=" * (-len(private_b64) % 4))
    public = Ed25519PrivateKey.from_private_bytes(raw).public_key()
    return base64.urlsafe_b64encode(public.public_bytes(Encoding.Raw, PublicFormat.Raw)).decode().rstrip("=")


def with_issuer(raw: str, issuer: str, key_id: str, key: str) -> str:
    entries = [entry for entry in (json.loads(raw) if raw else []) if entry["issuer"] != issuer]
    entries.append({"issuer": issuer, "subjects": [issuer], "keys": {key_id: key}})
    return json.dumps(entries, separators=(",", ":"))


def main() -> None:
    api = read(API_ENV)
    key_id = api.get("INROAD_ADMIN_SERVICE_TOKEN_KEY_ID", "")
    private_key = api.get("INROAD_ADMIN_SERVICE_TOKEN_PRIVATE_KEY", "")
    if not (key_id and private_key):
        key_id, private_key, _ = generate_keypair()
    changed: list[str] = []
    if write(
        API_ENV,
        {
            "INROAD_ADMIN_SERVICE_TOKEN_KEY_ID": key_id,
            "INROAD_ADMIN_SERVICE_TOKEN_PRIVATE_KEY": private_key,
        },
    ):
        changed.append("inroad-api/.env")
    public = public_key(private_key)
    sourcing = read(SOURCING_ENV)
    if write(
        SOURCING_ENV,
        {
            TRUSTED: with_issuer(sourcing.get(TRUSTED, ""), "inroad-admin", key_id, public),
            "ADMIN_READ_CALLERS": '["inroad-admin"]',
            "ADMIN_WRITE_CALLERS": '["inroad-admin"]',
        },
    ):
        changed.append("inroad-sourcing/.env")
    intelligence = read(INTELLIGENCE_ENV)
    if write(
        INTELLIGENCE_ENV,
        {
            TRUSTED: with_issuer(intelligence.get(TRUSTED, ""), "inroad-admin", key_id, public),
            "ADMIN_CALLERS": '["inroad-admin"]',
        },
    ):
        changed.append("inroad-intelligence/.env")
    print("updated: " + (", ".join(changed) if changed else "nothing, already linked"))


if __name__ == "__main__":
    main()
