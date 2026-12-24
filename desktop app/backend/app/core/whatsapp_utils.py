import re
import urllib.parse
from typing import Optional, Dict, Any, Tuple


class WhatsAppNumberError(ValueError):
    """Raised when phone number is missing or cannot be validated for WhatsApp."""
    pass


def normalize_phone_number(raw_phone: Optional[str], default_country_code: str = "92") -> str:
    """
    Normalizes a guardian phone number into a standard WhatsApp-compatible E.164
    numeric format (without leading +, dashes, spaces, or leading zeros).

    Examples:
    - '03001234567' -> '923001234567'
    - '+92-300-1234567' -> '923001234567'
    - '00923001234567' -> '923001234567'
    - '923001234567' -> '923001234567'
    - '+1 (555) 234-5678' -> '15552345678'

    Raises:
        WhatsAppNumberError: if the phone number is missing, empty, or invalid.
    """
    if not raw_phone or not raw_phone.strip():
        raise WhatsAppNumberError("No guardian WhatsApp number is saved for this student.")

    cleaned = raw_phone.strip()

    # Remove standard punctuation, spaces, dashes, brackets
    digits_only = re.sub(r"[^\d+]", "", cleaned)

    if digits_only.startswith("+"):
        digits_only = digits_only[1:]
    elif digits_only.startswith("00"):
        digits_only = digits_only[2:]

    # Remove any stray non-digits
    digits_only = re.sub(r"\D", "", digits_only)

    if not digits_only:
        raise WhatsAppNumberError(
            "The guardian's phone number is not valid. Please update the student's contact number."
        )

    # Pakistani local mobile numbers starting with '03XX' (11 digits: e.g. 03001234567)
    if digits_only.startswith("0") and len(digits_only) == 11:
        digits_only = default_country_code + digits_only[1:]
    elif digits_only.startswith("0"):
        # Strip leading single zero and append default country code if length matches standard
        digits_only = default_country_code + digits_only[1:]

    # Standard international mobile numbers have between 10 and 15 digits
    if len(digits_only) < 10 or len(digits_only) > 15:
        raise WhatsAppNumberError(
            "The guardian's phone number is not valid. Please update the student's contact number."
        )

    return digits_only


def validate_whatsapp_number(raw_phone: Optional[str]) -> Tuple[bool, Optional[str], Optional[str]]:
    """
    Validates a raw phone number for WhatsApp readiness.
    
    Returns:
        Tuple of (is_valid: bool, normalized_number_or_none, error_message_or_none)
    """
    try:
        norm = normalize_phone_number(raw_phone)
        return True, norm, None
    except WhatsAppNumberError as e:
        return False, None, str(e)
    except Exception:
        return False, None, "The guardian's phone number is not valid. Please update the student's contact number."


def build_whatsapp_chat_url(normalized_phone: str) -> str:
    """
    Builds a direct WhatsApp chat initiation URL (wa.me) for a normalized phone number.
    """
    return f"https://wa.me/{normalized_phone}"


def build_whatsapp_message_url(normalized_phone: str, message_text: str) -> str:
    """
    Builds a WhatsApp universal web/deep-link URL with a properly URL-encoded message payload.
    Preserves newlines, spaces, Urdu/Unicode text, and currency symbols.

    Format: https://wa.me/<international-number>?text=<url-encoded-text>
    """
    if not message_text:
        return build_whatsapp_chat_url(normalized_phone)

    # urllib.parse.quote correctly percent-encodes spaces, newlines, and UTF-8 characters
    encoded_text = urllib.parse.quote(message_text, safe="")
    return f"https://wa.me/{normalized_phone}?text={encoded_text}"
