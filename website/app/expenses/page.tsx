"use client";

import React, { useState, useEffect, useCallback } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/lib/auth-context";
import { useDebouncedValue } from "@/lib/useDebouncedValue";
import {
  getExpenses,
  getExpenseCategories,
  getAcademicYears,
  createExpense,
  updateExpense,
  deleteExpense,
  createExpenseCategory,
  updateExpenseCategory,
  deleteExpenseCategory,
} from "@/lib/api";
import {
  Expense,
  ExpenseCategory,
  ExpenseCreatePayload,
  ExpenseUpdatePayload,
  ExpenseCategoryCreatePayload,
  ExpenseCategoryUpdatePayload,
} from "@/types/expense";
import { AcademicYear } from "@/types/academic";
import { ExpenseSummaryCards } from "@/components/expenses/ExpenseSummaryCards";
import { ExpenseFilterBar, DatePreset } from "@/components/expenses/ExpenseFilterBar";
import { ExpenseTable } from "@/components/expenses/ExpenseTable";
import { ExpenseFormModal } from "@/components/expenses/ExpenseFormModal";
import { ExpenseCategoryManagerModal } from "@/components/expenses/ExpenseCategoryManagerModal";
import { ExpenseDetailModal } from "@/components/expenses/ExpenseDetailModal";
import { Receipt, Plus, Tag, Download, Printer } from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/formatters";
import { useLanguage } from "@/lib/i18n-context";

