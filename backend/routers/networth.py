from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List, Optional
from database import get_db
import models, schemas, auth as auth_utils

router = APIRouter()

ICON_MAP = {
    "Mutual Funds": "📈", "Stocks": "📊", "FD / Bonds": "💳",
    "Savings Account": "🏦", "Gold": "🥇", "Property": "🏠",
    "EPF / NPS": "🏛️", "Others": "💰",
    "Home Loan": "🏠", "Vehicle Loan": "🚗", "Personal Loan": "💸",
    "Credit Card": "💳",
}

CAT_COLORS = {
    "Mutual Funds": "#3b82f6", "Property": "#10b981", "FD / Bonds": "#f59e0b",
    "Savings Account": "#06b6d4", "Gold": "#d97706", "EPF / NPS": "#8b5cf6",
    "Stocks": "#ec4899", "Others": "#94a3b8",
}


def _asset_to_out(a: models.Asset) -> schemas.AssetOut:
    return schemas.AssetOut(
        id=a.id,
        member_id=a.member_id,
        member_name=a.member.name if a.member else ("All Members" if a.is_family_wide else None),
        name=a.name,
        category=a.category,
        asset_type=a.asset_type,
        value=a.value,
        source=a.source,
        is_family_wide=a.is_family_wide,
        icon=ICON_MAP.get(a.category, "💰"),
    )


def _liability_to_out(l: models.Liability) -> schemas.LiabilityOut:
    return schemas.LiabilityOut(
        id=l.id,
        member_id=l.member_id,
        member_name=l.member.name if l.member else "",
        name=l.name,
        category=l.category,
        liability_type=l.liability_type,
        value=l.value,
        source=l.source,
        icon=ICON_MAP.get(l.category, "💰"),
    )


# ─── ASSETS ──────────────────────────────────────────────────────────────────

