"""Money type: Numeric(12,2) storage, Decimal in Python, paisa-exact.

JSON contract unchanged: Pydantic float schemas coerce Decimal to a
JSON number (never a string). Services should do arithmetic in
Decimal via D()/q2() and only convert to float at display/schema
boundaries. Polymorphic concession values (amount OR percentage)
stay Float in the schema and are converted with D() at use sites.
"""
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from sqlalchemy import Numeric
from sqlalchemy.types import TypeDecorator

CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def D(value) -> Decimal:
    """Coerce int/float/str/Decimal/None to a finite Decimal.

    Floats go through str() so 0.1 means Decimal('0.1'), not the
    binary expansion. bool/NaN/Inf are rejected: they are never
    valid money and silently accepting them corrupts balances.
    """
    if value is None:
        return ZERO
    if isinstance(value, bool):
        raise ValueError("boolean is not valid money")
    if isinstance(value, Decimal):
        result = value
    elif isinstance(value, int):
        result = Decimal(value)
    elif isinstance(value, float):
        result = Decimal(str(value))
    elif isinstance(value, str):
        try:
            result = Decimal(value.strip())
        except InvalidOperation as exc:
            raise ValueError(f"invalid money value: {value!r}") from exc
    else:
        raise ValueError(f"invalid money type: {type(value).__name__}")
    if not result.is_finite():
        raise ValueError("money value must be finite")
    return result


def q2(value) -> Decimal:
    """Quantize to paisa (2dp, half-up)."""
    return D(value).quantize(CENT, rounding=ROUND_HALF_UP)


class Money(TypeDecorator):
    """Numeric(12,2) column returning Decimal, quantizing on bind."""

    impl = Numeric(12, 2)
    cache_ok = True

    @property
    def python_type(self):
        return Decimal

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        return q2(value)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        return q2(value)
