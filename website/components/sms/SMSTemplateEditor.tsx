"use client";

import React, { useState, useEffect } from "react";
import { SMSTemplate, SMSTemplateUpdate } from "@/types/sms";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { FileText, Save, Smartphone, Sparkles } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface SMSTemplateEditorProps {
  templates: SMSTemplate[];
  onSaveTemplate: (id: number, data: SMSTemplateUpdate) => Promise<void>;
}

const PLACEHOLDERS = [
  { tag: "{student_name}", desc: "Student Full Name" },
  { tag: "{father_name}", desc: "Father Name" },
  { tag: "{class_name}", desc: "Class / Grade" },
  { tag: "{amount}", desc: "Amount (PKR)" },
  { tag: "{fee_period}", desc: "Billing Period" },
  { tag: "{receipt_number}", desc: "Receipt ID" },
  { tag: "{due_date}", desc: "Due Date" },
  { tag: "{outstanding_amount}", desc: "Total Arrears" },
  { tag: "{school_name}", desc: "School Name" },
];

const SAMPLE_CONTEXT: Record<string, string> = {
  student_name: "Ali Raza",
  father_name: "Muhammad Raza",
  class_name: "Class 5-A",
  amount: "6,500",
  fee_period: "August 2026",
  receipt_number: "PAY-2026-0042",
  due_date: "10 Aug 2026",
  outstanding_amount: "4,200",
  school_name: "Sample School (preview)",
};

