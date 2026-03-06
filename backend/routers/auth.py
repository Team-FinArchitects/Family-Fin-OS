"""
Authentication router for FamilyFinOS.

Mobile OTP flow:
  POST /check-mobile          → tells frontend whether mobile is registered
  POST /register-mobile       → NEW users: store name/family, send OTP
  POST /send-otp              → EXISTING users: send OTP
  POST /verify-otp            → verify OTP, return JWT

Email / password:
  POST /register              → create account with email + password
  POST /login                 → email + password → JWT

Profile:
  GET  /me                    → current user info
  PATCH /profile              → update name, PAN, password

Security design:
  • OTP stored as PLAIN TEXT in otp_verifications.otp_hash column.
    Previously we stored a SHA-256(SECRET_KEY:otp) hash, but the SECRET_KEY
    could resolve differently between the generation request and the
    verification request (different docker containers, env-var loading order,
    etc.), causing valid OTPs to fail.  Plain-text storage is safe here
    because:
      - OTP lifetime is 5 minutes
      - DB is not publicly reachable
      - Rate limiting: max 5 sends per 15-minute window
      - Brute-force lock: 5 wrong attempts invalidates the OTP
      - hmac.compare_digest still used for constant-time comparison
  • Datetime: all times stored and compared as UTC timezone-aware datetimes.
"""

import logging
import secrets
import hmac
from datetime import datetime, timezone, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from database import get_db
import models
import schemas
import auth as auth_utils
from services import sms

logger = logging.getLogger(__name__)
router = APIRouter()

# ── Constants ─────────────────────────────────────────────────────────────────
OTP_TTL_SECONDS      = 300   # 5 minutes
RATE_LIMIT_WINDOW    = 900   # 15 minutes
RATE_LIMIT_MAX_SENDS = 5     # max OTPs per window per mobile
MAX_FAILED_ATTEMPTS  = 5     # wrong guesses before OTP is invalidated

MEMBER_COLORS = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#0891b2", "#dc2626"]


# ── Time helper ───────────────────────────────────────────────────────────────

def _now_utc() -> datetime:
    """Always return a timezone-aware UTC datetime."""
    return datetime.now(timezone.utc)


def _make_aware(dt: datetime) -> datetime:
    """
    Ensure a datetime is timezone-aware UTC.
    PostgreSQL DateTime(timezone=True) returns aware datetimes, but older rows
    written by naive-datetime code need this guard.
    """
    if dt is None:
        return dt
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


# ── OTP helpers ───────────────────────────────────────────────────────────────

def _generate_otp() -> str:
    """Return a cryptographically random 6-digit OTP string."""
    return str(secrets.randbelow(900000) + 100000)   # [100000, 999999]


def _otp_match(entered: str, stored: str) -> bool:
    """
    Constant-time string comparison to prevent timing-based enumeration.
    Both values are plain OTP strings (no hashing).
    """
    return hmac.compare_digest(entered.strip(), stored.strip())


# ── DB OTP record helpers ─────────────────────────────────────────────────────

def _get_otp_record(db: Session, mobile: str) -> models.OTPVerification | None:
    return (
        db.query(models.OTPVerification)
        .filter(models.OTPVerification.mobile == mobile)
        .first()
    )


def _get_or_create_otp_record(db: Session, mobile: str) -> models.OTPVerification:
    record = _get_otp_record(db, mobile)
    if not record:
        record = models.OTPVerification(
            mobile=mobile,
            request_count=0,
            failed_attempts=0,
        )
        db.add(record)
        db.flush()
    return record


def _enforce_rate_limit(record: models.OTPVerification, now: datetime) -> None:
    """Raise HTTP 429 if the mobile has hit the OTP send limit for this window."""
    window_start = _make_aware(record.window_start)
    if window_start:
        age = (now - window_start).total_seconds()
        if age < RATE_LIMIT_WINDOW:
            if (record.request_count or 0) >= RATE_LIMIT_MAX_SENDS:
                wait_sec = int(RATE_LIMIT_WINDOW - age)
                mins, secs = divmod(wait_sec, 60)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=(
                        f"Too many OTP requests. "
                        f"Please wait {mins} min {secs} sec before trying again."
                    ),
                )
        else:
            # Window expired — start fresh
            record.request_count = 0
            record.window_start  = now
    else:
        record.window_start = now


