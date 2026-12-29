// @ts-nocheck
"use client";

import React, { useState } from "react";

import { useLicensing } from "@/lib/licensing-context";
import {
  KeyRound,
  ShieldAlert,
  CheckCircle2,
  Lock,
  ArrowRight,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export function LicenseActivationModal({ isOpen, onClose, onActivated }: { isOpen: boolean; onClose?: any; onActivated?: any }) {
  const { tl } = useLanguage();
  const { activate, licenseStatus } = useLicensing();
  const [keyInput, setKeyInput] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  // Format activation key as XXXX-XXXX-XXXX-XXXX automatically
  const handleKeyChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (raw.length > 16) raw = raw.slice(0, 16);

    const parts: string[] = [];
    for (let i = 0; i < raw.length; i += 4) {
      parts.push(raw.slice(i, i + 4));
    }
    setKeyInput(parts.join("-"));
    setErrorMessage(null);
  };

  const validateInputs = (): boolean => {
    const cleanKey = keyInput.trim().toUpperCase();

    if (!cleanKey) {
      setErrorMessage(tl("Please enter your 16-character Activation Key."));
      return false;
    }

    if (cleanKey.length !== 19 || cleanKey.split("-").length !== 4) {
      setErrorMessage(tl("Activation Key format is invalid. Expected: XXXX-XXXX-XXXX-XXXX."));
      return false;
    }

    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateInputs()) return;

    const cleanKey = keyInput.trim().toUpperCase();

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await activate(cleanKey);
      if (res.success) {
        setSuccessMessage(tl("License activated and verified successfully! Unlocking system..."));
        setTimeout(() => {
          if (onActivated) {
            onActivated();
          } else {
            window.location.reload();
          }
        }, 1200);
      } else {
        let msg = res.message || tl("License activation failed. Please check your Activation Key.");
        if (msg.toLowerCase().includes("expired")) {
          msg = tl("This license has expired. Please contact your software provider for a renewal key.");
        } else if (msg.toLowerCase().includes("revoked")) {
          msg = tl("This license has been revoked and cannot be activated. Please contact support.");
        } else if (msg.toLowerCase().includes("deactivated")) {
          msg = tl("This license has been deactivated. Please contact support.");
        }
        setErrorMessage(msg);
      }
    } catch (err: any) {
      const raw = err.message || "";
      if (raw.toLowerCase().includes("network") || raw.toLowerCase().includes("fetch") || raw.toLowerCase().includes("connect")) {
        setErrorMessage(tl("Unable to connect to the local application service. Please ensure the School Fee Manager service is running."));
      } else {
        setErrorMessage(raw || tl("License activation could not be processed. Please verify your Activation Key."));
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const isFormValid = keyInput.trim().length === 19;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        backgroundColor: "rgba(15, 23, 42, 0.82)",
        backdropFilter: "blur(8px)",
        zIndex: 99999,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "1.5rem",
      }}
    >
      <div
        style={{
          backgroundColor: "#FFFFFF",
          borderRadius: "18px",
          width: "100%",
          maxWidth: "480px",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.4)",
          overflow: "hidden",
          border: "1px solid #CBD5E1",
          animation: "modalFadeIn 0.2s ease-out",
        }}
      >
        {/* Header */}
        <div
          style={{
            background: "linear-gradient(135deg, #0F172A 0%, #1E293B 100%)",
            padding: "2rem 2rem 1.5rem 2rem",
            color: "#FFFFFF",
            textAlign: "center",
            position: "relative",
          }}
        >
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "50%",
              backgroundColor: "rgba(56, 189, 248, 0.12)",
              border: "1px solid rgba(56, 189, 248, 0.3)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 0.875rem auto",
            }}
          >
            <KeyRound size={28} color="#38BDF8" />
          </div>
          <h2
            style={{
              fontSize: "1.375rem",
              fontWeight: 700,
              margin: "0 0 0.375rem 0",
              letterSpacing: "-0.01em",
              color: "#F8FAFC",
            }}
          >{tl("School Fee Manager")}</h2>
          <p
            style={{
              fontSize: "0.875rem",
              color: licenseStatus?.status === "EXPIRED" ? "#FCA5A5" : "#94A3B8",
              margin: 0,
              lineHeight: 1.5,
              maxWidth: "420px",
              marginLeft: "auto",
              marginRight: "auto",
              fontWeight: licenseStatus?.status === "EXPIRED" ? 600 : 400,
            }}
          >
            {licenseStatus?.status === "EXPIRED" ? tl("⏳ Demo License Expired — Enter Renewal Key") : tl("Software License Activation")}
          </p>
        </div>


        {/* Modal Body */}
        <form onSubmit={handleSubmit} style={{ padding: "1.75rem 2rem 2rem 2rem" }}>
          {/* Warning / Error / Success Alerts */}
          {licenseStatus?.warning_message && !errorMessage && !successMessage && (
            <div
              style={{
                backgroundColor: "#FEF2F2",
                border: "1px solid #FECACA",
                borderRadius: "10px",
                padding: "0.75rem 1rem",
                marginBottom: "1.25rem",
                display: "flex",
                alignItems: "flex-start",
                gap: "0.625rem",
                color: "#991B1B",
                fontSize: "0.8125rem",
                lineHeight: 1.4,
              }}
            >
              <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>{licenseStatus.warning_message}</div>
            </div>
          )}

          {errorMessage && (
            <div
              style={{
                backgroundColor: "#FEF2F2",
                border: "1px solid #FECACA",
                borderRadius: "10px",
                padding: "0.75rem 1rem",
                marginBottom: "1.25rem",
                display: "flex",
                alignItems: "flex-start",
                gap: "0.625rem",
                color: "#991B1B",
                fontSize: "0.8125rem",
                lineHeight: 1.4,
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
              <div>{errorMessage}</div>
            </div>
          )}

          {successMessage && (
            <div
              style={{
                backgroundColor: "#F0FDF4",
                border: "1px solid #BBF7D0",
                borderRadius: "10px",
                padding: "0.75rem 1rem",
                marginBottom: "1.25rem",
                display: "flex",
                alignItems: "center",
                gap: "0.625rem",
                color: "#166534",
                fontSize: "0.8125rem",
                fontWeight: 600,
              }}
            >
              <CheckCircle2 size={18} />
              <div>{successMessage}</div>
            </div>
          )}

          {/* Activation Key Input */}
          <div style={{ marginBottom: "1.5rem" }}>
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.375rem",
                fontSize: "0.875rem",
                fontWeight: 600,
                color: "#334155",
                marginBottom: "0.5rem",
              }}
            >
              <KeyRound size={16} color="#64748B" />
              {tl("Activation Key")} </label>
            <input
              type="text"
              value={keyInput}
              onChange={handleKeyChange}
              placeholder={tl("XXXX-XXXX-XXXX-XXXX")}
              maxLength={19}
              disabled={isSubmitting || !!successMessage}
              style={{
                width: "100%",
                padding: "0.875rem 1rem",
                fontSize: "1.125rem",
                fontWeight: 700,
                letterSpacing: "0.12em",
                textAlign: "center",
                fontFamily: "Consolas, 'Courier New', monospace",
                border: "2px solid #CBD5E1",
                borderRadius: "10px",
                backgroundColor: "#FFFFFF",
                color: "#0F172A",
                outline: "none",
                transition: "border-color 0.15s ease",
              }}
              onFocus={(e) => (e.target.style.borderColor = "#2563EB")}
              onBlur={(e) => (e.target.style.borderColor = "#CBD5E1")}
            />
            <div
              style={{
                fontSize: "0.75rem",
                color: "#64748B",
                marginTop: "0.375rem",
                textAlign: "center",
              }}
            >{tl("16-character alphanumeric authorization key")}</div>
          </div>

          {/* Action Button */}
          <button
            type="submit"
            disabled={isSubmitting || !!successMessage || !isFormValid}
            style={{
              width: "100%",
              padding: "0.875rem 1.5rem",
              fontSize: "0.9375rem",
              fontWeight: 600,
              color: "#FFFFFF",
              backgroundColor: isFormValid && !isSubmitting ? "#2563EB" : "#94A3B8",
              border: "none",
              borderRadius: "10px",
              cursor: isFormValid && !isSubmitting ? "pointer" : "not-allowed",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.5rem",
              boxShadow:
                isFormValid && !isSubmitting
                  ? "0 4px 6px -1px rgba(37, 99, 235, 0.25)"
                  : "none",
              transition: "background-color 0.15s ease",
            }}
          >
            {isSubmitting ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                {tl("Validating Key...")} </>
            ) : (
              <>
                {tl("Activate Software")} <ArrowRight size={18} />
              </>
            )}
          </button>

          {/* Footer note */}
          <div
            style={{
              marginTop: "1.25rem",
              paddingTop: "1rem",
              borderTop: "1px solid #F1F5F9",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.5rem",
              fontSize: "0.75rem",
              color: "#64748B",
              textAlign: "center",
            }}
          >
            <Lock size={14} color="#64748B" />
            <span>{tl("🔒 Activation keys are issued by your software administrator.")}</span>
          </div>
        </form>
      </div>
    </div>
  );
}

