"""
Financial Data Aggregation Router

Integrations:
  1. Finvu (RBI AA Framework) — bank accounts, FDs, RDs
     Register at https://finvu.in → get FINVU_CLIENT_API_KEY
     Env: FINVU_CLIENT_API_KEY, FINVU_BASE_URL

  2. MF Central (AMFI) — mutual fund folios via CAS
     Register at https://www.mfcentral.com → API partner
     Env: MFCENTRAL_API_KEY

  3. CIBIL (TransUnion) — credit score, loans, liabilities
     Register at https://www.cibil.com → B2B API
     Env: CIBIL_MEMBER_ID, CIBIL_SECRET_KEY
"""
import os
import urllib.parse
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session
from database import get_db
import models, auth as auth_utils
from pydantic import BaseModel
from typing import Optional, List

router = APIRouter()

# ─── Config (set these in .env) ───────────────────────────────────────────────
APP_URL = os.getenv("APP_URL", "http://localhost")

# Finvu AA
FINVU_BASE_URL       = os.getenv("FINVU_BASE_URL", "https://webvwap.finvu.in")
FINVU_CLIENT_API_KEY = os.getenv("FINVU_CLIENT_API_KEY", "")

# MF Central
MFCENTRAL_BASE_URL = "https://www.mfcentral.com"
MFCENTRAL_API_KEY  = os.getenv("MFCENTRAL_API_KEY", "")

# CIBIL
CIBIL_BASE_URL    = "https://www.cibil.com"
CIBIL_MEMBER_ID   = os.getenv("CIBIL_MEMBER_ID", "")
CIBIL_SECRET_KEY  = os.getenv("CIBIL_SECRET_KEY", "")


# ─── Schemas ──────────────────────────────────────────────────────────────────
class RedirectUrlResponse(BaseModel):
    url: str
    provider: str
    configured: bool   # False = credentials not set, URL is placeholder


# ─── Finvu Account Aggregator ─────────────────────────────────────────────────

@router.get("/aa/redirect-url", response_model=RedirectUrlResponse)
def get_aa_redirect_url(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
):
    """
    Build the Finvu AA redirect URL for the given family member.

    Finvu flow:
      1. This endpoint returns a URL to Finvu's consent webview.
      2. Frontend opens that URL (same tab or popup).
      3. User selects banks, approves consent on Finvu.
      4. Finvu redirects to our /aa/callback with consent params.
      5. We process and redirect user back to the app with connected state.

    Required env vars:
      FINVU_CLIENT_API_KEY  — from your Finvu FIU dashboard
      FINVU_BASE_URL        — default: https://webvwap.finvu.in
    """
    callback = f"{APP_URL}/api/aggregator/aa/callback?member_id={member_id}&user_id={current_user.id}"
    encoded_callback = urllib.parse.quote(callback, safe="")

    if not FINVU_CLIENT_API_KEY:
        # Return the URL structure so frontend can show the user what's needed
        return RedirectUrlResponse(
            url="",
            provider="Finvu",
            configured=False,
        )

    # Finvu webview URL — user selects & consents to share bank accounts
    url = (
        f"{FINVU_BASE_URL}/?"
        f"client_api_key={FINVU_CLIENT_API_KEY}"
        f"&redirect_url={encoded_callback}"
        f"&fi_types=DEPOSIT,RECURRING_DEPOSIT,TERM_DEPOSIT,MUTUAL_FUNDS"
    )
    return RedirectUrlResponse(url=url, provider="Finvu", configured=True)


