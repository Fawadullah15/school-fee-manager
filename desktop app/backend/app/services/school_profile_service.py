import json
import logging
from typing import Dict, Any, Optional
from datetime import datetime, timezone
from sqlalchemy.orm import Session

from backend.app.models.settings import SystemSetting
from backend.app.schemas.school_profile import (
    SchoolProfile,
    SchoolProfileUpdate,
    SecuritySettings,
    SecuritySettingsUpdate,
)
from backend.app.services.audit_service import audit_service
from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)

PROFILE_KEY = "school_profile"
SECURITY_KEY = "security_settings"


def _profile_key(db):
    """Per-school profile/branding key; legacy row = default school."""
    from backend.app.db.tenancy import scoped_setting_key
    return scoped_setting_key(db, PROFILE_KEY)


def _security_key(db):
    """Per-school security policy key; legacy row = default school."""
    from backend.app.db.tenancy import scoped_setting_key
    return scoped_setting_key(db, SECURITY_KEY)


class SchoolProfileService:
    """
    Centralized service for institutional metadata, branding, logo storage, and security policies.
    Serves as the single source of truth for receipts, vouchers, and reports.
    """

    # ==========================================
    # 1. School Profile & Branding
    # ==========================================
    @staticmethod
    def get_profile(db: Session) -> SchoolProfile:
        # Per-school key, 60s TTL. (The profile row itself is
        # installation-global by design; writes invalidate every
        # school's cached copy via invalidate_contains.)
        from backend.app.core.cache import cache, school_key
        from backend.app.db.tenancy import active_tenant
        key = school_key(active_tenant(db), "profile")
        cached = cache.get(key)
        if cached is not None:
            return cached.model_copy(deep=True)
        setting = db.query(SystemSetting).filter(SystemSetting.key == _profile_key(db)).first()
        if not setting or not setting.value:
            default_profile = SchoolProfile()
            SchoolProfileService._save_setting(db, _profile_key(db), default_profile.model_dump())
            cache.set(key, default_profile.model_copy(deep=True), ttl=60.0)
            return default_profile

        try:
            data = json.loads(setting.value)
            profile = SchoolProfile(**data)
        except Exception as e:
            logger.warning(f"Failed to parse school profile JSON: {e}")
            return SchoolProfile()
        cache.set(key, profile.model_copy(deep=True), ttl=60.0)
        return profile

    @staticmethod
    def update_profile(
        db: Session,
        data: SchoolProfileUpdate,
        updated_by: str = "Administrator",
    ) -> SchoolProfile:
        current = SchoolProfileService.get_profile(db)
        updated_dict = current.model_dump()

        for k, v in data.model_dump(exclude_unset=True).items():
            if v is not None:
                updated_dict[k] = v
        if updated_dict.get("logo_data"):
            SchoolProfileService._validate_logo(updated_dict["logo_data"])
            from backend.app.core.images import convert_data_uri_to_webp
            updated_dict["logo_data"] = convert_data_uri_to_webp(
                updated_dict["logo_data"])

        SchoolProfileService._save_setting(db, _profile_key(db), updated_dict)

        # Keep receipt_settings branding synchronized
        try:
            from backend.app.schemas.settings import ReceiptSettingsUpdate
            from backend.app.services.settings_service import settings_service
            rec_update = ReceiptSettingsUpdate(
                school_name=updated_dict.get("school_name"),
                school_address=updated_dict.get("address"),
                school_phone=updated_dict.get("phone"),
                school_email=updated_dict.get("email"),
                school_website=updated_dict.get("website"),
                logo_data_url=updated_dict.get("logo_data"),
                receipt_footer=updated_dict.get("receipt_footer"),
            )
            settings_service.update_receipt_settings(db, rec_update)
        except Exception:
            pass

        audit_service.log_event(
            db=db,
            action="PROFILE_UPDATED",
            module="SETTINGS",
            username=updated_by,
            details=f"Updated school profile '{updated_dict.get('school_name')}'.",
            status="SUCCESS",
        )

        return SchoolProfile(**updated_dict)


    @staticmethod
    def _validate_logo(logo_data: str):
        """Raster data URIs only, max ~2MB. SVG is rejected: a stored
        SVG can carry script and must never be served as a logo."""
        prefixes = ("data:image/png;base64,", "data:image/jpeg;base64,",
                    "data:image/jpg;base64,", "data:image/webp;base64,",
                    "data:image/gif;base64,")
        if not isinstance(logo_data, str) or not logo_data.startswith(prefixes):
            raise AppException(
                "Logo must be a PNG, JPG, WebP or GIF image.", status_code=400)
        if len(logo_data) > 3 * 1024 * 1024:
            raise AppException("Logo image file size exceeds the 2MB limit.",
                               status_code=400)
        # The declared type must match the actual bytes: a script/HTML
        # payload wearing a PNG prefix must never be stored as a logo.
        import base64 as _b64
        try:
            raw = _b64.b64decode(logo_data.split(",", 1)[1], validate=True)
        except Exception:
            raise AppException("Logo image data is not valid base64.",
                               status_code=400)
        magic_ok = (
            (logo_data.startswith("data:image/png") and raw.startswith(b"\x89PNG\r\n\x1a\n"))
            or (logo_data.startswith(("data:image/jpeg", "data:image/jpg"))
                and raw.startswith(b"\xff\xd8\xff"))
            or (logo_data.startswith("data:image/gif")
                and raw[:6] in (b"GIF87a", b"GIF89a"))
            or (logo_data.startswith("data:image/webp")
                and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"))
        if not magic_ok:
            raise AppException(
                "Logo file content does not match its image type.",
                status_code=400)

    @staticmethod
    def upload_logo(
        db: Session,
        logo_data: str,
        updated_by: str = "Administrator",
    ) -> SchoolProfile:
        # Validate base64 image prefix
        valid_prefixes = (
            "data:image/png;base64,",
            "data:image/jpeg;base64,",
            "data:image/jpg;base64,",
            "data:image/webp;base64,",
            "data:image/gif;base64,",
        )
        if not any(logo_data.startswith(prefix) for prefix in valid_prefixes) or len(logo_data) < 30:
            raise AppException("Invalid image data format. Please upload a PNG, JPG, or WebP image.", status_code=400)

        # Check approximate size (max 2MB = ~2.8MB base64 string)
        if len(logo_data) > 3 * 1024 * 1024:
            raise AppException("Logo image file size exceeds the 2MB limit.", status_code=400)

        from backend.app.core.images import convert_data_uri_to_webp
        profile = SchoolProfileService.get_profile(db)
        profile_dict = profile.model_dump()
        # PNG/JPG -> WebP (dimension-capped) when Pillow is available;
        # original stored unchanged otherwise. SVG kept as-is.
        profile_dict["logo_data"] = convert_data_uri_to_webp(logo_data)

        SchoolProfileService._save_setting(db, _profile_key(db), profile_dict)

        audit_service.log_event(
            db=db,
            action="LOGO_UPLOADED",
            module="SETTINGS",
            username=updated_by,
            details="Uploaded new institutional logo.",
            status="SUCCESS",
        )

        return SchoolProfile(**profile_dict)

    @staticmethod
    def remove_logo(
        db: Session,
        updated_by: str = "Administrator",
    ) -> SchoolProfile:
        profile = SchoolProfileService.get_profile(db)
        profile_dict = profile.model_dump()
        profile_dict["logo_data"] = None

        SchoolProfileService._save_setting(db, _profile_key(db), profile_dict)

        audit_service.log_event(
            db=db,
            action="LOGO_REMOVED",
            module="SETTINGS",
            username=updated_by,
            details="Removed institutional logo.",
            status="SUCCESS",
        )

        return SchoolProfile(**profile_dict)

    # ==========================================
    # 2. Security Settings
    # ==========================================
    @staticmethod
    def get_security_settings(db: Session) -> SecuritySettings:
        setting = db.query(SystemSetting).filter(SystemSetting.key == _security_key(db)).first()
        if not setting or not setting.value:
            default_sec = SecuritySettings()
            SchoolProfileService._save_setting(db, _security_key(db), default_sec.model_dump())
            return default_sec

        try:
            data = json.loads(setting.value)
            return SecuritySettings(**data)
        except Exception as e:
            logger.warning(f"Failed to parse security settings JSON: {e}")
            return SecuritySettings()

    @staticmethod
    def update_security_settings(
        db: Session,
        data: SecuritySettingsUpdate,
        updated_by: str = "Administrator",
    ) -> SecuritySettings:
        current = SchoolProfileService.get_security_settings(db)
        updated_dict = current.model_dump()

        for k, v in data.model_dump(exclude_unset=True).items():
            if v is not None:
                updated_dict[k] = v

        SchoolProfileService._save_setting(db, _security_key(db), updated_dict)

        audit_service.log_event(
            db=db,
            action="SECURITY_SETTINGS_UPDATED",
            module="SETTINGS",
            username=updated_by,
            details="Updated institutional password and session security policies.",
            status="SUCCESS",
        )

        return SecuritySettings(**updated_dict)

    @staticmethod
    def _save_setting(db: Session, key: str, value_dict: Dict[str, Any]):
        if key.startswith(PROFILE_KEY):
            from backend.app.core.cache import cache
            cache.invalidate_contains(":profile")
        setting = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        val_str = json.dumps(value_dict)
        if setting:
            setting.value = val_str
            setting.updated_at = datetime.now(timezone.utc)
        else:
            setting = SystemSetting(key=key, value=val_str)
            db.add(setting)
        db.commit()


school_profile_service = SchoolProfileService()
