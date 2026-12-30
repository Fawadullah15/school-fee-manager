"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { GenerationForm } from "@/components/fee-generation/GenerationForm";

import { MonthlyFeeTable } from "@/components/fee-generation/MonthlyFeeTable";
import { FeeVoucherModal } from "@/components/fee-generation/FeeVoucherModal";
import { BulkPrintVoucherModal } from "@/components/fee-generation/BulkPrintVoucherModal";
import { OneClickFeeGenerationModal } from "@/components/fee-generation/OneClickFeeGenerationModal";
import { LateFeeSettingsSection } from "@/components/fee-generation/LateFeeSettingsSection";
import {
  executeFeeGeneration,
  getMonthlyFees,
  getAvailableClasses,
  getSchoolClasses,
} from "@/lib/api";
import {
  FeeGenerationPreviewRequest,
  MonthlyFee,
  MonthlyFeeFilterParams,
} from "@/types/monthly_fee";
import { Sparkles, Receipt, RefreshCw, AlertCircle, Printer } from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type ActiveViewTab = "generator" | "vouchers";

export default function FeeGenerationPage() {
  const { tl , tlf } = useLanguage();
  const { canGenerateFees, isViewer } = useAuth();
  const [activeTab, setActiveTab] = useState<ActiveViewTab>("generator");

  // Automatically default to vouchers tab if user has read-only viewer role
  useEffect(() => {
    if (isViewer) {
      setActiveTab("vouchers");
    }
  }, [isViewer]);

  // Generator States
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [currentRequest, setCurrentRequest] = useState<FeeGenerationPreviewRequest | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  // Vouchers Table States
  const [fees, setFees] = useState<MonthlyFee[]>([]);
  const [totalFees, setTotalFees] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [tableFilters, setTableFilters] = useState<MonthlyFeeFilterParams>({
    class_name: "All",
    status: "All",
    search: "",
    page: 1,
    page_size: 25,
  });
  const [isTableLoading, setIsTableLoading] = useState<boolean>(false);

  // Voucher Drawer State
  const [selectedVoucher, setSelectedVoucher] = useState<MonthlyFee | null>(null);
  const [isVoucherModalOpen, setIsVoucherModalOpen] = useState<boolean>(false);
  const [isBulkPrintModalOpen, setIsBulkPrintModalOpen] = useState<boolean>(false);
  const [isOneClickModalOpen, setIsOneClickModalOpen] = useState<boolean>(false);

  // Confirmation Dialog
  const [isConfirmOpen, setIsConfirmOpen] = useState<boolean>(false);

  const [error, setError] = useState<string | null>(null);
  const { success, error: toastError, info } = useToast();

  // Load available classes on mount from real data: student classes
  // plus configured school classes, merged. One retry if the first
  // load comes back empty (cold start), so the picker never sits on
  // "All Classes" alone while Grade 1/2 exist.
  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<string[]> => {
      const [fromStudents, configured] = await Promise.allSettled([
        getAvailableClasses(),
        getSchoolClasses(true),
      ]);
      const names = [
        ...(fromStudents.status === "fulfilled" ? fromStudents.value : []),
        ...(configured.status === "fulfilled"
          ? configured.value.map((c) => c.name)
          : []),
      ];
      return Array.from(new Set(names.filter(Boolean)));
    };
    load()
      .then(async (names) => {
        if (cancelled) return;
        if (names.length) { setAvailableClasses(names); return; }
        await new Promise((r) => setTimeout(r, 2000));
        const retry = await load().catch(() => []);
        if (!cancelled && retry.length) setAvailableClasses(retry);
      })
      .catch((err) => console.error(tl("Failed to load classes:"), err));
    return () => { cancelled = true; };
  }, []);

  // Fetch monthly fee vouchers
  const fetchVouchers = useCallback(async () => {
    try {
      setIsTableLoading(true);
      const res = await getMonthlyFees(tableFilters);
      setFees(res.items);
      setTotalFees(res.total);
      setPage(res.page);
      setTotalPages(res.total_pages);
    } catch (err: any) {
      console.error(tl("Failed to fetch vouchers:"), err);
      toastError(tl("Error"), err?.message || tl("Failed to load fee vouchers."));
    } finally {
      setIsTableLoading(false);
    }
  }, [tableFilters, toastError]);

  useEffect(() => {
    if (activeTab === "vouchers") {
      fetchVouchers();
    }
  }, [activeTab, fetchVouchers]);

  // Handle Generation Initiation
  const handleInitiateGenerate = async (request: FeeGenerationPreviewRequest) => {
    setError(null);
    setCurrentRequest(request);
    setIsConfirmOpen(true);
  };

  // Handle Generation Execution
  const handleExecuteGeneration = async () => {
    if (!currentRequest) return;

    try {
      setIsGenerating(true);
      setIsConfirmOpen(false);

      const summary = await executeFeeGeneration({
        billing_year: currentRequest.billing_year,
        billing_month: currentRequest.billing_month,
        class_name: currentRequest.class_name,
        due_date: currentRequest.due_date,
      });

      success(
        tl("Generation Complete"),
        tlf("Created {0} fee vouchers for {1}. Total due: {2}.", summary.fees_generated, summary.billing_period, summary.formatted_total_due)
      );

      // Switch to vouchers view
      setActiveTab("vouchers");
      setTableFilters((prev) => ({
        ...prev,
        billing_year: currentRequest.billing_year,
        billing_month: currentRequest.billing_month,
        page: 1,
      }));
    } catch (err: any) {
      console.error(tl("Generation failed:"), err);
      toastError(tl("Generation Failed"), err?.message || tl("Could not complete fee generation."));
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <AppShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
        
        {/* Header Bar */}
        <div
          style={{
            backgroundColor: "#FFFFFF",
            border: "1px solid var(--color-border)",
            borderRadius: "var(--radius-md)",
            padding: "1.25rem 1.5rem",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            boxShadow: "var(--shadow-xs)",
          }}
        >
          <div>
            <h1 style={{ fontSize: "1.35rem", fontWeight: 700, color: "var(--color-text)", letterSpacing: "-0.01em", margin: 0 }}>
              {tl("Monthly Fee Generation Engine")} </h1>
            <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", margin: 0 }}>
              {tl("Generate monthly fee records with itemized snapshots, student concessions, automatic late penalty rules, and arrears carry-forward.")} </p>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
            {canGenerateFees && (
              <Button
                variant="primary"
                size="md"
                icon={<Sparkles size={16} />}
                onClick={() => setIsOneClickModalOpen(true)}
                style={{
                  boxShadow: "0 2px 4px rgba(37, 99, 235, 0.2)",
                  fontWeight: 600,
                }}
              >
                {tl("Generate Monthly Fees")} </Button>
            )}

            <Button
              variant="secondary"
              size="md"
              icon={<Printer size={16} />}
              onClick={() => setIsBulkPrintModalOpen(true)}
              style={{
                fontWeight: 600,
              }}
            >
              {tl("Bulk Print Vouchers")} </Button>
          </div>
        </div>

        {/* Tab Toggle Navigation */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            borderBottom: "1px solid var(--color-border)",
            paddingBottom: "0.5rem",
          }}
        >
          {canGenerateFees && (
            <button
              onClick={() => setActiveTab("generator")}
              style={{
                padding: "0.55rem 1rem",
                borderRadius: "var(--radius-sm)",
                backgroundColor: activeTab === "generator" ? "var(--color-primary)" : "transparent",
                color: activeTab === "generator" ? "#FFFFFF" : "var(--color-text-secondary)",
                fontWeight: 600,
                fontSize: "0.85rem",
                border: "none",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "0.4rem",
                transition: "all 0.15s ease",
              }}
            >
              <Sparkles size={15} />
              <span>{tl("Generate Fee")}</span>
            </button>
          )}

          <button
            onClick={() => setActiveTab("vouchers")}
            style={{
              padding: "0.55rem 1rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: activeTab === "vouchers" ? "var(--color-primary)" : "transparent",
              color: activeTab === "vouchers" ? "#FFFFFF" : "var(--color-text-secondary)",
              fontWeight: 600,
              fontSize: "0.85rem",
              border: "none",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              transition: "all 0.15s ease",
            }}
          >
            <Receipt size={15} />
            <span>{tl("Generated Fee Vouchers")}</span>
          </button>
        </div>

        {/* View Canvas */}
        {activeTab === "generator" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
            
            {error && (
              <div
                style={{
                  padding: "0.875rem 1.25rem",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--color-error-light)",
                  border: "1px solid var(--color-error-border)",
                  color: "var(--color-error)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.6rem",
                  fontSize: "0.85rem",
                }}
              >
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>{tl(String(error ?? ""))}</span>
              </div>
            )}

            {/* 1. Generator Form */}
            <GenerationForm
              availableClasses={availableClasses}
              onGenerate={handleInitiateGenerate}
              isLoading={isGenerating}
            />

            {/* 2. Late Fee / Penalty Settings Section */}
            <LateFeeSettingsSection />
          </div>
        )}

        {activeTab === "vouchers" && (
          <MonthlyFeeTable
            fees={fees}
            total={totalFees}
            page={page}
            totalPages={totalPages}
            filters={tableFilters}
            onFilterChange={setTableFilters}
            onViewVoucher={(fee) => {
              setSelectedVoucher(fee);
              setIsVoucherModalOpen(true);
            }}
            onRefresh={fetchVouchers}
            availableClasses={availableClasses}
            isLoading={isTableLoading}
          />
        )}

        {/* Itemized Voucher Modal */}
        <FeeVoucherModal
          fee={selectedVoucher}
          isOpen={isVoucherModalOpen}
          onClose={() => {
            setIsVoucherModalOpen(false);
            setSelectedVoucher(null);
          }}
          onRefresh={fetchVouchers}
        />

        {/* Bulk Print Multi-Student Voucher Modal */}
        <BulkPrintVoucherModal
          isOpen={isBulkPrintModalOpen}
          onClose={() => setIsBulkPrintModalOpen(false)}
          
          initialClassName={tableFilters.class_name || tl("All")}
        />

        {/* One-Click Monthly Fee Generation Modal */}
        <OneClickFeeGenerationModal
          isOpen={isOneClickModalOpen}
          onClose={() => setIsOneClickModalOpen(false)}
          onSuccess={(summary) => {
            fetchVouchers();
            setActiveTab("vouchers");
            setTableFilters((prev) => ({
              ...prev,
              billing_year: summary.billing_year,
              billing_month: summary.billing_month,
              page: 1,
            }));
          }}
          availableClasses={availableClasses}
        />

        {/* Generation Confirmation Dialog */}
        <ConfirmationDialog
          isOpen={isConfirmOpen}
          onClose={() => setIsConfirmOpen(false)}
          onConfirm={handleExecuteGeneration}
          title={tl("Generate Monthly Fees?")}
          message={tlf("Are you sure you want to generate monthly fee vouchers for {0}? This will commit official fee voucher records to student accounts.", currentRequest?.class_name || "All Classes")}
          confirmLabel={tl("Yes, Generate Fees")}
          cancelLabel={tl("Cancel")}
          variant="primary"
        />

      </div>
    </AppShell>
  );
}
