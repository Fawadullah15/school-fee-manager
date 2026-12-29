/**
 * Phase 6A: Certificates + ID cards + Admit cards API helpers.
 *
 * Kept in its own file (lib/api.ts is shared); uses the same
 * fetchFromApi wrapper, auth token and school-switcher header as the
 * rest of the app. PDF/HTML print endpoints are fetched as blobs with
 * the auth header and opened in a new tab.
 */
import { currentPdfLang, fetchFromApi, fetchWithTimeout, getApiBaseUrl, getAuthToken } from "@/lib/api";

export type CertificateType =
  | "character" | "bonafide" | "leaving" | "merit" | "custom";

export interface CertificateTemplate {
  id: number;
  cert_type: CertificateType;
  name: string;
  title: string;
  body: string;
  signatory_name?: string | null;
  signatory_title?: string | null;
  is_active: boolean;
  is_default: boolean;
  school_id: number;
}

export interface IssuedCertificate {
  id: number;
  template_id?: number | null;
  student_id: number;
  student_name: string;
  student_code: string;
  class_name: string;
  section?: string | null;
  cert_type: CertificateType;
  serial_number: string;
  title: string;
  rendered_body: string;
  purpose?: string | null;
  extra: Record<string, string>;
  issue_date: string;
  status: "Issued" | "Revoked";
  signatory_name?: string | null;
  signatory_title?: string | null;
  revoked_reason?: string | null;
  school_id: number;
  created_at?: string | null;
}

export interface CertificateVerifyResult {
  found: boolean;
  valid: boolean;
  serial_number: string;
  status?: string | null;
  cert_type?: string | null;
  title?: string | null;
  student_name?: string | null;
  student_code?: string | null;
  class_name?: string | null;
  issue_date?: string | null;
  school_name?: string | null;
}

export interface IdCard {
  id: number;
  person_type: "student" | "staff";
  student_id?: number | null;
  staff_id?: number | null;
  name: string;
  detail_line: string;
  code: string;
  father_name?: string | null;
  phone?: string | null;
  card_number: string;
  photo_url?: string | null;
  blood_group?: string | null;
  emergency_contact?: string | null;
  valid_from?: string | null;
  valid_until?: string | null;
  qr_payload?: string | null;
  status: "Active" | "Revoked" | "Lost";
  school_id: number;
}

export interface AdmitCard {
  id: number;
  exam_term_id: number;
  exam_term_name: string;
  student_id: number;
  student_name: string;
  student_code: string;
  father_name?: string | null;
  class_name: string;
  section?: string | null;
  roll_number: string;
  room?: string | null;
  seat_number?: string | null;
  photo_url?: string | null;
  qr_payload?: string | null;
  subjects: string[];
  status: string;
  school_id: number;
}

export interface StaffMemberRecord {
  id: number;
  name: string;
  designation: string;
  phone?: string | null;
  is_active: boolean;
  [key: string]: any;
}

function qs(params: Record<string, any>): string {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== "") {
      search.append(key, String(value));
    }
  });
  const text = search.toString();
  return text ? `?${text}` : "";
}

/** Authenticated binary fetch (PDF / HTML print sheets). */
async function fetchBlob(endpoint: string, options?: RequestInit): Promise<Blob> {
  const token = getAuthToken();
  const headers: Record<string, string> = token
    ? { Authorization: `Bearer ${token}` }
    : {};
  try {
    const schoolId = window.localStorage.getItem("sfm_school_id");
    if (schoolId) headers["X-School-Id"] = schoolId;
  } catch { /* storage unavailable */ }
  if (options?.body) headers["Content-Type"] = "application/json";
  const res = await fetchWithTimeout(`${getApiBaseUrl()}${endpoint}`, {
    ...options,
    headers: { ...headers, ...(options?.headers as Record<string, string>) },
    cache: "no-store",
  });
  if (!res.ok) {
    let message = "That file could not be loaded. Please try again.";
    try {
      const data = await res.json();
      if (typeof data?.detail === "string" && data.detail.length <= 300) {
        message = data.detail;
      }
    } catch { /* keep fallback */ }
    throw new Error(message);
  }
  return res.blob();
}

