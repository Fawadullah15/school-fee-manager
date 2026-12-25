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
import { isValidHexColor, formatHexColor, THEME_PRESETS, ThemeColors, themeContrastWarnings } from "@/lib/theme-utils";
import {
  Palette,
  RotateCcw,
  Save,
  Eye,
  GraduationCap,
  Sparkles,
  LayoutDashboard,
} from "lucide-react";

export default function AppearanceSettingsPage() {
  const {
    theme,
    previewTheme,
    setPreviewColor,
    setPreviewTheme,
    resetPreviewToSaved,
    saveTheme,
    resetToDefault,
    isSaving,
    hasUnsavedChanges,
  } = useTheme();

  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});


  const handleColorChange = (key: keyof ThemeColors, value: string) => {
    setPreviewColor(key, value);
    if (!isValidHexColor(value)) {
      setValidationErrors((prev) => ({
        ...prev,
        [key]: "Please enter a valid hex color code (e.g. #2563EB)",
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
    setPreviewTheme({ ...preset.theme });
    setValidationErrors({});
  };

  const TOKEN_FIELDS: { key: keyof ThemeColors; label: string; hint: string }[] = [
    { key: "primary_color", label: "Primary / buttons & active pills", hint: "Primary buttons, active tabs and highlights across every page." },
    { key: "primary_hover_color", label: "Primary hover", hint: "Hover state of primary buttons." },
    { key: "secondary_color", label: "Secondary soft tint", hint: "Secondary buttons, soft surfaces and table headers." },
    { key: "accent_color", label: "Accent highlight", hint: "Icons, indicators and feature highlights." },
    { key: "sidebar_color", label: "Sidebar background", hint: "The slim navigation rail (and mobile drawer)." },
    { key: "sidebar_active_color", label: "Sidebar active item", hint: "Background of the selected sidebar item." },
    { key: "background_color", label: "Page background (canvas)", hint: "Background behind cards on every page and portal." },
    { key: "card_color", label: "Card background", hint: "White rounded cards and panels." },
    { key: "text_color", label: "Text colour", hint: "Main headings and body text." },
    { key: "chart_pink", label: "Chart colour 1 (pink)", hint: "Dashboard charts and progress bars." },
    { key: "chart_blue", label: "Chart colour 2 (blue)", hint: "Dashboard charts and progress bars." },
    { key: "chart_green", label: "Chart colour 3 (green)", hint: "Dashboard charts and progress bars." },
    { key: "chart_lavender", label: "Chart colour 4 (lavender)", hint: "Dashboard charts and progress bars." },
    { key: "chart_amber", label: "Chart colour 5 (amber)", hint: "Dashboard charts and progress bars." },
  ];
  const contrastWarnings = themeContrastWarnings(previewTheme);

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
        title="Appearance & Theme"
        description="Control the whole website theme from here — buttons, sidebar, page background, cards, text and charts on every page and portal. Preview is live; Save stores it for your school."
        icon={<Palette size={24} color="#fff" />}
        accentColor="#101114"
        accentBg="#EEF0F3"
        tag="Appearance"
        actions={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Button
              variant="outline"
              icon={<RotateCcw size={14} />}
              onClick={() => setIsResetDialogOpen(true)}
              disabled={isSaving}
              style={{ background: "rgba(255,255,255,0.15)", color: "#fff", border: "1px solid rgba(255,255,255,0.3)" }}
            >
              Reset
            </Button>
            {hasUnsavedChanges && (
              <Button
                variant="ghost"
                onClick={resetPreviewToSaved}
                disabled={isSaving}
                style={{ background: "rgba(255,255,255,0.1)", color: "#fff" }}
              >
                Discard
              </Button>
            )}
            <Button
              variant="primary"
              icon={<Save size={14} />}
              onClick={handleSave}
              isLoading={isSaving}
              disabled={Object.keys(validationErrors).length > 0 || !hasUnsavedChanges}
              style={{ background: "#fff", color: "#101114", fontWeight: 700 }}
            >
              Save Changes
            </Button>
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
            <span>Appearance & Theme</span>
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
            <span>School Branding & Receipts</span>
          </a>
        </div>

        {/* 2-Column Grid: Left Controls | Right Live Preview Box */}
        <div className="appearance-grid">
          
          {/* Left Column: Theme Presets & Color Customization Controls */}
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            
            {/* Presets Card */}
            <Card>
              <CardHeader
                title="School Color Presets"
                subtitle="Choose a curated color scheme or customize individual tokens below"
              />
              <CardBody>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "0.75rem" }}>
                  {THEME_PRESETS.map((preset) => {
                    const isSelected =
                      previewTheme.primary_color.toUpperCase() === preset.theme.primary_color.toUpperCase() && previewTheme.sidebar_color.toUpperCase() === preset.theme.sidebar_color.toUpperCase();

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
                          <span style={{ width: "16px", height: "24px", borderRadius: "3px 0 0 3px", backgroundColor: preset.theme.primary_color }} />
                          <span style={{ width: "8px", height: "24px", backgroundColor: preset.theme.primary_hover_color }} />
                          <span style={{ width: "8px", height: "24px", borderRadius: "0 3px 3px 0", backgroundColor: preset.theme.accent_color }} />
                        </div>
                        <div style={{ overflow: "hidden" }}>
                          <div style={{ fontSize: "0.825rem", fontWeight: 600, color: "var(--color-text)", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>
                            {preset.name}
                          </div>
                          <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                            {preset.theme.primary_color}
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
                title="Custom Color Tokens"
                subtitle="Fine-tune individual application colors"
              />
              <CardBody>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "1.1rem" }}>
                  {TOKEN_FIELDS.map((f) => (
                    <div key={f.key}>
                      <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "block", marginBottom: "0.35rem" }}>
                        {f.label}
                      </label>
                      <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.5rem" }}>{f.hint}</p>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                        <input
                          type="color"
                          value={isValidHexColor(String(previewTheme[f.key])) ? formatHexColor(String(previewTheme[f.key])) : "#101114"}
                          onChange={(e) => handleColorChange(f.key, e.target.value)}
                          aria-label={`Pick ${f.label}`}
                        />
                        <Input
                          value={String(previewTheme[f.key])}
                          onChange={(e) => handleColorChange(f.key, e.target.value)}
                          error={validationErrors[f.key]}
                          placeholder="#101114"
                          maxLength={7}
                        />
                      </div>
                    </div>
                  ))}
                  <div>
                    <label style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", display: "block", marginBottom: "0.35rem" }}>
                      Corner rounding
                    </label>
                    <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.5rem" }}>
                      Card and panel corner radius across the site.
                    </p>
                    <select
                      value={previewTheme.radius_px}
                      onChange={(e) => setPreviewColor("radius_px", Number(e.target.value))}
                      aria-label="Corner rounding"
                    >
                      <option value={12}>Soft (12px)</option>
                      <option value={18}>Rounded (18px)</option>
                      <option value={24}>Mono Pastel (24px)</option>
                      <option value={32}>Extra round (32px)</option>
                    </select>
                  </div>
                </div>
                {contrastWarnings.length > 0 && (
                  <div role="alert" style={{ marginTop: "1rem", padding: "0.85rem 1rem", borderRadius: "var(--radius-md)", background: "var(--color-warning-light)", color: "#92400E", fontSize: "0.82rem" }}>
                    <strong>Contrast check:</strong>
                    <ul style={{ margin: "0.35rem 0 0 1.1rem" }}>
                      {contrastWarnings.map((w) => <li key={w}>{w}</li>)}
                    </ul>
                  </div>
                )}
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
                    <span>Interactive Live Preview</span>
                  </div>
                }
                subtitle="Updates in real-time as you tweak colors"
                action={
                  hasUnsavedChanges ? (
                    <Badge variant="warning">Unsaved Preview</Badge>
                  ) : (
                    <Badge variant="success">Saved to DB</Badge>
                  )
                }
              />
              <CardBody style={{ backgroundColor: previewTheme.background_color }}>
                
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
                      <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>School Portal</strong>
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
                      Active Theme Preview
                    </span>
                  </div>

                  {/* Mock Nav Item Pill */}
                  <div
                    style={{
                      backgroundColor: previewTheme.sidebar_color,
                      padding: "0.75rem",
                      borderRadius: "var(--radius-sm)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.25rem",
                    }}
                  >
                    <span style={{ fontSize: "0.65rem", color: "#94A3B8", textTransform: "uppercase", letterSpacing: "0.05em", paddingLeft: "4px" }}>
                      Sidebar Active Item
                    </span>
                    <div
                      style={{
                        backgroundColor: previewTheme.sidebar_active_color,
                        color: previewTheme.primary_color,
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
                      <span>Dashboard (Active)</span>
                    </div>
                  </div>

                  {/* Mock Buttons Row */}
                  <div>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-secondary)", display: "block", marginBottom: "0.35rem" }}>
                      Action Buttons
                    </span>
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
                        Primary Action
                      </button>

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
                        Secondary Button
                      </button>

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
                        Outline Button
                      </button>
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
                        Accent Highlight Box
                      </span>
                    </div>
                    <p style={{ fontSize: "0.8125rem", color: "var(--color-text)" }}>
                      This card demonstrates the accent color and secondary background rendering cleanly.
                    </p>
                  </div>

                  {/* Status Badges Preview */}
                  <div>
                    <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-secondary)", display: "block", marginBottom: "0.35rem" }}>
                      Sample System Status Badges
                    </span>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
                      <Badge variant="success">Paid / Received</Badge>
                      <Badge variant="warning">Pending Dues</Badge>
                      <Badge variant="error">Overdue</Badge>
                      <Badge variant="neutral">Draft</Badge>
                    </div>
                  </div>

                </div>

              </CardBody>
              <CardFooter style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                  Primary: <code>{previewTheme.primary_color}</code>
                </span>
                <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                  Accent: <code>{previewTheme.accent_color}</code>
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
          title="Reset Theme to Default?"
          message="This action will restore the standard factory theme palette (black primary, pastel blue accent) and persist it to the database. Are you sure you want to proceed?"
          confirmLabel="Reset to Default"
          variant="warning"
          isLoading={isSaving}
        />

      </SettingsPageShell>
    </AppShell>
  );
}
