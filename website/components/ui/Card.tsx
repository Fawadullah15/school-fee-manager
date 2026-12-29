"use client";
import React from "react";
import { useLanguage, translateLabel } from "@/lib/i18n-context";

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

export interface CardHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}

export const Card: React.FC<CardProps> = ({ children, className = "", style }) => {
  return (
    <div className={`card ${className}`.trim()} style={style}>
      {children}
    </div>
  );
};

export const CardHeader: React.FC<CardHeaderProps> = ({
  title,
  subtitle,
  action,
  className = "",
}) => {
  const { language } = useLanguage();
  const tr = (n: React.ReactNode) =>
    typeof n === "string" ? translateLabel(n, language) : n;
  return (
    <div className={`card-header ${className}`.trim()}>
      <div>
        <h3 style={{ fontSize: "1.08rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)" }}>
          {tr(title)}
        </h3>
        {subtitle && (
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
            {tr(subtitle)}
          </p>
        )}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
};

export const CardBody: React.FC<CardProps> = ({ children, className = "", style }) => {
  return (
    <div className={`card-body ${className}`.trim()} style={style}>
      {children}
    </div>
  );
};

export const CardFooter: React.FC<CardProps> = ({ children, className = "", style }) => {
  return (
    <div className={`card-footer ${className}`.trim()} style={style}>
      {children}
    </div>
  );
};

