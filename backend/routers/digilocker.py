"""
DigiLocker Integration Router
DigiLocker is India's digital document wallet by MeitY (Govt of India).
Used here to fetch insurance policy documents stored in DigiLocker.

OAuth2 Flow:
1. GET /digilocker/auth-url  → returns DigiLocker OAuth URL
2. GET /digilocker/callback  → handles OAuth callback, exchanges code for token
3. GET /digilocker/documents → fetches issued documents (insurance policies, etc.)

Production credentials:
  - Client ID / Secret: Apply at https://partners.digilocker.gov.in
  - Redirect URI: must be registered with DigiLocker
  - Scopes: openid, profile, aadhaar (for document fetch)
"""
import os
import secrets
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from database import get_db
import models, auth as auth_utils
from pydantic import BaseModel
from typing import List, Optional

router = APIRouter()

DIGILOCKER_CLIENT_ID = os.getenv("DIGILOCKER_CLIENT_ID", "dev_client_id")
DIGILOCKER_CLIENT_SECRET = os.getenv("DIGILOCKER_CLIENT_SECRET", "dev_secret")
DIGILOCKER_REDIRECT_URI = os.getenv("DIGILOCKER_REDIRECT_URI", "http://localhost:5173/digilocker/callback")
DIGILOCKER_AUTH_ENDPOINT = "https://api.digitallocker.gov.in/public/oauth2/1/authorize"
DIGILOCKER_TOKEN_ENDPOINT = "https://api.digitallocker.gov.in/public/oauth2/1/token"
DIGILOCKER_DOCUMENTS_ENDPOINT = "https://api.digitallocker.gov.in/public/oauth2/1/xml/files/issued"


# ─── Schemas ──────────────────────────────────────────────────────────────────

class DigiLockerAuthUrlResponse(BaseModel):
    auth_url: str
    state: str
    message: str


class DigiLockerDocument(BaseModel):
    doc_type: str
    doc_name: str
    issuer: str
    issue_date: Optional[str] = None
    policy_number: Optional[str] = None
    sum_assured: Optional[float] = None
    annual_premium: Optional[float] = None
    policy_holder: Optional[str] = None
    raw_uri: Optional[str] = None


class DigiLockerDocumentsResponse(BaseModel):
    status: str
    documents: List[DigiLockerDocument]
    insurance_policies: List[dict]
    message: str


# ─── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/auth-url", response_model=DigiLockerAuthUrlResponse)
def get_digilocker_auth_url(
    current_user: models.User = Depends(auth_utils.get_current_user),
):
    """
    Generate DigiLocker OAuth2 authorization URL.
    User is redirected here to log in with DigiLocker and grant consent.
    """
    state = secrets.token_urlsafe(16)
    scope = "openid"

    auth_url = (
        f"{DIGILOCKER_AUTH_ENDPOINT}"
        f"?response_type=code"
        f"&client_id={DIGILOCKER_CLIENT_ID}"
        f"&redirect_uri={DIGILOCKER_REDIRECT_URI}"
        f"&state={state}"
        f"&scope={scope}"
    )

    return DigiLockerAuthUrlResponse(
        auth_url=auth_url,
        state=state,
        message="Redirect user to DigiLocker for consent.",
    )


@router.get("/callback")
def digilocker_callback(
    code: str = Query(...),
    state: str = Query(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(auth_utils.get_current_user),
):
    """
    Handle DigiLocker OAuth callback after user grants consent.
    In production: exchange `code` for access_token using DigiLocker token endpoint.
    """
    # In production:
    # response = requests.post(DIGILOCKER_TOKEN_ENDPOINT, data={
    #     "code": code, "grant_type": "authorization_code",
    #     "client_id": DIGILOCKER_CLIENT_ID, "client_secret": DIGILOCKER_CLIENT_SECRET,
    #     "redirect_uri": DIGILOCKER_REDIRECT_URI,
    # })
    # access_token = response.json()["access_token"]
    # Store access_token securely for user

    return {
        "status": "success",
        "message": "DigiLocker connected successfully. You can now fetch your documents.",
        "mock_token": f"DL_TOKEN_{code[:8].upper()}",
    }


@router.get("/documents", response_model=DigiLockerDocumentsResponse)
def fetch_digilocker_documents(
    member_id: Optional[int] = None,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    """
    Fetch insurance and investment documents from DigiLocker.
    In production: call DigiLocker issued documents API with user's access_token.
    Returns insurance policies that can be auto-imported.
    """
    # Simulated DigiLocker documents (insurance policies)
    documents = [
        DigiLockerDocument(
            doc_type="INSPLC",
            doc_name="LIC Policy Certificate",
            issuer="Life Insurance Corporation of India",
            issue_date="2021-04-01",
            policy_number="LIC123456789",
            sum_assured=5000000,
            annual_premium=18200,
            policy_holder="Suresh Sharma",
        ),
        DigiLockerDocument(
            doc_type="INSPLC",
            doc_name="Star Health Family Floater Policy",
            issuer="Star Health and Allied Insurance",
            issue_date="2023-06-15",
            policy_number="SH-HEALTH-2023-77",
            sum_assured=1000000,
            annual_premium=28500,
            policy_holder="Suresh Sharma",
        ),
        DigiLockerDocument(
            doc_type="INSPLC",
            doc_name="HDFC Life Click 2 Protect",
            issuer="HDFC Life Insurance",
            issue_date="2020-03-12",
            policy_number="HDFC-LIFE-2020-9912",
            sum_assured=10000000,
            annual_premium=24500,
            policy_holder="Suresh Sharma",
        ),
    ]

    insurance_policies = [
        {
            "name": doc.doc_name,
            "policy_type": "Health" if "Health" in doc.issuer else "Term Life",
            "insurer": doc.issuer,
            "policy_number": doc.policy_number,
            "sum_assured": doc.sum_assured,
            "annual_premium": doc.annual_premium,
            "source": "DigiLocker",
        }
        for doc in documents
    ]

    return DigiLockerDocumentsResponse(
        status="success",
        documents=documents,
        insurance_policies=insurance_policies,
        message=f"Found {len(documents)} insurance documents in DigiLocker.",
    )
