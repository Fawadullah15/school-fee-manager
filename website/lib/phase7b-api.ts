/**
 * Phase 7B: customization, website CMS, online admissions, enquiry CRM.
 * Own file (lib/api.ts is shared); same fetchFromApi/auth/school header.
 * Public helpers use plain fetch (no login) against the slug endpoints.
 */
import { currentPdfLang, fetchFromApi, fetchWithTimeout, getApiBaseUrl, getAuthToken } from "@/lib/api";

export interface ThemeSettings {
  primary_color: string; secondary_color: string; accent_color: string;
  background_color: string; text_color: string; font_family: string;
  logo_url?: string | null; dark_mode_default: boolean; school_id: number;
  tokens?: Record<string, string | number>;
}
export interface ReportLayout {
  layout: string; paper_size: string; orientation: string;
  show_logo: boolean; show_school_address: boolean; show_signature: boolean;
  header_text?: string | null; footer_text?: string | null;
  options: Record<string, unknown>; school_id: number;
}
export interface WebsiteProfile {
  is_published: boolean; tagline?: string | null; about_text?: string | null;
  contact_email?: string | null; contact_phone?: string | null;
  address?: string | null; admissions_open: boolean;
  admissions_note?: string | null; school_id: number;
  school_slug?: string | null;
}
export interface WebsiteSection {
  id: number; section_type: string; title: string;
  subtitle?: string | null; body?: string | null; image_url?: string | null;
  sort_order: number; is_published: boolean; school_id: number;
}
export interface CustomField {
  id: number; field_key: string; label: string; field_type: string;
  options: string[]; is_required: boolean; is_active: boolean;
  sort_order: number; help_text?: string | null; school_id: number;
}
export interface Admission {
  id: number; reference_code: string; child_first_name: string;
  child_last_name?: string; date_of_birth?: string | null;
  gender?: string | null; class_applying_for: string;
  previous_school?: string | null; guardian_name: string;
  guardian_phone: string; guardian_email?: string | null;
  address?: string | null; message?: string | null; status: string;
  review_note?: string | null; converted_student_id?: number | null;
  enquiry_id?: number | null; school_id: number; created_at?: string | null;
}
export interface Enquiry {
  id: number; parent_name: string; phone: string; email?: string | null;
  child_name?: string | null; class_interested?: string | null;
  source: string; stage: string; notes?: string | null;
  next_follow_up_date?: string | null; lost_reason?: string | null;
  converted_admission_id?: number | null; school_id: number;
  created_at?: string | null;
}
export interface FollowUp {
  id: number; enquiry_id: number; note: string;
  follow_up_date?: string | null; school_id: number;
  created_at?: string | null;
}

const json = (method: string, body: unknown) => ({
  method, body: JSON.stringify(body),
});

// Customization
export const getTheme = () => fetchFromApi<ThemeSettings>("/customization/theme");
export const updateTheme = (b: Partial<ThemeSettings>) =>
  fetchFromApi<ThemeSettings>("/customization/theme", json("PUT", b));
export const getReportLayout = () =>
  fetchFromApi<ReportLayout>("/customization/report-layout");
export const updateReportLayout = (b: Partial<ReportLayout>) =>
  fetchFromApi<ReportLayout>("/customization/report-layout", json("PUT", b));
export const getModules = () =>
  fetchFromApi<{ school_id: number; modules: Record<string, boolean> }>(
    "/customization/modules");
export const updateModules = (modules: Record<string, boolean>) =>
  fetchFromApi<{ school_id: number; modules: Record<string, boolean> }>(
    "/customization/modules", json("PUT", { modules }));
export const checkModule = (module: string) =>
  fetchFromApi<{ module: string; enabled: boolean }>(
    `/customization/modules/check/${encodeURIComponent(module)}`);
export const getCustomFields = () =>
  fetchFromApi<CustomField[]>("/customization/custom-fields");
export const createCustomField = (b: Partial<CustomField>) =>
  fetchFromApi<CustomField>("/customization/custom-fields", json("POST", b));
export const updateCustomField = (id: number, b: Partial<CustomField>) =>
  fetchFromApi<CustomField>(`/customization/custom-fields/${id}`, json("PATCH", b));
