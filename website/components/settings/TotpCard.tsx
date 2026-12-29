"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getTotpStatus, setupTotp, enableTotp, disableTotp } from "@/lib/api";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

function isEnabled(data: any): boolean {
  return Boolean(data?.enabled ?? data?.is_enabled ?? data?.totp_enabled ?? data?.active);
}

export function TotpCard() {
  const { tl } = useLanguage();
  const { success, error: toastError } = useToast();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [secret, setSecret] = useState<string>("");
  const [otpauthUri, setOtpauthUri] = useState<string>("");
  const [code, setCode] = useState<string>("");
  const [busy, setBusy] = useState<"setup" | "enable" | "disable" | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const data = await getTotpStatus();
      setEnabled(isEnabled(data));
    } catch {
      setEnabled(null);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleSetup = async () => {
    setBusy("setup");
    try {
      const data = await setupTotp();
      setSecret(data.secret || "");
      setOtpauthUri(data.otpauth_uri || "");
    } catch (err: any) {
      toastError(tl("Setup Failed"), err?.message || tl("Two-step verification could not be set up."));
    } finally {
      setBusy(null);
    }
  };

  const handleEnable = async () => {
    setBusy("enable");
    try {
      await enableTotp(code.trim());
      success(tl("Two-Step Verification On"), tl("You will now enter a 6-digit authenticator code when signing in."));
      setSecret("");
      setOtpauthUri("");
      setCode("");
      await loadStatus();
    } catch (err: any) {
      toastError(tl("Code Not Accepted"), err?.message || tl("Check the 6-digit code and try again."));
    } finally {
      setBusy(null);
    }
  };

  const handleDisable = async () => {
    setBusy("disable");
    try {
      await disableTotp(code.trim());
      success(tl("Two-Step Verification Off"), tl("Signing in now needs only your PIN."));
      setCode("");
      await loadStatus();
    } catch (err: any) {
      toastError(tl("Code Not Accepted"), err?.message || tl("Check the 6-digit code and try again."));
    } finally {
      setBusy(null);
    }
  };

  const codeInput = (id: string) => (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
      <label htmlFor={id} style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
        {tl("6-digit authenticator code")} </label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
        placeholder="123456"
        style={{
          padding: "0.5rem 0.65rem",
          borderRadius: "var(--radius-sm)",
          border: "1px solid var(--color-border)",
          width: "160px",
          letterSpacing: "0.2em",
        }}
      />
    </div>
  );

  return (
    <section
      aria-label={tl("Two-step verification")}
      style={{
        backgroundColor: "#FFFFFF",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-md)",
        padding: "1.25rem 1.5rem",
        boxShadow: "var(--shadow-xs)",
        display: "flex",
        flexDirection: "column",
        gap: "1rem",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "0.625rem", flexWrap: "wrap" }}>
        {enabled ? (
          <ShieldCheck size={20} color="var(--color-success)" aria-hidden="true" />
        ) : (
          <ShieldOff size={20} color="var(--color-text-secondary)" aria-hidden="true" />
        )}
        <h2 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0 }}>{tl("Two-Step Verification")}</h2>
        <span className={`badge ${enabled ? "badge-success" : "badge-neutral"}`}>
          {enabled === null ? tl("Status unavailable") : enabled ? tl("On") : tl("Off")}
        </span>
      </div>
      <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: 0 }}>
        {tl("Add a second step to your own sign-in: after your PIN, enter the 6-digit code from an authenticator app (such as Google Authenticator) on your phone.")} </p>

      {!enabled && !secret && (
        <div>
          <Button variant="primary" onClick={handleSetup} isLoading={busy === "setup"}>
            {tl("Set Up Two-Step Verification")} </Button>
        </div>
      )}

      {!enabled && secret && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.875rem" }}>
          <p style={{ fontSize: "0.8125rem", margin: 0 }}>{tl("In your authenticator app, add an account using this secret key, then enter the 6-digit code it shows to finish:")}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
            <label htmlFor="totp-secret" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>{tl("Secret key")}</label>
            <input
              id="totp-secret"
              type="text"
              readOnly
              value={secret}
              onFocus={(e) => e.target.select()}
              style={{ padding: "0.5rem 0.65rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)", fontFamily: "monospace", maxWidth: "420px" }}
            />
          </div>
          {otpauthUri && (
            <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
              <label htmlFor="totp-uri" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
                {tl("Setup link (otpauth URI)")} </label>
              <input
                id="totp-uri"
                type="text"
                readOnly
                value={otpauthUri}
                onFocus={(e) => e.target.select()}
                style={{ padding: "0.5rem 0.65rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)", fontFamily: "monospace", fontSize: "0.75rem" }}
              />
            </div>
          )}
          <div style={{ display: "flex", gap: "1rem", alignItems: "flex-end", flexWrap: "wrap" }}>
            {codeInput("totp-enable-code")}
            <Button variant="primary" onClick={handleEnable} disabled={code.length !== 6} isLoading={busy === "enable"}>
              {tl("Turn On")} </Button>
          </div>
        </div>
      )}

      {enabled && (
        <div style={{ display: "flex", gap: "1rem", alignItems: "flex-end", flexWrap: "wrap" }}>
          {codeInput("totp-disable-code")}
          <Button variant="danger" onClick={handleDisable} disabled={code.length !== 6} isLoading={busy === "disable"}>
            {tl("Turn Off Two-Step Verification")} </Button>
        </div>
      )}
    </section>
  );
}
