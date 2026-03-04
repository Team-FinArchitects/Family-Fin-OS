# FamilyFinOs — Family Financial Operating System

A full-stack personal finance platform for Indian families.
**Stack:** FastAPI (Python) · React 18 (Vite) · PostgreSQL · Anthropic Claude AI

---

## Project Structure

```
familyfinos/
├── backend/                  # FastAPI Python backend
│   ├── main.py               # App entry point, CORS, router mounting
│   ├── database.py           # SQLAlchemy engine & session
│   ├── models.py             # PostgreSQL ORM models
│   ├── schemas.py            # Pydantic request/response schemas
│   ├── auth.py               # JWT creation, bcrypt, get_current_user
│   ├── requirements.txt
│   ├── .env.example          # Copy to .env and fill values
│   └── routers/
│       ├── auth.py           # /api/auth — login, register, me
│       ├── members.py        # /api/members — family member CRUD
│       ├── portfolio.py      # /api/portfolio — MF holdings, CAS upload
│       ├── insurance.py      # /api/insurance — policy CRUD
│       ├── networth.py       # /api/networth — assets, liabilities
│       ├── taxharvest.py     # /api/taxharvest — LTCG/STCG analysis + AI
│       ├── ai_agent.py       # /api/ai — Claude AI proxy endpoints
│       ├── share.py          # /api/share — advisor share links
│       └── dashboard.py      # /api/dashboard — combined summary
│
└── frontend/                 # React 18 + Vite frontend
    ├── index.html
    ├── vite.config.js        # Dev proxy → backend :8000
    ├── package.json
    └── src/
        ├── main.jsx
        ├── App.jsx           # Router + AppProvider
        ├── index.css         # Full design system (CSS variables)
        ├── api/
        │   └── client.js     # Axios instance + all API calls
        ├── context/
        │   └── AppContext.jsx # Auth state, toast, FY, member selection
        ├── utils/
        │   └── format.js     # fmtLakh, fmtCr, fmtFull, initials
        ├── components/
        │   ├── Layout.jsx    # Sidebar + TopBar shell
        │   ├── Sidebar.jsx   # Navigation with NavLink
        │   ├── TopBar.jsx    # Title, FY selector, avatar
        │   ├── MemberTabs.jsx # Scrollable family member selector
        │   ├── DonutChart.jsx # Pure SVG allocation donut
        │   ├── StatCard.jsx  # Metric card with accent bar
        │   ├── Modal.jsx     # Accessible modal (Esc to close)
        │   └── Toast.jsx     # Fixed-bottom notification
        └── pages/
            ├── AuthPage.jsx        # Login + Register tabs
            ├── DashboardPage.jsx   # Family overview
            ├── PortfolioPage.jsx   # MF holdings + CAS upload
            ├── TaxHarvestPage.jsx  # Per-member LTCG analysis + AI
            ├── InsurancePage.jsx   # Policy management
            ├── NetWorthPage.jsx    # Assets, liabilities, allocation
            ├── MembersPage.jsx     # Member onboarding
            ├── IntegrationsPage.jsx # Integration roadmap
            └── ProfilePage.jsx     # Profile + advisor share link
```

---

## Quick Start

### 1. PostgreSQL Database

```bash
createdb familyfinos
```

### 2. Backend Setup

```bash
cd familyfinos/backend

# Create virtual environment
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env — set DATABASE_URL and ANTHROPIC_API_KEY

# Run server (tables auto-created on startup)
uvicorn main:app --reload --port 8000
```

API docs available at: `http://localhost:8000/docs`

### 3. Frontend Setup

```bash
cd familyfinos/frontend

npm install
npm run dev
```

App available at: `http://localhost:5173`

---

## Environment Variables

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `SECRET_KEY` | JWT signing secret (min 32 chars, keep secret) |
| `ALGORITHM` | JWT algorithm (default: HS256) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Token lifetime (default: 10080 = 7 days) |
| `ANTHROPIC_API_KEY` | Your Anthropic API key |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins |

---

## Database Schema

