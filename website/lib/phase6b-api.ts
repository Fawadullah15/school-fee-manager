/**
 * Phase 6B API client: study material, staff attendance, QR attendance,
 * exam reports (seat plan / exam attendance / tabulation / merit list).
 *
 * Kept in its own file (lib/api.ts is shared): it reuses the existing
 * fetchFromApi / fetchBlobFromApi wrappers, so auth token, X-School-Id
 * school switcher and error handling behave exactly like the rest of
 * the app. Backend: desktop app/backend/app/api/v1/endpoints/phase6b.py
 */
import { fetchBlobFromApi, fetchFromApi } from "@/lib/api";

export type Phase6BRecord = Record<string, any>;

function qs(params?: Phase6BRecord): string {
  const search = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.append(key, String(value));
    }
  });
  const suffix = search.toString();
  return suffix ? `?${suffix}` : "";
}

function post<T>(endpoint: string, payload: Phase6BRecord): Promise<T> {
  return fetchFromApi<T>(endpoint, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

// --- Study material / syllabus ---------------------------------------------

export async function getStudyMaterial(
  params?: Phase6BRecord
): Promise<Phase6BRecord[]> {
  return fetchFromApi<Phase6BRecord[]>(`/study-material${qs(params)}`);
}

export async function createStudyMaterial(
  payload: Phase6BRecord
): Promise<Phase6BRecord> {
  return post<Phase6BRecord>("/study-material", payload);
}

export async function updateStudyMaterial(
  id: number,
  payload: Phase6BRecord
): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(`/study-material/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function deleteStudyMaterial(
  id: number
): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(`/study-material/${id}`, {
    method: "DELETE",
  });
}

// --- Staff attendance --------------------------------------------------------

export async function getStaffAttendanceDay(
  attendanceDate: string
): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(
    `/staff-attendance/day${qs({ attendance_date: attendanceDate })}`
  );
}

export async function markStaffAttendance(
  payload: Phase6BRecord
): Promise<Phase6BRecord> {
  return post<Phase6BRecord>("/staff-attendance/mark", payload);
}

export async function getStaffAttendanceMonthly(
  month: string
): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(
    `/staff-attendance/monthly-summary${qs({ month })}`
  );
}

// --- QR attendance -----------------------------------------------------------

export async function generateQrCodes(
  className: string,
  section?: string
): Promise<Phase6BRecord> {
  return post<Phase6BRecord>("/qr-attendance/codes/generate", {
    class_name: className,
    section: section || null,
  });
}

export async function getQrCodes(
  className: string,
  section?: string
): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(
    `/qr-attendance/codes${qs({ class_name: className, section })}`
  );
}

export async function rotateQrCode(
  studentId: number
): Promise<Phase6BRecord> {
  return post<Phase6BRecord>(`/qr-attendance/codes/${studentId}/rotate`, {});
}

export async function scanQrCode(
  code: string,
  attendanceDate?: string
): Promise<Phase6BRecord> {
  return post<Phase6BRecord>("/qr-attendance/scan", {
    code,
    attendance_date: attendanceDate || null,
  });
}

/** Fetches one student's printable QR SVG with auth (caller revokes URL). */
export async function fetchStudentQrObjectUrl(
  studentId: number
): Promise<string> {
  const blob = await fetchBlobFromApi(
    `/qr-attendance/students/${studentId}/qr.svg`
  );
  return URL.createObjectURL(blob);
}

// --- Exam reports ------------------------------------------------------------

export async function createSeatPlan(
  payload: Phase6BRecord
): Promise<Phase6BRecord> {
  return post<Phase6BRecord>("/exam-reports/seat-plans", payload);
}

export async function getSeatPlans(
  params?: Phase6BRecord
): Promise<Phase6BRecord[]> {
  return fetchFromApi<Phase6BRecord[]>(`/exam-reports/seat-plans${qs(params)}`);
}

export async function getSeatPlan(id: number): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(`/exam-reports/seat-plans/${id}`);
}

export async function deleteSeatPlan(id: number): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(`/exam-reports/seat-plans/${id}`, {
    method: "DELETE",
  });
}

export async function getExamAttendance(
  params: Phase6BRecord
): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(
    `/exam-reports/exam-attendance${qs(params)}`
  );
}

export async function markExamAttendance(
  payload: Phase6BRecord
): Promise<Phase6BRecord> {
  return post<Phase6BRecord>("/exam-reports/exam-attendance/mark", payload);
}

export async function getTabulation(
  examTermId: number,
  className: string,
  section?: string
): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(
    `/exam-reports/tabulation${qs({
      exam_term_id: examTermId,
      class_name: className,
      section,
    })}`
  );
}

export async function getMeritList(
  examTermId: number,
  className: string,
  section?: string,
  limit = 10,
  passOnly = false
): Promise<Phase6BRecord> {
  return fetchFromApi<Phase6BRecord>(
    `/exam-reports/merit-list${qs({
      exam_term_id: examTermId,
      class_name: className,
      section,
      limit,
      pass_only: passOnly,
    })}`
  );
}
