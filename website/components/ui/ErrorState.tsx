import React from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useLanguage, translateLabel } from "@/lib/i18n-context";

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  className?: string;
  style?: React.CSSProperties;
}

export const ErrorState: React.FC<ErrorStateProps> = ({
  title = "Something went wrong",
  message = "We couldn't load this information. Your existing data remains safe. Please try again.",
  onRetry,
  className = "",
  style,
}) => {
  const { language } = useLanguage();
  return (
    <div
      className={`error-state ${className}`.trim()}
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: "3rem 1.5rem",
        textAlign: "center",
        backgroundColor: "var(--color-error-light)",
        border: "1px solid var(--color-error-border)",
        borderRadius: "var(--radius-md)",
        ...style,
      }}
    >
      <div
        style={{
          width: "44px",
          height: "44px",
          borderRadius: "var(--radius-full)",
          backgroundColor: "#FFFFFF",
          color: "var(--color-error)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          marginBottom: "1rem",
          boxShadow: "var(--shadow-xs)",
        }}
      >
        <AlertCircle size={24} />
      </div>
      <h4 style={{ fontSize: "1rem", fontWeight: 600, color: "var(--color-error)", marginBottom: "0.25rem" }}>
        {translateLabel(title, language)}
      </h4>
      <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", maxWidth: "440px", marginBottom: onRetry ? "1.25rem" : 0 }}>
        {translateLabel(message, language)}
      </p>
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          icon={<RefreshCw size={14} />}
          onClick={onRetry}
        >
          Try Again
        </Button>
      )}
    </div>
  );
};
