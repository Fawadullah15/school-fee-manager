"use client";

import React from "react";
import { SMSHardwareStatus } from "@/types/sms";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  Cpu,
  Signal,
  Radio,
  RefreshCw,
  Send,
  CheckCircle,
  AlertTriangle,
  XCircle,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface SMSHardwareStatusCardProps {
  status: SMSHardwareStatus | null;
  isLoading: boolean;
  onRefresh: () => void;
  onOpenTestModal: () => void;
}

export const SMSHardwareStatusCard: React.FC<SMSHardwareStatusCardProps> = ({
  status,
  isLoading,
  onRefresh,
  onOpenTestModal,
}) => {
  const { tl } = useLanguage();
  if (!status) return null;

  return (
    <Card>
      <CardHeader
        title={
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Radio size={18} color="var(--color-primary)" />
            <span style={{ fontSize: "1rem", fontWeight: 700 }}>
              {tl("GSM / LTE Hardware & Modem Diagnostics")} </span>
          </div>
        }
        subtitle={tl("Real-time serial port and mobile network status")}
        action={
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <Button
              variant="outline"
              size="sm"
              icon={<RefreshCw size={14} className={isLoading ? "animate-spin" : ""} />}
              onClick={onRefresh}
              disabled={isLoading}
            >
              {tl("Test Connection")} </Button>
            <Button
              variant="primary"
              size="sm"
              icon={<Send size={14} />}
              onClick={onOpenTestModal}
            >
              {tl("Send Test SMS")} </Button>
          </div>
        }
      />
      <CardBody>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: "1rem",
          }}
        >
          {/* 1. Modem Connection */}
          <div
            style={{
              padding: "0.875rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "#F8FAFC",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.25rem", display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Cpu size={14} />
              <span>{tl("Modem Hardware")}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginTop: "0.25rem" }}>
              {status.is_connected ? (
                <Badge variant="success" icon={<CheckCircle size={12} />}>
                  {tl("Connected")} </Badge>
              ) : (
                <Badge variant="error" icon={<XCircle size={12} />}>
                  {tl("Disconnected")} </Badge>
              )}
              <span style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
                {status.port} ({status.baud_rate}{' '}{tl("baud)")}</span>
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>
              {status.hardware_type}
            </div>
          </div>

          {/* 2. SIM Card Detection */}
          <div
            style={{
              padding: "0.875rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "#F8FAFC",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.25rem" }}>
              {tl("SIM Card Status")} </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", marginTop: "0.25rem" }}>
              {status.sim_detected ? (
                <Badge variant="success">{tl("SIM Detected (Ready)")}</Badge>
              ) : (
                <Badge variant="error">{tl("No SIM Inserted")}</Badge>
              )}
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>
              {status.sim_detected ? tl("Ready for SMS transmission") : tl("Please insert valid SIM")}
            </div>
          </div>

          {/* 3. Signal Quality */}
          <div
            style={{
              padding: "0.875rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "#F8FAFC",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.25rem", display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <Signal size={14} />
              <span>{tl("Signal Strength")}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginTop: "0.25rem" }}>
              {/* Visual Bars */}
              <div style={{ display: "flex", alignItems: "flex-end", gap: "2px", height: "14px" }}>
                {[1, 2, 3, 4, 5].map((bar) => (
                  <span
                    key={bar}
                    style={{
                      width: "3px",
                      height: `${bar * 20}%`,
                      borderRadius: "1px",
                      backgroundColor:
                        bar <= status.signal_strength_bars
                          ? status.signal_strength_bars >= 3
                            ? "#16A34A"
                            : "#D97706"
                          : "#CBD5E1",
                    }}
                  />
                ))}
              </div>
              <span style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
                {status.signal_quality_label}
              </span>
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>{tl("Bars:")}{' '}{status.signal_strength_bars} / 5
            </div>
          </div>

          {/* 4. Mobile Network Operator */}
          <div
            style={{
              padding: "0.875rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "#F8FAFC",
              border: "1px solid var(--color-border)",
            }}
          >
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.25rem" }}>
              {tl("Mobile Network")} </div>
            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)", marginTop: "0.25rem" }}>
              {status.network_operator || tl("Unknown Network")}
            </div>
            <div style={{ fontSize: "0.7rem", color: "var(--color-text-muted)", marginTop: "0.35rem" }}>
              {tl("Status:")} <strong>{status.network_status}</strong>
            </div>
          </div>
        </div>

        {/* Optional Warning Banner if Error */}
        {status.error_message && (
          <div
            style={{
              marginTop: "1rem",
              padding: "0.75rem 1rem",
              backgroundColor: "#FEF2F2",
              border: "1px solid #FCA5A5",
              borderRadius: "var(--radius-sm)",
              display: "flex",
              alignItems: "center",
              gap: "0.5rem",
              fontSize: "0.8125rem",
              color: "#991B1B",
            }}
          >
            <AlertTriangle size={16} />
            <span>{status.error_message}</span>
          </div>
        )}
      </CardBody>
    </Card>
  );
};
