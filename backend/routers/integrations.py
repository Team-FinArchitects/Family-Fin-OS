from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
import models, schemas, auth as auth_utils
from services.networth_engine import process_integration

router = APIRouter()

@router.post("/connect", summary="Connect a financial integration")
def connect_integration(
    payload: schemas.IntegrationConnectRequest,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db)
):
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == payload.member_id,
        models.FamilyMember.family_id == current_user.family_id
    ).first()

    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    # Run the Smart Net Worth Engine for the requested integration
    result = process_integration(
        member_id=member.id,
        family_id=current_user.family_id,
        integration_name=payload.integration_name,
        db=db
    )

    return {
        "message": f"Successfully connected and synced {payload.integration_name}",
        "details": result
    }
