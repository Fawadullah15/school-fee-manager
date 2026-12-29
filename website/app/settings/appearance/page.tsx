"use client";

import React, { useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { Card, CardHeader, CardBody, CardFooter } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useTheme } from "@/components/theme/ThemeProvider";
import { isValidHexColor, formatHexColor } from "@/lib/theme-utils";
import {
  Palette,
  RotateCcw,
  Save,
  Eye,
  GraduationCap,
  Sparkles,
  LayoutDashboard,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export default function AppearanceSettingsPage() {
  const { tl } = useLanguage();
  const {
    theme,
    previewTheme,
    setPreviewColor,
    resetPreviewToSaved,
    saveTheme,
    resetToDefault,
    isSaving,
    hasUnsavedChanges,
  } = useTheme();

  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});

  // Preset Color Palettes for quick selection by School Admin
  const THEME_PRESETS = [
    {
      name: "Mono Pastel (Default)",
      primary: "#101114",
      hover: "#26272C",
      secondary: "#EEF0F3",
      accent: "#93C5FD",
    },
    {
      name: "Classic Blue",
      primary: "#2563EB",
      hover: "#1D4ED8",
      secondary: "#EFF6FF",
      accent: "#06B6D4",
    },
    {
      name: "Emerald Academy",
      primary: "#059669",
      hover: "#047857",
      secondary: "#ECFDF5",
      accent: "#10B981",
    },
    {
      name: "Royal Indigo",
      primary: "#4F46E5",
      hover: "#4338CA",
      secondary: "#EEF2FF",
      accent: "#818CF8",
    },
    {
      name: "Crimson Maroon",
      primary: "#DC2626",
      hover: "#B91C1C",
      secondary: "#FEF2F2",
      accent: "#F87171",
    },
    {
      name: "Teal Modern",
      primary: "#0D9488",
      hover: "#0F766E",
      secondary: "#F0FDFA",
      accent: "#14B8A6",
    },
    {
      name: "Slate Professional",
      primary: "#334155",
      hover: "#1E293B",
      secondary: "#F1F5F9",
      accent: "#0284C7",
    },
  ];

  const handleColorChange = (key: "primary_color" | "primary_hover_color" | "secondary_color" | "accent_color", value: string) => {
    setPreviewColor(key, value);
    if (!isValidHexColor(value)) {
      setValidationErrors((prev) => ({
        ...prev,
        [key]: tl("Please enter a valid hex color code (e.g. #2563EB)"),
      }));
    } else {
      setValidationErrors((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    }
  };

  const applyPreset = (preset: typeof THEME_PRESETS[0]) => {
    setPreviewColor("primary_color", preset.primary);
    setPreviewColor("primary_hover_color", preset.hover);
    setPreviewColor("secondary_color", preset.secondary);
    setPreviewColor("accent_color", preset.accent);
    setValidationErrors({});
  };

  const handleSave = async () => {
    if (Object.keys(validationErrors).length > 0) return;
    await saveTheme(previewTheme);
  };

  const handleConfirmReset = async () => {
    await resetToDefault();
    setIsResetDialogOpen(false);
  };

  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Appearance & Theme")}
        description={tl("Customise brand colours, primary button styles, sidebar accent, and secondary tones. Changes apply system-wide instantly and are persisted to the database.")}
        icon={<Palette size={24} color="#fff" />}
        accentColor="#D97706"
        accentBg="#FFFBEB"
        tag={tl("Appearance")}
        actions={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Button
              variant="outline"
              icon={<RotateCcw size={14} />}
              onClick={() => setIsResetDialogOpen(true)}
              disabled={isSaving}
              style={{ background: "#fff", color: "#111827", border: "1px solid #d1d5db" }}
            >
              {tl("Reset")} </Button>
            {hasUnsavedChanges && (
              <Button
                variant="ghost"
                onClick={resetPreviewToSaved}
                disabled={isSaving}
                style={{ background: "#f3f4f6", color: "#111827" }}
              >
                {tl("Discard")} </Button>
            )}
            <Button
              variant="primary"
              icon={<Save size={14} />}
              onClick={handleSave}
              isLoading={isSaving}
              disabled={Object.keys(validationErrors).length > 0 || !hasUnsavedChanges}
              style={{ background: "#fff", color: "#D97706", fontWeight: 700 }}
            >
              {tl("Save Changes")} </Button>
          </div>
        }
      >

        {/* Settings Navigation Tabs */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "0.5rem",
          }}
        >
          <a
            href="/settings/appearance"
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-primary)",
              color: "#FFFFFF",
              fontWeight: 600,
              fontSize: "0.85rem",
              textDecoration: "none",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <Palette size={15} />
            <span>{tl("Appearance & Theme")}</span>
          </a>

          <a
            href="/settings/receipt"
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "transparent",
              color: "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              textDecoration: "none",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <span>{tl("School Branding & Receipts")}</span>
          </a>
        </div>

        {/* 2-Column Grid: Left Controls | Right Live Preview Box */}
        <div className="appearance-grid">
          
          {/* Left Column: Theme Presets & Color Customization Controls */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            
            {/* Presets Card */}
            <Card>
              <CardHeader
                title={tl("School Color Presets")}
                subtitle={tl("Choose a curated color scheme or customize individual tokens below")}
              />
              <CardBody>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(150px, 100%), 1fr))", gap: "0.75rem" }}>
                  {THEME_PRESETS.map((preset) => {
                    const isSelected =
                      previewTheme.primary_color.toUpperCase() === preset.primary.toUpperCase();

                    return (
                      <button
                        key={preset.name}
                        onClick={() => applyPreset(preset)}
                        style={{
                          padding: "0.75rem",
                          borderRadius: "var(--radius-sm)",
                          border: `1px solid ${isSelected ? "var(--color-primary)" : "var(--color-border)"}`,
                          backgroundColor: isSelected ? "var(--color-secondary)" : "#FFFFFF",
                          display: "flex",
                          alignItems: "center",
                          gap: "0.75rem",
                          textAlign: "left",
                          cursor: "pointer",
                          transition: "all 0.15s ease",
                        }}
                      >
                        <div style={{ display: "flex", gap: "2px" }}>
                          <span style={{ width: "16px", height: "24px", borderRadius: "3px 0 0 3px", backgroundColor: preset.primary }} />
                          <span style={{ width: "8px", height: "24px", backgroundColor: preset.hover }} />
                          <span style={{ width: "8px", height: "24px", borderRadius: "0 3px 3px 0", backgroundColor: preset.accent }} />
                        </div>
                        <div style={{ overflow: "hidden" }}>
                          <div style={{ fontSize: "0.825rem", fontWeight: 600, color: "var(--color-text)", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>
                            {preset.name}
                          </div>
                          <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                            {preset.primary}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </CardBody>
            </Card>

            {/* Custom Color Tokens Card */}
            <Card>
              <CardHeader
                title={tl("Custom Color Tokens")}
                subtitle={tl("Fine-tune individual application colors")}
              />
              <CardBody>
                <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
                  
                  {/* Primary Color */}
                  <div>
                    <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "block", marginBottom: "0.35rem" }}>
                      {tl("Primary Brand Color")} </label>
                    <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.5rem" }}>
                      {tl("Used for primary buttons, active navigation pills, and important highlights.")} </p>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                      <input
                        type="color"
                        value={isValidHexColor(previewTheme.primary_color) ? formatHexColor(previewTheme.primary_color) : "#2563EB"}
                        onChange={(e) => handleColorChange("primary_color", e.target.value)}
                        aria-label={tl("Pick primary color")}
                      />
                      <Input
                        value={previewTheme.primary_color}
                        onChange={(e) => handleColorChange("primary_color", e.target.value)}
                        error={validationErrors.primary_color}
                        placeholder={"#2563EB"}
                        maxLength={7}
                      />
                    </div>
                  </div>

                  {/* Primary Hover Color */}
                  <div>
                    <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "block", marginBottom: "0.35rem" }}>
                      {tl("Primary Hover Color")} </label>
                    <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.5rem" }}>
                      {tl("Used when hovering over primary buttons and active controls.")} </p>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                      <input
                        type="color"
                        value={isValidHexColor(previewTheme.primary_hover_color) ? formatHexColor(previewTheme.primary_hover_color) : "#1D4ED8"}
                        onChange={(e) => handleColorChange("primary_hover_color", e.target.value)}
                        aria-label={tl("Pick primary hover color")}
                      />
                      <Input
                        value={previewTheme.primary_hover_color}
                        onChange={(e) => handleColorChange("primary_hover_color", e.target.value)}
                        error={validationErrors.primary_hover_color}
                        placeholder={"#1D4ED8"}
                        maxLength={7}
                      />
                    </div>
                  </div>

                  {/* Secondary Color */}
                  <div>
                    <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "block", marginBottom: "0.35rem" }}>
                      {tl("Secondary Soft Tint")} </label>
                    <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.5rem" }}>
                      {tl("Used for secondary buttons, soft active backgrounds, and focus rings.")} </p>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                      <input
                        type="color"
                        value={isValidHexColor(previewTheme.secondary_color) ? formatHexColor(previewTheme.secondary_color) : "#EFF6FF"}
                        onChange={(e) => handleColorChange("secondary_color", e.target.value)}
                        aria-label={tl("Pick secondary color")}
                      />
                      <Input
                        value={previewTheme.secondary_color}
                        onChange={(e) => handleColorChange("secondary_color", e.target.value)}
                        error={validationErrors.secondary_color}
                        placeholder={"#EFF6FF"}
                        maxLength={7}
                      />
                    </div>
                  </div>

                  {/* Accent Color */}
                  <div>
                    <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "block", marginBottom: "0.35rem" }}>
                      {tl("Accent Highlight Color")} </label>
                    <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.5rem" }}>
                      {tl("Used for decorative icons, special indicators, and feature highlights.")} </p>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                      <input
                        type="color"
                        value={isValidHexColor(previewTheme.accent_color) ? formatHexColor(previewTheme.accent_color) : "#06B6D4"}
                        onChange={(e) => handleColorChange("accent_color", e.target.value)}
                        aria-label={tl("Pick accent color")}
                      />
                      <Input
                        value={previewTheme.accent_color}
                        onChange={(e) => handleColorChange("accent_color", e.target.value)}
                        error={validationErrors.accent_color}
                        placeholder={"#06B6D4"}
                        maxLength={7}
                      />
                    </div>
                  </div>

                </div>
              </CardBody>
            </Card>

          </div>

          {/* Right Column: Live Interactive Preview Sandbox */}
          <div style={{ position: "sticky", top: "calc(var(--navbar-height) + 1.5rem)", display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            
            <Card style={{ border: "2px solid var(--color-border)" }}>
              <CardHeader
                title={
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <Eye size={18} color="var(--color-primary)" />
                    <span>{tl("Interactive Live Preview")}</span>
                  </div>
                }
                subtitle={tl("Updates in real-time as you tweak colors")}
                action={
                  hasUnsavedChanges ? (
                    <Badge variant="warning">{tl("Unsaved Preview")}</Badge>
                  ) : (
                    <Badge variant="success">{tl("Saved to DB")}</Badge>
                  )
                }
              />
              <CardBody style={{ backgroundColor: "#F8FAFC" }}>
                
                {/* Sandbox Mock Components using previewTheme */}
                <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                  
                  {/* Mock Navbar Snippet */}
                  <div
                    style={{
                      backgroundColor: "#FFFFFF",
                      padding: "0.75rem 1rem",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid var(--color-border)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                      <span
                        style={{
                          width: "28px",
                          height: "28px",
                          borderRadius: "6px",
                          backgroundColor: previewTheme.primary_color,
                          color: "#FFFFFF",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <GraduationCap size={16} />
                      </span>
                      <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("School Portal")}</strong>
                    </div>
                    <span
                      style={{
                        padding: "0.2rem 0.5rem",
                        borderRadius: "4px",
                        fontSize: "0.75rem",
                        fontWeight: 600,
                        backgroundColor: previewTheme.secondary_color,
                        color: previewTheme.primary_color,
                      }}
                    >
                      {tl("Active Theme Preview")} </span>
                  </div>

                  {/* Mock Nav Item Pill */}
                  <div
                    style={{
                      backgroundColor: "#0F172A",
                      padding: "0.75rem",
                      borderRadius: "var(--radius-sm)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.25rem",
                    }}
                  >
                    <span style={{ fontSize: "0.65rem", color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.05em", paddingLeft: "4px" }}>
                      {tl("Sidebar Active Item")} </span>
                    <div
                      style={{
                        backgroundColor: previewTheme.primary_color,
                        color: "#FFFFFF",
                        padding: "0.5rem 0.75rem",
                        borderRadius: "var(--radius-sm)",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.5rem",
                        fontSize: "0.825rem",
                        fontWeight: 600,
                      }}
                    >
                      <LayoutDashboard size={16} />
                      <span>{tl("Dashboard (Active)")}</span>
                    </div>
                  </div>

                  {/* Mock Buttons Row */}
                  <div>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-secondary)", display: "block", marginBottom: "0.35rem" }}>
                      {tl("Action Buttons")} </span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                      <button
                        style={{
                          backgroundColor: previewTheme.primary_color,
                          color: "#FFFFFF",
                          padding: "0.5rem 0.875rem",
                          borderRadius: "var(--radius-sm)",
                          fontSize: "0.8125rem",
                          fontWeight: 600,
                        }}
                      >
                        {tl("Primary Action")} </button>

                      <button
                        style={{
                          backgroundColor: previewTheme.secondary_color,
                          color: previewTheme.primary_color,
                          border: `1px solid ${previewTheme.primary_color}30`,
                          padding: "0.5rem 0.875rem",
                          borderRadius: "var(--radius-sm)",
                          fontSize: "0.8125rem",
                          fontWeight: 600,
                        }}
                      >
                        {tl("Secondary Button")} </button>

                      <button
                        style={{
                          backgroundColor: "#FFFFFF",
                          color: "var(--color-text)",
                          border: "1px solid var(--color-border)",
                          padding: "0.5rem 0.875rem",
                          borderRadius: "var(--radius-sm)",
                          fontSize: "0.8125rem",
                          fontWeight: 500,
                        }}
                      >
                        {tl("Outline Button")} </button>
                    </div>
                  </div>

                  {/* Mock Card with Accent Border */}
                  <div
                    style={{
                      backgroundColor: "#FFFFFF",
                      border: "1px solid var(--color-border)",
                      borderLeft: `4px solid ${previewTheme.accent_color}`,
                      borderRadius: "var(--radius-sm)",
                      padding: "0.875rem 1rem",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "0.35rem", marginBottom: "0.25rem" }}>
                      <Sparkles size={14} color={previewTheme.accent_color} />
                      <span style={{ fontSize: "0.75rem", fontWeight: 600, color: previewTheme.accent_color }}>
                        {tl("Accent Highlight Box")} </span>
                    </div>
                    <p style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                      {tl("This card demonstrates the accent color and secondary background rendering cleanly.")} </p>
                  </div>

                  {/* Status Badges Preview */}
                  <div>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-secondary)", display: "block", marginBottom: "0.35rem" }}>
                      {tl("Sample System Status Badges")} </span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                      <Badge variant="success">{tl("Paid / Received")}</Badge>
                      <Badge variant="warning">{tl("Pending Dues")}</Badge>
                      <Badge variant="error">{tl("Overdue")}</Badge>
                      <Badge variant="neutral">{tl("Draft")}</Badge>
                    </div>
                  </div>

                </div>

              </CardBody>
              <CardFooter style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                  {tl("Primary:")} <code>{previewTheme.primary_color}</code>
                </span>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                  {tl("Accent:")} <code>{previewTheme.accent_color}</code>
                </span>
              </CardFooter>
            </Card>

          </div>

        </div>

        {/* Confirmation Dialog for Reset to Default */}
        <ConfirmationDialog
          isOpen={isResetDialogOpen}
          onClose={() => setIsResetDialogOpen(false)}
          onConfirm={handleConfirmReset}
          title={tl("Reset Theme to Default?")}
          message={tl("This action will restore the standard factory theme palette (black primary, pastel blue accent) and persist it to the database. Are you sure you want to proceed?")}
          confirmLabel={tl("Reset to Default")}
          variant="warning"
          isLoading={isSaving}
        />

      </SettingsPageShell>
    </AppShell>
  );
}
