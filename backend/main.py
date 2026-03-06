import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
import logging
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv
from database import engine, Base
from routers import auth, members, portfolio, insurance, networth, taxharvest, ai_agent, share, dashboard, aggregator, digilocker

load_dotenv()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Create all tables on startup
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="FamilyFinOs API",
    description="Family Financial Operating System — Backend API",
    version="1.0.0",
    lifespan=lifespan,
)

logger = logging.getLogger("uvicorn.error")

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Log validation errors (422) for easier debugging."""
    error_details = exc.errors()
    logger.error(f"Validation error: {error_details}")
    return JSONResponse(
        status_code=422,
        content={"detail": error_details, "message": "Validation Error"},
    )

# CORS — allow React dev server and production origins
origins = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:5173,http://localhost:3000"
).split(",")

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount routers
app.include_router(auth.router,       prefix="/api/auth",       tags=["Auth"])
app.include_router(members.router,    prefix="/api/members",    tags=["Members"])
app.include_router(portfolio.router,  prefix="/api/portfolio",  tags=["Portfolio"])
app.include_router(insurance.router,  prefix="/api/insurance",  tags=["Insurance"])
app.include_router(networth.router,   prefix="/api/networth",   tags=["Net Worth"])
app.include_router(taxharvest.router, prefix="/api/taxharvest", tags=["Tax Harvesting"])
app.include_router(ai_agent.router,   prefix="/api/ai",         tags=["AI Agent"])
app.include_router(share.router,       prefix="/api/share",       tags=["Share"])
app.include_router(dashboard.router,   prefix="/api/dashboard",   tags=["Dashboard"])
app.include_router(aggregator.router,  prefix="/api/aggregator",  tags=["Aggregator"])
app.include_router(digilocker.router,  prefix="/api/digilocker",  tags=["DigiLocker"])


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "FamilyFinOs API v1.0"}
