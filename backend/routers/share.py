import os
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
import models, schemas, auth as auth_utils

router = APIRouter()

APP_URL = os.getenv("APP_URL", "http://localhost:5173")


@router.post("/generate", response_model=schemas.ShareLinkOut)
def generate_share_link(
    payload: schemas.ShareLinkCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    token      = secrets.token_urlsafe(32)
    expires_at = datetime.now(timezone.utc) + timedelta(days=7)

    link = models.ShareLink(
        family_id=current_user.family_id,
        token=token,
        permissions=payload.permissions,
        expires_at=expires_at,
    )
    db.add(link)
    db.commit()

    return schemas.ShareLinkOut(
        token=token,
        url=f"{APP_URL}/shared/{token}",
        permissions=payload.permissions,
        expires_at=expires_at.isoformat(),
    )


@router.get("/view/{token}")
def view_shared_data(token: str, db: Session = Depends(get_db)):
    """
    Public endpoint — returns family data according to share permissions.
    No authentication required; token grants read-only access.
    """
    link = db.query(models.ShareLink).filter(models.ShareLink.token == token).first()
    if not link:
        raise HTTPException(status_code=404, detail="Share link not found or expired")

    if datetime.now(timezone.utc) > link.expires_at.replace(tzinfo=timezone.utc):
        raise HTTPException(status_code=410, detail="Share link has expired")

    family  = db.query(models.Family).filter(models.Family.id == link.family_id).first()
    perms   = link.permissions or []
    result  = {"family_name": family.name, "permissions": perms, "data": {}}

    if "MF Portfolios" in perms:
        holdings = db.query(models.MFHolding).filter(
            models.MFHolding.family_id == link.family_id
        ).all()
        result["data"]["mf_portfolios"] = [
            {
                "fund_name": h.fund_name,
                "category": h.category,
                "member": h.member.name if h.member else "",
                "invested_value": h.invested_value,
                "current_value": h.current_value,
                "gain": h.current_value - h.invested_value,
            }
            for h in holdings
        ]

    if "Insurance Policies" in perms:
        policies = db.query(models.InsurancePolicy).filter(
            models.InsurancePolicy.family_id == link.family_id
        ).all()
        result["data"]["insurance"] = [
            {
                "name": p.name,
                "type": p.policy_type,
                "insurer": p.insurer,
                "member": p.member.name if p.member else "",
                "sum_assured": p.sum_assured,
                "annual_premium": p.annual_premium,
            }
            for p in policies
        ]

    if "Net Worth" in perms:
        assets = db.query(models.Asset).filter(
            models.Asset.family_id == link.family_id
        ).all()
        liabs = db.query(models.Liability).filter(
            models.Liability.family_id == link.family_id
        ).all()
        result["data"]["net_worth"] = {
            "total_assets": sum(a.value for a in assets),
            "total_liabilities": sum(l.value for l in liabs),
            "net_worth": sum(a.value for a in assets) - sum(l.value for l in liabs),
        }

    return result
