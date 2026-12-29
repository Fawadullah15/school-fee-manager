/**
 * Single source of truth for interface language (2026-12-29 defect:
 * English content mirrored inside an Urdu RTL shell).
 *
 * Rule (Fawadullah, 2026-12-29): Urdu selected means the whole
 * software is Urdu; English selected means totally English.
 * Direction is always derived from the language, never stored or
 * set separately: en -> ltr, ur -> rtl.
 *
 * The pre-paint script in app/layout.tsx duplicates
 * normalizeLanguage inline (it must run before any bundle loads);
 * keep the two in sync. tests/test_language_state.mjs guards both.
 */
export type Language = "en" | "ur";

export const LANGUAGE_STORAGE_KEY = "sfm_language";

/** Normalize any stored/legacy value to a supported language.
 *  Accepts older-build variants ("urdu", "ur-PK", "EN", "en-US",
 *  "english"); anything unrecognized returns null so callers fall
 *  back to English and self-heal the stored value. */
export function normalizeLanguage(value: unknown): Language | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (v === "ur" || v === "urdu" || v.startsWith("ur-") || v.startsWith("ur_")) {
    return "ur";
  }
  if (v === "en" || v === "english" || v.startsWith("en-") || v.startsWith("en_")) {
    return "en";
  }
  return null;
}

export function dirForLanguage(language: Language): "ltr" | "rtl" {
  return language === "ur" ? "rtl" : "ltr";
}

/** The language toggle names the other language in the CURRENT
 *  language, so an English screen shows no Urdu script and an
 *  Urdu screen shows the word "English" only as the switch target. */
export function languageToggleLabel(language: Language): string {
  return language === "ur" ? "English" : "Urdu";
}