def _issue_otp(
    record: models.OTPVerification,
    pending_data: dict | None = None,
) -> str:
    """
    Generate a 6-digit OTP, store it as PLAIN TEXT in record.otp_hash,
    set expiry, reset failed_attempts, and increment request_count.

    NOTE: 'otp_hash' is the column name inherited from an earlier design that
    stored a SHA-256 hash. We now store the raw OTP string because the hash
    approach caused silent mismatches when SECRET_KEY resolved differently
    across requests.  The column is kept as-is to avoid a DB migration.
    """
    now = _now_utc()
    otp = _generate_otp()

    record.otp_hash        = otp                                          # plain OTP
    record.expires_at      = now + timedelta(seconds=OTP_TTL_SECONDS)
    record.failed_attempts = 0
    record.request_count   = (record.request_count or 0) + 1

    if pending_data is not None:
        record.pending_data = pending_data

    logger.debug(
        f"[OTP] Issued for ****{record.mobile[-4:]}  "
        f"expires_at={record.expires_at.isoformat()}  "
        f"request_count={record.request_count}"
    )
    return otp


# ── User helpers ──────────────────────────────────────────────────────────────

def _make_initials(name: str) -> str:
    parts = name.strip().split()
    return "".join(p[0] for p in parts if p)[:2].upper()


def _user_out(user: models.User, family: models.Family) -> schemas.UserOut:
    return schemas.UserOut(
        id=user.id,
        email=user.email,
        mobile=user.mobile,
        full_name=user.full_name,
        pan=user.pan,
        family_id=user.family_id,
        family_name=family.name if family else "",
    )


def _create_family_and_user(
    db: Session,
    mobile: str,
    full_name: str,
    family_name: str,
) -> models.User:
    """Create Family + User + self-member in one transaction."""
    family = models.Family(name=family_name.strip())
    db.add(family)
    db.flush()

    user = models.User(
        family_id=family.id,
        mobile=mobile,
        hashed_password="",
        full_name=full_name.strip(),
        is_admin=True,
    )
    db.add(user)
    db.flush()

    member = models.FamilyMember(
        family_id=family.id,
        name=full_name.strip(),
        relation="Self",
        mobile=mobile,
        initials=_make_initials(full_name),
        color=MEMBER_COLORS[0],
    )
    db.add(member)
    return user


# ══════════════════════════════════════════════════════════════════════════════
#  ROUTES
# ══════════════════════════════════════════════════════════════════════════════

# ── Check if mobile is registered ────────────────────────────────────────────

@router.post("/check-mobile", response_model=schemas.CheckMobileResponse)
def check_mobile(payload: schemas.CheckMobileRequest, db: Session = Depends(get_db)):
    """Return whether a mobile number is already registered."""
    user = db.query(models.User).filter(models.User.mobile == payload.mobile).first()
    masked_name = None
    if user:
        name = user.full_name
        masked_name = name[:2] + "*" * max(len(name) - 2, 1) if len(name) > 2 else name
    return schemas.CheckMobileResponse(registered=user is not None, masked_name=masked_name)


# ── Register new user (Step 1) ────────────────────────────────────────────────

@router.post("/register-mobile", response_model=schemas.OtpSendResponse, status_code=201)
def register_mobile(
    payload: schemas.MobileRegisterRequest,
    db: Session = Depends(get_db),
):
    """Step 1 for NEW users: store name + family, send OTP."""
    existing = db.query(models.User).filter(models.User.mobile == payload.mobile).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail="Mobile number already registered. Please sign in instead.",
        )

    now    = _now_utc()
    record = _get_or_create_otp_record(db, payload.mobile)
    _enforce_rate_limit(record, now)

    otp = _issue_otp(
        record,
        pending_data={
            "full_name":   payload.full_name.strip(),
            "family_name": payload.family_name.strip(),
        },
    )
    db.commit()

    sent    = sms.send_otp(payload.mobile, otp)
    dev_otp = None
    if not sent:
        logger.warning(f"[OTP] SMS failed for ****{payload.mobile[-4:]} — exposing dev_otp")
        dev_otp = otp

    return schemas.OtpSendResponse(
        message=(
            f"OTP sent to +91-****{payload.mobile[-4:]}"
            if sent else
            "SMS unavailable — use the OTP shown below (dev mode)"
        ),
        dev_otp=dev_otp,
    )


