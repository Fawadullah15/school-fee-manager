import re
from typing import Dict, Any, Tuple, Optional

DEFAULT_TEMPLATES = {
    "payment_ack": {
        "name": "Payment Acknowledgment",
        "description": "Sent to parents immediately after a payment is recorded.",
        "body_template": (
            "Dear Parent, fee payment of Rs. {amount} for {student_name} (Class {class_name}) "
            "has been received. Receipt: {receipt_number}. Thank you. {school_name}"
        ),
    },
    "fee_reminder": {
        "name": "Monthly Fee Due Reminder",
        "description": "Sent to notify parents of upcoming monthly fee dues.",
        "body_template": (
            "Dear Parent, monthly fee of Rs. {amount} for {student_name} for {fee_period} "
            "is due on {due_date}. Please clear before the due date. {school_name}"
        ),
    },
    "overdue_alert": {
        "name": "Overdue Arrears Alert",
        "description": "Sent to parents of students with overdue fee arrears.",
        "body_template": (
            "Dear Parent, fee arrears of Rs. {outstanding_amount} for {student_name} (Class {class_name}) "
            "are overdue. Please contact the school accounts office. {school_name}"
        ),
    },
}


class SMSTemplateEngine:
    """
    Handles template rendering, placeholder validation, character count calculation,
    and mobile phone number normalization.
    """

    ALLOWED_PLACEHOLDERS = {
        "student_name",
        "father_name",
        "class_name",
        "amount",
        "fee_period",
        "receipt_number",
        "due_date",
        "outstanding_amount",
        "school_name",
    }

    @staticmethod
    def render(template_text: str, context: Dict[str, Any]) -> str:
        """
        Safely replaces placeholders in template_text with context values.
        Missing placeholders are substituted with a safe empty fallback.
        """
        def replace_var(match):
            var_name = match.group(1).strip()
            val = context.get(var_name, "")
            return str(val) if val is not None else ""

        # Match {variable_name}
        return re.sub(r"\{([a-zA-Z0-9_]+)\}", replace_var, template_text)

    @staticmethod
    def calculate_length_and_segments(text: str) -> Tuple[int, int]:
        """
        Calculates character count and estimated SMS segment count.
        Standard 7-bit GSM SMS:
        - 1 segment: <= 160 characters
        - Multipart: 153 characters per segment
        """
        char_count = len(text)
        if char_count <= 160:
            segments = 1 if char_count > 0 else 0
        else:
            segments = (char_count + 152) // 153

        return char_count, segments

    @staticmethod
    def normalize_phone_number(phone: Optional[str], default_country_code: str = "+92") -> Optional[str]:
        """
        Normalizes phone numbers to standard international format (e.g. +923001234567).
        Supports Pakistani formats: 03001234567, 0300-1234567, 923001234567, +923001234567.
        """
        if not phone:
            return None

        # Strip all whitespace, hyphens, parentheses
        cleaned = re.sub(r"[\s\-\(\)]", "", str(phone).strip())

        # Already +92 format
        if cleaned.startswith("+92") and len(cleaned) == 13:
            return cleaned

        # Starts with 92 without +
        if cleaned.startswith("92") and len(cleaned) == 12:
            return f"+{cleaned}"

        # Starts with 03 (standard local Pakistani format)
        if cleaned.startswith("03") and len(cleaned) == 11:
            return f"+92{cleaned[1:]}"

        # Starts with 3 without leading 0
        if cleaned.startswith("3") and len(cleaned) == 10:
            return f"+92{cleaned}"

        # If it starts with a +, keep it if length is reasonable (10-15 digits)
        if cleaned.startswith("+") and 11 <= len(cleaned) <= 16:
            return cleaned

        return None
