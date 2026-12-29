/**
 * Whole-site theme tokens. One token set drives every page —
 * admin, parent/teacher/student portals, landing and login —
 * through CSS variables defined in app/globals.css.
 * Persisted per school via /customization/theme (core colours in
 * columns, extended tokens in tokens_json).
 */
export interface ThemeColors {
  primary_color: string;
  primary_hover_color: string;
  secondary_color: string;
  accent_color: string;
  sidebar_color: string;
  sidebar_active_color: string;
  background_color: string;
  card_color: string;
  text_color: string;
  chart_pink: string;
  chart_blue: string;
  chart_green: string;
  chart_lavender: string;
  chart_amber: string;
  radius_px: number;
  is_custom?: boolean;
}

/** Mono Pastel — the reference design (Fawad, 2026-12-25). */
export const DEFAULT_THEME_COLORS: ThemeColors = {
  primary_color: "#101114",
  primary_hover_color: "#26272C",
  secondary_color: "#EEF0F3",
  accent_color: "#93C5FD",
  sidebar_color: "#173A52",
  sidebar_active_color: "#FFFFFF",
  background_color: "#F6F7F9",
  card_color: "#FFFFFF",
  text_color: "#141519",
  chart_pink: "#F9A8C9",
  chart_blue: "#93C5FD",
  chart_green: "#86EFAC",
  chart_lavender: "#C4B5FD",
  chart_amber: "#FCD34D",
  radius_px: 24,
  is_custom: false,
};

export interface ThemePreset { name: string; theme: ThemeColors; }

const preset = (name: string, over: Partial<ThemeColors>): ThemePreset => ({
  name,
  theme: { ...DEFAULT_THEME_COLORS, ...over, is_custom: true },
});

export const THEME_PRESETS: ThemePreset[] = [
  { name: "Mono Pastel (Default)", theme: { ...DEFAULT_THEME_COLORS } },
  preset("Classic Blue", {
    primary_color: "#2563EB", primary_hover_color: "#1D4ED8",
    secondary_color: "#EFF6FF", accent_color: "#06B6D4",
    sidebar_color: "#14335E", background_color: "#F5F8FE",
  }),
  preset("Emerald Academy", {
    primary_color: "#059669", primary_hover_color: "#047857",
    secondary_color: "#ECFDF5", accent_color: "#10B981",
    sidebar_color: "#0B3D2E", background_color: "#F4FAF7",
  }),
  preset("Royal Indigo", {
    primary_color: "#4F46E5", primary_hover_color: "#4338CA",
    secondary_color: "#EEF2FF", accent_color: "#818CF8",
    sidebar_color: "#2A2160", background_color: "#F6F6FC",
  }),
  preset("Rose Garden", {
    primary_color: "#BE185D", primary_hover_color: "#9D174D",
    secondary_color: "#FDF2F8", accent_color: "#F9A8C9",
    sidebar_color: "#4A1630", background_color: "#FCF6F9",
  }),
  preset("Sunset Warm", {
    primary_color: "#C2410C", primary_hover_color: "#9A3412",
    secondary_color: "#FFF7ED", accent_color: "#FDBA74",
    sidebar_color: "#4A2A12", background_color: "#FCF8F4",
  }),
  preset("Teal Modern", {
    primary_color: "#0D9488", primary_hover_color: "#0F766E",
    secondary_color: "#F0FDFA", accent_color: "#14B8A6",
    sidebar_color: "#0A3D38", background_color: "#F3FAF9",
  }),
  preset("Slate Professional", {
    primary_color: "#334155", primary_hover_color: "#1E293B",
    secondary_color: "#F1F5F9", accent_color: "#38BDF8",
    sidebar_color: "#1E293B", background_color: "#F6F7F9",
  }),
];

const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

export function isValidHexColor(color: string): boolean {
  if (!color || typeof color !== "string") return false;
  return HEX_COLOR_REGEX.test(color.trim());
}

export function formatHexColor(color: string): string {
  if (!color) return "";
  let v = color.trim();
  if (!v.startsWith("#")) v = `#${v}`;
  if (v.length === 4 && HEX_COLOR_REGEX.test(v)) {
    v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  }
  return v.toUpperCase();
}

