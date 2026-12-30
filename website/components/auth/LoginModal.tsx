"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/Toast";
import { Lock } from "lucide-react";
import { needsSchoolCode } from "@/lib/pin-change";
import { useLanguage } from "@/lib/i18n-context";

interface LoginModalProps {
  isOpen: boolean;
  /** Called after a successful sign-in. */
  onClose?: () => void;
  /** Called when the user dismisses the form (X / backdrop). */
  onDismiss?: () => void;
}

export function LoginModal({ isOpen, onClose, onDismiss }: LoginModalProps) {
  const { login } = useAuth();
  const { success, warning, error } = useToast();
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [schoolCode, setSchoolCode] = useState("");
  // Hidden until the server says the username exists in more than
  // one school; then it appears and is required (Phase 2).
  const [showSchoolCode, setShowSchoolCode] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const { t, language , tl} = useLanguage();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !pin.trim()) {
      warning(tl("Credentials Required"), tl("Please enter your username or email and PIN."));
      return;
    }

    setIsLoading(true);
    try {
      await login(username.trim(), pin.trim(), totpCode.trim() || undefined,
        showSchoolCode ? schoolCode.trim() || undefined : undefined);
      success(tl("Sign In Successful"), tl("Welcome back."));
      if (onClose) onClose();
    } catch (err: any) {
      if (needsSchoolCode(err) && !showSchoolCode) {
        setShowSchoolCode(true);
        warning(t("schoolCode"), t("schoolCodeHint"));
        return;
      }
      error(tl("Authentication Failed"), err.message || tl("Incorrect username or PIN."));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => { if (onDismiss) onDismiss(); }}
      title={t("signIn")}
      maxWidth="448px"
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.15rem" }}>
        <div className="auth-hero">
          <div className="auth-hero-badge">
            <Lock size={24} aria-hidden="true" />
          </div>
          <h3 style={{ fontSize: "1.3rem", fontWeight: 800, letterSpacing: "-0.02em" }}>{tl("School Fee Management")}</h3>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem" }}>
            {tl("Enter your staff credentials to continue")} </p>
        </div>

        <Input
          label={tl("Username or email")}
          placeholder={tl("Enter username or email")}
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          autoFocus
          autoComplete="off"
          name="username"
          data-lpignore="true"
        />

        {showSchoolCode && (
          <div>
            <Input
              label={t("schoolCode")}
              placeholder={language === "ur" ? "اسکول کوڈ درج کریں" : tl("Enter your school code")}
              value={schoolCode}
              onChange={(e) => setSchoolCode(e.target.value)}
              required
              autoFocus
              autoComplete="off"
              name="school_code"
            />
            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>
              {t("schoolCodeHint")}
            </p>
          </div>
        )}

        <div>
          <Input
            label={tl("Numeric PIN")}
            type="password"
            placeholder="••••"
            maxLength={8}
            value={pin}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, "");
              setPin(val);
            }}
            required
            autoComplete="new-password"
            name="pin"
            data-lpignore="true"
          />
          <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>{tl("4 to 8 digit numeric security PIN")}</p>
        </div>


        <div>
          <Input
            label={tl("Authenticator Code (if enabled)")}
            type="text"
            inputMode="numeric"
            placeholder={tl("6-digit code")}
            maxLength={6}
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
            autoComplete="one-time-code"
            name="totp_code"
          />
          <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>{tl("Only needed if you turned on two-step verification. Leave blank otherwise.")}</p>
        </div>

        <div style={{ paddingTop: "0.35rem" }}>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            style={{ width: "100%" }}
            isLoading={isLoading}
          >
            {tl("Sign In")} </Button>
        </div>
      </form>
    </Modal>
  );
}
