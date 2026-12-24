from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any, Dict, Tuple

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.config import settings
from app.db.connection import get_db
from app.db.models import DriverProfile, EmailOTP, User
from app.db.schemas import (
    ConfirmEnable2FARequest,
    Disable2FARequest,
    ForgotPasswordRequest,
    Resend2FARequest,
    ResetPasswordRequest,
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserResponse,
    Verify2FARequest,
)
from app.security import (
    create_access_token,
    decode_access_token,
    generate_otp_code,
    hash_otp_code,
    hash_password,
    mask_email,
    verify_otp_code,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])

OTP_EXPIRE_MINUTES = 5
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_COOLDOWN_SECONDS = 30


def _issue_session_token(user: User) -> TokenResponse:
    token = create_access_token(
        subject=str(user.id),
        secret_key=settings.secret_key,
        expires_minutes=settings.access_token_expire_minutes,
        extra_claims={"role": user.role, "email": user.email},
    )
    return TokenResponse(access_token=token, user=UserResponse.from_orm(user))


def _create_and_send_otp(
    db: Session,
    user: User,
    purpose: str,
    enforce_cooldown: bool = False,
) -> Tuple[str, str]:
    """Create a hashed 6-digit OTP, send via SMTP (or dev_preview when unset).

    Returns (delivery_mode, dev_preview_code_or_empty).
    When real SMTP is configured, dev_preview_code is ALWAYS empty.
    """
    now = datetime.utcnow()
    if enforce_cooldown:
        latest = (
            db.query(EmailOTP)
            .filter(
                EmailOTP.user_id == user.id,
                EmailOTP.purpose == purpose,
                EmailOTP.used == False,  # noqa: E712
            )
            .order_by(EmailOTP.created_at.desc())
            .first()
        )
        if latest is not None:
            elapsed = (now - latest.created_at).total_seconds()
            if elapsed < OTP_RESEND_COOLDOWN_SECONDS:
                wait_s = int(OTP_RESEND_COOLDOWN_SECONDS - elapsed) + 1
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Please wait {0}s before requesting another verification code.".format(
                        wait_s
                    ),
                )

    # Invalidate any older unused codes for this purpose
    db.query(EmailOTP).filter(
        EmailOTP.user_id == user.id,
        EmailOTP.purpose == purpose,
        EmailOTP.used == False,  # noqa: E712
    ).update({"used": True}, synchronize_session=False)

    code = generate_otp_code()
    otp = EmailOTP(
        user_id=user.id,
        code_hash=hash_otp_code(code, settings.secret_key),
        purpose=purpose,
        attempts=0,
        used=False,
        expires_at=now + timedelta(minutes=OTP_EXPIRE_MINUTES),
    )
    db.add(otp)
    db.commit()

    from app.api.monitoring import alert_manager

    subject = "AI Driver Monitoring — Your Verification Code"
    body = (
        "Hello {name},\n\n"
        "Your 6-digit verification code is: {code}\n\n"
        "This code expires in {mins} minutes. Do not share it with anyone.\n"
        "If you did not request this, you can safely ignore this email."
    ).format(name=user.full_name, code=code, mins=OTP_EXPIRE_MINUTES)

    delivery = alert_manager.send_email(user.email, subject, body)
    if delivery["status"] == "sent":
        return "email_sent", ""
    if delivery["status"] == "dry_run":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Email delivery is not configured yet. Set SMTP_HOST, SMTP_PORT, "
                "SMTP_USER, SMTP_PASSWORD, and SMTP_FROM_EMAIL in .env and restart "
                "the backend to receive real OTP emails."
            ),
        )
    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail="Failed to send verification email: {0}".format(delivery["error"]),
    )