@router.get("/aa/callback")
def aa_callback(
    member_id: int,
    user_id: Optional[int] = None,
    fi: Optional[str] = None,
    ecreq: Optional[str] = None,
    resdate: Optional[str] = None,
    status: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    Finvu AA callback after user consent.
    Finvu posts encrypted consent data (ecreq) here.
    In production: decrypt ecreq with your FIU private key,
    extract consent handle, then fetch FI data from Finvu API.
    """
    # TODO (production): decrypt ecreq → fetch FI data → save to DB
    # For now: redirect back to the app with connected indicator
    redirect_target = f"/#/networth?aa_connected={member_id}"
    return RedirectResponse(url=redirect_target, status_code=302)


@router.get("/aa/fip-list")
def list_fips(current_user: models.User = Depends(auth_utils.get_current_user)):
    """Supported Financial Information Providers (banks on AA network)."""
    return {
        "fips": [
            {"id": "HDFC", "name": "HDFC Bank"},
            {"id": "ICICI", "name": "ICICI Bank"},
            {"id": "SBI", "name": "State Bank of India"},
            {"id": "AXIS", "name": "Axis Bank"},
            {"id": "KOTAK", "name": "Kotak Mahindra Bank"},
            {"id": "INDUSIND", "name": "IndusInd Bank"},
            {"id": "BOB", "name": "Bank of Baroda"},
            {"id": "PNB", "name": "Punjab National Bank"},
            {"id": "CANARA", "name": "Canara Bank"},
            {"id": "IDFC", "name": "IDFC FIRST Bank"},
        ]
    }


# ─── MF Central ───────────────────────────────────────────────────────────────

@router.get("/mfcentral/redirect-url", response_model=RedirectUrlResponse)
def get_mfcentral_redirect_url(
    member_id: int,
    pan: str,
    current_user: models.User = Depends(auth_utils.get_current_user),
):
    """
    Build the MF Central redirect URL for fetching mutual fund folios.

    MF Central flow:
      1. User enters PAN on our app.
      2. We redirect user to MF Central with PAN pre-filled.
      3. MF Central sends OTP to user's CAMS/KFintech registered mobile.
      4. User verifies OTP on MF Central and authorizes CAS share.
      5. MF Central redirects to our callback with authorization token.
      6. We fetch folios using the token via MF Central API.

    Required env vars:
      MFCENTRAL_API_KEY  — from your MF Central API partner account
    """
    callback = f"{APP_URL}/api/aggregator/mfcentral/callback?member_id={member_id}&user_id={current_user.id}"
    encoded_callback = urllib.parse.quote(callback, safe="")

    if not MFCENTRAL_API_KEY:
        return RedirectUrlResponse(
            url=f"{MFCENTRAL_BASE_URL}/services/cas",
            provider="MF Central",
            configured=False,
        )

    url = (
        f"{MFCENTRAL_BASE_URL}/services/cas?"
        f"api_key={MFCENTRAL_API_KEY}"
        f"&pan={pan.upper()}"
        f"&redirect_url={encoded_callback}"
    )
    return RedirectUrlResponse(url=url, provider="MF Central", configured=True)


@router.get("/mfcentral/callback")
def mfcentral_callback(
    member_id: int,
    user_id: Optional[int] = None,
    token: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    MF Central callback after user authorizes CAS access.
    In production: use `token` to fetch folios from MF Central API,
    then save them as portfolio holdings in the DB.
    """
    # TODO (production): call MF Central API with token → save folios to DB
    redirect_target = f"/#/networth?mfc_connected={member_id}"
    return RedirectResponse(url=redirect_target, status_code=302)


# ─── CIBIL ────────────────────────────────────────────────────────────────────

@router.get("/cibil/redirect-url", response_model=RedirectUrlResponse)
def get_cibil_redirect_url(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
):
    """
    Build the CIBIL redirect URL for fetching credit score and loan liabilities.

    CIBIL flow (B2B API):
      1. We redirect user to CIBIL with member context.
      2. User authenticates on CIBIL portal.
      3. CIBIL redirects to our callback with credit report data.
      4. We parse loans, credit cards, credit score and save as liabilities.

    Required env vars:
      CIBIL_MEMBER_ID   — your CIBIL member ID (B2B partnership)
      CIBIL_SECRET_KEY  — your CIBIL API secret key
    """
    callback = f"{APP_URL}/api/aggregator/cibil/callback?member_id={member_id}&user_id={current_user.id}"
    encoded_callback = urllib.parse.quote(callback, safe="")

    if not CIBIL_MEMBER_ID:
        # Without B2B credentials, send to consumer CIBIL portal
        return RedirectUrlResponse(
            url=f"{CIBIL_BASE_URL}/credit-report",
            provider="CIBIL",
            configured=False,
        )

    url = (
        f"{CIBIL_BASE_URL}/api/redirect?"
        f"member_id={CIBIL_MEMBER_ID}"
        f"&redirect_url={encoded_callback}"
        f"&product=CONSUMER_CREDIT_REPORT"
    )
    return RedirectUrlResponse(url=url, provider="CIBIL", configured=True)


@router.get("/cibil/callback")
def cibil_callback(
    member_id: int,
    user_id: Optional[int] = None,
    report_id: Optional[str] = None,
    db: Session = Depends(get_db),
):
    """
    CIBIL callback after user authenticates.
    In production: fetch credit report using report_id → parse loans,
    credit cards, credit score → save as liabilities in DB.
    """
    # TODO (production): fetch report → save liabilities to DB
    redirect_target = f"/#/networth?cibil_connected={member_id}"
    return RedirectResponse(url=redirect_target, status_code=302)
