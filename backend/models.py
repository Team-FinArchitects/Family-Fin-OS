from sqlalchemy import (
    Column, Integer, String, Float, Boolean, DateTime, Text,
    ForeignKey, Enum, JSON, UniqueConstraint, CheckConstraint
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base
import enum


# ─── OTP VERIFICATION ─────────────────────────────────────────────────────────
# Replaces the old in-memory _otp_store dict in routers/auth.py.
# One row per mobile number. Upserted on every OTP send.
#
# Columns:
#   mobile           – unique 10-digit Indian mobile (index)
#   otp_hash         – SHA-256(SECRET_KEY:OTP) — never store plain OTP
#   expires_at       – UTC expiry (5 minutes from creation)
#   failed_attempts  – wrong guesses against the current OTP
#   request_count    – OTPs sent inside the current rate-limit window
#   window_start     – start of the current rate-limit window (UTC)
#   pending_data     – JSON {full_name, family_name} for new-user registration
#                      NULL for existing users


class PolicyType(str, enum.Enum):
    TERM_LIFE = "Term Life"
    HEALTH = "Health"
    ULIP = "ULIP"
    ENDOWMENT = "Endowment"
    VEHICLE = "Vehicle"
    TRAVEL = "Travel"


class AssetCategory(str, enum.Enum):
    MUTUAL_FUNDS = "Mutual Funds"
    STOCKS = "Stocks"
    FD_BONDS = "FD / Bonds"
    SAVINGS = "Savings Account"
    GOLD = "Gold"
    PROPERTY = "Property"
    EPF_NPS = "EPF / NPS"
    OTHERS = "Others"


class MemberRelation(str, enum.Enum):
    SELF = "Self"
    SPOUSE = "Spouse"
    CHILD = "Child"
    PARENT = "Parent"
    SIBLING = "Sibling"
    OTHER = "Other"


# ─── FAMILY ───────────────────────────────────────────────────────────────────

class Family(Base):
    __tablename__ = "families"

    id          = Column(Integer, primary_key=True, index=True)
    name        = Column(String(200), nullable=False)
    created_at  = Column(DateTime(timezone=True), server_default=func.now())
    updated_at  = Column(DateTime(timezone=True), onupdate=func.now())

    users       = relationship("User", back_populates="family")
    members     = relationship("FamilyMember", back_populates="family")
    share_links = relationship("ShareLink", back_populates="family")


# ─── USER (Login Account) ─────────────────────────────────────────────────────

class User(Base):
    __tablename__ = "users"

    id            = Column(Integer, primary_key=True, index=True)
    family_id     = Column(Integer, ForeignKey("families.id"), nullable=False)
    email         = Column(String(255), unique=True, index=True, nullable=True)
    mobile        = Column(String(15), unique=True, index=True, nullable=True)
    hashed_password = Column(String(255), nullable=True)
    pan           = Column(String(10), nullable=True)
    full_name     = Column(String(200), nullable=False)
    is_admin      = Column(Boolean, default=True)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())

    family        = relationship("Family", back_populates="users")


# ─── FAMILY MEMBER ────────────────────────────────────────────────────────────

class FamilyMember(Base):
    __tablename__ = "family_members"

    id         = Column(Integer, primary_key=True, index=True)
    family_id  = Column(Integer, ForeignKey("families.id"), nullable=False)
    name       = Column(String(200), nullable=False)
    relation   = Column(String(50), default="Self")
    pan        = Column(String(10), nullable=True)
    email      = Column(String(255), nullable=True)   # kept for backward compat
    mobile     = Column(String(15), nullable=True)
    initials   = Column(String(4), nullable=False)
    color      = Column(String(10), default="#2563eb")
    created_at = Column(DateTime(timezone=True), server_default=func.now())

    family     = relationship("Family", back_populates="members")
    mf_folios  = relationship("MFHolding", back_populates="member", cascade="all, delete-orphan")
    policies   = relationship("InsurancePolicy", back_populates="member", cascade="all, delete-orphan")
    assets     = relationship("Asset", back_populates="member", cascade="all, delete-orphan")
    liabilities = relationship("Liability", back_populates="member", cascade="all, delete-orphan")


