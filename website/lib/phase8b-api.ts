/** Phase 8B API client: academic setup, student records, curriculum,
 * departments/job letters, date sheet, bank challan, reminders, Excel
 * exports, owner reports. */
import { currentPdfLang, fetchBlobFromApi, fetchFromApi } from "@/lib/api";

export type Rec = Record<string, any>;
const qs = (p?: Rec) => {
  const q = new URLSearchParams();
  Object.entries(p || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") q.append(k, String(v));
  });
  return q.toString() ? `?${q}` : "";
};
const post = (u: string, b: Rec = {}) =>
  fetchFromApi<Rec>(u, { method: "POST", body: JSON.stringify(b) });
const put = (u: string, b: Rec) =>
  fetchFromApi<Rec>(u, { method: "PUT", body: JSON.stringify(b) });
const del = (u: string) => fetchFromApi<Rec>(u, { method: "DELETE" });

/** Open an authenticated HTML/PDF endpoint (print pages, job letter) in a tab. */
export async function openBlob(endpoint: string) {
  const blob = await fetchBlobFromApi(endpoint);
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Download an authenticated file endpoint (Excel exports). */
export async function downloadBlob(endpoint: string, filename: string) {
  const blob = await fetchBlobFromApi(endpoint);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// Academic sessions / holidays / calendar
export const getSessions = () => fetchFromApi<Rec[]>("/academic-setup/sessions");
export const createSession = (b: Rec) => post("/academic-setup/sessions", b);
export const setCurrentSession = (id: number) =>
  post(`/academic-setup/sessions/${id}/set-current`);
export const deleteSession = (id: number) => del(`/academic-setup/sessions/${id}`);
export const getHolidays = (p?: Rec) =>
  fetchFromApi<Rec[]>(`/academic-setup/holidays${qs(p)}`);
export const createHoliday = (b: Rec) => post("/academic-setup/holidays", b);
export const deleteHoliday = (id: number) => del(`/academic-setup/holidays/${id}`);
export const getCalendar = (p: Rec) =>
  fetchFromApi<Rec>(`/academic-setup/calendar${qs(p)}`);

// Student categories / groups / documents
export const getCategories = () => fetchFromApi<Rec[]>("/student-records/categories");
export const createCategory = (b: Rec) => post("/student-records/categories", b);
export const deleteCategory = (id: number) => del(`/student-records/categories/${id}`);
export const getCategoryMembers = (id: number) =>
  fetchFromApi<Rec[]>(`/student-records/categories/${id}/members`);
export const addCategoryMembers = (id: number, studentIds: number[]) =>
  post(`/student-records/categories/${id}/members`, { student_ids: studentIds });
export const getGroups = () => fetchFromApi<Rec[]>("/student-records/groups");
export const createGroup = (b: Rec) => post("/student-records/groups", b);
export const deleteGroup = (id: number) => del(`/student-records/groups/${id}`);
export const getGroupMembers = (id: number) =>
  fetchFromApi<Rec[]>(`/student-records/groups/${id}/members`);
export const addGroupMembers = (id: number, studentIds: number[]) =>
  post(`/student-records/groups/${id}/members`, { student_ids: studentIds });
export const getDocuments = (p?: Rec) =>
  fetchFromApi<Rec[]>(`/student-records/documents${qs(p)}`);
export const createDocument = (b: Rec) => post("/student-records/documents", b);
export const deleteDocument = (id: number) => del(`/student-records/documents/${id}`);

// Chapters / topics
export const getChapters = (p?: Rec) =>
  fetchFromApi<Rec[]>(`/curriculum/chapters${qs(p)}`);
export const createChapter = (b: Rec) => post("/curriculum/chapters", b);
export const getChapter = (id: number) => fetchFromApi<Rec>(`/curriculum/chapters/${id}`);
export const deleteChapter = (id: number) => del(`/curriculum/chapters/${id}`);
export const createTopic = (chapterId: number, b: Rec) =>
  post(`/curriculum/chapters/${chapterId}/topics`, b);
export const updateTopic = (id: number, b: Rec) => put(`/curriculum/topics/${id}`, b);

// Departments / job letters
export const getDepartments = () => fetchFromApi<Rec[]>("/departments");
export const createDepartment = (b: Rec) => post("/departments", b);
export const deleteDepartment = (id: number) => del(`/departments/${id}`);
export const getJobLetters = () => fetchFromApi<Rec[]>("/departments/job-letters");
export const createJobLetter = (b: Rec) => post("/departments/job-letters", b);
export const openJobLetterPdf = (id: number) =>
  openBlob(`/departments/job-letters/${id}/pdf?lang=${currentPdfLang()}`);

// Date sheet
export const getDateSheet = (p?: Rec) => fetchFromApi<Rec[]>(`/date-sheet${qs(p)}`);
export const createDateSheetEntry = (b: Rec) => post("/date-sheet", b);
export const deleteDateSheetEntry = (id: number) => del(`/date-sheet/${id}`);
export const openDateSheetPrint = (p?: Rec) => openBlob(`/date-sheet/print${qs({ lang: currentPdfLang(), ...p })}`);

// Bank challan
export const getChallanSettings = () => fetchFromApi<Rec>("/challan/settings");
export const putChallanSettings = (b: Rec) => put("/challan/settings", b);
export const getChallan = (feeId: number) => fetchFromApi<Rec>(`/challan/${feeId}`);
export const openChallanPrint = (feeId: number) => openBlob(`/challan/${feeId}/print?lang=${currentPdfLang()}`);

// Reminders
export const getReminderRules = () => fetchFromApi<Rec[]>("/reminders/rules");
export const createReminderRule = (b: Rec) => post("/reminders/rules", b);
export const updateReminderRule = (id: number, b: Rec) => put(`/reminders/rules/${id}`, b);
export const deleteReminderRule = (id: number) => del(`/reminders/rules/${id}`);
export const seedReminderRules = () => post("/reminders/rules/seed-defaults");
export const getRemindersDue = (p?: Rec) => fetchFromApi<Rec>(`/reminders/due${qs(p)}`);
export const markReminderSent = (b: Rec) => post("/reminders/mark-sent", b);
export const getReminderLog = (p?: Rec) => fetchFromApi<Rec[]>(`/reminders/log${qs(p)}`);

// Excel exports (real .xlsx)
export const exportStudentsXlsx = (p?: Rec) =>
  downloadBlob(`/exports/students.xlsx${qs(p)}`, "students.xlsx");
export const exportFeesXlsx = (p?: Rec) =>
  downloadBlob(`/exports/fees.xlsx${qs(p)}`, "fees.xlsx");
export const exportPaymentsXlsx = (p?: Rec) =>
  downloadBlob(`/exports/payments.xlsx${qs(p)}`, "payments.xlsx");

// Owner reports
export const getOwnerSummary = (p?: Rec) =>
  fetchFromApi<Rec>(`/owner-reports/summary${qs(p)}`);
export const getOwnerTrend = (months = 12) =>
  fetchFromApi<Rec>(`/owner-reports/monthly-trend${qs({ months })}`);
export const getClassCollection = (p?: Rec) =>
  fetchFromApi<Rec>(`/owner-reports/class-collection${qs(p)}`);
