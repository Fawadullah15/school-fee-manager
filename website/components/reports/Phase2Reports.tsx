"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  getMonthComparisonReport,
  getClassCollectionReport,
  getDailyCashSummary,
} from "@/lib/api";
import { formatCurrency } from "@/lib/formatters";
import { RefreshCw } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type Row = Record<string, any>;

function rowsFrom(data: any, ...keys: string[]): Row[] {
  if (Array.isArray(data)) return data;
  for (const k of keys) {
    if (Array.isArray(data?.[k])) return data[k];
  }
  return [];
}

function num(row: Row, ...keys: string[]): number | null {
  for (const k of keys) {
    const v = row?.[k];
    if (typeof v === "number") return v;
    if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  }
  return null;
}

function text(row: Row, ...keys: string[]): string {
  for (const k of keys) {
    if (row?.[k] !== undefined && row?.[k] !== null && row?.[k] !== "") return String(row[k]);
  }
  return "—";
}

const thStyle: React.CSSProperties = {
  textAlign: "start",
  padding: "0.5rem 0.75rem",
  borderBottom: "1px solid var(--color-border)",
  color: "var(--color-text-secondary)",
  whiteSpace: "nowrap",
};
const tdStyle: React.CSSProperties = {
  padding: "0.5rem 0.75rem",
  borderBottom: "1px solid var(--color-border)",
  whiteSpace: "nowrap",
};
const numTd: React.CSSProperties = { ...tdStyle, textAlign: "end" };
const numTh: React.CSSProperties = { ...thStyle, textAlign: "end" };

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={title}
      style={{
        backgroundColor: "#FFFFFF",
        border: "1px solid var(--color-border)",
        borderRadius: "var(--radius-md)",
        padding: "1.25rem 1.5rem",
        boxShadow: "var(--shadow-xs)",
      }}
    >
      <h2 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0 }}>{title}</h2>
      <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", margin: "0.25rem 0 1rem" }}>
        {description}
      </p>
      {children}
    </section>
  );
}

function EmptyOrError({ error, emptyText }: { error: string; emptyText: string }) {
  return (
    <p style={{ fontSize: "0.875rem", color: error ? "var(--color-error)" : "var(--color-text-secondary)", margin: 0 }}>
      {error || emptyText}
    </p>
  );
}

