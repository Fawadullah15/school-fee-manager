"""
Isolated, pluggable SMS notifications module for School Fee Management System.
Operates via hardware GSM/LTE modem without cloud SaaS dependencies.
"""

from backend.app.modules.sms.router import router as sms_router
from backend.app.modules.sms.service import sms_service
from backend.app.modules.sms.events import notify_payment_recorded

__all__ = ["sms_router", "sms_service", "notify_payment_recorded"]
