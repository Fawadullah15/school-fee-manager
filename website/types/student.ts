export type StudentStatus = "Active" | "Left" | "Graduated";

export interface Student {
  id: number;
  student_id: string;
  first_name: string;
  last_name?: string | null;
  full_name: string;
  father_name: string;
  guardian_phone: string;
  emergency_contact?: string | null;
  class_name: string;
  section?: string | null;
  admission_date: string;
  monthly_fee: number;
  discount: number;
  net_fee: number;
  formatted_monthly_fee: string;
  formatted_discount: string;
  formatted_net_fee: string;
  /** Current status: Active, Left, or Graduated */
  status: StudentStatus;
  /** Optional archival detail: 'Graduated' or 'Left' */
  archive_reason?: "Graduated" | "Left" | "LeftSchool" | null;
  /** ISO datetime string of when the student graduated or left */
  archived_at?: string | null;
  gender?: string | null;
  date_of_birth?: string | null;
  address?: string | null;
  roll_number?: string | null;
  remarks?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentFormData {
  student_id: string;
  first_name: string;
  last_name?: string;
  father_name: string;
  guardian_phone: string;
  emergency_contact?: string;
  class_name: string;
  section?: string;
  admission_date: string;
  monthly_fee: number;
  discount: number;
  /** Status for student: 'Active', 'Left', or 'Graduated' */
  status: StudentStatus;
  gender?: string;
  date_of_birth?: string;
  address?: string;
  roll_number?: string;
  remarks?: string;
}

export interface StudentListResponse {
  items: Student[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  active_count: number;
  left_count?: number;
  graduated_count?: number;
  archived_count?: number;
  total_historical_count?: number;
}


export interface StudentFilterParams {
  search?: string;
  class_name?: string;
  /** Active | Left | Graduated | Archived (category) | All */
  status?: string;
  page?: number;
  page_size?: number;
}

