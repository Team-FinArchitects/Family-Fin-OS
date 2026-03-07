import os
import re
import json as _json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import Optional
from database import get_db
import models, auth as auth_utils
import anthropic

router = APIRouter()

# ── Equity fund category classification ────────────────────────────────────────
# Funds in this set (or whose category starts with "equity") get the
# ₹1.25 L LTCG exemption and are taxed at 12.5% LTCG / 20% STCG rates.
# Debt/hybrid-debt funds are excluded from the exemption.
EQUITY_CATEGORIES = {
    "Equity", "Equity - Large Cap", "Equity - Mid Cap", "Equity - Small Cap",
    "Equity - Multi Cap", "Equity - Flexi Cap", "Equity - ELSS",
    "Equity - Large & Mid Cap", "Equity - Value", "Equity - Contra",
    "Equity - Dividend Yield", "Equity - Focused", "Equity - Sectoral/Thematic",
    "Index Fund", "ETF", "FOF",
    "Hybrid - Aggressive Hybrid", "Hybrid - Balanced Advantage",
    "Hybrid - Multi Asset Allocation",
}

LTCG_EXEMPTION = 125_000.0
LTCG_RATE      = 0.125   # 12.5 % — post Budget 2024
STCG_RATE      = 0.20    # 20 %


# Simplified category names returned by _infer_category() in portfolio.py
# These must also be treated as equity for the LTCG exemption.
_SIMPLIFIED_EQUITY = {
    "small cap", "mid cap", "large cap", "multi cap", "flexi cap",
    "large & mid cap", "elss", "index", "value/contra", "focused",
    "dividend yield",
}


def _is_equity(category: str) -> bool:
    """Return True when the fund category qualifies for LTCG equity exemption.

    Handles both full SEBI category names (e.g. 'Equity - Small Cap') and the
    simplified labels produced by _infer_category() (e.g. 'Small Cap', 'ELSS').
    """
    cat = (category or "").strip()
    if cat in EQUITY_CATEGORIES:
        return True
    cl = cat.lower()
    if cl.startswith("equity") or cl in ("index fund", "etf", "fof"):
        return True
    # Simplified names from _infer_category
    if cl in _SIMPLIFIED_EQUITY:
        return True
    if cl.startswith("sectoral"):   # "Sectoral - Technology", "Sectoral - Banking", etc.
        return True
    return False


def get_current_fy() -> str:
    """Returns the current Indian Financial Year string, e.g. '2025-26'."""
    from datetime import date
    today = date.today()
    if today.month < 4:
        return f"{today.year - 1}-{str(today.year)[2:]}"
    return f"{today.year}-{str(today.year + 1)[2:]}"


# ── New: AI-powered per-member agent plan ─────────────────────────────────────