def _consume_otp(db: Session, user: User, purpose: str, code: str) -> None:
    clean = str(code).strip()
    if len(clean) != 6 or not clean.isdigit():
        raise HTTPException(status_code=400, detail="Verification code must be 6 digits.")

    otp = (
        db.query(EmailOTP)
        .filter(
            EmailOTP.user_id == user.id,
            EmailOTP.purpose == purpose,
            EmailOTP.used == False,  # noqa: E712
        )
        .order_by(EmailOTP.created_at.desc())
        .first()
    )
    if otp is None:
        raise HTTPException(
            status_code=400,
            detail="No active verification code found. Please request a new code.",
        )
    if datetime.utcnow() > otp.expires_at:
        otp.used = True
        db.commit()
        raise HTTPException(
            status_code=400,
            detail="Verification code has expired. Please request a new code.",
        )
    if otp.attempts >= OTP_MAX_ATTEMPTS:
        otp.used = True
        db.commit()
        raise HTTPException(
            status_code=429,
            detail="Too many incorrect attempts. Please request a new verification code.",
        )

    if not verify_otp_code(clean, otp.code_hash, settings.secret_key):
        otp.attempts += 1
        db.commit()
        remaining = max(0, OTP_MAX_ATTEMPTS - otp.attempts)
        raise HTTPException(
            status_code=401,
            detail="Invalid verification code. {0} attempt(s) remaining.".format(remaining),
        )

    otp.used = True
    db.commit()


@router.post("/register")
def register(payload: UserRegisterRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email_norm = payload.email.strip().lower()
    existing = db.query(User).filter(User.email == email_norm).first()
    if existing and existing.is_active:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )
    role = payload.role.strip().lower()
    if role not in ("driver", "admin"):
        role = "driver"

    if existing and not existing.is_active:
        # Unverified registration retry: update pending user details and re-send OTP
        user = existing
        user.password_hash = hash_password(payload.password)
        user.full_name = payload.full_name.strip()
        user.role = role
        user.two_factor_enabled = True
        if user.driver_profile:
            user.driver_profile.license_number = payload.license_number.strip()
            user.driver_profile.vehicle_id = payload.vehicle_id.strip()
            user.driver_profile.phone = payload.phone.strip()
        else:
            db.add(
                DriverProfile(
                    user_id=user.id,
                    license_number=payload.license_number.strip(),
                    vehicle_id=payload.vehicle_id.strip(),
                    phone=payload.phone.strip(),
                )
            )
    else:
        user = User(
            email=email_norm,
            password_hash=hash_password(payload.password),
            full_name=payload.full_name.strip(),
            role=role,
            is_active=False,
            two_factor_enabled=True,
        )
        db.add(user)
        db.flush()

        db.add(
            DriverProfile(
                user_id=user.id,
                license_number=payload.license_number.strip(),
                vehicle_id=payload.vehicle_id.strip(),
                phone=payload.phone.strip(),
            )
        )

    db.commit()
    db.refresh(user)

    delivery_mode, _unused = _create_and_send_otp(
        db, user, purpose="register_2fa", enforce_cooldown=False
    )
    challenge_token = create_access_token(
        subject=str(user.id),
        secret_key=settings.secret_key,
        expires_minutes=OTP_EXPIRE_MINUTES,
        extra_claims={"scope": "register_2fa_pending"},
    )
    return {
        "requires_2fa": True,
        "purpose": "register",
        "challenge_token": challenge_token,
        "masked_email": mask_email(user.email),
        "delivery_mode": delivery_mode,
        "expires_in_seconds": OTP_EXPIRE_MINUTES * 60,
    }


@router.post("/login")
def login(payload: UserLoginRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated.",
        )

    if not user.two_factor_enabled:
        return _issue_session_token(user).model_dump()

    delivery_mode, _unused = _create_and_send_otp(
        db, user, purpose="login_2fa", enforce_cooldown=False
    )
    challenge_token = create_access_token(
        subject=str(user.id),
        secret_key=settings.secret_key,
        expires_minutes=OTP_EXPIRE_MINUTES,
        extra_claims={"scope": "2fa_pending"},
    )
    return {
        "requires_2fa": True,
        "challenge_token": challenge_token,
        "masked_email": mask_email(user.email),
        "delivery_mode": delivery_mode,
        "expires_in_seconds": OTP_EXPIRE_MINUTES * 60,
    }


