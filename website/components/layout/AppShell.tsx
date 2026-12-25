"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { PlugZap, KeyRound, Hourglass, Lock } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/lib/auth-context";
import { useLicensing } from "@/lib/licensing-context";
import { LoginModal } from "@/components/auth/LoginModal";
import { RoleChooser } from "@/components/auth/RoleChooser";
import { FirstRunSetupModal } from "@/components/auth/FirstRunSetupModal";
import { LicenseActivationModal } from "@/components/licensing/LicenseActivationModal";

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const pathname = usePathname();

  // Close the mobile drawer on navigation / Escape.
  useEffect(() => { setIsDrawerOpen(false); }, [pathname]);
  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setIsDrawerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDrawerOpen]);
  const { user, isAuthenticated, isInitialized, isLoading } = useAuth();
  const { isLicensed, isBackendConnected, isLoadingLicense, licenseStatus, refreshLicense } = useLicensing();


  // Root link, signed out: role chooser first (Admin/Teacher/Student/Parent).
  if (pathname === "/" && !isLoading && isInitialized && !isAuthenticated && isLicensed && !showAdminLogin) {
    return <RoleChooser onAdmin={() => setShowAdminLogin(true)} />;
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
            <div className="card empty-state-card" role="status" aria-label="Loading">
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                <Hourglass size={26} aria-hidden="true" />
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>
                Loading…
              </h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "420px" }}>
                Checking your sign-in and school records.
              </p>
            </div>
          ) : !isBackendConnected && !isLoadingLicense ? (
            <div className="card empty-state-card">
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                <PlugZap size={26} aria-hidden="true" />
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>
                Connecting to School Fee Manager Backend
              </h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "460px", marginBottom: "1.25rem" }}>
                Unable to establish a connection with the local database engine. Please ensure the desktop application backend service is running.
              </p>
              <button
                type="button"
                onClick={() => refreshLicense()}
                className="btn btn-primary"
              >
                Retry Connection
              </button>
            </div>
          ) : !isLicensed && !isLoadingLicense ? (
            <div className="card empty-state-card">
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                {licenseStatus?.status === "EXPIRED" ? <Hourglass size={26} aria-hidden="true" /> : <KeyRound size={26} aria-hidden="true" />}
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>
                {licenseStatus?.status === "EXPIRED" ? "Software License Expired" : "Software Activation Required"}
              </h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "420px" }}>
                {licenseStatus?.status === "EXPIRED"
                  ? "Your license period has elapsed. All your school records and financial data remain safely preserved. Please enter an activation key to continue."
                  : "This software has not been activated. Please enter your activation key to unlock and access School Fee Manager."}
              </p>
            </div>

          ) : (
            <div className="card empty-state-card">
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                <Lock size={26} aria-hidden="true" />
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>
                Authentication Required
              </h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "420px" }}>
                Please sign in with your staff account or complete first-time system setup to access school records and management tools.
              </p>
            </div>
          )}
        </main>
      </div>

      {/* Global Software Activation Modal (ONLY shown when backend is connected AND software is unactivated/expired) */}
      {!isLoadingLicense && isBackendConnected && !isLicensed && <LicenseActivationModal isOpen={true} />}

      {/* Global First Run Setup Wizard */}
      {!isLoading && !isInitialized && isLicensed && <FirstRunSetupModal isOpen={true} />}

      {/* Global Staff Login Modal */}
      {!isLoading && isInitialized && !isAuthenticated && isLicensed && (pathname !== "/" || showAdminLogin) && <LoginModal isOpen={true} />}
    </div>
  );
};


