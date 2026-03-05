import os
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import Optional
from database import get_db
import models, auth as auth_utils
import anthropic

router = APIRouter()


def get_current_fy() -> str:
    """Returns the current Indian Financial Year (e.g., '2024-25')."""
    from datetime import date
    today = date.today()
    if today.month < 4:
        return f"{today.year - 1}-{str(today.year)[2:]}"
    return f"{today.year}-{str(today.year + 1)[2:]}"


@router.get("/recommendations")
def get_harvest_recommendations(
    member_id: Optional[int] = None,
    fy: str = Depends(get_current_fy),
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Calculate tax harvesting opportunities for each member.
    Returns per-member LTCG/STCG gain data and recommended harvest actions.
    LTCG exemption: ₹1,25,000 per individual per FY.
    """
    q = db.query(models.MFHolding).filter(
        models.MFHolding.family_id == current_user.family_id
    )
    if member_id:
        q = q.filter(models.MFHolding.member_id == member_id)
    holdings = q.all()

    # Group by member
    member_data: dict = {}
    for h in holdings:
        mid = h.member_id
        if mid not in member_data:
            m = h.member
            member_data[mid] = {
                "member_id": mid,
                "member_name": m.name if m else "Unknown",
                "member_color": m.color if m else "#2563eb",
                "holdings": [],
                "total_gain": 0.0,
                "ltcg_gain": 0.0,
                "stcg_gain": 0.0,
                "exemption_used": 0.0,
                "exemption_remaining": 125000.0,
                "recommended_harvest": [],
            }
        gain = h.current_value - h.invested_value
        gain_pct = (gain / h.invested_value * 100) if h.invested_value else 0

        # Approximate LTCG (>1 year) vs STCG — without exact dates we assume LTCG for now
        gain_type = "LTCG"
        ltcg_tax_rate = 0.10
        stcg_tax_rate = 0.15

        member_data[mid]["total_gain"] += gain
        member_data[mid]["ltcg_gain"]  += gain
        member_data[mid]["holdings"].append({
            "id": h.id,
            "fund_name": h.fund_name,
            "category": h.category,
            "folio_number": h.folio_number,
            "units": h.units,
            "invested_value": h.invested_value,
            "current_value": h.current_value,
            "gain": round(gain, 2),
            "gain_pct": round(gain_pct, 2),
            "gain_type": gain_type,
            "estimated_tax": round(max(gain - 125000, 0) * ltcg_tax_rate, 2) if gain_type == "LTCG" else round(gain * stcg_tax_rate, 2),
        })

    # Compute per-member exemption usage and harvest recommendations
    results = []
    for mid, data in member_data.items():
        ltcg = data["ltcg_gain"]
        remaining = max(125000.0 - ltcg, 0)
        data["exemption_used"]      = min(ltcg, 125000.0)
        data["exemption_remaining"] = remaining
        data["tax_saved_estimate"]  = round(min(ltcg, 125000.0) * 0.10, 2)

        # Recommend harvest: funds with gain that fit within remaining exemption
        for h in sorted(data["holdings"], key=lambda x: x["gain"], reverse=True):
            if h["gain"] > 0 and h["gain"] <= remaining:
                data["recommended_harvest"].append({
                    "fund_name": h["fund_name"],
                    "gain": h["gain"],
                    "units_to_redeem": h["units"],
                    "action": "Redeem & Reinvest (Tax Harvest)",
                    "reason": f"LTCG of ₹{h['gain']:,.0f} fits within remaining ₹{remaining:,.0f} exemption",
                })
                remaining -= h["gain"]

        results.append(data)

    return {
        "fy": fy,
        "ltcg_exemption_limit": 125000,
        "members": results,
    }


@router.post("/ai-analysis")
async def ai_tax_analysis(
    member_id: Optional[int] = None,
    fy: str = Depends(get_current_fy),
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Use Claude AI to generate detailed tax harvesting recommendations
    for each member's portfolio individually.
    """
    # Gather portfolio data
    q = db.query(models.MFHolding).filter(
        models.MFHolding.family_id == current_user.family_id
    )
    if member_id:
        q = q.filter(models.MFHolding.member_id == member_id)
    holdings = q.all()

    members = db.query(models.FamilyMember).filter(
        models.FamilyMember.family_id == current_user.family_id
    ).all()

    # Build context string for AI
    portfolio_text = ""
    for m in members:
        m_holdings = [h for h in holdings if h.member_id == m.id]
        if not m_holdings:
            continue
        portfolio_text += f"\n## {m.name} ({m.relation}):\n"
        for h in m_holdings:
            gain = h.current_value - h.invested_value
            portfolio_text += (
                f"  - {h.fund_name}: Invested ₹{h.invested_value:,.0f}, "
                f"Current ₹{h.current_value:,.0f}, Gain ₹{gain:,.0f}\n"
            )

    prompt = f"""You are an expert Indian tax advisor specialising in mutual fund tax harvesting for FY {fy}.

Family Portfolio:
{portfolio_text}

LTCG Rules:
- LTCG on equity MF (held > 1 year): 10% above ₹1,25,000 exemption per person per FY
- STCG on equity MF (held < 1 year): 15%
- Each family member has their own ₹1,25,000 LTCG exemption

Provide SEPARATE tax harvesting recommendations for each member (do NOT combine).
For each member:
1. Estimate total LTCG gains
2. How much of the ₹1.25L exemption they have used/remaining
3. Which specific funds to redeem and reinvest to harvest gains tax-free
4. Estimated tax saved
5. Any STCG losses to set off

Be specific, concise, and actionable. Format clearly with member names as headers."""

    try:
        client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        message = client.messages.create(
            model="claude-opus-4-5",
            max_tokens=1500,
            messages=[{"role": "user", "content": prompt}],
        )
        ai_text = message.content[0].text
    except Exception as e:
        ai_text = f"AI analysis unavailable: {str(e)}"

    return {"fy": fy, "analysis": ai_text}
