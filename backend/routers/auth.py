import os
import random
import time
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from database import get_db
import models, schemas, auth as auth_utils
from services import sms

router = APIRouter()

# ─── In-memory OTP store {mobile: {otp, expires_at}} ─────────────────────────
# In production replace with Redis + a real SMS gateway (Twilio / MSG91 / etc.)
_otp_store: dict = {}
OTP_TTL = 300  # seconds (5 min)

MEMBER_COLORS = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#0891b2", "#dc2626"]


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


@router.post("/register", response_model=schemas.TokenResponse, status_code=201)
def register(payload: schemas.RegisterRequest, db: Session = Depends(get_db)):
    existing = db.query(models.User).filter(models.User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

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

    # Auto-create a FamilyMember for the registering user (Self)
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
    return schemas.TokenResponse(
        access_token=token,
        user=_user_out(user, family),
    )


@router.post("/login", response_model=schemas.TokenResponse)
def login(payload: schemas.LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not user or not auth_utils.verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    family = db.query(models.Family).filter(models.Family.id == user.family_id).first()
    token = auth_utils.create_access_token({"sub": str(user.id)})
    return schemas.TokenResponse(
        access_token=token,
        user=_user_out(user, family),
    )


@router.get("/me", response_model=schemas.UserOut)
def get_me(
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    family = db.query(models.Family).filter(models.Family.id == current_user.family_id).first()
    return _user_out(current_user, family)


# ─── MOBILE OTP AUTH ──────────────────────────────────────────────────────────

@router.post("/register-mobile", response_model=schemas.OtpSendResponse, status_code=201)
def register_mobile(payload: schemas.MobileRegisterRequest, db: Session = Depends(get_db)):
    """Step 1 of mobile registration: save pending user data and send OTP via email."""
    existing = db.query(models.User).filter(models.User.mobile == payload.mobile).first()
    if existing:
        raise HTTPException(status_code=400, detail="Mobile number already registered. Please sign in.")

    otp = str(random.randint(100000, 999999))
    _otp_store[payload.mobile] = {
        "otp": otp,
        "expires_at": time.time() + OTP_TTL,
        "pending_registration": {
            "family_name": payload.family_name,
            "full_name": payload.full_name,
        }
    }

    sent = sms.send_otp(payload.mobile, otp)
    dev_otp = None
    if not sent:
        print(f"[OTP FALLBACK] Mobile: {payload.mobile} OTP: {otp}")
        dev_otp = otp  # returned in response so UI can display it

    return schemas.OtpSendResponse(
        message="OTP sent to your mobile" if sent else "SMS unavailable — use the OTP shown below",
        dev_otp=dev_otp,
    )


@router.post("/send-otp", response_model=schemas.OtpSendResponse)
def send_otp(payload: schemas.OtpSendRequest, db: Session = Depends(get_db)):
    """Send OTP to existing registered mobile — delivered via email."""
    user = db.query(models.User).filter(models.User.mobile == payload.mobile).first()
    if not user:
        raise HTTPException(status_code=404, detail="Mobile number not registered. Please create an account.")

    otp = str(random.randint(100000, 999999))
    _otp_store[payload.mobile] = {
        "otp": otp,
        "expires_at": time.time() + OTP_TTL,
    }

    sent = sms.send_otp(payload.mobile, otp)
    dev_otp = None
    if not sent:
        print(f"[OTP FALLBACK] Mobile: {payload.mobile} OTP: {otp}")
        dev_otp = otp  # returned in response so UI can display it

    return schemas.OtpSendResponse(
        message=f"OTP sent to +91-****{payload.mobile[-4:]}" if sent else "SMS unavailable — use the OTP shown below",
        dev_otp=dev_otp,
    )


@router.post("/verify-otp", response_model=schemas.TokenResponse)
def verify_otp(payload: schemas.OtpVerifyRequest, db: Session = Depends(get_db)):
    """Verify OTP — completes login or registration."""
    record = _otp_store.get(payload.mobile)
    if not record:
        raise HTTPException(status_code=400, detail="No OTP requested for this number. Please request a new OTP.")
    if time.time() > record["expires_at"]:
        _otp_store.pop(payload.mobile, None)
        raise HTTPException(status_code=400, detail="OTP expired. Please request a new one.")
    if record["otp"] != payload.otp:
        raise HTTPException(status_code=400, detail="Invalid OTP. Please try again.")

    _otp_store.pop(payload.mobile, None)

    # Check if this is a new registration
    pending = record.get("pending_registration")
    user = db.query(models.User).filter(models.User.mobile == payload.mobile).first()

    if pending and not user:
        # Complete registration
        family = models.Family(name=pending["family_name"].strip())
        db.add(family)
        db.flush()

        user = models.User(
            family_id=family.id,
            mobile=payload.mobile,
            hashed_password="",  # No password for OTP-only accounts
            full_name=pending["full_name"].strip(),
            is_admin=True,
        )
        db.add(user)
        db.flush()

        member = models.FamilyMember(
            family_id=family.id,
            name=pending["full_name"].strip(),
            relation="Self",
            initials=_make_initials(pending["full_name"]),
            color=MEMBER_COLORS[0],
        )
        db.add(member)
        db.commit()
        db.refresh(user)
    elif not user:
        raise HTTPException(status_code=404, detail="Account not found. Please register first.")

    family = db.query(models.Family).filter(models.Family.id == user.family_id).first()
    token = auth_utils.create_access_token({"sub": str(user.id)})
    return schemas.TokenResponse(access_token=token, user=_user_out(user, family))


@router.patch("/profile", response_model=schemas.UserOut)
def update_profile(
    payload: schemas.ProfileUpdateRequest,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Update logged-in user's profile: name, PAN, and/or password."""

    # If changing password, verify current password first
    if payload.new_password:
        if not payload.current_password:
            raise HTTPException(status_code=400, detail="Current password is required to set a new password")
        if not auth_utils.verify_password(payload.current_password, current_user.hashed_password):
            raise HTTPException(status_code=400, detail="Current password is incorrect")
        current_user.hashed_password = auth_utils.hash_password(payload.new_password)

    if payload.full_name and payload.full_name.strip():
        current_user.full_name = payload.full_name.strip()

    if payload.pan:
        current_user.pan = payload.pan.strip().upper()

    db.commit()
    db.refresh(current_user)

    family = db.query(models.Family).filter(models.Family.id == current_user.family_id).first()
    return _user_out(current_user, family)
