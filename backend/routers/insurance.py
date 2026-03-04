from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from database import get_db
import models, schemas, auth as auth_utils

router = APIRouter()


def _policy_to_out(p: models.InsurancePolicy) -> schemas.PolicyOut:
    return schemas.PolicyOut(
        id=p.id,
        member_id=p.member_id,
        member_name=p.member.name if p.member else "",
        member_color=p.member.color if p.member else "#2563eb",
        name=p.name,
        policy_type=p.policy_type,
        insurer=p.insurer,
        policy_number=p.policy_number,
        sum_assured=p.sum_assured,
        annual_premium=p.annual_premium,
        premium_due_date=p.premium_due_date,
        status=p.status,
    )


@router.get("/", response_model=List[schemas.PolicyOut])
def list_policies(
    member_id: Optional[int] = None,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(models.InsurancePolicy).filter(
        models.InsurancePolicy.family_id == current_user.family_id
    )
    if member_id:
        q = q.filter(models.InsurancePolicy.member_id == member_id)
    return [_policy_to_out(p) for p in q.all()]


@router.post("/", response_model=schemas.PolicyOut, status_code=201)
def add_policy(
    payload: schemas.PolicyCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == payload.member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    policy = models.InsurancePolicy(
        family_id=current_user.family_id,
        member_id=payload.member_id,
        name=payload.name,
        policy_type=payload.policy_type,
        insurer=payload.insurer,
        policy_number=payload.policy_number,
        sum_assured=payload.sum_assured,
        annual_premium=payload.annual_premium,
        premium_due_date=payload.premium_due_date,
        status="active",
    )
    db.add(policy)
    db.commit()
    db.refresh(policy)
    return _policy_to_out(policy)


@router.put("/{policy_id}", response_model=schemas.PolicyOut)
def update_policy(
    policy_id: int,
    payload: schemas.PolicyCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    policy = db.query(models.InsurancePolicy).filter(
        models.InsurancePolicy.id == policy_id,
        models.InsurancePolicy.family_id == current_user.family_id,
    ).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")

    policy.name             = payload.name
    policy.policy_type      = payload.policy_type
    policy.insurer          = payload.insurer
    policy.policy_number    = payload.policy_number
    policy.sum_assured      = payload.sum_assured
    policy.annual_premium   = payload.annual_premium
    policy.premium_due_date = payload.premium_due_date
    db.commit()
    db.refresh(policy)
    return _policy_to_out(policy)


@router.delete("/{policy_id}", status_code=204)
def delete_policy(
    policy_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    policy = db.query(models.InsurancePolicy).filter(
        models.InsurancePolicy.id == policy_id,
        models.InsurancePolicy.family_id == current_user.family_id,
    ).first()
    if not policy:
        raise HTTPException(status_code=404, detail="Policy not found")
    db.delete(policy)
    db.commit()


@router.get("/summary")
def insurance_summary(
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    policies = db.query(models.InsurancePolicy).filter(
        models.InsurancePolicy.family_id == current_user.family_id
    ).all()

    term_cover   = sum(p.sum_assured for p in policies if p.policy_type == "Term Life")
    health_cover = sum(p.sum_assured for p in policies if p.policy_type == "Health")
    total_premium = sum(p.annual_premium for p in policies)

    return {
        "term_cover": term_cover,
        "health_cover": health_cover,
        "total_premium": total_premium,
        "policy_count": len(policies),
    }