| Table | Purpose |
|---|---|
| `families` | Family/household record |
| `users` | Login credentials (email + bcrypt password + PAN) |
| `family_members` | Individual members (name, relation, PAN, color) |
| `mf_holdings` | Mutual fund folios per member |
| `insurance_policies` | Insurance policies per member |
| `assets` | Assets (MF, gold, FD, property, EPF, stocks) |
| `liabilities` | Loans and outstanding dues |
| `share_links` | Time-limited advisor share tokens |

---

## Features Implemented

### Auth
- Register with family name, full name, email, password
- Login with email + password + PAN (validated ABCDE1234F format)
- JWT token stored in localStorage, auto-attached via Axios interceptor
- Auto-logout on 401

### Dashboard
- Member tabs (All / individual) — filters all data
- Stats: Net Worth, MF Holdings, Folios, Insurance Cover, 80C Tax Saving
- Asset Allocation donut chart (SVG, no external chart library)
- Smart Alerts (premium due, LTCG opportunity, 80C gap, high debt ratio)
- MF Holdings table with XIRR approximation

### Portfolio
- Upload CAS (PDF/CSV) → parsed by pdfplumber / csv
- Manual MF holding entry
- Filter by member
- AI analysis of uploaded CAS via Claude

### Tax Harvesting
- Per-member LTCG/STCG breakdown
- LTCG exemption used vs remaining progress bar
- Harvest recommendations (funds that fit within ₹1L exemption)
- AI-powered detailed analysis via Claude (per member, not combined)
- FY selector

### Insurance
- Member-wise policy cards
- Add policies (Term, Health, ULIP, Endowment, Vehicle, Travel)
- Summary stats (term cover, health cover, annual premium)
- Premium due date tracking with warning alerts

### Net Worth
- Manual asset entry by category (MF, Stocks, FD, Gold, Property, EPF/NPS)
- Liabilities (home loan, car loan, etc.)
- Edit asset values inline
- Allocation donut chart
- Net Worth = Total Assets − Total Liabilities

### Members
- Add family members (name, relation, PAN, email)
- Color-coded member cards with folio/policy counts
- Soft-delete (removes all associated data)

### Integrations
- Integration status grid (Live / Coming Soon / Future Scope)
- Phase roadmap (Phase 1: CAS; Phase 2: AA/EPFO; Phase 3: SEBI CDG)

### Profile & Share
- User profile display
- Advisor share link generation
- Per-category toggles (MF, Insurance, Net Worth, Tax, Banks, Stocks)
- Token-based 7-day read-only link
- Public `/api/share/view/{token}` endpoint (no auth required)

---

## AI Agent (Anthropic Claude)

All AI calls go through the **backend** — your API key is never exposed to the browser.

| Endpoint | What Claude does |
|---|---|
| `POST /api/ai/analyse` | General portfolio Q&A with family context injected |
| `POST /api/ai/portfolio-insights` | 5 holistic insights on the family portfolio |
| `POST /api/taxharvest/ai-analysis` | Per-member LTCG harvesting recommendations |
| CAS upload (automatic) | Brief description of what was parsed |

---

## Future Integrations (Roadmap)

| Integration | Authority | Status |
|---|---|---|
| MFCentral API | AMFI | Requires authorization |
| Account Aggregator | RBI | Coming Soon |
| EPFO balance | EPFO | Coming Soon |
| NPS statements | PFRDA/NSDL | Coming Soon |
| CDSL/NSDL (Stocks) | SEBI | Future Scope |
| IIB Insurance Registry | IRDAI | Future Scope |
| GST / ITR Data | GSTN / Income Tax | Future Scope |

---

## Security Notes

- Passwords hashed with bcrypt (passlib)
- JWT tokens signed with HS256
- PAN validation on login (prevents unauthorized access)
- All data endpoints require Bearer token
- Share links are time-limited (7 days) and read-only
- API key never sent to frontend

---

## Design System

Based on the reference `familyfinos-ui.html` with full dark theme:
- Primary: `#2563eb` (Blue), Teal: `#0891b2`, Gold: `#d97706`
- Background: `#06080f`, Surface: `#101827`
- Fonts: Outfit (body), Playfair Display (headings)
- Pure SVG donut charts — no external chart dependencies
