"use client";
import { useLanguage } from "@/lib/i18n-context";

/**
 * Whole-site theme provider. Source of truth is the per-school
 * /customization/theme record; tokens are applied as CSS variables
 * on <html>, so admin pages, portals, landing and login all follow.
 * Preview edits apply live to the whole UI; Discard restores saved.
 *
 * Reaching every shell (Phase 2):
 * - The last loaded school theme is cached in localStorage and
 *   applied immediately on mount, so the public role chooser, staff
 *   login and landing show the school colours before sign-in.
 * - After sign-in the theme reloads with whichever session exists:
 *   staff token, or a teacher/student/parent portal token.
 * - If the URL/localStorage names a school slug (?school=<slug>),
 *   the public school page is asked for branding/theme defensively.
 * Backend contract still needed for a first visit with no cache and
 * no slug: a public branding endpoint (e.g. GET /public/branding
 * or theme tokens on GET /public/schools/{slug}) returning
 * school_name, logo and the theme token set. Until then a brand-new
 * visitor sees the Mono Pastel default, then the school theme from
 * their first sign-in onwards.
 */
import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  ThemeColors, DEFAULT_THEME_COLORS, isValidHexColor, formatHexColor,
  applyThemeToDom, generateHoverColor, themeContrastWarnings,
} from "@/lib/theme-utils";
import { getTheme, updateTheme, getPublicSchoolPage, getPublicSchoolBranding } from "@/lib/phase7b-api";
import { getAuthToken, getApiBaseUrl, fetchWithTimeout } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

