"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { getFeeCollectionDrilldown } from "@/lib/api";
import { FeeCollectionDrilldownResponse, FeeCollectionDrilldownItem } from "@/types/dashboard";
import {
  Search,
  Users,
  CreditCard,
  AlertCircle,
  Clock,
  TrendingDown,
  TrendingUp,
  Receipt,
  X,
  FileSpreadsheet,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";

export interface FeeCollectionDrilldownModalProps {
  isOpen: boolean;
  onClose: () => void;
  drilldownType: string | null;
  year: number;
  month: number;
  className: string;
  section: string;
}

export const FeeCollectionDrilldownModal: React.FC<FeeCollectionDrilldownModalProps> = ({
  isOpen,
  onClose,
  drilldownType,
  year,
  month,
  className,
  section,
}) => {
  const [data, setData] = useState<FeeCollectionDrilldownResponse | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const fetchDrilldown = useCallback(async () => {
    if (!isOpen || !drilldownType) return;
    setIsLoading(true);
    setError(null);
    try {
      const res = await getFeeCollectionDrilldown({
        drilldown_type: drilldownType,
        year,
        month,
        class_name: className,
        section,
        search: searchQuery,
      });
      setData(res);
    } catch (err: any) {
      console.error("Failed to load drilldown data:", err);
      setError(err?.message || "Failed to load detailed records.");
    } finally {
      setIsLoading(false);
    }
  }, [isOpen, drilldownType, year, month, className, section, searchQuery]);

  useEffect(() => {
    if (isOpen) {
      fetchDrilldown();
    } else {
      setData(null);
      setSearchQuery("");
      setError(null);
    }
  }, [isOpen, drilldownType, fetchDrilldown]);

  if (!isOpen || !drilldownType) return null;

  const isExpense = drilldownType === "expenses";
  const isCollected = drilldownType === "collected";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title=""
      maxWidth="850px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem", marginTop: "-0.5rem" }}>
        
        {/* Modal Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "0.875rem",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div>
            <h2 style={{ fontSize: "1.2rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
              {data?.title || "Fee Collection Details"}
            </h2>
            <p style={{ fontSize: "0.8rem", color: "var(--color-text-secondary)", margin: "0.2rem 0 0 0" }}>
              {data ? (
                <>
                  Showing <strong>{data.total_count}</strong> {isExpense ? "expense records" : isCollected ? "receipts" : "students"}
                  {data.total_amount > 0 && (
                    <> • Total: <strong>{data.formatted_total_amount}</strong></>
                  )}
                </>
              ) : (
                "Loading itemized records..."
              )}
            </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <div style={{ position: "relative", minWidth: "220px" }}>
              <Search
                size={14}
                style={{
                  position: "absolute",
                  left: "10px",
                  top: "50%",
                  transform: "translateY(-50%)",
                  color: "var(--color-text-secondary)",
                }}
              />
              <input
                type="text"
                placeholder={isExpense ? "Search expense, category..." : "Search student, class, receipt..."}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: "100%",
                  padding: "0.35rem 0.75rem 0.35rem 2rem",
                  borderRadius: "6px",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.8rem",
                  outline: "none",
                }}
              />
            </div>
          </div>
        </div>

        {/* Table Content */}
        <div style={{ maxHeight: "380px", overflowY: "auto", border: "1px solid var(--color-border)", borderRadius: "8px" }}>
          {isLoading ? (
            <div style={{ padding: "2.5rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
              <RefreshCw size={22} className="spin" style={{ margin: "0 auto 0.5rem auto" }} />
              Loading itemized records from database...
            </div>
          ) : error ? (
            <div style={{ padding: "2rem", textAlign: "center", color: "#DC2626", fontSize: "0.85rem" }}>
              <AlertCircle size={22} style={{ margin: "0 auto 0.5rem auto" }} />
              {error}
            </div>
          ) : !data || data.items.length === 0 ? (
            <div style={{ padding: "2.5rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.85rem" }}>
              No matching records found for the selected criteria.
            </div>
          ) : isExpense ? (
            /* Expense Records Table */
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
              <thead>
                <tr style={{ backgroundColor: "#F8FAFC", color: "var(--color-text-secondary)", textAlign: "left" }}>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Date</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Expense Title</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Category</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Method</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((it) => (
                  <tr key={it.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "8px 12px", color: "var(--color-text-secondary)" }}>{it.expense_date}</td>
                    <td style={{ padding: "8px 12px", fontWeight: 600, color: "var(--color-text)" }}>
                      {it.expense_title}
                      {it.expense_description && (
                        <div style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)", fontWeight: 400 }}>
                          {it.expense_description}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <Badge variant="neutral">{it.expense_category || "General"}</Badge>
                    </td>
                    <td style={{ padding: "8px 12px", color: "var(--color-text-secondary)" }}>{it.payment_method || "Cash"}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, color: "#DC2626" }}>
                      {it.formatted_expense_amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : isCollected ? (
            /* Collected Receipts Table */
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
              <thead>
                <tr style={{ backgroundColor: "#F8FAFC", color: "var(--color-text-secondary)", textAlign: "left" }}>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Receipt #</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Student</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Class</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Date</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Method</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((it) => (
                  <tr key={it.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "8px 12px", fontWeight: 600, color: "var(--color-primary)" }}>
                      {it.receipt_number}
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{it.student_name}</div>
                      <div style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)" }}>{it.student_id_code}</div>
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      {it.class_name} {it.section && it.section !== "—" ? `- ${it.section}` : ""}
                    </td>
                    <td style={{ padding: "8px 12px", color: "var(--color-text-secondary)" }}>{it.payment_date}</td>
                    <td style={{ padding: "8px 12px" }}>
                      <Badge variant="info">{it.payment_method || "Cash"}</Badge>
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, color: "#16A34A" }}>
                      {it.formatted_paid_amount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            /* Student Vouchers Table (Paid / Partial / Unpaid / Remaining / Concessions / Penalties) */
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.82rem" }}>
              <thead>
                <tr style={{ backgroundColor: "#F8FAFC", color: "var(--color-text-secondary)", textAlign: "left" }}>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Student</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600 }}>Class</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>Total Fee</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>Paid</th>
                  <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>Remaining</th>
                  {drilldownType === "penalties" && (
                    <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>Penalty</th>
                  )}
                  {drilldownType === "concessions" && (
                    <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "right" }}>Concession</th>
                  )}
                  <th style={{ padding: "8px 12px", fontWeight: 600, textAlign: "center" }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((it) => (
                  <tr key={it.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "8px 12px" }}>
                      <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{it.student_name}</div>
                      <div style={{ fontSize: "0.72rem", color: "var(--color-text-secondary)" }}>
                        {it.student_id_code} {it.father_name && it.father_name !== "—" ? `• ${it.father_name}` : ""}
                      </div>
                    </td>
                    <td style={{ padding: "8px 12px" }}>
                      {it.class_name} {it.section && it.section !== "—" ? `- ${it.section}` : ""}
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 600 }}>
                      {it.formatted_total_fee}
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right", color: "#16A34A", fontWeight: 600 }}>
                      {it.formatted_paid_amount}
                    </td>
                    <td style={{ padding: "8px 12px", textAlign: "right", color: (it.remaining_balance || 0) > 0 ? "#DC2626" : "inherit", fontWeight: 700 }}>
                      {it.formatted_remaining_balance}
                    </td>
                    {drilldownType === "penalties" && (
                      <td style={{ padding: "8px 12px", textAlign: "right", color: "#EA580C", fontWeight: 600 }}>
                        {it.formatted_penalty}
                      </td>
                    )}
                    {drilldownType === "concessions" && (
                      <td style={{ padding: "8px 12px", textAlign: "right", color: "#16A34A", fontWeight: 600 }}>
                        {it.formatted_concession}
                      </td>
                    )}
                    <td style={{ padding: "8px 12px", textAlign: "center" }}>
                      {it.status === "Paid" ? (
                        <Badge variant="success">Paid</Badge>
                      ) : it.status === "Partially Paid" ? (
                        <Badge variant="warning">Partial</Badge>
                      ) : (
                        <Badge variant="error">Unpaid</Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "0.5rem" }}>
          <Button variant="secondary" size="md" onClick={onClose}>
            Close
          </Button>
        </div>

      </div>
    </Modal>
  );
};
