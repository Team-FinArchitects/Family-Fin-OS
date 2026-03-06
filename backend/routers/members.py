import logging
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from database import get_db
import models, schemas, auth as auth_utils

router = APIRouter()
logger = logging.getLogger(__name__)

MEMBER_COLORS = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#0891b2", "#dc2626", "#e11d48"]


def _make_initials(name: str) -> str:
    parts = name.strip().split()
    return "".join(p[0] for p in parts if p)[:2].upper()


def _member_to_out(m: models.FamilyMember) -> schemas.MemberOut:
    return schemas.MemberOut(
        id=m.id,
        name=m.name,
        relation=m.relation,
        pan=m.pan,
        mobile=m.mobile,
        initials=m.initials,
        color=m.color,
        family_id=m.family_id,
        mf_count=len(m.mf_folios),
        policy_count=len(m.policies),
    )


@router.get("/", response_model=List[schemas.MemberOut])
def list_members(
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    members = (
        db.query(models.FamilyMember)
        .filter(models.FamilyMember.family_id == current_user.family_id)
        .all()
    )
    return [_member_to_out(m) for m in members]


from services import sms

@router.post("/", response_model=schemas.MemberOut, status_code=201)
def add_member(
    payload: schemas.MemberCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    existing_count = (
        db.query(models.FamilyMember)
        .filter(models.FamilyMember.family_id == current_user.family_id)
        .count()
    )
    color = MEMBER_COLORS[existing_count % len(MEMBER_COLORS)]

    member = models.FamilyMember(
        family_id=current_user.family_id,
        name=payload.name.strip(),
        relation=payload.relation,
        pan=payload.pan.strip().upper() if payload.pan else None,
        mobile=payload.mobile,
        initials=_make_initials(payload.name),
        color=color,
    )
    db.add(member)
    db.commit()
    db.refresh(member)
    
    # Send welcome SMS to the new member
    family = db.query(models.Family).filter(models.Family.id == current_user.family_id).first()
    if family and member.mobile:
        sms.send_welcome_sms(member.mobile, member.name, family.name)

    return _member_to_out(member)

@router.put("/{member_id}", response_model=schemas.MemberOut)
def update_member(
    member_id: int,
    payload: schemas.MemberCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    member.name     = payload.name.strip()
    member.relation = payload.relation
    member.pan      = payload.pan.strip().upper() if payload.pan else None
    member.mobile   = payload.mobile
    member.initials = _make_initials(payload.name)
    db.commit()
    db.refresh(member)
    return _member_to_out(member)


@router.delete("/{member_id}", status_code=204)
def delete_member(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
    db.delete(member)
    db.commit()
