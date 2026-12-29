"use client";

import React, { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { useToast } from "@/components/ui/Toast";
import { ExpenseCategory, ExpenseCategoryCreatePayload, ExpenseCategoryUpdatePayload } from "@/types/expense";
import { Layers, Plus, Edit2, Trash2, Check, X, Tag } from "lucide-react";
import { sanitizeText } from "@/lib/formatters";
import { useLanguage } from "@/lib/i18n-context";

interface ExpenseCategoryManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: ExpenseCategory[];
  onCreateCategory: (data: ExpenseCategoryCreatePayload) => Promise<void>;
  onUpdateCategory: (id: number, data: ExpenseCategoryUpdatePayload) => Promise<void>;
  onDeleteCategory: (id: number) => Promise<void>;
}

export const ExpenseCategoryManagerModal: React.FC<ExpenseCategoryManagerModalProps> = ({
  isOpen,
  onClose,
  categories,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
}) => {
  const { tl , tlf } = useLanguage();
  const { warning, success, error } = useToast();

  // Create new category form state
  const [newCatName, setNewCatName] = useState("");
  const [newCatDesc, setNewCatDesc] = useState("");
  const [isCreating, setIsCreating] = useState(false);

  // Edit category state
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete confirmation
  const [deletingCat, setDeletingCat] = useState<ExpenseCategory | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) {
      warning(tl("Name Required"), tl("Please enter a category name."));
      return;
    }

    setIsCreating(true);
    try {
      await onCreateCategory({
        name: newCatName.trim(),
        description: newCatDesc.trim() || undefined,
        is_active: true,
      });
      setNewCatName("");
      setNewCatDesc("");
      success(tl("Category Created"), tl("New expense category added successfully."));
    } catch (err: any) {
      error(tl("Creation Failed"), err.message || tl("Failed to create expense category."));
    } finally {
      setIsCreating(false);
    }
  };

  const handleStartEdit = (cat: ExpenseCategory) => {
    setEditingCatId(cat.id);
    setEditName(cat.name);
    setEditDesc(cat.description || "");
  };

  const handleCancelEdit = () => {
    setEditingCatId(null);
    setEditName("");
    setEditDesc("");
  };

  const handleSaveEdit = async (id: number) => {
    if (!editName.trim()) {
      warning(tl("Name Required"), tl("Category name cannot be empty."));
      return;
    }

    setIsSavingEdit(true);
    try {
      await onUpdateCategory(id, {
        name: editName.trim(),
        description: editDesc.trim() || undefined,
      });
      setEditingCatId(null);
      success(tl("Category Updated"), tl("Category updated successfully."));
    } catch (err: any) {
      error(tl("Update Failed"), err.message || tl("Failed to update category."));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleActive = async (cat: ExpenseCategory) => {
    try {
      await onUpdateCategory(cat.id, {
        is_active: !cat.is_active,
      });
      success(tl("Status Updated"), tlf("Category '{0}' {1}.", cat.name, !cat.is_active ? "activated" : "deactivated"));
    } catch (err: any) {
      error(tl("Update Failed"), err.message || tl("Failed to toggle category status."));
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deletingCat) return;
    setIsDeleting(true);
    try {
      await onDeleteCategory(deletingCat.id);
      setDeletingCat(null);
      success(tl("Category Deleted"), tl("Category deleted successfully."));
    } catch (err: any) {
      error(tl("Delete Blocked"), err.message || tl("Failed to delete category."));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <Tag size={18} color="var(--color-primary)" />
          <span>{tl("Manage Expense Categories (")}{categories.length})</span>
        </div>
      }
      maxWidth="640px"
    >
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem" }}>
        {/* Create Form */}
        <form
          onSubmit={handleCreate}
          style={{
            padding: "0.85rem 1rem",
            backgroundColor: "var(--color-background-subtle, #F8FAFC)",
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--color-border)",
            display: "flex",
            flexDirection: "column",
            gap: "0.65rem",
          }}
        >
          <div style={{ fontSize: "0.8125rem", fontWeight: 700, color: "var(--color-text)" }}>
            {tl("Add New Expense Category")} </div>
          <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.5fr auto", gap: "0.5rem", alignItems: "center" }}>
            <Input
              type="text"
              placeholder={tl("Category name (e.g. Lab Supplies)")}
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              required
            />
            <Input
              type="text"
              placeholder={tl("Description (Optional)")}
              value={newCatDesc}
              onChange={(e) => setNewCatDesc(e.target.value)}
            />
            <Button
              type="submit"
              variant="primary"
              size="sm"
              icon={<Plus size={14} />}
              isLoading={isCreating}
            >
              {tl("Add")} </Button>
          </div>
        </form>

        {/* List of Categories */}
        <div
          style={{
            maxHeight: "340px",
            overflowY: "auto",
            borderRadius: "var(--radius-sm)",
            border: "1px solid var(--color-border)",
            backgroundColor: "#FFFFFF",
          }}
        >
          {categories.length === 0 ? (
            <div style={{ textAlign: "center", padding: "2rem", color: "var(--color-text-muted)", fontSize: "0.875rem" }}>
              {tl("No categories configured yet.")} </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column" }}>
              {categories.map((cat) => {
                const isEditing = editingCatId === cat.id;
                return (
                  <div
                    key={cat.id}
                    style={{
                      padding: "0.65rem 0.85rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      borderBottom: "1px solid var(--color-border)",
                      backgroundColor: cat.is_active ? "#FFFFFF" : "var(--color-surface)",
                      opacity: cat.is_active ? 1 : 0.65,
                    }}
                  >
                    {isEditing ? (
                      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flex: 1, marginRight: "0.5rem" }}>
                        <Input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          style={{ flex: 1 }}
                        />
                        <Input
                          type="text"
                          value={editDesc}
                          placeholder={tl("Description")}
                          onChange={(e) => setEditDesc(e.target.value)}
                          style={{ flex: 1.5 }}
                        />
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          icon={<Check size={14} />}
                          isLoading={isSavingEdit}
                          onClick={() => handleSaveEdit(cat.id)}
                        >
                          {tl("Save")} </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          icon={<X size={14} />}
                          onClick={handleCancelEdit}
                        >
                          {tl("Cancel")} </Button>
                      </div>
                    ) : (
                      <>
                        <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                            <strong style={{ fontSize: "0.875rem", color: "var(--color-text)" }}>
                              {sanitizeText(cat.name)}
                            </strong>
                            {!cat.is_active && <Badge variant="neutral">{tl("Disabled")}</Badge>}
                            {cat.expense_count !== undefined && cat.expense_count > 0 && (
                              <span style={{ fontSize: "0.7rem", color: "var(--color-text-muted)" }}>
                                ({cat.expense_count}{' '}{tl("expenses •")}{' '}{cat.formatted_total_amount})
                              </span>
                            )}
                          </div>
                          {cat.description && (
                            <span style={{ fontSize: "0.75rem", color: "var(--color-text-secondary)" }}>
                              {sanitizeText(cat.description)}
                            </span>
                          )}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(cat)}
                            style={{
                              fontSize: "0.7rem",
                              padding: "0.2rem 0.45rem",
                              borderRadius: "var(--radius-xs)",
                              border: "1px solid var(--color-border)",
                              background: "#FFFFFF",
                              color: cat.is_active ? "var(--color-text-secondary)" : "var(--color-success)",
                              cursor: "pointer",
                            }}
                          >
                            {cat.is_active ? tl("Deactivate") : tl("Activate")}
                          </button>

                          <button
                            type="button"
                            onClick={() => handleStartEdit(cat)}
                            style={{
                              padding: "0.3rem",
                              borderRadius: "var(--radius-xs)",
                              border: "none",
                              background: "transparent",
                              color: "var(--color-primary)",
                              cursor: "pointer",
                            }}
                            title={tl("Edit Category")}
                          >
                            <Edit2 size={14} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingCat(cat)}
                            style={{
                              padding: "0.3rem",
                              borderRadius: "var(--radius-xs)",
                              border: "none",
                              background: "transparent",
                              color: "var(--color-danger)",
                              cursor: "pointer",
                            }}
                            title={tl("Delete Category")}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Button variant="outline" size="sm" onClick={onClose}>
            {tl("Close")} </Button>
        </div>
      </div>

      {/* Confirmation Dialog before Delete Category */}
      <ConfirmationDialog
        isOpen={Boolean(deletingCat)}
        onClose={() => setDeletingCat(null)}
        onConfirm={handleDeleteConfirm}
        title={tl("Delete Expense Category")}
        message={tlf("Are you sure you want to delete category '{0}'? Note: Categories with existing recorded expenses cannot be deleted.", deletingCat?.name)}
        confirmLabel={tl("Yes, Delete Category")}
        cancelLabel={tl("Cancel")}
        variant="danger"
        isLoading={isDeleting}
      />
    </Modal>
  );
};
