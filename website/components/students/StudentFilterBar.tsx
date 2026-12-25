"use client";

import React from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth-context";
import { useLanguage } from "@/lib/i18n-context";
import { Search, UserPlus, X } from "lucide-react";

export interface StudentFilterBarProps {
  search: string;
  onSearchChange: (value: string) => void;
  selectedClass: string;
  onClassChange: (value: string) => void;
  availableClasses: string[];
  onAddStudent: () => void;
}

export const StudentFilterBar: React.FC<StudentFilterBarProps> = ({
  search,
  onSearchChange,
  selectedClass,
  onClassChange,
  availableClasses,
  onAddStudent,
}) => {
  const { canManageStudents } = useAuth();
  const { t } = useLanguage();

  return (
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
      {/* Search & Filters */}
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "0.75rem", flex: "1 1 280px", minWidth: 0 }}>

        {/* Search Bar */}
        <div style={{ minWidth: 0, flex: "1 1 220px" }}>
          <Input
            placeholder={t("searchStudentsPlaceholder")}
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            leftIcon={<Search size={16} />}
            rightIcon={
              search ? (
                <button
                  type="button"
                  onClick={() => onSearchChange("")}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "var(--color-text-muted)", display: "flex" }}
                >
                  <X size={14} />
                </button>
              ) : undefined
            }
          />
        </div>

        {/* Class Filter */}
        <div style={{ flex: "1 1 150px", maxWidth: "220px", minWidth: 0 }}>
          <Select
            value={selectedClass}
            onChange={(e) => onClassChange(e.target.value)}
            options={[
              { value: "All", label: t("allClasses") },
              ...availableClasses.map((c) => ({ value: c, label: c })),
            ]}
          />
        </div>

      </div>

      {/* Add Student Primary Action (Hidden for Viewer) */}
      {canManageStudents && (
        <Button
          variant="primary"
          size="md"
          icon={<UserPlus size={16} />}
          onClick={onAddStudent}
          style={{ flexShrink: 0 }}
        >
          + {t("addStudent")}
        </Button>
      )}

    </div>
  );
};


