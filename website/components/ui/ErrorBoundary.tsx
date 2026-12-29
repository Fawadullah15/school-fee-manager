"use client";

import React, { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { translateLabel } from "@/lib/i18n-context";

interface Props {
  children?: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(_: Error): State {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Log error internally without exposing technical noise to user
    console.error("Uncaught React error caught by ErrorBoundary:", error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false });
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  public render() {
    if (this.state.hasError) {
      const lang =
        typeof document !== "undefined" && document.documentElement.lang === "ur"
          ? "ur"
          : "en";
      const tl = (label: string) => translateLabel(label, lang);
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "2rem",
            backgroundColor: "var(--color-surface)",
            textAlign: "center",
          }}
        >
          <div
            style={{
              maxWidth: "480px",
              backgroundColor: "#FFFFFF",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
              padding: "2rem",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <div
              style={{
                width: "48px",
                height: "48px",
                borderRadius: "var(--radius-full)",
                backgroundColor: "var(--color-error-light)",
                color: "var(--color-error)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: "1rem",
              }}
            >
              <AlertTriangle size={24} />
            </div>
            <h2 style={{ fontSize: "1.25rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.5rem" }}>
              {tl("Something went wrong")}
            </h2>
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", marginBottom: "1.5rem", lineHeight: 1.5 }}>
              {tl("The application encountered an unexpected issue. Your existing data remains safe in the database.")}
            </p>
            {/* Plain button: ErrorBoundary sits outside
                LanguageProvider, so shared Button (useLanguage)
                would throw here and mask the original error. */}
            <button
              type="button"
              onClick={this.handleReload}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                minHeight: "44px",
                padding: "0.5rem 1.25rem",
                borderRadius: "var(--radius-md)",
                border: "none",
                backgroundColor: "var(--color-primary)",
                color: "#FFFFFF",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <RefreshCw size={14} />
              {tl("Reload Page")}
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
