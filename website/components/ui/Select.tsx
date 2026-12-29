"use client";
import React, { forwardRef } from "react";
import { useLanguage, translateLabel } from "@/lib/i18n-context";
import { ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string | number;
  label: string;
}

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  helperText?: string;
  error?: string;
  options: SelectOption[];
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, helperText, error, options, className = "", style, id, ...props }, ref) => {
    const { language } = useLanguage();
    const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, "-") : undefined);

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", width: "100%" }}>
        {label && (
          <label
            htmlFor={selectId}
            style={{
              fontSize: "0.8125rem",
              fontWeight: 600,
              color: "var(--color-text)",
            }}
          >
            {translateLabel(label, language)}
          </label>
        )}
        <div style={{ position: "relative", display: "flex", alignItems: "center", width: "100%" }}>
          <select
            id={selectId}
            ref={ref}
            className={`form-select ${error ? "has-error" : ""} ${className}`.trim()}
            style={{
              width: "100%",
              paddingBlock: "0.65rem", paddingInlineStart: "1rem", paddingInlineEnd: "2.5rem", minHeight: "46px",
              borderRadius: "var(--radius-input)",
              border: `1px solid ${error ? "var(--color-error)" : "var(--color-border)"}`,
              backgroundColor: "#FFFFFF",
              color: "var(--color-text)",
              fontSize: "0.875rem",
              outline: "none",
              appearance: "none",
              cursor: "pointer",
              transition: "border-color 0.15s ease, box-shadow 0.15s ease",
              ...style,
            }}
            onFocus={(e) => {
              if (!error) {
                e.currentTarget.style.borderColor = "var(--color-ink)";
                e.currentTarget.style.boxShadow = "0 0 0 3px rgba(16,17,20,0.10)";
              }
            }}
            onBlur={(e) => {
              if (!error) {
                e.currentTarget.style.borderColor = "var(--color-border)";
                e.currentTarget.style.boxShadow = "none";
              }
            }}
            {...props}
          >
            {options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {translateLabel(opt.label, language)}
              </option>
            ))}
          </select>
          <span
            style={{
              position: "absolute",
              insetInlineEnd: "0.9rem",
              display: "inline-flex",
              color: "var(--color-text-secondary)",
              pointerEvents: "none",
            }}
          >
            <ChevronDown size={16} />
          </span>
        </div>
        {error ? (
          <p style={{ fontSize: "0.75rem", color: "var(--color-error)", marginTop: "2px" }}>{translateLabel(error, language)}</p>
        ) : helperText ? (
          <p style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>{translateLabel(helperText, language)}</p>
        ) : null}
      </div>
    );
  }
);

Select.displayName = "Select";
