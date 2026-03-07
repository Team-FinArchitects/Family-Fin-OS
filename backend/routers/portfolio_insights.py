"""
Portfolio Insights Router
=========================
Part A endpoints (auto on CAS upload + manual):
  GET  /{member_id}/portfolio-insights
  POST /{member_id}/portfolio-insights/generate
  POST /{member_id}/portfolio-insights/refresh

Part B endpoints (user-triggered only, never auto):
  GET  /{member_id}/portfolio-insights/ai-analysis
  POST /{member_id}/portfolio-insights/ai-analysis/generate

Mounted at /api/members in main.py.
"""

import json
import logging
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

logger = logging.getLogger("uvicorn.error")

from database import get_db
import models
import auth as auth_utils
from services.portfolio_insights_engine import PortfolioInsightsEngine, MacroAnalysisEngine

router = APIRouter()


# ── Helpers ──────────────────────────────────────────────────────────────────

def _get_member(
    member_id: int,
    current_user: models.User,
    db: Session,
) -> models.FamilyMember:
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
    return member


def _get_active_holdings(member_id: int, family_id: int, db: Session) -> list:
    holdings = db.query(models.MFHolding).filter(
        models.MFHolding.member_id == member_id,
        models.MFHolding.family_id == family_id,
    ).all()
    active = [h for h in holdings if h.current_value > 0]
    if not active:
        raise HTTPException(
            status_code=400,
            detail=(
                "No portfolio data found for this member. "
                "Please upload a CAS statement first."
            ),
        )
    return active


def _serialize(record: models.MemberPortfolioInsight) -> dict:
    return {
        "id":                   record.id,
        "member_id":            record.member_id,
        "generated_at":         record.generated_at.isoformat() if record.generated_at else None,
        "last_updated":         record.last_updated.isoformat()  if record.last_updated  else None,
        "portfolio_score":      record.portfolio_score,
        "summary":              record.summary,
        "insight_json":         record.insight_json,
        "triggered_by":         getattr(record, "triggered_by", "manual") or "manual",
        "holdings_snapshot_at": (
            record.holdings_snapshot_at.isoformat()
            if getattr(record, "holdings_snapshot_at", None) else None
        ),
    }


def _serialize_ai(record: models.PortfolioAIInsight) -> dict:
    return {
        "id":                   record.id,
        "member_id":            record.member_id,
        "generated_at":         record.generated_at.isoformat() if record.generated_at else None,
        "macro_analysis_json":  record.macro_analysis_json,
        "recommendations_json": record.recommendations_json,
    }