@router.post("/agent-plan")
async def generate_agent_plan(
    member_id: int,
    fy: str = Depends(get_current_fy),
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generate a structured, AI-powered tax harvesting plan for one member.

    Rules applied:
    - LTCG exemption ₹1,25,000 applies ONLY to equity mutual funds.
    - Debt / hybrid-debt funds: no exemption, taxed at slab rate (not computed here).
    - LTCG rate (equity, held > 1 yr): 12.5 % (post Budget 2024).
    - STCG rate (equity, held < 1 yr): 20 %.
    - We recommend redeeming the smallest-gain equity funds first so more
      funds fit within the ₹1.25 L window.
    """
    # ── Validate member ──────────────────────────────────────────────────────
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id        == member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    holdings = db.query(models.MFHolding).filter(
        models.MFHolding.member_id  == member_id,
        models.MFHolding.family_id  == current_user.family_id,
    ).all()
    if not holdings:
        raise HTTPException(
            status_code=404,
            detail="No mutual fund holdings found for this member. Please upload a CAS first.",
        )

    # ── Classify and compute gains ───────────────────────────────────────────
    equity_ltcg_gain = 0.0
    equity_positive  = []   # (MFHolding, gain) — only equity with gain > 0
    loss_booking     = []   # equity with gain < 0

    for h in holdings:
        gain   = h.current_value - h.invested_value
        equity = _is_equity(h.category)

        if equity:
            if gain > 0:
                equity_ltcg_gain += gain
                equity_positive.append((h, gain))
            elif gain < 0:
                loss_booking.append({
                    "fund_name":      h.fund_name,
                    "category":       h.category or "Unknown",
                    "folio_number":   h.folio_number,
                    "invested_value": round(h.invested_value, 2),
                    "current_value":  round(h.current_value, 2),
                    "loss":           round(abs(gain), 2),
                    "action":         "Book loss to offset future gains",
                })

    # ── Exemption math ───────────────────────────────────────────────────────
    exemption_used      = min(equity_ltcg_gain, LTCG_EXEMPTION)
    exemption_remaining = max(LTCG_EXEMPTION - equity_ltcg_gain, 0)
    taxable_ltcg        = max(equity_ltcg_gain - LTCG_EXEMPTION, 0)
    tax_saved_estimate  = round(exemption_used * LTCG_RATE, 2)

    # ── Harvest recommendations ──────────────────────────────────────────────
    # Sort ascending by gain → pack more funds into the exemption window.
    equity_positive.sort(key=lambda x: x[1])
    harvest_recs  = []
    budget_left   = LTCG_EXEMPTION

    for h, gain in equity_positive:
        if budget_left <= 0:
            break
        suggested   = min(gain, budget_left)
        tax_impact  = round(suggested * LTCG_RATE, 2)
        gain_pct    = round((gain / h.invested_value * 100) if h.invested_value else 0, 2)

        harvest_recs.append({
            "fund_name":        h.fund_name,
            "category":         h.category or "Unknown",
            "folio_number":     h.folio_number,
            "units":            round(h.units, 3),
            "invested_value":   round(h.invested_value, 2),
            "current_value":    round(h.current_value, 2),
            "gain":             round(gain, 2),
            "gain_pct":         gain_pct,
            "suggested_harvest": round(suggested, 2),
            "tax_impact":       tax_impact,
            "tax_saved":        round(suggested * LTCG_RATE, 2),
            "action":           "Redeem & Immediately Reinvest",
        })
        budget_left -= suggested

    # ── Summary ──────────────────────────────────────────────────────────────
    summary = {
        "member_name":        member.name,
        "member_color":       member.color,
        "member_initials":    member.initials,
        "total_equity_gain":  round(equity_ltcg_gain, 2),
        "exemption_limit":    LTCG_EXEMPTION,
        "exemption_used":     round(exemption_used, 2),
        "exemption_remaining": round(exemption_remaining, 2),
        "taxable_ltcg":       round(taxable_ltcg, 2),
        "tax_saved_estimate": tax_saved_estimate,
        "funds_recommended":  len(harvest_recs),
        "total_harvest_value": round(sum(r["suggested_harvest"] for r in harvest_recs), 2),
    }

    # ── AI: commentary + reinvestment suggestions ─────────────────────────────
    ai_commentary           = ""
    reinvestment_suggestions = []

    try:
        funds_text = "\n".join(
            f"  • {r['fund_name']} ({r['category']}): "
            f"Invested ₹{r['invested_value']:,.0f} → Current ₹{r['current_value']:,.0f} "
            f"| Gain ₹{r['gain']:,.0f} ({r['gain_pct']}%) | Harvest ₹{r['suggested_harvest']:,.0f}"
            for r in harvest_recs
        ) or "  No equity gains above zero."

        prompt = f"""You are an expert Indian mutual fund tax advisor for FY {fy}.

Member: {member.name}

Tax Harvesting Summary:
- Total Equity LTCG Gain : ₹{equity_ltcg_gain:,.0f}
- Exemption Used          : ₹{exemption_used:,.0f} of ₹1,25,000
- Exemption Remaining     : ₹{exemption_remaining:,.0f}
- Est. Tax Saved          : ₹{tax_saved_estimate:,.0f}
- Funds recommended       : {len(harvest_recs)}

Funds to Harvest:
{funds_text}

Rules applied:
- LTCG exemption ₹1,25,000 applies ONLY to equity MF (held > 1 year).
- LTCG rate: 12.5 % (post Budget 2024). STCG rate: 20 %.
- Strategy: Redeem gains within exemption, immediately reinvest same/similar fund
  to reset cost basis — this is legal tax harvesting, not evasion.

Provide:
1. A concise 2-3 sentence commentary on this member's tax harvesting opportunity.
2. Exactly 3 concrete reinvestment suggestions as a JSON array (pure JSON, no markdown):

COMMENTARY:
<your 2-3 sentence commentary here>

REINVESTMENT:
[
  {{"fund_name": "...", "category": "...", "reason": "...", "suggested_amount": "₹X,XX,XXX"}},
  {{"fund_name": "...", "category": "...", "reason": "...", "suggested_amount": "₹X,XX,XXX"}},
  {{"fund_name": "...", "category": "...", "reason": "...", "suggested_amount": "₹X,XX,XXX"}}
]"""

        client  = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        message = client.messages.create(
            model="claude-opus-4-5",
            max_tokens=900,
            messages=[{"role": "user", "content": prompt}],
        )
        raw = message.content[0].text

        commentary_match = re.search(
            r"COMMENTARY:\s*(.*?)(?=REINVESTMENT:|$)", raw, re.DOTALL
        )
        reinvest_match = re.search(
            r"REINVESTMENT:\s*(\[.*?\])", raw, re.DOTALL
        )

        if commentary_match:
            ai_commentary = commentary_match.group(1).strip()
        if reinvest_match:
            try:
                reinvestment_suggestions = _json.loads(reinvest_match.group(1))
            except Exception:
                reinvestment_suggestions = []

    except Exception:
        ai_commentary = (
            "AI commentary unavailable at the moment. "
            "The harvest plan above is calculated from your actual holdings data."
        )

    return {
        "fy":                      fy,
        "summary":                 summary,
        "harvest_recommendations": harvest_recs,
        "loss_booking":            loss_booking,
        "reinvestment_suggestions": reinvestment_suggestions,
        "ai_commentary":           ai_commentary,
    }


# ── Legacy endpoints (kept for backward compatibility) ─────────────────────────

@router.get("/recommendations")
def get_harvest_recommendations(
    member_id: Optional[int] = None,
    fy: str = Depends(get_current_fy),
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Legacy endpoint — calculate tax harvesting opportunities for each member.
    Returns per-member LTCG gain data and recommended harvest actions.
    LTCG exemption: ₹1,25,000 per individual per FY (equity only).
    """
    q = db.query(models.MFHolding).filter(
        models.MFHolding.family_id == current_user.family_id
    )
    if member_id:
        q = q.filter(models.MFHolding.member_id == member_id)
    holdings = q.all()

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
                "exemption_remaining": LTCG_EXEMPTION,
                "recommended_harvest": [],
            }
        gain     = h.current_value - h.invested_value
        gain_pct = (gain / h.invested_value * 100) if h.invested_value else 0
        equity   = _is_equity(h.category)

        # Bug #3 fix: use purchase_date to distinguish LTCG vs STCG
        if equity:
            if h.purchase_date:
                from datetime import date as _date
                purchase = h.purchase_date.date() if hasattr(h.purchase_date, "date") else h.purchase_date
                holding_days = (_date.today() - purchase).days
                gain_type = "LTCG" if holding_days >= 365 else "STCG"
            else:
                gain_type = "LTCG"  # no date data — assume LTCG (conservative)
        else:
            gain_type = "DEBT"

        member_data[mid]["total_gain"] += gain
        # Bug #2 fix: only add positive equity gains (losses must NOT reduce exemption budget)
        if equity and gain > 0:
            member_data[mid]["ltcg_gain"] += gain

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
            "estimated_tax": round(
                max(gain - LTCG_EXEMPTION, 0) * LTCG_RATE if gain_type == "LTCG"
                else gain * STCG_RATE,
                2,
            ),
        })

    results = []
    for mid, data in member_data.items():
        ltcg = data["ltcg_gain"]
        data["exemption_used"]      = round(min(ltcg, LTCG_EXEMPTION), 2)
        data["exemption_remaining"] = round(max(LTCG_EXEMPTION - ltcg, 0), 2)
        data["tax_saved_estimate"]  = round(min(ltcg, LTCG_EXEMPTION) * LTCG_RATE, 2)

        # Bug #1 fix: harvest budget starts at the full exemption limit.
        # Sort ascending so smallest-gain funds are packed in first,
        # maximising the number of funds harvested within the ₹1.25 L window.
        budget_left = LTCG_EXEMPTION
        for h in sorted(data["holdings"], key=lambda x: x["gain"]):
            if budget_left <= 0:
                break
            if h["gain"] > 0 and h["gain_type"] == "LTCG":
                suggested = min(h["gain"], budget_left)
                data["recommended_harvest"].append({
                    "fund_name":       h["fund_name"],
                    "gain":            h["gain"],
                    "suggested_harvest": round(suggested, 2),
                    "units_to_redeem": h["units"],
                    "action":          "Redeem & Reinvest (Tax Harvest)",
                    "reason": (
                        f"Harvest ₹{suggested:,.0f} of ₹{h['gain']:,.0f} LTCG "
                        f"within ₹{budget_left:,.0f} remaining exemption budget"
                    ),
                })
                budget_left -= suggested
        results.append(data)

    return {
        "fy": fy,
        "ltcg_exemption_limit": LTCG_EXEMPTION,
        "members": results,
    }


