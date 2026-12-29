"use client";

import React, { useState } from "react";
import {
  Search,
  HardDrive,
  Cloud,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Copy,
  Check,
} from "lucide-react";
import type { BackupRecord } from "@/types/backup";
import { Button } from "@/components/ui/Button";
import { formatLocalDateTime12Hour } from "@/lib/formatters";
import { useLanguage } from "@/lib/i18n-context";

interface BackupHistoryTableProps {
  records: BackupRecord[];
  isLoading: boolean;
  onRestoreClick: (record: BackupRecord) => void;
  destinationFilter: string;
  onDestinationChange: (dest: string) => void;
  statusFilter: string;
  onStatusChange: (status: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
}

export function BackupHistoryTable({
  records,
  isLoading,
  onRestoreClick,
  destinationFilter,
  onDestinationChange,
  statusFilter,
  onStatusChange,
  searchQuery,
  onSearchChange,
}: BackupHistoryTableProps) {
  const { tl } = useLanguage();
  const [copiedId, setCopiedId] = useState<number | null>(null);

  const handleCopyChecksum = (id: number, checksum: string) => {
    navigator.clipboard.writeText(checksum);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredRecords = records.filter((r) => {

    if (destinationFilter !== "All" && r.destination !== destinationFilter) return false;
    if (statusFilter !== "All" && r.status !== statusFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchFile = r.filename.toLowerCase().includes(q);
      const matchHash = r.checksum_sha256?.toLowerCase().includes(q);
      return matchFile || matchHash;
    }
    return true;
  });

  return (
    <div style={{
      background: "var(--color-card)",
      border: "1px solid var(--color-border)",
      borderRadius: "var(--radius-lg)",
      boxShadow: "var(--shadow-sm)",
      overflow: "hidden",
      display: "flex",
      flexDirection: "column",
    }}>
      {/* Table Header Controls */}
      <div style={{
        padding: "1rem",
        borderBottom: "1px solid var(--color-border)",
        background: "var(--color-surface)",
        display: "flex",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: "0.75rem",
        flexWrap: "wrap",
      }}>
        {/* Search */}
        <div style={{ position: "relative", flex: "1 1 240px", maxWidth: "320px" }}>
          <Search size={14} style={{
            position: "absolute", left: "10px", top: "50%", transform: "translateY(-50%)",
            color: "var(--color-text-muted)", pointerEvents: "none",
          }} />
          <input
            type="text"
            placeholder={tl("Search by filename or hash…")}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            style={{
              width: "100%",
              paddingLeft: "32px",
              paddingRight: "12px",
              paddingTop: "0.45rem",
              paddingBottom: "0.45rem",
              fontSize: "0.8125rem",
              background: "var(--color-bg)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-sm)",
              color: "var(--color-text)",
              outline: "none",
            }}
          />
        </div>

        {/* Filters & Actions */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
          <select
            value={destinationFilter}
            onChange={(e) => onDestinationChange(e.target.value)}
            style={{
              padding: "0.45rem 0.75rem",
              fontSize: "0.75rem",
              background: "var(--color-bg)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-sm)",
              color: "var(--color-text)",
              outline: "none",
              cursor: "pointer",
            }}
          >
            <option value="All">{tl("All Storage Targets")}</option>
            <option value="Local">{tl("Local Storage Only")}</option>
            <option value="Google Drive">{tl("Google Drive Only")}</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => onStatusChange(e.target.value)}
            style={{
              padding: "0.45rem 0.75rem",
              fontSize: "0.75rem",
              background: "var(--color-bg)",
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-sm)",
              color: "var(--color-text)",
              outline: "none",
              cursor: "pointer",
            }}
          >
            <option value="All">{tl("All Verification Statuses")}</option>
            <option value="Successful">{tl("Successful Verification")}</option>
            <option value="Failed">{tl("Failed Verification")}</option>
          </select>
        </div>
      </div>



      {/* Table View */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8125rem", textAlign: "left" }}>
          <thead>
            <tr style={{
              background: "var(--color-surface)",
              borderBottom: "1px solid var(--color-border)",
            }}>
              {["Date & Time", "Target", "Filename & Context", "Size", "SHA-256 Checksum", "Integrity", "Action"].map((h, idx) => (
                <th key={h} style={{
                  padding: "0.75rem 1rem",
                  fontSize: "0.6875rem",
                  fontWeight: 700,
                  letterSpacing: "0.07em",
                  textTransform: "uppercase",
                  color: "var(--color-text-muted)",
                  whiteSpace: "nowrap",
                  textAlign: idx === 6 ? "right" : "left",
                }}>
                  {tl(String(h ?? ""))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
                  {tl("Loading backup logs & history…")} </td>
              </tr>
            ) : filteredRecords.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
                  {tl("No backup snapshots match the current filters.")} </td>
              </tr>
            ) : (
              filteredRecords.map((rec, rIdx) => {
                const isVerified = rec.verification_status === "Verified";
                const isLocal = rec.destination === "Local";

                return (
                  <tr
                    key={rec.id}
                    style={{
                      borderBottom: rIdx < filteredRecords.length - 1 ? "1px solid var(--color-border)" : "none",
                      transition: "background 0.12s",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--color-surface)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    {/* Timestamp */}
                    <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap", fontSize: "0.75rem", color: "var(--color-text)" }}>
                      {formatLocalDateTime12Hour(rec.created_at)}
                    </td>


                    {/* Destination / Target */}
                    <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap" }}>
                      <span style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.25rem",
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        padding: "2px 8px",
                        borderRadius: "9999px",
                        background: "var(--color-surface)",
                        color: "var(--color-text)",
                        border: "1px solid var(--color-border)",
                      }}>
                        {isLocal ? (
                          <HardDrive size={11} color="var(--color-primary)" />
                        ) : (
                          <Cloud size={11} color="var(--color-info)" />
                        )}
                        <span>{rec.destination}</span>
                      </span>
                    </td>

                    {/* Filename & Badges */}
                    <td style={{ padding: "0.875rem 1rem" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                        <span style={{ fontFamily: "monospace", fontSize: "0.75rem", color: "var(--color-text)", wordBreak: "break-all" }}>
                          {rec.filename}
                        </span>
                        {rec.is_safety_backup && (
                          <span style={{
                            fontSize: "0.6rem",
                            fontWeight: 700,
                            letterSpacing: "0.02em",
                            background: "var(--color-warning-light)",
                            color: "var(--color-warning)",
                            border: "1px solid var(--color-warning-border)",
                            padding: "1px 5px",
                            borderRadius: "var(--radius-xs)",
                          }}>
                            {tl("Pre-Restore Snapshot")} </span>
                        )}
                      </div>
                      {rec.error_message && (
                        <p style={{ fontSize: "0.6875rem", color: "var(--color-error)", margin: "0.125rem 0 0" }}>
                          {rec.error_message}
                        </p>
                      )}
                    </td>

                    {/* Size */}
                    <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap", fontFamily: "monospace", fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                      {rec.formatted_file_size}
                    </td>

                    {/* Checksum */}
                    <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap" }}>
                      {rec.checksum_sha256 ? (
                        <button
                          onClick={() => handleCopyChecksum(rec.id, rec.checksum_sha256!)}
                          title={tl("Click to copy full SHA-256 hash")}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.25rem",
                            fontFamily: "monospace",
                            fontSize: "0.72rem",
                            background: "var(--color-surface)",
                            border: "1px solid var(--color-border)",
                            padding: "2px 6px",
                            borderRadius: "var(--radius-xs)",
                            color: "var(--color-text-secondary)",
                            cursor: "pointer",
                          }}
                        >
                          <span>{rec.checksum_sha256.substring(0, 10)}…</span>
                          {copiedId === rec.id ? (
                            <Check size={11} color="var(--color-success)" />
                          ) : (
                            <Copy size={11} />
                          )}
                        </button>
                      ) : (
                        <span style={{ color: "var(--color-text-muted)" }}>—</span>
                      )}
                    </td>

                    {/* Verification Status */}
                    <td style={{ padding: "0.875rem 1rem", whiteSpace: "nowrap" }}>
                      <span style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.25rem",
                        fontSize: "0.7rem",
                        fontWeight: 700,
                        padding: "3px 10px",
                        borderRadius: "9999px",
                        background: isVerified ? "var(--color-success-light)" : "var(--color-error-light)",
                        color: isVerified ? "var(--color-success)" : "var(--color-error)",
                        border: `1px solid ${isVerified ? "var(--color-success-border)" : "var(--color-error-border)"}`,
                      }}>
                        {isVerified ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        <span>{rec.verification_status}</span>
                      </span>
                    </td>

                    {/* Action buttons */}
                    <td style={{ padding: "0.875rem 1rem", textAlign: "right" }}>
                      <Button
                        variant="outline"
                        size="sm"
                        icon={<RotateCcw size={12} style={{ color: "var(--color-warning)" }} />}
                        onClick={() => onRestoreClick(rec)}
                        disabled={!isVerified}
                        style={{
                          fontSize: "0.75rem",
                        }}
                      >
                        {tl("Restore")} </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
