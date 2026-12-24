import { StudentFormData } from "./student";

export interface StudentSiblingItem {
  id: number;
  student_id: string;
  first_name: string;
  last_name?: string;
  full_name: string;
  father_name: string;
  guardian_phone: string;
  class_name: string;
  section?: string | null;
  status: string;
  monthly_fee: number;
  discount: number;
  net_fee: number;
  sibling_concession_type: string; // 'None' | 'Fixed Amount' | 'Percentage'
  sibling_concession_value: number;
  sibling_count: number;
  formatted_monthly_fee: string;
  formatted_discount: string;
  formatted_net_fee: string;
  formatted_concession: string;
}

export interface StudentWithSiblings {
  student: StudentSiblingItem;
  siblings: StudentSiblingItem[];
}

export interface LinkSiblingPayload {
  student_id_1: number;
  student_id_2: number;
}

export interface UnlinkSiblingPayload {
  student_id_1: number;
  student_id_2: number;
}

export interface EnrollSiblingPayload {
  anchor_student_id: number;
  student_data: StudentFormData;
}

export interface SiblingConcessionPayload {
  student_id: number;
  concession_type: "None" | "Fixed Amount" | "Percentage";
  concession_value: number;
}
