"use client";
import { useLanguage } from "@/lib/i18n-context";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PlugZap, KeyRound, Hourglass } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/lib/auth-context";
import { useLicensing } from "@/lib/licensing-context";
import { FirstRunSetupModal } from "@/components/auth/FirstRunSetupModal";
import { LicenseActivationModal } from "@/components/licensing/LicenseActivationModal";
import { ChangePinScreen } from "@/components/auth/ChangePinScreen";
import { setAuthToken } from "@/lib/api";
import { loginRedirectFor } from "@/lib/routes";

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { tl, tlf } = useLanguage();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  // Close the mobile drawer on navigation / Escape.
  useEffect(() => { setIsDrawerOpen(false); }, [pathname]);
  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setIsDrawerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDrawerOpen]);
  const { user, isAuthenticated, isInitialized, isLoading, mustChangePin, clearMustChangePin, logout, refreshUser } = useAuth();
  const { isLicensed, isBackendConnected, isLoadingLicense, licenseStatus, refreshLicense } = useLicensing();

  // Signed out on a protected staff page: go cleanly to the
  // /login chooser (carrying this page as the return target)
  // instead of staying on the protected URL behind a sign-in
  // modal. First-run setup and licence states keep their own
  // screens; portal routes have their own sign-in and never
  // render AppShell.
  const signedOutSettled =
    !isLoading && !isLoadingLicense && isInitialized && !isAuthenticated && isLicensed;
  useEffect(() => {
    if (signedOutSettled) router.replace(loginRedirectFor(pathname));
  }, [signedOutSettled, pathname, router]);


  // Forced PIN change: nothing of the app is reachable until done.
  if (isAuthenticated && mustChangePin) {
    return (
      <ChangePinScreen
        endpoint="/auth/change-pin"
        onDone={async (data) => {
          if (data?.access_token) setAuthToken(data.access_token);
          clearMustChangePin();
          refreshUser().catch(() => {});
        }}
        onLogout={() => { logout().catch(() => {}); }}
      />
    );
  }

  return (
    <div className="app-container">
      <Sidebar isOpen={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} />
      <div className="main-wrapper">
        <Navbar onMenuClick={() => setIsDrawerOpen(true)} />
        <main className="content-area" id="main-content" tabIndex={-1}>
          {isAuthenticated && isLicensed ? (
            children
          ) : isLoading || isLoadingLicense ? (
            <div className="card empty-state-card" role="status" aria-label={tl("Loading")}>
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                <Hourglass size={26} aria-hidden="true" />
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>{tl("Loading…")}</h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "420px" }}>{tl("Checking your sign-in and school records.")}</p>
            </div>
          ) : !isBackendConnected && !isLoadingLicense ? (
            <div className="card empty-state-card">
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                <PlugZap size={26} aria-hidden="true" />
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>{tl("Connecting to School Fee Manager Backend")}</h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "460px", marginBottom: "1.25rem" }}>{tl("Unable to establish a connection with the local database engine. Please ensure the desktop application backend service is running.")}</p>
              <button
                type="button"
                onClick={() => refreshLicense()}
                className="btn btn-primary"
              >{tl("Retry Connection")}</button>
            </div>
          ) : !isLicensed && !isLoadingLicense ? (
            <div className="card empty-state-card">
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                {licenseStatus?.status === "EXPIRED" ? <Hourglass size={26} aria-hidden="true" /> : <KeyRound size={26} aria-hidden="true" />}
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>
                {licenseStatus?.status === "EXPIRED" ? tl("Software License Expired") : tl("Software Activation Required")}
              </h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "420px" }}>
                {licenseStatus?.status === "EXPIRED"
                  ? tl("Your license period has elapsed. All your school records and financial data remain safely preserved. Please enter an activation key to continue.")
                  : tl("This software has not been activated. Please enter your activation key to unlock and access School Fee Manager.")}
              </p>
            </div>

          ) : (
            <div className="card empty-state-card">
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                <Hourglass size={26} aria-hidden="true" />
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>{tl("Loading…")}</h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "420px" }}>{tl("Checking your sign-in and school records.")}</p>
            </div>
          )}
        </main>
      </div>

      {/* Global Software Activation Modal (ONLY shown when backend is connected AND software is unactivated/expired) */}
      {!isLoadingLicense && isBackendConnected && !isLicensed && <LicenseActivationModal isOpen={true} />}

      {/* Global First Run Setup Wizard */}
      {!isLoading && !isInitialized && isLicensed && <FirstRunSetupModal isOpen={true} />}

    </div>
  );
};


