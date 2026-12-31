"use client";

/**
 * /login — role chooser (Who is signing in?).
 * Admin card -> /admin-login, Teacher -> /teacher,
 * Student -> /student, Parent -> /parent.
 * Already signed in as staff: straight to /dashboard.
 */
import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RoleChooser } from "@/components/auth/RoleChooser";
import { FirstRunSetupModal } from "@/components/auth/FirstRunSetupModal";
import { useAuth } from "@/lib/auth-context";
import { useLicensing } from "@/lib/licensing-context";
import { useLanguage } from "@/lib/i18n-context";
import { LAST_ROLE_KEY, PORTAL_TOKEN_KEYS, ROUTES, resolveRootTarget, safeNextPath, type PortalRole } from "@/lib/routes";

export default function LoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, isInitialized, isSuperAdmin } = useAuth();
  const { isLicensed, isLoadingLicense } = useLicensing();
  const { tl } = useLanguage();
  // Intended protected page carried from a signed-out redirect.
  const [nextPath, setNextPath] = useState<string | null>(null);
  useEffect(() => {
    try {
      setNextPath(safeNextPath(new URLSearchParams(window.location.search).get("next")));
    } catch { /* stay on the chooser */ }
  }, []);

  // Already signed in (staff or a portal): straight to that home,
  // so the PWA start_url /login lands correctly for every role.
  // Logout clears the token first, so /login then shows the chooser.
  useEffect(() => {
    if (isLoading) return;
    let next: string | null = null;
    try {
      next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
    } catch { /* no return target */ }
    if (isAuthenticated) {
      router.replace(next ?? (isSuperAdmin ? ROUTES.superAdmin : ROUTES.dashboard));
      return;
    }
    if (next) return; // staff destination pending: show chooser
    try {
      const portalTokens: Partial<Record<PortalRole, boolean>> = {};
      (Object.keys(PORTAL_TOKEN_KEYS) as PortalRole[]).forEach((role) => {
        portalTokens[role] = !!window.localStorage.getItem(PORTAL_TOKEN_KEYS[role]);
      });
      const target = resolveRootTarget({
        staffAuthenticated: false,
        portalTokens,
        lastRole: window.localStorage.getItem(LAST_ROLE_KEY),
      });
      if (target !== ROUTES.chooser) router.replace(target);
    } catch {
      // storage unavailable: stay on the chooser
    }
  }, [isLoading, isAuthenticated, isSuperAdmin, router]);

  if (isLoading || isLoadingLicense || isAuthenticated) {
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

  return (
    <>
      <RoleChooser ownerContext={nextPath === ROUTES.superAdmin} onAdmin={() => router.push(nextPath ? `${ROUTES.adminLogin}?next=${encodeURIComponent(nextPath)}` : ROUTES.adminLogin)} />
      {!isInitialized && isLicensed && <FirstRunSetupModal isOpen={true} />}
    </>
  );
}
