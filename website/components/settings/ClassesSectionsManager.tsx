"use client";

import React, { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  getSchoolClasses,
  createSchoolClass,
  updateSchoolClass,
  deleteSchoolClass,
  createSchoolSection,
  updateSchoolSection,
  deleteSchoolSection,
} from "@/lib/api";
import { SchoolClass, SchoolSection } from "@/types/academic";
import {
  Layers,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  FolderPlus,
  Users,
} from "lucide-react";
import { ClassPromotionSection } from "@/components/settings/ClassPromotionSection";
import { useLanguage } from "@/lib/i18n-context";

export function ClassesSectionsManager() {
  const { tl , tlf } = useLanguage();
  const { success, warning, error, info } = useToast();
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // New Class Form
  const [isAddingClass, setIsAddingClass] = useState(false);
  const [newClassName, setNewClassName] = useState("");
  const [newClassDesc, setNewClassDesc] = useState("");
  const [newClassOrder, setNewClassOrder] = useState<number>(0);

  // Editing Class Form
  const [editingClassId, setEditingClassId] = useState<number | null>(null);
  const [editClassName, setEditClassName] = useState("");
  const [editClassDesc, setEditClassDesc] = useState("");

  // Adding Section
  const [addingSectionClassId, setAddingSectionClassId] = useState<number | null>(null);
  const [newSectionName, setNewSectionName] = useState("");
  const [newSectionCapacity, setNewSectionCapacity] = useState<number>(40);

  // Editing Section
  const [editingSectionId, setEditingSectionId] = useState<number | null>(null);
  const [editSectionName, setEditSectionName] = useState("");

  useEffect(() => {
    loadClasses();
  }, []);

  const loadClasses = async () => {
    setIsLoading(true);
    try {
      const data = await getSchoolClasses();
      setClasses(data);
    } catch (err: any) {
      error(tl("Load Error"), err.message || tl("Failed to load classes and sections."));
    } finally {
      setIsLoading(false);
    }
  };

  // ── Class Handlers ──
  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) {
      warning(tl("Class Name Required"), tl("Please enter a class name."));
      return;
    }
    try {
      await createSchoolClass({
        name: newClassName.trim(),
        description: newClassDesc.trim() || undefined,
        display_order: newClassOrder,
      });
      success(tl("Class Created"), tlf("Class '{0}' added.", newClassName.trim()));
      setNewClassName("");
      setNewClassDesc("");
      setIsAddingClass(false);
      await loadClasses();
    } catch (err: any) {
      error(tl("Create Failed"), err.message || tl("Could not create class."));
    }
  };

  const handleUpdateClass = async (classId: number) => {
    if (!editClassName.trim()) {
      warning(tl("Name Required"), tl("Class name cannot be empty."));
      return;
    }
    try {
      await updateSchoolClass(classId, {
        name: editClassName.trim(),
        description: editClassDesc.trim() || undefined,
      });
      success(tl("Class Updated"), tl("Class details updated."));
      setEditingClassId(null);
      await loadClasses();
    } catch (err: any) {
      error(tl("Update Failed"), err.message || tl("Could not update class."));
    }
  };

  const handleDeleteClass = async (cls: SchoolClass) => {
    if (!window.confirm(tlf("Are you sure you want to delete class '{0}'?", cls.name))) return;
    try {
      await deleteSchoolClass(cls.id);
      info(tl("Class Deleted"), tlf("Class '{0}' removed.", cls.name));
      await loadClasses();
    } catch (err: any) {
      error(tl("Delete Blocked"), err.message || tl("Could not delete class."));
    }
  };

  // ── Section Handlers ──
  const handleCreateSection = async (classId: number) => {
    if (!newSectionName.trim()) {
      warning(tl("Section Name Required"), tl("Please enter a section name (e.g. Jasmine, Blue, A)."));
      return;
    }
    try {
      await createSchoolSection(classId, {
        name: newSectionName.trim(),
        capacity: newSectionCapacity || 40,
      });
      success(tl("Section Created"), tlf("Section '{0}' added.", newSectionName.trim()));
      setNewSectionName("");
      setAddingSectionClassId(null);
      await loadClasses();
    } catch (err: any) {
      error(tl("Section Failed"), err.message || tl("Could not create section."));
    }
  };

  const handleUpdateSection = async (secId: number) => {
    if (!editSectionName.trim()) return;
    try {
      await updateSchoolSection(secId, { name: editSectionName.trim() });
      success(tl("Section Updated"), tl("Section name updated."));
      setEditingSectionId(null);
      await loadClasses();
    } catch (err: any) {
      error(tl("Update Failed"), err.message || tl("Could not update section."));
    }
  };

  const handleDeleteSection = async (sec: SchoolSection) => {
    if (!window.confirm(tlf("Delete section '{0}'?", sec.name))) return;
    try {
      await deleteSchoolSection(sec.id);
      info(tl("Section Deleted"), tlf("Section '{0}' removed.", sec.name));
      await loadClasses();
    } catch (err: any) {
      error(tl("Delete Blocked"), err.message || tl("Could not delete section."));
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      {/* Header Action Bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: "var(--color-card)",
          padding: "1.25rem 1.5rem",
          borderRadius: "var(--radius-lg)",
          border: "1px solid var(--color-border)",
          boxShadow: "var(--shadow-sm)",
        }}
      >
        <div>
          <h3 style={{ fontSize: "1.05rem", fontWeight: 700, margin: 0, color: "var(--color-text)" }}>
            {tl("Academic Structure: Classes & Sections")} </h3>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", marginBottom: 0 }}>
            {tl("Define custom grades (e.g. Nursery, Class-8, O-Levels) and custom sections (e.g. Jasmine, Rose, Green, A).")} </p>
        </div>
        <Button
          variant="primary"
          size="md"
          icon={<Plus size={15} />}
          onClick={() => setIsAddingClass(true)}
        >
          {tl("Add Class")} </Button>
      </div>

      {/* Add Class Form Card */}
      {isAddingClass && (
        <form
          onSubmit={handleCreateClass}
          style={{
            background: "var(--color-surface)",
            padding: "1.25rem 1.5rem",
            borderRadius: "var(--radius-md)",
            border: "1.5px solid var(--color-primary)",
            display: "flex",
            flexDirection: "column",
            gap: "1rem",
          }}
        >
          <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "var(--color-primary)" }}>
            {tl("+ Define New School Class / Grade")} </div>
          <div style={{ display: "grid", gridTemplateColumns: "1.5fr 2fr 100px", gap: "1rem" }}>
            <Input
              label={tl("Class Name")}
              placeholder={tl("e.g. Grade 8, Class 10, Nursery")}
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              required
            />
            <Input
              label={tl("Description (Optional)")}
              placeholder={tl("e.g. Primary Section, Secondary Wing")}
              value={newClassDesc}
              onChange={(e) => setNewClassDesc(e.target.value)}
            />
            <Input
              label={tl("Order")}
              type="number"
              value={newClassOrder}
              onChange={(e) => setNewClassOrder(parseInt(e.target.value) || 0)}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
            <Button type="button" variant="outline" size="sm" onClick={() => setIsAddingClass(false)}>
              {tl("Cancel")} </Button>
            <Button type="submit" variant="primary" size="sm">
              {tl("Save Class")} </Button>
          </div>
        </form>
      )}

      {/* Classes List */}
      {isLoading ? (
        <div style={{ padding: "3rem", textAlign: "center", color: "var(--color-text-secondary)" }}>
          {tl("Loading classes and sections...")} </div>
      ) : classes.length === 0 ? (
        <div
          style={{
            padding: "3.5rem 2rem",
            textAlign: "center",
            background: "var(--color-card)",
            borderRadius: "var(--radius-lg)",
            border: "1px dashed var(--color-border)",
          }}
        >
          <Layers size={36} color="var(--color-text-muted)" style={{ margin: "0 auto 1rem" }} />
          <h4 style={{ fontSize: "1rem", fontWeight: 600, color: "var(--color-text)", margin: 0 }}>
            {tl("No classes have been configured yet")} </h4>
          <p style={{ fontSize: "0.8125rem", color: "var(--color-text-secondary)", marginTop: "0.35rem", marginBottom: "1.25rem" }}>
            {tl("Add your school's classes and sections so you can enroll students and assign fee structures.")} </p>
          <Button variant="primary" size="md" icon={<Plus size={15} />} onClick={() => setIsAddingClass(true)}>
            {tl("Add First Class")} </Button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          {classes.map((cls) => (
            <div
              key={cls.id}
              style={{
                background: "var(--color-card)",
                borderRadius: "var(--radius-lg)",
                border: "1px solid var(--color-border)",
                overflow: "hidden",
                boxShadow: "var(--shadow-xs)",
              }}
            >
              {/* Class Header Row */}
              <div
                style={{
                  padding: "1rem 1.25rem",
                  background: "var(--color-surface)",
                  borderBottom: "1px solid var(--color-border)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                {editingClassId === cls.id ? (
                  <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", flex: 1 }}>
                    <input
                      style={{
                        padding: "0.4rem 0.6rem",
                        borderRadius: "6px",
                        border: "1px solid var(--color-border)",
                        fontSize: "0.875rem",
                        fontWeight: 600,
                      }}
                      value={editClassName}
                      onChange={(e) => setEditClassName(e.target.value)}
                    />
                    <input
                      style={{
                        padding: "0.4rem 0.6rem",
                        borderRadius: "6px",
                        border: "1px solid var(--color-border)",
                        fontSize: "0.8125rem",
                        flex: 1,
                      }}
                      placeholder={tl("Description")}
                      value={editClassDesc}
                      onChange={(e) => setEditClassDesc(e.target.value)}
                    />
                    <Button size="sm" variant="primary" onClick={() => handleUpdateClass(cls.id)}>
                      {tl("Save")} </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditingClassId(null)}>
                      {tl("Cancel")} </Button>
                  </div>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                    <span
                      style={{
                        fontSize: "1rem",
                        fontWeight: 700,
                        color: "var(--color-text)",
                      }}
                    >
                      {cls.name}
                    </span>
                    {cls.description && (
                      <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                        • {cls.description}
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: "0.6875rem",
                        padding: "2px 8px",
                        borderRadius: "12px",
                        backgroundColor: "var(--color-secondary)",
                        color: "var(--color-primary)",
                        fontWeight: 600,
                      }}
                    >
                      {cls.sections.length}  {tl("Section")}{cls.sections.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                )}

                {editingClassId !== cls.id && (
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Plus size={13} />}
                      onClick={() => {
                        setAddingSectionClassId(cls.id);
                        setNewSectionName("");
                      }}
                    >
                      {tl("Add Section")} </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Edit2 size={13} />}
                      onClick={() => {
                        setEditingClassId(cls.id);
                        setEditClassName(cls.name);
                        setEditClassDesc(cls.description || "");
                      }}
                    >
                      {tl("Edit")} </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      icon={<Trash2 size={13} />}
                      onClick={() => handleDeleteClass(cls)}
                      style={{ color: "var(--color-error)", borderColor: "var(--color-error-border)" }}
                    >
                      {tl("Delete")} </Button>
                  </div>
                )}
              </div>

              {/* Sections Container */}
              <div style={{ padding: "1rem 1.25rem" }}>
                {addingSectionClassId === cls.id && (
                  <div
                    style={{
                      marginBottom: "1rem",
                      padding: "0.75rem 1rem",
                      background: "var(--color-surface)",
                      borderRadius: "8px",
                      border: "1px solid var(--color-primary)",
                      display: "flex",
                      gap: "0.75rem",
                      alignItems: "center",
                    }}
                  >
                    <input
                      placeholder={tl("Section Name (e.g. Jasmine, Blue, A)")}
                      value={newSectionName}
                      onChange={(e) => setNewSectionName(e.target.value)}
                      style={{
                        padding: "0.35rem 0.6rem",
                        borderRadius: "6px",
                        border: "1px solid var(--color-border)",
                        fontSize: "0.8125rem",
                        flex: 1,
                      }}
                    />
                    <div style={{ width: "90px" }}>
                      <Input
                        type="number"
                        placeholder={tl("Capacity")}
                        value={newSectionCapacity}
                        onChange={(e) => setNewSectionCapacity(parseInt(e.target.value) || 40)}
                        style={{ padding: "0.35rem 0.6rem", fontSize: "0.8125rem" }}
                      />
                    </div>
                    <Button size="sm" variant="primary" onClick={() => handleCreateSection(cls.id)}>
                      {tl("Save Section")} </Button>
                    <Button size="sm" variant="outline" onClick={() => setAddingSectionClassId(null)}>
                      {tl("Cancel")} </Button>
                  </div>
                )}

                {cls.sections.length === 0 ? (
                  <div style={{ fontSize: "0.78125rem", color: "var(--color-text-muted)", fontStyle: "italic" }}>
                    {tl("No sections configured for this class yet. (Click \"+ Add Section\" above)")} </div>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem" }}>
                    {cls.sections.map((sec) => (
                      <div
                        key={sec.id}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "0.5rem",
                          padding: "0.35rem 0.75rem",
                          borderRadius: "6px",
                          backgroundColor: "var(--color-surface)",
                          border: "1px solid var(--color-border)",
                          fontSize: "0.8125rem",
                        }}
                      >
                        {editingSectionId === sec.id ? (
                          <div style={{ display: "flex", gap: "0.35rem", alignItems: "center" }}>
                            <input
                              value={editSectionName}
                              onChange={(e) => setEditSectionName(e.target.value)}
                              style={{
                                padding: "2px 6px",
                                borderRadius: "4px",
                                border: "1px solid var(--color-border)",
                                fontSize: "0.75rem",
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => handleUpdateSection(sec.id)}
                              style={{ background: "none", border: "none", color: "var(--color-primary)", cursor: "pointer" }}
                            >
                              ✓
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingSectionId(null)}
                              style={{ background: "none", border: "none", color: "var(--color-text-muted)", cursor: "pointer" }}
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <>
                            <span style={{ fontWeight: 600, color: "var(--color-text)" }}>{sec.name}</span>
                            <span style={{ fontSize: "0.6875rem", color: "var(--color-text-muted)" }}>{tl("(Cap:")}{' '}{sec.capacity})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSectionId(sec.id);
                                setEditSectionName(sec.name);
                              }}
                              title={tl("Edit Section Name")}
                              style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-secondary)" }}
                            >
                              <Edit2 size={11} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSection(sec)}
                              title={tl("Delete Section")}
                              style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-error)" }}
                            >
                              <Trash2 size={11} />
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Manual Class Promotion Section */}
      <ClassPromotionSection />
    </div>
  );
}
