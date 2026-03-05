# FamilyFinOS — Family Financial Operating System

**Team Name:** FinArchitects  
**a. Problem Statement Name:** Simplified Family Wealth Management & Tax Optimization  
**b. Project Title:** FamilyFinOS  
**c. Brief Project Description:** A full-stack personal finance platform tailored for Indian families. It provides a unified dashboard to manage mutual fund holdings (via CAS parsing), insurance policies, and net worth across multiple family members. The platform features AI-powered insights for portfolio analysis and tax harvesting (LTCG optimization) using Anthropic Claude.

**d. Technologies Used:**
- **Backend:** FastAPI (Python), SQLAlchemy, PostgreSQL
- **Frontend:** React 18, Vite, Vanilla CSS (Custom Design System)
- **AI/ML:** Anthropic Claude AI (via API)
- **Parsing:** pdfplumber (for CAS PDF), CSV
- **Authentication:** JWT, Bcrypt

**e. Setup & Run Instructions:**

### 🎬 UI Preview
A standalone, interactive UI mockup is available: [**FamilyFinOS-UI-Demo.html**](./FamilyFinOS-UI-Demo.html). Open this in any browser to explore the dashboard design without running the backend!

---

The easiest way to run the entire stack is using **Docker Compose**.

### 1. Prerequisites
- Docker & Docker Desktop installed
- Anthropic API Key

### 2. Configuration
1. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
2. Edit `.env` and provide your `ANTHROPIC_API_KEY`. You can also configure PostgreSQL and SMTP settings here if needed (defaults are provided).

### 3. Run with Docker
Run the following command in the root directory:
```bash
docker-compose up --build
```

- **Frontend:** [http://localhost](http://localhost) (or port 80)
- **Backend API:** [http://localhost:8000](http://localhost:8000)
- **API Docs:** [http://localhost:8000/docs](http://localhost:8000/docs)

---

### Manual Setup (Development)
If you prefer to run services individually for development:

**Backend:**
```bash
cd backend
python -m venv venv
venv\Scripts\activate # Windows
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
npm install
npm run dev
```

---

## Technical Details & Documentation

## Project Structure
```
familyfinos/
├── backend/                  # FastAPI Python backend
│   ├── main.py               # App entry point, CORS, router mounting
│   ├── database.py           # SQLAlchemy engine & session
│   ├── models.py             # PostgreSQL ORM models
│   ├── routers/              # API Endpoints (Auth, Members, Portfolio, etc.)
│   └── ...
└── frontend/                 # React 18 + Vite frontend
    ├── src/
    │   ├── api/              # Axios client & calls
    │   ├── components/       # Reusable UI components
    │   ├── context/          # App state management
    │   ├── pages/            # View components
    │   └── ...
    └── ...
```

## Features Implemented
- **Unified Family Dashboard:** Filter data by individual members or whole family.
- **CAS Parsing:** Upload PDF/CSV statements for automated portfolio tracking.
- **AI Tax Harvesting:** Smart recommendations to utilize the ₹1L LTCG exemption.
- **Insurance Tracking:** Manage term, health, and vehicle policies with renewal alerts.
- **Net Worth Management:** Track assets (Gold, FD, EPF, Stocks) and liabilities.
- **Advisor Share:** Generate time-limited, read-only links for financial advisors.

## AI Agent Integration
All AI functionalities are powered by **Anthropic Claude**, handled securely through the backend:
- Holistic family portfolio insights.
- Per-member tax harvesting analysis.
- Automated CAS parsing summaries.

## Security & Design
- **Security:** Bcrypt password hashing, JWT-based auth, PAN validation.
- **Design System:** Custom dark theme using Outfit and Playfair Display fonts, pure SVG visualizations (no external chart libraries).

---
