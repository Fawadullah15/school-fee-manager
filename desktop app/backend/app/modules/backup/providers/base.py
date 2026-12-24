from abc import ABC, abstractmethod
from typing import List, Optional, Tuple, Dict, Any


class BaseStorageProvider(ABC):
    """
    Abstract interface for database backup storage providers.
    Ensures storage providers (Local filesystem, Google Drive, future NAS)
    are completely decoupled from backup verification and restore workflows.
    """

    @abstractmethod
    def save_backup(
        self,
        source_db_path: str,
        filename: str,
    ) -> Tuple[bool, str, Optional[str]]:
        """
        Transfers or copies the live database into backup storage.
        Returns: (success: bool, file_path_or_id: str, error_message: Optional[str])
        """
        pass

    @abstractmethod
    def list_backups(self) -> List[Dict[str, Any]]:
        """
        Enumerates stored backup files in this provider.
        """
        pass

    @abstractmethod
    def delete_backup(self, file_identifier: str) -> bool:
        """
        Deletes a single backup file by path or cloud file ID.
        """
        pass

    @abstractmethod
    def get_backup(self, file_identifier: str, target_local_path: str) -> bool:
        """
        Retrieves a backup file to a local destination path for verification or restore.
        """
        pass

    @abstractmethod
    def get_storage_info(self) -> Dict[str, Any]:
        """
        Returns capacity, free space, and connectivity status.
        """
        pass