@router.post("/ai-analysis")
async def ai_tax_analysis(
    member_id: Optional[int] = None,
    fy: str = Depends(get_current_fy),
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Legacy endpoint — raw AI text analysis (no structured output)."""
    q = db.query(models.MFHolding).filter(
        models.MFHolding.family_id == current_user.family_id
    )
    if member_id:
        q = q.filter(models.MFHolding.member_id == member_id)
    holdings = q.all()

    members = db.query(models.FamilyMember).filter(
        models.FamilyMember.family_id == current_user.family_id
    ).all()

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

LTCG Rules (post Budget 2024):
- LTCG on equity MF (held > 1 year): 12.5% above ₹1,25,000 exemption per person per FY
- STCG on equity MF (held < 1 year): 20%
- Debt MF: taxed at income slab rate (no exemption)
- Each family member has their own ₹1,25,000 LTCG exemption

Provide SEPARATE tax harvesting recommendations for each member.
For each member: estimate LTCG gains, exemption used/remaining, which funds to redeem/reinvest, and estimated tax saved."""

    try:
        client  = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        message = client.messages.create(
            model="claude-opus-4-5",
            max_tokens=1500,
            messages=[{"role": "user", "content": prompt}],
        )
        ai_text = message.content[0].text
    except Exception as e:
        ai_text = f"AI analysis unavailable: {str(e)}"

    return {"fy": fy, "analysis": ai_text}
