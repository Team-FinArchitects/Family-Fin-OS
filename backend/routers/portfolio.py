import io
import re
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from sqlalchemy.orm import Session
from typing import List, Optional
from database import get_db
import models, schemas, auth as auth_utils

router = APIRouter()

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
    file: UploadFile = File(...),
    member_id: int = Form(...),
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
        parsed_folios = _parse_cas_pdf(content)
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
                "No holdings could be parsed. Ensure this is a valid CAMS or KFintech "
                "CAS PDF. Also confirm pdfplumber is installed: pip install pdfplumber"
            )
        )

    created_names = []
    for folio_data in parsed_folios:
        # Skip fully-redeemed (zero balance) folios
        if folio_data.get("current_value", 0) <= 0:
            continue

        holding = models.MFHolding(
            family_id=current_user.family_id,
            member_id=member_id,
            fund_name=folio_data.get("fund_name", "Unknown Fund"),
            category=folio_data.get("category", "Equity"),
            folio_number=folio_data.get("folio_number", ""),
            units=folio_data.get("units", 0.0),
            nav=folio_data.get("nav", 0.0),
            invested_value=folio_data.get("invested_value", 0.0),
            current_value=folio_data.get("current_value", 0.0),
            isin=folio_data.get("isin") or None,
        )
        db.add(holding)
        created_names.append(folio_data.get("fund_name", ""))

    db.commit()

    active = [f for f in parsed_folios if f.get("current_value", 0) > 0]
    total_invested = sum(f.get("invested_value", 0) for f in active)
    total_current  = sum(f.get("current_value", 0) for f in active)

    return {
        "message": f"CAS imported. {len(created_names)} folios added for {member.name}.",
        "folios_imported": len(created_names),
        "member": member.name,
        "funds": created_names,
        # These three fields are NEW — used by frontend for the AI prompt
        "total_invested": round(total_invested, 2),
        "total_current":  round(total_current, 2),
        "gain":           round(total_current - total_invested, 2),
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

def _parse_cas_pdf(content: bytes) -> list:
    try:
        import pdfplumber
    except ImportError:
        raise HTTPException(
            status_code=500,
            detail="pdfplumber not installed. Run: pip install pdfplumber"
        )
    try:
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
    Parse CAS text extracted from a real CAMS/KFintech PDF.

    Actual PDF structure per folio (verified line by line):

        128MCGPG-Axis Mid Cap Fund - Regular Growth - ISIN: INF846K01859(Advisor: ARN-0155)
        Folio No: 910124179344 / 0
        SWAPNIL SATISH SHINDE
          Nominee 1: SATISH MANOHAR SHINDE  ...
          Opening Unit Balance: 0.000
        23-Jun-2022  Purchase  4,999.75  84.828  58.94  84.828
        ...more transaction rows...
        Closing Unit Balance: 587.741    Total Cost Value: 60,650.67
        NAV on 18-Feb-2026: INR 114.19   Market Value on 18-Feb-2026: INR 67,114.14
        Entry Load - NIL  Exit Load: ...
    """

    # --- Pattern 1: Scheme header -------------------------------------------
    # Matches "128MCGPG-Axis Mid Cap Fund - Regular Growth - ISIN: INF846K01859"
    # group(1) = fund name text, group(2) = ISIN
    scheme_pat = re.compile(
        r"^[A-Z0-9]{4,12}-(.+?)\s*-\s*ISIN:\s*(INF[A-Z0-9]+)",
        re.MULTILINE
    )

    # --- Pattern 2: Folio number --------------------------------------------
    # Matches "Folio No: 910124179344 / 0"  or  "Folio No: 12132677"
    folio_pat = re.compile(
        r"Folio\s*No[.:\s]+(\d{5,20})",
        re.IGNORECASE
    )

    # --- Pattern 3: Closing balance line (single line in real CAS) ----------
    # "Closing Unit Balance: 587.741   Total Cost Value: 60,650.67"
    closing_pat = re.compile(
        r"Closing Unit Balance:\s*([\d,]+\.[\d]+)\s+Total Cost Value:\s*([\d,]+\.[\d]+)",
        re.IGNORECASE
    )

    # --- Pattern 4: NAV + Market Value (single line in real CAS) ------------
    # "NAV on 18-Feb-2026: INR 114.19  Market Value on 18-Feb-2026: INR 67,114.14"
    # KEY FIX: "INR" not "Rs." — the old pattern NEVER matched
    nav_mv_pat = re.compile(
        r"NAV on [^:]+:\s*INR\s*([\d,]+\.[\d]+)\s+Market Value on [^:]+:\s*INR\s*([\d,]+\.[\d]+)",
        re.IGNORECASE
    )

    folios = []
    lines = text.split("\n")
    n = len(lines)

    current_fund  = None
    current_isin  = None
    current_folio = None

    i = 0
    while i < n:
        line = lines[i].strip()

        # Detect scheme header → capture fund name + ISIN
        sm = scheme_pat.search(line)
        if sm:
            raw_name = sm.group(1).strip()
            raw_name = re.sub(r"\s*\(formerly[^)]+\)", "", raw_name).strip()
            current_fund = raw_name
            current_isin = sm.group(2).strip()
            i += 1
            continue

        # Detect folio number
        fm = folio_pat.search(line)
        if fm:
            current_folio = fm.group(1).strip()
            i += 1
            continue

        # Detect closing balance → end of this fund's block
        cm = closing_pat.search(line)
        if cm and current_fund:
            closing_units = _safe_float(cm.group(1))
            cost_value    = _safe_float(cm.group(2))

            # Look ahead up to 3 lines for NAV + Market Value
            nav          = 0.0
            market_value = 0.0
            for j in range(i + 1, min(i + 4, n)):
                nv = nav_mv_pat.search(lines[j])
                if nv:
                    nav          = _safe_float(nv.group(1))
                    market_value = _safe_float(nv.group(2))
                    break

            folios.append({
                "fund_name":      current_fund,
                "isin":           current_isin,
                "folio_number":   current_folio or "",
                "units":          closing_units,
                "nav":            nav,
                "invested_value": cost_value,
                "current_value":  market_value,
                "category":       _infer_category(current_fund or ""),
            })

            # Reset for next scheme block.
            # Keep current_folio — one folio number can hold multiple schemes.
            current_fund = None
            current_isin = None
            i += 1
            continue

        i += 1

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