export default function ExpensesPage() {
  const { tl } = useLanguage();
  const { isViewer } = useAuth();
  const { success, error, warning } = useToast();

  // Data states
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [academicYears, setAcademicYears] = useState<AcademicYear[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Financial totals from API response
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [thisMonthExpenses, setThisMonthExpenses] = useState(0);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [netRevenue, setNetRevenue] = useState(0);

  // Filter states
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [categoryId, setCategoryId] = useState("all");
  const [paymentMethod, setPaymentMethod] = useState("All");
  const [academicYearId, setAcademicYearId] = useState("all");
  const [datePreset, setDatePreset] = useState<DatePreset>("this_month");
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");

  // Modal states
  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);

  // Calculate start and end date based on datePreset
  const getDateRange = useCallback((): { start?: string; end?: string } => {
    const today = new Date();
    if (datePreset === "all") {
      return {};
    }
    if (datePreset === "today") {
      const d = today.toISOString().split("T")[0];
      return { start: d, end: d };
    }
    if (datePreset === "this_month") {
      const y = today.getFullYear();
      const m = String(today.getMonth() + 1).padStart(2, "0");
      const lastDay = new Date(y, today.getMonth() + 1, 0).getDate();
      return { start: `${y}-${m}-01`, end: `${y}-${m}-${String(lastDay).padStart(2, "0")}` };
    }
    if (datePreset === "last_month") {
      const prevMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const y = prevMonth.getFullYear();
      const m = String(prevMonth.getMonth() + 1).padStart(2, "0");
      const lastDay = new Date(y, prevMonth.getMonth() + 1, 0).getDate();
      return { start: `${y}-${m}-01`, end: `${y}-${m}-${String(lastDay).padStart(2, "0")}` };
    }
    if (datePreset === "this_year") {
      const y = today.getFullYear();
      return { start: `${y}-01-01`, end: `${y}-12-31` };
    }
    if (datePreset === "custom") {
      return {
        start: customStartDate || undefined,
        end: customEndDate || undefined,
      };
    }
    return {};
  }, [datePreset, customStartDate, customEndDate]);

  // Load Categories & Academic Years
  const loadMetadata = useCallback(async () => {
    try {
      const [cats, years] = await Promise.all([
        getExpenseCategories(),
        getAcademicYears(),
      ]);
      setCategories(cats);
      setAcademicYears(years);
    } catch (err: any) {
      console.error(tl("Failed to load expense metadata:"), err);
    }
  }, []);

  // Load Expenses with filters
  const loadExpenses = useCallback(async () => {
    setIsLoading(true);
    try {
      const { start, end } = getDateRange();
      const res = await getExpenses({
        search: debouncedSearch.trim() || undefined,
        category_id: categoryId !== "all" ? Number(categoryId) : undefined,
        payment_method: paymentMethod !== "All" ? paymentMethod : undefined,
        academic_year_id: academicYearId !== "all" ? Number(academicYearId) : undefined,
        start_date: start,
        end_date: end,
        page,
        page_size: pageSize,
      });

      setExpenses(res.items);
      setTotalCount(res.total);
      setTotalPages(res.total_pages);
      setTotalExpenses(res.total_amount);
      setThisMonthExpenses(res.this_month_total);
      setTotalRevenue(res.total_revenue);
      setNetRevenue(res.net_revenue);
    } catch (err: any) {
      console.error(tl("Failed to load expenses:"), err);
      error(tl("Failed to Load Expenses"), err.message || tl("Could not retrieve expense records."));
    } finally {
      setIsLoading(false);
    }
  }, [debouncedSearch, categoryId, paymentMethod, academicYearId, getDateRange, page, pageSize, error]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  // Handlers for Add/Edit Expense
  const handleOpenAddModal = () => {
    setEditingExpense(null);
    setIsFormModalOpen(true);
  };

  const handleOpenEditModal = (expense: Expense) => {
    setEditingExpense(expense);
    setIsFormModalOpen(true);
  };

  const handleSaveExpense = async (data: ExpenseCreatePayload | ExpenseUpdatePayload) => {
    try {
      if (editingExpense) {
        await updateExpense(editingExpense.id, data as ExpenseUpdatePayload);
        success(tl("Expense Updated"), tl("Expense record has been updated successfully."));
      } else {
        await createExpense(data as ExpenseCreatePayload);
        success(tl("Expense Recorded"), tl("New expense entry has been saved."));
      }
      await loadExpenses();
      await loadMetadata();
    } catch (err: any) {
      error(tl("Save Failed"), err.message || tl("Failed to save expense record."));
      throw err;
    }
  };

  const handleDeleteExpense = async (id: number) => {
    try {
      await deleteExpense(id);
      success(tl("Expense Deleted"), tl("Expense record has been deleted."));
      await loadExpenses();
      await loadMetadata();
    } catch (err: any) {
      error(tl("Delete Failed"), err.message || tl("Failed to delete expense."));
      throw err;
    }
  };

  // Category Manager Handlers
  const handleCreateCategory = async (data: ExpenseCategoryCreatePayload) => {
    await createExpenseCategory(data);
    await loadMetadata();
  };

  const handleUpdateCategory = async (id: number, data: ExpenseCategoryUpdatePayload) => {
    await updateExpenseCategory(id, data);
    await loadMetadata();
    await loadExpenses();
  };

  const handleDeleteCategory = async (id: number) => {
    await deleteExpenseCategory(id);
    await loadMetadata();
  };

  // Reset Filters
  const handleResetFilters = () => {
    setSearch("");
    setCategoryId("all");
    setPaymentMethod("All");
    setAcademicYearId("all");
    setDatePreset("this_month");
    setCustomStartDate("");
    setCustomEndDate("");
    setPage(1);
  };

  // Print / Export CSV
  const handleExportCSV = () => {
    if (expenses.length === 0) {
      warning(tl("No Data to Export"), tl("No expenses currently available to export."));
      return;
    }

    const headers = ["ID", "Date", "Title", "Category", "Amount", "Payment Method", "Vendor", "Ref Number", "Academic Year", "Description"];
    const rows = expenses.map((e) => [
      e.id,
      e.expense_date,
      `"${(e.title || "").replace(/"/g, '""')}"`,
      `"${(e.category_name || "").replace(/"/g, '""')}"`,
      e.amount,
      `"${(e.payment_method || "").replace(/"/g, '""')}"`,
      `"${(e.vendor || "").replace(/"/g, '""')}"`,
      `"${(e.reference_number || "").replace(/"/g, '""')}"`,
      `"${(e.academic_year_name || "").replace(/"/g, '""')}"`,
      `"${(e.description || "").replace(/"/g, '""')}"`,
    ]);

    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `School_Expenses_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <AppShell>
      <div style={{ display: "flex", flexDirection: "column", gap: "1.25rem", paddingBottom: "2rem" }}>
        
        {/* Header Banner */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "1rem",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
              <Receipt size={22} color="var(--color-primary)" />
              <h1 style={{ fontSize: "1.5rem", fontWeight: 800, margin: 0, color: "var(--color-text)" }}>
                {tl("School Expenses")} </h1>
            </div>
            <p style={{ fontSize: "0.875rem", color: "var(--color-text-secondary)", marginTop: "0.25rem", marginBottom: 0 }}>
              {tl("Record, categorize, and track all institutional non-student expenses, vendor bills, and operational costs.")} </p>
          </div>

          {/* Action Buttons */}
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
            <Button
              variant="outline"
              size="sm"
              icon={<Download size={14} />}
              onClick={handleExportCSV}
            >
              {tl("Export CSV")} </Button>

            <Button
              variant="outline"
              size="sm"
              icon={<Printer size={14} />}
              onClick={handlePrint}
            >
              {tl("Print")} </Button>

            {!isViewer && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  icon={<Tag size={14} />}
                  onClick={() => setIsCategoryModalOpen(true)}
                >
                  {tl("Manage Categories")} </Button>

                <Button
                  variant="primary"
                  size="sm"
                  icon={<Plus size={15} />}
                  onClick={handleOpenAddModal}
                >
                  {tl("+ Add Expense")} </Button>
              </>
            )}
          </div>
        </div>

        {/* 1. KPI Financial Summary Cards */}
        <ExpenseSummaryCards
          totalExpenses={totalExpenses}
          thisMonthExpenses={thisMonthExpenses}
          totalRevenue={totalRevenue}
          netRevenue={netRevenue}
          filteredCount={totalCount}
        />

        {/* 2. Filter Bar */}
        <ExpenseFilterBar
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          categoryId={categoryId}
          onCategoryChange={(val) => {
            setCategoryId(val);
            setPage(1);
          }}
          paymentMethod={paymentMethod}
          onPaymentMethodChange={(val) => {
            setPaymentMethod(val);
            setPage(1);
          }}
          academicYearId={academicYearId}
          onAcademicYearChange={(val) => {
            setAcademicYearId(val);
            setPage(1);
          }}
          datePreset={datePreset}
          onDatePresetChange={(preset) => {
            setDatePreset(preset);
            setPage(1);
          }}
          customStartDate={customStartDate}
          onCustomStartDateChange={(val) => {
            setCustomStartDate(val);
            setPage(1);
          }}
          customEndDate={customEndDate}
          onCustomEndDateChange={(val) => {
            setCustomEndDate(val);
            setPage(1);
          }}
          categories={categories}
          academicYears={academicYears}
          onReset={handleResetFilters}
        />

        {/* 3. Expense Records Table */}
        <ExpenseTable
          expenses={expenses}
          isLoading={isLoading}
          totalCount={totalCount}
          page={page}
          pageSize={pageSize}
          totalPages={totalPages}
          onPageChange={setPage}
          onView={(exp) => setViewingExpense(exp)}
          onEdit={handleOpenEditModal}
          onDelete={handleDeleteExpense}
          canManage={!isViewer}
        />

        {/* Modal: Add / Edit Expense */}
        <ExpenseFormModal
          isOpen={isFormModalOpen}
          onClose={() => setIsFormModalOpen(false)}
          onSubmit={handleSaveExpense}
          initialExpense={editingExpense}
          categories={categories.filter((c) => c.is_active)}
          academicYears={academicYears}
          onOpenCategoryManager={() => {
            setIsFormModalOpen(false);
            setIsCategoryModalOpen(true);
          }}
        />

        {/* Modal: Category Manager */}
        <ExpenseCategoryManagerModal
          isOpen={isCategoryModalOpen}
          onClose={() => setIsCategoryModalOpen(false)}
          categories={categories}
          onCreateCategory={handleCreateCategory}
          onUpdateCategory={handleUpdateCategory}
          onDeleteCategory={handleDeleteCategory}
        />

        {/* Modal: View Expense Details */}
        <ExpenseDetailModal
          isOpen={Boolean(viewingExpense)}
          expense={viewingExpense}
          onClose={() => setViewingExpense(null)}
          onEdit={(exp) => {
            setViewingExpense(null);
            handleOpenEditModal(exp);
          }}
          canManage={!isViewer}
        />
      </div>
    </AppShell>
  );
}