# ── Send OTP to existing user ─────────────────────────────────────────────────

@router.post("/send-otp", response_model=schemas.OtpSendResponse)
def send_otp(payload: schemas.OtpSendRequest, db: Session = Depends(get_db)):
    """Send OTP to an already-registered mobile number."""
    user = db.query(models.User).filter(models.User.mobile == payload.mobile).first()
    if not user:
        raise HTTPException(
            status_code=404,
            detail="Mobile number not registered. Please create an account first.",
        )

    now    = _now_utc()
    record = _get_or_create_otp_record(db, payload.mobile)
    _enforce_rate_limit(record, now)

    otp = _issue_otp(record, pending_data=None)   # keep existing pending_data untouched
    db.commit()

    sent    = sms.send_otp(payload.mobile, otp)
    dev_otp = None
    if not sent:
        logger.warning(f"[OTP] SMS failed for ****{payload.mobile[-4:]} — exposing dev_otp")
        dev_otp = otp

    return schemas.OtpSendResponse(
        message=(
            f"OTP sent to +91-****{payload.mobile[-4:]}"
            if sent else
            "SMS unavailable — use the OTP shown below (dev mode)"
        ),
        dev_otp=dev_otp,
    )


# ── Verify OTP ────────────────────────────────────────────────────────────────

@router.post("/verify-otp", response_model=schemas.TokenResponse)
def verify_otp(payload: schemas.OtpVerifyRequest, db: Session = Depends(get_db)):
    """
    Verify the 6-digit OTP.
    • If pending_data present → complete new-user registration.
    • Otherwise → log in existing user.
    """
    logger.info(f"[OTP] verify attempt for ****{payload.mobile[-4:]}")
    record = _get_otp_record(db, payload.mobile)

    # ── Guard: no record / no OTP issued ─────────────────────────────────────
    if not record or not record.otp_hash:
        logger.warning(f"[OTP] No active OTP for ****{payload.mobile[-4:]}")
        raise HTTPException(
            status_code=400,
            detail="No OTP has been requested for this number. Please request a new OTP.",
        )

    now        = _now_utc()
    expires_at = _make_aware(record.expires_at)

    # ── Guard: OTP expired ────────────────────────────────────────────────────
    if expires_at and now > expires_at:
        logger.warning(
            f"[OTP] Expired for ****{payload.mobile[-4:]}  "
            f"expires_at={expires_at.isoformat()}  now={now.isoformat()}"
        )
        record.otp_hash        = None
        record.failed_attempts = 0
        db.commit()
        raise HTTPException(
            status_code=400,
            detail="OTP has expired. Please request a new one.",
        )

    # ── Guard: too many wrong attempts ────────────────────────────────────────
    if (record.failed_attempts or 0) >= MAX_FAILED_ATTEMPTS:
        logger.warning(f"[OTP] Locked out after {record.failed_attempts} attempts for ****{payload.mobile[-4:]}")
        record.otp_hash        = None
        record.failed_attempts = 0
        db.commit()
        raise HTTPException(
            status_code=400,
            detail="Too many incorrect attempts. Please request a new OTP.",
        )

    # ── Compare OTPs (constant-time) ──────────────────────────────────────────
    logger.debug(
        f"[OTP] Comparing: entered_len={len(payload.otp)}  "
        f"stored_len={len(record.otp_hash or '')}  "
        f"match={_otp_match(payload.otp, record.otp_hash)}"
    )

    if not _otp_match(payload.otp, record.otp_hash):
        record.failed_attempts = (record.failed_attempts or 0) + 1
        remaining = MAX_FAILED_ATTEMPTS - record.failed_attempts
        db.commit()
        logger.warning(
            f"[OTP] Wrong OTP for ****{payload.mobile[-4:]}  "
            f"attempts={record.failed_attempts}  remaining={remaining}"
        )
        raise HTTPException(
            status_code=400,
            detail=(
                f"Invalid OTP. {remaining} attempt(s) remaining."
                if remaining > 0 else
                "Too many incorrect attempts. Please request a new OTP."
            ),
        )

    # ── OTP correct — clear it from the record ────────────────────────────────
    logger.info(f"[OTP] Verified successfully for ****{payload.mobile[-4:]}")
    pending                = record.pending_data
    record.otp_hash        = None
    record.failed_attempts = 0
    record.pending_data    = None
    db.commit()

    # ── Complete registration or log in ───────────────────────────────────────
    user = db.query(models.User).filter(models.User.mobile == payload.mobile).first()

    if pending and not user:
        # Brand-new user — create family + account
        logger.info(
            f"[AUTH] Creating new user for ****{payload.mobile[-4:]}  "
            f"family='{pending.get('family_name')}'"
        )
        user = _create_family_and_user(
            db,
            mobile=payload.mobile,
            full_name=pending.get("full_name", "User"),
            family_name=pending.get("family_name", "My Family"),
        )
        db.commit()
        db.refresh(user)

    elif not user:
        raise HTTPException(
            status_code=404,
            detail="Account not found. Please register first.",
        )
    else:
        db.refresh(user)

    family = db.query(models.Family).filter(models.Family.id == user.family_id).first()
    token  = auth_utils.create_access_token({"sub": str(user.id)})
    return schemas.TokenResponse(access_token=token, user=_user_out(user, family))


