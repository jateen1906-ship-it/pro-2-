"""Stateless HMAC run tokens and short share ids."""

import hashlib
import hmac
import secrets
import string
import time

from .config import get_settings

_ALPHABET = string.ascii_letters + string.digits


def _sign(message: str) -> str:
    key = get_settings().secret_key.get_secret_value().encode()
    return hmac.new(key, message.encode(), hashlib.sha256).hexdigest()[:40]


def issue_token(run_id: str, seed: int, mode: str, player_id: str, issued_at: int | None = None) -> str:
    issued = issued_at if issued_at is not None else int(time.time())
    return f"{issued}.{_sign(f'{run_id}|{seed}|{mode}|{player_id}|{issued}')}"


def verify_token(token: str, run_id: str, seed: int, mode: str, player_id: str) -> int | None:
    """Return the issue timestamp if the token is authentic, else None."""
    try:
        issued_s, sig = token.split(".", 1)
        issued = int(issued_s)
    except ValueError:
        return None
    expected = _sign(f"{run_id}|{seed}|{mode}|{player_id}|{issued}")
    return issued if hmac.compare_digest(expected, sig) else None


def share_id(length: int = 9) -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(length))
