"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { sendTestSMS } from "@/lib/api";
import { Send, Phone, MessageSquare } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface SendTestSMSModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const SendTestSMSModal: React.FC<SendTestSMSModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const { tl } = useLanguage();
  const [recipient, setRecipient] = useState<string>("");
  const [message, setMessage] = useState<string>(
    "Test SMS from School Fee Management System. GSM modem is operational."
  );
  const [isSending, setIsSending] = useState<boolean>(false);
  const { success, error: toastError } = useToast();

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim()) {
      toastError(tl("Validation Error"), tl("Please enter a mobile phone number."));
      return;
    }

    try {
      setIsSending(true);
      const res = await sendTestSMS({
        recipient: recipient.trim(),
        message: message.trim(),
      });

      if (res.success) {
        success(tl("Test SMS Dispatched"), res.message);
        onSuccess();
        onClose();
      } else {
        toastError(tl("Transmission Failed"), res.message);
      }
    } catch (err: any) {
      toastError(tl("Error"), err?.message || tl("Failed to send test SMS."));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={tl("Send Hardware Test SMS")}
      maxWidth="480px"
    >
      <form onSubmit={handleSend} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>{tl("Verify your connected GSM/LTE modem by sending a direct test message to any mobile number.")}</div>

        {/* Recipient Phone */}
        <div>
          <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>
            {tl("Recipient Mobile Phone Number *")} </label>
          <div style={{ position: "relative" }}>
            <Phone
              size={15}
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
              placeholder={tl("e.g. 03001234567 or +923001234567")}
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              required
              style={{
                width: "100%",
                padding: "0.5rem 0.75rem 0.5rem 2rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
                backgroundColor: "#FFFFFF",
              }}
            />
          </div>
        </div>

        {/* Test Message */}
        <div>
          <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>
            {tl("Message Payload")} </label>
          <textarea
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
              fontFamily: "inherit",
            }}
          />
        </div>

        {/* Actions */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
          <Button type="button" variant="outline" size="md" onClick={onClose} disabled={isSending}>
            {tl("Cancel")} </Button>
          <Button type="submit" variant="primary" size="md" icon={<Send size={14} />} disabled={isSending}>
            {isSending ? tl("Sending via Modem...") : tl("Send Test SMS")}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