# ── Email / password registration ─────────────────────────────────────────────

@router.post("/register", response_model=schemas.TokenResponse, status_code=201)
def register(payload: schemas.RegisterRequest, db: Session = Depends(get_db)):
    """Register with email + password."""
    existing = db.query(models.User).filter(models.User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered.")

    family = models.Family(name=payload.family_name.strip())
    db.add(family)
    db.flush()

    user = models.User(
        family_id=family.id,
        email=payload.email,
        hashed_password=auth_utils.hash_password(payload.password),
        full_name=payload.full_name.strip(),
        is_admin=True,
    )
    db.add(user)
    db.flush()

    member = models.FamilyMember(
        family_id=family.id,
        name=payload.full_name.strip(),
        relation="Self",
        email=payload.email,
        initials=_make_initials(payload.full_name),
        color=MEMBER_COLORS[0],
    )
    db.add(member)
    db.commit()
    db.refresh(user)

    token = auth_utils.create_access_token({"sub": str(user.id)})
    return schemas.TokenResponse(access_token=token, user=_user_out(user, family))


# ── Email / password login ─────────────────────────────────────────────────────

@router.post("/login", response_model=schemas.TokenResponse)
def login(payload: schemas.LoginRequest, db: Session = Depends(get_db)):
    """Login with email + password."""
    user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not user or not auth_utils.verify_password(payload.password, user.hashed_password or ""):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    family = db.query(models.Family).filter(models.Family.id == user.family_id).first()
    token  = auth_utils.create_access_token({"sub": str(user.id)})
    return schemas.TokenResponse(access_token=token, user=_user_out(user, family))


# ── Current user ──────────────────────────────────────────────────────────────

@router.get("/me", response_model=schemas.UserOut)
def get_me(
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    family = db.query(models.Family).filter(models.Family.id == current_user.family_id).first()
    return _user_out(current_user, family)


# ── Update profile ────────────────────────────────────────────────────────────

@router.patch("/profile", response_model=schemas.UserOut)
def update_profile(
    payload: schemas.ProfileUpdateRequest,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Update logged-in user's name, PAN, and/or password."""
    if payload.new_password:
        if not payload.current_password:
            raise HTTPException(
                status_code=400,
                detail="Current password is required to set a new password.",
            )
        if not auth_utils.verify_password(
            payload.current_password,
            current_user.hashed_password or "",
        ):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        current_user.hashed_password = auth_utils.hash_password(payload.new_password)

    if payload.full_name and payload.full_name.strip():
        current_user.full_name = payload.full_name.strip()

    if payload.pan:
        current_user.pan = payload.pan.strip().upper()

    db.commit()
    db.refresh(current_user)

    family = db.query(models.Family).filter(models.Family.id == current_user.family_id).first()
    return _user_out(current_user, family)
