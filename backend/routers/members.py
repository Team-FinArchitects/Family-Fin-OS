import os
import smtplib
import logging
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from typing import List
from database import get_db
import models, schemas, auth as auth_utils

router = APIRouter()
logger = logging.getLogger(__name__)

MEMBER_COLORS = ["#2563eb", "#7c3aed", "#059669", "#d97706", "#0891b2", "#dc2626", "#e11d48"]


def _make_initials(name: str) -> str:
    parts = name.strip().split()
    return "".join(p[0] for p in parts if p)[:2].upper()


def _member_to_out(m: models.FamilyMember) -> schemas.MemberOut:
    return schemas.MemberOut(
        id=m.id,
        name=m.name,
        relation=m.relation,
        pan=m.pan,
        email=m.email,
        initials=m.initials,
        color=m.color,
        family_id=m.family_id,
        mf_count=len(m.mf_folios),
        policy_count=len(m.policies),
    )


def _send_invitation_email(to_email: str, member_name: str, family_name: str, inviter_name: str):
    """
    Send an invitation email to the newly added member.
    Requires SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS in environment.
    Silently skips if SMTP is not configured.
    """
    smtp_host = os.getenv("SMTP_HOST", "")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "")
    smtp_pass = os.getenv("SMTP_PASS", "")

    app_url = os.getenv("APP_URL", "http://localhost")

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = f"You've been invited to join {family_name} on FamilyFinOS 💎"
        msg["From"]    = smtp_user
        msg["To"]      = to_email

        html_body = f"""
        <html><body style="font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:32px;">
          <div style="max-width:520px;margin:auto;background:#1e293b;border-radius:16px;padding:32px;border:1px solid #334155;">
            <h2 style="color:#38bdf8;margin-top:0;">💎 FamilyFinOS</h2>
            <p>Hi <strong>{member_name}</strong>,</p>
            <p><strong>{inviter_name}</strong> has added you to the
               <strong>{family_name}</strong> family on <strong>FamilyFinOS</strong> —
               your Family Financial Operating System.</p>
            
            <div style="margin: 32px 0;">
              <a href="{app_url}" style="background:#2563eb;color:white;padding:12px 24px;text-decoration:none;border-radius:8px;font-weight:bold;">
                Login to FamilyFinOS
              </a>
            </div>

            <p>FamilyFinOS helps your family track:</p>
            <ul>
              <li>📈 Mutual Fund portfolios &amp; CAS uploads</li>
              <li>🏦 Net worth across all asset classes</li>
              <li>🛡️ Insurance policies &amp; coverage</li>
              <li>🌾 Tax harvesting recommendations</li>
            </ul>
            <p>Contact <strong>{inviter_name}</strong> if you have trouble logging in.</p>
            <p style="color:#64748b;font-size:12px;margin-top:24px;border-top:1px solid #334155;padding-top:16px;">
              This email was sent by FamilyFinOS. If you were not expecting this, you can safely ignore it.
            </p>
          </div>
        </body></html>
        """
        msg.attach(MIMEText(html_body, "html"))

        with smtplib.SMTP(smtp_host, smtp_port) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.sendmail(smtp_user, to_email, msg.as_string())

        logger.info("Invitation email sent to %s", to_email)
    except Exception as exc:
        # Never crash the API due to email failure — just log
        logger.warning("Failed to send invitation email to %s: %s", to_email, exc)


@router.get("/", response_model=List[schemas.MemberOut])
def list_members(
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    members = (
        db.query(models.FamilyMember)
        .filter(models.FamilyMember.family_id == current_user.family_id)
        .all()
    )
    return [_member_to_out(m) for m in members]


@router.post("/", response_model=schemas.MemberOut, status_code=201)
def add_member(
    payload: schemas.MemberCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    existing_count = (
        db.query(models.FamilyMember)
        .filter(models.FamilyMember.family_id == current_user.family_id)
        .count()
    )
    color = MEMBER_COLORS[existing_count % len(MEMBER_COLORS)]

    member = models.FamilyMember(
        family_id=current_user.family_id,
        name=payload.name.strip(),
        relation=payload.relation,
        pan=payload.pan.strip().upper() if payload.pan else None,
        email=str(payload.email),
        initials=_make_initials(payload.name),
        color=color,
    )
    db.add(member)
    db.commit()
    db.refresh(member)

    # Send invitation email (non-blocking — failure is logged, not raised)
    family = db.query(models.Family).filter(models.Family.id == current_user.family_id).first()
    _send_invitation_email(
        to_email=str(payload.email),
        member_name=payload.name.strip(),
        family_name=family.name if family else "your family",
        inviter_name=current_user.full_name,
    )

    return _member_to_out(member)


@router.put("/{member_id}", response_model=schemas.MemberOut)
def update_member(
    member_id: int,
    payload: schemas.MemberCreate,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")

    member.name     = payload.name.strip()
    member.relation = payload.relation
    member.pan      = payload.pan.strip().upper() if payload.pan else None
    member.email    = str(payload.email)
    member.initials = _make_initials(payload.name)
    db.commit()
    db.refresh(member)
    return _member_to_out(member)


@router.delete("/{member_id}", status_code=204)
def delete_member(
    member_id: int,
    current_user: models.User = Depends(auth_utils.get_current_user),
    db: Session = Depends(get_db),
):
    member = db.query(models.FamilyMember).filter(
        models.FamilyMember.id == member_id,
        models.FamilyMember.family_id == current_user.family_id,
    ).first()
    if not member:
        raise HTTPException(status_code=404, detail="Member not found")
    db.delete(member)
    db.commit()
