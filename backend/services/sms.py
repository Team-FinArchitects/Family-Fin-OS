"""
OTP / SMS delivery service for FamilyFinOS.

Priority order (first configured provider wins):
  1. Fast2SMS  — SMS_PROVIDER=fast2sms   (easiest for India, DLT-compliant OTP route)
  2. MSG91     — SMS_PROVIDER=msg91      (DLT-compliant, popular in India)
  3. Twilio    — SMS_PROVIDER=twilio     (international; needs a real Twilio FROM number)
  4. Dev mode  — all providers absent → returns False; caller shows dev_otp in API response

Root cause of OTP not being delivered (fixed here):
  - sms.py previously read SMS_PROVIDER but NEVER used it — it always called Twilio.
  - TWILIO_FROM_NUMBER was set to an Indian mobile number (9373221688), which Twilio
    rejects because it is not a Twilio-owned number.
  - Fast2SMS API key (SMS_API_KEY) was present in .env but never used.
  This rewrite honours SMS_PROVIDER and uses Fast2SMS as the default.

Environment variables
---------------------
SMS_PROVIDER        : fast2sms | msg91 | twilio   (default: fast2sms)
SMS_API_KEY         : Fast2SMS API key  (get from https://www.fast2sms.com/)
MSG91_AUTH_KEY      : MSG91 auth key    (get from https://msg91.com/)
MSG91_TEMPLATE_ID   : DLT-approved OTP template ID on MSG91 (optional)
MSG91_SENDER_ID     : 6-char sender ID registered with DLT (default: FNFIOS)
TWILIO_ACCOUNT_SID  : Twilio Account SID
TWILIO_AUTH_TOKEN   : Twilio Auth Token
TWILIO_FROM_NUMBER  : A real Twilio phone number in E.164 (e.g. +14155552671)
                      OR a registered alphanumeric sender ID (e.g. FnFinOS)
                      NOTE: plain Indian mobile numbers (9373221688) are NOT
                      valid Twilio FROM numbers and will always fail.
"""
import os
import logging
import hashlib
import hmac
import httpx

logger = logging.getLogger(__name__)

# ── Read provider config once at startup ─────────────────────────────────────
SMS_PROVIDER = os.getenv("SMS_PROVIDER", "fast2sms").strip().lower()

# Fast2SMS
F2S_API_KEY = os.getenv("SMS_API_KEY", "").strip()

# MSG91
MSG91_AUTH_KEY    = os.getenv("MSG91_AUTH_KEY", "").strip()
MSG91_TEMPLATE_ID = os.getenv("MSG91_TEMPLATE_ID", "").strip()
MSG91_SENDER_ID   = os.getenv("MSG91_SENDER_ID", "FNFIOS").strip()

# Twilio
TWILIO_ACCOUNT_SID = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
TWILIO_AUTH_TOKEN  = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
TWILIO_FROM_NUMBER = os.getenv("TWILIO_FROM_NUMBER", "").strip()


# ── Utility ───────────────────────────────────────────────────────────────────

def _to_e164_india(mobile: str) -> str:
    """Convert a 10-digit Indian mobile to E.164 (+91XXXXXXXXXX)."""
    m = mobile.strip().replace(" ", "").replace("-", "")
    if m.startswith("+"):
        return m
    if m.startswith("91") and len(m) == 12:
        return "+" + m
    return "+91" + m


def _to_10digit(mobile: str) -> str:
    """Strip country code and return a bare 10-digit Indian mobile number."""
    m = mobile.strip().replace(" ", "").replace("-", "")
    if m.startswith("+91") and len(m) == 13:
        return m[3:]
    if m.startswith("91") and len(m) == 12:
        return m[2:]
    return m[-10:]  # take last 10 digits as fallback


# ── Fast2SMS ──────────────────────────────────────────────────────────────────

