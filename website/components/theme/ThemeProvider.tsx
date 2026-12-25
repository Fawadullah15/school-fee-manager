"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  ThemeColors,
  DEFAULT_THEME_COLORS,
  isValidHexColor,
  formatHexColor,
  applyThemeToDom,
  generateHoverColor,
} from "@/lib/theme-utils";
import { getThemeSettings, updateThemeSettings, resetThemeSettings, getAuthToken } from "@/lib/api";
import { useToast } from "@/components/ui/Toast";

interface ThemeContextType {
  theme: ThemeColors;
  previewTheme: ThemeColors;
  setPreviewColor: (key: keyof ThemeColors, value: string) => void;
  resetPreviewToSaved: () => void;
  saveTheme: (customTheme?: ThemeColors) => Promise<boolean>;
  resetToDefault: () => Promise<boolean>;
  isLoading: boolean;
  isSaving: boolean;
  hasUnsavedChanges: boolean;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<ThemeColors>(DEFAULT_THEME_COLORS);
  const [previewTheme, setPreviewTheme] = useState<ThemeColors>(DEFAULT_THEME_COLORS);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const { success, error: toastError, warning } = useToast();

  // Load theme from SQLite backend on mount
  const loadThemeFromBackend = useCallback(async () => {
    try {
      setIsLoading(true);
      const data = await getThemeSettings();
      const loaded: ThemeColors = {
        primary_color: formatHexColor(data.primary_color) || DEFAULT_THEME_COLORS.primary_color,
        primary_hover_color: formatHexColor(data.primary_hover_color) || DEFAULT_THEME_COLORS.primary_hover_color,
        secondary_color: formatHexColor(data.secondary_color) || DEFAULT_THEME_COLORS.secondary_color,
        accent_color: formatHexColor(data.accent_color) || DEFAULT_THEME_COLORS.accent_color,
        is_custom: data.is_custom,
      };
      setTheme(loaded);
      setPreviewTheme(loaded);
      applyThemeToDom(loaded);
    } catch (err: any) {
      console.warn("Could not load customized theme from backend; using default theme:", err.message);
      // Fall back to default colors safely
      setTheme(DEFAULT_THEME_COLORS);
      setPreviewTheme(DEFAULT_THEME_COLORS);
      applyThemeToDom(DEFAULT_THEME_COLORS);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    // Theme settings need staff auth; fetching signed-out only 401s on
    // the login screen. Load once a token exists (login has no reload).
    if (getAuthToken()) {
      loadThemeFromBackend();
      return;
    }
    setIsLoading(false);
    const id = setInterval(() => {
      if (getAuthToken()) {
        clearInterval(id);
        loadThemeFromBackend();
      }
    }, 2000);
    return () => clearInterval(id);
  }, [loadThemeFromBackend]);

  // Update a single color in the live preview state
  const setPreviewColor = useCallback((key: keyof ThemeColors, value: string) => {
    setPreviewTheme((prev) => {
      const updated = { ...prev, [key]: value };
      // Auto-compute hover color if primary color changed and hover wasn't explicitly modified
      if (key === "primary_color" && isValidHexColor(value)) {
        updated.primary_hover_color = generateHoverColor(value);
      }
      return updated;
    });
  }, []);

  const resetPreviewToSaved = useCallback(() => {
    setPreviewTheme(theme);
  }, [theme]);

  // Check if live preview differs from currently saved theme
  const hasUnsavedChanges =
    previewTheme.primary_color.toUpperCase() !== theme.primary_color.toUpperCase() ||
    previewTheme.primary_hover_color.toUpperCase() !== theme.primary_hover_color.toUpperCase() ||
    previewTheme.secondary_color.toUpperCase() !== theme.secondary_color.toUpperCase() ||
    previewTheme.accent_color.toUpperCase() !== theme.accent_color.toUpperCase();

  // Save changes to backend SQLite database
  const saveTheme = async (customTheme?: ThemeColors): Promise<boolean> => {
    const targetTheme = customTheme || previewTheme;

    // Validate all colors before saving
    if (!isValidHexColor(targetTheme.primary_color)) {
      toastError("Invalid Primary Color", "Please enter a valid hex color code (e.g. #2563EB).");
      return false;
    }
    if (!isValidHexColor(targetTheme.primary_hover_color)) {
      toastError("Invalid Hover Color", "Please enter a valid hex color code (e.g. #1D4ED8).");
      return false;
    }
    if (!isValidHexColor(targetTheme.secondary_color)) {
      toastError("Invalid Secondary Color", "Please enter a valid hex color code (e.g. #EFF6FF).");
      return false;
    }
    if (!isValidHexColor(targetTheme.accent_color)) {
      toastError("Invalid Accent Color", "Please enter a valid hex color code (e.g. #06B6D4).");
      return false;
    }

    try {
      setIsSaving(true);
      const updated = await updateThemeSettings({
        primary_color: formatHexColor(targetTheme.primary_color),
        primary_hover_color: formatHexColor(targetTheme.primary_hover_color),
        secondary_color: formatHexColor(targetTheme.secondary_color),
        accent_color: formatHexColor(targetTheme.accent_color),
      });

      const savedTheme: ThemeColors = {
        primary_color: updated.primary_color,
        primary_hover_color: updated.primary_hover_color,
        secondary_color: updated.secondary_color,
        accent_color: updated.accent_color,
        is_custom: updated.is_custom,
      };

      setTheme(savedTheme);
      setPreviewTheme(savedTheme);
      applyThemeToDom(savedTheme);
      success("Theme Saved Successfully", "Application colors have been updated and saved.");
      return true;
    } catch (err: any) {
      toastError("Unable to Save Theme", err?.message || "Failed to save theme settings to database. Your previous colors remain unchanged.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  // Reset to default factory colors
  const resetToDefault = async (): Promise<boolean> => {
    try {
      setIsSaving(true);
      await resetThemeSettings();
      setTheme(DEFAULT_THEME_COLORS);
      setPreviewTheme(DEFAULT_THEME_COLORS);
      applyThemeToDom(DEFAULT_THEME_COLORS);
      success("Theme Reset", "Theme colors restored to factory defaults.");
      return true;
    } catch (err: any) {
      toastError("Reset Failed", err?.message || "Failed to reset theme settings. Please try again.");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        previewTheme,
        setPreviewColor,
        resetPreviewToSaved,
        saveTheme,
        resetToDefault,
        isLoading,
        isSaving,
        hasUnsavedChanges,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
};
