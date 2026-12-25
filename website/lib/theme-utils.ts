export interface ThemeColors {
  primary_color: string;
  primary_hover_color: string;
  secondary_color: string;
  accent_color: string;
  is_custom?: boolean;
}

export const DEFAULT_THEME_COLORS: ThemeColors = {
  primary_color: "#101114",
  primary_hover_color: "#26272C",
  secondary_color: "#EEF0F3",
  accent_color: "#93C5FD",
  is_custom: false,
};

const HEX_COLOR_REGEX = /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/;

export function isValidHexColor(color: string): boolean {
  if (!color || typeof color !== "string") return false;
  return HEX_COLOR_REGEX.test(color.trim());
}

export function formatHexColor(color: string): string {
  if (!color) return "";
  let v = color.trim();
  if (!v.startsWith("#")) {
    v = `#${v}`;
  }
  // Expand 3-digit hex (#RGB -> #RRGGBB)
  if (v.length === 4 && HEX_COLOR_REGEX.test(v)) {
    v = `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
  }
  return v.toUpperCase();
}

/**
 * Generate a slightly darker hover shade from a hex color if user hasn't specified one
 */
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

/**
 * Apply theme variables directly to document root CSS custom properties
 */
export function applyThemeToDom(theme: ThemeColors): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  if (isValidHexColor(theme.primary_color)) {
    root.style.setProperty("--color-primary", theme.primary_color);
  }
  if (isValidHexColor(theme.primary_hover_color)) {
    root.style.setProperty("--color-primary-hover", theme.primary_hover_color);
  }
  if (isValidHexColor(theme.secondary_color)) {
    root.style.setProperty("--color-secondary", theme.secondary_color);
  }
  if (isValidHexColor(theme.accent_color)) {
    root.style.setProperty("--color-accent", theme.accent_color);
  }
}