/** Open a printable PDF/HTML endpoint in a new browser tab. */
export async function openPrintFile(
  endpoint: string, options?: RequestInit,
): Promise<void> {
  const blob = await fetchBlob(endpoint, options);
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// --- Certificates ----------------------------------------------------------

export async function getCertificatePlaceholders(): Promise<
  { placeholder: string; description: string }[]
> {
  return fetchFromApi("/certificates/placeholders");
}

export async function getCertificateTemplates(
  certType?: string,
): Promise<CertificateTemplate[]> {
  return fetchFromApi(`/certificates/templates${qs({ cert_type: certType })}`);
}

export async function createCertificateTemplate(
  payload: Record<string, any>,
): Promise<CertificateTemplate> {
  return fetchFromApi("/certificates/templates", {
    method: "POST", body: JSON.stringify(payload),
  });
}

export async function updateCertificateTemplate(
  id: number, payload: Record<string, any>,
): Promise<CertificateTemplate> {
  return fetchFromApi(`/certificates/templates/${id}`, {
    method: "PUT", body: JSON.stringify(payload),
  });
}

export async function deleteCertificateTemplate(id: number): Promise<any> {
  return fetchFromApi(`/certificates/templates/${id}`, { method: "DELETE" });
}

export async function issueCertificate(
  payload: Record<string, any>,
): Promise<IssuedCertificate> {
  return fetchFromApi("/certificates/issue", {
    method: "POST", body: JSON.stringify(payload),
  });
}

export async function getIssuedCertificates(
  params: Record<string, any> = {},
): Promise<IssuedCertificate[]> {
  return fetchFromApi(`/certificates${qs(params)}`);
}

export async function revokeCertificate(
  id: number, reason?: string,
): Promise<IssuedCertificate> {
  return fetchFromApi(`/certificates/${id}/revoke`, {
    method: "POST", body: JSON.stringify({ reason: reason || null }),
  });
}

export async function verifyCertificate(
  serial: string,
): Promise<CertificateVerifyResult> {
  return fetchFromApi(
    `/certificates/verify/${encodeURIComponent(serial.trim())}`);
}

export async function openCertificatePdf(id: number): Promise<void> {
  return openPrintFile(`/certificates/${id}.pdf?lang=${currentPdfLang()}`);
}

// --- ID cards --------------------------------------------------------------

export async function getStaffMembers(): Promise<StaffMemberRecord[]> {
  return fetchFromApi("/payroll/staff");
}

export async function getIdCards(
  params: Record<string, any> = {},
): Promise<IdCard[]> {
  return fetchFromApi(`/id-cards${qs(params)}`);
}

export async function upsertIdCard(
  payload: Record<string, any>,
): Promise<IdCard> {
  return fetchFromApi("/id-cards", {
    method: "POST", body: JSON.stringify(payload),
  });
}

export async function updateIdCard(
  id: number, payload: Record<string, any>,
): Promise<IdCard> {
  return fetchFromApi(`/id-cards/${id}`, {
    method: "PUT", body: JSON.stringify(payload),
  });
}

export async function deleteIdCard(id: number): Promise<any> {
  return fetchFromApi(`/id-cards/${id}`, { method: "DELETE" });
}

export async function openIdCardsBulkPdf(
  payload: Record<string, any>,
): Promise<void> {
  return openPrintFile("/id-cards/bulk-print.pdf", {
    method: "POST",
    body: JSON.stringify({ lang: currentPdfLang(), ...payload }),
  });
}

export async function openIdCardsSheetHtml(
  params: Record<string, any> = {},
): Promise<void> {
  return openPrintFile(`/id-cards/print-sheet.html${qs({ lang: currentPdfLang(), ...params })}`);
}

// --- Admit cards -----------------------------------------------------------

export async function bulkGenerateAdmitCards(
  payload: Record<string, any>,
): Promise<{ created: number; updated: number; total: number;
             cards: AdmitCard[] }> {
  return fetchFromApi("/admit-cards/bulk", {
    method: "POST", body: JSON.stringify(payload),
  });
}

export async function getAdmitCards(
  params: Record<string, any>,
): Promise<AdmitCard[]> {
  return fetchFromApi(`/admit-cards${qs(params)}`);
}

export async function openAdmitCardsPdf(
  params: Record<string, any>,
): Promise<void> {
  return openPrintFile(`/admit-cards/print.pdf${qs({ lang: currentPdfLang(), ...params })}`);
}

export async function openAdmitCardsSheetHtml(
  params: Record<string, any>,
): Promise<void> {
  return openPrintFile(`/admit-cards/print-sheet.html${qs({ lang: currentPdfLang(), ...params })}`);
}
