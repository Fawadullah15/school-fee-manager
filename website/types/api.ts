export interface HealthStatus {
  status: "healthy" | "degraded" | "error";
  app_name: string;
  version: string;
  database_connected: boolean;
  timestamp: string;
  environment: string;
}

export interface ThemeSettings {
  primary_color: string;
  primary_hover_color: string;
  secondary_color: string;
  accent_color: string;
  is_custom: boolean;
}

export interface ThemeSettingsUpdate {
  primary_color?: string;
  primary_hover_color?: string;
  secondary_color?: string;
  accent_color?: string;
}

export interface NavItem {
  name: string;
  href: string;
  icon: string;
  phase: string;
  badge?: string;
  active?: boolean;
}

export interface ApiErrorResponse {
  detail: string;
}
