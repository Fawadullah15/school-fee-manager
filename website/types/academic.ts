export interface SchoolSection {
  id: number;
  class_id: number;
  name: string;
  capacity: number;
  display_order: number;
  is_active: boolean;
}

export interface SchoolClass {
  id: number;
  name: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
  sections: SchoolSection[];
}

export interface SchoolClassCreatePayload {
  name: string;
  description?: string;
  display_order?: number;
  is_active?: boolean;
}

export interface SchoolClassUpdatePayload {
  name?: string;
  description?: string;
  display_order?: number;
  is_active?: boolean;
}

export interface SchoolSectionCreatePayload {
  name: string;
  capacity?: number;
  display_order?: number;
  is_active?: boolean;
}

export interface SchoolSectionUpdatePayload {
  name?: string;
  capacity?: number;
  display_order?: number;
  is_active?: boolean;
}

export interface FactoryResetPayload {
  admin_pin: string;
  confirmation_phrase: string;
}

export interface AcademicYear {
  id: number;
  name: string;
  start_date?: string | null;
  end_date?: string | null;
  is_current: boolean;
  is_active: boolean;
  description?: string | null;
  created_at?: string;
  updated_at?: string;
  student_count?: number;
}

export interface AcademicYearCreatePayload {
  name: string;
  start_date?: string | null;
  end_date?: string | null;
  is_current?: boolean;
  is_active?: boolean;
  description?: string | null;
}

export interface AcademicYearUpdatePayload {
  name?: string;
  start_date?: string | null;
  end_date?: string | null;
  is_current?: boolean;
  is_active?: boolean;
  description?: string | null;
}

export interface StudentEnrollmentHistoryItem {
  enrollment_id: number;
  academic_year_id: number;
  academic_year_name: string;
  is_current_year: boolean;
  class_name: string;
  section?: string | null;
  status: string;
  promotion_date?: string | null;
  promoted_to_class?: string | null;
}

export interface EnrolledStudentItem {
  id: number;
  student_id: string;
  full_name: string;
  father_name: string;
  guardian_phone: string;
  class_name: string;
  section?: string | null;
  enrollment_status: string;
  is_already_promoted: boolean;
  target_enrollment_class?: string | null;
}

export interface ClassPromotionPayload {
  source_academic_year_id?: number;
  source_class: string;
  source_section?: string;
  target_academic_year_id?: number;
  target_class: string;
  target_section?: string;
  student_ids: number[];
  action?: "promote" | "repeat";
}

export interface ClassPromotionResponse {
  success: boolean;
  promoted_count: number;
  already_promoted_count?: number;
  message: string;
  promoted_student_ids: number[];
  target_academic_year_name?: string | null;
  target_class: string;
  target_section?: string | null;
}

