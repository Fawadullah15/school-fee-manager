"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Skeleton } from "@/components/ui/LoadingState";
import { useAuth } from "@/lib/auth-context";
import { StudentDuesDetailData } from "@/types/dues";
import { getStudentDuesDetail } from "@/lib/api";
import {
  CreditCard,
  AlertCircle,
  Clock,
  User,
  Calendar,
  Layers,
  ArrowRight,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface StudentDuesDetailModalProps {
  studentId: number | null;
  isOpen: boolean;
  onClose: () => void;
  onRecordPayment: (studentId: number) => void;
}

const AGING_BADGE_VARIANTS: Record<string, "success" | "info" | "warning" | "error" | "neutral"> = {
  Current: "success",
  "1–30 Days": "info",
  "31–60 Days": "warning",
  "61–90 Days": "warning",
  "90+ Days": "error",
};

export const StudentDuesDetailModal: React.FC<StudentDuesDetailModalProps> = ({
  studentId,
  isOpen,
  onClose,
  onRecordPayment,
}) => {
  const { tl } = useLanguage();
  const { canCollectPayment } = useAuth();
  const [detailData, setDetailData] = useState<StudentDuesDetailData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (studentId && isOpen) {
      setIsLoading(true);
      setError(null);
      getStudentDuesDetail(studentId)
        .then((data) => {
          setDetailData(data);
        })
        .catch((err: any) => {
          console.error(tl("Failed to load student dues detail:"), err);
          setError(err?.message || tl("Unable to load student dues breakdown."));
        })
        .finally(() => {
          setIsLoading(false);
        });
    }
  }, [studentId, isOpen]);

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <AlertCircle size={18} color="#DC2626" />
          <span style={{ fontWeight: 700, fontSize: "1.05rem" }}>
            {tl("Student Outstanding Dues Breakdown")} </span>
        </div>
      }
      maxWidth="780px"
      footer={
        <div style={{ display: "flex", justifyContent: canCollectPayment ? "space-between" : "flex-end", width: "100%" }}>
          {canCollectPayment && (
            <Button
              variant="primary"
              size="md"
              icon={<CreditCard size={16} />}
              disabled={!detailData || detailData.total_outstanding <= 0}
              onClick={() => {
                if (detailData) {
                  onClose();
                  onRecordPayment(detailData.student_id);
                }
              }}
            >
              {tl("Record Payment Now")} </Button>
          )}

          <Button variant="outline" onClick={onClose}>
            {tl("Close")} </Button>
        </div>
      }
    >

      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {error && (
          <div
            style={{
              padding: "0.875rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-error-light)",
              border: "1px solid var(--color-error-border)",
              color: "var(--color-error)",
              fontSize: "0.85rem",
            }}
          >
            {tl(String(error ?? ""))}
          </div>
        )}

        {isLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", padding: "1rem" }}>
            <Skeleton height="60px" />
            <Skeleton height="120px" />
          </div>
        ) : detailData ? (
          <>
            {/* Student Profile Card */}
            <div
              style={{
                backgroundColor: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-sm)",
                padding: "1rem 1.25rem",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "1rem",
              }}
            >
              <div>
                <div style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {detailData.student_name}
                </div>
                <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                  {tl("Roll No / ID:")} <strong>{detailData.student_id_code}</strong>  {tl("• Class:")} <strong>{detailData.class_name}</strong>
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "2px" }}>
                  {tl("Father:")} {detailData.father_name}  {tl("• Phone:")} {detailData.guardian_phone}
                </div>
              </div>

              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", textTransform: "uppercase", fontWeight: 600 }}>
                  {tl("Net Outstanding Balance")} </div>
                <div style={{ fontSize: "1.5rem", fontWeight: 800, color: "#DC2626", marginTop: "2px" }}>
                  {detailData.formatted_total_outstanding}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
                  {tl("Billed:")} {detailData.formatted_total_billed}{' '}{tl("| Paid:")}{' '}{detailData.formatted_total_paid}
                </div>
              </div>
            </div>

            {/* Unpaid Monthly Vouchers Table */}
            <div>
              <h3 style={{ fontSize: "0.9rem", fontWeight: 700, marginBottom: "0.5rem", color: "var(--color-text)" }}>
                {tl("Itemized Unpaid Monthly Vouchers")} </h3>

              {detailData.vouchers.length === 0 ? (
                <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.875rem" }}>
                  {tl("This student has no outstanding monthly fee records.")} </div>
              ) : (
                <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", overflow: "hidden" }}>
                  <Table>
                    <Thead>
                      <Tr>
                        <Th>{tl("Billing Period")}</Th>
                        <Th>{tl("Due Date")}</Th>
                        <Th style={{ textAlign: "right" }}>{tl("Monthly Fee")}</Th>
                        <Th style={{ textAlign: "right" }}>{tl("Prior Arrears")}</Th>
                        <Th style={{ textAlign: "right" }}>{tl("Total Due")}</Th>
                        <Th style={{ textAlign: "right" }}>{tl("Paid")}</Th>
                        <Th style={{ textAlign: "right" }}>{tl("Outstanding")}</Th>
                        <Th>{tl("Aging")}</Th>
                      </Tr>
                    </Thead>
                    <Tbody>
                      {detailData.vouchers.map((v) => {
                        const badgeVariant = AGING_BADGE_VARIANTS[v.aging_bracket] || "neutral";

                        return (
                          <Tr key={v.monthly_fee_id}>
                            <Td style={{ fontWeight: 600 }}>{v.billing_period}</Td>
                            <Td style={{ fontSize: "0.78125rem", color: "var(--color-text-secondary)" }}>
                              {v.due_date || "—"}
                            </Td>
                            <Td style={{ textAlign: "right", color: "var(--color-text-secondary)" }}>
                              {v.formatted_current_amount}
                            </Td>
                            <Td style={{ textAlign: "right", color: v.previous_arrears > 0 ? "#DC2626" : "#64748B" }}>
                              {v.formatted_previous_arrears}
                            </Td>
                            <Td style={{ textAlign: "right", fontWeight: 600 }}>
                              {v.formatted_total_due}
                            </Td>
                            <Td style={{ textAlign: "right", color: "#16A34A" }}>
                              {v.formatted_paid_amount}
                            </Td>
                            <Td style={{ textAlign: "right", fontWeight: 700, color: "#DC2626" }}>
                              {v.formatted_outstanding}
                            </Td>
                            <Td>
                              <Badge variant={badgeVariant}>
                                <Clock size={10} style={{ marginRight: "3px" }} />
                                {v.aging_bracket} ({v.age_in_days}{tl("d)")}</Badge>
                            </Td>
                          </Tr>
                        );
                      })}
                    </Tbody>
                  </Table>
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
};
