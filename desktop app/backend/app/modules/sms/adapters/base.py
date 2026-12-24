from abc import ABC, abstractmethod
from typing import List, Optional, Tuple, Dict, Any


class BaseSMSAdapter(ABC):
    """
    Abstract interface for SMS dispatch adapters.
    Ensures total abstraction between high-level SMS service logic
    and low-level communication protocols (GSM AT Commands, Serial ports, or Cloud APIs).
    """

    @abstractmethod
    def check_connection(self, port: str = "AUTO", baud_rate: int = 9600) -> Dict[str, Any]:
        """
        Check connectivity with the SMS hardware/provider.
        Returns hardware status dictionary.
        """
        pass

    @abstractmethod
    def send_sms(
        self,
        recipient: str,
        message: str,
        port: str = "AUTO",
        baud_rate: int = 9600,
    ) -> Tuple[bool, Optional[str]]:
        """
        Transmit an SMS to a single recipient.
        Returns: (success: bool, error_or_message_id: Optional[str])
        """
        pass

    @abstractmethod
    def list_available_ports(self) -> List[str]:
        """
        Scan and return available hardware serial COM ports.
        """
        pass
