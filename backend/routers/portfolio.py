import io
import os
import re
import logging
from datetime import datetime, timezone
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from typing import List, Optional
from database import get_db, SessionLocal
import models, schemas, auth as auth_utils
from services.portfolio_insights_engine import PortfolioInsightsEngine

logger = logging.getLogger("uvicorn.error")

router = APIRouter()


# ── Background task: auto-generate Part A insights after CAS upload ───────────

def _generate_insights_background(member_id: int, family_id: int) -> None:
    """
    Called as a BackgroundTask after a successful CAS upload.
    Creates its own DB session — must NOT reuse the request's session.
    Runs PortfolioInsightsEngine and upserts MemberPortfolioInsight with
    triggered_by='cas_upload'.
    """
    db = SessionLocal()
    try:
        holdings = db.query(models.MFHolding).filter(
            models.MFHolding.member_id == member_id,
            models.MFHolding.family_id == family_id,
        ).all()
        active = [h for h in holdings if h.current_value > 0]
        if not active:
            return

        member = db.query(models.FamilyMember).filter(
            models.FamilyMember.id == member_id,
        ).first()
        member_name = member.name if member else "Member"

        engine = PortfolioInsightsEngine(active, member_name)
        score, summary, insight_json = engine.run()

        now = datetime.now(timezone.utc)
        record = db.query(models.MemberPortfolioInsight).filter(
            models.MemberPortfolioInsight.member_id == member_id,
            models.MemberPortfolioInsight.family_id == family_id,
        ).first()

        if record:
            record.portfolio_score      = score
            record.summary              = summary
            record.insight_json         = insight_json
            record.last_updated         = now
            record.triggered_by         = "cas_upload"
            record.holdings_snapshot_at = now
        else:
            record = models.MemberPortfolioInsight(
                member_id=member_id,
                family_id=family_id,
                portfolio_score=score,
                summary=summary,
                insight_json=insight_json,
                triggered_by="cas_upload",
                holdings_snapshot_at=now,
            )
            db.add(record)

        db.commit()
        logger.info(
            "Auto-insights generated for member_id=%d (triggered_by=cas_upload)", member_id
        )
    except Exception as exc:
        logger.error(
            "Background insights error for member_id=%d: %s", member_id, exc, exc_info=True
        )
    finally:
        db.close()

ICON_MAP = {
    "Mutual Funds": "📈", "Stocks": "📊", "FD / Bonds": "💳",
    "Savings Account": "🏦", "Gold": "🥇", "Property": "🏠",
    "EPF / NPS": "🏛️", "Others": "💰",
}


def _holding_to_out(h: models.MFHolding) -> schemas.MFHoldingOut:
    gain = h.current_value - h.invested_value
    gain_pct = ((gain / h.invested_value) * 100) if h.invested_value else 0
    xirr_approx = gain_pct * 0.7  # crude approximation; real XIRR needs dates
    return schemas.MFHoldingOut(
        id=h.id,
        member_id=h.member_id,
        member_name=h.member.name if h.member else "",
        member_color=h.member.color if h.member else "#2563eb",
        fund_name=h.fund_name,
        category=h.category,
        folio_number=h.folio_number,
        units=h.units,
        nav=h.nav,
        invested_value=h.invested_value,
        current_value=h.current_value,
        gain=gain,
        gain_pct=round(gain_pct, 2),
        xirr_approx=round(xirr_approx, 2),
    )


