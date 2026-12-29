"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Card, CardBody } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { ClassStructureTab } from "@/components/fees/ClassStructureTab";
import { FeeHeadsTab } from "@/components/fees/FeeHeadsTab";
import { ConcessionsTab } from "@/components/fees/ConcessionsTab";
import { FeeStructureModal } from "@/components/fees/FeeStructureModal";
import { FeeHeadModal } from "@/components/fees/FeeHeadModal";
import { ConcessionModal } from "@/components/fees/ConcessionModal";
import {
  getFeeHeads,
  createFeeHead,
  updateFeeHead,
  updateFeeHeadStatus,
  getFeeStructures,
  createFeeStructure,
  updateFeeStructure,
  updateFeeStructureStatus,
  getConcessions,
  createConcession,
  updateConcession,
  updateConcessionStatus,
  getStudents,
  getAvailableClasses,
} from "@/lib/api";
import {
  FeeHead,
  FeeHeadFormData,
  FeeStructure,
  FeeStructureFormData,
  StudentConcession,
  StudentConcessionFormData,
} from "@/types/fee_structure";
import { Student } from "@/types/student";
import {
  Layers,
  Settings,
  Tag,
  GraduationCap,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

type FeeActiveTab = "structures" | "heads" | "concessions";

export function FeeConfigurationManager() {
  const { tl , tlf } = useLanguage();
  const [activeTab, setActiveTab] = useState<FeeActiveTab>("structures");

  // Data State
  const [feeHeads, setFeeHeads] = useState<FeeHead[]>([]);
  const [structures, setStructures] = useState<FeeStructure[]>([]);
  const [concessions, setConcessions] = useState<StudentConcession[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [availableClasses, setAvailableClasses] = useState<string[]>([]);
  const [selectedClass, setSelectedClass] = useState<string>("All");

  // UI & Loading States
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Modal States
  const [isHeadModalOpen, setIsHeadModalOpen] = useState<boolean>(false);
  const [editingHead, setEditingHead] = useState<FeeHead | null>(null);

  const [isStructureModalOpen, setIsStructureModalOpen] = useState<boolean>(false);
  const [editingStructure, setEditingStructure] = useState<FeeStructure | null>(null);

  const [isConcessionModalOpen, setIsConcessionModalOpen] = useState<boolean>(false);
  const [editingConcession, setEditingConcession] = useState<StudentConcession | null>(null);

  // Confirmation Dialog State
  const [confirmDialogData, setConfirmDialogData] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  }>({
    isOpen: false,
    title: "",
    message: "",
    confirmLabel: "Confirm",
    onConfirm: async () => {},
  });

  const { success, error: toastError } = useToast();

  // Load all fee configuration data
  const fetchAllData = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const [headsData, structData, concData, studentsRes, classesData] = await Promise.all([
        getFeeHeads(),
        getFeeStructures(selectedClass),
        getConcessions(),
        getStudents({ page_size: 100 }),
        getAvailableClasses(),
      ]);

      setFeeHeads(headsData);
      setStructures(structData);
      setConcessions(concData);
      setStudents(studentsRes.items);
      setAvailableClasses(classesData);
    } catch (err: any) {
      console.error(tl("Failed to load fee configuration data:"), err);
      setError(err?.message || tl("Unable to load fee configuration. Please try again."));
    } finally {
      setIsLoading(false);
    }
  }, [selectedClass]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  // ==========================================
  // Fee Head Handlers
  // ==========================================
  const handleSaveHead = async (formData: FeeHeadFormData) => {
    if (editingHead) {
      await updateFeeHead(editingHead.id, formData);
      success(tl("Fee Head Updated"), tlf("Fee head '{0}' has been updated.", formData.name));
    } else {
      await createFeeHead(formData);
      success(tl("Fee Head Created"), tlf("New fee head '{0}' is now available.", formData.name));
    }
    await fetchAllData();
  };

  const handleToggleHeadStatus = (head: FeeHead) => {
    const nextStatus = !head.is_active;
    setConfirmDialogData({
      isOpen: true,
      title: nextStatus ? tl("Reactivate Fee Head") : tl("Deactivate Fee Head"),
      message: nextStatus
        ? tlf("Reactivate '{0}'? It will become available for new class fee structures.", head.name)
        : tlf("Deactivate '{0}'? Existing class fee structures and historical records will remain intact.", head.name),
      confirmLabel: nextStatus ? tl("Reactivate") : tl("Deactivate"),
      onConfirm: async () => {
        try {
          await updateFeeHeadStatus(head.id, nextStatus);
          success(tl("Status Updated"), tlf("Fee head is now {0}.", nextStatus ? "Active" : "Inactive"));
          setConfirmDialogData((prev) => ({ ...prev, isOpen: false }));
          await fetchAllData();
        } catch (err: any) {
          toastError(tl("Failed"), err?.message || tl("Could not update status."));
        }
      },
    });
  };

  // ==========================================
  // Class Structure Handlers
  // ==========================================
  const handleSaveStructure = async (formData: FeeStructureFormData) => {
    if (editingStructure) {
      // Direct update of the currently edited structure
      await updateFeeStructure(editingStructure.id, formData);
      success(tl("Structure Updated"), tlf("Fee schedule for {0} updated successfully.", formData.class_name));
      setIsStructureModalOpen(false);
      setEditingStructure(null);
      await fetchAllData();
      return;
    }

    // Creating new structure: check if an active structure already exists for this grade
    const existing = structures.find(
      (s) => s.class_name.trim().toLowerCase() === formData.class_name.trim().toLowerCase() && s.is_active
    );

    if (existing) {
      // Prompt administrator with explicit confirmation dialog
      setConfirmDialogData({
        isOpen: true,
        title: tl("Fee Configuration Already Exists"),
        message: tlf("{0} already has an active fee configuration. Do you want to replace the existing configuration with this new configuration?", formData.class_name),
        confirmLabel: "Update Configuration",
        onConfirm: async () => {
          try {
            await updateFeeStructure(existing.id, formData);
            success(tl("Configuration Updated"), tlf("Fee configuration for {0} has been replaced.", formData.class_name));
            setConfirmDialogData((prev) => ({ ...prev, isOpen: false }));
            setIsStructureModalOpen(false);
            setEditingStructure(null);
            await fetchAllData();
          } catch (err: any) {
            toastError(tl("Update Failed"), err?.message || tl("Could not update existing fee configuration."));
          }
        },
      });
      return;
    }

    // No existing active configuration: create normally
    await createFeeStructure(formData);
    success(tl("Structure Created"), tlf("Fee schedule for {0} has been established.", formData.class_name));
    setIsStructureModalOpen(false);
    setEditingStructure(null);
    await fetchAllData();
  };

  const handleToggleStructureStatus = (struct: FeeStructure) => {
    const nextStatus = !struct.is_active;
    setConfirmDialogData({
      isOpen: true,
      title: nextStatus ? tl("Reactivate Fee Structure") : tl("Deactivate Fee Structure"),
      message: nextStatus
        ? tlf("Reactivate fee schedule for {0}?", struct.class_name)
        : tlf("Deactivate fee schedule for {0}? It will no longer be applied to future monthly bill generations.", struct.class_name),
      confirmLabel: nextStatus ? tl("Reactivate") : tl("Deactivate"),
      onConfirm: async () => {
        try {
          await updateFeeStructureStatus(struct.id, nextStatus);
          success(tl("Status Updated"), tlf("Fee schedule is now {0}.", nextStatus ? "Active" : "Inactive"));
          setConfirmDialogData((prev) => ({ ...prev, isOpen: false }));
          await fetchAllData();
        } catch (err: any) {
          toastError(tl("Failed"), err?.message || tl("Could not update structure status."));
        }
      },
    });
  };

  // ==========================================
  // Concession Handlers
  // ==========================================
  const handleSaveConcession = async (formData: StudentConcessionFormData) => {
    if (editingConcession) {
      await updateConcession(editingConcession.id, formData);
      success(tl("Concession Updated"), tl("Student concession rule updated successfully."));
    } else {
      await createConcession(formData);
      success(tl("Concession Granted"), tl("Student fee concession granted successfully."));
    }
    await fetchAllData();
  };

  const handleToggleConcessionStatus = (conc: StudentConcession) => {
    const nextStatus = !conc.is_active;
    setConfirmDialogData({
      isOpen: true,
      title: nextStatus ? tl("Reactivate Concession") : tl("Deactivate Concession"),
      message: nextStatus
        ? tlf("Reactivate concession for {0}?", conc.student_name)
        : tlf("Deactivate concession for {0}? Future fee billings will revert to the standard tuition schedule.", conc.student_name),
      confirmLabel: nextStatus ? tl("Reactivate") : tl("Deactivate"),
      onConfirm: async () => {
        try {
          await updateConcessionStatus(conc.id, nextStatus);
          success(tl("Status Updated"), tlf("Concession rule is now {0}.", nextStatus ? "Active" : "Inactive"));
          setConfirmDialogData((prev) => ({ ...prev, isOpen: false }));
          await fetchAllData();
        } catch (err: any) {
          toastError(tl("Failed"), err?.message || tl("Could not update concession status."));
        }
      },
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Quick Stats Summary Bar */}
      <div
        style={{
          backgroundColor: "#FFFFFF",
          border: "1px solid var(--color-border)",
          borderRadius: "var(--radius-md)",
          padding: "1rem 1.25rem",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "1rem",
          boxShadow: "var(--shadow-xs)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Layers size={18} color="var(--color-primary)" />
          <span style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--color-text)" }}>
            {tl("Fee Configuration Overview")} </span>
        </div>

        {/* Quick Stats Badges */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              padding: "0.35rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-secondary)",
              color: "var(--color-primary)",
              fontSize: "0.8125rem",
              fontWeight: 600,
            }}
          >
            <Layers size={14} />
            <span>{structures.length}  {tl("Class Schedules")}</span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              padding: "0.35rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              color: "var(--color-text-secondary)",
              fontSize: "0.8125rem",
              fontWeight: 600,
            }}
          >
            <Settings size={14} />
            <span>{feeHeads.filter((h) => h.is_active).length}  {tl("Fee Heads")}</span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
              padding: "0.35rem 0.75rem",
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--color-success-light)",
              color: "var(--color-success)",
              fontSize: "0.8125rem",
              fontWeight: 600,
            }}
          >
            <Tag size={14} />
            <span>{concessions.filter((c) => c.is_active).length}  {tl("Concessions")}</span>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
          borderBottom: "1px solid var(--color-border)",
          paddingBottom: "0.5rem",
        }}
      >
        <button
          onClick={() => setActiveTab("structures")}
          style={{
            padding: "0.55rem 1rem",
            borderRadius: "var(--radius-sm)",
            backgroundColor: activeTab === "structures" ? "var(--color-primary)" : "transparent",
            color: activeTab === "structures" ? "#FFFFFF" : "var(--color-text-secondary)",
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
          <GraduationCap size={15} />
          <span>{tl("Class Fee Schedules")}</span>
        </button>

        <button
          onClick={() => setActiveTab("heads")}
          style={{
            padding: "0.55rem 1rem",
            borderRadius: "var(--radius-sm)",
            backgroundColor: activeTab === "heads" ? "var(--color-primary)" : "transparent",
            color: activeTab === "heads" ? "#FFFFFF" : "var(--color-text-secondary)",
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
          <Settings size={15} />
          <span>{tl("Fee Heads Directory")}</span>
        </button>

        <button
          onClick={() => setActiveTab("concessions")}
          style={{
            padding: "0.55rem 1rem",
            borderRadius: "var(--radius-sm)",
            backgroundColor: activeTab === "concessions" ? "var(--color-primary)" : "transparent",
            color: activeTab === "concessions" ? "#FFFFFF" : "var(--color-text-secondary)",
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
          <Tag size={15} />
          <span>{tl("Student Concessions")}</span>
        </button>
      </div>

      {/* Tab View Content */}
      {error ? (
        <Card>
          <CardBody>
            <div style={{ padding: "2.5rem", textAlign: "center", backgroundColor: "var(--color-error-light)" }}>
              <AlertCircle size={28} color="var(--color-error)" style={{ margin: "0 auto 0.75rem auto", display: "block" }} />
              <h3 style={{ fontSize: "1rem", fontWeight: 600, color: "var(--color-error)", marginBottom: "0.25rem" }}>
                {tl("Unable to load fee configuration")} </h3>
              <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
                {tl(String(error ?? ""))}
              </p>
              <Button variant="primary" size="sm" icon={<RefreshCw size={14} />} onClick={fetchAllData}>
                {tl("Retry")} </Button>
            </div>
          </CardBody>
        </Card>
      ) : (
        <div>
          {activeTab === "structures" && (
            <ClassStructureTab
              structures={structures}
              selectedClass={selectedClass}
              onClassChange={setSelectedClass}
              availableClasses={availableClasses}
              isLoading={isLoading}
              onCreateStructure={() => {
                setEditingStructure(null);
                setIsStructureModalOpen(true);
              }}
              onEditStructure={(struct) => {
                setEditingStructure(struct);
                setIsStructureModalOpen(true);
              }}
              onToggleStatus={handleToggleStructureStatus}
            />
          )}

          {activeTab === "heads" && (
            <FeeHeadsTab
              feeHeads={feeHeads}
              isLoading={isLoading}
              onAddHead={() => {
                setEditingHead(null);
                setIsHeadModalOpen(true);
              }}
              onEditHead={(head) => {
                setEditingHead(head);
                setIsHeadModalOpen(true);
              }}
              onToggleStatus={handleToggleHeadStatus}
            />
          )}

          {activeTab === "concessions" && (
            <ConcessionsTab
              concessions={concessions}
              isLoading={isLoading}
              onAddConcession={() => {
                setEditingConcession(null);
                setIsConcessionModalOpen(true);
              }}
              onEditConcession={(conc) => {
                setEditingConcession(conc);
                setIsConcessionModalOpen(true);
              }}
              onToggleStatus={handleToggleConcessionStatus}
            />
          )}
        </div>
      )}

      {/* Modal 1: Fee Structure Modal */}
      <FeeStructureModal
        isOpen={isStructureModalOpen}
        onClose={() => setIsStructureModalOpen(false)}
        onSubmit={handleSaveStructure}
        initialData={editingStructure}
        availableClasses={availableClasses}
        availableFeeHeads={feeHeads.filter((h) => h.is_active)}
        availableStructures={structures}
      />

      {/* Modal 2: Fee Head Modal */}
      <FeeHeadModal
        isOpen={isHeadModalOpen}
        onClose={() => setIsHeadModalOpen(false)}
        onSubmit={handleSaveHead}
        initialData={editingHead}
      />

      {/* Modal 3: Concession Modal */}
      <ConcessionModal
        isOpen={isConcessionModalOpen}
        onClose={() => setIsConcessionModalOpen(false)}
        onSubmit={handleSaveConcession}
        initialData={editingConcession}
        students={students}
        feeHeads={feeHeads.filter((h) => h.is_active)}
      />

      {/* Global Action Confirmation Dialog */}
      <ConfirmationDialog
        isOpen={confirmDialogData.isOpen}
        onClose={() => setConfirmDialogData((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialogData.onConfirm}
        title={confirmDialogData.title}
        message={confirmDialogData.message}
        confirmLabel={confirmDialogData.confirmLabel}
        cancelLabel={tl("Cancel")}
        variant="warning"
      />
    </div>
  );
}
