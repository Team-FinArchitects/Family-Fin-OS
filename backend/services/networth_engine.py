from sqlalchemy.orm import Session
from models import Asset, Liability
from datetime import datetime

# MOCK DATA by Integration
MOCK_DATA = {
    "Account Aggregator": [
        {"name": "HDFC Savings", "raw_type": "Savings Account", "value": 125000, "is_liability": False},
        {"name": "SBI Fixed Deposit", "raw_type": "Fixed Deposit", "value": 350000, "is_liability": False},
        {"name": "ICICI Personal Loan", "raw_type": "Loan Account", "value": 500000, "is_liability": True},
    ],
    "MF Central": [
        {"name": "Axis Bluechip Fund", "raw_type": "Mutual Funds", "value": 250000, "is_liability": False, "folio": "12345678"},
        {"name": "Parag Parikh Flexi Cap", "raw_type": "Mutual Funds", "value": 180000, "is_liability": False, "folio": "87654321"},
    ],
    "CAMS": [
        {"name": "Axis Bluechip Fund", "raw_type": "Mutual Funds", "value": 250000, "is_liability": False, "folio": "12345678"}, # Duplicate to test deduplication
        {"name": "HDFC Index Fund", "raw_type": "Mutual Funds", "value": 100000, "is_liability": False, "folio": "11223344"},
    ],
    "CIBIL": [
        {"name": "Bajaj Auto Loan", "raw_type": "Vehicle Loan", "value": 450000, "is_liability": True},
        {"name": "SBI Prime Card", "raw_type": "Credit Card", "value": 45000, "is_liability": True},
    ],
    "DigiLocker": [
        {"name": "LIC Jeevan Anand", "raw_type": "Insurance Surrender Value", "value": 150000, "is_liability": False},
    ],
    "EPFO": [
        {"name": "EPF Balance", "raw_type": "EPF", "value": 450000, "is_liability": False},
    ],
    "NPS": [
        {"name": "NPS Tier 1", "raw_type": "NPS", "value": 220000, "is_liability": False},
    ],
    "Stocks & Demat": [
        {"name": "Reliance Industries", "raw_type": "Stocks", "value": 120000, "is_liability": False},
        {"name": "Infosys", "raw_type": "Stocks", "value": 90000, "is_liability": False},
        {"name": "TCS", "raw_type": "Stocks", "value": 85000, "is_liability": False},
    ],
    "Credit Cards": [
        {"name": "HDFC Credit Card Outstanding", "raw_type": "Credit Card", "value": 32000, "is_liability": True},
    ]
}

CATEGORY_MAP = {
    # Bank Assets
    "Savings Account": ("Savings Account", "Savings Account"),
    "Current Account": ("Savings Account", "Current Account"),
    "Fixed Deposit": ("FD / Bonds", "Fixed Deposit (FD)"),
    "Recurring Deposit": ("FD / Bonds", "Recurring Deposit (RD)"),
    # Investment Assets
    "Mutual Funds": ("Mutual Funds", "Mutual Funds"),
    "Stocks": ("Stocks", "Stocks"),
    "ETFs": ("Stocks", "ETFs"),
    "Bonds": ("FD / Bonds", "Bonds"),
    "SGB": ("Gold", "SGB"),
    # Retirement Assets
    "EPF": ("EPF / NPS", "EPF"),
    "PPF": ("EPF / NPS", "PPF"),
    "NPS": ("EPF / NPS", "NPS"),
    "Superannuation": ("EPF / NPS", "Superannuation Funds"),
    # Alternative Assets
    "Gold": ("Gold", "Gold"),
    "Real Estate": ("Property", "Real Estate"),
    # Insurance
    "Insurance Surrender Value": ("Others", "Insurance Surrender Value"),
    "ULIP Value": ("Others", "ULIP Value"),
}

LIABILITY_MAP = {
    "Home Loan": "Home Loan",
    "Personal Loan": "Personal Loan",
    "Loan Account": "Personal Loan",
    "Education Loan": "Education Loan",
    "Vehicle Loan": "Vehicle Loan",
    "Credit Card": "Credit Card Outstanding",
    "Business Loan": "Business Loans",
    "Overdraft": "Overdraft Accounts",
    "Margin Trading": "Margin Trading Loans",
}


def fetch_mock_data(integration_name: str):
    """Returns mock data for a given integration, or [] if not found."""
    return MOCK_DATA.get(integration_name, [])


def process_integration(member_id: int, family_id: int, integration_name: str, db: Session):
    """
    Fetches raw financial data from an integration, categorizes it, deduplicates it,
    and stores it into assets or liabilities.
    """
    raw_items = fetch_mock_data(integration_name)
    processed_assets = []
    processed_liabilities = []

    for item in raw_items:
        is_liability = item.get("is_liability", False)
        name = item.get("name")
        raw_type = item.get("raw_type")
        value = item.get("value", 0.0)

        # Handle deduplication identifier (e.g., folio for MFs)
        identifier = item.get("folio", name) # fallback to name if no folio

        if is_liability:
            # Categorize Liability
            liability_type = LIABILITY_MAP.get(raw_type, "Others")
            category = "Others" # Liabilities don't have extensive categories in current schema, we use liability_type
            
            # Deduplicate Liability
            # If same liability name exists for member, just update value.
            existing = db.query(Liability).filter(
                Liability.member_id == member_id,
                Liability.name == name
            ).first()

            if existing:
                existing.value = value
                existing.source = integration_name
                existing.liability_type = liability_type
                processed_liabilities.append(existing)
            else:
                new_liab = Liability(
                    family_id=family_id,
                    member_id=member_id,
                    name=name,
                    category=category,
                    liability_type=liability_type,
                    value=value,
                    source=integration_name
                )
                db.add(new_liab)
                processed_liabilities.append(new_liab)

        else:
            # Categorize Asset
            mapped = CATEGORY_MAP.get(raw_type)
            if mapped:
                category, asset_type = mapped
            else:
                category = "Others"
                asset_type = raw_type

            # Deduplicate Asset. For Mutual Funds, check folio if provided, otherwise name.
            # Special case for "MF Central" and "CAMS" deduplication: if asset name matches, it's a duplicate.
            existing = db.query(Asset).filter(
                Asset.member_id == member_id,
                Asset.name == name
            ).first()

            if existing:
                existing.value = value
                existing.source = integration_name # Update source if overlapping
                existing.category = category
                existing.asset_type = asset_type
                processed_assets.append(existing)
            else:
                new_asset = Asset(
                    family_id=family_id,
                    member_id=member_id,
                    name=name,
                    category=category,
                    asset_type=asset_type,
                    value=value,
                    source=integration_name
                )
                db.add(new_asset)
                processed_assets.append(new_asset)

    db.commit()
    
    return {
        "assets_processed": len(processed_assets),
        "liabilities_processed": len(processed_liabilities)
    }