@router.post("/verify-2fa", response_model=TokenResponse)
def verify_2fa(payload: Verify2FARequest, db: Session = Depends(get_db)) -> TokenResponse:
    claims = decode_access_token(payload.challenge_token, settings.secret_key)
    scope = claims.get("scope") if claims else None
    if scope not in ("2fa_pending", "register_2fa_pending") or "sub" not in claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="2FA session expired or invalid. Please try again.",
        )
    user = db.query(User).filter(User.id == int(claims["sub"])).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found.")

    if scope == "register_2fa_pending":
        _consume_otp(db, user, purpose="register_2fa", code=payload.code)
        user.is_active = True
        db.commit()
        db.refresh(user)
        return _issue_session_token(user)

    if not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive.")

    _consume_otp(db, user, purpose="login_2fa", code=payload.code)
    return _issue_session_token(user)


@router.post("/resend-2fa")
def resend_2fa(payload: Resend2FARequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    claims = decode_access_token(payload.challenge_token, settings.secret_key)
    scope = claims.get("scope") if claims else None
    if scope not in ("2fa_pending", "register_2fa_pending", "password_reset_pending") or "sub" not in claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="2FA session expired or invalid. Please try again.",
        )
    user = db.query(User).filter(User.id == int(claims["sub"])).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found.")
    if scope in ("2fa_pending", "password_reset_pending") and not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive.")

    if scope == "register_2fa_pending":
        otp_purpose = "register_2fa"
    elif scope == "password_reset_pending":
        otp_purpose = "reset_password"
    else:
        otp_purpose = "login_2fa"
    delivery_mode, _unused = _create_and_send_otp(
        db, user, purpose=otp_purpose, enforce_cooldown=True
    )
    return {
        "status": "resent",
        "masked_email": mask_email(user.email),
        "delivery_mode": delivery_mode,
        "expires_in_seconds": OTP_EXPIRE_MINUTES * 60,
    }


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm).first()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No active account found with this email address.",
        )

    delivery_mode, _unused = _create_and_send_otp(
        db, user, purpose="reset_password", enforce_cooldown=False
    )
    challenge_token = create_access_token(
        subject=str(user.id),
        secret_key=settings.secret_key,
        expires_minutes=OTP_EXPIRE_MINUTES,
        extra_claims={"scope": "password_reset_pending"},
    )
    return {
        "requires_2fa": True,
        "purpose": "reset_password",
        "challenge_token": challenge_token,
        "masked_email": mask_email(user.email),
        "delivery_mode": delivery_mode,
        "expires_in_seconds": OTP_EXPIRE_MINUTES * 60,
    }


@router.post("/reset-password", response_model=TokenResponse)
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)) -> TokenResponse:
    claims = decode_access_token(payload.challenge_token, settings.secret_key)
    if not claims or claims.get("scope") != "password_reset_pending" or "sub" not in claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Password reset session expired or invalid. Please request a new OTP.",
        )
    user = db.query(User).filter(User.id == int(claims["sub"])).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive.")

    _consume_otp(db, user, purpose="reset_password", code=payload.code)
    user.password_hash = hash_password(payload.new_password)
    db.commit()
    db.refresh(user)
    return _issue_session_token(user)


@router.post("/2fa/request-enable")
def request_enable_2fa(
    user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> Dict[str, Any]:
    if user.two_factor_enabled:
        return {"status": "already_enabled", "two_factor_enabled": True}
    delivery_mode, _unused = _create_and_send_otp(
        db, user, purpose="enable_2fa", enforce_cooldown=True
    )
    return {
        "status": "code_sent",
        "masked_email": mask_email(user.email),
        "delivery_mode": delivery_mode,
        "expires_in_seconds": OTP_EXPIRE_MINUTES * 60,
    }


@router.post("/2fa/confirm-enable", response_model=UserResponse)
def confirm_enable_2fa(
    payload: ConfirmEnable2FARequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    _consume_otp(db, user, purpose="enable_2fa", code=payload.code)
    user.two_factor_enabled = True
    db.commit()
    db.refresh(user)
    return UserResponse.from_orm(user)


@router.post("/2fa/disable", response_model=UserResponse)
def disable_2fa(
    payload: Disable2FARequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserResponse:
    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect password.",
        )
    user.two_factor_enabled = False
    db.commit()
    db.refresh(user)
    return UserResponse.from_orm(user)


@router.get("/me", response_model=UserResponse)
def me(user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.from_orm(user)
