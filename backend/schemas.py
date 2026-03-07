from pydantic import BaseModel, EmailStr, field_validator
from typing import Optional, List
from datetime import datetime
import re


# ─── AUTH ─────────────────────────────────────────────────────────────────────

class RegisterRequest(BaseModel):
    family_name: str
    full_name: str
    email: EmailStr
    password: str

    @field_validator("password")
    @classmethod
    def password_min_length(cls, v):
        if len(v) < 8:
            raise ValueError("Password must be at least 8 characters")
        return v

    @field_validator("family_name")
    @classmethod
    def family_name_required(cls, v):
        if not v.strip():
            raise ValueError("Family name is required")
        return v.strip()


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


# ─── MOBILE OTP AUTH ──────────────────────────────────────────────────────────

class MobileRegisterRequest(BaseModel):
    family_name: str
    full_name: str
    mobile: str

    @field_validator("mobile")
    @classmethod
    def validate_mobile(cls, v):
        mobile = v.strip().replace(" ", "").replace("-", "")
        if not re.match(r"^[6-9]\d{9}$", mobile):
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return mobile

    @field_validator("family_name")
    @classmethod
    def family_name_required(cls, v):
        if not v.strip():
            raise ValueError("Family name is required")
        return v.strip()


class OtpSendRequest(BaseModel):
    mobile: str

    @field_validator("mobile")
    @classmethod
    def validate_mobile(cls, v):
        mobile = v.strip().replace(" ", "").replace("-", "")
        if not re.match(r"^[6-9]\d{9}$", mobile):
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return mobile


class OtpVerifyRequest(BaseModel):
    mobile: str
    otp: str

    @field_validator("mobile")
    @classmethod
    def validate_mobile(cls, v):
        """
        Normalise mobile to a bare 10-digit Indian number.
        Accepts: 9876543210 | +919876543210 | 919876543210
        Rejects anything that doesn't reduce to [6-9]XXXXXXXXX.
        """
        mobile = v.strip().replace(" ", "").replace("-", "")
        # Strip country code if present
        if mobile.startswith("+91") and len(mobile) == 13:
            mobile = mobile[3:]
        elif mobile.startswith("91") and len(mobile) == 12:
            mobile = mobile[2:]
        if not re.match(r"^[6-9]\d{9}$", mobile):
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return mobile

    @field_validator("otp")
    @classmethod
    def validate_otp(cls, v):
        if not re.match(r"^\d{6}$", v.strip()):
            raise ValueError("OTP must be 6 digits")
        return v.strip()


class OtpSendResponse(BaseModel):
    message: str
    dev_otp: Optional[str] = None  # only set when SMS fails (dev/testing fallback)


class CheckMobileRequest(BaseModel):
    mobile: str

    @field_validator("mobile")
    @classmethod
    def validate_mobile(cls, v):
        mobile = v.strip().replace(" ", "").replace("-", "")
        if not re.match(r"^[6-9]\d{9}$", mobile):
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return mobile


class CheckMobileResponse(BaseModel):
    registered: bool
    masked_name: Optional[str] = None  # e.g. "Ne***" — shown on login screen


class ProfileUpdateRequest(BaseModel):
    full_name: Optional[str] = None
    pan: Optional[str] = None
    current_password: Optional[str] = None
    new_password: Optional[str] = None

    @field_validator("pan")
    @classmethod
    def validate_pan(cls, v):
        if v:
            pan = v.strip().upper()
            if not re.match(r"^[A-Z]{5}[0-9]{4}[A-Z]{1}$", pan):
                raise ValueError("Invalid PAN format. Expected: ABCDE1234F")
            return pan
        return v

    @field_validator("new_password")
    @classmethod
    def password_min_length(cls, v):
        if v and len(v) < 8:
            raise ValueError("Password must be at least 8 characters")
        return v


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: "UserOut"


class UserOut(BaseModel):
    id: int
    email: Optional[str]
    mobile: Optional[str]
    full_name: str
    pan: Optional[str]
    family_id: int
    family_name: str

    class Config:
        from_attributes = True


# ─── FAMILY MEMBER ────────────────────────────────────────────────────────────

class MemberCreate(BaseModel):
    name: str
    relation: str = "Self"
    mobile: str
    pan: Optional[str] = None

    @field_validator("mobile")
    @classmethod
    def validate_mobile(cls, v):
        mobile = v.strip().replace(" ", "").replace("-", "")
        if not re.match(r"^[6-9]\d{9}$", mobile):
            raise ValueError("Enter a valid 10-digit Indian mobile number")
        return mobile

    @field_validator("pan")
    @classmethod
    def validate_pan(cls, v):
        if v:
            pan = v.strip().upper()
            if not re.match(r"^[A-Z]{5}[0-9]{4}[A-Z]{1}$", pan):
                raise ValueError("Invalid PAN format")
            return pan
        return v

    @field_validator("name")
    @classmethod
    def name_required(cls, v):
        if not v.strip():
            raise ValueError("Name is required")
        return v.strip()


