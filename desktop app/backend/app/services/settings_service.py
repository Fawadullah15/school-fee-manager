import json
import logging
from sqlalchemy.orm import Session
from backend.app.models.settings import SystemSetting
from backend.app.schemas.settings import (
    ThemeSettings,
    ThemeSettingsUpdate,
    ReceiptSettings,
    ReceiptSettingsUpdate,
    SupportContact,
    SupportContactResponse,
    SupportContactUpdate,
)
from backend.app.core.errors import AppException

logger = logging.getLogger(__name__)

THEME_SETTINGS_KEY = "theme_settings"
RECEIPT_SETTINGS_KEY = "receipt_settings"
SUPPORT_CONTACT_KEY = "support_contact"          # per school (scoped)
SUPPORT_CONTACT_GLOBAL_KEY = "support_contact_global"  # platform fallback


def _scoped_key(db, base_key):
    """Per-school settings key (see db.tenancy.scoped_setting_key)."""
    from backend.app.db.tenancy import scoped_setting_key
    return scoped_setting_key(db, base_key)


def _get_setting(db, base_key):
    key = _scoped_key(db, base_key)
    row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
    return row, key

# Mono Pastel reference default (matches the frontend design layer:
# website/lib/theme-utils.ts DEFAULT_THEME_COLORS and the appearance
# page "Mono Pastel (Default)" preset). Reset returns to this, not to
# the Classic Blue preset.
DEFAULT_THEME = ThemeSettings(
    primary_color="#101114",
    primary_hover_color="#26272C",
    secondary_color="#EEF0F3",
    accent_color="#93C5FD",
)

DEFAULT_RECEIPT_SETTINGS = ReceiptSettings(
    school_name="School Name",
    school_address="",
    school_phone="",
    school_email="",
    school_website="",
    logo_data_url=None,
    receipt_footer="Thank you for your payment. Please retain this receipt for your records.",
    thermal_width="80mm",
)



