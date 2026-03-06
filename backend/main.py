import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
import logging
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from sqlalchemy import text
from database import engine, Base
from routers import (
    auth, members, portfolio, insurance, networth,
    taxharvest, ai_agent, share, dashboard, aggregator, digilocker,
)

load_dotenv()

logger = logging.getLogger("uvicorn.error")


# ── Startup migrations ────────────────────────────────────────────────────────
# SQLAlchemy's create_all() creates missing *tables* but never alters existing
# ones.  Any column added to a model after the table was first created must be
# applied here with ALTER TABLE ... ADD COLUMN IF NOT EXISTS.
#
# This list is append-only — never remove entries that have already shipped.
_MIGRATIONS = [
    # 2024-xx-xx  family_members: mobile number column
    "ALTER TABLE family_members ADD COLUMN IF NOT EXISTS mobile VARCHAR(15);",

    # 2024-xx-xx  otp_verifications.window_start — timezone-aware
    # (table is new so create_all handles it; listed here for documentation)

    # Add future migrations below ↓
]


def _run_startup_migrations() -> None:
    """
    Apply all pending schema migrations idempotently.
    Each statement uses IF NOT EXISTS / IF EXISTS guards so it is safe to run
    on every container start-up.
    """
    with engine.connect() as conn:
        for sql in _MIGRATIONS:
            try:
                conn.execute(text(sql))
                conn.commit()
                logger.info(f"[migration] OK  → {sql.strip()}")
            except Exception as exc:
                # Log and continue — don't crash the app over a migration warning
                logger.warning(f"[migration] SKIP ({exc.__class__.__name__}: {exc})  → {sql.strip()}")


# ── App lifespan ──────────────────────────────────────────────────────────────

@asynccontextmanager
async def lifespan(app: FastAPI):
    # 1. Create any brand-new tables defined in models.py
    Base.metadata.create_all(bind=engine)
    # 2. Apply ALTER TABLE migrations for columns added to existing tables
    _run_startup_migrations()
    yield


# ── FastAPI app ───────────────────────────────────────────────────────────────

app = FastAPI(
    title="FamilyFinOs API",
    description="Family Financial Operating System — Backend API",
    version="1.0.0",
    lifespan=lifespan,
)


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Log validation errors (422) so they are visible in server logs."""
    error_details = exc.errors()
    logger.error(f"Validation error on {request.method} {request.url.path}: {error_details}")
    return JSONResponse(
        status_code=422,
        content={"detail": error_details, "message": "Validation Error"},
    )


# ── CORS ──────────────────────────────────────────────────────────────────────

origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://localhost:3000",
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Routers ───────────────────────────────────────────────────────────────────

app.include_router(auth.router,        prefix="/api/auth",        tags=["Auth"])
app.include_router(members.router,     prefix="/api/members",     tags=["Members"])
app.include_router(portfolio.router,   prefix="/api/portfolio",   tags=["Portfolio"])
app.include_router(insurance.router,   prefix="/api/insurance",   tags=["Insurance"])
app.include_router(networth.router,    prefix="/api/networth",    tags=["Net Worth"])
app.include_router(taxharvest.router,  prefix="/api/taxharvest",  tags=["Tax Harvesting"])
app.include_router(ai_agent.router,    prefix="/api/ai",          tags=["AI Agent"])
app.include_router(share.router,       prefix="/api/share",       tags=["Share"])
app.include_router(dashboard.router,   prefix="/api/dashboard",   tags=["Dashboard"])
app.include_router(aggregator.router,  prefix="/api/aggregator",  tags=["Aggregator"])
app.include_router(digilocker.router,  prefix="/api/digilocker",  tags=["DigiLocker"])


# ── Health check ──────────────────────────────────────────────────────────────

@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "FamilyFinOs API v1.0"}