export const deleteCustomField = (id: number) =>
  fetchFromApi(`/customization/custom-fields/${id}`, { method: "DELETE" });
export const getStudentCustomValues = (studentId: number) =>
  fetchFromApi<{ values: Record<string, string | null>; fields: CustomField[] }>(
    `/customization/students/${studentId}/custom-values`);
export const setStudentCustomValues = (
  studentId: number, values: Record<string, unknown>) =>
  fetchFromApi(`/customization/students/${studentId}/custom-values`,
    json("PUT", { values }));

// Website CMS
export const getWebsiteProfile = () =>
  fetchFromApi<WebsiteProfile>("/website-cms/profile");
export const updateWebsiteProfile = (b: Partial<WebsiteProfile>) =>
  fetchFromApi<WebsiteProfile>("/website-cms/profile", json("PUT", b));
export const getSections = () =>
  fetchFromApi<WebsiteSection[]>("/website-cms/sections");
export const createSection = (b: Partial<WebsiteSection>) =>
  fetchFromApi<WebsiteSection>("/website-cms/sections", json("POST", b));
export const updateSection = (id: number, b: Partial<WebsiteSection>) =>
  fetchFromApi<WebsiteSection>(`/website-cms/sections/${id}`, json("PATCH", b));
export const deleteSection = (id: number) =>
  fetchFromApi(`/website-cms/sections/${id}`, { method: "DELETE" });

// Admissions (admin)
export const getAdmissions = (status?: string) =>
  fetchFromApi<Admission[]>(`/admissions${status ? `?status=${status}` : ""}`);
export const reviewAdmission = (id: number, status: string, review_note?: string) =>
  fetchFromApi<Admission>(`/admissions/${id}/review`,
    json("POST", { status, review_note }));
export const convertAdmission = (id: number, b: Record<string, unknown>) =>
  fetchFromApi<{ student_code: string; already_converted: boolean }>(
    `/admissions/${id}/convert`, json("POST", b));
export async function openAdmissionLetter(id: number) {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/admissions/${id}/letter.pdf?lang=${currentPdfLang()}`, {
    headers: { Authorization: `Bearer ${getAuthToken() || ""}` },
  });
  if (!res.ok) throw new Error("Letter is available after approval.");
  window.open(URL.createObjectURL(await res.blob()), "_blank");
}

// Enquiries
export const getEnquiries = (stage?: string) =>
  fetchFromApi<Enquiry[]>(`/enquiries${stage ? `?stage=${stage}` : ""}`);
export const getEnquiryPipeline = () =>
  fetchFromApi<{ total: number; stages: { stage: string; count: number }[] }>(
    "/enquiries/pipeline");
export const createEnquiry = (b: Partial<Enquiry>) =>
  fetchFromApi<Enquiry>("/enquiries", json("POST", b));
export const updateEnquiry = (id: number, b: Partial<Enquiry>) =>
  fetchFromApi<Enquiry>(`/enquiries/${id}`, json("PATCH", b));
export const deleteEnquiry = (id: number) =>
  fetchFromApi(`/enquiries/${id}`, { method: "DELETE" });
export const getFollowUps = (id: number) =>
  fetchFromApi<FollowUp[]>(`/enquiries/${id}/follow-ups`);
export const addFollowUp = (id: number, b: Record<string, unknown>) =>
  fetchFromApi<FollowUp>(`/enquiries/${id}/follow-ups`, json("POST", b));
export const convertEnquiry = (id: number) =>
  fetchFromApi<{ admission: Admission; already_converted: boolean }>(
    `/enquiries/${id}/convert`, json("POST", {}));

// Public (no login)
export async function getPublicSchoolBranding(slug: string) {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/public/schools/${encodeURIComponent(slug)}/branding`);
  if (!res.ok) throw new Error("School branding not found.");
  return res.json();
}
export async function getPublicSchoolPage(slug: string) {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/public/schools/${encodeURIComponent(slug)}`);
  if (!res.ok) throw new Error("School page not found or not published.");
  return res.json();
}
export async function submitPublicAdmission(
  slug: string, body: Record<string, unknown>) {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/public/schools/${encodeURIComponent(slug)}/admissions`,
    { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || "Could not submit. Please retry.");
  return data as { received: boolean; message: string;
                   reference_code: string | null };
}
