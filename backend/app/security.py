"""Password hashing (PBKDF2-HMAC-SHA256) and HS256 JWT helpers.

Implemented using Python's standard library so it works reliably across
Python 3.7-3.13 without fragile native wheel dependencies.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from typing import Any, Dict, Optional

PBKDF2_ITERATIONS = 120000


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(encoded: str) -> bytes:
    padding = "=" * (-len(encoded) % 4)
    return base64.urlsafe_b64decode(encoded + padding)


def hash_password(password: str) -> str:
    """Hash a plaintext password using salted PBKDF2-HMAC-SHA256."""
    if not password or len(password) < 6:
        raise ValueError("Password must be at least 6 characters long.")
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS
    )
    return "pbkdf2_sha256${0}${1}${2}".format(
        PBKDF2_ITERATIONS,
        base64.b64encode(salt).decode("ascii"),
        base64.b64encode(digest).decode("ascii"),
    )


def verify_password(password: str, stored_hash: str) -> bool:
    """Constant-time password verification against a stored PBKDF2 hash."""
    try:
        scheme, iter_str, salt_b64, digest_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = base64.b64decode(salt_b64.encode("ascii"))
        expected = base64.b64decode(digest_b64.encode("ascii"))
        actual = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt, iterations
        )
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def create_access_token(
    subject: str,
    secret_key: str,
    expires_minutes: int = 120,
    extra_claims: Optional[Dict[str, Any]] = None,
) -> str:
    """Create a signed HS256 JWT access token."""
    now = int(time.time())
    payload: Dict[str, Any] = {
        "sub": str(subject),
        "iat": now,
        "exp": now + int(expires_minutes * 60),
    }
    if extra_claims:
        payload.update(extra_claims)

    header = {"alg": "HS256", "typ": "JWT"}
    header_b64 = _b64url_encode(
        json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    payload_b64 = _b64url_encode(
        json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    )
    signing_input = "{0}.{1}".format(header_b64, payload_b64).encode("ascii")
    signature = hmac.new(
        secret_key.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()
    return "{0}.{1}.{2}".format(header_b64, payload_b64, _b64url_encode(signature))


def decode_access_token(token: str, secret_key: str) -> Optional[Dict[str, Any]]:
    """Verify HS256 signature and expiration; return claims dict or None."""
    try:
        parts = token.split(".")
        if len(parts) != 3:
            return None
        header_b64, payload_b64, sig_b64 = parts
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
        if header.get("alg") != "HS256":
            return None

        signing_input = "{0}.{1}".format(header_b64, payload_b64).encode("ascii")
        expected_sig = hmac.new(
            secret_key.encode("utf-8"), signing_input, hashlib.sha256
        ).digest()
        actual_sig = _b64url_decode(sig_b64)
        if not hmac.compare_digest(expected_sig, actual_sig):
            return None

        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def generate_otp_code() -> str:
    """Generate a cryptographically random 6-digit numeric OTP code."""
    return "{0:06d}".format(secrets.randbelow(1000000))


def hash_otp_code(code: str, secret_key: str) -> str:
    """Compute HMAC-SHA256 digest for storing OTP codes securely."""
    return hmac.new(
        secret_key.encode("utf-8"),
        str(code).strip().encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def verify_otp_code(code: str, stored_hash: str, secret_key: str) -> bool:
    """Constant-time verification of a 6-digit OTP against its stored hash."""
    candidate = hash_otp_code(code, secret_key)
    return hmac.compare_digest(candidate, str(stored_hash))


def mask_email(email: str) -> str:
    """Mask an email address for UI display (e.g. sh***@gmail.com)."""
    try:
        local, domain = email.split("@", 1)
        if len(local) <= 2:
            return local[0] + "***@" + domain
        return local[:2] + "***@" + domain
    except Exception:
        return "***"
