import time
import threading
import logging
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy.orm import Session

from backend.app.db.session import SessionLocal
from backend.app.modules.sms.models import SMSMessage
from backend.app.modules.sms.adapters.gsm import GSMModemAdapter

logger = logging.getLogger(__name__)


class SMSQueueEngine:
    """
    Local asynchronous queue processor for SMS messages.
    Ensures that slow serial/hardware operations never block user-facing endpoints.
    """

    def __init__(self):
        self._is_processing = False
        self._lock = threading.Lock()
        self.adapter = GSMModemAdapter()

    def process_pending_messages(
        self,
        db: Session,
        com_port: str = "AUTO",
        baud_rate: int = 9600,
    ) -> int:
        """
        Processes pending SMS messages in the database in a controlled, safe sequence.
        Halts immediately if the GSM modem becomes unavailable without marking unsent items as failed.
        """
        sent_count = 0

        while True:
            # Fetch pending batch of messages in FIFO order
            pending_messages = (
                db.query(SMSMessage)
                .filter(
                    SMSMessage.status.in_(["Pending", "Sending"]),
                    SMSMessage.attempt_count < SMSMessage.max_retries,
                )
                .order_by(SMSMessage.id.asc())
                .limit(20)
                .all()
            )

            if not pending_messages:
                break

            # Pre-check hardware connection availability
            status_check = self.adapter.check_connection(port=com_port, baud_rate=baud_rate)
            if not status_check.get("is_connected", False):
                logger.warning("GSM modem is disconnected or unavailable. Halting SMS queue processing.")
                break

            for msg in pending_messages:
                msg.status = "Sending"
                msg.attempt_count += 1
                db.commit()

                try:
                    success, result_or_err = self.adapter.send_sms(
                        recipient=msg.recipient,
                        message=msg.message,
                        port=com_port,
                        baud_rate=baud_rate,
                    )

                    if success:
                        msg.status = "Sent"
                        msg.sent_at = datetime.now(timezone.utc)
                        msg.last_error = None
                        sent_count += 1
                    else:
                        # Check if failure was a hardware disconnect/serial error
                        err_str = str(result_or_err or "")
                        if "Serial communication" in err_str or "Hardware unavailable" in err_str:
                            msg.status = "Pending"
                            msg.attempt_count = max(0, msg.attempt_count - 1)
                            msg.last_error = "GSM modem disconnected during dispatch."
                            db.commit()
                            logger.warning(f"GSM modem disconnected during message {msg.id}. Halting batch.")
                            return sent_count

                        msg.status = "Failed" if msg.attempt_count >= msg.max_retries else "Pending"
                        msg.last_error = result_or_err or "Unknown transmission error"

                except Exception as e:
                    logger.error(f"Error processing SMS ID {msg.id}: {e}")
                    msg.status = "Failed" if msg.attempt_count >= msg.max_retries else "Pending"
                    msg.last_error = str(e)

                db.commit()

                # Controlled inter-message transmission delay (0.3s) to prevent AT buffer saturation
                time.sleep(0.3)

        return sent_count

    def process_queue_async(self, com_port: str = "AUTO", baud_rate: int = 9600):
        """
        Spawns a detached background thread to process pending queue items.
        """
        def _worker():
            with self._lock:
                db = SessionLocal()
                try:
                    self.process_pending_messages(db, com_port=com_port, baud_rate=baud_rate)
                except Exception as e:
                    # Ignore operational errors occurring during pytest session teardown
                    err_msg = str(e)
                    if "no such table" not in err_msg:
                        try:
                            logger.error(f"Background SMS queue worker error: {e}")
                        except Exception:
                            pass
                finally:
                    try:
                        db.close()
                    except Exception:
                        pass

        t = threading.Thread(target=_worker, daemon=True)
        t.start()


sms_queue_engine = SMSQueueEngine()