interface ThemeContextType {
  theme: ThemeColors;
  previewTheme: ThemeColors;
  setPreviewColor: (key: keyof ThemeColors, value: string | number) => void;
  setPreviewTheme: (t: ThemeColors) => void;
  resetPreviewToSaved: () => void;
  saveTheme: (customTheme?: ThemeColors) => Promise<boolean>;
  resetToDefault: () => Promise<boolean>;
  isLoading: boolean;
  isSaving: boolean;
  hasUnsavedChanges: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

const COLOR_KEYS: (keyof ThemeColors)[] = [
  "primary_color", "primary_hover_color", "secondary_color", "accent_color",
  "sidebar_color", "sidebar_active_color", "background_color", "card_color",
  "text_color", "chart_pink", "chart_blue", "chart_green",
  "chart_lavender", "chart_amber",
];

const THEME_CACHE_KEY = "sfm_theme_cache";
const PORTAL_TOKEN_KEYS = ["sfm_teacher_token", "sfm_student_token", "sfm_parent_token"];

function cacheTheme(t: ThemeColors) {
  try { localStorage.setItem(THEME_CACHE_KEY, JSON.stringify(t)); } catch { /* ignore */ }
}
function readCachedTheme(): ThemeColors | null {
  try {
    const raw = localStorage.getItem(THEME_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    // Validate through the same path as API data.
    return fromApi({ ...parsed, tokens: parsed });
  } catch { return null; }
}
function anySessionToken(): string | null {
  const staff = getAuthToken();
  if (staff) return staff;
  try {
    for (const k of PORTAL_TOKEN_KEYS) {
      const v = localStorage.getItem(k);
      if (v) return v;
    }
  } catch { /* ignore */ }
  return null;
}

function fromApi(data: any): ThemeColors {
  const t = (data?.tokens || {}) as Record<string, unknown>;
  const pick = (key: keyof ThemeColors, apiVal?: string) => {
    const v = (apiVal as string) || (t[key] as string) || "";
    return formatHexColor(v) || (DEFAULT_THEME_COLORS[key] as string);
  };
  return {
    primary_color: pick("primary_color", data?.primary_color),
    primary_hover_color: pick("primary_hover_color"),
    secondary_color: pick("secondary_color", data?.secondary_color),
    accent_color: pick("accent_color", data?.accent_color),
    sidebar_color: pick("sidebar_color"),
    sidebar_active_color: pick("sidebar_active_color"),
    background_color: pick("background_color", data?.background_color),
    card_color: pick("card_color"),
    text_color: pick("text_color", data?.text_color),
    chart_pink: pick("chart_pink"),
    chart_blue: pick("chart_blue"),
    chart_green: pick("chart_green"),
    chart_lavender: pick("chart_lavender"),
    chart_amber: pick("chart_amber"),
    radius_px: typeof t.radius_px === "number" ? t.radius_px : DEFAULT_THEME_COLORS.radius_px,
    is_custom: true,
  };
}

function toApi(t: ThemeColors) {
  return {
    primary_color: formatHexColor(t.primary_color),
    secondary_color: formatHexColor(t.secondary_color),
    accent_color: formatHexColor(t.accent_color),
    background_color: formatHexColor(t.background_color),
    text_color: formatHexColor(t.text_color),
    tokens: {
      primary_hover_color: formatHexColor(t.primary_hover_color),
      sidebar_color: formatHexColor(t.sidebar_color),
      sidebar_active_color: formatHexColor(t.sidebar_active_color),
      card_color: formatHexColor(t.card_color),
      chart_pink: formatHexColor(t.chart_pink),
      chart_blue: formatHexColor(t.chart_blue),
      chart_green: formatHexColor(t.chart_green),
      chart_lavender: formatHexColor(t.chart_lavender),
      chart_amber: formatHexColor(t.chart_amber),
      radius_px: t.radius_px,
    },
  };
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { tl, tlf } = useLanguage();
  const [theme, setTheme] = useState<ThemeColors>(DEFAULT_THEME_COLORS);
  const [previewTheme, setPreview] = useState<ThemeColors>(DEFAULT_THEME_COLORS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const { success, error: toastError, warning } = useToast();

  const load = useCallback(async () => {
    // 1) Last-known school theme first: public chooser/login/landing
    //    and portals must not flash the default when we know better.
    const cached = readCachedTheme();
    if (cached) {
      setTheme(cached); setPreview(cached); applyThemeToDom(cached);
    }
    try {
      const staff = getAuthToken();
      let data: any = null;
      if (staff) {
        data = await getTheme();
        // Cache the school name for the public chooser (it reads
        // sfm_school_name; nothing set it before).
        fetchWithTimeout(`${getApiBaseUrl()}/school-profile`, {
          headers: { Authorization: `Bearer ${staff}` },
        }).then(async (r) => {
          if (!r.ok) return;
          const profile = await r.json().catch(() => null);
          if (profile?.school_name) {
            try {
              localStorage.setItem("sfm_school_name", profile.school_name);
              if (profile.slug || profile.school_slug)
                localStorage.setItem("sfm_school_slug", profile.slug || profile.school_slug);
            } catch { /* ignore */ }
          }
        }).catch(() => {});
      } else {
        const portal = anySessionToken();
        if (portal) {
          // Portal session: ask for the school theme with that token.
          // If the backend only allows staff here this fails quietly
          // and the cached theme stays (contract note in header).
          const r = await fetchWithTimeout(`${getApiBaseUrl()}/customization/theme`, {
            headers: { Authorization: `Bearer ${portal}` },
          });
          if (r.ok) data = await r.json().catch(() => null);
        }
        if (!data) {
          // Public visit naming a school: defensive branding fetch.
          let slug = "";
          try {
            slug = new URLSearchParams(window.location.search).get("school") ||
              localStorage.getItem("sfm_school_slug") || "";
          } catch { /* ignore */ }
          if (slug) {
            const page: any = await getPublicSchoolBranding(slug).catch(() => null)
              || await getPublicSchoolPage(slug).catch(() => null);
            const branding = page?.theme || page?.branding || page?.school?.theme;
            if (branding) data = branding;
            const name = page?.school_name || page?.school?.name || page?.name;
            if (name) { try { localStorage.setItem("sfm_school_name", name); } catch { /* ignore */ } }
          }
        }
      }
      if (data) {
        const loaded = fromApi(data);
        setTheme(loaded); setPreview(loaded); applyThemeToDom(loaded);
        cacheTheme(loaded);
      } else if (!cached) {
        setTheme(DEFAULT_THEME_COLORS); setPreview(DEFAULT_THEME_COLORS);
        applyThemeToDom(DEFAULT_THEME_COLORS);
      }
    } catch {
      // Offline / signed out: keep cached theme, else Mono Pastel.
      if (!cached) {
        setTheme(DEFAULT_THEME_COLORS); setPreview(DEFAULT_THEME_COLORS);
        applyThemeToDom(DEFAULT_THEME_COLORS);
      }
    } finally { setIsLoading(false); }
  }, []);

  useEffect(() => {
    load();
    // Sign-in happens without a page reload and same-tab localStorage
    // writes fire no storage event, so watch for a session appearing
    // (staff or any portal) and reload the school theme then.
    let lastToken = anySessionToken();
    const id = setInterval(() => {
      const now = anySessionToken();
      if (now !== lastToken) { lastToken = now; load(); }
    }, 2000);
    const onStorage = (e: StorageEvent) => {
      if (e.key === "school_fee_auth_token" || (e.key && PORTAL_TOKEN_KEYS.includes(e.key))) load();
    };
    window.addEventListener("storage", onStorage);
    return () => { clearInterval(id); window.removeEventListener("storage", onStorage); };
  }, [load]);

  const setPreviewTheme = useCallback((t: ThemeColors) => {
    setPreview(t); applyThemeToDom(t);
  }, []);

  const setPreviewColor = useCallback((key: keyof ThemeColors, value: string | number) => {
    setPreview((prev) => {
      const updated = { ...prev, [key]: value } as ThemeColors;
      if (key === "primary_color" && typeof value === "string" && isValidHexColor(value)) {
        updated.primary_hover_color = generateHoverColor(value);
      }
      applyThemeToDom(updated);
      return updated;
    });
  }, []);

  const resetPreviewToSaved = useCallback(() => {
    setPreview(theme); applyThemeToDom(theme);
  }, [theme]);

  const hasUnsavedChanges =
    COLOR_KEYS.some((k) =>
      String(previewTheme[k]).toUpperCase() !== String(theme[k]).toUpperCase()) ||
    previewTheme.radius_px !== theme.radius_px;

  const saveTheme = async (customTheme?: ThemeColors): Promise<boolean> => {
    const target = customTheme || previewTheme;
    for (const k of COLOR_KEYS) {
      if (!isValidHexColor(String(target[k]))) {
        toastError(tl("Invalid colour"), tlf("Please enter a valid hex colour for {0} (e.g. #101114).", k.replaceAll("_", " ")));
        return false;
      }
    }
    const warnings = themeContrastWarnings(target);
    try {
      setIsSaving(true);
      const saved = fromApi(await updateTheme(toApi(target)));
      setTheme(saved); setPreview(saved); applyThemeToDom(saved); cacheTheme(saved);
      success(tl("Theme saved"), tl("The whole website now uses these colours for your school."));
      if (warnings.length) warning(tl("Contrast check"), warnings[0]);
      return true;
    } catch (err: any) {
      toastError(tl("Unable to save theme"), err?.message || tl("Your previous colours remain unchanged."));
      applyThemeToDom(theme);
      return false;
    } finally { setIsSaving(false); }
  };

  const resetToDefault = async (): Promise<boolean> => {
    const ok = await saveTheme({ ...DEFAULT_THEME_COLORS });
    if (ok) success(tl("Theme reset"), tl("Mono Pastel default restored for the whole website."));
    return ok;
  };

  return (
    <ThemeContext.Provider value={{
      theme, previewTheme, setPreviewColor, setPreviewTheme,
      resetPreviewToSaved, saveTheme, resetToDefault,
      isLoading, isSaving, hasUnsavedChanges,
    }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};
