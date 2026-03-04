from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from database import get_db
import models, schemas, auth as auth_utils

router = APIRouter()

MEMBER_COLORS = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#0891b2", "#dc2626"]


def _make_initials(name: str) -> str:
    parts = name.strip().split()
    return "".join(p[0] for p in parts if p)[:2].upper()


@router.post("/register", response_model=schemas.TokenResponse, status_code=201)
def register(payload: schemas.RegisterRequest, db: Session = Depends(get_db)):
    # Check duplicate email
    existing = db.query(models.User).filter(models.User.email == payload.email).first()
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    # Create family
    family = models.Family(name=payload.family_name.strip())
    db.add(family)
    db.flush()

    # Create the admin user
    user = models.User(
        family_id=family.id,
        email=payload.email,
        hashed_password=auth_utils.hash_password(payload.password),
        full_name=payload.full_name.strip(),
        is_admin=True,
    )
    db.add(user)
    db.flush()

    # Automatically create a FamilyMember for the registering user (Self)
    member = models.FamilyMember(
        family_id=family.id,
        name=payload.full_name.strip(),
        relation="Self",
        initials=_make_initials(payload.full_name),
        color=MEMBER_COLORS[0],
    )
    db.add(member)
    db.commit()
    db.refresh(user)

    token = auth_utils.create_access_token({"sub": str(user.id)})
    return schemas.TokenResponse(
        access_token=token,
        user=schemas.UserOut(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            pan=user.pan,
            family_id=family.id,
            family_name=family.name,
        ),
    )


@router.post("/login", response_model=schemas.TokenResponse)
def login(payload: schemas.LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.email == payload.email).first()
    if not user or not auth_utils.verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    # Update PAN on login if provided and not set
    if payload.pan and not user.pan:
        user.pan = payload.pan
        db.commit()
        db.refresh(user)

    family = db.query(models.Family).filter(models.Family.id == user.family_id).first()
    token = auth_utils.create_access_token({"sub": str(user.id)})
    return schemas.TokenResponse(
        access_token=token,
        user=schemas.UserOut(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            pan=user.pan,
            family_id=user.family_id,
            family_name=family.name if family else "",
        ),
    )


@router.get("/me", response_model=schemas.UserOut)
def get_me(
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    family = db.query(models.Family).filter(models.Family.id == current_user.family_id).first()
    return schemas.UserOut(
        id=current_user.id,
        email=current_user.email,
        full_name=current_user.full_name,
        pan=current_user.pan,
        family_id=current_user.family_id,
        family_name=family.name if family else "",
    )