export function generateHoverColor(hex: string, percent: number = -12): string {
  if (!isValidHexColor(hex)) return hex;
  const formatted = formatHexColor(hex);
  const num = parseInt(formatted.replace("#", ""), 16);
  const r = (num >> 16) + Math.round(255 * (percent / 100));
  const g = ((num >> 8) & 0x00ff) + Math.round(255 * (percent / 100));
  const b = (num & 0x0000ff) + Math.round(255 * (percent / 100));
  const clamp = (val: number) => Math.min(255, Math.max(0, val));
  return `#${((1 << 24) + (clamp(r) << 16) + (clamp(g) << 8) + clamp(b)).toString(16).slice(1).toUpperCase()}`;
}

/* ---------- Contrast guardrails (WCAG ratio) ---------- */
function luminance(hex: string): number {
  const v = formatHexColor(hex).replace("#", "");
  const chan = (i: number) => {
    const c = parseInt(v.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * chan(0) + 0.7152 * chan(2) + 0.0722 * chan(4);
}

export function contrastRatio(a: string, b: string): number {
  if (!isValidHexColor(a) || !isValidHexColor(b)) return 0;
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Readable foreground (black/white) for a filled surface.
 *  White is preferred on saturated primaries (emerald, teal, blue:
 *  all pass 3:1 for large bold button text); dark text only when
 *  white would genuinely fail, e.g. a light yellow primary. */
export function onColor(hex: string): string {
  return contrastRatio(hex, "#FFFFFF") >= 3 ? "#FFFFFF" : "#101114";
}

/** Human warnings when a token pair would be hard to read. */
export function themeContrastWarnings(t: ThemeColors): string[] {
  const warnings: string[] = [];
  if (contrastRatio(t.text_color, t.background_color) < 4.5)
    warnings.push("Text on page background is low contrast (below 4.5:1) — body text may be hard to read.");
  if (contrastRatio(t.text_color, t.card_color) < 4.5)
    warnings.push("Text on cards is low contrast (below 4.5:1).");
  if (contrastRatio(t.primary_color, t.card_color) < 3)
    warnings.push("Primary colour is very close to the card colour — buttons and active pills may blend in.");
  if (contrastRatio(t.sidebar_active_color, t.sidebar_color) < 3)
    warnings.push("Sidebar active item is low contrast against the sidebar background.");
  return warnings;
}

/** Apply every token to the document root CSS variables. */
export function applyThemeToDom(theme: ThemeColors): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const set = (name: string, value: string) => {
    if (isValidHexColor(value)) root.style.setProperty(name, formatHexColor(value));
  };
  set("--color-primary", theme.primary_color);
  set("--color-ink", theme.primary_color);
  set("--color-primary-hover", theme.primary_hover_color);
  set("--color-ink-hover", theme.primary_hover_color);
  set("--color-on-primary", onColor(theme.primary_color));
  set("--color-secondary", theme.secondary_color);
  set("--color-surface", theme.secondary_color);
  set("--color-accent", theme.accent_color);
  // Visibility (Fawadullah, 2026-12-29): the old near-black default
  // sidebar made menu items hard to see. Schools still saved on that
  // exact default move to the lifted slate-blue; a school that chose
  // any other sidebar colour keeps its own.
  const sidebarColor =
    formatHexColor(theme.sidebar_color) === "#0C0D0F"
      ? DEFAULT_THEME_COLORS.sidebar_color
      : theme.sidebar_color;
  set("--color-sidebar", sidebarColor);
  set("--color-sidebar-hover", generateHoverColor(sidebarColor, 12));
  set("--color-sidebar-active", theme.sidebar_active_color);
  set("--color-on-sidebar-active", onColor(theme.sidebar_active_color));
  set("--color-sidebar-text", onColor(sidebarColor));
  set("--color-bg", theme.background_color);
  set("--color-card", theme.card_color);
  set("--color-text", theme.text_color);
  set("--chart-pink", theme.chart_pink);
  set("--chart-blue", theme.chart_blue);
  set("--chart-green", theme.chart_green);
  set("--chart-lavender", theme.chart_lavender);
  set("--chart-amber", theme.chart_amber);
  const r = Math.min(40, Math.max(0, Number(theme.radius_px) || 24));
  root.style.setProperty("--radius-lg", `${r}px`);
  root.style.setProperty("--radius-xl", `${r + 4}px`);
  root.style.setProperty("--radius-md", `${Math.max(6, r - 6)}px`);
  root.style.setProperty("--radius-input", `${Math.max(6, Math.min(18, r - 10))}px`);
}
