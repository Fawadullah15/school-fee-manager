"use client";
import React, { forwardRef } from "react";
import { useLanguage, translateLabel } from "@/lib/i18n-context";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

/**
 * Normalizes numeric input strings to prevent unwanted leading zeros (e.g. "0100" -> "100", "05" -> "5")
 * while strictly preserving intentional zeros ("0"), decimals ("0.5", "0.05"), negative numbers ("-5"),
 * and empty strings ("").
 */
export const normalizeNumericInput = (val: string): string => {
  if (val === "" || val === null || val === undefined) return "";
  // Keep valid solitary zero, negative sign, negative zero
  if (val === "0" || val === "-0" || val === "-") return val;
  // Keep decimals starting with 0. or -0. (e.g. "0.5", "0.", "0.05", "-0.25")
  if (/^-?0\./.test(val)) return val;
  // Strip unwanted leading zero(s) before non-zero digits (e.g. "0100" -> "100", "05" -> "5", "-050" -> "-50")
  if (/^-?0+[1-9]/.test(val)) {
    return val.replace(/^(-?)0+([1-9])/, "$1$2");
  }
  // If multiple zeros with no decimal (e.g. "00" or "000"), normalize to single "0"
  if (/^-?0{2,}$/.test(val)) {
    return val.replace(/^(-?)0+$/, "$10");
  }
  return val;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, helperText, error, leftIcon, rightIcon, className = "", style, id, type, value, onChange, onFocus, onBlur, placeholder, ...props }, ref) => {
    const { language } = useLanguage();
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, "-") : undefined);
    const isNumeric = type === "number" || props.inputMode === "numeric" || props.inputMode === "decimal";

    const normalizedValue = isNumeric && typeof value === "string" ? normalizeNumericInput(value) : value;

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      if (isNumeric) {
        const raw = e.target.value;
        const normalized = normalizeNumericInput(raw);
        if (normalized !== raw) {
          e.target.value = normalized;
          e.currentTarget.value = normalized;
        }
      }
      if (onChange) {
        onChange(e);
      }
    };

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      if (!error) {
        e.currentTarget.style.borderColor = "var(--color-ink)";
        e.currentTarget.style.boxShadow = "0 0 0 3px rgba(16,17,20,0.10)";
      }

      // Auto-select text on focus when input has default zero so typing replaces it seamlessly
      if (isNumeric) {
        const v = e.currentTarget.value;
        if (v === "0" || v === "0.0" || v === "0.00") {
          setTimeout(() => {
            if (typeof window !== "undefined" && document.activeElement === e.currentTarget) {
              e.currentTarget.select();
            }
          }, 0);
        }
      }

      if (onFocus) {
        onFocus(e);
      }
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      if (!error) {
        e.currentTarget.style.borderColor = "var(--color-border)";
        e.currentTarget.style.boxShadow = "none";
      }
      if (onBlur) {
        onBlur(e);
      }
    };

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "0.35rem", width: "100%" }}>
        {label && (
          <label
            htmlFor={inputId}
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
          {leftIcon && (
            <span
              style={{
                position: "absolute",
                insetInlineStart: "0.9rem",
                display: "inline-flex",
                color: "var(--color-text-secondary)",
                pointerEvents: "none",
              }}
            >
              {leftIcon}
            </span>
          )}
          <input
            id={inputId}
            ref={ref}
            type={type}
            value={normalizedValue}
            onChange={handleChange}
            onFocus={handleFocus}
            onBlur={handleBlur}
            className={`form-input ${error ? "has-error" : ""} ${className}`.trim()}
            style={{
              width: "100%",
              paddingBlock: "0.65rem",
              paddingInlineStart: leftIcon ? "2.5rem" : "1rem",
              paddingInlineEnd: rightIcon ? "2.5rem" : "1rem",
              minHeight: "46px",
              borderRadius: "var(--radius-input)",
              border: `1px solid ${error ? "var(--color-error)" : "var(--color-border)"}`,
              backgroundColor: "#FFFFFF",
              color: "var(--color-text)",
              fontSize: "0.875rem",
              outline: "none",
              transition: "border-color 0.15s ease, box-shadow 0.15s ease",
              ...style,
            }}
            placeholder={placeholder ? translateLabel(placeholder, language) : placeholder}
            {...props}
          />
          {rightIcon && (
            <span
              style={{
                position: "absolute",
                insetInlineEnd: "0.9rem",
                display: "inline-flex",
                color: "var(--color-text-secondary)",
              }}
            >
              {rightIcon}
            </span>
          )}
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

Input.displayName = "Input";