def _fast2sms_otp(mobile: str, otp: str) -> bool:
    """
    Send OTP via Fast2SMS OTP route.
    API docs: https://docs.fast2sms.com/#otp-api
    The OTP route uses a pre-approved DLT OTP template — no DLT content-body
    registration required on your part; Fast2SMS handles it.
    """
    if not F2S_API_KEY:
        logger.warning("Fast2SMS: SMS_API_KEY not set — skipping")
        return False

    number = _to_10digit(mobile)
    try:
        r = httpx.get(
            "https://www.fast2sms.com/dev/bulkV2",
            params={
                "authorization": F2S_API_KEY,
                "variables_values": otp,
                "route": "otp",
                "numbers": number,
            },
            headers={"cache-control": "no-cache"},
            timeout=10,
        )
        data = r.json()
        if data.get("return") is True:
            logger.info(f"[Fast2SMS] OTP sent to ****{number[-4:]}")
            return True
        logger.error(f"[Fast2SMS] OTP failed: {data}")
        return False
    except Exception as exc:
        logger.error(f"[Fast2SMS] Exception: {exc}")
        return False


def _fast2sms_message(mobile: str, message: str) -> bool:
    """Send a generic transactional SMS via Fast2SMS (Quick/DLT route)."""
    if not F2S_API_KEY:
        return False
    number = _to_10digit(mobile)
    try:
        r = httpx.get(
            "https://www.fast2sms.com/dev/bulkV2",
            params={
                "authorization": F2S_API_KEY,
                "message": message,
                "route": "q",
                "numbers": number,
                "flash": 0,
            },
            headers={"cache-control": "no-cache"},
            timeout=10,
        )
        data = r.json()
        return data.get("return") is True
    except Exception as exc:
        logger.error(f"[Fast2SMS] Message exception: {exc}")
        return False


# ── MSG91 ─────────────────────────────────────────────────────────────────────

def _msg91_otp(mobile: str, otp: str) -> bool:
    """
    Send OTP via MSG91 OTP API v5.
    Docs: https://docs.msg91.com/reference/send-otp
    Requires a DLT-approved OTP template set in MSG91_TEMPLATE_ID.
    """
    if not MSG91_AUTH_KEY:
        logger.warning("MSG91: MSG91_AUTH_KEY not set — skipping")
        return False

    # MSG91 expects number without leading +
    to_number = _to_e164_india(mobile).lstrip("+")
    payload: dict = {"mobile": to_number, "otp": otp}
    if MSG91_TEMPLATE_ID:
        payload["template_id"] = MSG91_TEMPLATE_ID

    try:
        r = httpx.post(
            "https://api.msg91.com/api/v5/otp",
            json=payload,
            headers={"authkey": MSG91_AUTH_KEY, "content-type": "application/json"},
            timeout=10,
        )
        data = r.json()
        if data.get("type") == "success":
            logger.info(f"[MSG91] OTP sent to ****{mobile[-4:]}")
            return True
        logger.error(f"[MSG91] OTP failed: {data}")
        return False
    except Exception as exc:
        logger.error(f"[MSG91] Exception: {exc}")
        return False


def _msg91_message(mobile: str, message: str) -> bool:
    """Send a generic SMS via MSG91 Flow API."""
    if not MSG91_AUTH_KEY:
        return False
    to_number = _to_e164_india(mobile).lstrip("+")
    try:
        r = httpx.post(
            "https://api.msg91.com/api/v5/flow/",
            json={
                "sender": MSG91_SENDER_ID,
                "short_url": "0",
                "recipients": [{"mobiles": to_number, "message": message}],
            },
            headers={"authkey": MSG91_AUTH_KEY, "content-type": "application/json"},
            timeout=10,
        )
        data = r.json()
        return data.get("type") == "success"
    except Exception as exc:
        logger.error(f"[MSG91] Message exception: {exc}")
        return False


# ── Twilio ────────────────────────────────────────────────────────────────────

