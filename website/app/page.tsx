"use client";

/**
 * Root link: redirect only, so old bookmarks keep working.
 * Signed out -> /login (role chooser). Signed in -> that role's
 * home (/dashboard, /teacher, /student or /parent). A neutral
 * loading state shows while sign-in is checked, never the wrong
 * page. See lib/routes.ts for the full link map.
 */
import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { LAST_ROLE_KEY, PORTAL_TOKEN_KEYS, resolveRootTarget, type PortalRole } from "@/lib/routes";

export default function RootPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, isSuperAdmin } = useAuth();
  const { tl } = useLanguage();

  useEffect(() => {
    if (isLoading) return;
    const portalTokens: Partial<Record<PortalRole, boolean>> = {};
    let lastRole: string | null = null;
    try {
      (Object.keys(PORTAL_TOKEN_KEYS) as PortalRole[]).forEach((role) => {
        portalTokens[role] = !!window.localStorage.getItem(PORTAL_TOKEN_KEYS[role]);
      });
      lastRole = window.localStorage.getItem(LAST_ROLE_KEY);
    } catch {
      // storage unavailable: treat as signed out
    }
    router.replace(
      resolveRootTarget({ staffAuthenticated: isAuthenticated, staffIsSuperAdmin: isSuperAdmin, portalTokens, lastRole })
    );
  }, [isLoading, isAuthenticated, isSuperAdmin, router]);

  return (
    <div
      role="status"
      aria-label={tl("Loading")}
      style={{
        minHeight: "100dvh", display: "flex", alignItems: "center",
        justifyContent: "center", background: "var(--color-bg)",
        color: "var(--color-text-secondary)", fontWeight: 700,
      }}
    >
      {tl("Loading…")}
    </div>
  );
}
