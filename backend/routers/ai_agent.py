import os
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from database import get_db
import models, schemas, auth as auth_utils
import anthropic

router = APIRouter()


@router.post("/analyse")
async def ai_analyse(
    payload: schemas.AIPromptRequest,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    General-purpose AI analysis endpoint.
    Used for CAS analysis, portfolio insights, insurance gap analysis, etc.
    """
    # Build family context automatically
    members = db.query(models.FamilyMember).filter(
        models.FamilyMember.family_id == current_user.family_id
    ).all()
    holdings = db.query(models.MFHolding).filter(
        models.MFHolding.family_id == current_user.family_id
    ).all()
    policies = db.query(models.InsurancePolicy).filter(
        models.InsurancePolicy.family_id == current_user.family_id
    ).all()

    family_ctx = f"Family: {current_user.family.name if hasattr(current_user, 'family') else 'Family'}\n"
    family_ctx += f"Members: {', '.join(m.name for m in members)}\n"
    family_ctx += f"Total MF Holdings: {len(holdings)} folios\n"
    family_ctx += f"Total MF Value: ₹{sum(h.current_value for h in holdings):,.0f}\n"
    family_ctx += f"Insurance Policies: {len(policies)}\n"

    system_prompt = (
        "You are FamilyFinOs AI — an expert Indian personal finance advisor. "
        "You specialise in mutual funds, tax planning (LTCG/STCG), insurance adequacy, "
        "EPF/NPS, and holistic family financial planning. "
        "Be concise, specific, and use Indian financial context (₹, SEBI regulations, IT Act sections). "
        f"\nFamily Context:\n{family_ctx}"
    )

    user_prompt = payload.prompt
    if payload.context:
        user_prompt = f"{payload.context}\n\n{payload.prompt}"

    try:
        client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        message = client.messages.create(
            model="claude-opus-4-5",
            max_tokens=800,
            system=system_prompt,
            messages=[{"role": "user", "content": user_prompt}],
        )
        result = message.content[0].text
    except Exception as e:
        result = f"AI agent unavailable: {str(e)}"

    return {"result": result}


@router.post("/portfolio-insights")
async def portfolio_insights(
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Generate holistic portfolio insights for the entire family."""
    members  = db.query(models.FamilyMember).filter(
        models.FamilyMember.family_id == current_user.family_id
    ).all()
    holdings = db.query(models.MFHolding).filter(
        models.MFHolding.family_id == current_user.family_id
    ).all()
    policies = db.query(models.InsurancePolicy).filter(
        models.InsurancePolicy.family_id == current_user.family_id
    ).all()
    assets   = db.query(models.Asset).filter(
        models.Asset.family_id == current_user.family_id
    ).all()
    liabs    = db.query(models.Liability).filter(
        models.Liability.family_id == current_user.family_id
    ).all()

    total_mf  = sum(h.current_value for h in holdings)
    total_inv = sum(h.invested_value for h in holdings)
    total_a   = sum(a.value for a in assets)
    total_l   = sum(l.value for l in liabs)
    term_cov  = sum(p.sum_assured for p in policies if p.policy_type == "Term Life")
    health_cov= sum(p.sum_assured for p in policies if p.policy_type == "Health")

    prompt = f"""Analyse this Indian family's financial portfolio and provide smart insights:

Family: {len(members)} members
MF Portfolio: ₹{total_mf:,.0f} current value (invested ₹{total_inv:,.0f})
Net Worth: ₹{total_a - total_l:,.0f} (Assets ₹{total_a:,.0f} - Liabilities ₹{total_l:,.0f})
Term Insurance Cover: ₹{term_cov:,.0f}
Health Insurance Cover: ₹{health_cov:,.0f}

Provide 5 specific, actionable insights covering:
1. Portfolio allocation (equity vs debt)
2. Insurance adequacy (ideal cover = 10-15x annual income)
3. Tax efficiency opportunities
4. Debt management
5. Next action items

Format as numbered bullet points. Be specific with numbers."""

    try:
        client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        message = client.messages.create(
            model="claude-opus-4-5",
            max_tokens=1000,
            messages=[{"role": "user", "content": prompt}],
        )
        result = message.content[0].text
    except Exception as e:
        result = f"AI agent unavailable: {str(e)}"

    return {"insights": result}