# ─── MF HOLDING ───────────────────────────────────────────────────────────────

class MFHolding(Base):
    __tablename__ = "mf_holdings"
    # Prevent duplicate folios when the same CAS is re-uploaded.
    # isin uniquely identifies a scheme; folio_number scopes it to an account.
    # NULL isin values are excluded from this constraint (NULL != NULL in SQL),
    # so application-level upsert logic handles that edge case.
    __table_args__ = (
        UniqueConstraint("member_id", "folio_number", "isin", name="uq_mf_holding"),
    )

    id             = Column(Integer, primary_key=True, index=True)
    member_id      = Column(Integer, ForeignKey("family_members.id"), nullable=False)
    family_id      = Column(Integer, ForeignKey("families.id"), nullable=False)
    fund_name      = Column(String(300), nullable=False)
    category       = Column(String(100), default="")
    folio_number   = Column(String(50), default="")
    units          = Column(Float, default=0.0)
    nav            = Column(Float, default=0.0)
    invested_value = Column(Float, default=0.0)
    current_value  = Column(Float, default=0.0)
    purchase_date  = Column(DateTime(timezone=True), nullable=True)
    isin           = Column(String(20), nullable=True)
    created_at     = Column(DateTime(timezone=True), server_default=func.now())
    updated_at     = Column(DateTime(timezone=True), onupdate=func.now())

    member         = relationship("FamilyMember", back_populates="mf_folios")


# ─── PORTFOLIO INSIGHT ────────────────────────────────────────────────────────
# Persisted AI analysis generated after each CAS upload.
# One row per upload; the frontend fetches the latest row for the selected member.

class PortfolioInsight(Base):
    __tablename__ = "portfolio_insights"

    id         = Column(Integer, primary_key=True, index=True)
    family_id  = Column(Integer, ForeignKey("families.id"), nullable=False)
    member_id  = Column(Integer, ForeignKey("family_members.id"), nullable=True)
    content    = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


# ─── INSURANCE POLICY ─────────────────────────────────────────────────────────

class InsurancePolicy(Base):
    __tablename__ = "insurance_policies"

    id           = Column(Integer, primary_key=True, index=True)
    member_id    = Column(Integer, ForeignKey("family_members.id"), nullable=False)
    family_id    = Column(Integer, ForeignKey("families.id"), nullable=False)
    name         = Column(String(300), nullable=False)
    policy_type  = Column(String(50), default="Term Life")
    insurer      = Column(String(200), default="")
    policy_number = Column(String(100), nullable=True)
    sum_assured  = Column(Float, default=0.0)
    annual_premium = Column(Float, default=0.0)
    premium_due_date = Column(String(20), nullable=True)
    status       = Column(String(20), default="active")
    created_at   = Column(DateTime(timezone=True), server_default=func.now())

    member       = relationship("FamilyMember", back_populates="policies")


# ─── ASSET ────────────────────────────────────────────────────────────────────

class Asset(Base):
    __tablename__ = "assets"

    id         = Column(Integer, primary_key=True, index=True)
    member_id  = Column(Integer, ForeignKey("family_members.id"), nullable=True)
    family_id  = Column(Integer, ForeignKey("families.id"), nullable=False)
    name       = Column(String(300), nullable=False)
    category   = Column(String(100), default="Others")
    asset_type = Column(String(100), nullable=True)
    value      = Column(Float, default=0.0)
    source     = Column(String(100), default="Manual")
    is_family_wide = Column(Boolean, default=False)
    icon       = Column(String(10), default="💰")
    notes      = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    member     = relationship("FamilyMember", back_populates="assets")


# ─── LIABILITY ────────────────────────────────────────────────────────────────

