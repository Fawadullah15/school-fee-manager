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

type FeeActiveTab = "structures" | "heads" | "concessions";

export function FeeConfigurationManager() {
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
      console.error("Failed to load fee configuration data:", err);
      setError(err?.message || "Unable to load fee configuration. Please try again.");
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
      success("Fee Head Updated", `Fee head '${formData.name}' has been updated.`);
    } else {
      await createFeeHead(formData);
      success("Fee Head Created", `New fee head '${formData.name}' is now available.`);
    }
    await fetchAllData();
  };

  const handleToggleHeadStatus = (head: FeeHead) => {
    const nextStatus = !head.is_active;
    setConfirmDialogData({
      isOpen: true,
      title: nextStatus ? "Reactivate Fee Head" : "Deactivate Fee Head",
      message: nextStatus
        ? `Reactivate '${head.name}'? It will become available for new class fee structures.`
        : `Deactivate '${head.name}'? Existing class fee structures and historical records will remain intact.`,
      confirmLabel: nextStatus ? "Reactivate" : "Deactivate",
      onConfirm: async () => {
        try {
          await updateFeeHeadStatus(head.id, nextStatus);
          success("Status Updated", `Fee head is now ${nextStatus ? "Active" : "Inactive"}.`);
          setConfirmDialogData((prev) => ({ ...prev, isOpen: false }));
          await fetchAllData();
        } catch (err: any) {
          toastError("Failed", err?.message || "Could not update status.");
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
      success("Structure Updated", `Fee schedule for ${formData.class_name} updated successfully.`);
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
        title: "Fee Configuration Already Exists",
        message: `${formData.class_name} already has an active fee configuration. Do you want to replace the existing configuration with this new configuration?`,
        confirmLabel: "Update Configuration",
        onConfirm: async () => {
          try {
            await updateFeeStructure(existing.id, formData);
            success("Configuration Updated", `Fee configuration for ${formData.class_name} has been replaced.`);
            setConfirmDialogData((prev) => ({ ...prev, isOpen: false }));
            setIsStructureModalOpen(false);
            setEditingStructure(null);
            await fetchAllData();
          } catch (err: any) {
            toastError("Update Failed", err?.message || "Could not update existing fee configuration.");
          }
        },
      });
      return;
    }

    // No existing active configuration: create normally
    await createFeeStructure(formData);
    success("Structure Created", `Fee schedule for ${formData.class_name} has been established.`);
    setIsStructureModalOpen(false);
    setEditingStructure(null);
    await fetchAllData();
  };

  const handleToggleStructureStatus = (struct: FeeStructure) => {
    const nextStatus = !struct.is_active;
    setConfirmDialogData({
      isOpen: true,
      title: nextStatus ? "Reactivate Fee Structure" : "Deactivate Fee Structure",
      message: nextStatus
        ? `Reactivate fee schedule for ${struct.class_name}?`
        : `Deactivate fee schedule for ${struct.class_name}? It will no longer be applied to future monthly bill generations.`,
      confirmLabel: nextStatus ? "Reactivate" : "Deactivate",
      onConfirm: async () => {
        try {
          await updateFeeStructureStatus(struct.id, nextStatus);
          success("Status Updated", `Fee schedule is now ${nextStatus ? "Active" : "Inactive"}.`);
          setConfirmDialogData((prev) => ({ ...prev, isOpen: false }));
          await fetchAllData();
        } catch (err: any) {
          toastError("Failed", err?.message || "Could not update structure status.");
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
      success("Concession Updated", "Student concession rule updated successfully.");
    } else {
      await createConcession(formData);
      success("Concession Granted", "Student fee concession granted successfully.");
    }
    await fetchAllData();
  };

  const handleToggleConcessionStatus = (conc: StudentConcession) => {
    const nextStatus = !conc.is_active;
    setConfirmDialogData({
      isOpen: true,
      title: nextStatus ? "Reactivate Concession" : "Deactivate Concession",
      message: nextStatus
        ? `Reactivate concession for ${conc.student_name}?`
        : `Deactivate concession for ${conc.student_name}? Future fee billings will revert to the standard tuition schedule.`,
      confirmLabel: nextStatus ? "Reactivate" : "Deactivate",
      onConfirm: async () => {
        try {
          await updateConcessionStatus(conc.id, nextStatus);
          success("Status Updated", `Concession rule is now ${nextStatus ? "Active" : "Inactive"}.`);
          setConfirmDialogData((prev) => ({ ...prev, isOpen: false }));
          await fetchAllData();
        } catch (err: any) {
          toastError("Failed", err?.message || "Could not update concession status.");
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
            Fee Configuration Overview
          </span>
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
            <span>{structures.length} Class Schedules</span>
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
            <span>{feeHeads.filter((h) => h.is_active).length} Fee Heads</span>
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
            <span>{concessions.filter((c) => c.is_active).length} Concessions</span>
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
          <span>Class Fee Schedules</span>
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
          <span>Fee Heads Directory</span>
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
          <span>Student Concessions</span>
        </button>
      </div>

      {/* Tab View Content */}
      {error ? (
        <Card>
          <CardBody>
            <div style={{ padding: "2.5rem", textAlign: "center", backgroundColor: "var(--color-error-light)" }}>
              <AlertCircle size={28} color="var(--color-error)" style={{ margin: "0 auto 0.75rem auto", display: "block" }} />
              <h3 style={{ fontSize: "1rem", fontWeight: 600, color: "var(--color-error)", marginBottom: "0.25rem" }}>
                Unable to load fee configuration
              </h3>
              <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginBottom: "1rem" }}>
                {error}
              </p>
              <Button variant="primary" size="sm" icon={<RefreshCw size={14} />} onClick={fetchAllData}>
                Retry
              </Button>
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
        cancelLabel="Cancel"
        variant="warning"
      />
    </div>
  );
}
