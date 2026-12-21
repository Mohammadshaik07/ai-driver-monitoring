from __future__ import annotations

import os
import sys
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../backend")))

from app.security import (  # noqa: E402
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_password_hashing_roundtrip():
    pw = "StrongPass@2026"
    h1 = hash_password(pw)
    h2 = hash_password(pw)
    assert h1 != h2  # unique random salt per hash
    assert verify_password(pw, h1) is True
    assert verify_password("WrongPass!", h1) is False


def test_jwt_create_verify_and_tamper_rejection():
    secret = "unit-test-secret-key"
    token = create_access_token("42", secret, expires_minutes=10, extra_claims={"role": "admin"})
    claims = decode_access_token(token, secret)
    assert claims is not None
    assert claims["sub"] == "42"
    assert claims["role"] == "admin"

    # Tampered signature rejected
    assert decode_access_token(token[:-2] + "aa", secret) is None
    # Wrong secret rejected
    assert decode_access_token(token, "other-secret") is None

    # Expired token rejected
    expired = create_access_token("42", secret, expires_minutes=-1)
    assert decode_access_token(expired, secret) is None
