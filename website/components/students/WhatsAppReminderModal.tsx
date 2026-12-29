"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { prepareWhatsAppReminder, getWhatsAppSettings } from "@/lib/api";
import { Student } from "@/types/student";
import { WhatsAppReminderResponse, WhatsAppSettings } from "@/types/whatsapp";
import { openWhatsAppChat } from "@/lib/whatsapp";
import {
  MessageSquare,
  Phone,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Check,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface WhatsAppReminderModalProps {
  student: Student | null;
  isOpen: boolean;
  onClose: () => void;
  onEditStudent?: (student: Student) => void;
}

export const WhatsAppReminderModal: React.FC<WhatsAppReminderModalProps> = ({
  student,
  isOpen,
  onClose,
  onEditStudent,
}) => {
  const { tl } = useLanguage();
  const { success: showSuccessToast, error: showErrorToast } = useToast();

  const [isLoading, setIsLoading] = useState(false);
  const [preparedReminder, setPreparedReminder] = useState<WhatsAppReminderResponse | null>(null);
  const [whatsappOpened, setWhatsappOpened] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [settings, setSettings] = useState<WhatsAppSettings | null>(null);

  useEffect(() => {
    if (isOpen && student) {
      setPreparedReminder(null);
      setWhatsappOpened(false);
      setErrorMessage(null);
      setIsLoading(true);

      // Load Settings and prepare reminder simultaneously
      Promise.all([
        getWhatsAppSettings().catch(() => null),
        prepareWhatsAppReminder({ student_id: student.id }),
      ])
        .then(([settingsData, reminderData]) => {
          if (settingsData) setSettings(settingsData);
          setPreparedReminder(reminderData);
        })
        .catch((err: any) => {
          console.error("WhatsApp reminder prepare error:", err);
          const friendly =
            err?.detail ||
            err?.message ||
            tl("Unable to prepare the WhatsApp message. Please check the student's guardian phone number.");
          setErrorMessage(friendly);
        })
        .finally(() => {
          setIsLoading(false);
        });
    }
  }, [isOpen, student]);

  if (!isOpen || !student) return null;

  const handleOpenWhatsApp = () => {
    if (!preparedReminder?.whatsapp_url) {
      showErrorToast(tl("No prepared message available."));
      return;
    }

    const success = openWhatsAppChat(preparedReminder.whatsapp_url);
    if (success) {
      setWhatsappOpened(true);
      showSuccessToast(tl("WhatsApp opened. Review the message and press Send inside WhatsApp."));
    } else {
      showErrorToast(tl("We couldn't open WhatsApp. Please make sure WhatsApp or a browser is available."));
    }
  };

  const isEnabled = settings?.is_enabled ?? true;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={tl("WhatsApp Fee Reminder")}
      maxWidth="600px"
      footer={
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          <Button variant="outline" onClick={onClose}>
            {tl("Close")} </Button>

          {preparedReminder && (
            <Button
              variant="primary"
              icon={<ExternalLink size={15} />}
              style={{
                backgroundColor: "#059669",
                borderColor: "#047857",
              }}
              onClick={handleOpenWhatsApp}
            >
              {tl("Open WhatsApp")} </Button>
          )}
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        
        {/* Student Target Banner */}
        <div
          style={{
            padding: "0.875rem 1rem",
            background: "var(--color-surface)",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
            <div
              style={{
                width: "36px",
                height: "36px",
                borderRadius: "50%",
                background: "var(--color-primary)",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: "0.875rem",
              }}
            >
              {student.first_name.charAt(0)}
            </div>
            <div>
              <div style={{ fontSize: "0.9375rem", fontWeight: 700, color: "var(--color-text)" }}>
                {student.first_name} {student.last_name || ""}
              </div>
              <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                {tl("Admission ID:")} <strong>{student.student_id}</strong>  {tl("• Class:")} {student.class_name}
              </div>
            </div>
          </div>

          <div style={{ fontSize: "0.8125rem", display: "flex", alignItems: "center", gap: "0.35rem", color: "var(--color-text-secondary)" }}>
            <Phone size={14} />
            <span>{student.guardian_phone || tl("No phone recorded")}</span>
          </div>
        </div>

        {/* Loading State */}
        {isLoading && (
          <div
            style={{
              padding: "2.5rem 1.5rem",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "0.75rem",
            }}
          >
            <div
              style={{
                width: "26px",
                height: "26px",
                border: "3px solid var(--color-border)",
                borderTopColor: "var(--color-primary)",
                borderRadius: "50%",
                animation: "spin 0.8s linear infinite",
              }}
            />
            <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
              {tl("Preparing fee reminder message and calculating dues...")} </div>
          </div>
        )}

        {/* Error State */}
        {!isLoading && errorMessage && (
          <div
            style={{
              padding: "1rem 1.25rem",
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              borderRadius: "var(--radius-md)",
              display: "flex",
              flexDirection: "column",
              gap: "0.75rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "flex-start", gap: "0.6rem" }}>
              <AlertCircle size={18} color="#DC2626" style={{ marginTop: "2px", flexShrink: 0 }} />
              <div style={{ fontSize: "0.875rem", color: "#991B1B", lineHeight: 1.4 }}>
                {errorMessage}
              </div>
            </div>

            {(!student.guardian_phone || !student.guardian_phone.trim()) && onEditStudent && (
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onClose();
                    onEditStudent(student);
                  }}
                >
                  {tl("Update Student Phone Number")} </Button>
              </div>
            )}
          </div>
        )}

        {/* Prepared Message Preview */}
        {!isLoading && preparedReminder && (
          <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-text)", textTransform: "uppercase", letterSpacing: "0.03em" }}>
                {tl("Message Preview")} </span>
              <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                {tl("Destination:")} <strong>+{preparedReminder.normalized_phone}</strong>
              </span>
            </div>

            <div
              style={{
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                borderRadius: "var(--radius-md)",
                padding: "1rem 1.125rem",
                fontSize: "0.85rem",
                color: "var(--color-text)",
                whiteSpace: "pre-wrap",
                lineHeight: 1.55,
                fontFamily: "inherit",
              }}
            >
              {preparedReminder.formatted_message}
            </div>

            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "0.25rem" }}>
              {whatsappOpened ? (
                <span style={{ color: "#047857", fontWeight: 600, display: "flex", alignItems: "center", gap: "0.35rem" }}>
                  <Check size={14} color="#059669" />
                  {tl("WhatsApp opened. Review the pre-filled message and press Send inside WhatsApp.")} </span>
              ) : (
                tl("Clicking 'Open WhatsApp' will launch WhatsApp with this message pre-filled for manual review.")
              )}
            </div>
          </div>
        )}

      </div>
    </Modal>
  );
};