class Liability(Base):
    __tablename__ = "liabilities"

    id         = Column(Integer, primary_key=True, index=True)
    member_id  = Column(Integer, ForeignKey("family_members.id"), nullable=False)
    family_id  = Column(Integer, ForeignKey("families.id"), nullable=False)
    name       = Column(String(300), nullable=False)
    category   = Column(String(100), default="Others")
    liability_type = Column(String(100), nullable=True)
    value      = Column(Float, default=0.0)
    source     = Column(String(100), default="Manual")
    icon       = Column(String(10), default="💰")
    notes      = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())
    updated_at = Column(DateTime(timezone=True), onupdate=func.now())

    member     = relationship("FamilyMember", back_populates="liabilities")


class OTPVerification(Base):
    __tablename__ = "otp_verifications"

    id              = Column(Integer, primary_key=True, index=True)
    mobile          = Column(String(15), unique=True, nullable=False, index=True)
    otp_hash        = Column(String(255), nullable=True)
    expires_at      = Column(DateTime(timezone=True), nullable=True)
    failed_attempts = Column(Integer, default=0)
    request_count   = Column(Integer, default=0)
    window_start    = Column(DateTime(timezone=True), nullable=True)
    pending_data    = Column(JSON, nullable=True)
    created_at      = Column(DateTime(timezone=True), server_default=func.now())
    updated_at      = Column(DateTime(timezone=True), onupdate=func.now())


# ─── SHARE LINK ───────────────────────────────────────────────────────────────

# ─── MEMBER PORTFOLIO INSIGHT (v2) ───────────────────────────────────────────
# One row per member. Upserted on generate/refresh.
# insight_json stores structured AI-generated analysis (allocation, overlap, etc.)
# portfolio_score is 0–100; summary is a 2–3 sentence human-readable overview.

class MemberPortfolioInsight(Base):
    __tablename__ = "member_portfolio_insights"
    __table_args__ = (
        CheckConstraint("portfolio_score BETWEEN 0 AND 100", name="chk_portfolio_score"),
    )

    id                   = Column(Integer, primary_key=True, index=True)
    member_id            = Column(Integer, ForeignKey("family_members.id"), nullable=False, unique=True)
    family_id            = Column(Integer, ForeignKey("families.id"), nullable=False)
    generated_at         = Column(DateTime(timezone=True), server_default=func.now())
    last_updated         = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now())
    portfolio_score      = Column(Integer, nullable=True)
    summary              = Column(Text, nullable=True)
    insight_json         = Column(JSON, nullable=False)
    triggered_by         = Column(String(20), default="manual")   # 'manual' | 'cas_upload'
    holdings_snapshot_at = Column(DateTime(timezone=True), nullable=True)


# ─── PORTFOLIO AI INSIGHT (Part B) ───────────────────────────────────────────
# User-triggered only — never auto-populated.
# Stores macro/geopolitical analysis + recommendations from a separate Claude call.

class PortfolioAIInsight(Base):
    __tablename__ = "portfolio_ai_insights"

    id                   = Column(Integer, primary_key=True, index=True)
    member_id            = Column(Integer, ForeignKey("family_members.id"), nullable=False, unique=True)
    family_id            = Column(Integer, ForeignKey("families.id"), nullable=False)
    generated_at         = Column(DateTime(timezone=True), server_default=func.now())
    macro_analysis_json  = Column(JSON, nullable=True)   # macro_risks, tailwinds, volatility, summary
    recommendations_json = Column(JSON, nullable=True)   # [{priority, action, rationale, category}]
    raw_prompt           = Column(Text, nullable=True)


# ─── SHARE LINK ───────────────────────────────────────────────────────────────

class ShareLink(Base):
    __tablename__ = "share_links"

    id            = Column(Integer, primary_key=True, index=True)
    family_id     = Column(Integer, ForeignKey("families.id"), nullable=False)
    token         = Column(String(64), unique=True, index=True, nullable=False)
    permissions   = Column(JSON, default=list)   # list of strings e.g. ["MF Portfolios", "Insurance"]
    expires_at    = Column(DateTime(timezone=True), nullable=False)
    created_at    = Column(DateTime(timezone=True), server_default=func.now())

    family        = relationship("Family", back_populates="share_links")