def _twilio(mobile: str, message: str) -> bool:
    """
    Send SMS via Twilio REST API.

    IMPORTANT: TWILIO_FROM_NUMBER must be a REAL Twilio-owned number in E.164
    format (e.g. +14155552671), a Twilio short code, or a registered
    alphanumeric sender ID — NOT a plain Indian mobile number like 9373221688.

    If you only have an Indian mobile number, use Fast2SMS or MSG91 instead.
    """
    if not (TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN and TWILIO_FROM_NUMBER):
        logger.warning("[Twilio] Not fully configured — skipping")
        return False

    to_number = _to_e164_india(mobile)

    # Attempt to normalise FROM number if it looks like a bare Indian mobile
    from_number = TWILIO_FROM_NUMBER
    if from_number.isdigit():
        if len(from_number) == 10:
            # Likely an Indian mobile — warn and skip; Twilio will reject it
            logger.error(
                f"[Twilio] TWILIO_FROM_NUMBER '{from_number}' appears to be a plain "
                "Indian mobile, which Twilio does not accept as a sender. "
                "Please set it to a real Twilio number (e.g. +14155552671) or use "
                "Fast2SMS / MSG91 instead."
            )
            return False
        if len(from_number) == 11 and from_number.startswith("1"):
            from_number = "+" + from_number   # US: 1XXXXXXXXXX → +1XXXXXXXXXX
        elif len(from_number) == 12 and from_number.startswith("91"):
            from_number = "+" + from_number   # Indian: 91XXXXXXXXXX → +91XXXXXXXXXX

    try:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{TWILIO_ACCOUNT_SID}/Messages.json"
        r = httpx.post(
            url,
            auth=(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN),
            data={"To": to_number, "From": from_number, "Body": message},
            timeout=10,
        )
        data = r.json()
        if r.status_code in (200, 201):
            logger.info(f"[Twilio] SMS sent to ****{mobile[-4:]}")
            return True
        logger.error(f"[Twilio] Error {r.status_code}: {data.get('message', data)}")
        return False
    except Exception as exc:
        logger.error(f"[Twilio] Exception: {exc}")
        return False


# ── Public API ────────────────────────────────────────────────────────────────

def send_otp(mobile: str, otp: str) -> bool:
    """
    Send OTP SMS using the configured provider.
    Falls back through providers in priority order if the primary fails.
    Returns True only if at least one provider confirmed delivery.
    """
    otp_msg = (
        f"Your FamilyFinOS OTP is {otp}. "
        "Valid for 5 minutes. Do not share this with anyone."
    )

    if SMS_PROVIDER == "fast2sms":
        if _fast2sms_otp(mobile, otp):
            return True
        logger.warning("[SMS] Fast2SMS failed — trying Twilio fallback")
        return _twilio(mobile, otp_msg)

    if SMS_PROVIDER == "msg91":
        if _msg91_otp(mobile, otp):
            return True
        logger.warning("[SMS] MSG91 failed — trying Twilio fallback")
        return _twilio(mobile, otp_msg)

    if SMS_PROVIDER == "twilio":
        return _twilio(mobile, otp_msg)

    # Auto-detect: try every provider in order
    if F2S_API_KEY and _fast2sms_otp(mobile, otp):
        return True
    if MSG91_AUTH_KEY and _msg91_otp(mobile, otp):
        return True
    if TWILIO_ACCOUNT_SID and _twilio(mobile, otp_msg):
        return True

    logger.error("[SMS] No provider is configured or all providers failed")
    return False


def send_welcome_sms(mobile: str, member_name: str, family_name: str) -> bool:
    """Send a welcome message when a member is added to a family."""
    message = (
        f"Hi {member_name}! You've been added to the '{family_name}' family "
        "on FamilyFinOS. Manage your family's finances together securely."
    )
    if SMS_PROVIDER == "fast2sms" or F2S_API_KEY:
        return _fast2sms_message(mobile, message)
    if SMS_PROVIDER == "msg91" or MSG91_AUTH_KEY:
        return _msg91_message(mobile, message)
    if TWILIO_ACCOUNT_SID:
        return _twilio(mobile, message)
    return False
