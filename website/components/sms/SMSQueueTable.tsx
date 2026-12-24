"use client";

import React from "react";
import { SMSMessage, SMSMessageListResponse } from "@/types/sms";
import { Table, Thead, Tbody, Tr, Th, Td } from "@/components/ui/Table";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Skeleton } from "@/components/ui/LoadingState";
import {
  Search,
  RotateCcw,
  XCircle,
  MessageSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";

export interface SMSQueueTableProps {
  data: SMSMessageListResponse | null;
  search: string;
  statusFilter: string;
  typeFilter: string;
  page: number;
  isLoading: boolean;
  onSearchChange: (val: string) => void;
  onStatusFilterChange: (val: string) => void;
  onTypeFilterChange: (val: string) => void;
  onPageChange: (newPage: number) => void;
  onRetry: (id: number) => void;
  onCancel: (id: number) => void;
}

const STATUS_BADGES: Record<string, "success" | "warning" | "error" | "neutral"> = {
  Sent: "success",
  Sending: "warning",
  Pending: "neutral",
  Failed: "error",
  Cancelled: "neutral",
};

export const SMSQueueTable: React.FC<SMSQueueTableProps> = ({
  data,
  search,
  statusFilter,
  typeFilter,
  page,
  isLoading,
  onSearchChange,
  onStatusFilterChange,
  onTypeFilterChange,
  onPageChange,
  onRetry,
  onCancel,
}) => {
  return (
    <div
      style={{
        backgroundColor: "#FFFFFF",
        borderRadius: "var(--radius-md)",
        border: "1px solid var(--color-border)",
        boxShadow: "var(--shadow-xs)",
        overflow: "hidden",
      }}
    >
      {/* 1. Filter Bar */}
      <div
        style={{
          padding: "1rem 1.25rem",
          borderBottom: "1px solid var(--color-border)",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.75rem",
          backgroundColor: "#F8FAFC",
        }}
      >
        {/* Search */}
        <div style={{ position: "relative", minWidth: "240px", flex: "1 1 240px", maxWidth: "340px" }}>
          <Search
            size={16}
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
            placeholder="Search recipient or message content..."
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            style={{
              width: "100%",
              padding: "0.45rem 0.75rem 0.45rem 2rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
            }}
          />
        </div>

        {/* Filters */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            style={{
              padding: "0.45rem 0.65rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
            }}
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Sending">Sending</option>
            <option value="Sent">Sent</option>
            <option value="Failed">Failed</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          {/* Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => onTypeFilterChange(e.target.value)}
            style={{
              padding: "0.45rem 0.65rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
            }}
          >
            <option value="All">All Message Types</option>
            <option value="Payment Acknowledgment">Payment Acknowledgment</option>
            <option value="Fee Reminder">Fee Reminder</option>
            <option value="Overdue Alert">Overdue Alert</option>
            <option value="Test">Test SMS</option>
            <option value="Custom">Custom</option>
          </select>
        </div>
      </div>

      {/* 2. Table Canvas */}
      {isLoading ? (
        <div style={{ padding: "1.5rem" }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} style={{ marginBottom: "0.75rem" }}>
              <Skeleton height="36px" />
            </div>
          ))}
        </div>
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          icon={<MessageSquare size={36} color="var(--color-text-muted)" />}
          title="No SMS Messages in Queue"
          description="There are no historical or pending SMS messages matching your filter."
        />
      ) : (
        <Table>
          <Thead>
            <Tr>
              <Th>Date & Time</Th>
              <Th>Recipient</Th>
              <Th>Type</Th>
              <Th>Message Preview</Th>
              <Th style={{ textAlign: "center" }}>Status</Th>
              <Th style={{ textAlign: "center" }}>Attempts</Th>
              <Th style={{ textAlign: "right" }}>Actions</Th>
            </Tr>
          </Thead>
          <Tbody>
            {data.items.map((msg) => {
              const variant = STATUS_BADGES[msg.status] || "neutral";
              const formattedDate = new Date(msg.created_at).toLocaleString("en-PK", {
                month: "short",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              });

              return (
                <Tr key={msg.id}>
                  <Td style={{ fontSize: "0.78125rem", color: "var(--color-text-secondary)" }}>
                    {formattedDate}
                  </Td>
                  <Td>
                    <code style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-primary)" }}>
                      {msg.recipient}
                    </code>
                  </Td>
                  <Td>
                    <Badge variant="neutral">{msg.message_type}</Badge>
                  </Td>
                  <Td style={{ maxWidth: "300px" }}>
                    <div
                      style={{
                        fontSize: "0.8125rem",
                        color: "var(--color-text)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      title={msg.message}
                    >
                      {msg.message}
                    </div>
                    {msg.last_error && (
                      <div style={{ fontSize: "0.7rem", color: "#DC2626", marginTop: "2px" }}>
                        Error: {msg.last_error}
                      </div>
                    )}
                  </Td>
                  <Td style={{ textAlign: "center" }}>
                    <Badge variant={variant}>{msg.status}</Badge>
                  </Td>
                  <Td style={{ textAlign: "center", fontSize: "0.78125rem", color: "var(--color-text-secondary)" }}>
                    {msg.attempt_count} / {msg.max_retries}
                  </Td>
                  <Td style={{ textAlign: "right" }}>
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.35rem" }}>
                      {(msg.status === "Failed" || msg.status === "Pending") && (
                        <button
                          onClick={() => onRetry(msg.id)}
                          title="Retry Transmission"
                          style={{
                            padding: "0.25rem 0.5rem",
                            borderRadius: "var(--radius-xs)",
                            backgroundColor: "var(--color-surface)",
                            border: "1px solid var(--color-border)",
                            color: "var(--color-primary)",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.2rem",
                          }}
                        >
                          <RotateCcw size={12} />
                          <span>Retry</span>
                        </button>
                      )}

                      {msg.status === "Pending" && (
                        <button
                          onClick={() => onCancel(msg.id)}
                          title="Cancel Message"
                          style={{
                            padding: "0.25rem 0.5rem",
                            borderRadius: "var(--radius-xs)",
                            backgroundColor: "var(--color-surface)",
                            border: "1px solid var(--color-border)",
                            color: "#DC2626",
                            fontSize: "0.75rem",
                            fontWeight: 600,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.2rem",
                          }}
                        >
                          <XCircle size={12} />
                          <span>Cancel</span>
                        </button>
                      )}
                    </div>
                  </Td>
                </Tr>
              );
            })}
          </Tbody>
        </Table>
      )}

      {/* 3. Pagination Footer */}
      {data && data.total_pages > 1 && (
        <div
          style={{
            padding: "0.75rem 1.25rem",
            borderTop: "1px solid var(--color-border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: "0.8125rem",
            backgroundColor: "#F8FAFC",
          }}
        >
          <span style={{ color: "var(--color-text-secondary)" }}>
            Showing page <strong>{page}</strong> of <strong>{data.total_pages}</strong> ({data.total} messages)
          </span>

          <div style={{ display: "flex", gap: "0.35rem" }}>
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronLeft size={14} />}
              disabled={page <= 1 || isLoading}
              onClick={() => onPageChange(page - 1)}
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              icon={<ChevronRight size={14} />}
              disabled={page >= data.total_pages || isLoading}
              onClick={() => onPageChange(page + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
