"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  ShieldCheck,
  KeyRound,
  RefreshCw,
  Calendar,
  Sparkles,
  Clock,
  LogOut,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  getLicenseStatus,
  getActivationInfo,
  activateLicense,
  deactivateLicense,
  getLicenseDiagnostics,
} from "@/lib/api";
import type { LicenseStatus, ActivationInfo, ValidationDiagnostics } from "@/types/licensing";

export function LicenseSettingsCard() {
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus | null>(null);
  const [infoData, setInfoData] = useState<ActivationInfo | null>(null);
  const [licenseKeyInput, setLicenseKeyInput] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<ValidationDiagnostics | null>(null);
  const [alert, setAlert] = useState<{ type: "success" | "error" | "warning"; message: string } | null>(null);

  const showAlert = (type: "success" | "error" | "warning", message: string) => {
    setAlert({ type, message });
    setTimeout(() => setAlert(null), 6000);
  };

  const loadInfo = useCallback(async () => {
    try {
      setIsLoading(true);
      const [status, info] = await Promise.all([
        getLicenseStatus(),
        getActivationInfo().catch(() => null),
      ]);
      setLicenseStatus(status);
      setInfoData(info);
    } catch (err: any) {
      showAlert("error", err.message || "Failed to load licensing information.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInfo();
  }, [loadInfo]);

  const handleKeyChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setLicenseKeyInput(e.target.value.toUpperCase());
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanKey = licenseKeyInput.trim().toUpperCase();
    if (!cleanKey || cleanKey.length < 4) {
      showAlert("warning", "Please enter a valid activation key.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await activateLicense(cleanKey);
      if (res.success) {
        showAlert("success", res.message || "License activated successfully.");
        setLicenseKeyInput("");
        setTestResult(null);
        await loadInfo();
      } else {
        showAlert("error", res.message || "Invalid Activation Key.");
      }
    } catch (err: any) {
      showAlert("error", err.message || "Activation request failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeactivate = async () => {
    if (!window.confirm("Are you sure you want to deactivate the license on this installation?")) return;
    setIsSubmitting(true);
    try {
      const res = await deactivateLicense();
      if (res.success) {
        showAlert("success", res.message || "License deactivated successfully.");
        setTestResult(null);
        await loadInfo();
      }
    } catch (err: any) {
      showAlert("error", err.message || "Could not deactivate license.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRunDiagnostics = async () => {
    setIsTesting(true);
    try {
      const res = await getLicenseDiagnostics();
      setTestResult(res);
      if (res.is_valid) {
        showAlert("success", res.diagnostic_message);
      } else {
        showAlert("warning", res.diagnostic_message);
      }
    } catch (err: any) {
      showAlert("error", err.message || "Failed to run license validation diagnostics.");
    } finally {
      setIsTesting(false);
    }
  };

  if (isLoading) {
    return (
      <div
        style={{
          background: "var(--color-card)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          padding: "3rem",
          textAlign: "center",
          color: "var(--color-text-secondary)",
          fontSize: "0.875rem",
        }}
      >
        Loading licensing details…
      </div>
    );
  }

  const isActivated = licenseStatus?.is_licensed;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {alert && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            fontSize: "0.875rem",
            backgroundColor: alert.type === "success" ? "#ECFDF5" : alert.type === "warning" ? "#FFFBEB" : "#FEF2F2",
            border: `1px solid ${alert.type === "success" ? "#A7F3D0" : alert.type === "warning" ? "#FDE68A" : "#FECACA"}`,
            color: alert.type === "success" ? "#065F46" : alert.type === "warning" ? "#92400E" : "#991B1B",
          }}
        >
          {alert.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{alert.message}</span>
        </div>
      )}

      {/* Summary Status */}
      <div
        style={{
          background: "var(--color-card)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          padding: "1.5rem",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingBottom: "1.25rem",
            borderBottom: "1px solid var(--color-border)",
            flexWrap: "wrap",
            gap: "1rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "var(--radius-md)",
                background: isActivated ? "rgba(22, 163, 74, 0.1)" : "rgba(239, 68, 68, 0.1)",
                color: isActivated ? "#16A34A" : "#DC2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <ShieldCheck size={22} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <h2 style={{ fontSize: "1.05rem", fontWeight: 700, color: "var(--color-text)", margin: 0 }}>
                  Software License
                </h2>
                <span
                  style={{
                    fontSize: "0.6875rem",
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: "9999px",
                    background: isActivated ? "#DCFCE7" : "#FEE2E2",
                    color: isActivated ? "#166534" : "#991B1B",
                    border: `1px solid ${isActivated ? "#BBF7D0" : "#FECACA"}`,
                    textTransform: "uppercase",
                  }}
                >
                  {isActivated ? "● Licensed & Active" : (licenseStatus?.status || "UNACTIVATED")}
                </span>
              </div>
              <p style={{ fontSize: "0.78rem", color: "var(--color-text-secondary)", margin: "0.25rem 0 0 0" }}>
                Cryptographic installation authorization and offline subscription status.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: "0.5rem" }}>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw size={13} />}
              onClick={handleRunDiagnostics}
              isLoading={isTesting}
            >
              Run Integrity Diagnostics
            </Button>
            {isActivated && (
              <Button
                variant="outline"
                size="sm"
                icon={<LogOut size={13} />}
                onClick={handleDeactivate}
                disabled={isSubmitting}
                style={{ color: "var(--color-error)", borderColor: "var(--color-error-border)" }}
              >
                Deactivate
              </Button>
            )}
          </div>
        </div>

        {/* Info Grid */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "1rem",
            marginTop: "1.25rem",
          }}
        >
          <div
            style={{
              padding: "1rem",
              borderRadius: "var(--radius-md)",
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.6875rem", fontWeight: 700, color: "var(--color-text-muted)", textTransform: "uppercase" }}>
              <Sparkles size={13} color="#2563EB" />
              <span>License Plan / Type</span>
            </div>
            <div style={{ fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)", marginTop: "0.375rem" }}>
              {licenseStatus?.plan || "Standard"}
            </div>
            <p style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", margin: "0.25rem 0 0 0" }}>
              {licenseStatus?.license_id ? `ID: ${licenseStatus.license_id}` : "Installation Authorization"}
            </p>
          </div>

          <div
            style={{
              padding: "1rem",
              borderRadius: "var(--radius-md)",
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.6875rem", fontWeight: 700, color: "var(--color-text-muted)", textTransform: "uppercase" }}>
              <Clock size={13} color="#0284C7" />
              <span>Remaining Usage Time</span>
            </div>
            <div style={{ fontSize: "0.9375rem", fontWeight: 700, color: isActivated ? "#166534" : "#991B1B", marginTop: "0.375rem" }}>
              {licenseStatus?.is_demo && licenseStatus?.formatted_remaining_time
                ? licenseStatus.formatted_remaining_time
                : (isActivated ? "Lifetime / Permanent" : "0 seconds")}
            </div>
            <p style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", margin: "0.25rem 0 0 0" }}>
              {licenseStatus?.is_demo ? "Active usage time tracking" : "Perpetual offline license"}
            </p>
          </div>

          <div
            style={{
              padding: "1rem",
              borderRadius: "var(--radius-md)",
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.375rem", fontSize: "0.6875rem", fontWeight: 700, color: "var(--color-text-muted)", textTransform: "uppercase" }}>
              <Calendar size={13} color="#16A34A" />
              <span>Activated On / Key</span>
            </div>
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)", marginTop: "0.375rem" }}>
              {licenseStatus?.activated_at ? new Date(licenseStatus.activated_at).toLocaleDateString() : (isActivated ? "Active" : "Unactivated")}
            </div>
            <p style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)", margin: "0.25rem 0 0 0" }}>
              {licenseStatus?.license_key_masked ? `Key: ${licenseStatus.license_key_masked}` : "No key registered"}
            </p>
          </div>
        </div>


        {/* Diagnostics Output */}
        {testResult && (
          <div
            style={{
              marginTop: "1.25rem",
              padding: "1rem",
              borderRadius: "var(--radius-md)",
              background: testResult.is_valid ? "#F0FDF4" : "#FEF2F2",
              border: `1px solid ${testResult.is_valid ? "#BBF7D0" : "#FECACA"}`,
              fontSize: "0.8125rem",
              color: testResult.is_valid ? "#166534" : "#991B1B",
            }}
          >
            <strong>Integrity Diagnostic Status:</strong> {testResult.diagnostic_message} (Signature: {testResult.signature_verified ? "Valid" : "Invalid"}, Expired: {testResult.is_expired ? "Yes" : "No"})
          </div>
        )}
      </div>

      {/* Enter New Key / Renewal */}
      <div
        style={{
          background: "var(--color-card)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          padding: "1.5rem",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <h3 style={{ fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)", margin: "0 0 0.5rem 0" }}>
          {isActivated ? "Renew or Upgrade License" : "Enter Activation Key"}
        </h3>
        <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: "0 0 1.25rem 0" }}>
          Enter the cryptographic authorization key provided by your software administrator.
        </p>

        <form onSubmit={handleActivate} style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ flex: "1 1 280px" }}>
            <input
              type="text"
              value={licenseKeyInput}
              onChange={handleKeyChange}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              maxLength={19}
              disabled={isSubmitting}
              style={{
                width: "100%",
                padding: "0.625rem 0.875rem",
                fontSize: "1rem",
                fontWeight: 600,
                letterSpacing: "0.08em",
                fontFamily: "Consolas, 'Courier New', monospace",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                backgroundColor: "var(--color-surface)",
                color: "var(--color-text)",
                outline: "none",
              }}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            icon={<KeyRound size={15} />}
            isLoading={isSubmitting}
            disabled={licenseKeyInput.length !== 19 || isSubmitting}
          >
            {isActivated ? "Apply New Key" : "Activate Software"}
          </Button>
        </form>
      </div>
    </div>
  );
}