def _run_part_a(holdings: list, member_name: str) -> tuple:
    try:
        engine = PortfolioInsightsEngine(holdings, member_name)
        return engine.run()
    except json.JSONDecodeError as exc:
        logger.error("Part A JSON parse failure: %s", exc)
        raise HTTPException(
            status_code=500,
            detail="AI returned malformed JSON. Please try again.",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("Part A engine error: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"Insight generation failed: {exc}",
        )


def _run_part_b(holdings: list, member_name: str) -> tuple:
    try:
        engine = MacroAnalysisEngine(holdings, member_name)
        return engine.run()
    except json.JSONDecodeError as exc:
        logger.error("Part B JSON parse failure: %s", exc)
        raise HTTPException(
            status_code=500,
            detail="AI returned malformed JSON. Please try again.",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error("Part B engine error: %s", exc, exc_info=True)
        raise HTTPException(
            status_code=500,
            detail=f"AI analysis generation failed: {exc}",
        )


# ── Part A Routes ─────────────────────────────────────────────────────────────

@router.get("/{member_id}/portfolio-insights")
def get_portfolio_insights(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Return stored Part A insights. 404 if none have been generated yet."""
    _get_member(member_id, current_user, db)

    record = db.query(models.MemberPortfolioInsight).filter(
        models.MemberPortfolioInsight.member_id == member_id,
        models.MemberPortfolioInsight.family_id == current_user.family_id,
    ).first()

    if not record:
        raise HTTPException(
            status_code=404,
            detail="No insights found for this member. Generate insights first.",
        )

    return _serialize(record)


@router.post("/{member_id}/portfolio-insights/generate", status_code=201)
async def generate_portfolio_insights(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Generate Part A insights for the first time and persist them."""
    member   = _get_member(member_id, current_user, db)
    holdings = _get_active_holdings(member_id, current_user.family_id, db)

    score, summary, insight_json = _run_part_a(holdings, member.name)

    now = datetime.now(timezone.utc)
    record = db.query(models.MemberPortfolioInsight).filter(
        models.MemberPortfolioInsight.member_id == member_id,
        models.MemberPortfolioInsight.family_id == current_user.family_id,
    ).first()

    if record:
        record.portfolio_score      = score
        record.summary              = summary
        record.insight_json         = insight_json
        record.last_updated         = now
        record.triggered_by         = "manual"
        record.holdings_snapshot_at = now
    else:
        record = models.MemberPortfolioInsight(
            member_id=member_id,
            family_id=current_user.family_id,
            portfolio_score=score,
            summary=summary,
            insight_json=insight_json,
            triggered_by="manual",
            holdings_snapshot_at=now,
        )
        db.add(record)

    db.commit()
    db.refresh(record)
    return _serialize(record)


@router.post("/{member_id}/portfolio-insights/refresh")
async def refresh_portfolio_insights(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Regenerate Part A insights and overwrite the existing record."""
    member   = _get_member(member_id, current_user, db)
    holdings = _get_active_holdings(member_id, current_user.family_id, db)

    score, summary, insight_json = _run_part_a(holdings, member.name)

    now = datetime.now(timezone.utc)
    record = db.query(models.MemberPortfolioInsight).filter(
        models.MemberPortfolioInsight.member_id == member_id,
        models.MemberPortfolioInsight.family_id == current_user.family_id,
    ).first()

    if record:
        record.portfolio_score      = score
        record.summary              = summary
        record.insight_json         = insight_json
        record.last_updated         = now
        record.triggered_by         = "manual"
        record.holdings_snapshot_at = now
    else:
        record = models.MemberPortfolioInsight(
            member_id=member_id,
            family_id=current_user.family_id,
            portfolio_score=score,
            summary=summary,
            insight_json=insight_json,
            triggered_by="manual",
            holdings_snapshot_at=now,
        )
        db.add(record)

    db.commit()
    db.refresh(record)
    return _serialize(record)


# ── Part B Routes ─────────────────────────────────────────────────────────────

@router.get("/{member_id}/portfolio-insights/ai-analysis")
def get_ai_analysis(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Return stored Part B AI analysis. 404 if not yet generated."""
    _get_member(member_id, current_user, db)

    record = db.query(models.PortfolioAIInsight).filter(
        models.PortfolioAIInsight.member_id == member_id,
        models.PortfolioAIInsight.family_id == current_user.family_id,
    ).first()

    if not record:
        raise HTTPException(
            status_code=404,
            detail="No AI analysis found. Generate it first.",
        )

    return _serialize_ai(record)


@router.post("/{member_id}/portfolio-insights/ai-analysis/generate", status_code=201)
async def generate_ai_analysis(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    User-triggered Part B: generate geopolitical/macro analysis + recommendations.
    Never auto-triggered — only runs on explicit user click.
    """
    member   = _get_member(member_id, current_user, db)
    holdings = _get_active_holdings(member_id, current_user.family_id, db)

    macro_json, recommendations_json, raw_prompt = _run_part_b(holdings, member.name)

    now = datetime.now(timezone.utc)
    record = db.query(models.PortfolioAIInsight).filter(
        models.PortfolioAIInsight.member_id == member_id,
        models.PortfolioAIInsight.family_id == current_user.family_id,
    ).first()

    if record:
        record.macro_analysis_json  = macro_json
        record.recommendations_json = recommendations_json
        record.raw_prompt           = raw_prompt
        record.generated_at         = now
    else:
        record = models.PortfolioAIInsight(
            member_id=member_id,
            family_id=current_user.family_id,
            macro_analysis_json=macro_json,
            recommendations_json=recommendations_json,
            raw_prompt=raw_prompt,
        )
        db.add(record)

    db.commit()
    db.refresh(record)
    return _serialize_ai(record)
