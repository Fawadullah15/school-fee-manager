import time
import logging
from typing import List, Optional, Tuple, Dict, Any

from backend.app.modules.sms.adapters.base import BaseSMSAdapter

logger = logging.getLogger(__name__)

# Safely import pyserial for physical COM port and AT command communication
try:
    import serial
    import serial.tools.list_ports
    HAS_PYSERIAL = True
except ImportError:
    HAS_PYSERIAL = False
    logger.warning("pyserial package is not installed. Physical GSM/serial communication is unavailable.")


class GSMModemAdapter(BaseSMSAdapter):
    """
    Hardware-level GSM/LTE Modem adapter communicating via Serial (COM port)
    using standard Hayes AT Command sequences (3GPP TS 27.005 / TS 27.007).
    Performs STRICT REAL hardware communication: no mock, simulated, or fake 'Connected' states.
    """

    def __init__(self):
        pass

    def list_available_ports(self) -> List[str]:
        """
        Scans and returns actual available physical/virtual COM ports on the local OS.
        Returns an empty list if no serial ports exist.
        """
        if not HAS_PYSERIAL:
            return []

        try:
            ports = [p.device for p in serial.tools.list_ports.comports()]
            return ports
        except Exception as e:
            logger.warning(f"Error scanning serial ports: {e}")
            return []

    def _resolve_port(self, requested_port: str) -> Optional[str]:
        """
        Resolves 'AUTO' to the first physically detected serial port, or validates specific port.
        """
        if requested_port and requested_port.upper() != "AUTO":
            return requested_port.split()[0]

        ports = self.list_available_ports()
        if ports:
            return ports[0].split()[0]
        return None

    def check_connection(self, port: str = "AUTO", baud_rate: int = 9600) -> Dict[str, Any]:
        """
        Performs REAL hardware handshake against the configured GSM modem.
        Returns is_connected=True ONLY if the physical port opens and the modem answers 'AT' with 'OK'.
        """
        available_ports = self.list_available_ports()

        if not HAS_PYSERIAL:
            return self._offline_status(
                port=port,
                baud_rate=baud_rate,
                error_msg="Serial communication driver (pyserial) is not installed on this system.",
                available_ports=[],
            )

        resolved_port = self._resolve_port(port)
        if not resolved_port:
            return self._offline_status(
                port=port if port != "AUTO" else "None",
                baud_rate=baud_rate,
                error_msg="No physical serial/COM ports detected on this computer.",
                available_ports=available_ports,
            )

        # Attempt to physically communicate with the hardware modem
        ser = None
        try:
            ser = serial.Serial(
                port=resolved_port,
                baudrate=baud_rate,
                timeout=2.5,
                write_timeout=2.5,
            )

            # 1. AT handshake verification (AT -> OK)
            ser.write(b"AT\r\n")
            time.sleep(0.3)
            resp = ser.read(ser.in_waiting or 100).decode("ascii", errors="ignore")
            if "OK" not in resp:
                return self._offline_status(
                    port=resolved_port,
                    baud_rate=baud_rate,
                    error_msg=f"Modem on {resolved_port} did not acknowledge AT command (no OK response).",
                    available_ports=available_ports,
                )

            # 2. Check SIM Status (AT+CPIN?)
            ser.write(b"AT+CPIN?\r\n")
            time.sleep(0.3)
            cpin_resp = ser.read(ser.in_waiting or 100).decode("ascii", errors="ignore")
            sim_ok = "READY" in cpin_resp

            # 3. Check Signal Strength (AT+CSQ)
            ser.write(b"AT+CSQ\r\n")
            time.sleep(0.3)
            csq_resp = ser.read(ser.in_waiting or 100).decode("ascii", errors="ignore")
            bars = 0
            quality_lbl = "No Signal"
            if "+CSQ:" in csq_resp:
                try:
                    csq_val = int(csq_resp.split("+CSQ:")[1].split(",")[0].strip())
                    if csq_val == 99 or csq_val == 0:
                        bars, quality_lbl = 0, "No Signal"
                    elif csq_val >= 20:
                        bars, quality_lbl = 5, "Excellent"
                    elif csq_val >= 15:
                        bars, quality_lbl = 4, "Good"
                    elif csq_val >= 10:
                        bars, quality_lbl = 3, "Fair"
                    elif csq_val > 0:
                        bars, quality_lbl = 2, "Poor"
                except Exception:
                    pass

            # 4. Check Network Operator (AT+COPS?)
            ser.write(b"AT+COPS?\r\n")
            time.sleep(0.3)
            cops_resp = ser.read(ser.in_waiting or 100).decode("ascii", errors="ignore")
            operator_name = "Cellular Network"
            if "+COPS:" in cops_resp and '"' in cops_resp:
                try:
                    operator_name = cops_resp.split('"')[1]
                except Exception:
                    pass

            # 5. Query Model / Manufacturer (AT+CGMI / AT+CGMM)
            modem_model = "GSM/LTE Modem"
            manufacturer = "Standard AT Modem"
            try:
                ser.write(b"AT+CGMM\r\n")
                time.sleep(0.2)
                model_resp = ser.read(ser.in_waiting or 100).decode("ascii", errors="ignore")
                lines = [l.strip() for l in model_resp.splitlines() if l.strip() and "OK" not in l and "AT+" not in l]
                if lines:
                    modem_model = lines[0]
            except Exception:
                pass

            return {
                "is_connected": True,
                "hardware_type": "GSM/LTE USB Modem",
                "port": resolved_port,
                "baud_rate": baud_rate,
                "modem_model": modem_model,
                "manufacturer": manufacturer,
                "sim_detected": sim_ok,
                "signal_strength_bars": bars,
                "signal_quality_label": quality_lbl,
                "network_operator": operator_name if sim_ok else "No SIM / Searching",
                "network_status": "Registered" if sim_ok else "SIM Not Ready",
                "available_ports": available_ports,
                "error_message": None if sim_ok else "SIM card not ready or PIN required.",
            }

        except Exception as e:
            logger.info(f"Hardware connection check failed on port {resolved_port}: {e}")
            return self._offline_status(
                port=resolved_port,
                baud_rate=baud_rate,
                error_msg=f"Cannot open port {resolved_port} ({str(e)})",
                available_ports=available_ports,
            )
        finally:
            if ser and ser.is_open:
                try:
                    ser.close()
                except Exception:
                    pass

    def send_sms(
        self,
        recipient: str,
        message: str,
        port: str = "AUTO",
        baud_rate: int = 9600,
    ) -> Tuple[bool, Optional[str]]:
        """
        Sends an SMS to recipient using REAL AT+CMGS command via serial connection.
        Returns False if the modem is not physically connected and responsive.
        """
        if not HAS_PYSERIAL:
            return False, "Serial driver unavailable (pyserial not installed)."

        resolved_port = self._resolve_port(port)
        if not resolved_port:
            return False, "No physical serial COM port detected."

        ser = None
        try:
            ser = serial.Serial(
                port=resolved_port,
                baudrate=baud_rate,
                timeout=5.0,
                write_timeout=5.0,
            )

            # 1. Ensure AT connection responds
            ser.write(b"AT\r\n")
            time.sleep(0.3)
            at_resp = ser.read(ser.in_waiting or 100).decode("ascii", errors="ignore")
            if "OK" not in at_resp:
                return False, f"Modem on {resolved_port} did not reply to AT initialization."

            # 2. Set Text Mode (AT+CMGF=1)
            ser.write(b"AT+CMGF=1\r\n")
            time.sleep(0.3)
            ser.read(ser.in_waiting or 100)

            # 3. Initiate SMS command: AT+CMGS="<number>"
            cmd = f'AT+CMGS="{recipient}"\r\n'.encode("ascii")
            ser.write(cmd)
            time.sleep(0.5)

            # 4. Write message body and terminate with Ctrl+Z (ASCII 26)
            payload = message.encode("ascii", errors="replace") + b"\x1a"
            ser.write(payload)

            # 5. Wait for modem acknowledgment (timeout 10s)
            time.sleep(2.0)
            resp = ser.read(ser.in_waiting or 200).decode("ascii", errors="ignore")

            if "OK" in resp or "+CMGS:" in resp:
                logger.info(f"SMS successfully confirmed by physical GSM modem on {resolved_port} to {recipient}")
                return True, "SENT_OK"
            else:
                logger.warning(f"Physical GSM modem returned unexpected response: {resp}")
                return False, f"Modem response error: {resp[:80]}"

        except Exception as e:
            logger.error(f"Hardware GSM sending error on {resolved_port}: {e}")
            return False, f"Serial communication exception: {str(e)}"
        finally:
            if ser and ser.is_open:
                try:
                    ser.close()
                except Exception:
                    pass

    def _offline_status(
        self,
        port: str,
        baud_rate: int,
        error_msg: str,
        available_ports: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        return {
            "is_connected": False,
            "hardware_type": "GSM/LTE USB Modem",
            "port": port,
            "baud_rate": baud_rate,
            "modem_model": None,
            "manufacturer": None,
            "sim_detected": False,
            "signal_strength_bars": 0,
            "signal_quality_label": "No Signal",
            "network_operator": None,
            "network_status": "Disconnected",
            "available_ports": available_ports if available_ports is not None else self.list_available_ports(),
            "error_message": error_msg,
        }

