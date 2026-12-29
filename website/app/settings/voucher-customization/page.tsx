"use client";

import React, { useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { VoucherCustomizationManager } from "@/components/settings/VoucherCustomizationManager";
import { VoucherVisualDesigner } from "@/components/settings/VoucherVisualDesigner";
import { VoucherTemplateGallery } from "@/components/settings/VoucherTemplateGallery";
import { useAuth } from "@/lib/auth-context";
import {
  VoucherCustomizationProvider,
  useVoucherCustomization,
} from "@/lib/voucher-customization-context";
import { Receipt, Move, LayoutGrid, FileText, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

function VoucherCustomizationContent() {
  const { tl } = useLanguage();
  const { template, templateType, setTemplateType, profile, elements, isSaving, applyPreset } =
    useVoucherCustomization();
  const { isViewer } = useAuth();
  const [activeMode, setActiveMode] = useState<"designer" | "settings">("designer");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      {/* ── TOP TEMPLATE TYPE SELECTOR & VIEW MODE TABS ── */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
          padding: "0.875rem 1.25rem",
          backgroundColor: "var(--color-surface)",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-lg)",
        }}
      >
        {/* Template Type Selector: Fee Voucher vs Payment Receipt */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <span style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-text-secondary)", textTransform: "uppercase", letterSpacing: "0.05em" }}>
            {tl("Template:")} </span>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "4px",
              padding: "3px",
              backgroundColor: "#F1F5F9",
              borderRadius: "var(--radius-md)",
              border: "1px solid #E2E8F0",
            }}
          >
            <button
              type="button"
              onClick={() => setTemplateType("FEE_VOUCHER")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 18px",
                fontSize: "0.875rem",
                fontWeight: templateType === "FEE_VOUCHER" ? 700 : 500,
                color: templateType === "FEE_VOUCHER" ? "#FFFFFF" : "var(--color-text)",
                backgroundColor: templateType === "FEE_VOUCHER" ? "#111827" : "transparent",
                border: "none",
                borderRadius: "var(--radius-sm)",
                cursor: "pointer",
                transition: "all 0.15s",
                boxShadow: templateType === "FEE_VOUCHER" ? "0 2px 4px rgba(2, 132, 199, 0.25)" : "none",
              }}
            >
              <Receipt size={16} />
              {tl("Fee Voucher")} {templateType === "FEE_VOUCHER" && <CheckCircle2 size={14} />}
            </button>

            <button
              type="button"
              onClick={() => setTemplateType("PAYMENT_RECEIPT")}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "8px 18px",
                fontSize: "0.875rem",
                fontWeight: templateType === "PAYMENT_RECEIPT" ? 700 : 500,
                color: templateType === "PAYMENT_RECEIPT" ? "#FFFFFF" : "var(--color-text)",
                backgroundColor: templateType === "PAYMENT_RECEIPT" ? "#111827" : "transparent",
                border: "none",
                borderRadius: "var(--radius-sm)",
                cursor: "pointer",
                transition: "all 0.15s",
                boxShadow: templateType === "PAYMENT_RECEIPT" ? "0 2px 4px rgba(22, 163, 74, 0.25)" : "none",
              }}
            >
              <FileText size={16} />
              {tl("Payment Receipt")} {templateType === "PAYMENT_RECEIPT" && <CheckCircle2 size={14} />}
            </button>
          </div>
        </div>

        {/* View Mode Switcher: Canva Visual Designer vs Paper & Grid */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "4px",
            padding: "3px",
            backgroundColor: "#F8FAFC",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
          }}
        >
          <button
            type="button"
            onClick={() => setActiveMode("designer")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 14px",
              fontSize: "0.8125rem",
              fontWeight: activeMode === "designer" ? 700 : 500,
              color: activeMode === "designer" ? "#FFFFFF" : "var(--color-text-secondary)",
              backgroundColor: activeMode === "designer" ? "var(--color-primary)" : "transparent",
              border: "none",
              borderRadius: "var(--radius-sm)",
              cursor: "pointer",
              transition: "all 0.15s",
            }}
          >
            <Move size={14} />
            {tl("Visual Designer (Canvas)")} </button>

          <button
            type="button"
            onClick={() => setActiveMode("settings")}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 14px",
              fontSize: "0.8125rem",
              fontWeight: activeMode === "settings" ? 700 : 500,
              color: activeMode === "settings" ? "#FFFFFF" : "var(--color-text-secondary)",
              backgroundColor: activeMode === "settings" ? "var(--color-primary)" : "transparent",
              border: "none",
              borderRadius: "var(--radius-sm)",
              cursor: "pointer",
              transition: "all 0.15s",
            }}
          >
            <LayoutGrid size={14} />
            {tl("Paper & Grid Settings")} </button>
        </div>
      </div>

      {/* Ready-made templates: one-click apply + save, then customize below */}
      <VoucherTemplateGallery
        template={template}
        templateType={templateType}
        profile={profile}
        elements={elements}
        isSaving={isSaving}
        isViewer={isViewer}
        onApplyPreset={applyPreset}
      />

      {/* Active View Component — both share the same live VoucherCustomizationContext */}
      {activeMode === "designer" ? (
        <VoucherVisualDesigner />
      ) : (
        <VoucherCustomizationManager />
      )}
    </div>
  );
}

export default function VoucherCustomizationSettingsPage() {
  const { tl } = useLanguage();
  return (
    <AppShell>
      <SettingsPageShell
        title={tl("Voucher & Receipt Customization")}
        description={tl("Design your physical fee vouchers and payment receipts visually with drag-and-drop elements or configure paper sizes, margins, and multi-up printing grids.")}
        icon={<Receipt size={24} color="#fff" />}
        accentColor="#2563EB"
        accentBg="#EFF6FF"
        tag={tl("Customization")}
      >
        <VoucherCustomizationProvider>
          <VoucherCustomizationContent />
        </VoucherCustomizationProvider>
      </SettingsPageShell>
    </AppShell>
  );
}
