from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from database import get_db
import models, schemas, auth as auth_utils

router = APIRouter()

MEMBER_COLORS = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#0891b2", "#dc2626"]


def _make_initials(name: str) -> str:
    parts = name.strip().split()
    return "".join(p[0] for p in parts if p)[:2].upper()


def _user_out(user: models.User, family: models.Family) -> schemas.UserOut:
    return schemas.UserOut(
        id=user.id,
        email=user.email,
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
