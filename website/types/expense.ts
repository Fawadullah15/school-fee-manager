export interface ExpenseCategory {
  id: number;
  name: string;
  description?: string | null;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
  expense_count?: number;
  total_amount?: number;
  formatted_total_amount?: string;
}

export interface ExpenseCategoryCreatePayload {
  name: string;
  description?: string;
  is_active?: boolean;
}

export interface ExpenseCategoryUpdatePayload {
  name?: string;
  description?: string;
  is_active?: boolean;
}

export interface Expense {
  id: number;
  title: string;
  category_id: number;
  category_name: string;
  amount: number;
  formatted_amount: string;
  expense_date: string;
  payment_method: string;
  vendor?: string | null;
  reference_number?: string | null;
  description?: string | null;
  academic_year_id?: number | null;
  academic_year_name?: string | null;
  created_by_name?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface ExpenseCreatePayload {
  title: string;
  category_id: number;
  amount: number;
  expense_date: string;
  payment_method: string;
  vendor?: string;
  reference_number?: string;
  description?: string;
  academic_year_id?: number;
}

export interface ExpenseUpdatePayload {
  title?: string;
  category_id?: number;
  amount?: number;
  expense_date?: string;
  payment_method?: string;
  vendor?: string;
  reference_number?: string;
  description?: string;
  academic_year_id?: number;
}

export interface ExpenseListResponse {
  items: Expense[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  total_amount: number;
  formatted_total_amount: string;
  this_month_total: number;
  formatted_this_month_total: string;
  this_year_total: number;
  formatted_this_year_total: string;
  total_revenue: number;
  formatted_total_revenue: string;
  net_revenue: number;
  formatted_net_revenue: string;
}

export interface CategoryBreakdownItem {
  category_id: number;
  category_name: string;
  expense_count: number;
  total_amount: number;
  formatted_total_amount: string;
  percentage: number;
}

export interface ExpenseSummaryResponse {
  total_expenses: number;
  formatted_total_expenses: string;
  this_month_expenses: number;
  formatted_this_month_expenses: string;
  this_year_expenses: number;
  formatted_this_year_expenses: string;
  total_revenue: number;
  formatted_total_revenue: string;
  net_revenue: number;
  formatted_net_revenue: string;
  category_breakdown: CategoryBreakdownItem[];
}