class SettingsService:
    # ==========================================
    # Theme Settings
    # ==========================================
    @staticmethod
    def get_theme_settings(db: Session) -> ThemeSettings:
        try:
            setting, _key = _get_setting(db, THEME_SETTINGS_KEY)
            if not setting or not setting.value:
                return DEFAULT_THEME.model_copy()

            data = json.loads(setting.value)
            return ThemeSettings(
                primary_color=data.get("primary_color", DEFAULT_THEME.primary_color),
                primary_hover_color=data.get("primary_hover_color", DEFAULT_THEME.primary_hover_color),
                secondary_color=data.get("secondary_color", DEFAULT_THEME.secondary_color),
                accent_color=data.get("accent_color", DEFAULT_THEME.accent_color),
                is_custom=data.get("is_custom", True),
            )
        except Exception as e:
            logger.error(f"Error reading theme settings from database: {e}", exc_info=True)
            return DEFAULT_THEME.model_copy()

    @staticmethod
    def update_theme_settings(db: Session, update_data: ThemeSettingsUpdate) -> ThemeSettings:
        try:
            current = SettingsService.get_theme_settings(db)
            updated_dict = current.model_dump()
            if update_data.primary_color is not None:
                updated_dict["primary_color"] = update_data.primary_color
            if update_data.primary_hover_color is not None:
                updated_dict["primary_hover_color"] = update_data.primary_hover_color
            if update_data.secondary_color is not None:
                updated_dict["secondary_color"] = update_data.secondary_color
            if update_data.accent_color is not None:
                updated_dict["accent_color"] = update_data.accent_color

            is_custom = not (
                updated_dict["primary_color"] == DEFAULT_THEME.primary_color
                and updated_dict["primary_hover_color"] == DEFAULT_THEME.primary_hover_color
                and updated_dict["secondary_color"] == DEFAULT_THEME.secondary_color
                and updated_dict["accent_color"] == DEFAULT_THEME.accent_color
            )
            updated_dict["is_custom"] = is_custom

            new_theme = ThemeSettings(**updated_dict)

            setting, _key = _get_setting(db, THEME_SETTINGS_KEY)
            if not setting:
                setting = SystemSetting(
                    key=_key,
                    value=json.dumps(new_theme.model_dump()),
                )
                db.add(setting)
            else:
                setting.value = json.dumps(new_theme.model_dump())

            db.commit()
            db.refresh(setting)
            logger.info("Successfully updated theme settings in SQLite.")
            return new_theme
        except AppException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Failed to save theme settings in database: {e}", exc_info=True)
            raise AppException(
                "We couldn't save these theme settings to the database. Your previous settings remain safe. Please try again."
            )

    @staticmethod
    def reset_theme_settings(db: Session) -> ThemeSettings:
        try:
            setting, _key = _get_setting(db, THEME_SETTINGS_KEY)
            if setting:
                db.delete(setting)
                db.commit()
            logger.info("Theme settings reset to factory defaults.")
            return DEFAULT_THEME.model_copy()
        except Exception as e:
            db.rollback()
            logger.error(f"Failed to reset theme settings: {e}", exc_info=True)
            raise AppException(
                "We couldn't reset theme settings right now. Your current settings remain safe. Please try again."
            )

    # ==========================================
    # School Branding & Receipt Settings
    # ==========================================
    @staticmethod
    def get_receipt_settings(db: Session) -> ReceiptSettings:
        try:
            setting, _key = _get_setting(db, RECEIPT_SETTINGS_KEY)
            if not setting or not setting.value:
                return DEFAULT_RECEIPT_SETTINGS.model_copy()

            data = json.loads(setting.value)
            return ReceiptSettings(
                school_name=data.get("school_name", DEFAULT_RECEIPT_SETTINGS.school_name),
                school_address=data.get("school_address", DEFAULT_RECEIPT_SETTINGS.school_address),
                school_phone=data.get("school_phone", DEFAULT_RECEIPT_SETTINGS.school_phone),
                school_email=data.get("school_email", DEFAULT_RECEIPT_SETTINGS.school_email),
                school_website=data.get("school_website", DEFAULT_RECEIPT_SETTINGS.school_website),
                logo_data_url=data.get("logo_data_url", DEFAULT_RECEIPT_SETTINGS.logo_data_url),
                receipt_footer=data.get("receipt_footer", DEFAULT_RECEIPT_SETTINGS.receipt_footer),
                thermal_width=data.get("thermal_width", DEFAULT_RECEIPT_SETTINGS.thermal_width),
            )
        except Exception as e:
            logger.error(f"Error reading receipt settings: {e}", exc_info=True)
            return DEFAULT_RECEIPT_SETTINGS.model_copy()

    @staticmethod
    def update_receipt_settings(db: Session, update_data: ReceiptSettingsUpdate) -> ReceiptSettings:
        try:
            current = SettingsService.get_receipt_settings(db)
            updated_dict = current.model_dump()

            if update_data.school_name is not None:
                updated_dict["school_name"] = update_data.school_name.strip()
            if update_data.school_address is not None:
                updated_dict["school_address"] = update_data.school_address.strip()
            if update_data.school_phone is not None:
                updated_dict["school_phone"] = update_data.school_phone.strip()
            if update_data.school_email is not None:
                updated_dict["school_email"] = update_data.school_email.strip() if update_data.school_email else None
            if update_data.school_website is not None:
                updated_dict["school_website"] = update_data.school_website.strip() if update_data.school_website else None
            if update_data.logo_data_url is not None:
                if update_data.logo_data_url:
                    from backend.app.services.school_profile_service import (
                        SchoolProfileService)
                    SchoolProfileService._validate_logo(update_data.logo_data_url)
                from backend.app.core.images import convert_data_uri_to_webp
                updated_dict["logo_data_url"] = convert_data_uri_to_webp(
                    update_data.logo_data_url)
            if update_data.receipt_footer is not None:
                updated_dict["receipt_footer"] = update_data.receipt_footer.strip()
            if update_data.thermal_width is not None:
                updated_dict["thermal_width"] = update_data.thermal_width

            new_settings = ReceiptSettings(**updated_dict)

            setting, _key = _get_setting(db, RECEIPT_SETTINGS_KEY)
            if not setting:
                setting = SystemSetting(
                    key=_key,
                    value=json.dumps(new_settings.model_dump()),
                )
                db.add(setting)
            else:
                setting.value = json.dumps(new_settings.model_dump())

            db.commit()
            db.refresh(setting)
            # Keep school_profile branding synchronized (reverse of the
            # profile -> receipt sync). Written directly to the profile
            # setting row to avoid a service call loop; best-effort so a
            # sync hiccup never fails the receipt save itself.
            try:
                from backend.app.db.tenancy import scoped_setting_key
                profile_key = scoped_setting_key(db, "school_profile")
                prow = (db.query(SystemSetting)
                        .filter(SystemSetting.key == profile_key).first())
                profile = {}
                if prow is not None and prow.value:
                    try:
                        profile = json.loads(prow.value) or {}
                    except ValueError:
                        profile = {}
                profile.update({
                    "school_name": new_settings.school_name,
                    "address": new_settings.school_address,
                    "phone": new_settings.school_phone,
                    "email": new_settings.school_email or "",
                    "website": new_settings.school_website or "",
                    "logo_data": new_settings.logo_data_url,
                    "receipt_footer": new_settings.receipt_footer,
                })
                if prow is None:
                    db.add(SystemSetting(key=profile_key,
                                         value=json.dumps(profile)))
                else:
                    prow.value = json.dumps(profile)
                db.commit()
                from backend.app.core.cache import cache
                cache.invalidate_contains("profile")
            except Exception:
                db.rollback()
                logger.warning("Receipt -> profile branding sync failed",
                               exc_info=True)
            logger.info("Successfully updated school branding and receipt settings in SQLite.")
            return new_settings
        except AppException:
            db.rollback()
            raise
        except Exception as e:
            db.rollback()
            logger.error(f"Failed to update receipt settings: {e}", exc_info=True)
            raise AppException("Unable to save receipt branding settings. Please try again.", status_code=500)

    # ==========================================
    # Support contact (per school + platform fallback)
    # ==========================================
    @staticmethod
    def _read_support_contact(db, key):
        row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if not row or not row.value:
            return None
        try:
            contact = SupportContact(**json.loads(row.value))
        except Exception:
            logger.warning("Unreadable support contact at %s", key)
            return None
        return None if contact.is_empty() else contact

    @staticmethod
    def get_support_contact(db: Session) -> SupportContactResponse:
        school = SettingsService._read_support_contact(
            db, _scoped_key(db, SUPPORT_CONTACT_KEY))
        global_contact = SettingsService._read_support_contact(
            db, SUPPORT_CONTACT_GLOBAL_KEY)
        effective = school or global_contact
        return SupportContactResponse(
            school=school, global_contact=global_contact,
            effective=effective,
            source=("school" if school else
                    "global" if global_contact else None))

    @staticmethod
    def update_support_contact(db: Session, update_data: SupportContactUpdate,
                               scope: str = "school") -> SupportContactResponse:
        key = (SUPPORT_CONTACT_GLOBAL_KEY if scope == "global"
               else _scoped_key(db, SUPPORT_CONTACT_KEY))
        current = SettingsService._read_support_contact(db, key) \
            or SupportContact()
        data = current.model_dump()
        for field, value in update_data.model_dump(exclude_unset=True).items():
            if value is not None:
                data[field] = value.strip()
        contact = SupportContact(**data)
        row = db.query(SystemSetting).filter(SystemSetting.key == key).first()
        if contact.is_empty():
            if row is not None:
                db.delete(row)
        elif row is None:
            db.add(SystemSetting(key=key, value=json.dumps(contact.model_dump())))
        else:
            row.value = json.dumps(contact.model_dump())
        db.commit()
        return SettingsService.get_support_contact(db)


settings_service = SettingsService()

