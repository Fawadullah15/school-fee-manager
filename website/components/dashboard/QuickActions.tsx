"use client";

import React from "react";
import { useLanguage } from "@/lib/i18n-context";
import Link from "next/link";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import {
  CreditCard,
  UserPlus,
  AlertCircle,
  BarChart3,
  Zap,
} from "lucide-react";

export const QuickActions: React.FC = () => {
  const { canCollectPayment, canManageStudents, isViewer } = useAuth();
  const { t , tl} = useLanguage();

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Zap size={18} color="var(--color-primary)" />
            <span>{t("quickActions")}</span>
          </div>
        }
        subtitle={tl("Frequently performed school administration tasks")}
      />
      <CardBody>
        <div style={{ display: "grid", gridTemplateColumns: isViewer ? "repeat(2, 1fr)" : "repeat(2, 1fr)", gap: "0.75rem" }}>
          
          {/* Action 1: Collect Fee (Hidden for Viewer) */}
          {canCollectPayment && (
            <Link
              href="/fee-submission"
              style={{
                padding: "0.875rem",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--color-primary)",
                color: "#FFFFFF",
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: "0.35rem",
                textAlign: "left",
                cursor: "pointer",
                transition: "opacity 0.15s ease",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.opacity = "0.9")}
              onMouseLeave={(e) => (e.currentTarget.style.opacity = "1")}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                <CreditCard size={16} />
                <strong style={{ fontSize: "0.85rem" }}>{tl("+ Collect Fee")}</strong>
              </div>
              <span style={{ fontSize: "0.7rem", opacity: 0.85 }}>{t("recordStudentPayment")}</span>
            </Link>
          )}

          {/* Action 2: Add Student (Hidden for Viewer) */}
          {canManageStudents && (
            <Link
              href="/students"
              style={{
                padding: "0.875rem",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--color-secondary)",
                color: "var(--color-primary)",
                border: "1px solid var(--color-border)",
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: "0.35rem",
                textAlign: "left",
                cursor: "pointer",
                transition: "background-color 0.15s ease",
              }}
              onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#DBEAFE")}
              onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--color-secondary)")}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                <UserPlus size={16} />
                <strong style={{ fontSize: "0.85rem" }}>{tl("+ Add Student")}</strong>
              </div>
              <span style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>{t("enrollNewStudent")}</span>
            </Link>
          )}


          {/* Action 3: View Dues */}
          <Link
            href="/dues"
            style={{
              padding: "0.875rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-surface)",
              color: "var(--color-text)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: "0.35rem",
              textAlign: "left",
              cursor: "pointer",
              transition: "background-color 0.15s ease",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#EDF2F7")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--color-surface)")}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <AlertCircle size={16} color="var(--color-warning)" />
              <strong style={{ fontSize: "0.85rem" }}>{t("viewDues")}</strong>
            </div>
            <span style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>{t("checkOverdueAging")}</span>
          </Link>

          {/* Action 4: Financial Reports */}
          <Link
            href="/reports"
            style={{
              padding: "0.875rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-surface)",
              color: "var(--color-text)",
              border: "1px solid var(--color-border)",
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: "0.35rem",
              textAlign: "left",
              cursor: "pointer",
              transition: "background-color 0.15s ease",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "#EDF2F7")}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "var(--color-surface)")}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              <BarChart3 size={16} color="var(--color-primary)" />
              <strong style={{ fontSize: "0.85rem" }}>{t("financialReports")}</strong>
            </div>
            <span style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>{t("incomeCollectionReports")}</span>
          </Link>

        </div>
      </CardBody>
    </Card>
  );
};
