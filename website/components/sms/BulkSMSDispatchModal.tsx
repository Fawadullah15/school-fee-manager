"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { getStudentDues, bulkDispatchSMS, getAvailableClasses } from "@/lib/api";
import { SMSTemplate, SMSBulkDispatchItem } from "@/types/sms";
import { StudentDuesItem } from "@/types/dues";
import { Send, Users, AlertCircle } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface BulkSMSDispatchModalProps {
  isOpen: boolean;
  templates: SMSTemplate[];
  onClose: () => void;
  onSuccess: () => void;
}

export const BulkSMSDispatchModal: React.FC<BulkSMSDispatchModalProps> = ({
  isOpen,
  templates,
  onClose,
  onSuccess,
}) => {
  const { tl } = useLanguage();
  const [targetType, setTargetType] = useState<"overdue" | "class">("overdue");
  const [selectedClass, setSelectedClass] = useState<string>("All");
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number>(templates[0]?.id || 1);
  const [isDispatching, setIsDispatching] = useState<boolean>(false);
  const { success, error: toastError } = useToast();

  useEffect(() => {
    getAvailableClasses().then(setAvailableClasses).catch(console.error);
  }, []);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();

    try {
      setIsDispatching(true);
      // Fetch overdue students list
      const duesRes = await getStudentDues({
        class_name: targetType === "class" && selectedClass !== "All" ? selectedClass : undefined,
        page_size: 500,
      });

      const eligible = duesRes.items.filter((s: StudentDuesItem) => s.guardian_phone && s.outstanding_balance > 0);
      if (eligible.length === 0) {
        toastError(tl("No Recipients Found"), tl("No eligible students with valid phone numbers and outstanding dues found."));
        return;
      }

      const tpl = templates.find((t) => t.id === selectedTemplateId) || templates[0];
      const templateText = tpl?.body_template || tl("Dear Parent, fee dues of Rs. {outstanding_amount} for {student_name} are due. {school_name}");

      const messages: SMSBulkDispatchItem[] = eligible.map((s: StudentDuesItem) => {
        let msg = templateText;
        msg = msg.replaceAll("{student_name}", s.student_name);
        msg = msg.replaceAll("{class_name}", s.class_name);
        msg = msg.replaceAll("{outstanding_amount}", s.formatted_total_outstanding);
        msg = msg.replaceAll("{school_name}",
          (typeof window !== "undefined" && localStorage.getItem("sfm_school_name")) || "");

        return {
          recipient: s.guardian_phone!,
          message: msg,
          message_type: tpl?.name || tl("Fee Reminder"),
          related_entity_type: "student",
          related_entity_id: s.student_id,
          idempotency_key: `BULK_${s.student_id}_${new Date().toISOString().slice(0, 7)}`,
        };
      });

      const res = await bulkDispatchSMS(messages);
      success(tl("Batch Dispatched"), res.message);
      onSuccess();
      onClose();
    } catch (err: any) {
      toastError(tl("Dispatch Error"), err?.message || tl("Failed to dispatch bulk SMS."));
    } finally {
      setIsDispatching(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={tl("Batch SMS Reminder Dispatch")}
      maxWidth="500px"
    >
      <form onSubmit={handleDispatch} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>{tl("Queue automated SMS fee reminders for parents with outstanding dues.")}</div>

        {/* Target Selector */}
        <div>
          <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>
            {tl("Target Audience")} </label>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button
              type="button"
              onClick={() => setTargetType("overdue")}
              style={{
                flex: 1,
                padding: "0.5rem",
                borderRadius: "var(--radius-sm)",
                backgroundColor: targetType === "overdue" ? "var(--color-primary)" : "var(--color-surface)",
                color: targetType === "overdue" ? "#FFFFFF" : "var(--color-text)",
                border: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {tl("All Overdue Students")} </button>
            <button
              type="button"
              onClick={() => setTargetType("class")}
              style={{
                flex: 1,
                padding: "0.5rem",
                borderRadius: "var(--radius-sm)",
                backgroundColor: targetType === "class" ? "var(--color-primary)" : "var(--color-surface)",
                color: targetType === "class" ? "#FFFFFF" : "var(--color-text)",
                border: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              {tl("Specific Class")} </button>
          </div>
        </div>

        {/* Class Filter if target is class */}
        {targetType === "class" && (
          <div>
            <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>
              {tl("Select Class")} </label>
            <select
              value={selectedClass}
              onChange={(e) => setSelectedClass(e.target.value)}
              style={{
                width: "100%",
                padding: "0.5rem 0.75rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "0.8125rem",
                backgroundColor: "#FFFFFF",
              }}
            >
              <option value="All">{tl("All Classes")}</option>
              {availableClasses.map((c) => (
                <option key={c} value={c}>
                  {tl(String(c ?? ""))}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Template Selector */}
        <div>
          <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, marginBottom: "0.35rem" }}>
            {tl("Message Template")} </label>
          <select
            value={selectedTemplateId}
            onChange={(e) => setSelectedTemplateId(Number(e.target.value))}
            style={{
              width: "100%",
              padding: "0.5rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--color-border)",
              fontSize: "0.8125rem",
              backgroundColor: "#FFFFFF",
            }}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        {/* Info Alert */}
        <div
          style={{
            padding: "0.75rem",
            backgroundColor: "#F0F9FF",
            border: "1px solid #BAE6FD",
            borderRadius: "var(--radius-sm)",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            fontSize: "0.75rem",
            color: "#0369A1",
          }}
        >
          <AlertCircle size={15} />
          <span>{tl("Messages will be queued in the background. Duplicate messages for this month will be automatically prevented.")}</span>
        </div>

        {/* Actions */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.5rem" }}>
          <Button type="button" variant="outline" size="md" onClick={onClose} disabled={isDispatching}>
            {tl("Cancel")} </Button>
          <Button type="submit" variant="primary" size="md" icon={<Send size={14} />} disabled={isDispatching}>
            {isDispatching ? tl("Queuing Messages...") : tl("Queue Batch Reminders")}
          </Button>
        </div>
      </form>
    </Modal>
  );
};
