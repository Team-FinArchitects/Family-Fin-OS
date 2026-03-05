from datetime import date, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import Optional
from database import get_db
import models, auth as auth_utils

router = APIRouter()

CAT_COLORS = {
    "Mutual Funds": "#3b82f6", "Property": "#10b981", "FD / Bonds": "#f59e0b",
    "Savings Account": "#06b6d4", "Gold": "#d97706", "EPF / NPS": "#8b5cf6",
    "Stocks": "#ec4899", "Others": "#94a3b8",
}


@router.get("/summary")
def dashboard_summary(
    member_id: Optional[int] = None,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Returns all stats needed by the dashboard in one call.
    Optionally filtered by member_id.
    """
    from routers.taxharvest import get_current_fy
    fy = get_current_fy()
    fid = current_user.family_id

    # Holdings
    hq = db.query(models.MFHolding).filter(models.MFHolding.family_id == fid)
    if member_id:
        hq = hq.filter(models.MFHolding.member_id == member_id)
    holdings = hq.all()

    mf_current  = sum(h.current_value for h in holdings)
    mf_invested = sum(h.invested_value for h in holdings)
    mf_gain     = mf_current - mf_invested

    # Policies
    pq = db.query(models.InsurancePolicy).filter(models.InsurancePolicy.family_id == fid)
    if member_id:
        pq = pq.filter(models.InsurancePolicy.member_id == member_id)
    policies = pq.all()

    term_cover   = sum(p.sum_assured for p in policies if p.policy_type == "Term Life")
    health_cover = sum(p.sum_assured for p in policies if p.policy_type == "Health")
    total_premium = sum(p.annual_premium for p in policies)

    # Assets & Liabilities
    aq = db.query(models.Asset).filter(models.Asset.family_id == fid)
    lq = db.query(models.Liability).filter(models.Liability.family_id == fid)
    if member_id:
        aq = aq.filter(
            (models.Asset.member_id == member_id) | (models.Asset.is_family_wide == True)
        )
        lq = lq.filter(models.Liability.member_id == member_id)
    assets      = aq.all()
    liabilities = lq.all()

    total_a   = sum(a.value for a in assets) + mf_current
    total_l   = sum(l.value for l in liabilities)
    net_worth = total_a - total_l

    # Allocation
    cat_map = {}
    for a in assets:
        cat_map[a.category] = cat_map.get(a.category, 0) + a.value
    if mf_current > 0:
        cat_map["Mutual Funds"] = cat_map.get("Mutual Funds", 0) + mf_current

    total_for_alloc = sum(cat_map.values()) or 1
    allocation = [
        {
            "label": cat,
            "value": val,
            "pct": round(val / total_for_alloc * 100),
            "color": CAT_COLORS.get(cat, "#94a3b8"),
        }
        for cat, val in cat_map.items()
    ]

    # Smart Alerts
    alerts = _build_alerts(policies, holdings, assets, liabilities)

    # Section 80C – rough estimate
    epf_nps = sum(a.value * 0.12 for a in assets if a.category == "EPF / NPS")
    elss    = sum(h.current_value for h in holdings if "ELSS" in h.fund_name or "Tax" in h.fund_name)
    sec_80c_used = min(epf_nps + elss, 150000)
    tax_saving_avail = max(150000 - sec_80c_used, 0)

    return {
        "net_worth": net_worth,
        "mf_current": mf_current,
        "mf_invested": mf_invested,
        "mf_gain": mf_gain,
        "total_folios": len(holdings),
        "term_cover": term_cover,
        "health_cover": health_cover,
        "policy_count": len(policies),
        "total_premium": total_premium,
        "tax_saving_available": tax_saving_avail,
        "total_assets": total_a,
        "total_liabilities": total_l,
        "allocation": allocation,
        "alerts": alerts,
    }


def _build_alerts(policies, holdings, assets, liabilities) -> list:
    alerts = []
    today = date.today()

    # Premium due alerts
    for p in policies:
        if p.premium_due_date:
            try:
                due = date.fromisoformat(p.premium_due_date)
                days = (due - today).days
                if 0 <= days <= 30:
                    severity = "critical" if days <= 7 else "warning"
                    alerts.append({
                        "icon": "⚠️",
                        "title": f"Premium Due — {p.name}",
                        "sub": f"Due in {days} days · ₹{p.annual_premium:,.0f}",
                        "severity": severity,
                    })
            except ValueError:
                pass

    # LTCG opportunity alert
    ltcg_gain = sum(max(h.current_value - h.invested_value, 0) for h in holdings)
    if 0 < ltcg_gain < 125000:
        remaining = 125000 - ltcg_gain
        alerts.append({
            "icon": "🌾",
            "title": "Tax Harvest Opportunity",
            "sub": f"₹{remaining:,.0f} LTCG exemption remaining this FY",
            "severity": "warning",
        })

    # 80C gap alert
    epf_nps = sum(a.value * 0.12 for a in assets if a.category == "EPF / NPS")
    if epf_nps < 150000:
        gap = 150000 - epf_nps
        alerts.append({
            "icon": "📋",
            "title": "Section 80C Gap",
            "sub": f"₹{gap:,.0f} more investment can save tax under Sec 80C",
            "severity": "info",
        })

    # High debt-to-asset ratio
    total_a = sum(a.value for a in assets) + sum(h.current_value for h in holdings)
    total_l = sum(l.value for l in liabilities)
    if total_a > 0 and total_l / total_a > 0.3:
        alerts.append({
            "icon": "🔴",
            "title": "High Debt Ratio",
            "sub": f"Liabilities are {round(total_l / total_a * 100)}% of assets. Consider reducing debt.",
            "severity": "critical",
        })

    return alerts[:5]  # max 5 alerts on dashboard
