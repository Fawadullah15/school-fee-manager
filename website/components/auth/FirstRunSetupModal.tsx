"use client";

import React, { useState, useEffect } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useAuth } from "@/lib/auth-context";
import { useToast } from "@/components/ui/Toast";
import {
  updateSchoolProfile,
  getSchoolProfile,
  createSchoolClass,
  createSchoolSection,
} from "@/lib/api";
import {
  School,
  Layers,
  ShieldCheck,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Plus,
  Trash2,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n-context";

interface FirstRunSetupModalProps {
  isOpen: boolean;
}

interface DraftClass {
  name: string;
  sections: string[];
}

export function FirstRunSetupModal({ isOpen }: FirstRunSetupModalProps) {
  const { tl } = useLanguage();
  const { bootstrap } = useAuth();
  const { success, warning, error } = useToast();

  // Wizard Steps:
  // 1 = School Profile
  // 2 = Classes & Sections
  // 3 = Administrator Account & Finalization
  const [step, setStep] = useState<number>(1);

  // Step 1: School Profile
  const [schoolName, setSchoolName] = useState("");
  const [shortName, setShortName] = useState("");

  // Step 2: Classes & Sections
  const [draftClasses, setDraftClasses] = useState<DraftClass[]>([
    { name: "Grade 1", sections: ["A", "B"] },
    { name: "Grade 2", sections: ["A", "B"] },
  ]);
  const [newClassName, setNewClassName] = useState("");
  const [newSectionName, setNewSectionName] = useState("");
  const [activeClassIndex, setActiveClassIndex] = useState<number>(0);

  // Step 3: Administrator Account
  const [adminName, setAdminName] = useState("");
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");


  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (isOpen) {
      getSchoolProfile()
        .then((profile) => {
          if (profile.school_name && profile.school_name !== "School Name") {
            setSchoolName(profile.school_name);
          }
          if (profile.short_name) {
            setShortName(profile.short_name);
          }
        })
        .catch(() => {
          // Defaults
        });
    }
  }, [isOpen]);

  // ── Step 1 Handler: Save School Name ──
  const handleNextStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolName.trim()) {
      warning(tl("School Name Required"), tl("Please enter the official name of your institution."));
      return;
    }
    setStep(2);
  };


  // ── Step 2 Handlers: Manage Classes & Sections ──
  const handleAddDraftClass = () => {
    if (!newClassName.trim()) {
      warning(tl("Name Required"), tl("Please enter a class name (e.g. Grade 8, Nursery, Class 10)."));
      return;
    }
    if (draftClasses.some((c) => c.name.toLowerCase() === newClassName.trim().toLowerCase())) {
      warning(tl("Duplicate Class"), tl("This class is already in the list."));
      return;
    }
    setDraftClasses((prev) => [...prev, { name: newClassName.trim(), sections: [] }]);
    setActiveClassIndex(draftClasses.length);
    setNewClassName("");
  };

  const handleRemoveDraftClass = (index: number) => {
    setDraftClasses((prev) => prev.filter((_, i) => i !== index));
    if (activeClassIndex >= draftClasses.length - 1) {
      setActiveClassIndex(Math.max(0, draftClasses.length - 2));
    }
  };

  const handleAddDraftSection = () => {
    if (!newSectionName.trim()) return;
    if (activeClassIndex < 0 || activeClassIndex >= draftClasses.length) return;

    const currentClass = draftClasses[activeClassIndex];
    if (currentClass.sections.some((s) => s.toLowerCase() === newSectionName.trim().toLowerCase())) {
      warning(tl("Duplicate Section"), tl("This section already exists in this class."));
      return;
    }

    setDraftClasses((prev) => {
      const copy = [...prev];
      copy[activeClassIndex].sections.push(newSectionName.trim());
      return copy;
    });
    setNewSectionName("");
  };

  const handleRemoveDraftSection = (classIdx: number, sectionIdx: number) => {
    setDraftClasses((prev) => {
      const copy = [...prev];
      copy[classIdx].sections.splice(sectionIdx, 1);
      return copy;
    });
  };

  // ── Step 3 Handler: Finalize Full Setup ──
  const handleFinalizeSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminName.trim() || !username.trim() || !pin.trim()) {
      warning(tl("Incomplete Form"), tl("Please fill in all administrator credentials."));
      return;
    }
    if (pin.length < 4) {
      warning(tl("Invalid PIN"), tl("PIN must be at least 4 digits."));
      return;
    }
    if (pin !== confirmPin) {
      error(tl("PIN Mismatch"), tl("PIN and Confirmation PIN do not match."));
      return;
    }

    setIsLoading(true);
    try {
      // 1. Bootstrap Administrator Account first (creates user and stores auth session token)
      await bootstrap({
        name: adminName.trim(),
        username: username.trim().toLowerCase(),
        pin: pin.trim(),
        confirm_pin: confirmPin.trim(),
      });

      // 2. Save School Profile using the new authenticated admin session
      try {
        await updateSchoolProfile({
          school_name: schoolName.trim(),
          short_name: shortName.trim() || undefined,
        });
      } catch (profErr) {
        console.warn("School profile update notice during setup:", profErr);
      }

      // 3. Create Classes and Sections in Database
      for (let i = 0; i < draftClasses.length; i++) {
        const cls = draftClasses[i];
        try {
          const createdCls = await createSchoolClass({
            name: cls.name,
            display_order: i + 1,
          });
          for (let j = 0; j < cls.sections.length; j++) {
            await createSchoolSection(createdCls.id, {
              name: cls.sections[j],
              display_order: j + 1,
            });
          }
        } catch (clsErr) {
          console.warn(`Class ${cls.name} creation notice:`, clsErr);
        }
      }

      success(tl("Setup Complete"), tl("Welcome to your configured School Fee Management System!"));
    } catch (err: any) {
      error(tl("Setup Failed"), err.message || tl("Failed to finalize initial school setup."));
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {}}
      title={tl("Initial School Setup Wizard")}
      maxWidth="620px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        
        {/* Progress Step Indicator */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: "0.5rem",
            paddingBottom: "0.75rem",
            borderBottom: "1px solid var(--color-border)",
          }}
        >
          <div style={{ textAlign: "center", fontSize: "0.75rem", fontWeight: 700, color: step >= 1 ? "var(--color-primary)" : "var(--color-text-muted)" }}>{tl("1. School Identity")}</div>
          <div style={{ textAlign: "center", fontSize: "0.75rem", fontWeight: 700, color: step >= 2 ? "var(--color-primary)" : "var(--color-text-muted)" }}>{tl("2. Classes & Sections")}</div>
          <div style={{ textAlign: "center", fontSize: "0.75rem", fontWeight: 700, color: step >= 3 ? "var(--color-primary)" : "var(--color-text-muted)" }}>{tl("3. Admin Account")}</div>
        </div>

        {/* ── STEP 1: School Identity ── */}
        {step === 1 && (
          <form onSubmit={handleNextStep1} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div
              style={{
                padding: "0.875rem 1rem",
                backgroundColor: "var(--color-secondary)",
                borderRadius: "8px",
                border: "1px solid var(--color-border)",
                display: "flex",
                alignItems: "flex-start",
                gap: "0.75rem",
              }}
            >
              <School size={20} color="var(--color-primary)" style={{ marginTop: "2px", flexShrink: 0 }} />
              <div style={{ fontSize: "0.8125rem", color: "var(--color-text)", lineHeight: 1.4 }}>
                <strong>{tl("Institutional Profile:")}</strong>{' '}{tl("Enter your institution's official name to personalize fee vouchers, invoices, and the system header.")}</div>
            </div>

            <Input
              label={tl("Official School Name")}
              placeholder={tl("e.g. Al-Noor Academy, The Educators School, Army Public School")}
              value={schoolName}
              onChange={(e) => setSchoolName(e.target.value)}
              required
            />

            <Input
              label={tl("Short Name / Campus Abbreviation (Optional)")}
              placeholder={tl("e.g. ANA-Main, TES-G8")}
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
            />

            <div style={{ display: "flex", justifyContent: "flex-end", paddingTop: "0.5rem" }}>
              <Button type="submit" variant="primary" size="md" icon={<ArrowRight size={15} />}>
                {tl("Continue to Classes")} </Button>
            </div>
          </form>
        )}


        {/* ── STEP 2: Classes & Sections ── */}
        {step === 2 && (
          <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div
              style={{
                padding: "0.875rem 1rem",
                backgroundColor: "var(--color-secondary)",
                borderRadius: "8px",
                border: "1px solid var(--color-border)",
                display: "flex",
                alignItems: "flex-start",
                gap: "0.75rem",
              }}
            >
              <Layers size={20} color="var(--color-primary)" style={{ marginTop: "2px", flexShrink: 0 }} />
              <div style={{ fontSize: "0.8125rem", color: "var(--color-text)", lineHeight: 1.4 }}>
                <strong>{tl("Configure Academic Structure:")}</strong>{' '}{tl("Add your school's grades (e.g.")}{' '}<em>{tl("Nursery, Grade 8, Class 10")}</em>{tl(") and sections (e.g.")}{' '}<em>{tl("Jasmine, Blue, A")}</em>{tl("). You can also edit these later in Settings.")}</div>
            </div>

            {/* Class Creator Input Row */}
            <div style={{ display: "flex", gap: "0.5rem" }}>
              <input
                placeholder={tl("Class Name (e.g. Grade 8, Nursery, Class 10)")}
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                style={{
                  flex: 1,
                  padding: "0.45rem 0.75rem",
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  fontSize: "0.875rem",
                }}
              />
              <Button type="button" variant="primary" size="sm" icon={<Plus size={14} />} onClick={handleAddDraftClass}>
                {tl("Add Class")} </Button>
            </div>

            {/* Classes & Sections Manager Box */}
            <div
              style={{
                border: "1px solid var(--color-border)",
                borderRadius: "var(--radius-md)",
                overflow: "hidden",
                maxHeight: "220px",
                overflowY: "auto",
              }}
            >
              {draftClasses.length === 0 ? (
                <div style={{ padding: "1.5rem", textAlign: "center", color: "var(--color-text-muted)", fontSize: "0.8125rem" }}>{tl("No classes defined yet. Add at least one class above.")}</div>
              ) : (
                draftClasses.map((cls, cIdx) => (
                  <div
                    key={cls.name}
                    style={{
                      padding: "0.75rem 1rem",
                      borderBottom: cIdx !== draftClasses.length - 1 ? "1px solid var(--color-border)" : "none",
                      backgroundColor: activeClassIndex === cIdx ? "var(--color-surface)" : "#FFFFFF",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.5rem" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.875rem", color: "var(--color-text)" }}>
                        {cls.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftClass(cIdx)}
                        style={{ background: "none", border: "none", color: "var(--color-error)", cursor: "pointer" }}
                        title={tl("Remove Class")}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>

                    {/* Sections under this class */}
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", alignItems: "center" }}>
                      {cls.sections.map((sec, sIdx) => (
                        <span
                          key={sec}
                          style={{
                            padding: "2px 8px",
                            backgroundColor: "var(--color-secondary)",
                            borderRadius: "4px",
                            fontSize: "0.75rem",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.35rem",
                          }}
                        >
                          {tl(String(sec ?? ""))}
                          <button
                            type="button"
                            onClick={() => handleRemoveDraftSection(cIdx, sIdx)}
                            style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-muted)", fontSize: "0.7rem" }}
                          >
                            ✕
                          </button>
                        </span>
                      ))}

                      {/* Add section inline */}
                      {activeClassIndex === cIdx && (
                        <div style={{ display: "inline-flex", gap: "0.25rem" }}>
                          <input
                            placeholder={tl("+ Section (e.g. Jasmine)")}
                            value={newSectionName}
                            onChange={(e) => setNewSectionName(e.target.value)}
                            style={{
                              padding: "2px 6px",
                              borderRadius: "4px",
                              border: "1px solid var(--color-border)",
                              fontSize: "0.75rem",
                              width: "120px",
                            }}
                          />
                          <button
                            type="button"
                            onClick={handleAddDraftSection}
                            style={{
                              padding: "2px 6px",
                              backgroundColor: "var(--color-primary)",
                              color: "#FFFFFF",
                              border: "none",
                              borderRadius: "4px",
                              fontSize: "0.75rem",
                              cursor: "pointer",
                            }}
                          >
                            +
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Navigation Buttons */}
            <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "0.5rem" }}>
              <Button type="button" variant="outline" size="md" icon={<ArrowLeft size={15} />} onClick={() => setStep(1)}>
                {tl("Back")} </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                icon={<ArrowRight size={15} />}
                disabled={draftClasses.length === 0}
                onClick={() => setStep(3)}
              >
                {tl("Continue to Admin Setup")} </Button>
            </div>
          </div>
        )}

        {/* ── STEP 3: Administrator Account ── */}
        {step === 3 && (
          <form onSubmit={handleFinalizeSetup} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <div
              style={{
                padding: "0.875rem 1rem",
                backgroundColor: "var(--color-secondary)",
                borderRadius: "8px",
                border: "1px solid var(--color-border)",
                display: "flex",
                alignItems: "flex-start",
                gap: "0.75rem",
              }}
            >
              <ShieldCheck size={20} color="var(--color-primary)" style={{ marginTop: "2px", flexShrink: 0 }} />
              <div style={{ fontSize: "0.8125rem", color: "var(--color-text)", lineHeight: 1.4 }}>
                <strong>{tl("Create Administrator Account:")}</strong>{' '}{tl("Set up your login username and numeric PIN. You will use this account to access Settings, manage fees, and create staff users.")}</div>
            </div>


            <Input
              label={tl("Administrator Full Name")}
              placeholder={tl("e.g. Principal / Administrator")}
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              required
              autoComplete="off"
              data-lpignore="true"
            />

            <Input
              label={tl("Administrator Username")}
              placeholder={tl("Enter admin username")}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="off"
              data-lpignore="true"
            />

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.75rem" }}>
              <Input
                label={tl("Numeric PIN")}
                type="password"
                placeholder="••••"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                required
                autoComplete="new-password"
                data-lpignore="true"
              />
              <Input
                label={tl("Confirm PIN")}
                type="password"
                placeholder="••••"
                maxLength={8}
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
                required
                autoComplete="new-password"
                data-lpignore="true"
              />
            </div>

            <p style={{ fontSize: "0.75rem", color: "var(--color-text-muted)", margin: 0 }}>
              {tl("Minimum 4 digits (numeric only).")} </p>

            <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "0.75rem" }}>
              <Button type="button" variant="outline" size="md" icon={<ArrowLeft size={15} />} onClick={() => setStep(2)}>
                {tl("Back")} </Button>

              <Button
                type="submit"
                variant="primary"
                size="md"
                isLoading={isLoading}
                icon={<CheckCircle2 size={15} />}
              >
                {tl("Complete Setup & Launch Dashboard")} </Button>
            </div>
          </form>
        )}

      </div>
    </Modal>
  );
}
