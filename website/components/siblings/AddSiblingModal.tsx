"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { StudentSiblingItem } from "@/types/sibling";
import { StudentFormData } from "@/types/student";
import { SchoolClass } from "@/types/academic";
import { searchStudentsForSiblings, getSchoolClasses } from "@/lib/api";
import { formatCurrency, getAvatarInitial, sanitizeText } from "@/lib/formatters";
import {
  UserPlus,
  Search,
  Check,
  UserCheck,
  AlertCircle,
  Sparkles,
  ArrowRight,
  GraduationCap,
  Users2,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

export interface AddSiblingModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetStudent: StudentSiblingItem | null;
  existingSiblingIds: number[];
  onLinkSibling: (targetStudentId: number, selectedStudentId: number) => Promise<void>;
  onEnrollSibling: (targetStudentId: number, formData: StudentFormData) => Promise<void>;
  isLoading?: boolean;
}

export const AddSiblingModal: React.FC<AddSiblingModalProps> = ({
  isOpen,
  onClose,
  targetStudent,
  existingSiblingIds,
  onLinkSibling,
  onEnrollSibling,
  isLoading = false,
}) => {
  const { tl } = useLanguage();
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<StudentSiblingItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [mode, setMode] = useState<"search" | "enroll">("search");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // New Student Enrollment Form State
  const [formData, setFormData] = useState<StudentFormData>({
    student_id: "",
    first_name: "",
    last_name: "",
    father_name: "",
    guardian_phone: "",
    emergency_contact: "",
    class_name: "",
    section: "",
    admission_date: new Date().toISOString().split("T")[0],
    monthly_fee: 5000,
    discount: 0,
    status: "Active",
    gender: "Male",
    date_of_birth: "",
    address: "",
    remarks: "",
  });
  const [classesList, setClassesList] = useState<SchoolClass[]>([]);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const doSearch = useCallback(async (query: string) => {
    setIsSearching(true);
    setErrorMsg(null);
    try {
      const results = await searchStudentsForSiblings(query, 50);
      // Filter out the target student themselves
      setSearchResults(results.filter((s) => s.id !== targetStudent?.id));
    } catch (err: any) {
      console.error(tl("Search error:"), err);
      setErrorMsg(err.message || tl("Failed to search students."));
    } finally {
      setIsSearching(false);
    }
  }, [targetStudent]);

  useEffect(() => {
    if (isOpen && targetStudent) {
      setSearch("");
      setMode("search");
      setErrorMsg(null);
      doSearch("");

      // Prefill enrollment form with target student family info
      setFormData({
        student_id: "",
        first_name: "",
        last_name: targetStudent.last_name || "",
        father_name: targetStudent.father_name || "",
        guardian_phone: targetStudent.guardian_phone || "",
        emergency_contact: "",
        class_name: "",
        section: "",
        admission_date: new Date().toISOString().split("T")[0],
        monthly_fee: 5000,
        discount: 0,
        status: "Active",
        gender: "Male",
        date_of_birth: "",
        address: "",
        remarks: `Sibling of ${targetStudent.full_name} (${targetStudent.student_id})`,
      });
      setFormErrors({});

      getSchoolClasses(true)
        .then((data) => {
          setClassesList(data);
          if (data.length > 0) {
            setFormData((prev) => ({
              ...prev,
              class_name: prev.class_name || data[0].name,
              section: prev.section || (data[0].sections.length > 0 ? data[0].sections[0].name : ""),
            }));
          }
        })
        .catch((err) => console.error(tl("Failed to load classes:"), err));
    }
  }, [isOpen, targetStudent, doSearch]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearch(val);
    doSearch(val);
  };

  const handleLink = async (siblingStudentId: number) => {
    if (!targetStudent) return;
    setErrorMsg(null);
    try {
      await onLinkSibling(targetStudent.id, siblingStudentId);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || tl("Failed to link sibling."));
    }
  };

  const validateEnrollForm = () => {
    const errs: Record<string, string> = {};
    if (!formData.student_id.trim()) errs.student_id = tl("Student ID is required.");
    if (!formData.first_name.trim()) errs.first_name = tl("First name is required.");
    if (!formData.father_name.trim()) errs.father_name = tl("Father / Guardian name is required.");
    if (!formData.guardian_phone.trim()) errs.guardian_phone = tl("Guardian phone is required.");
    if (!formData.class_name.trim()) errs.class_name = tl("Class selection is required.");
    if (formData.monthly_fee < 0) errs.monthly_fee = tl("Monthly fee cannot be negative.");
    if (formData.discount < 0) errs.discount = tl("Discount cannot be negative.");
    if (formData.discount > formData.monthly_fee) errs.discount = tl("Discount cannot exceed monthly fee.");

    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetStudent) return;
    if (!validateEnrollForm()) return;

    setErrorMsg(null);
    try {
      await onEnrollSibling(targetStudent.id, formData);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || tl("Failed to enroll new sibling."));
    }
  };

  if (!isOpen || !targetStudent) return null;

  const selectedClassObj = classesList.find((c) => c.name === formData.class_name);
  const availableSections = selectedClassObj ? selectedClassObj.sections : [];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <UserPlus size={18} color="var(--color-primary)" />
          <span>{tl("Add Sibling")}</span>
        </div>
      }
      maxWidth="680px"
      footer={
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
          {mode === "search" ? (
            <>
              <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)" }}>
                {tl("Can't find the sibling?")}{" "}
                <button
                  type="button"
                  onClick={() => setMode("enroll")}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--color-primary)",
                    fontWeight: 700,
                    cursor: "pointer",
                    textDecoration: "underline",
                    padding: 0,
                  }}
                >
                  {tl("+ Enroll New Student")} </button>
              </div>
              <Button variant="outline" type="button" onClick={onClose} disabled={isLoading}>
                {tl("Close")} </Button>
            </>
          ) : (
            <>
              <Button variant="outline" type="button" onClick={() => setMode("search")} disabled={isLoading}>
                {tl("Back to Search")} </Button>
              <div style={{ display: "flex", gap: "0.75rem" }}>
                <Button variant="outline" type="button" onClick={onClose} disabled={isLoading}>
                  {tl("Cancel")} </Button>
                <Button variant="primary" type="button" onClick={handleEnrollSubmit} isLoading={isLoading} disabled={isLoading}>
                  {tl("Enroll & Link Sibling")} </Button>
              </div>
            </>
          )}
        </div>
      }
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {/* Target Student Header */}
        <div
          style={{
            padding: "0.75rem 1rem",
            backgroundColor: "rgba(37, 99, 235, 0.08)",
            border: "1px solid rgba(37, 99, 235, 0.2)",
            borderRadius: "var(--radius-sm)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div>
            <div style={{ fontSize: "0.75rem", textTransform: "uppercase", fontWeight: 700, color: "var(--color-primary)" }}>
              {tl("Adding Sibling For:")} </div>
            <div style={{ fontSize: "1rem", fontWeight: 800, color: "var(--color-text)", marginTop: "2px" }}>
              {sanitizeText(targetStudent.full_name) || tl("Student")}{" "}
              <span style={{ fontSize: "0.8125rem", fontWeight: 500, color: "var(--color-text-secondary)" }}>
                ({sanitizeText(targetStudent.student_id)})
              </span>
            </div>
          </div>

          <div style={{ textAlign: "right", fontSize: "0.8125rem", color: "var(--color-text)" }}>
            <div>
              {tl("Class:")} <strong>{sanitizeText(targetStudent.class_name)}{targetStudent.section ? `-${sanitizeText(targetStudent.section)}` : ""}</strong>
            </div>
            <div style={{ color: "var(--color-text-secondary)", fontSize: "0.75rem" }}>
              {tl("Father:")} {sanitizeText(targetStudent.father_name) || "—"}
            </div>
          </div>
        </div>

        {errorMsg && (
          <div
            style={{
              padding: "0.65rem 0.85rem",
              backgroundColor: "#FEF2F2",
              border: "1px solid #FCA5A5",
              borderRadius: "var(--radius-sm)",
              fontSize: "0.8125rem",
              color: "#DC2626",
              display: "flex",
              alignItems: "center",
              gap: "0.4rem",
            }}
          >
            <AlertCircle size={15} />
            <span>{errorMsg}</span>
          </div>
        )}

        {mode === "search" ? (
          <>
            {/* Search Input */}
            <div>
              <Input
                value={search}
                onChange={handleSearchChange}
                placeholder={tl("Search student by name, ID, class, father name, or phone...")}
                leftIcon={<Search size={16} color="var(--color-text-muted)" />}
                autoFocus
              />
            </div>

            {/* Student Search Results */}
            <div
              style={{
                maxHeight: "320px",
                overflowY: "auto",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--color-background-elevated, #FFFFFF)",
              }}
            >
              {isSearching ? (
                <div style={{ padding: "2.5rem", textAlign: "center", color: "var(--color-text-secondary)", fontSize: "0.875rem" }}>
                  {tl("Searching students...")} </div>
              ) : searchResults.length === 0 ? (
                <div style={{ padding: "2.5rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
                  <div style={{ fontSize: "0.875rem", fontWeight: 600 }}>{tl("No matching students found")}</div>
                  <p style={{ fontSize: "0.8125rem", marginTop: "0.25rem" }}>
                    {tl("Can't find the sibling in existing records?")}{" "}
                    <button
                      type="button"
                      onClick={() => setMode("enroll")}
                      style={{
                        background: "none",
                        border: "none",
                        color: "var(--color-primary)",
                        fontWeight: 700,
                        cursor: "pointer",
                        textDecoration: "underline",
                        padding: 0,
                      }}
                    >
                      {tl("Enroll New Student")} </button>
                  </p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column" }}>
                  {searchResults.map((s) => {
                    const isAlreadySibling = existingSiblingIds.includes(s.id);
                    return (
                      <div
                        key={s.id}
                        style={{
                          padding: "0.75rem 1rem",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          borderBottom: "1px solid var(--color-border)",
                          backgroundColor: isAlreadySibling ? "rgba(241, 245, 249, 0.6)" : "transparent",
                          transition: "background-color 0.15s ease",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                          <div
                            style={{
                              width: "34px",
                              height: "34px",
                              borderRadius: "50%",
                              backgroundColor: "var(--color-background-subtle, #F1F5F9)",
                              color: "var(--color-text-secondary)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "0.8125rem",
                              fontWeight: 700,
                            }}
                          >
                            {getAvatarInitial(s.full_name)}
                          </div>

                          <div>
                            <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
                              {sanitizeText(s.full_name) || tl("Student")}{" "}
                              <span style={{ fontSize: "0.75rem", fontWeight: 400, color: "var(--color-text-secondary)" }}>
                                ({sanitizeText(s.student_id)})
                              </span>
                            </div>
                            <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                              {tl("Class:")} <strong>{sanitizeText(s.class_name)}{s.section ? `-${sanitizeText(s.section)}` : ""}</strong>  {tl("• Father:")} {sanitizeText(s.father_name) || "—"}  {tl("• Phone:")} {sanitizeText(s.guardian_phone) || "—"}
                            </div>
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                          <div style={{ textAlign: "right" }}>
                            <div style={{ fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)" }}>
                              {formatCurrency(s.monthly_fee)}{"/mo"}</div>
                            {s.sibling_count > 0 && (
                              <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                                {s.sibling_count} {s.sibling_count === 1 ? tl("sibling") : tl("siblings")}
                              </div>
                            )}
                          </div>

                          {isAlreadySibling ? (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "0.25rem",
                                padding: "0.25rem 0.6rem",
                                borderRadius: "9999px",
                                backgroundColor: "#DCFCE7",
                                color: "#15803D",
                                fontSize: "0.75rem",
                                fontWeight: 700,
                              }}
                            >
                              <Check size={13} />  {tl("Sibling")} </span>
                          ) : (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => handleLink(s.id)}
                              disabled={isLoading}
                            >
                              {tl("+ Add")} </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Embedded New Student Enrollment Form */
          <form onSubmit={handleEnrollSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div
              style={{
                padding: "0.6rem 0.85rem",
                backgroundColor: "var(--color-background-subtle, #F8FAFC)",
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-sm)",
                fontSize: "0.8125rem",
                color: "var(--color-text)",
              }}
            >{tl("Enrolling new student and linking them as sibling to")}{' '}<strong>{sanitizeText(targetStudent.full_name) || tl("Student")}</strong>.
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Student ID / Roll #")} <span style={{ color: "var(--color-danger)" }}>*</span>
                </label>
                <Input
                  value={formData.student_id}
                  onChange={(e) => setFormData({ ...formData, student_id: e.target.value })}
                  placeholder={tl("e.g. ST-2026-092")}
                  error={formErrors.student_id}
                  disabled={isLoading}
                  autoFocus
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Admission Date")} </label>
                <Input
                  type="date"
                  value={formData.admission_date}
                  onChange={(e) => setFormData({ ...formData, admission_date: e.target.value })}
                  disabled={isLoading}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("First Name")} <span style={{ color: "var(--color-danger)" }}>*</span>
                </label>
                <Input
                  value={formData.first_name}
                  onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                  placeholder={tl("e.g. Sara")}
                  error={formErrors.first_name}
                  disabled={isLoading}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Last / Family Name")} </label>
                <Input
                  value={formData.last_name}
                  onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                  placeholder={tl("e.g. Ahmed")}
                  disabled={isLoading}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Father / Guardian Name")} <span style={{ color: "var(--color-danger)" }}>*</span>
                </label>
                <Input
                  value={formData.father_name}
                  onChange={(e) => setFormData({ ...formData, father_name: e.target.value })}
                  error={formErrors.father_name}
                  disabled={isLoading}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Guardian Phone")} <span style={{ color: "var(--color-danger)" }}>*</span>
                </label>
                <Input
                  value={formData.guardian_phone}
                  onChange={(e) => setFormData({ ...formData, guardian_phone: e.target.value })}
                  error={formErrors.guardian_phone}
                  disabled={isLoading}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Class / Grade")} <span style={{ color: "var(--color-danger)" }}>*</span>
                </label>
                <Select
                  value={formData.class_name}
                  onChange={(e) => {
                    const val = e.target.value;
                    const cls = classesList.find((c) => c.name === val);
                    const firstSec = cls && cls.sections.length > 0 ? cls.sections[0].name : "";
                    setFormData({ ...formData, class_name: val, section: firstSec });
                  }}
                  options={classesList.map((c) => ({ label: c.name, value: c.name }))}
                  error={formErrors.class_name}
                  disabled={isLoading}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Section")} </label>
                <Select
                  value={formData.section || ""}
                  onChange={(e) => setFormData({ ...formData, section: e.target.value })}
                  options={[
                    { label: tl("None / General"), value: "" },
                    ...availableSections.map((s) => ({ label: s.name, value: s.name })),
                  ]}
                  disabled={isLoading}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem" }}>
              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Monthly Tuition Fee (PKR)")} <span style={{ color: "var(--color-danger)" }}>*</span>
                </label>
                <Input
                  type="number"
                  value={formData.monthly_fee}
                  onChange={(e) => setFormData({ ...formData, monthly_fee: Number(e.target.value) || 0 })}
                  disabled={isLoading}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.8125rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.3rem" }}>
                  {tl("Initial Concession (PKR)")} </label>
                <Input
                  type="number"
                  value={formData.discount}
                  onChange={(e) => setFormData({ ...formData, discount: Number(e.target.value) || 0 })}
                  error={formErrors.discount}
                  disabled={isLoading}
                />
              </div>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