@router.get("/", response_model=List[schemas.MFHoldingOut])
def list_holdings(
    member_id: Optional[int] = None,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    q = db.query(models.MFHolding).filter(
        models.MFHolding.family_id == current_user.family_id
    )
    if member_id:
        q = q.filter(models.MFHolding.member_id == member_id)
    holdings = q.all()
    return [_holding_to_out(h) for h in holdings]


@router.post("/", response_model=schemas.MFHoldingOut, status_code=201)
def add_holding(
    payload: schemas.MFHoldingCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == payload.member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    holding = models.MFHolding(
        family_id=current_user.family_id,
        member_id=payload.member_id,
        fund_name=payload.fund_name,
        category=payload.category,
        folio_number=payload.folio_number,
        units=payload.units,
        nav=payload.nav,
        invested_value=payload.invested_value,
        current_value=payload.current_value,
        isin=payload.isin,
    )
    db.add(holding)
    db.commit()
    db.refresh(holding)
    return _holding_to_out(holding)


@router.delete("/{holding_id}", status_code=204)
def delete_holding(
    holding_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    holding = db.query(models.MFHolding).filter(
        models.MFHolding.id == holding_id,
        models.MFHolding.family_id == current_user.family_id,
    ).first()
    if not holding:
        raise HTTPException(status_code=404, detail="Holding not found")
    db.delete(holding)
    db.commit()


@router.post("/upload-cas")
async def upload_cas(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    member_id: int = Form(...),
    pdf_password: Optional[str] = Form(None),
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Upload a CAS PDF (CAMS or KFintech) or CSV.
    Parses all fund holdings and saves to the database.
    Returns portfolio totals so the frontend can build a rich AI prompt.
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="No file provided")

    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    content = await file.read()
    filename = file.filename.lower()
    parsed_folios = []

    if filename.endswith(".pdf"):
        parsed_folios = _parse_cas_pdf(content, pdf_password)
    elif filename.endswith((".csv", ".txt")):
        parsed_folios = _parse_cas_csv(content.decode("utf-8", errors="ignore"))
    else:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Please upload a PDF or CSV."
        )

    if not parsed_folios:
        raise HTTPException(
            status_code=422,
            detail=(
                "No holdings could be parsed from this PDF. "
                "Supported formats: CAMS CAS, KFintech CAS, MFCentral CAS. "
                "Make sure the PDF is not password-protected and contains fund holdings. "
                "If the file is encrypted, decrypt it first using your PAN as password."
            )
        )

    # ── Deduplicate within the same CAS (e.g., if CAS repeats the same folio) ──
    unique_folios = {}
    for f in parsed_folios:
        isin = f.get("isin")
        folio = f.get("folio_number", "")
        name = f.get("fund_name", "Unknown Fund")
        key = (isin, folio) if isin else (name, folio)
        # Last occurrence within the same file usually contains the final balance
        unique_folios[key] = f
    parsed_folios = list(unique_folios.values())

    inserted_names: list[str] = []
    updated_names:  list[str] = []
    
    # ── Strict Duplicate CAS Detection ───────────────────────────────────
    # We define a "duplicate CAS" as one where every parsed folio has identical
    # units, NAV (if applicable), and values as what's currently in the DB.
    is_duplicate_cas = True
    active_folios_in_pdf = [f for f in parsed_folios if f.get("current_value", 0) > 0]
    
    if not active_folios_in_pdf:
        is_duplicate_cas = False # Can't be a duplicate if nothing is active
        
    for folio_data in active_folios_in_pdf:
        isin         = folio_data.get("isin") or None
        folio_number = folio_data.get("folio_number", "")
        fund_name    = folio_data.get("fund_name", "Unknown Fund")
        
        base_q = db.query(models.MFHolding).filter(
            models.MFHolding.member_id == member_id,
            models.MFHolding.family_id == current_user.family_id,
        )
        if isin:
            existing = base_q.filter(
                models.MFHolding.isin         == isin,
                models.MFHolding.folio_number == folio_number,
            ).first()
        else:
            existing = base_q.filter(
                models.MFHolding.fund_name    == fund_name,
                models.MFHolding.folio_number == folio_number,
            ).first()
            
        if not existing:
            # If even one holding is new, this is not a duplicate CAS
            is_duplicate_cas = False
            break
            
        # Check if the values have changed
        if (existing.units != folio_data.get("units", 0.0) or 
            existing.invested_value != folio_data.get("invested_value", 0.0) or
            existing.current_value != folio_data.get("current_value", 0.0)):
            is_duplicate_cas = False
            break

    if is_duplicate_cas:
        raise HTTPException(
            status_code=409, # Conflict status code
            detail="This folio/CAS has already been imported."
        )

    for folio_data in parsed_folios:
        # Skip fully-redeemed (zero balance) folios
        if folio_data.get("current_value", 0) <= 0:
            continue

        isin         = folio_data.get("isin") or None
        folio_number = folio_data.get("folio_number", "")
        fund_name    = folio_data.get("fund_name", "Unknown Fund")

        # ── Duplicate detection for individual records ─
        base_q = db.query(models.MFHolding).filter(
            models.MFHolding.member_id == member_id,
            models.MFHolding.family_id == current_user.family_id,
        )
        if isin:
            existing = base_q.filter(
                models.MFHolding.isin         == isin,
                models.MFHolding.folio_number == folio_number,
            ).first()
        else:
            existing = base_q.filter(
                models.MFHolding.fund_name    == fund_name,
                models.MFHolding.folio_number == folio_number,
            ).first()

        if existing:
            # ── UPDATE existing record (folio_number is never changed) ───────
            existing.units          = folio_data.get("units", 0.0)
            existing.nav            = folio_data.get("nav", 0.0)
            existing.invested_value = folio_data.get("invested_value", 0.0)
            existing.current_value  = folio_data.get("current_value", 0.0)
            existing.category       = folio_data.get("category", existing.category)
            updated_names.append(fund_name)
        else:
            # ── INSERT new record ────────────────────────────────────────────
            holding = models.MFHolding(
                family_id=current_user.family_id,
                member_id=member_id,
                fund_name=fund_name,
                category=folio_data.get("category", "Equity"),
                folio_number=folio_number,
                units=folio_data.get("units", 0.0),
                nav=folio_data.get("nav", 0.0),
                invested_value=folio_data.get("invested_value", 0.0),
                current_value=folio_data.get("current_value", 0.0),
                isin=isin,
            )
            db.add(holding)
            inserted_names.append(fund_name)
        
        # Flush after each operation so the next loop's .first() query will
        # find newly inserted records instead of attempting a duplicate insert.
        db.flush()

    db.commit()

    active = [f for f in parsed_folios if f.get("current_value", 0) > 0]
    total_invested = sum(f.get("invested_value", 0) for f in active)
    total_current  = sum(f.get("current_value", 0) for f in active)
    all_names = inserted_names + updated_names

    # Auto-generate Part A portfolio insights in background (non-blocking)
    background_tasks.add_task(_generate_insights_background, member_id, current_user.family_id)

    return {
        "message": (
            f"CAS imported for {member.name}. "
            f"{len(inserted_names)} new, {len(updated_names)} updated."
        ),
        "folios_imported": len(all_names),
        "folios_inserted": len(inserted_names),
        "folios_updated":  len(updated_names),
        "member": member.name,
        "funds": all_names,
        "total_invested": round(total_invested, 2),
        "total_current":  round(total_current, 2),
        "gain":           round(total_current - total_invested, 2),
    }

@router.post("/insights/generate")
async def generate_insight(
    payload: schemas.MemberIdRequest,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Generate an AI portfolio insight for a specific member's existing holdings.
    """
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == payload.member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    holdings = db.query(models.MFHolding).filter(
        models.MFHolding.member_id == payload.member_id,
        models.MFHolding.family_id == current_user.family_id,
    ).all()

    if not holdings:
        raise HTTPException(status_code=400, detail="No holdings found for this member.")

    active_holdings = [h for h in holdings if h.current_value > 0]
    if not active_holdings:
        raise HTTPException(status_code=400, detail="No active holdings found (all balances are 0).")

    total_invested = sum(h.invested_value for h in active_holdings)
    total_current  = sum(h.current_value for h in active_holdings)
    fund_names = [h.fund_name for h in active_holdings]

    ai_insight: Optional[str] = None
    try:
        import anthropic as _anthropic
        _client = _anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))
        fund_list = ", ".join(fund_names[:15]) # send up to 15 names for context
        _prompt = (
            f"Generate portfolio insight for {member.name}. "
            f"Total Folios: {len(active_holdings)}. "
            f"Invested: ₹{total_invested:,.0f}, Current: ₹{total_current:,.0f}. "
            f"Funds include: {fund_list}. "
            f"In 3-4 sentences give 2 clear insights on diversification or overlap."
        )
        _msg = _client.messages.create(
            model="claude-opus-4-5",
            max_tokens=800,
            messages=[{"role": "user", "content": _prompt}],
        )
        ai_insight = _msg.content[0].text
        
        # Save to DB
        insight_record = models.PortfolioInsight(
            family_id=current_user.family_id,
            member_id=payload.member_id,
            content=ai_insight,
        )
        db.add(insight_record)
        db.commit()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"AI Insight generation failed: {str(e)}")

    return {
        "insight": ai_insight,
        "message": "Insight generated successfully."
    }


@router.get("/insights/latest")
def get_latest_insight(
    member_id: Optional[int] = None,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """Return the most recent AI portfolio insight saved for a member (or the family)."""
    q = db.query(models.PortfolioInsight).filter(
        models.PortfolioInsight.family_id == current_user.family_id
    )
    if member_id:
        q = q.filter(models.PortfolioInsight.member_id == member_id)
    insight = q.order_by(models.PortfolioInsight.created_at.desc()).first()
    if not insight:
        return {"content": None, "created_at": None}
    return {
        "content":    insight.content,
        "created_at": insight.created_at.isoformat() if insight.created_at else None,
    }


# =============================================================================
# FIXED CAS PDF PARSER
# Verified against real CAMS/KFintech CAS PDF (Version V3.4)
#
# BUG 1 (old code): NAV regex used "Rs." — CAS always uses "INR". Never matched.
# BUG 2 (old code): Looked for "Units: xxx" / "Cost: Rs.xxx" — don't exist in CAS.
#                   Real line: "Closing Unit Balance: 587.741  Total Cost Value: 60,650.67"
# BUG 3 (old code): Fund name detection scanned for lines with word "Fund".
#                   Real names are in scheme-code headers:
#                   "128MCGPG-Axis Mid Cap Fund - Regular Growth - ISIN: INF846K01859"
# BUG 4 (frontend): AI prompt only passed file.name — AI had zero real data.
# =============================================================================

def _parse_cas_pdf(content: bytes, pdf_password: Optional[str] = None) -> list:
    try:
        import pdfplumber
    except ImportError:
        raise HTTPException(
            status_code=500,
            detail="pdfplumber not installed. Run: pip install pdfplumber"
        )
    try:
        # ── Try pikepdf to check / unlock encrypted PDF ──────────────────────
        try:
            import pikepdf
            pdf_obj = pikepdf.open(io.BytesIO(content), password=pdf_password or "")
            # Re-serialise the unlocked PDF to bytes so pdfplumber can read it
            unlocked_buf = io.BytesIO()
            pdf_obj.save(unlocked_buf)
            unlocked_buf.seek(0)
            content = unlocked_buf.read()
        except Exception as pikepdf_exc:
            err_msg = str(pikepdf_exc).lower()
            if "password" in err_msg or "encrypted" in err_msg or "pikepdf.models" in err_msg.lower():
                # PDF is encrypted — signal frontend to ask for password
                raise HTTPException(
                    status_code=400,
                    detail="PDF_PASSWORD_REQUIRED"
                )
            # Otherwise pikepdf failed for another reason — continue without unlock

        # ── Extract text with pdfplumber ─────────────────────────────────────
        with pdfplumber.open(io.BytesIO(content)) as pdf:
            full_text = "\n".join(page.extract_text() or "" for page in pdf.pages)
        return _extract_folios_from_cas_text(full_text)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"PDF parse error: {str(e)}")


def _parse_cas_csv(text: str) -> list:
    try:
        import csv
        reader = csv.DictReader(io.StringIO(text))
        folios = []
        for row in reader:
            fund_name = row.get("Fund Name") or row.get("Scheme Name") or ""
            if not fund_name:
                continue
            folios.append({
                "fund_name":      fund_name.strip(),
                "folio_number":   (row.get("Folio") or row.get("Folio No") or "").strip(),
                "units":          _safe_float(row.get("Units") or row.get("Balance Units")),
                "nav":            _safe_float(row.get("NAV") or row.get("Current NAV")),
                "invested_value": _safe_float(row.get("Invested") or row.get("Cost Value")),
                "current_value":  _safe_float(row.get("Current Value") or row.get("Market Value")),
                "isin":           (row.get("ISIN") or "").strip() or None,
                "category":       _infer_category(fund_name.strip()),
            })
        return folios
    except Exception:
        return []


def _extract_folios_from_cas_text(text: str) -> list:
    """
    Robust CAS parser for CAMS / KFintech / MFCentral PDFs.
    Uses scheme-aware commit logic to handle multi-line data points.
    """
    # Pattern 1: Scheme and ISIN
    isin_pat = re.compile(r"ISIN:\s*([A-Z]{2}[A-Z0-9]{10})", re.I)
    
    # Pattern 2: Folio number
    folio_pat = re.compile(r"(?:Folio\s*No|Folio)[:\s]+([0-9/ ]+)", re.I)
    
    # Pattern 3 & 4: Units and Cost (Handles both decimal and integer, optional currency)
    units_pat = re.compile(r"Closing\s+Unit\s+Balance[:\s]+([\d,]+(?:\.\d+)?)", re.I)
    cost_pat  = re.compile(r"(?:Total\s+Cost\s+Value|Cost\s+Value|Purchase\s+Cost|Cost|Amount)[:\s]+(?:(?:INR|Rs\.?)\s*)?([\d,]+(?:\.\d+)?)", re.I)
    
    # Pattern 5 & 6: NAV and Market Value
    nav_pat = re.compile(r"NAV\s*(?:on\s+[^:]+)?[:\s]+(?:(?:INR|Rs\.?)\s*)?([\d,]+(?:\.\d+)?)", re.I)
    mv_pat  = re.compile(r"(?:Market\s+Value|Current\s+Value|Valuation)[:\s]+(?:(?:INR|Rs\.?)\s*)?([\d,]+(?:\.\d+)?)", re.I)
    
    folios = []
    lines = text.split("\n")
    
    curr = {
        "fund_name": None, "isin": None, "folio_number": None,
        "units": 0.0, "nav": 0.0, "invested_value": 0.0, "current_value": 0.0
    }

    def commit_current():
        if curr["fund_name"] and curr["units"] > 0:
            # Logic check: calculate current value if only units/nav exist
            if curr["current_value"] == 0 and curr["nav"] > 0:
                curr["current_value"] = round(curr["units"] * curr["nav"], 2)
            
            folios.append({
                "fund_name": curr["fund_name"],
                "isin": curr["isin"],
                "folio_number": curr["folio_number"] or "",
                "units": curr["units"],
                "nav": curr["nav"],
                "invested_value": curr["invested_value"],
                "current_value": curr["current_value"],
                "category": _infer_category(curr["fund_name"]),
            })
            # Partial reset: Keep identifiers
            curr["units"] = 0.0
            curr["nav"] = 0.0
            curr["invested_value"] = 0.0
            curr["current_value"] = 0.0

    for raw_line in lines:
        line = raw_line.strip()
        if not line: continue

        # New Scheme Detection
        im = isin_pat.search(line)
        if im:
            if curr["fund_name"] and curr["units"] > 0:
                commit_current()
            name_part = re.split(r"ISIN:", line, flags=re.I)[0].strip()
            name_part = re.sub(r"^[A-Z0-9]{3,15}-", "", name_part).strip()
            name_part = re.sub(r"\s*-\s*$", "", name_part).strip()
            if len(name_part) > 10:
                curr["fund_name"] = name_part
            curr["isin"] = im.group(1).strip()

        fm = folio_pat.search(line)
        if fm: curr["folio_number"] = fm.group(1).strip()

        um = units_pat.search(line)
        if um: curr["units"] = _safe_float(um.group(1))

        cm = cost_pat.search(line)
        if cm: curr["invested_value"] = _safe_float(cm.group(1))

        nm = nav_pat.search(line)
        if nm: curr["nav"] = _safe_float(nm.group(1))

        mm = mv_pat.search(line)
        if mm: curr["current_value"] = _safe_float(mm.group(1))

        # Only commit if we have all key numbers OR if we suspect the block ended
        # (Suspecting block end if we have current_value > 0 and next lines don't look like cost/nav)
        if curr["fund_name"] and curr["units"] > 0 and curr["current_value"] > 0:
             if curr["invested_value"] > 0 or curr["nav"] > 0:
                 # We have most data, but maybe the next line has one extra?
                 # Actually, usually ISIN/Scheme is the best separator.
                 pass 

    commit_current()
    return folios


def _infer_category(fund_name: str) -> str:
    """Infer SEBI MF category from fund name keywords."""
    name = fund_name.lower()
    if "elss" in name or "tax saver" in name:
        return "ELSS"
    if "small cap" in name or "smallcap" in name:
        return "Small Cap"
    if "large & mid" in name or "large and mid" in name or "large mid" in name:
        return "Large & Mid Cap"
    if "mid cap" in name or "midcap" in name:
        return "Mid Cap"
    if "large cap" in name or "largecap" in name:
        return "Large Cap"
    if "multi cap" in name or "multicap" in name:
        return "Multi Cap"
    if "flexi cap" in name or "flexicap" in name:
        return "Flexi Cap"
    if "index" in name or "nifty" in name or "sensex" in name:
        return "Index"
    if "liquid" in name or "overnight" in name:
        return "Liquid"
    if "ultra short" in name or "low duration" in name or "short term" in name:
        return "Debt - Short Term"
    if "digital" in name or "technology" in name:
        return "Sectoral - Technology"
    if "bank" in name:
        return "Sectoral - Banking"
    if "pharma" in name or "health" in name:
        return "Sectoral - Healthcare"
    if "value" in name or "contra" in name:
        return "Value/Contra"
    if "hybrid" in name or "balanced" in name:
        return "Hybrid"
    return "Equity"


def _safe_float(val) -> float:
    if val is None:
        return 0.0
    try:
        return float(str(val).replace(",", "").strip())
    except (ValueError, TypeError):
        return 0.0