class MemberOut(BaseModel):
    id: int
    name: str
    relation: str
    pan: Optional[str]
    mobile: Optional[str]
    initials: str
    color: str
    family_id: int
    mf_count: int = 0
    policy_count: int = 0

    class Config:
        from_attributes = True


class MemberIdRequest(BaseModel):
    member_id: int


# ─── MF HOLDING ───────────────────────────────────────────────────────────────

class MFHoldingCreate(BaseModel):
    member_id: int
    fund_name: str
    category: str = ""
    folio_number: str = ""
    units: float = 0.0
    nav: float = 0.0
    invested_value: float = 0.0
    current_value: float = 0.0
    isin: Optional[str] = None


class MFHoldingOut(BaseModel):
    id: int
    member_id: int
    member_name: str
    member_color: str
    fund_name: str
    category: str
    folio_number: str
    units: float
    nav: float
    invested_value: float
    current_value: float
    gain: float
    gain_pct: float
    xirr_approx: float

    class Config:
        from_attributes = True


# ─── INSURANCE POLICY ─────────────────────────────────────────────────────────

class PolicyCreate(BaseModel):
    member_id: int
    name: str
    policy_type: str = "Term Life"
    insurer: str = ""
    policy_number: Optional[str] = None
    sum_assured: float = 0.0
    annual_premium: float = 0.0
    premium_due_date: Optional[str] = None

    @field_validator("name")
    @classmethod
    def name_required(cls, v):
        if not v.strip():
            raise ValueError("Policy name is required")
        return v.strip()


class PolicyOut(BaseModel):
    id: int
    member_id: int
    member_name: str
    member_color: str
    name: str
    policy_type: str
    insurer: str
    policy_number: Optional[str]
    sum_assured: float
    annual_premium: float
    premium_due_date: Optional[str]
    status: str

    class Config:
        from_attributes = True


# ─── ASSET / LIABILITY ────────────────────────────────────────────────────────

class AssetCreate(BaseModel):
    member_id: Optional[int] = None
    name: str
    category: str = "Others"
    asset_type: Optional[str] = None
    value: float = 0.0
    source: str = "Manual"
    is_family_wide: bool = False
    notes: Optional[str] = None

    @field_validator("name")
    @classmethod
    def name_required(cls, v):
        if not v.strip():
            raise ValueError("Asset name is required")
        return v.strip()


class AssetOut(BaseModel):
    id: int
    member_id: Optional[int]
    member_name: Optional[str]
    name: str
    category: str
    asset_type: Optional[str]
    value: float
    source: str
    is_family_wide: bool
    icon: str

    class Config:
        from_attributes = True


class LiabilityCreate(BaseModel):
    member_id: int
    name: str
    category: str = "Others"
    liability_type: Optional[str] = None
    value: float = 0.0
    source: str = "Manual"
    notes: Optional[str] = None


class LiabilityOut(BaseModel):
    id: int
    member_id: int
    member_name: str
    name: str
    category: str
    liability_type: Optional[str]
    value: float
    source: str
    icon: str

    class Config:
        from_attributes = True


class AssetUpdate(BaseModel):
    value: float


# ─── NET WORTH SUMMARY ────────────────────────────────────────────────────────

class NetWorthSummary(BaseModel):
    total_assets: float
    total_liabilities: float
    net_worth: float
    assets: List[AssetOut]
    liabilities: List[LiabilityOut]
    allocation: List[dict]


# ─── DASHBOARD ────────────────────────────────────────────────────────────────

class DashboardStats(BaseModel):
    net_worth: float
    mf_current: float
    mf_invested: float
    mf_gain: float
    total_folios: int
    term_cover: float
    health_cover: float
    policy_count: int
    tax_saving_available: float
    alerts: List[dict]


# ─── SHARE LINK ───────────────────────────────────────────────────────────────

class ShareLinkCreate(BaseModel):
    permissions: List[str]


class ShareLinkOut(BaseModel):
    token: str
    url: str
    permissions: List[str]
    expires_at: str


# ─── AI ───────────────────────────────────────────────────────────────────────

class AIPromptRequest(BaseModel):
    prompt: str
    context: Optional[str] = None


# ─── INTEGRATIONS ─────────────────────────────────────────────────────────────

class IntegrationConnectRequest(BaseModel):
    member_id: int
    integration_name: str

