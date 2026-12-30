"use client";
import { useLanguage } from "@/lib/i18n-context";

import React, { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { PlugZap, KeyRound, Hourglass, Lock, Crown } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { PlatformSidebar, type PlatformTab } from "@/components/layout/PlatformSidebar";
import { exitSchoolContext, readSchoolContext, shellVariantForPath } from "@/lib/platform-mode";
import { Navbar } from "@/components/layout/Navbar";
import { useAuth } from "@/lib/auth-context";
import { useLicensing } from "@/lib/licensing-context";
import { FirstRunSetupModal } from "@/components/auth/FirstRunSetupModal";
import { LicenseActivationModal } from "@/components/licensing/LicenseActivationModal";
import { ChangePinScreen } from "@/components/auth/ChangePinScreen";
import { setAuthToken, fetchFromApi } from "@/lib/api";
import { loginRedirectFor } from "@/lib/routes";
import { getModules } from "@/lib/phase7b-api";
import Link from "next/link";

// Module toggles (Customization): turning a module off hides it
// from the sidebar AND blocks its routes here. Core students,
// fees and payments have no module and can never be disabled.
const ROUTE_MODULES: Record<string, string> = {
  "/admissions": "admissions", "/enquiries": "enquiries",
  "/attendance": "attendance", "/qr-attendance": "attendance",
  "/staff-attendance": "attendance", "/exams": "exams",
  "/exam-reports": "exams", "/online-exams": "exams",
  "/question-bank": "exams", "/homework": "homework",
  "/timetable": "timetable", "/timetable-generator": "timetable",
  "/certificates": "certificates", "/id-cards": "id_cards",
  "/transport": "transport", "/payroll": "payroll",
  "/library": "library", "/inventory": "inventory",
  "/store": "inventory", "/whatsapp": "whatsapp", "/sms": "sms",
  "/website-cms": "website",
};

interface AppShellProps {
  children: React.ReactNode;
  /** "platform" = Quantum AI Super Admin control shell;
   *  "school" (default) = one distributed school's software. */
  variant?: "platform" | "school";
  platformTab?: PlatformTab;
  onPlatformTab?: (tab: PlatformTab) => void;
  onCreateSchool?: () => void;
}

export const AppShell: React.FC<AppShellProps> = ({
  children, variant, platformTab = "schools", onPlatformTab, onCreateSchool,
}) => {
  const { tl, tlf } = useLanguage();
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const shell = variant ?? shellVariantForPath(pathname);
  const isPlatform = shell === "platform";

  // Close the mobile drawer on navigation / Escape.
  useEffect(() => { setIsDrawerOpen(false); }, [pathname]);
  useEffect(() => {
    if (!isDrawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setIsDrawerOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isDrawerOpen]);
  const { user, isAuthenticated, isInitialized, isLoading, mustChangePin, clearMustChangePin, logout, refreshUser, isSuperAdmin } = useAuth();
  const { language } = useLanguage();
  // Self-service demo banner: only for is_demo tenants.
  const [demoInfo, setDemoInfo] = useState<{ is_demo?: boolean; demo_expires_at?: string | null; name?: string } | null>(null);
  const [schoolContextName, setSchoolContextName] = useState("");
  useEffect(() => {
    if (!isAuthenticated || isPlatform) { setDemoInfo(null); return; }
    fetchFromApi<any>("/schools/current").then((r) => setDemoInfo(r)).catch(() => setDemoInfo(null));
    try { setSchoolContextName(readSchoolContext(window.localStorage)?.name || ""); } catch { setSchoolContextName(""); }
  }, [isAuthenticated, isPlatform, pathname]);
  const { isLicensed, isBackendConnected, isLoadingLicense, licenseStatus, refreshLicense } = useLicensing();

  // Signed out on a protected staff page: go cleanly to the
  // /login chooser (carrying this page as the return target)
  // instead of staying on the protected URL behind a sign-in
  // modal. First-run setup and licence states keep their own
  // screens; portal routes have their own sign-in and never
  // render AppShell.
  const [modules, setModules] = useState<Record<string, boolean> | null>(null);
  useEffect(() => {
    if (!isAuthenticated || isPlatform) return;
    getModules().then((r) => setModules(r.modules || {}))
      .catch(() => setModules({}));
  }, [isAuthenticated, isPlatform, pathname]);
  const routeModule = ROUTE_MODULES[
    Object.keys(ROUTE_MODULES)
      .filter((r) => pathname === r || pathname.startsWith(r + "/"))
      .sort((a, b) => b.length - a.length)[0] || ""];
  const moduleOff = !!routeModule && modules?.[routeModule] === false;
  const modulePending = !!routeModule && modules === null;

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

  const ownerBlocked = isPlatform && isAuthenticated && isLicensed && !isSuperAdmin;
  // Blocked school users get school chrome only: no platform
  // navigation or owner identity is shown to them.
  const chromePlatform = isPlatform && !ownerBlocked;

  return (
    <div className={`app-container${chromePlatform ? " platform-shell" : " school-shell"}`}>
      {chromePlatform ? (
        <PlatformSidebar
          isOpen={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          tab={platformTab}
          onTab={(tab) => onPlatformTab?.(tab)}
          onCreateSchool={() => onCreateSchool?.()}
        />
      ) : (
        <Sidebar isOpen={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} />
      )}
      <div className="main-wrapper">
        <Navbar onMenuClick={() => setIsDrawerOpen(true)} variant={chromePlatform ? "platform" : "school"} />
        <main className="content-area" id="main-content" tabIndex={-1}>
          {!isPlatform && isAuthenticated && isSuperAdmin && (
            <div role="status" className="school-context-banner">
              <span>
                <Crown size={17} aria-hidden="true" style={{ verticalAlign: "-3px", marginInlineEnd: 6 }} />
                {tl("Platform owner viewing school software")}
                {": "}
                <span className="ctx-school">{schoolContextName || demoInfo?.name || tl("Current school")}</span>
                {" · "}{tl("This is one school's separate system, not Platform Control.")}
              </span>
              <a
                href="/super-admin"
                onClick={(e) => {
                  e.preventDefault();
                  try { exitSchoolContext(window.localStorage); } catch { /* storage unavailable */ }
                  router.push("/super-admin");
                }}
              >
                {tl("Back to Platform Control")}
              </a>
            </div>
          )}
          {!isPlatform && isAuthenticated && demoInfo?.is_demo && (
            <div role="status" style={{ background: "#FFF3D6", border: "1px solid #FFE3A3", color: "#5C4300", borderRadius: 16, padding: "0.8rem 1rem", marginBottom: "1rem", display: "flex", flexWrap: "wrap", gap: "0.6rem 1rem", alignItems: "center", justifyContent: "space-between", fontWeight: 650, lineHeight: 1.55 }}>
              <span>
                {(() => {
                  const ends = demoInfo.demo_expires_at
                    ? new Date(demoInfo.demo_expires_at) : null;
                  const daysLeft = ends ? Math.max(0, Math.ceil(
                    (ends.getTime() - Date.now()) / 86400000)) : null;
                  if (language === "ur") {
                    return `یہ آپ کا ڈیمو اسکول ہے، نمونہ ڈیٹا کے ساتھ۔${daysLeft !== null ? ` ${daysLeft} دن باقی ہیں` : ""}${ends ? `، ڈیمو ${ends.toLocaleDateString("ur-PK")} کو ختم ہوگا۔` : ""}`;
                  }
                  return `This is your demo school with sample data.${daysLeft !== null ? ` ${daysLeft} day${daysLeft === 1 ? "" : "s"} left` : ""}${ends ? `, demo ends ${ends.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : ""}`;
                })()}
              </span>
              <a href="https://wa.me/923141976210" target="_blank" rel="noopener noreferrer"
                style={{ background: "#17202B", color: "#FFFFFF", borderRadius: 999, padding: "0.55rem 1.1rem", fontWeight: 800, textDecoration: "none", minHeight: 44, display: "inline-flex", alignItems: "center" }}>
                {language === "ur" ? "اصل اکاؤنٹ کے لیے واٹس ایپ کریں" : "WhatsApp to get your real account"}
              </a>
            </div>
          )}
          {ownerBlocked ? (
            <div className="card empty-state-card" role="alert">
              <div className="icon-badge icon-badge--pink" style={{ width: 64, height: 64, marginBottom: "1.1rem" }}>
                <Lock size={26} aria-hidden="true" />
              </div>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", marginBottom: "0.5rem" }}>
                {tl("Platform Control is owner only")}</h2>
              <p style={{ fontSize: "0.95rem", color: "var(--color-text-secondary)", maxWidth: "480px", marginBottom: "1.25rem" }}>
                {tl("This area belongs to the Quantum AI Super Admin who gives access to schools. Your school software is separate and your records are safe there.")}</p>
              <Link href="/dashboard" className="btn btn-primary">{tl("Go to my school dashboard")}</Link>
            </div>
          ) : isAuthenticated && isLicensed && modulePending ? (
            <div className="card empty-state-card" role="status" aria-label={tl("Loading")}>
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--color-text)" }}>{tl("Loading…")}</h2>
            </div>
          ) : isAuthenticated && isLicensed && moduleOff ? (
            <div className="card empty-state-card">
              <h2 style={{ fontSize: "1.4rem", fontWeight: 800, color: "var(--color-text)", marginBottom: "0.5rem" }}>
                {tl("This module is turned off")}</h2>
              <p style={{ fontSize: "0.95rem", color: "var(--color-text-secondary)", maxWidth: "460px", marginBottom: "1.25rem" }}>
                {tl("An admin turned this module off for your school in Customization. Your records are safe. Turn it back on to use it again.")}</p>
              <Link href="/dashboard" className="btn btn-primary">{tl("Go to Dashboard")}</Link>
            </div>
          ) : isAuthenticated && isLicensed ? (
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


