"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { getAuditLogs, getAuditLogsCsvDownloadUrl, getSchoolClasses, AuditLogFilterParams } from "@/lib/api";
import { AuditLog, AuditLogListResponse } from "@/types/auth";
import { SchoolClass } from "@/types/academic";
import {
  Search,
  ClipboardList,
  CheckCircle2,
  XCircle,
  Download,
  Calendar,
  Layers,
  User as UserIcon,
  Clock,
  Eye,
  Activity,
  ArrowRight,
  ShieldCheck,
  Receipt,
  GraduationCap,
  Banknote,
  DollarSign,
  DatabaseBackup,
  Settings,
  Sparkles,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

// Module styling & icon configuration
const MODULE_CONFIG: Record<string, { bg: string; text: string; label: string; icon: React.ComponentType<any> }> = {
  STUDENTS: { bg: "#EFF6FF", text: "#2563EB", label: "Students", icon: GraduationCap },
  STUDENT: { bg: "#EFF6FF", text: "#2563EB", label: "Students", icon: GraduationCap },
  FEES: { bg: "#F0FDF4", text: "#16A34A", label: "Fees", icon: Banknote },
  FINANCIAL: { bg: "#F0FDF4", text: "#16A34A", label: "Fees & Finance", icon: Banknote },
  PAYMENTS: { bg: "#ECFDF5", text: "#059669", label: "Payments", icon: DollarSign },
  PAYMENT: { bg: "#ECFDF5", text: "#059669", label: "Payments", icon: DollarSign },
  EXPENSES: { bg: "#FFF7ED", text: "#EA580C", label: "Expenses", icon: Receipt },
  EXPENSE: { bg: "#FFF7ED", text: "#EA580C", label: "Expenses", icon: Receipt },
  PROMOTION: { bg: "#FAF5FF", text: "#9333EA", label: "Promotion", icon: Sparkles },
  ACADEMIC: { bg: "#FAF5FF", text: "#9333EA", label: "Academics", icon: Sparkles },
  VOUCHERS: { bg: "#F0F9FF", text: "#0284C7", label: "Vouchers", icon: Receipt },
  RECEIPTS: { bg: "#F0F9FF", text: "#0284C7", label: "Receipts", icon: Receipt },
  REPORTS: { bg: "#FDF2F8", text: "#DB2777", label: "Reports", icon: ClipboardList },
  SETTINGS: { bg: "#FFFBEB", text: "#D97706", label: "Settings", icon: Settings },
  SYSTEM: { bg: "#FFFBEB", text: "#D97706", label: "System", icon: Settings },
  BACKUP: { bg: "#ECFEFF", text: "#0891B2", label: "Backup", icon: DatabaseBackup },
  AUTH: { bg: "#EEF2FF", text: "#4F46E5", label: "Auth / Staff", icon: ShieldCheck },
  STAFF: { bg: "#EEF2FF", text: "#4F46E5", label: "Staff", icon: UserIcon },
};

function formatActionTitle(action: string): string {
  if (!action) return "—";
  return action
    .replace(/_/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function parseJsonSafe(val: any): Record<string, any> | null {
  if (!val) return null;
  if (typeof val === "object") return val;
  try {
    return JSON.parse(val);
  } catch {
    return null;
  }
}

export function AuditLogTable() {
  const { tl , tlf } = useLanguage();
  const { error } = useToast();

  const [data, setData] = useState<AuditLogListResponse>({
    items: [],
    total: 0,
    page: 1,
    page_size: 50,
    total_pages: 1,
    today_count: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isForbidden, setIsForbidden] = useState(false);
  const [availableClasses, setAvailableClasses] = useState<SchoolClass[]>([]);

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("All");
  const [dateRange, setDateRange] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [classFilter, setClassFilter] = useState("All");
  const [sortOrder, setSortOrder] = useState("desc");
  const [page, setPage] = useState(1);

  // Modal State
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Load configured classes for filter dropdown
  useEffect(() => {
    getSchoolClasses(true)
      .then((cls) => setAvailableClasses(cls))
      .catch(() => {});
  }, []);

  // Fetch audit logs
  useEffect(() => {
    loadLogs();
  }, [debouncedSearch, moduleFilter, dateRange, startDate, endDate, classFilter, sortOrder, page]);

  const loadLogs = async () => {
    setIsLoading(true);
    try {
      const params: AuditLogFilterParams = {
        search: debouncedSearch.trim() || undefined,
        module: moduleFilter !== "All" ? moduleFilter : undefined,
        date_range: dateRange !== "all" ? dateRange : undefined,
        start_date: dateRange === "custom" && startDate ? startDate : undefined,
        end_date: dateRange === "custom" && endDate ? endDate : undefined,
        class_name: classFilter !== "All" ? classFilter : undefined,
        sort_order: sortOrder,
        page,
        page_size: 50,
      };

      const res = await getAuditLogs(params);
      setData(res);
    } catch (err: any) {
      if (err?.status === 403 || /permission|administrator/i.test(err?.message || "")) {
        setIsForbidden(true);
      } else {
        error(tl("Activity Log Error"), err.message || tl("Failed to load activity logs."));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleExportCsv = () => {
    const params: AuditLogFilterParams = {
      search: debouncedSearch.trim() || undefined,
      module: moduleFilter !== "All" ? moduleFilter : undefined,
      date_range: dateRange !== "all" ? dateRange : undefined,
      start_date: dateRange === "custom" && startDate ? startDate : undefined,
      end_date: dateRange === "custom" && endDate ? endDate : undefined,
      class_name: classFilter !== "All" ? classFilter : undefined,
      sort_order: sortOrder,
    };
    const url = getAuditLogsCsvDownloadUrl(params);
    window.open(url, "_blank");
  };

  // Compute parsed old vs new diff items for modal
  const diffItems = useMemo(() => {
    if (!selectedLog) return [];
    const prev = parseJsonSafe(selectedLog.previous_value);
    const curr = parseJsonSafe(selectedLog.new_value);

    if (!prev && !curr) return [];

    const allKeys = Array.from(new Set([...Object.keys(prev || {}), ...Object.keys(curr || {})]));
    return allKeys.map((key) => ({
      field: key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      oldVal: prev?.[key] !== undefined ? String(prev[key]) : "—",
      newVal: curr?.[key] !== undefined ? String(curr[key]) : "—",
      changed: prev?.[key] !== curr?.[key],
    }));
  }, [selectedLog]);

  if (isForbidden) {
    return (
      <div
        role="alert"
        style={{
          padding: "3rem 1.5rem",
          textAlign: "center",
          backgroundColor: "#FFFFFF",
          borderRadius: "var(--radius-lg)",
          border: "1px solid var(--color-border)",
          maxWidth: "600px",
          margin: "2rem auto",
        }}
      >
        <ShieldCheck size={32} color="var(--color-text-secondary)" aria-hidden="true" style={{ margin: "0 auto 1rem", display: "block" }} />
        <h2 style={{ fontSize: "1.25rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.5rem" }}>
          {tl("Administrators Only")} </h2>
        <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", lineHeight: 1.5, margin: 0 }}>{tl("The activity log can only be viewed by an Administrator account. Please sign in as an administrator, or ask your school administrator if you need something from the log.")}</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* Top Banner / Today's Count Badge */}
      <div
        style={{
          background: "#FFFFFF", border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          padding: "1.25rem 1.5rem",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "1rem",
          color: "#111827",
          boxShadow: "0 1px 3px rgba(17,24,39,0.05)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.875rem" }}>
          <div
            style={{
              width: "42px",
              height: "42px",
              borderRadius: "var(--radius-md)",
              background: "#E0F2FE",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              backdropFilter: "blur(4px)",
            }}
          >
            <Activity size={22} color="#111827" />
          </div>
          <div>
            <h2 style={{ fontSize: "1.125rem", fontWeight: 700, margin: 0, letterSpacing: "-0.01em" }}>
              {tl("System Activity History")} </h2>
            <p style={{ fontSize: "0.8125rem", margin: "0.15rem 0 0", color: "var(--color-text-secondary)" }}>
              {tl("Read-only chronological trail of student records, financial vouchers, payments, and settings changes.")} </p>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          {/* Live Today's Activity Badge */}
          <div
            style={{
              background: "#ECFDF5",
              border: "1px solid #A7F3D0",
              borderRadius: "var(--radius-full)",
              padding: "0.45rem 1rem",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              backdropFilter: "blur(6px)",
            }}
          >
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "#34D399",
                boxShadow: "0 0 0 2px rgba(52, 211, 153, 0.35)",
              }}
            />
            <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "#065F46" }}>
              {tl("Today's Activity:")} {data.today_count}  {tl("actions")} </span>
          </div>

          {/* Export CSV Button */}
          <Button
            onClick={handleExportCsv}
            variant="outline"
            size="sm"
            style={{
              background: "#FFFFFF",
              color: "#0369A1",
              border: "none",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <Download size={14} />
            {tl("Export CSV")} </Button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        style={{
          background: "var(--color-card)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          padding: "1rem 1.25rem",
          display: "flex",
          flexDirection: "column",
          gap: "0.875rem",
          boxShadow: "var(--shadow-xs)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          {/* Keyword Search */}
          <div style={{ position: "relative", minWidth: "260px", flex: "1 1 260px" }}>
            <Search
              size={15}
              style={{
                position: "absolute",
                left: "12px",
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--color-text-muted)",
                pointerEvents: "none",
              }}
            />
            <input
              type="text"
              placeholder={tl("Search student, user, receipt #, action...")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: "100%",
                paddingLeft: "36px",
                paddingRight: "12px",
                paddingTop: "0.5rem",
                paddingBottom: "0.5rem",
                fontSize: "0.8125rem",
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                color: "var(--color-text)",
                outline: "none",
              }}
            />
          </div>

          {/* Module / Category Filter */}
          <div style={{ minWidth: "160px" }}>
            <Select
              value={moduleFilter}
              onChange={(e) => {
                setModuleFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: "All", label: tl("All Categories") },
                { value: "STUDENTS", label: tl("Students") },
                { value: "FEES", label: tl("Fees & Concessions") },
                { value: "PAYMENTS", label: tl("Payments") },
                { value: "EXPENSES", label: tl("Expenses") },
                { value: "PROMOTION", label: tl("Class Promotions") },
                { value: "VOUCHERS", label: tl("Vouchers") },
                { value: "RECEIPTS", label: tl("Receipts") },
                { value: "SETTINGS", label: tl("Settings") },
                { value: "BACKUP", label: tl("Database Backups") },
              ]}
            />
          </div>

          {/* Date Range Selector */}
          <div style={{ minWidth: "140px" }}>
            <Select
              value={dateRange}
              onChange={(e) => {
                setDateRange(e.target.value);
                setPage(1);
              }}
              options={[
                { value: "all", label: tl("All Time") },
                { value: "today", label: tl("Today") },
                { value: "yesterday", label: tl("Yesterday") },
                { value: "this_week", label: tl("This Week") },
                { value: "this_month", label: tl("This Month") },
                { value: "custom", label: tl("Custom Date Range") },
              ]}
            />
          </div>

          {/* Class Filter */}
          <div style={{ minWidth: "140px" }}>
            <Select
              value={classFilter}
              onChange={(e) => {
                setClassFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: "All", label: tl("All Classes") },
                ...availableClasses.map((c) => ({ value: c.name, label: c.name })),
              ]}
            />
          </div>

          {/* Sort Order */}
          <div style={{ minWidth: "140px" }}>
            <Select
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value);
                setPage(1);
              }}
              options={[
                { value: "desc", label: tl("Newest First") },
                { value: "asc", label: tl("Oldest First") },
              ]}
            />
          </div>
        </div>

        {/* Custom Date Range Row (Visible when Custom is selected) */}
        {dateRange === "custom" && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.75rem",
              paddingTop: "0.5rem",
              borderTop: "1px dashed var(--color-border)",
              flexWrap: "wrap",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Calendar size={14} color="var(--color-text-muted)" />
              <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
                {tl("Start Date:")} </span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                style={{
                  padding: "0.35rem 0.6rem",
                  fontSize: "0.8125rem",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--color-surface)",
                  color: "var(--color-text)",
                }}
              />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Calendar size={14} color="var(--color-text-muted)" />
              <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text-secondary)" }}>
                {tl("End Date:")} </span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                style={{
                  padding: "0.35rem 0.6rem",
                  fontSize: "0.8125rem",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-sm)",
                  background: "var(--color-surface)",
                  color: "var(--color-text)",
                }}
              />
            </div>
            {(startDate || endDate) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setStartDate("");
                  setEndDate("");
                  setPage(1);
                }}
                style={{ fontSize: "0.75rem", color: "var(--color-text-muted)" }}
              >
                {tl("Clear Dates")} </Button>
            )}
          </div>
        )}
      </div>

      {/* Activity Table */}
      <div
        style={{
          background: "var(--color-card)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
          boxShadow: "var(--shadow-sm)",
          overflow: "hidden",
        }}
      >
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem", textAlign: "left" }}>
            <thead>
              <tr style={{ background: "var(--color-surface)", borderBottom: "1px solid var(--color-border)" }}>
                {["Timestamp", "Staff / User", "Category", "Action", "Student / Target", "Amount (PKR)", "Details & Scope", "Action"].map(
                  (header) => (
                    <th
                      key={header}
                      style={{
                        padding: "0.75rem 1rem",
                        fontSize: "0.6875rem",
                        fontWeight: 700,
                        letterSpacing: "0.06em",
                        textTransform: "uppercase",
                        color: "var(--color-text-muted)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {tl(String(header ?? ""))}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={8} style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
                    {tl("Loading activity records…")} </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: "3.5rem", textAlign: "center" }}>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.5rem" }}>
                      <ClipboardList size={36} color="var(--color-text-muted)" strokeWidth={1.5} />
                      <p style={{ color: "var(--color-text)", fontWeight: 600, fontSize: "0.9375rem", margin: 0 }}>
                        {tl("No activity records found")} </p>
                      <p style={{ color: "var(--color-text-muted)", fontSize: "0.8125rem", margin: 0 }}>
                        {tl("Try clearing search or adjusting active filters.")} </p>
                    </div>
                  </td>
                </tr>
              ) : (
                data.items.map((log, index) => {
                  const mod = MODULE_CONFIG[log.module] || {
                    bg: "var(--color-surface)",
                    text: "var(--color-text-secondary)",
                    label: log.module,
                    icon: ClipboardList,
                  };
                  const IconComponent = mod.icon;

                  return (
                    <tr
                      key={log.id}
                      style={{
                        borderBottom: index < data.items.length - 1 ? "1px solid var(--color-border)" : "none",
                        transition: "background 0.12s ease",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "var(--color-surface)")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      {/* Timestamp */}
                      <td
                        style={{
                          padding: "0.875rem 1rem",
                          whiteSpace: "nowrap",
                          color: "var(--color-text-secondary)",
                          fontSize: "0.75rem",
                          fontWeight: 500,
                        }}
                      >
                        {log.formatted_created_at ||
                          new Date(log.created_at).toLocaleString(undefined, {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                      </td>

                      {/* Staff User */}
                      <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap", fontWeight: 700, color: "var(--color-text)" }}>
                        {log.username || tl("System")}
                      </td>

                      {/* Category / Module Badge */}
                      <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.3rem",
                            fontSize: "0.6875rem",
                            fontWeight: 700,
                            padding: "2px 8px",
                            borderRadius: "var(--radius-full)",
                            background: mod.bg,
                            color: mod.text,
                            border: `1px solid ${mod.text}25`,
                          }}
                        >
                          <IconComponent size={11} />
                          {tl(String(mod.label ?? ""))}
                        </span>
                      </td>

                      {/* Action */}
                      <td style={{ padding: "0.875rem 1rem", fontWeight: 600, color: "var(--color-text)", whiteSpace: "nowrap" }}>
                        {formatActionTitle(log.action)}
                      </td>

                      {/* Student / Target */}
                      <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap" }}>
                        {log.student_name ? (
                          <div>
                            <div style={{ fontWeight: 600, color: "var(--color-text)" }}>{log.student_name}</div>
                            {log.class_name && (
                              <div style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)" }}>
                                {tl("Class:")} {log.class_name}
                              </div>
                            )}
                          </div>
                        ) : log.class_name ? (
                          <span style={{ color: "var(--color-text)" }}>{tl("Class:")} {log.class_name}</span>
                        ) : (
                          <span style={{ color: "var(--color-text-muted)" }}>—</span>
                        )}
                      </td>

                      {/* Amount */}
                      <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap", fontWeight: 600, color: log.amount ? "var(--color-primary)" : "var(--color-text-muted)" }}>
                        {log.formatted_amount || (log.amount !== null && log.amount !== undefined ? `Rs. ${log.amount.toLocaleString()}` : "—")}
                      </td>

                      {/* Details & Scope */}
                      <td
                        style={{
                          padding: "0.875rem 1rem",
                          fontSize: "0.75rem",
                          color: "var(--color-text-secondary)",
                          maxWidth: "280px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={log.details || ""}
                      >
                        {log.details || "—"}
                      </td>

                      {/* Action Button */}
                      <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap" }}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedLog(log)}
                          style={{
                            padding: "0.25rem 0.5rem",
                            fontSize: "0.75rem",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.25rem",
                            color: "var(--color-primary)",
                          }}
                        >
                          <Eye size={13} />
                          {tl("Details")} </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div
          style={{
            padding: "0.875rem 1.25rem",
            borderTop: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            background: "var(--color-surface)",
            flexWrap: "wrap",
            gap: "0.5rem",
          }}
        >
          <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
            {tl("Showing page")} <strong style={{ color: "var(--color-text)" }}>{data.page}</strong>  {tl("of")}{" "}
            <strong style={{ color: "var(--color-text)" }}>{data.total_pages}</strong> ({data.total}{' '}{tl("total events)")}</div>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <Button
              variant="outline"
              size="sm"
              disabled={data.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {tl("Previous")} </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={data.page >= data.total_pages}
              onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
            >
              {tl("Next")} </Button>
          </div>
        </div>
      </div>

      {/* Activity Details Modal */}
      {selectedLog && (
        <Modal
          isOpen={true}
          onClose={() => setSelectedLog(null)}
          title={tlf("Activity Record #{0}", selectedLog.id)}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", minWidth: "480px", maxWidth: "680px" }}>
            {/* Header Highlight */}
            <div
              style={{
                background: "var(--color-surface)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                padding: "1rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div>
                <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--color-text)" }}>
                  {formatActionTitle(selectedLog.action)}
                </div>
                <div style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", marginTop: "0.15rem" }}>{tl("Timestamp:")}{' '}{selectedLog.formatted_created_at || new Date(selectedLog.created_at).toLocaleString()}
                </div>
              </div>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.25rem",
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  padding: "3px 10px",
                  borderRadius: "var(--radius-full)",
                  background: selectedLog.status === "SUCCESS" ? "#ECFDF5" : "#FEF2F2",
                  color: selectedLog.status === "SUCCESS" ? "#059669" : "#DC2626",
                  border: `1px solid ${selectedLog.status === "SUCCESS" ? "#A7F3D0" : "#FECACA"}`,
                }}
              >
                {selectedLog.status === "SUCCESS" ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                {tl(String(selectedLog.status ?? ""))}
              </span>
            </div>

            {/* Scope Summary Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "0.75rem",
                fontSize: "0.8125rem",
              }}
            >
              <div style={{ background: "var(--color-surface)", padding: "0.75rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", color: "var(--color-text-muted)", fontWeight: 700, display: "block" }}>
                  {tl("Staff / User")} </span>
                <span style={{ fontWeight: 700, color: "var(--color-text)" }}>{selectedLog.username}</span>
              </div>
              <div style={{ background: "var(--color-surface)", padding: "0.75rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", color: "var(--color-text-muted)", fontWeight: 700, display: "block" }}>
                  {tl("Module")} </span>
                <span style={{ fontWeight: 700, color: "var(--color-text)" }}>{selectedLog.module}</span>
              </div>
              {selectedLog.student_name && (
                <div style={{ background: "var(--color-surface)", padding: "0.75rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                  <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", color: "var(--color-text-muted)", fontWeight: 700, display: "block" }}>
                    {tl("Student Name")} </span>
                  <span style={{ fontWeight: 700, color: "var(--color-text)" }}>{selectedLog.student_name}</span>
                </div>
              )}
              {selectedLog.class_name && (
                <div style={{ background: "var(--color-surface)", padding: "0.75rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                  <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", color: "var(--color-text-muted)", fontWeight: 700, display: "block" }}>
                    {tl("Class")} </span>
                  <span style={{ fontWeight: 700, color: "var(--color-text)" }}>{selectedLog.class_name}</span>
                </div>
              )}
              {selectedLog.amount !== null && selectedLog.amount !== undefined && (
                <div style={{ background: "var(--color-surface)", padding: "0.75rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                  <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", color: "var(--color-text-muted)", fontWeight: 700, display: "block" }}>
                    {tl("Financial Amount")} </span>
                  <span style={{ fontWeight: 700, color: "var(--color-primary)" }}>
                    {selectedLog.formatted_amount || `Rs. ${selectedLog.amount.toLocaleString()}`}
                  </span>
                </div>
              )}
              {selectedLog.entity_type && (
                <div style={{ background: "var(--color-surface)", padding: "0.75rem", borderRadius: "var(--radius-sm)", border: "1px solid var(--color-border)" }}>
                  <span style={{ fontSize: "0.6875rem", textTransform: "uppercase", color: "var(--color-text-muted)", fontWeight: 700, display: "block" }}>
                    {tl("Target Record")} </span>
                  <span style={{ fontWeight: 600, color: "var(--color-text)" }}>
                    {selectedLog.entity_type} #{selectedLog.entity_id || selectedLog.student_id || "—"}
                  </span>
                </div>
              )}
            </div>

            {/* Description Callout */}
            {selectedLog.details && (
              <div
                style={{
                  background: "#F8FAFC",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  padding: "0.875rem 1rem",
                }}
              >
                <div style={{ fontSize: "0.6875rem", textTransform: "uppercase", color: "var(--color-text-muted)", fontWeight: 700, marginBottom: "0.25rem" }}>
                  {tl("Description & Context")} </div>
                <div style={{ fontSize: "0.8125rem", color: "var(--color-text)", lineHeight: 1.5 }}>
                  {selectedLog.details}
                </div>
              </div>
            )}

            {/* Old vs New Diff Comparison (if present) */}
            {diffItems.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                <div style={{ fontSize: "0.75rem", fontWeight: 700, textTransform: "uppercase", color: "var(--color-text-muted)", letterSpacing: "0.06em" }}>
                  {tl("Data Changes & Diff Tracking")} </div>
                <div
                  style={{
                    border: "1px solid var(--color-border)",
                    borderRadius: "var(--radius-md)",
                    overflow: "hidden",
                    fontSize: "0.75rem",
                  }}
                >
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead>
                      <tr style={{ background: "var(--color-surface)", borderBottom: "1px solid var(--color-border)" }}>
                        <th style={{ padding: "0.5rem 0.75rem", textAlign: "left", color: "var(--color-text-muted)" }}>{tl("Field")}</th>
                        <th style={{ padding: "0.5rem 0.75rem", textAlign: "left", color: "var(--color-text-muted)" }}>{tl("Previous Value")}</th>
                        <th style={{ padding: "0.5rem 0.75rem", textAlign: "left", color: "var(--color-text-muted)" }}>{tl("New Value")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diffItems.map((item, idx) => (
                        <tr
                          key={item.field}
                          style={{
                            borderBottom: idx < diffItems.length - 1 ? "1px solid var(--color-border)" : "none",
                            background: item.changed ? "rgba(245, 158, 11, 0.05)" : "transparent",
                          }}
                        >
                          <td style={{ padding: "0.5rem 0.75rem", fontWeight: 700, color: "var(--color-text)" }}>
                            {item.field}
                          </td>
                          <td
                            style={{
                              padding: "0.5rem 0.75rem",
                              color: item.changed ? "#DC2626" : "var(--color-text-secondary)",
                              fontFamily: "monospace",
                              background: item.changed ? "#FEF2F2" : "transparent",
                            }}
                          >
                            {item.oldVal}
                          </td>
                          <td
                            style={{
                              padding: "0.5rem 0.75rem",
                              color: item.changed ? "#16A34A" : "var(--color-text-secondary)",
                              fontFamily: "monospace",
                              fontWeight: item.changed ? 700 : 400,
                              background: item.changed ? "#F0FDF4" : "transparent",
                            }}
                          >
                            {item.newVal}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "0.5rem" }}>
              <Button variant="outline" onClick={() => setSelectedLog(null)}>
                {tl("Close")} </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

