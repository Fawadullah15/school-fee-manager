"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/Toast";
import { Lock } from "lucide-react";

interface LoginModalProps {
  isOpen: boolean;
  onClose?: () => void;
}

export function LoginModal({ isOpen, onClose }: LoginModalProps) {
  const { login } = useAuth();
  const { success, warning, error } = useToast();
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !pin.trim()) {
      warning("Credentials Required", "Please enter your username and PIN.");
      return;
    }

    setIsLoading(true);
    try {
      await login(username.trim(), pin.trim(), totpCode.trim() || undefined);
      success("Sign In Successful", "Welcome back.");
      if (onClose) onClose();
    } catch (err: any) {
      error("Authentication Failed", err.message || "Incorrect username or PIN.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {}}
      title="Staff Sign In"
      maxWidth="448px"
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.15rem" }}>
        <div className="auth-hero">
          <div className="auth-hero-badge">
            <Lock size={24} aria-hidden="true" />
          </div>
          <h3 style={{ fontSize: "1.3rem", fontWeight: 800, letterSpacing: "-0.02em" }}>School Fee Management</h3>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem" }}>
            Enter your staff credentials to continue
          </p>
        </div>

        <Input
          label="Staff Username"
          placeholder="Enter username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          autoFocus
          autoComplete="off"
          name="username"
          data-lpignore="true"
        />

        <div>
          <Input
            label="Numeric PIN"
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
          <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>4 to 8 digit numeric security PIN</p>
        </div>


        <div>
          <Input
            label="Authenticator Code (if enabled)"
            type="text"
            inputMode="numeric"
            placeholder="6-digit code"
            maxLength={6}
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
            autoComplete="one-time-code"
            name="totp_code"
          />
          <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>
            Only needed if you turned on two-step verification. Leave blank otherwise.
          </p>
        </div>

        <div style={{ paddingTop: "0.35rem" }}>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            style={{ width: "100%" }}
            isLoading={isLoading}
          >
            Sign In
          </Button>
        </div>
      </form>
    </Modal>
  );
}