export function Phase2Reports() {
  const { tl } = useLanguage();
  const [months, setMonths] = useState<Row[] | null>(null);
  const [classes, setClasses] = useState<Row[] | null>(null);
  const [cash, setCash] = useState<any>(null);
  const [cashDate, setCashDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [errors, setErrors] = useState<{ months: string; classes: string; cash: string }>({
    months: "",
    classes: "",
    cash: "",
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const loadCash = useCallback(async (date: string) => {
    try {
      const data = await getDailyCashSummary(date);
      setCash(data);
      setErrors((e) => ({ ...e, cash: "" }));
    } catch (err: any) {
      setCash(null);
      setErrors((e) => ({ ...e, cash: err?.message || tl("Daily cash summary could not be loaded.") }));
    }
  }, []);

  const loadAll = useCallback(async () => {
    setIsLoading(true);
    const [m, c] = await Promise.allSettled([getMonthComparisonReport(), getClassCollectionReport()]);
    if (m.status === "fulfilled") {
      setMonths(rowsFrom(m.value, "months", "items", "comparison", "rows"));
      setErrors((e) => ({ ...e, months: "" }));
    } else {
      setMonths([]);
      setErrors((e) => ({ ...e, months: m.reason?.message || tl("Month comparison could not be loaded.") }));
    }
    if (c.status === "fulfilled") {
      setClasses(rowsFrom(c.value, "classes", "items", "class_collections", "rows"));
      setErrors((e) => ({ ...e, classes: "" }));
    } else {
      setClasses([]);
      setErrors((e) => ({ ...e, classes: c.reason?.message || tl("Class collection could not be loaded.") }));
    }
    await loadCash(cashDate);
    setIsLoading(false);
    // cashDate intentionally read once per manual refresh
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadCash]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const cashMethods: Row[] = rowsFrom(cash, "methods", "by_method", "payment_methods", "items", "rows");
  const cashTotal = cash ? num(cash, "total", "total_collected", "grand_total", "total_amount") : null;
  const cashCount = cash ? num(cash, "count", "payments_count", "total_payments", "transactions") : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
        <h2 style={{ fontSize: "1.15rem", fontWeight: 700, margin: 0 }}>{tl("Collection Insights")}</h2>
        <Button
          variant="outline"
          size="sm"
          icon={<RefreshCw size={14} className={isLoading ? "spin-animate" : ""} />}
          onClick={loadAll}
          disabled={isLoading}
          aria-label={tl("Refresh collection insights")}
        >
          {tl("Refresh")} </Button>
      </div>

      <Section title={tl("Month Comparison")} description={tl("Fees billed and collected, month by month.")}>
        {months === null ? (
          <EmptyOrError error="" emptyText={tl("Loading…")} />
        ) : months.length === 0 ? (
          <EmptyOrError error={errors.months} emptyText={tl("No monthly fee data yet. Generate fees to see the comparison here.")} />
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
              <thead>
                <tr>
                  <th scope="col" style={thStyle}>{tl("Month")}</th>
                  <th scope="col" style={numTh}>{tl("Billed")}</th>
                  <th scope="col" style={numTh}>{tl("Collected")}</th>
                  <th scope="col" style={numTh}>{tl("Outstanding")}</th>
                  <th scope="col" style={numTh}>{tl("Collection %")}</th>
                  <th scope="col" style={numTh}>{tl("Change vs Previous")}</th>
                </tr>
              </thead>
              <tbody>
                {months.map((r, i) => {
                  const billed = num(r, "billed", "total_billed", "expected", "total_generated", "generated");
                  const collected = num(r, "collected", "total_collected", "collection");
                  const outstanding =
                    num(r, "outstanding", "total_outstanding", "remaining") ??
                    (billed !== null && collected !== null ? billed - collected : null);
                  const pct =
                    num(r, "collection_rate", "collection_percentage", "percentage", "rate") ??
                    (billed && collected !== null ? (collected / billed) * 100 : null);
                  const change = num(r, "change", "change_amount", "difference", "collected_change");
                  const changePct = num(r, "change_percentage", "change_percent", "growth_percentage");
                  return (
                    <tr key={i}>
                      <td style={tdStyle}>{text(r, "month_label", "label", "month", "period", "billing_month")}</td>
                      <td style={numTd}>{billed === null ? "—" : formatCurrency(billed)}</td>
                      <td style={numTd}>{collected === null ? "—" : formatCurrency(collected)}</td>
                      <td style={numTd}>{outstanding === null ? "—" : formatCurrency(outstanding)}</td>
                      <td style={numTd}>{pct === null ? "—" : `${pct.toFixed(1)}%`}</td>
                      <td style={numTd}>
                        {change === null && changePct === null
                          ? "—"
                          : `${change !== null ? formatCurrency(change) : ""}${changePct !== null ? ` (${changePct >= 0 ? "+" : ""}${changePct.toFixed(1)}%)` : ""}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={tl("Class Collection")} description={tl("How much of each class's billed fees has been collected.")}>
        {classes === null ? (
          <EmptyOrError error="" emptyText={tl("Loading…")} />
        ) : classes.length === 0 ? (
          <EmptyOrError error={errors.classes} emptyText={tl("No class collection data yet.")} />
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
              <thead>
                <tr>
                  <th scope="col" style={thStyle}>{tl("Class")}</th>
                  <th scope="col" style={numTh}>{tl("Students")}</th>
                  <th scope="col" style={numTh}>{tl("Billed")}</th>
                  <th scope="col" style={numTh}>{tl("Collected")}</th>
                  <th scope="col" style={numTh}>{tl("Outstanding")}</th>
                  <th scope="col" style={numTh}>{tl("Collection %")}</th>
                </tr>
              </thead>
              <tbody>
                {classes.map((r, i) => {
                  const billed = num(r, "billed", "total_billed", "expected", "total_generated", "generated");
                  const collected = num(r, "collected", "total_collected", "collection");
                  const outstanding =
                    num(r, "outstanding", "total_outstanding", "remaining") ??
                    (billed !== null && collected !== null ? billed - collected : null);
                  const pct =
                    num(r, "collection_rate", "collection_percentage", "percentage", "rate") ??
                    (billed && collected !== null ? (collected / billed) * 100 : null);
                  const students = num(r, "student_count", "students", "students_count");
                  return (
                    <tr key={i}>
                      <td style={tdStyle}>{text(r, "class_name", "class", "name")}</td>
                      <td style={numTd}>{students === null ? "—" : students}</td>
                      <td style={numTd}>{billed === null ? "—" : formatCurrency(billed)}</td>
                      <td style={numTd}>{collected === null ? "—" : formatCurrency(collected)}</td>
                      <td style={numTd}>{outstanding === null ? "—" : formatCurrency(outstanding)}</td>
                      <td style={numTd}>{pct === null ? "—" : `${pct.toFixed(1)}%`}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={tl("Daily Cash Summary")} description={tl("Money received on a day, split by payment method — for end-of-day reconciliation.")}>
        <div style={{ display: "flex", gap: "1rem", alignItems: "flex-end", flexWrap: "wrap", marginBottom: "1rem" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: "0.3rem" }}>
            <label htmlFor="daily-cash-date" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>{tl("Date")}</label>
            <input
              id="daily-cash-date"
              type="date"
              value={cashDate}
              onChange={(e) => {
                setCashDate(e.target.value);
                if (e.target.value) loadCash(e.target.value);
              }}
              style={{ padding: "0.5rem 0.65rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}
            />
          </div>
          {cashTotal !== null && (
            <div style={{ fontSize: "0.875rem" }}>
              <strong>{tl("Total:")} {formatCurrency(cashTotal)}</strong>
              {cashCount !== null ? <span style={{ color: "var(--color-text-secondary)" }}> · {cashCount}  {tl("payment")}{cashCount === 1 ? "" : "s"}</span> : null}
            </div>
          )}
        </div>
        {cash === null && !errors.cash ? (
          <EmptyOrError error="" emptyText={tl("Loading…")} />
        ) : cashMethods.length === 0 ? (
          <EmptyOrError
            error={errors.cash}
            emptyText={cashTotal ? tl("No method breakdown was returned for this day.") : tl("No payments were received on this day.")}
          />
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem" }}>
              <thead>
                <tr>
                  <th scope="col" style={thStyle}>{tl("Payment Method")}</th>
                  <th scope="col" style={numTh}>{tl("Payments")}</th>
                  <th scope="col" style={numTh}>{tl("Amount")}</th>
                </tr>
              </thead>
              <tbody>
                {cashMethods.map((r, i) => {
                  const amount = num(r, "amount", "total", "total_amount", "collected");
                  const count = num(r, "count", "payments_count", "transactions");
                  return (
                    <tr key={i}>
                      <td style={tdStyle}>{text(r, "method", "payment_method", "name", "label")}</td>
                      <td style={numTd}>{count === null ? "—" : count}</td>
                      <td style={numTd}>{amount === null ? "—" : formatCurrency(amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
