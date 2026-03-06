"""
OTP delivery — tries SMS first (Fast2SMS / MSG91), falls back to email via SMTP.

Setup:
  Fast2SMS (free tier, no DLT needed for OTP route):
    SMS_PROVIDER=fast2sms
    SMS_API_KEY=<your fast2sms api key>
    Signup: https://www.fast2sms.com/

  MSG91 (enterprise, needs DLT-registered OTP template):
    SMS_PROVIDER=msg91
    SMS_API_KEY=<your msg91 authkey>
    MSG91_TEMPLATE_ID=<your OTP template id>
    Signup: https://msg91.com/

  Email fallback (uses existing SMTP config):
    SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS — same as invitation emails.
"""
import os
import smtplib
import logging
import httpx
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

logger = logging.getLogger(__name__)

SMS_PROVIDER      = os.getenv("SMS_PROVIDER", "fast2sms")
SMS_API_KEY       = os.getenv("SMS_API_KEY", "")
MSG91_TEMPLATE_ID = os.getenv("MSG91_TEMPLATE_ID", "")


def send_otp(mobile: str, otp: str) -> bool:
    """
    Send OTP via configured SMS provider.
    Returns True if SMS was sent successfully.
    Returns False if SMS_API_KEY is not set or send fails (caller should
    log OTP to console as emergency fallback).
    """
    if not SMS_API_KEY:
        logger.warning("SMS_API_KEY not configured — OTP not sent via SMS")
        return False
    try:
        if SMS_PROVIDER == "msg91":
            return _msg91(mobile, otp)
        return _fast2sms(mobile, otp)   # default
    except Exception as exc:
        logger.error(f"SMS send failed: {exc}")
        return False


def _fast2sms(mobile: str, otp: str) -> bool:
    """
    Fast2SMS OTP route — simplest Indian SMS gateway.
    Free tier available. No DLT required for transactional OTP.
    Docs: https://www.fast2sms.com/dashboard/
    """
    with httpx.Client(timeout=10) as client:
        r = client.get(
            "https://www.fast2sms.com/dev/bulkV2",
            headers={"authorization": SMS_API_KEY},
            params={
                "route": "otp",
                "variables_values": otp,
                "flash": 0,
                "numbers": mobile,
            },
        )
    data = r.json()
    if data.get("return") is True:
        logger.info(f"OTP sent to ****{mobile[-4:]} via Fast2SMS")
        return True
    logger.error(f"Fast2SMS error: {data}")
    return False


def send_otp_email(to_email: str, otp: str, mobile: str) -> bool:
    """
    Send OTP via email (SMTP fallback when SMS is unavailable).
    Returns True if email was sent successfully.
    """
    smtp_host = os.getenv("SMTP_HOST", "")
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "")
    smtp_pass = os.getenv("SMTP_PASS", "")

    if not smtp_host or not smtp_user or not smtp_pass:
        logger.warning("SMTP not configured — OTP not sent via email")
        return False

    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = f"Your FamilyFinOS OTP: {otp}"
        msg["From"] = smtp_user
        msg["To"] = to_email

        html_body = f"""
        <html><body style="font-family:sans-serif;background:#0f172a;color:#e2e8f0;padding:32px;">
          <div style="max-width:480px;margin:auto;background:#1e293b;border-radius:16px;padding:32px;border:1px solid #334155;">
            <h2 style="color:#38bdf8;margin-top:0;">FamilyFinOS — OTP Verification</h2>
            <p>Your One-Time Password for mobile login:</p>
            <div style="background:#0f172a;border-radius:12px;padding:24px;text-align:center;margin:24px 0;">
              <span style="font-size:36px;font-weight:bold;letter-spacing:12px;color:#38bdf8;">{otp}</span>
            </div>
            <p>Valid for <strong>5 minutes</strong>. Do not share this OTP with anyone.</p>
            <p style="color:#64748b;font-size:12px;margin-top:24px;border-top:1px solid #334155;padding-top:16px;">
              Requested for mobile: ****{mobile[-4:]}
            </p>
          </div>
        </body></html>
        """
        msg.attach(MIMEText(html_body, "html"))

        with smtplib.SMTP(smtp_host, smtp_port) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.sendmail(smtp_user, to_email, msg.as_string())

        masked = to_email[:3] + "***@" + to_email.split("@")[-1] if "@" in to_email else to_email
        logger.info(f"OTP email sent to {masked}")
        return True
    except Exception as exc:
        logger.error(f"Email OTP send failed: {exc}")
        return False


def _msg91(mobile: str, otp: str) -> bool:
    """
    MSG91 OTP API.
    Requires DLT-registered OTP template. Set MSG91_TEMPLATE_ID in .env.
    Docs: https://docs.msg91.com/reference/send-otp
    """
    with httpx.Client(timeout=10) as client:
        r = client.post(
            "https://api.msg91.com/api/v5/otp",
            headers={
                "authkey": SMS_API_KEY,
                "Content-Type": "application/json",
            },
            json={
                "template_id": MSG91_TEMPLATE_ID,
                "mobile": f"91{mobile}",
                "otp": otp,
            },
        )
    data = r.json()
    if data.get("type") == "success":
        logger.info(f"OTP sent to ****{mobile[-4:]} via MSG91")
        return True
    logger.error(f"MSG91 error: {data}")
    return False
