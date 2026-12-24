export type FeeType = "Recurring" | "One-Time" | "Optional";
export type ConcessionType = "Fixed Amount" | "Percentage";

export interface FeeHead {
  id: number;
  name: string;
  description?: string | null;
  fee_type: FeeType;
  default_amount: number;
  formatted_default_amount: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FeeHeadFormData {
  name: string;
  description?: string;
  fee_type: FeeType;
  default_amount: number;
  is_active: boolean;
}

export interface FeeStructureItem {
  id: number;
  fee_head_id: number;
  fee_head_name: string;
  fee_type: FeeType;
  amount: number;
  formatted_amount: string;
}

export interface FeeStructureItemFormData {
  fee_head_id: number;
  amount: number;
}

export interface FeeStructure {
  id: number;
  class_name: string;
  name: string;
  effective_from: string;
  effective_to?: string | null;
  is_active: boolean;
  remarks?: string | null;
  items: FeeStructureItem[];
  total_recurring_amount: number;
  formatted_total_recurring: string;
  total_structure_amount: number;
  formatted_total_structure: string;
  created_at: string;
  updated_at: string;
}

export interface FeeStructureFormData {
  class_name: string;
  name: string;
  effective_from: string;
  effective_to?: string;
  is_active: boolean;
  remarks?: string;
  items: FeeStructureItemFormData[];
}

export interface StudentConcession {
  id: number;
  student_id: number;
  fee_head_id: number;
  concession_type: ConcessionType;
  value: number;
  formatted_value: string;
  effective_from: string;
  effective_to?: string | null;
  reason?: string | null;
  is_active: boolean;
  student_name: string;
  student_id_code: string;
  student_class: string;
  fee_head_name: string;
  created_at: string;
  updated_at: string;
}

export interface StudentConcessionFormData {
  student_id: number;
  fee_head_id: number;
  concession_type: ConcessionType;
  value: number;
  effective_from: string;
  effective_to?: string;
  reason?: string;
  is_active: boolean;
}
