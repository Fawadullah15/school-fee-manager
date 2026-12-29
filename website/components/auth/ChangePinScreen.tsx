"use client";

/**
 * Forced PIN change screen. Shown before entering the app whenever
 * the login/me response says must_change_pin (see lib/pin-change.ts
 * for the assumed contract). Used by staff and all three portals.
 */
import React, { useState } from "react";
import { KeyRound } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";
import { changePin } from "@/lib/pin-change";

export function ChangePinScreen({
  endpoint, token, onDone, onLogout,
}: {
  endpoint: string;
  token?: string | null;
  onDone: (data: any) => void;
  onLogout?: () => void;
}) {
  const { t , tl, tlf } = useLanguage();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 8);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!/^\d{4,8}$/.test(next)) { setError(t("pinTooShort")); return; }
    if (next !== confirm) { setError(t("pinMismatch")); return; }
    if (next === current) { setError(t("pinSameAsOld")); return; }
    setBusy(true);
    try {
      const data = await changePin(endpoint, token || null, current, next);
      onDone(data);
    } catch (err: any) {
      setError(err?.message || t("somethingWrong"));
    } finally {
      setBusy(false);
    }
  };

  const field = (
    label: string, value: string, set: (v: string) => void,
    autoComplete: string, autoFocus = false,
  ) => (
    <label style={{ display: "block" }}>
      <span className="field-label">{tl(String(label ?? ""))}</span>
      <input
        className="form-input" type="password" inputMode="numeric"
        value={value} required autoFocus={autoFocus}
        autoComplete={autoComplete} style={{ minHeight: 52 }}
        onChange={(e) => set(digits(e.target.value))}
      />
    </label>
  );

  return (
    <div style={{
      minHeight: "100dvh", background: "var(--color-bg)",
      display: "flex", alignItems: "center", justifyContent: "center",
      padding: "1.25rem 1rem", boxSizing: "border-box",
    }}>
      <form onSubmit={submit} className="card" style={{
        width: "100%", maxWidth: 440, padding: "1.75rem 1.6rem",
        display: "flex", flexDirection: "column", gap: "1rem",
      }}>
        <div style={{ textAlign: "center" }}>
          <div aria-hidden style={{
            width: 60, height: 60, margin: "0 auto 0.8rem", borderRadius: 20,
            background: "var(--color-ink)", color: "var(--color-on-primary)",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <KeyRound size={26} />
          </div>
          <h1 style={{ fontSize: "1.45rem", fontWeight: 850, letterSpacing: "-0.02em" }}>
            {t("changePin")}
          </h1>
          <p style={{ color: "var(--color-text-secondary)", marginTop: "0.4rem" }}>
            {t("changePinIntro")}
          </p>
        </div>
        {field(t("currentPin"), current, setCurrent, tl("current-password"), true)}
        {field(t("newPin"), next, setNext, tl("new-password"))}
        {field(t("confirmNewPin"), confirm, setConfirm, tl("new-password"))}
        {error && (
          <p role="alert" style={{
            background: "var(--color-error-light)", color: "var(--color-error)",
            border: "1px solid var(--color-error-border)", borderRadius: "var(--radius-md)",
            padding: "0.75rem 1rem", fontSize: "0.875rem",
          }}>{tl(String(error ?? ""))}</p>
        )}
        <button type="submit" className="btn btn-primary btn-lg" disabled={busy}
          style={{ width: "100%" }}>
          {busy ? t("loading") : t("changePin")}
        </button>
        {onLogout && (
          <button type="button" className="btn btn-ghost" onClick={onLogout}
            style={{ width: "100%" }}>
            {t("signOut")}
          </button>
        )}
      </form>
    </div>
  );
}