export const SMSTemplateEditor: React.FC<SMSTemplateEditorProps> = ({
  templates,
  onSaveTemplate,
}) => {
  const { tl } = useLanguage();
  const [selectedTemplateId, setSelectedTemplateId] = useState<number>(
    templates[0]?.id || 1
  );
  const [currentBody, setCurrentBody] = useState<string>(
    templates[0]?.body_template || ""
  );
  const [currentName, setCurrentName] = useState<string>(
    templates[0]?.name || ""
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    if (tpl) {
      setCurrentBody(tpl.body_template);
      setCurrentName(tpl.name);
    }
  }, [selectedTemplateId, templates]);

  const activeTemplate = templates.find((t) => t.id === selectedTemplateId);

  // Render Sample Preview
  const renderPreview = (text: string) => {
    let result = text;
    for (const [k, v] of Object.entries(SAMPLE_CONTEXT)) {
      result = result.replaceAll(`{${k}}`, v);
    }
    return result;
  };

  const previewText = renderPreview(currentBody);
  const charCount = currentBody.length;
  const segmentCount = charCount <= 160 ? (charCount > 0 ? 1 : 0) : Math.ceil(charCount / 153);

  const handleInsertPlaceholder = (tag: string) => {
    setCurrentBody((prev) => prev + " " + tag);
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);
      await onSaveTemplate(selectedTemplateId, {
        name: currentName,
        body_template: currentBody,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(400px, 1fr))", gap: "1.5rem" }}>
      
      {/* 1. Template Configuration */}
      <Card>
        <CardHeader
          title={
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <FileText size={18} color="var(--color-primary)" />
              <span style={{ fontSize: "1rem", fontWeight: 700 }}>
                {tl("SMS Message Templates")} </span>
            </div>
          }
          subtitle={tl("Configure customizable message templates with dynamic placeholders")}
        />
        <CardBody>
          {/* Template Selector Tabs */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "0.5rem",
              marginBottom: "1rem",
            }}
          >
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => setSelectedTemplateId(tpl.id)}
                style={{
                  padding: "0.45rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor:
                    selectedTemplateId === tpl.id
                      ? "var(--color-primary)"
                      : "var(--color-surface)",
                  color:
                    selectedTemplateId === tpl.id
                      ? "#FFFFFF"
                      : "var(--color-text)",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
              >
                {tpl.name}
              </button>
            ))}
          </div>

          {/* Description */}
          {activeTemplate?.description && (
            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginBottom: "0.75rem" }}>
              {activeTemplate.description}
            </div>
          )}

          {/* Text Area */}
          <div style={{ marginBottom: "0.75rem" }}>
            <textarea
              rows={4}
              value={currentBody}
              onChange={(e) => setCurrentBody(e.target.value)}
              style={{
                width: "100%",
                padding: "0.75rem",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-border)",
                fontSize: "0.85rem",
                fontFamily: "inherit",
                lineHeight: "1.4",
              }}
            />
          </div>

          {/* Character & Segment Counter */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "0.75rem",
              color: "var(--color-text-secondary)",
              marginBottom: "1rem",
            }}
          >
            <div>
              <span>{tl("Length:")} <strong>{charCount}</strong>  {tl("characters")}</span>
              <span style={{ marginLeft: "0.75rem" }}>
                {tl("Segments:")} <Badge variant={segmentCount > 1 ? "warning" : "success"}>{segmentCount}{' '}{tl("SMS")}</Badge>
              </span>
            </div>
            <span>{tl("Standard GSM 7-bit (160 char max/segment)")}</span>
          </div>

          {/* Placeholder Insert Chips */}
          <div style={{ marginBottom: "1.25rem" }}>
            <div style={{ fontSize: "0.75rem", fontWeight: 700, color: "var(--color-text)", marginBottom: "0.4rem" }}>
              {tl("Available Dynamic Placeholders (Click to insert):")} </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem" }}>
              {PLACEHOLDERS.map((p) => (
                <button
                  key={p.tag}
                  type="button"
                  onClick={() => handleInsertPlaceholder(p.tag)}
                  title={p.desc}
                  style={{
                    padding: "0.25rem 0.5rem",
                    borderRadius: "var(--radius-xs)",
                    backgroundColor: "#EFF6FF",
                    border: "1px solid #BFDBFE",
                    color: "#1D4ED8",
                    fontSize: "0.71875rem",
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  {tl(String(p.tag ?? ""))}
                </button>
              ))}
            </div>
          </div>

          {/* Save Action */}
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <Button
              variant="primary"
              size="md"
              icon={<Save size={14} />}
              onClick={handleSave}
              disabled={isSaving}
            >
              {isSaving ? tl("Saving...") : tl("Save Template")}
            </Button>
          </div>
        </CardBody>
      </Card>

      {/* 2. Live Smartphone Preview */}
      <Card>
        <CardHeader
          title={
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Smartphone size={18} color="var(--color-primary)" />
              <span style={{ fontSize: "1rem", fontWeight: 700 }}>
                {tl("Live Parent Mobile Preview")} </span>
            </div>
          }
          subtitle={tl("Preview of actual rendered SMS sent to parents")}
        />
        <CardBody style={{ display: "flex", justifyContent: "center" }}>
          <div
            style={{
              width: "280px",
              backgroundColor: "#1E293B",
              borderRadius: "24px",
              padding: "12px",
              boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.2)",
              color: "#FFFFFF",
            }}
          >
            {/* Phone Top Notch */}
            <div style={{ display: "flex", justifyContent: "center", marginBottom: "1rem" }}>
              <div style={{ width: "60px", height: "4px", backgroundColor: "#475569", borderRadius: "2px" }} />
            </div>

            {/* Message Header */}
            <div style={{ textAlign: "center", fontSize: "0.75rem", color: "#94A3B8", marginBottom: "0.75rem" }}>{tl("SMS Notification • Today")}</div>

            {/* Chat Bubble */}
            <div
              style={{
                backgroundColor: "#2563EB",
                color: "#FFFFFF",
                borderRadius: "14px 14px 2px 14px",
                padding: "0.75rem",
                fontSize: "0.8125rem",
                lineHeight: "1.35",
                wordBreak: "break-word",
              }}
            >
              {previewText || tl("Template message is empty.")}
            </div>

            <div style={{ textAlign: "right", fontSize: "0.65rem", color: "#94A3B8", marginTop: "4px" }}>
              {tl("Delivered")} </div>
          </div>
        </CardBody>
      </Card>

    </div>
  );
};
