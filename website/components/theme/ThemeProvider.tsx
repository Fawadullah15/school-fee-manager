"use client";

/**
 * Whole-site theme provider. Source of truth is the per-school
 * /customization/theme record; tokens are applied as CSS variables
 * on <html>, so admin pages, portals, landing and login all follow.
 * Preview edits apply live to the whole UI; Discard restores saved.
 */
import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  ThemeColors, DEFAULT_THEME_COLORS, isValidHexColor, formatHexColor,
  applyThemeToDom, generateHoverColor, themeContrastWarnings,
} from "@/lib/theme-utils";
import { getTheme, updateTheme } from "@/lib/phase7b-api";
import { getAuthToken } from "@/lib/api";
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
  const [theme, setTheme] = useState<ThemeColors>(DEFAULT_THEME_COLORS);
  const [previewTheme, setPreview] = useState<ThemeColors>(DEFAULT_THEME_COLORS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const { success, error: toastError, warning } = useToast();

  const load = useCallback(async () => {
    try {
      const loaded = fromApi(await getTheme());
      setTheme(loaded); setPreview(loaded); applyThemeToDom(loaded);
    } catch {
      // Logged out / offline: Mono Pastel default everywhere.
      setTheme(DEFAULT_THEME_COLORS); setPreview(DEFAULT_THEME_COLORS);
      applyThemeToDom(DEFAULT_THEME_COLORS);
    } finally { setIsLoading(false); }
  }, []);

  useEffect(() => {
    // Theme settings need staff auth; fetching signed-out only 401s on
    // the login screen. Load once a token exists (login has no reload).
    if (getAuthToken()) { load(); return; }
    setIsLoading(false);
    const id = setInterval(() => {
      if (getAuthToken()) { clearInterval(id); load(); }
    }, 2000);
    return () => clearInterval(id);
  }, [load]);
  // Re-load after login/logout so the school theme follows the session.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === "school_fee_auth_token") load();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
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
        toastError("Invalid colour", `Please enter a valid hex colour for ${k.replaceAll("_", " ")} (e.g. #101114).`);
        return false;
      }
    }
    const warnings = themeContrastWarnings(target);
    try {
      setIsSaving(true);
      const saved = fromApi(await updateTheme(toApi(target)));
      setTheme(saved); setPreview(saved); applyThemeToDom(saved);
      success("Theme saved", "The whole website now uses these colours for your school.");
      if (warnings.length) warning("Contrast check", warnings[0]);
      return true;
    } catch (err: any) {
      toastError("Unable to save theme", err?.message || "Your previous colours remain unchanged.");
      applyThemeToDom(theme);
      return false;
    } finally { setIsSaving(false); }
  };

  const resetToDefault = async (): Promise<boolean> => {
    const ok = await saveTheme({ ...DEFAULT_THEME_COLORS });
    if (ok) success("Theme reset", "Mono Pastel default restored for the whole website.");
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
