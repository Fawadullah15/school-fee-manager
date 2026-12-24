"use client";

import React from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/lib/auth-context";
import { useLicensing } from "@/lib/licensing-context";
import { LoginModal } from "@/components/auth/LoginModal";
import { FirstRunSetupModal } from "@/components/auth/FirstRunSetupModal";
import { LicenseActivationModal } from "@/components/licensing/LicenseActivationModal";

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { user, isAuthenticated, isInitialized, isLoading } = useAuth();
  const { isLicensed, isBackendConnected, isLoadingLicense, licenseStatus, refreshLicense } = useLicensing();


  return (
    <div className="app-container">
      <Sidebar />
      <div className="main-wrapper">
        <Navbar />
        <main className="content-area" id="main-content" tabIndex={-1}>
          {isAuthenticated && isLicensed ? (
            children
          ) : !isBackendConnected && !isLoadingLicense ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                minHeight: "60vh",
                textAlign: "center",
                padding: "2rem",
              }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "50%",
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid #FCA5A5",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.75rem",
                  marginBottom: "1rem",
                }}
              >
                🔌
              </div>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
                Connecting to School Fee Manager Backend
              </h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "460px", marginBottom: "1.25rem" }}>
                Unable to establish a connection with the local database engine. Please ensure the desktop application backend service is running.
              </p>
              <button
                type="button"
                onClick={() => refreshLicense()}
                style={{
                  backgroundColor: "var(--color-primary)",
                  color: "#FFFFFF",
                  border: "none",
                  padding: "0.6rem 1.25rem",
                  borderRadius: "var(--radius-sm)",
                  fontWeight: 600,
                  fontSize: "0.875rem",
                  cursor: "pointer",
                }}
              >
                Retry Connection
              </button>
            </div>
          ) : !isLicensed && !isLoadingLicense ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                minHeight: "60vh",
                textAlign: "center",
                padding: "2rem",
              }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "50%",
                  backgroundColor: "var(--color-surface)",
                  border: `1px solid ${licenseStatus?.status === "EXPIRED" ? "#FECACA" : "var(--color-border)"}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.75rem",
                  marginBottom: "1rem",
                }}
              >
                {licenseStatus?.status === "EXPIRED" ? "⏳" : "🔑"}
              </div>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
                {licenseStatus?.status === "EXPIRED" ? "Software License Expired" : "Software Activation Required"}
              </h2>
              <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "420px" }}>
                {licenseStatus?.status === "EXPIRED"
                  ? "Your license period has elapsed. All your school records and financial data remain safely preserved. Please enter an activation key to continue."
                  : "This software has not been activated. Please enter your activation key to unlock and access School Fee Manager."}
              </p>
            </div>

          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                minHeight: "60vh",
                textAlign: "center",
                padding: "2rem",
              }}
            >
              <div
                style={{
                  width: "56px",
                  height: "56px",
                  borderRadius: "50%",
                  backgroundColor: "var(--color-surface)",
                  border: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "1.75rem",
                  marginBottom: "1rem",
                }}
              >
                🔒
              </div>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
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
      {!isLoading && isInitialized && !isAuthenticated && isLicensed && <LoginModal isOpen={true} />}
    </div>
  );
};


