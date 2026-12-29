import React from "react";
import { useLanguage } from "@/lib/i18n-context";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/LoadingState";
import { formatCurrency } from "@/lib/formatters";
import { FeeStatusBreakdownData } from "@/types/dashboard";
import { PieChart, CheckCircle2, AlertTriangle, AlertCircle, RefreshCw } from "lucide-react";

export interface FeeStatusBreakdownProps {
  feeStatus?: FeeStatusBreakdownData;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const FeeStatusBreakdown: React.FC<FeeStatusBreakdownProps> = ({
  feeStatus,
  isLoading = false,
  error = null,
  onRetry,
}) => {
  const { t , tl} = useLanguage();
  const paidPct = feeStatus?.paid_percentage || 0;
  // Collected = fully-paid + partial collections; centre shows collection %.
  const collectedAmount = (feeStatus?.paid_amount || 0) + (feeStatus?.partial_amount || 0);
  const totalBilled = feeStatus?.total_billed_amount || 0;
  const collectedPct = totalBilled > 0 ? Math.round((collectedAmount / totalBilled) * 1000) / 10 : 0;
  const remainingAmount = Math.max(0, totalBilled - collectedAmount);
  const partialPct = feeStatus?.partial_percentage || 0;
  const unpaidPct = feeStatus?.unpaid_percentage || 0;
  const hasData = (feeStatus?.total_billed_amount || 0) > 0;
  // Pastel donut geometry (paid = green, partial = amber, unpaid = pink).
  const R = 52;
  const CIRC = 2 * Math.PI * R;
  const seg = (pct: number) => (Math.max(0, Math.min(100, pct)) / 100) * CIRC;
  const donutSegs = [
    { pct: paidPct, color: "var(--chart-green)", label: t("paid") },
    { pct: partialPct, color: "var(--chart-amber)", label: t("partial") },
    { pct: unpaidPct, color: "var(--chart-pink)", label: t("unpaid") },
  ];
  let donutOffset = 0;

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span className="icon-badge icon-badge--lavender" style={{ width: 36, height: 36 }}><PieChart size={17} aria-hidden="true" /></span>
            <span>{t("feeStatusDistribution")}</span>
          </div>
        }
        subtitle={tl("Current billing cycle collection progress")}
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
            <span style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
              {tl("Total:")} {formatCurrency(feeStatus?.total_billed_amount || 0)}
            </span>
          )
        }
      />
      <CardBody>
        {isLoading ? (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <Skeleton width="100%" height="16px" borderRadius="8px" />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
              <Skeleton height="50px" />
              <Skeleton height="50px" />
              <Skeleton height="50px" />
            </div>
          </div>
        ) : error ? (
          <div style={{ padding: "1.5rem", textAlign: "center", backgroundColor: "var(--color-error-light)", borderRadius: "var(--radius-md)" }}>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-error)", marginBottom: "0.75rem" }}>
              {tl("Unable to load fee distribution metrics.")} </p>
            {onRetry && (
              <button
                onClick={onRetry}
                style={{
                  fontSize: "0.75rem",
                  color: "var(--color-ink)",
                  fontWeight: 600,
                }}
              >
                {tl("Try Again")} </button>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            
            {/* Pastel donut + striped stacked progress */}
            <div className="donut-wrap">
              <svg
                width="132" height="132" viewBox="0 0 132 132" role="img"
                aria-label={`${t("collected")} ${collectedPct}%, ${t("partial")} ${partialPct}%, ${t("unpaid")} ${unpaidPct}%`}
                style={{ flexShrink: 0, transform: "rotate(-90deg)" }}
              >
                <circle cx="66" cy="66" r={R} fill="none" stroke="var(--chart-track)" strokeWidth="17" />
                {hasData && donutSegs.map((d) => {
                  const len = seg(d.pct);
                  const el = len > 0 ? (
                    <circle
                      key={d.label} cx="66" cy="66" r={R} fill="none"
                      stroke={d.color} strokeWidth="17" strokeLinecap="round"
                      strokeDasharray={`${Math.max(0, len - 3)} ${CIRC - Math.max(0, len - 3)}`}
                      strokeDashoffset={-donutOffset}
                    >
                      <title>{`${d.label}: ${d.pct}%`}</title>
                    </circle>
                  ) : null;
                  donutOffset += len;
                  return el;
                })}
                <text x="66" y="63" textAnchor="middle" className="donut-center-label"
                  style={{ transform: "rotate(90deg)", transformOrigin: "66px 66px" }}>
                  {collectedPct}%
                </text>
                <text x="66" y="80" textAnchor="middle" className="donut-center-sub"
                  style={{ transform: "rotate(90deg)", transformOrigin: "66px 66px" }}>
                  {t("collected")}
                </text>
              </svg>

              <div style={{ flex: 1, minWidth: "200px", display: "flex", flexDirection: "column", gap: "0.7rem" }}>
                <div
                  className="progress-track" role="img"
                  aria-label={`${t("paid")} ${paidPct}%, ${t("partial")} ${partialPct}%, ${t("unpaid")} ${unpaidPct}%`}
                  style={{ height: "18px" }}
                >
                  {hasData ? (
                    <>
                      <div className="progress-fill progress-fill--green" style={{ width: `${paidPct}%`, borderRadius: 0 }} title={`${t("paid")}: ${paidPct}%`} />
                      <div className="progress-fill progress-fill--amber" style={{ width: `${partialPct}%`, borderRadius: 0 }} title={`${t("partial")}: ${partialPct}%`} />
                      <div className="progress-fill progress-fill--pink" style={{ width: `${unpaidPct}%`, borderRadius: 0 }} title={`${t("unpaid")}: ${unpaidPct}%`} />
                    </>
                  ) : (
                    <div style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.68rem", color: "var(--color-text-muted)", fontWeight: 600 }}>
                      {tl("No billing cycle generated yet")} </div>
                  )}
                </div>
                <p style={{ fontSize: "0.78rem", color: "var(--color-text-secondary)" }}>
                  {t("collected")}: <strong style={{ color: "var(--color-text)" }}>{formatCurrency(collectedAmount)}</strong>
                  {" · "}{t("remaining")}: <strong style={{ color: "var(--color-text)" }}>{formatCurrency(remainingAmount)}</strong>
                </p>
              </div>
            </div>

            {/* 3 pastel status tiles */}
            <div className="fee-tiles">
              {[
                { key: "paid", cls: "fee-tile--paid", icon: <CheckCircle2 size={13} aria-hidden="true" />, label: t("paid"), pct: paidPct, amount: feeStatus?.paid_amount || 0, count: feeStatus?.paid_count || 0, color: "var(--pastel-green-text)" },
                { key: "partial", cls: "fee-tile--partial", icon: <AlertTriangle size={13} aria-hidden="true" />, label: t("partial"), pct: partialPct, amount: feeStatus?.partial_amount || 0, count: feeStatus?.partial_count || 0, color: "var(--pastel-amber-text)" },
                { key: "unpaid", cls: "fee-tile--unpaid", icon: <AlertCircle size={13} aria-hidden="true" />, label: t("unpaid"), pct: unpaidPct, amount: feeStatus?.unpaid_amount || 0, count: feeStatus?.unpaid_count || 0, color: "var(--pastel-pink-text)" },
              ].map((tile) => (
                <div key={tile.key} className={`fee-tile ${tile.cls}`}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.5rem", marginBottom: "0.35rem" }}>
                    <span style={{ fontSize: "0.75rem", fontWeight: 700, color: tile.color, display: "flex", alignItems: "center", gap: "0.3rem" }}>
                      {tile.icon}<span>{tl(String(tile.label ?? ""))}</span>
                    </span>
                    <span style={{ fontSize: "0.85rem", fontWeight: 800, color: tile.color }}>{tile.pct}%</span>
                  </div>
                  <div style={{ fontSize: "1.12rem", fontWeight: 800, letterSpacing: "-0.02em", color: "var(--color-text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }} title={formatCurrency(tile.amount)}>
                    {formatCurrency(tile.amount)}
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                    {tile.count}  {tl("students")} </div>
                </div>
              ))}
            </div>

          </div>
        )}
      </CardBody>
    </Card>
  );
};
