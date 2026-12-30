"use client";

/**
 * /admin-login — staff (Admin) sign-in form.
 * Success lands on /dashboard; already signed in goes straight
 * there. Back link returns to the /login role chooser.
 */
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LoginModal } from "@/components/auth/LoginModal";
import { FirstRunSetupModal } from "@/components/auth/FirstRunSetupModal";
import { useAuth } from "@/lib/auth-context";
import { useLicensing } from "@/lib/licensing-context";
import { useLanguage } from "@/lib/i18n-context";
import { ROUTES, safeNextPath } from "@/lib/routes";

export default function AdminLoginPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, isInitialized, isSuperAdmin } = useAuth();
  const { isLicensed, isLoadingLicense } = useLicensing();
  const { tl } = useLanguage();
  const [nextPath, setNextPath] = useState<string | null>(null);
  useEffect(() => {
    try {
      setNextPath(safeNextPath(new URLSearchParams(window.location.search).get("next")));
    } catch { /* default to dashboard */ }
  }, []);

  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    let next: string | null = null;
    try {
      next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
    } catch { /* default to dashboard */ }
    router.replace(next ?? (isSuperAdmin ? ROUTES.superAdmin : ROUTES.dashboard));
  }, [isLoading, isAuthenticated, isSuperAdmin, router]);

  return (
    <div
      style={{
        minHeight: "100dvh", background: "var(--color-bg)",
        display: "flex", flexDirection: "column", alignItems: "center",
        padding: "1.25rem 1rem 2.5rem", boxSizing: "border-box",
      }}
    >
      <div style={{ width: "100%", maxWidth: 880 }}>
        <Link
          href={ROUTES.chooser}
          style={{
            display: "inline-flex", alignItems: "center", minHeight: 44,
            padding: "0.5rem 1rem", borderRadius: 999,
            border: "1px solid var(--color-border)", background: "var(--color-card)",
            color: "var(--color-text)", fontWeight: 700, textDecoration: "none",
          }}
        >
          {tl("Back")}
        </Link>
      </div>
      {!isLoading && !isInitialized && isLicensed ? (
        <FirstRunSetupModal isOpen={true} />
      ) : !isLoading && !isLoadingLicense && !isAuthenticated ? (
        <LoginModal isOpen={true} onClose={() => router.replace(nextPath ?? ROUTES.dashboard)} onDismiss={() => router.push(ROUTES.chooser)} />
      ) : (
        <div role="status" aria-label={tl("Loading")} style={{ marginTop: "3rem", fontWeight: 700, color: "var(--color-text-secondary)" }}>
          {tl("Loading…")}
        </div>
      )}
    </div>
  );
}
