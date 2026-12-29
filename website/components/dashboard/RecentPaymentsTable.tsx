import React from "react";
import { useLanguage } from "@/lib/i18n-context";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import { RecentPaymentItemData } from "@/types/dashboard";
import { Receipt, RefreshCw, AlertCircle, CreditCard } from "lucide-react";

export interface RecentPaymentsTableProps {
  payments?: RecentPaymentItemData[];
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const RecentPaymentsTable: React.FC<RecentPaymentsTableProps> = ({
  payments = [],
  isLoading = false,
  error = null,
  onRetry,
}) => {
  const { t , tl, tlf } = useLanguage();
  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span className="icon-badge icon-badge--blue" style={{ width: 36, height: 36 }}><Receipt size={17} aria-hidden="true" /></span>
            <span>{t("recentPaymentLedger")}</span>
          </div>
        }
        subtitle={tl("Latest fee payment vouchers issued")}
        action={
          error ? (
            <button
              onClick={onRetry}
              style={{
                fontSize: "0.75rem",
                color: "var(--color-ink)",
                display: "flex",
                alignItems: "center",
                gap: "0.25rem",
                fontWeight: 600,
              }}
            >
              <RefreshCw size={12} />
              <span>{t("retry")}</span>
            </button>
          ) : (
            <span style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}>
              {payments.length > 0 ? tlf("Showing {0} transactions", payments.length) : tl("Real-time ledger")}
            </span>
          )
        }
      />
      <CardBody style={{ padding: "0 1.1rem 1.2rem" }}>
        {isLoading ? (
          <div style={{ padding: "1.25rem", display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <Skeleton height="32px" />
            <Skeleton height="32px" />
            <Skeleton height="32px" />
          </div>
        ) : error ? (
          <div style={{ padding: "2rem", textAlign: "center", backgroundColor: "var(--color-error-light)" }}>
            <AlertCircle size={24} color="var(--color-error)" style={{ margin: "0 auto 0.5rem auto", display: "block" }} />
            <p style={{ fontSize: "0.875rem", color: "var(--color-error)", marginBottom: "0.75rem" }}>
              {tl("Unable to load recent payments at this moment.")} </p>
            {onRetry && (
              <button
                onClick={onRetry}
                style={{
                  fontSize: "0.8125rem",
                  color: "var(--color-ink)",
                  fontWeight: 600,
                }}
              >
                {tl("Try Again")} </button>
            )}
          </div>
        ) : payments.length === 0 ? (
          <div style={{ padding: "2rem 1rem" }}>
            <EmptyState
              icon={<CreditCard size={24} />}
              title={tl("No payments recorded yet")}
              description={tl("Fee collections and payment vouchers recorded by school staff will appear in this real-time ledger.")}
            />
          </div>
        ) : (
          <Table>
            <Thead>
              <Tr>
                <Th>{tl("Receipt #")}</Th>
                <Th>{t("student")}</Th>
                <Th>{tl("Admission #")}</Th>
                <Th>{t("date")}</Th>
                <Th>{t("amountPaid")}</Th>
                <Th>{t("status")}</Th>
              </Tr>
            </Thead>
            <Tbody>
              {payments.map((p) => (
                <Tr key={p.id}>
                  <Td style={{ whiteSpace: "nowrap" }}>
                    <code style={{ fontSize: "0.8rem", color: "var(--color-ink)", fontWeight: 600 }}>
                      {p.id}
                    </code>
                  </Td>
                  <Td>
                    <div style={{ fontWeight: 600, color: "var(--color-text)" }}>
                      {p.student_name}
                    </div>
                    {p.student_class && (
                      <div style={{ fontSize: "0.725rem", color: "var(--color-text-secondary)" }}>
                        {p.student_class}
                      </div>
                    )}
                  </Td>
                  <Td style={{ color: "var(--color-text-secondary)", fontSize: "0.8125rem", whiteSpace: "nowrap" }}>
                    {p.admission_no}
                  </Td>
                  <Td style={{ color: "var(--color-text-secondary)", fontSize: "0.8125rem", whiteSpace: "nowrap" }}>
                    {p.formatted_date}
                  </Td>
                  <Td style={{ whiteSpace: "nowrap" }}>
                    <strong style={{ color: "var(--color-text)", fontSize: "0.875rem" }}>
                      {p.formatted_amount}
                    </strong>
                  </Td>
                  <Td>
                    <Badge variant={p.status.toLowerCase() === "paid" ? "success" : "warning"}>
                      {p.status}
                    </Badge>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        )}
      </CardBody>
    </Card>
  );
};
