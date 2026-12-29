"use client";

import React, { createContext, useContext, useState, useCallback } from "react";
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from "lucide-react";
import { ToastMessage, ToastVariant } from "@/types/ui";
import { useLanguage, translateLabel } from "@/lib/i18n-context";

interface ToastContextType {
  toast: (message: Omit<ToastMessage, "id">) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { language, tl } = useLanguage();
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    ({ title, description, variant, duration = 4000 }: Omit<ToastMessage, "id">) => {
      const id = Math.random().toString(36).substring(2, 9);
      const newToast: ToastMessage = { id, title, description, variant, duration };
      setToasts((prev) => [...prev, newToast]);

      if (duration > 0) {
        setTimeout(() => {
          removeToast(id);
        }, duration);
      }
    },
    [removeToast]
  );

  const success = useCallback((title: string, description?: string) => {
    toast({ title, description, variant: "success" });
  }, [toast]);

  const error = useCallback((title: string, description?: string) => {
    toast({ title, description, variant: "error" });
  }, [toast]);

  const warning = useCallback((title: string, description?: string) => {
    toast({ title, description, variant: "warning" });
  }, [toast]);

  const info = useCallback((title: string, description?: string) => {
    toast({ title, description, variant: "info" });
  }, [toast]);

  const getIcon = (variant: ToastVariant) => {
    switch (variant) {
      case "success":
        return <CheckCircle2 size={18} color="var(--color-success)" />;
      case "error":
        return <AlertCircle size={18} color="var(--color-error)" />;
      case "warning":
        return <AlertTriangle size={18} color="var(--color-warning)" />;
      case "info":
        return <Info size={18} color="var(--color-info)" />;
    }
  };

  return (
    <ToastContext.Provider value={{ toast, success, error, warning, info }}>
      {children}
      {/* Toast Notification Container */}
      <div
        style={{
          position: "fixed",
          bottom: "1.5rem",
          insetInlineEnd: "1.5rem",
          zIndex: 9999,
          display: "flex",
          flexDirection: "column",
          gap: "0.5rem",
          maxWidth: "400px",
          width: "100%",
          pointerEvents: "none",
        }}
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            style={{
              pointerEvents: "auto",
              backgroundColor: "#FFFFFF",
              border: `1px solid var(--color-border)`,
              borderInlineStart: `5px solid ${
                t.variant === "success"
                  ? "var(--color-success)"
                  : t.variant === "error"
                  ? "var(--color-error)"
                  : t.variant === "warning"
                  ? "var(--color-warning)"
                  : "var(--color-info)"
              }`,
              borderRadius: "var(--radius-md)",
              padding: "1rem 1.15rem",
              boxShadow: "var(--shadow-md)",
              display: "flex",
              alignItems: "flex-start",
              gap: "0.75rem",
              animation: "toastSlideIn 0.2s ease-out",
            }}
          >
            <span style={{ marginTop: "1px", flexShrink: 0 }}>{getIcon(t.variant)}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: "0.875rem", color: "var(--color-text)" }}>
                {translateLabel(t.title, language)}
              </div>
              {t.description && (
                <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {translateLabel(t.description, language)}
                </div>
              )}
            </div>
            <button
              onClick={() => removeToast(t.id)}
              style={{
                color: "var(--color-text-muted)",
                width: "32px", height: "32px", flexShrink: 0,
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-surface-soft)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
              aria-label={tl("Dismiss")}
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
};
