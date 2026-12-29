"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Student, StudentFormData } from "@/types/student";
import { StudentSiblingItem } from "@/types/sibling";
import { SchoolClass, SchoolSection } from "@/types/academic";
import { formatCurrency, sanitizeText } from "@/lib/formatters";
import { getSchoolClasses, searchStudentsForSiblings } from "@/lib/api";
import {
  CustomField, getCustomFields, getStudentCustomValues,
  setStudentCustomValues,
} from "@/lib/phase7b-api";
import {
  User,
  Phone,
  GraduationCap,
  DollarSign,
  AlertCircle,
  Layers,
  Settings,
  Users2,
  Search,
  Check,
} from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n-context";

export interface StudentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (formData: StudentFormData, siblingAnchorStudentId?: number) => Promise<number | void>;
  initialData?: Student | null;
  isLoading?: boolean;
}

const DEFAULT_FORM_STATE: StudentFormData = {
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
};

export const StudentFormModal: React.FC<StudentFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialData,
  isLoading = false,
}) => {
  const { tl , tlf } = useLanguage();
  const [formData, setFormData] = useState<StudentFormData>(DEFAULT_FORM_STATE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  // Dynamic School Classes and Sections
  const [classesList, setClassesList] = useState<SchoolClass[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState<boolean>(false);

  // Optional Sibling Link State
  const [addAsSibling, setAddAsSibling] = useState<boolean>(false);
  const [selectedSibling, setSelectedSibling] = useState<StudentSiblingItem | null>(null);
  const [siblingSearch, setSiblingSearch] = useState<string>("");
  const [siblingResults, setSiblingResults] = useState<StudentSiblingItem[]>([]);
  const [isSearchingSiblings, setIsSearchingSiblings] = useState<boolean>(false);

  const isEditing = Boolean(initialData);

  // Custom student fields (Customization): shown in this form,
  // required ones validated, values saved per student.
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!isOpen) return;
    getCustomFields()
      .then((f) => setCustomFields((f || []).filter((x: any) => x.is_active !== false)))
      .catch(() => setCustomFields([]));
    if (initialData?.id) {
      getStudentCustomValues(initialData.id)
        .then((r) => setCustomValues(
          Object.fromEntries(Object.entries(r.values || {})
            .map(([k, v]) => [k, v == null ? "" : String(v)]))))
        .catch(() => setCustomValues({}));
    } else {
      setCustomValues({});
    }
  }, [isOpen, initialData?.id]);

  const handleSiblingSearch = async (query: string) => {
    setSiblingSearch(query);
    if (!query.trim()) {
      setSiblingResults([]);
      return;
    }
    setIsSearchingSiblings(true);
    try {
      const res = await searchStudentsForSiblings(query.trim(), 5);
      setSiblingResults(res);
    } catch (err) {
      console.error("Sibling search error:", err);
    } finally {
      setIsSearchingSiblings(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadDynamicClasses();
    }
  }, [isOpen]);

  const loadDynamicClasses = async () => {
    setIsLoadingClasses(true);
    try {
      const data = await getSchoolClasses(true);
      setClassesList(data);
      if (!initialData && data.length > 0) {
        setFormData((prev) => ({
          ...prev,
          class_name: prev.class_name || data[0].name,
          section: prev.section || (data[0].sections.length > 0 ? data[0].sections[0].name : ""),
        }));
      }
    } catch (err: any) {
      console.error(tl("Failed to load school classes:"), err);
    } finally {
      setIsLoadingClasses(false);
    }
  };

  useEffect(() => {
    if (initialData) {
      setFormData({
        student_id: initialData.student_id,
        first_name: initialData.first_name,
        last_name: initialData.last_name || "",
        father_name: initialData.father_name,
        guardian_phone: initialData.guardian_phone,
        emergency_contact: initialData.emergency_contact || "",
        class_name: initialData.class_name,
        section: initialData.section || "",
        admission_date: initialData.admission_date,
        monthly_fee: initialData.monthly_fee,
        discount: initialData.discount,
        status: initialData.status,
        gender: initialData.gender || tl("Male"),
        date_of_birth: initialData.date_of_birth || "",
        address: initialData.address || "",
        remarks: initialData.remarks || "",
      });
      setAddAsSibling(false);
      setSelectedSibling(null);
      setSiblingSearch("");
      setSiblingResults([]);
    } else {
      setFormData(DEFAULT_FORM_STATE);
      setAddAsSibling(false);
      setSelectedSibling(null);
      setSiblingSearch("");
      setSiblingResults([]);
    }
    setErrors({});
    setServerError(null);
  }, [initialData, isOpen]);

  // Derive active sections for currently selected class
  const selectedClassObj = classesList.find(
    (c) => c.name.toLowerCase() === (formData.class_name || "").toLowerCase()
  );
  const currentSections: SchoolSection[] = selectedClassObj ? selectedClassObj.sections : [];

  const handleClassChange = (newClassName: string) => {
    const matchedClass = classesList.find(
      (c) => c.name.toLowerCase() === newClassName.toLowerCase()
    );
    const firstSectionName = matchedClass && matchedClass.sections.length > 0
      ? matchedClass.sections[0].name
      : "";

    setFormData((prev) => ({
      ...prev,
      class_name: newClassName,
      section: firstSectionName,
    }));

    if (errors.class_name) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.class_name;
        return next;
      });
    }
  };

  const handleChange = (field: keyof StudentFormData, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
    setServerError(null);
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.student_id?.trim()) newErrors.student_id = tl("Student ID / Admission No is required.");
    if (!formData.first_name?.trim()) newErrors.first_name = tl("First name is required.");
    if (!formData.father_name?.trim()) newErrors.father_name = tl("Father / Guardian name is required.");
    if (!formData.guardian_phone?.trim()) {
      newErrors.guardian_phone = tl("Primary contact phone is required.");
    } else if (!/^\+?[0-9\s\-()]{7,20}$/.test(formData.guardian_phone.trim())) {
      newErrors.guardian_phone = tl("Invalid phone number format.");
    }
    if (!formData.class_name?.trim()) newErrors.class_name = tl("Class / Grade enrollment is required.");
    if (!formData.admission_date) newErrors.admission_date = tl("Admission date is required.");

    if (Number.isNaN(formData.monthly_fee) || formData.monthly_fee < 0) {
      newErrors.monthly_fee = tl("Monthly fee must be 0 or greater.");
    }
    if (Number.isNaN(formData.discount) || formData.discount < 0) {
      newErrors.discount = tl("Discount cannot be negative.");
    } else if (formData.discount > formData.monthly_fee) {
      newErrors.discount = tl("Discount cannot exceed the monthly fee.");
    }

    for (const f of customFields) {
      if (f.is_required && !String(customValues[f.field_key] || "").trim()) {
        newErrors[`custom_${f.field_key}`] =
          `${tl("Please fill the required field")}: ${tl(String(f.label ?? ""))}`;
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    try {
      setServerError(null);
      const payload: StudentFormData = {
        ...formData,
        student_id: formData.student_id.trim().toUpperCase(),
        first_name: formData.first_name.trim(),
        last_name: formData.last_name?.trim() || "",
        father_name: formData.father_name.trim(),
        guardian_phone: formData.guardian_phone.trim(),
        emergency_contact: formData.emergency_contact?.trim() || undefined,
        class_name: formData.class_name.trim(),
        section: formData.section?.trim() || undefined,
        address: formData.address?.trim() || undefined,
        remarks: formData.remarks?.trim() || undefined,
        monthly_fee: Number(formData.monthly_fee),
        discount: Number(formData.discount),
      };
      const savedId = await onSubmit(payload, addAsSibling && selectedSibling ? selectedSibling.id : undefined);
      const studentId = savedId || initialData?.id;
      if (studentId && customFields.length > 0) {
        await setStudentCustomValues(studentId, customValues);
      }
    } catch (err: any) {
      console.error("Student form submission error:", err);
      setServerError(err?.message || tl("Failed to save student record. Please check your inputs."));
    }
  };

  const netPayable = Math.max(0, (formData.monthly_fee || 0) - (formData.discount || 0));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? tlf("Edit Student: {0}", initialData?.student_id) : tl("Enroll New Student")}
      maxWidth="720px"
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        
        {/* Server Error Alert */}
        {serverError && (
          <div
            style={{
              padding: "0.75rem 1rem",
              backgroundColor: "var(--color-error-light)",
              border: "1px solid var(--color-error-border)",
              borderRadius: "var(--radius-sm)",
              display: "flex",
              alignItems: "flex-start",
              gap: "0.5rem",
              color: "var(--color-error)",
              fontSize: "0.85rem",
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0, marginTop: "2px" }} />
            <span>{serverError}</span>
          </div>
        )}

        {/* Section 1: Identification */}
        <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.875rem", color: "var(--color-primary)" }}>
            <User size={16} />
            <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("Student Identification")}</strong>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.75rem" }}>
            <Input
              label={tl("Student ID / Admission #")}
              placeholder={tl("e.g. ST-001 or ADM-1042")}
              value={formData.student_id}
              onChange={(e) => handleChange("student_id", e.target.value)}
              error={errors.student_id}
              required
            />
            <Input
              label={tl("First Name")}
              placeholder={tl("e.g. Muhammad")}
              value={formData.first_name}
              onChange={(e) => handleChange("first_name", e.target.value)}
              error={errors.first_name}
              required
            />
            <Input
              label={tl("Last Name (Optional)")}
              placeholder={tl("e.g. Khan")}
              value={formData.last_name || ""}
              onChange={(e) => handleChange("last_name", e.target.value)}
              error={errors.last_name}
            />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "0.75rem", marginTop: "0.75rem" }}>
            <Select
              label={tl("Gender")}
              value={formData.gender || tl("Male")}
              onChange={(e) => handleChange("gender", e.target.value)}
              options={[
                { value: "Male", label: tl("Male") },
                { value: "Female", label: tl("Female") },
                { value: "Other", label: tl("Other") },
              ]}
            />
            <Input
              label={tl("Date of Birth")}
              type="date"
              value={formData.date_of_birth || ""}
              onChange={(e) => handleChange("date_of_birth", e.target.value)}
            />
          </div>
        </div>

        {/* Section 2: Guardian & Contact Details */}
        <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.875rem", color: "var(--color-primary)" }}>
            <Phone size={16} />
            <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("Guardian & Contact Information")}</strong>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "0.75rem" }}>
            <Input
              label={tl("Father / Guardian Full Name")}
              placeholder={tl("e.g. Tariq Mahmood")}
              value={formData.father_name}
              onChange={(e) => handleChange("father_name", e.target.value)}
              error={errors.father_name}
              required
            />
            <Input
              label={tl("Primary Phone Number")}
              placeholder={tl("e.g. 03001234567")}
              value={formData.guardian_phone}
              onChange={(e) => handleChange("guardian_phone", e.target.value)}
              error={errors.guardian_phone}
              helperText={tl("Used for SMS billing alerts")}
              required
            />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "0.75rem", marginTop: "0.75rem" }}>
            <Input
              label={tl("Emergency Contact (Optional)")}
              placeholder={tl("e.g. 03009876543")}
              value={formData.emergency_contact || ""}
              onChange={(e) => handleChange("emergency_contact", e.target.value)}
            />
            <Input
              label={tl("Residential Address (Optional)")}
              placeholder={tl("e.g. House 14, Street 3, Lahore")}
              value={formData.address || ""}
              onChange={(e) => handleChange("address", e.target.value)}
            />
          </div>
        </div>

        {/* Optional Section: Sibling Link */}
        {!isEditing && (
          <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem", backgroundColor: "var(--color-surface)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", cursor: "pointer", userSelect: "none" }}>
                <input
                  type="checkbox"
                  checked={addAsSibling}
                  onChange={(e) => {
                    setAddAsSibling(e.target.checked);
                    if (!e.target.checked) {
                      setSelectedSibling(null);
                      setSiblingSearch("");
                      setSiblingResults([]);
                    }
                  }}
                  style={{ width: "16px", height: "16px", cursor: "pointer", accentColor: "var(--color-primary)" }}
                />
                <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", color: "var(--color-primary)" }}>
                  <Users2 size={16} />
                  <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("Add as Sibling (Optional)")}</strong>
                </div>
              </label>
              {selectedSibling && (
                <span style={{ fontSize: "0.75rem", color: "var(--color-primary)", fontWeight: 600 }}>
                  {tl("Sibling Selected:")} {sanitizeText(selectedSibling.full_name)}
                </span>
              )}
            </div>

            {addAsSibling && (
              <div style={{ marginTop: "0.75rem", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {selectedSibling ? (
                  <div
                    style={{
                      padding: "0.6rem 0.85rem",
                      backgroundColor: "rgba(37, 99, 235, 0.08)",
                      border: "1px solid rgba(37, 99, 235, 0.2)",
                      borderRadius: "var(--radius-xs)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <div>
                      <div style={{ fontSize: "0.875rem", fontWeight: 700, color: "var(--color-text)" }}>
                        {sanitizeText(selectedSibling.full_name)}{" "}
                        <span style={{ fontSize: "0.75rem", fontWeight: 500, color: "var(--color-text-secondary)" }}>
                          ({sanitizeText(selectedSibling.student_id)})
                        </span>
                      </div>
                      <div style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)", marginTop: "2px" }}>
                        {tl("Class:")} {sanitizeText(selectedSibling.class_name)}  {tl("• Father:")} {sanitizeText(selectedSibling.father_name) || "—"}
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setSelectedSibling(null)}
                      style={{ fontSize: "0.75rem", color: "var(--color-danger)" }}
                    >
                      {tl("Change")} </Button>
                  </div>
                ) : (
                  <div>
                    <Input
                      placeholder={tl("Search existing student by name, ID, father name...")}
                      value={siblingSearch}
                      onChange={(e) => handleSiblingSearch(e.target.value)}
                      leftIcon={<Search size={15} color="var(--color-text-muted)" />}
                    />

                    {isSearchingSiblings ? (
                      <div style={{ padding: "0.75rem", textAlign: "center", fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                        {tl("Searching students...")} </div>
                    ) : siblingResults.length > 0 ? (
                      <div
                        style={{
                          maxHeight: "160px",
                          overflowY: "auto",
                          border: "1px solid var(--color-border)",
                          borderRadius: "var(--radius-xs)",
                          marginTop: "0.35rem",
                          backgroundColor: "var(--color-surface)",
                        }}
                      >
                        {siblingResults.map((s) => (
                          <div
                            key={s.id}
                            onClick={() => {
                              setSelectedSibling(s);
                              // Auto-fill father name and phone if empty
                              if (!formData.father_name && s.father_name) {
                                setFormData((prev) => ({ ...prev, father_name: s.father_name }));
                              }
                              if (!formData.guardian_phone && s.guardian_phone) {
                                setFormData((prev) => ({ ...prev, guardian_phone: s.guardian_phone }));
                              }
                            }}
                            style={{
                              padding: "0.5rem 0.75rem",
                              cursor: "pointer",
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              borderBottom: "1px solid var(--color-border)",
                              fontSize: "0.8125rem",
                              transition: "background-color 0.15s ease",
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = "var(--color-background-subtle, #F8FAFC)")}
                            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = "transparent")}
                          >
                            <div>
                              <strong style={{ color: "var(--color-text)" }}>{sanitizeText(s.full_name)}</strong>{" "}
                              <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>({sanitizeText(s.student_id)})</span>
                              <div style={{ fontSize: "0.7rem", color: "var(--color-text-secondary)" }}>
                                {tl("Class:")} {sanitizeText(s.class_name)}  {tl("• Father:")} {sanitizeText(s.father_name) || "—"}
                              </div>
                            </div>
                            <Button type="button" size="sm" variant="outline" style={{ pointerEvents: "none" }}>
                              {tl("Select")} </Button>
                          </div>
                        ))}
                      </div>
                    ) : siblingSearch.trim() ? (
                      <div style={{ padding: "0.75rem", textAlign: "center", fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                        {tl("No matching students found")} </div>
                    ) : null}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Section 3: Academic Enrollment (Dynamic Classes & Sections) */}
        <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", marginBottom: "0.875rem", color: "var(--color-primary)" }}>
            <GraduationCap size={16} />
            <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("Academic Enrollment")}</strong>
          </div>

          {isLoadingClasses ? (
            <div style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", padding: "0.5rem 0" }}>
              {tl("Loading configured classes & sections...")} </div>
          ) : classesList.length === 0 ? (
            <div
              style={{
                padding: "1rem",
                backgroundColor: "#FFFBEB",
                border: "1px solid #FDE68A",
                borderRadius: "8px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "1rem",
              }}
            >
              <div style={{ fontSize: "0.8125rem", color: "#92400E" }}>
                <strong>{tl("No Classes Configured:")}</strong>  {tl("Your school must configure classes and sections before enrolling students.")} </div>
              <Link href="/settings/classes" onClick={onClose}>
                <Button type="button" size="sm" variant="primary" icon={<Settings size={13} />}>
                  {tl("Configure Classes")} </Button>
              </Link>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr 1fr", gap: "0.75rem" }}>
              {/* Dynamic Class Dropdown */}
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.35rem" }}>
                  {tl("Class / Grade")} <span style={{ color: "var(--color-error)" }}>*</span>
                </label>
                <select
                  value={formData.class_name}
                  onChange={(e) => handleClassChange(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "0.45rem 0.65rem",
                    borderRadius: "var(--radius-sm)",
                    border: errors.class_name ? "1px solid var(--color-error)" : "1px solid var(--color-border)",
                    fontSize: "0.875rem",
                    backgroundColor: "var(--color-surface)",
                    color: "var(--color-text)",
                  }}
                  required
                >
                  <option value="" disabled>{tl("-- Select School Class --")}</option>
                  {classesList.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {errors.class_name && (
                  <span style={{ fontSize: "0.7rem", color: "var(--color-error)", marginTop: "2px", display: "block" }}>
                    {errors.class_name}
                  </span>
                )}
              </div>

              {/* Dynamic Dependent Section Dropdown */}
              <div>
                <label style={{ display: "block", fontSize: "0.75rem", fontWeight: 600, color: "var(--color-text)", marginBottom: "0.35rem" }}>
                  {tl("Section")} </label>
                {currentSections.length > 0 ? (
                  <select
                    value={formData.section || ""}
                    onChange={(e) => handleChange("section", e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.45rem 0.65rem",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid var(--color-border)",
                      fontSize: "0.875rem",
                      backgroundColor: "var(--color-surface)",
                      color: "var(--color-text)",
                    }}
                  >
                    <option value="">{tl("-- None / General --")}</option>
                    {currentSections.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    placeholder={tl("No sections (configure in Settings)")}
                    value={formData.section || ""}
                    onChange={(e) => handleChange("section", e.target.value)}
                    style={{
                      width: "100%",
                      padding: "0.45rem 0.65rem",
                      borderRadius: "var(--radius-sm)",
                      border: "1px solid var(--color-border)",
                      fontSize: "0.8125rem",
                      backgroundColor: "var(--color-surface)",
                      color: "var(--color-text)",
                    }}
                  />
                )}
              </div>

              <Input
                label={tl("Admission Date")}
                type="date"
                value={formData.admission_date}
                onChange={(e) => handleChange("admission_date", e.target.value)}
                error={errors.admission_date}
                required
              />
            </div>
          )}
        </div>

        {/* Section 4: Fee Structure & Concessions */}
        <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem", backgroundColor: "var(--color-surface)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.875rem" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-primary)" }}>
              <DollarSign size={16} />
              <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>{tl("Fee Structure & Concessions")}</strong>
            </div>
            <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--color-primary)" }}>
              {tl("Net Payable:")} {formatCurrency(netPayable)}  {tl("/ month")} </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
            <Input
              label={tl("Monthly Tuition Fee (PKR)")}
              type="number"
              min={0}
              placeholder="5000"
              value={formData.monthly_fee}
              onChange={(e) => handleChange("monthly_fee", Number(e.target.value))}
              error={errors.monthly_fee}
              required
            />
            <Input
              label={tl("Concession / Discount (PKR)")}
              type="number"
              min={0}
              placeholder="0"
              value={formData.discount}
              onChange={(e) => handleChange("discount", Number(e.target.value))}
              error={errors.discount}
              helperText={formData.discount > 0 ? tlf("Savings: {0}", formatCurrency(formData.discount)) : undefined}
            />
          </div>
        </div>

        {customFields.length > 0 && (
          <div style={{ border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "1rem", backgroundColor: "var(--color-surface)" }}>
            <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
              {tl("School information")}</strong>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem", marginTop: "0.75rem" }}>
              {customFields.map((f) => {
                const val = customValues[f.field_key] || "";
                const set = (v: string) =>
                  setCustomValues((prev) => ({ ...prev, [f.field_key]: v }));
                const label = tl(String(f.label ?? ""));
                if (f.field_type === "select") {
                  return (
                    <label key={f.id} style={{ fontSize: "0.85rem", fontWeight: 600 }}>
                      {label}{f.is_required ? " *" : ""}
                      <select className="w-full" value={val}
                        onChange={(e) => set(e.target.value)}>
                        <option value="">{tl("Select")}</option>
                        {(f.options || []).map((o) => (
                          <option key={o} value={o}>{tl(String(o ?? ""))}</option>
                        ))}
                      </select>
                      {errors[`custom_${f.field_key}`] && (
                        <span style={{ color: "var(--color-error)", fontSize: "0.8rem" }}>
                          {errors[`custom_${f.field_key}`]}</span>)}
                    </label>
                  );
                }
                if (f.field_type === "boolean") {
                  return (
                    <label key={f.id} style={{ display: "flex", alignItems: "center", gap: "0.6rem", minHeight: 48, fontSize: "0.9rem", fontWeight: 600 }}>
                      <input type="checkbox" checked={val === "true"}
                        onChange={(e) => set(e.target.checked ? "true" : "false")} />
                      {label}{f.is_required ? " *" : ""}
                    </label>
                  );
                }
                return (
                  <Input key={f.id} label={label}
                    type={f.field_type === "number" ? "number"
                      : f.field_type === "date" ? "date" : "text"}
                    value={val}
                    onChange={(e) => set(e.target.value)}
                    error={errors[`custom_${f.field_key}`]}
                    required={f.is_required} />
                );
              })}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", paddingTop: "0.5rem" }}>
          <Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
            {tl("Cancel")} </Button>
          <Button type="submit" variant="primary" isLoading={isLoading} disabled={isLoading || (classesList.length === 0 && !isEditing)}>
            {isEditing ? tl("Save Changes") : tl("Enroll Student")}
          </Button>
        </div>

      </form>
    </Modal>
  );
};