@router.get("/assets", response_model=List[schemas.AssetOut])
def list_assets(
    member_id: Optional[int] = None,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(models.Asset).filter(models.Asset.family_id == current_user.family_id)
    if member_id:
        q = q.filter(
            (models.Asset.member_id == member_id) | (models.Asset.is_family_wide == True)
        )
    assets = q.all()
    
    # Add Mutual Fund Holdings as a virtual asset
    hq = db.query(models.MFHolding).filter(models.MFHolding.family_id == current_user.family_id)
    if member_id:
        hq = hq.filter(models.MFHolding.member_id == member_id)
    mf_holdings = hq.all()
    
    mf_total = sum(h.current_value for h in mf_holdings)
    
    out = [_asset_to_out(a) for a in assets]
    if mf_total > 0:
        out.append(schemas.AssetOut(
            id=0,
            member_id=member_id,
            member_name=db.query(models.FamilyMember.name).filter(models.FamilyMember.id == member_id).scalar() if member_id else "All Members",
            name="Mutual Fund Holdings",
            category="Mutual Funds",
            asset_type="Mutual Funds",
            value=mf_total,
            source="System",
            is_family_wide=not member_id,
            icon=ICON_MAP.get("Mutual Funds", "📈")
        ))
    
    return out


@router.post("/assets", response_model=schemas.AssetOut, status_code=201)
def add_asset(
    payload: schemas.AssetCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    if payload.member_id and not payload.is_family_wide:
        member = db.query(models.FamilyMember).filter(
            models.FamilyMember.id == payload.member_id,
            models.FamilyMember.family_id == current_user.family_id,
        ).first()
        if not member:
            raise HTTPException(status_code=404, detail="Member not found")

    asset = models.Asset(
        family_id=current_user.family_id,
        member_id=payload.member_id if not payload.is_family_wide else None,
        name=payload.name,
        category=payload.category,
        asset_type=payload.asset_type,
        value=payload.value,
        source=payload.source,
        is_family_wide=payload.is_family_wide,
        notes=payload.notes,
    )
    db.add(asset)
    db.commit()
    db.refresh(asset)
    return _asset_to_out(asset)


@router.put("/assets/{asset_id}", response_model=schemas.AssetOut)
def update_asset(
    asset_id: int,
    payload: schemas.AssetUpdate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    asset = db.query(models.Asset).filter(
        models.Asset.id == asset_id,
        models.Asset.family_id == current_user.family_id,
    ).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    asset.value = payload.value
    db.commit()
    db.refresh(asset)
    return _asset_to_out(asset)


@router.delete("/assets/{asset_id}", status_code=204)
def delete_asset(
    asset_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    asset = db.query(models.Asset).filter(
        models.Asset.id == asset_id,
        models.Asset.family_id == current_user.family_id,
    ).first()
    if not asset:
        raise HTTPException(status_code=404, detail="Asset not found")
    db.delete(asset)
    db.commit()


# ─── LIABILITIES ─────────────────────────────────────────────────────────────

@router.get("/liabilities", response_model=List[schemas.LiabilityOut])
def list_liabilities(
    member_id: Optional[int] = None,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(models.Liability).filter(
        models.Liability.family_id == current_user.family_id
    )
    if member_id:
        q = q.filter(models.Liability.member_id == member_id)
    return [_liability_to_out(l) for l in q.all()]


@router.post("/liabilities", response_model=schemas.LiabilityOut, status_code=201)
def add_liability(
    payload: schemas.LiabilityCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == payload.member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    liab = models.Liability(
        family_id=current_user.family_id,
        member_id=payload.member_id,
        name=payload.name,
        category=payload.category,
        liability_type=payload.liability_type,
        value=payload.value,
        source=payload.source,
        notes=payload.notes,
    )
    db.add(liab)
    db.commit()
    db.refresh(liab)
    return _liability_to_out(liab)


@router.put("/liabilities/{liab_id}", response_model=schemas.LiabilityOut)
def update_liability(
    liab_id: int,
    payload: schemas.AssetUpdate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    liab = db.query(models.Liability).filter(
        models.Liability.id == liab_id,
        models.Liability.family_id == current_user.family_id,
    ).first()
    if not liab:
        raise HTTPException(status_code=404, detail="Liability not found")
    liab.value = payload.value
    db.commit()
    db.refresh(liab)
    return _liability_to_out(liab)


@router.delete("/liabilities/{liab_id}", status_code=204)
def delete_liability(
    liab_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    liab = db.query(models.Liability).filter(
        models.Liability.id == liab_id,
        models.Liability.family_id == current_user.family_id,
    ).first()
    if not liab:
        raise HTTPException(status_code=404, detail="Liability not found")
    db.delete(liab)
    db.commit()


# ─── SUMMARY ─────────────────────────────────────────────────────────────────

@router.get("/summary")
def net_worth_summary(
    member_id: Optional[int] = None,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    aq = db.query(models.Asset).filter(models.Asset.family_id == current_user.family_id)
    lq = db.query(models.Liability).filter(models.Liability.family_id == current_user.family_id)

    if member_id:
        aq = aq.filter(
            (models.Asset.member_id == member_id) | (models.Asset.is_family_wide == True)
        )
        lq = lq.filter(models.Liability.member_id == member_id)

    assets      = aq.all()
    liabilities = lq.all()

    # Aggregate Mutual Funds
    hq = db.query(models.MFHolding).filter(models.MFHolding.family_id == current_user.family_id)
    if member_id:
        hq = hq.filter(models.MFHolding.member_id == member_id)
    mf_holdings = hq.all()
    mf_total = sum(h.current_value for h in mf_holdings)

    total_a = sum(a.value for a in assets) + mf_total
    total_l = sum(l.value for l in liabilities)
    net_worth = total_a - total_l

    # Build allocation by category
    cat_map = {}
    for a in assets:
        cat_map[a.category] = cat_map.get(a.category, 0) + a.value
    
    if mf_total > 0:
        cat_map["Mutual Funds"] = cat_map.get("Mutual Funds", 0) + mf_total

    total = sum(cat_map.values()) or 1
    allocation = [
        {
            "label": cat,
            "value": val,
            "pct": round(val / total * 100),
            "color": CAT_COLORS.get(cat, "#94a3b8"),
        }
        for cat, val in cat_map.items()
    ]

    asset_out = [_asset_to_out(a) for a in assets]
    if mf_total > 0:
        asset_out.append(schemas.AssetOut(
            id=0,
            member_id=member_id,
            member_name=db.query(models.FamilyMember.name).filter(models.FamilyMember.id == member_id).scalar() if member_id else "All Members",
            name="Mutual Fund Holdings",
            category="Mutual Funds",
            asset_type="Mutual Funds",
            value=mf_total,
            source="System",
            is_family_wide=not member_id,
            icon=ICON_MAP.get("Mutual Funds", "📈")
        ))

    return {
        "total_assets": total_a,
        "total_liabilities": total_l,
        "net_worth": net_worth,
        "assets": asset_out,
        "liabilities": [_liability_to_out(l) for l in liabilities],
        "allocation": allocation,
    }
