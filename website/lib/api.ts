import { HealthStatus, ThemeSettings, ThemeSettingsUpdate } from "@/types/api";
import { normalizeLanguage } from "@/lib/language-state";

import {

  DashboardSummaryData,

  FeeCollectionDashboardMetrics,

  FeeCollectionDrilldownResponse,

  GlobalSearchResponse,

} from "@/types/dashboard";



import {

  Student,

  StudentFormData,

  StudentListResponse,

  StudentFilterParams,

} from "@/types/student";

import {

  FeeHead,

  FeeHeadFormData,

  FeeStructure,

  FeeStructureFormData,

  StudentConcession,

  StudentConcessionFormData,

} from "@/types/fee_structure";

import {

  FeeGenerationPreviewRequest,

  FeeGenerationPreviewResponse,

  FeeGenerationRequest,

  FeeGenerationSummaryResponse,

  FeeGenerationBatch,

  MonthlyFee,

  MonthlyFeeListResponse,

  MonthlyFeeFilterParams,

  LateFeeSettings,

  LateFeeSettingsUpdate,

  WaivePenaltyRequest,

  WaivePenaltyResponse,

} from "@/types/monthly_fee";

import {

  Payment,

  PaymentCreate,

  PaymentUpdate,

  PaymentListResponse,

  PaymentFilterParams,

  StudentOutstandingSummary,

  StudentLedger,

  PaymentReceiptData,

  ReceiptSettings,

  ReceiptSettingsUpdate,

  BulkReceiptsRequest,

  BulkPaymentReceiptsResponse,

  BulkReceiptPDFResponse,

  StudentFinancialHistoryResponse,

} from "@/types/payment";



import {

  DuesSummaryData,

  StudentDuesListResponse,

  ClassDuesSummaryResponse,

  StudentDuesDetailData,

  DuesFilterParams,

} from "@/types/dues";

import {

  FinancialReportsResponse,

  StudentPaymentHistoryResponse,

  FinancialReportFilterParams,

  StudentPaymentHistoryFilterParams,

} from "@/types/reports";

import {

  SMSSettings,

  SMSSettingsUpdate,

  SMSHardwareStatus,

  SMSMessage,

  SMSMessageListResponse,

  SMSTemplate,

  SMSTemplateUpdate,

  TemplatePreviewResponse,

  SMSTestRequest,

  SMSTestResponse,

  SMSBulkDispatchRequest,

  SMSBulkDispatchResponse,

} from "@/types/sms";

import type {

  BackupSettings,

  BackupSettingsUpdate,

  BackupHealthStatus,

  BackupRecord,

  BackupListResponse,

  BackupCreateResponse,

  RestoreResponse,

  TestBackupResponse,

  GoogleDriveStatusResponse,
  DriveOnlineStatus,

  RestorePreviewResponse,

  RestoreUploadedFileRequest,

} from "@/types/backup";

import type {

  LicenseStatus,

  ActivationRequest,

  ActivationResponse,

  ActivationInfo,

  ValidationDiagnostics,

  OfflineActivationRequestResponse,

} from "@/types/licensing";

import type {

  User,

  UserCreatePayload,

  UserUpdatePayload,

  AuthTokenResponse,

  DemoRegisterResponse,

  SetupStatusResponse,

  SchoolProfile,

  SchoolProfileUpdate,

  SecuritySettings,

  SecuritySettingsUpdate,

  AuditLogListResponse,

} from "@/types/auth";

import {

  SchoolClass,

  SchoolClassCreatePayload,

  SchoolClassUpdatePayload,

  SchoolSection,

  SchoolSectionCreatePayload,

  SchoolSectionUpdatePayload,

  AcademicYear,

  AcademicYearCreatePayload,

  AcademicYearUpdatePayload,

  StudentEnrollmentHistoryItem,

  EnrolledStudentItem,

  FactoryResetPayload,

  ClassPromotionPayload,

  ClassPromotionResponse,

} from "@/types/academic";

import type {

  WhatsAppSettings,

  WhatsAppSettingsUpdate,

  WhatsAppReminderPreviewRequest,

  WhatsAppReminderResponse,

} from "@/types/whatsapp";

import type {

  VoucherGenerateRequest,

  VoucherGenerateResponse,

} from "@/types/voucher";

import type {

  StudentSiblingItem,

  StudentWithSiblings,

  LinkSiblingPayload,

  UnlinkSiblingPayload,

  EnrollSiblingPayload,

  SiblingConcessionPayload,

} from "@/types/sibling";

import type {

  ExpenseCategory,

  ExpenseCategoryCreatePayload,

  ExpenseCategoryUpdatePayload,

  Expense,

  ExpenseCreatePayload,

  ExpenseUpdatePayload,

  ExpenseListResponse,

  ExpenseSummaryResponse,

} from "@/types/expense";

import type {

  VoucherTemplate,

  VoucherTemplateCreatePayload,

  VoucherTemplateUpdatePayload,

  VoucherTemplateListResponse,

  LayoutFitRequest,

  LayoutFitResponse,

  CustomVoucherPDFRequest,

  CustomVoucherPDFResponse,

} from "@/types/voucher_template";



// Active discovered backend port for standalone Next.js dev mode (defaults to 8000)

let activeBackendPort = "8000";



if (typeof window !== "undefined") {

  try {

    const cachedPort = sessionStorage.getItem("sfm_backend_port");

    if (cachedPort && /^\d+$/.test(cachedPort)) {

      activeBackendPort = cachedPort;

    }

  } catch {}

}



/**

 * Authoritative base URL resolution for both Development and Packaged Desktop App modes.

 *

 * 1. Packaged/Same-origin mode (FastAPI serving Next.js export on any dynamic port):

 *    Whenever the frontend is served by FastAPI directly (any port other than Next.js dev server port 3000),

 *    it dynamically resolves to `${window.location.origin}/api/v1`. This guarantees seamless dynamic port operation.

 * 2. Standalone Next.js dev server mode (port 3000):

 *    Uses dynamically discovered backend port from environment, window globals, or session storage.

 */

export function getApiBaseUrl(): string {

  if (typeof window !== "undefined") {

    // Check if custom backend URL is injected into global window

    const customWindowUrl = (window as any).__SFM_BACKEND_URL__;

    if (customWindowUrl) {

      return customWindowUrl.replace(/\/+$/, "") + (customWindowUrl.endsWith("/api/v1") ? "" : "/api/v1");

    }



    const origin = window.location.origin;

    // Same-origin mode: if frontend is served by FastAPI on ANY dynamic port (not Next.js dev server on 3000)

    if (window.location.port !== "3000" && window.location.protocol.startsWith("http")) {

      return `${origin}/api/v1`;

    }



    // Standalone Next.js dev server (port 3000):

    if (process.env.NEXT_PUBLIC_API_URL) {

      return process.env.NEXT_PUBLIC_API_URL.replace(/\/+$/, "");

    }



    return `http://127.0.0.1:${activeBackendPort}/api/v1`;

  }



  if (process.env.NEXT_PUBLIC_API_URL) {

    return process.env.NEXT_PUBLIC_API_URL.replace(/\/+$/, "");

  }



  return `http://127.0.0.1:${activeBackendPort}/api/v1`;

}



let currentAuthToken: string | null = null;



export function setAuthToken(token: string | null) {

  currentAuthToken = token;

  if (typeof window !== "undefined") {

    if (token) {

      localStorage.setItem("school_fee_auth_token", token);

    } else {

      localStorage.removeItem("school_fee_auth_token");

    }

  }

}



export function getAuthToken(): string | null {

  if (currentAuthToken) return currentAuthToken;

  if (typeof window !== "undefined") {

    currentAuthToken = localStorage.getItem("school_fee_auth_token");

  }

  return currentAuthToken;

}



/**

 * Type-safe API fetch wrapper with resilient connection retries and user-friendly error translation.

 * Never leaks raw technical stack traces or internal exception details to the user.

 */

/** fetch with an AbortController timeout (default 30s). On timeout the
 * rejection is an AbortError; callers translate it to an easy message. */
export async function fetchWithTimeout(
  url: string, init?: RequestInit, timeoutMs = 30000,
): Promise<Response> {
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    return await fetch(url, { ...init, signal: controller?.signal || init?.signal });
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface FetchApiOptions extends RequestInit {

  timeoutMs?: number;

}



export async function fetchFromApi<T>(endpoint: string, options?: FetchApiOptions): Promise<T> {

  const reqTimeout = options?.timeoutMs || 30000;

  const executeFetch = async (baseUrl: string, timeoutMs: number = reqTimeout): Promise<Response> => {

    const cleanEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;

    const url = `${baseUrl}${cleanEndpoint}`;

    const token = getAuthToken();

    const authHeaders: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    // Phase 3 school switcher (super-admin): server ignores this for
    // normal users, who are always scoped to their own school.
    try {
      const schoolId = typeof window !== "undefined" ? window.localStorage.getItem("sfm_school_id") : null;
      if (schoolId) authHeaders["X-School-Id"] = schoolId;
    } catch { /* storage unavailable */ }



    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;

    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;



    try {

      return await fetch(url, {

        ...options,

        signal: controller?.signal || options?.signal,

        headers: {

          "Content-Type": "application/json",

          ...authHeaders,

          ...options?.headers,

        },

        cache: "no-store",

      });

    } finally {

      if (timer) clearTimeout(timer);

    }

  };



  let res: Response;

  const primaryUrl = getApiBaseUrl();



  try {

    res = await executeFetch(primaryUrl, reqTimeout);

  } catch (err: any) {

    if (err?.name === "AbortError") {

      throw new Error("This is taking longer than usual. Please wait a moment and try again.");

    }

    throw new Error("Cannot connect right now. Please check your internet and try again.");

  }









  if (!res.ok) {

    let friendlyMessage = "";

    let errorData: any = null;

    try {

      errorData = await res.json();

      if (res.status < 500 && errorData?.detail) {

        if (typeof errorData.detail === "string" && errorData.detail.length <= 200) {

          friendlyMessage = errorData.detail;

        } else if (Array.isArray(errorData.detail)) {

          friendlyMessage = "Please check the information you entered and try again.";

        }

      }

    } catch {

      // Fallback

    }



    if (!friendlyMessage) {

      if (res.status === 401) {

        friendlyMessage = "Your session has expired. Please sign in again.";

      } else if (res.status === 403) {

        friendlyMessage = "You do not have permission to perform this action.";

      } else if (res.status === 404) {

        friendlyMessage = "The requested record was not found.";

      } else if (res.status >= 500) {

        friendlyMessage = "Something went wrong on our side. Please try again in a moment.";

      } else {

        friendlyMessage = "That could not be completed. Please check and try again.";

      }

    }



    const apiError = new Error(friendlyMessage) as Error & {
      status?: number; code?: string; detail?: unknown;
    };
    apiError.status = res.status;
    // Preserve machine-readable codes (e.g. school_code_required)
    // so login can react without parsing the human message.
    try {
      if (errorData?.code || errorData?.error_code)
        apiError.code = errorData.code || errorData.error_code;
      if (errorData?.detail) apiError.detail = errorData.detail;
    } catch { /* ignore */ }
    throw apiError;

  }



  return await res.json();

}





// Health API

export async function getHealthStatus(): Promise<HealthStatus> {

  // Short timeout: the navbar badge must resolve to Online or
  // Offline (Retry) quickly, never sit on "Checking API..." for
  // the generic 30s request timeout (2026-12-29 screenshot).
  return await fetchFromApi<HealthStatus>("/health", { timeoutMs: 10000 });

}



// Theme & Settings API

export async function getThemeSettings(): Promise<ThemeSettings> {

  return await fetchFromApi<ThemeSettings>("/settings/theme");

}



export async function updateThemeSettings(data: ThemeSettingsUpdate): Promise<ThemeSettings> {

  return await fetchFromApi<ThemeSettings>("/settings/theme", {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function resetThemeSettings(): Promise<ThemeSettings> {

  return await fetchFromApi<ThemeSettings>("/settings/theme/reset", {

    method: "POST",

  });

}



// School Branding & Receipt Settings API

export async function getReceiptSettings(): Promise<ReceiptSettings> {

  return await fetchFromApi<ReceiptSettings>("/settings/receipt");

}



export async function updateReceiptSettings(data: ReceiptSettingsUpdate): Promise<ReceiptSettings> {

  return await fetchFromApi<ReceiptSettings>("/settings/receipt", {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



// Dashboard API

export async function getDashboardSummary(

  period: string = "this_month"

): Promise<DashboardSummaryData> {

  const query = new URLSearchParams({ period }).toString();

  return await fetchFromApi<DashboardSummaryData>(`/dashboard/summary?${query}`);

}



export async function searchGlobal(q: string): Promise<GlobalSearchResponse> {

  const query = new URLSearchParams({ q: q.trim() }).toString();

  return await fetchFromApi<GlobalSearchResponse>(`/dashboard/search?${query}`);

}







// Student Management API

const MAX_PAGE_SIZE = 200; // backend caps page_size at 200 (422 above)

/** Fetch every page when a caller asks for more than the backend cap,
 *  so pickers that want "all students" keep working for large schools. */
async function fetchAllPages<T extends { items: any[]; total?: number }>(
  buildUrl: (page: number, pageSize: number) => string,
  wanted: number,
  startPage = 1,
): Promise<T> {
  const first = await fetchFromApi<T>(buildUrl(startPage, MAX_PAGE_SIZE));
  const items = [...(first.items || [])];
  const total = typeof first.total === "number" ? first.total : items.length;
  let page = startPage;
  while (items.length < Math.min(wanted, total) && (first.items || []).length > 0) {
    page += 1;
    const next = await fetchFromApi<T>(buildUrl(page, MAX_PAGE_SIZE));
    if (!next.items?.length) break;
    items.push(...next.items);
  }
  return { ...first, items: items.slice(0, wanted) };
}

export async function getStudents(params: StudentFilterParams = {}): Promise<StudentListResponse> {
  if ((params.page_size || 0) > MAX_PAGE_SIZE) {
    return fetchAllPages<StudentListResponse>((page, pageSize) => {
      const q = new URLSearchParams();
      if (params.search) q.append("search", params.search);
      if (params.class_name && params.class_name !== "All") q.append("class_name", params.class_name);
      if (params.status && params.status !== "All") q.append("status", params.status);
      q.append("page", String(page));
      q.append("page_size", String(pageSize));
      return `/students?${q.toString()}`;
    }, params.page_size as number, params.page || 1);
  }

  const query = new URLSearchParams();

  if (params.search) query.append("search", params.search);

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.status && params.status !== "All") query.append("status", params.status);

  if (params.page) query.append("page", String(params.page));

  if (params.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<StudentListResponse>(`/students${qs ? `?${qs}` : ""}`);

}



export async function getStudentById(id: number): Promise<Student> {

  return await fetchFromApi<Student>(`/students/${id}`);

}



export async function createStudent(data: StudentFormData): Promise<Student> {

  return await fetchFromApi<Student>("/students", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateStudent(id: number, data: Partial<StudentFormData>): Promise<Student> {

  return await fetchFromApi<Student>(`/students/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function updateStudentStatus(id: number, status: "Active" | "Left" | "Graduated"): Promise<Student> {

  return await fetchFromApi<Student>(`/students/${id}/status`, {

    method: "PATCH",

    body: JSON.stringify({ status }),

  });

}



export async function archiveStudent(

  id: number,

  reason: "Graduated" | "Left" | "LeftSchool"

): Promise<Student> {

  return await fetchFromApi<Student>(`/students/${id}/archive`, {

    method: "POST",

    body: JSON.stringify({ reason }),

  });

}





export async function restoreStudent(id: number): Promise<Student> {

  return await fetchFromApi<Student>(`/students/${id}/restore`, {

    method: "POST",

  });

}



export async function graduateClass(className: string): Promise<{ graduated_count: number; class_name: string }> {

  return await fetchFromApi<{ graduated_count: number; class_name: string }>(`/students/graduate-class`, {

    method: "POST",

    body: JSON.stringify({ class_name: className }),

  });

}



export async function getAvailableClasses(): Promise<string[]> {

  return await fetchFromApi<string[]>("/students/classes/list");

}





// ==========================================

// Fee Heads API

// ==========================================

export async function getFeeHeads(isActive?: boolean, feeType?: string): Promise<FeeHead[]> {

  const query = new URLSearchParams();

  if (isActive !== undefined) query.append("is_active", String(isActive));

  if (feeType && feeType !== "All") query.append("fee_type", feeType);

  const qs = query.toString();

  return await fetchFromApi<FeeHead[]>(`/fee-heads${qs ? `?${qs}` : ""}`);

}



export async function createFeeHead(data: FeeHeadFormData): Promise<FeeHead> {

  return await fetchFromApi<FeeHead>("/fee-heads", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateFeeHead(id: number, data: Partial<FeeHeadFormData>): Promise<FeeHead> {

  return await fetchFromApi<FeeHead>(`/fee-heads/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function updateFeeHeadStatus(id: number, isActive: boolean): Promise<FeeHead> {

  return await fetchFromApi<FeeHead>(`/fee-heads/${id}/status?is_active=${isActive}`, {

    method: "PATCH",

  });

}



// ==========================================

// Class Fee Structures API

// ==========================================

export async function getFeeStructures(className?: string, isActive?: boolean): Promise<FeeStructure[]> {

  const query = new URLSearchParams();

  if (className && className !== "All") query.append("class_name", className);

  if (isActive !== undefined) query.append("is_active", String(isActive));

  const qs = query.toString();

  return await fetchFromApi<FeeStructure[]>(`/fee-structures${qs ? `?${qs}` : ""}`);

}



export async function getFeeStructureById(id: number): Promise<FeeStructure> {

  return await fetchFromApi<FeeStructure>(`/fee-structures/${id}`);

}



export async function createFeeStructure(data: FeeStructureFormData): Promise<FeeStructure> {

  return await fetchFromApi<FeeStructure>("/fee-structures", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateFeeStructure(id: number, data: Partial<FeeStructureFormData>): Promise<FeeStructure> {

  return await fetchFromApi<FeeStructure>(`/fee-structures/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function updateFeeStructureStatus(id: number, isActive: boolean): Promise<FeeStructure> {

  return await fetchFromApi<FeeStructure>(`/fee-structures/${id}/status?is_active=${isActive}`, {

    method: "PATCH",

  });

}



// ==========================================

// Student Concessions API

// ==========================================

export async function getConcessions(studentId?: number, feeHeadId?: number, isActive?: boolean): Promise<StudentConcession[]> {

  const query = new URLSearchParams();

  if (studentId !== undefined) query.append("student_id", String(studentId));

  if (feeHeadId !== undefined) query.append("fee_head_id", String(feeHeadId));

  if (isActive !== undefined) query.append("is_active", String(isActive));

  const qs = query.toString();

  return await fetchFromApi<StudentConcession[]>(`/concessions${qs ? `?${qs}` : ""}`);

}



export async function createConcession(data: StudentConcessionFormData): Promise<StudentConcession> {

  return await fetchFromApi<StudentConcession>("/concessions", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateConcession(id: number, data: Partial<StudentConcessionFormData>): Promise<StudentConcession> {

  return await fetchFromApi<StudentConcession>(`/concessions/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function updateConcessionStatus(id: number, isActive: boolean): Promise<StudentConcession> {

  return await fetchFromApi<StudentConcession>(`/concessions/${id}/status?is_active=${isActive}`, {

    method: "PATCH",

  });

}



// ==========================================

// Monthly Fee Generation API

// ==========================================



export async function getLateFeeSettings(): Promise<LateFeeSettings> {

  return await fetchFromApi<LateFeeSettings>("/fee-generation/late-fee-settings");

}



export async function updateLateFeeSettings(data: LateFeeSettingsUpdate): Promise<LateFeeSettings> {

  return await fetchFromApi<LateFeeSettings>("/fee-generation/late-fee-settings", {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function waiveVoucherPenalty(feeId: number, data?: WaivePenaltyRequest): Promise<WaivePenaltyResponse> {

  return await fetchFromApi<WaivePenaltyResponse>(`/fee-generation/monthly-fees/${feeId}/waive-penalty`, {

    method: "POST",

    body: JSON.stringify(data || {}),

  });

}



export async function previewFeeGeneration(request: FeeGenerationPreviewRequest): Promise<FeeGenerationPreviewResponse> {

  return await fetchFromApi<FeeGenerationPreviewResponse>("/fee-generation/preview", {

    method: "POST",

    body: JSON.stringify(request),

    timeoutMs: 30000,

  });

}



export async function executeFeeGeneration(request: FeeGenerationRequest): Promise<FeeGenerationSummaryResponse> {

  return await fetchFromApi<FeeGenerationSummaryResponse>("/fee-generation/generate", {

    method: "POST",

    body: JSON.stringify(request),

    timeoutMs: 60000,

  });

}



export async function getGenerationBatches(limit: number = 20): Promise<FeeGenerationBatch[]> {

  return await fetchFromApi<FeeGenerationBatch[]>(`/fee-generation/batches?limit=${limit}`);

}



// ==========================================

// Monthly Fee Records API

// ==========================================

export async function getMonthlyFees(params: MonthlyFeeFilterParams = {}): Promise<MonthlyFeeListResponse> {

  const query = new URLSearchParams();

  if (params.student_id !== undefined) query.append("student_id", String(params.student_id));

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.billing_year !== undefined) query.append("billing_year", String(params.billing_year));

  if (params.billing_month !== undefined) query.append("billing_month", String(params.billing_month));

  if (params.status && params.status !== "All") query.append("status", params.status);

  if (params.search) query.append("search", params.search);

  if (params.page) query.append("page", String(params.page));

  if (params.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<MonthlyFeeListResponse>(`/monthly-fees${qs ? `?${qs}` : ""}`);

}



export async function getBillingPeriods(): Promise<{periods: any[]; latest: string | null}> {
  return await fetchFromApi(`/monthly-fees/billing-periods`);
}

export async function getMonthlyFeeById(id: number): Promise<MonthlyFee> {

  return await fetchFromApi<MonthlyFee>(`/monthly-fees/${id}`);

}



export async function getStudentMonthlyFees(studentId: number): Promise<MonthlyFee[]> {

  return await fetchFromApi<MonthlyFee[]>(`/monthly-fees/students/${studentId}`);

}



// ==========================================

// Payment Collection & Ledger API

// ==========================================

/** Create a payment. Sends an Idempotency-Key so a retry of the same
 * submit attempt cannot create a duplicate payment: callers that can
 * retry the same form should pass one key per attempt and reuse it on
 * retry; otherwise a fresh UUID is generated per call. */
export async function recordPayment(
  data: PaymentCreate, idempotencyKey?: string,
): Promise<Payment> {
  const key = idempotencyKey || newIdempotencyKey();
  return await fetchFromApi<Payment>("/payments", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify(data),
  });
}

export function newIdempotencyKey(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  } catch { /* fall through */ }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}



export async function getPayments(params: PaymentFilterParams = {}): Promise<PaymentListResponse> {

  const query = new URLSearchParams();

  if (params.student_id !== undefined) query.append("student_id", String(params.student_id));

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.payment_method && params.payment_method !== "All") query.append("payment_method", params.payment_method);

  if (params.search) query.append("search", params.search);

  if (params.date_from) query.append("date_from", params.date_from);

  if (params.date_to) query.append("date_to", params.date_to);

  if (params.is_reversed !== undefined) query.append("is_reversed", String(params.is_reversed));

  if (params.page) query.append("page", String(params.page));

  if (params.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<PaymentListResponse>(`/payments${qs ? `?${qs}` : ""}`);

}



export async function updatePayment(id: number, data: PaymentUpdate): Promise<Payment> {

  return await fetchFromApi<Payment>(`/payments/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function getPaymentById(id: number): Promise<Payment> {

  return await fetchFromApi<Payment>(`/payments/${id}`);

}





export async function getPaymentReceipt(paymentId: number): Promise<PaymentReceiptData> {

  return await fetchFromApi<PaymentReceiptData>(`/payments/${paymentId}/receipt`);

}



export async function reversePayment(id: number, reason: string): Promise<Payment> {

  return await fetchFromApi<Payment>(`/payments/${id}/reverse`, {

    method: "POST",

    body: JSON.stringify({ reason }),

  });

}



export async function getStudentOutstandingFees(studentId: number): Promise<StudentOutstandingSummary> {

  return await fetchFromApi<StudentOutstandingSummary>(`/payments/students/${studentId}/outstanding-fees`);

}



export async function getStudentLedger(studentId: number): Promise<StudentLedger> {

  return await fetchFromApi<StudentLedger>(`/payments/students/${studentId}/ledger`);

}



export async function getStudentFinancialHistory(studentId: number): Promise<StudentFinancialHistoryResponse> {

  return await fetchFromApi<StudentFinancialHistoryResponse>(`/payments/students/${studentId}/financial-history`);

}





// ==========================================

// Outstanding Dues & Arrears API

// ==========================================

export async function getDuesSummary(): Promise<DuesSummaryData> {

  return await fetchFromApi<DuesSummaryData>("/dues/summary");

}



export async function getStudentDues(params: DuesFilterParams = {}): Promise<StudentDuesListResponse> {
  if ((params.page_size || 0) > MAX_PAGE_SIZE) {
    return fetchAllPages<StudentDuesListResponse>((page, pageSize) => {
      const q = new URLSearchParams();
      if (params.search) q.append("search", params.search);
      if (params.class_name && params.class_name !== "All") q.append("class_name", params.class_name);
      if (params.aging_bracket && params.aging_bracket !== "All") q.append("aging_bracket", params.aging_bracket);
      if (params.status && params.status !== "All") q.append("status", params.status);
      if (params.sort_by) q.append("sort_by", params.sort_by);
      q.append("page", String(page));
      q.append("page_size", String(pageSize));
      return `/dues/students?${q.toString()}`;
    }, params.page_size as number, params.page || 1);
  }

  const query = new URLSearchParams();

  if (params.search) query.append("search", params.search);

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.aging_bracket && params.aging_bracket !== "All") query.append("aging_bracket", params.aging_bracket);

  if (params.status && params.status !== "All") query.append("status", params.status);

  if (params.sort_by) query.append("sort_by", params.sort_by);

  if (params.page) query.append("page", String(params.page));

  if (params.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<StudentDuesListResponse>(`/dues/students${qs ? `?${qs}` : ""}`);

}



export async function getClassDuesSummary(): Promise<ClassDuesSummaryResponse> {

  return await fetchFromApi<ClassDuesSummaryResponse>("/dues/classes");

}



export async function getStudentDuesDetail(studentId: number): Promise<StudentDuesDetailData> {

  return await fetchFromApi<StudentDuesDetailData>(`/dues/students/${studentId}`);

}



// ==========================================

// Fee & Financial Reports API

// ==========================================

export async function getFinancialReports(params: FinancialReportFilterParams = {}): Promise<FinancialReportsResponse> {

  const query = new URLSearchParams();

  if (params.preset) query.append("preset", params.preset);

  if (params.date_from) query.append("date_from", params.date_from);

  if (params.date_to) query.append("date_to", params.date_to);

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  const qs = query.toString();

  return await fetchFromApi<FinancialReportsResponse>(`/reports/financial${qs ? `?${qs}` : ""}`);

}



export async function getStudentPaymentHistoryReport(params: StudentPaymentHistoryFilterParams = {}): Promise<StudentPaymentHistoryResponse> {

  const query = new URLSearchParams();

  if (params.search) query.append("search", params.search);

  if (params.student_id !== undefined) query.append("student_id", String(params.student_id));

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.date_from) query.append("date_from", params.date_from);

  if (params.date_to) query.append("date_to", params.date_to);

  if (params.page) query.append("page", String(params.page));

  if (params.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<StudentPaymentHistoryResponse>(`/reports/student-payments${qs ? `?${qs}` : ""}`);

}





// ==========================================

// Isolated SMS Notifications API

// ==========================================

export async function getSMSHardwareStatus(): Promise<SMSHardwareStatus> {

  return await fetchFromApi<SMSHardwareStatus>("/sms/status");

}



export async function getSMSSettings(): Promise<SMSSettings> {

  return await fetchFromApi<SMSSettings>("/sms/settings");

}



export async function updateSMSSettings(data: SMSSettingsUpdate): Promise<SMSSettings> {

  return await fetchFromApi<SMSSettings>("/sms/settings", {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function sendTestSMS(data: SMSTestRequest): Promise<SMSTestResponse> {

  return await fetchFromApi<SMSTestResponse>("/sms/test", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function getSMSTemplates(): Promise<SMSTemplate[]> {

  return await fetchFromApi<SMSTemplate[]>("/sms/templates");

}



export async function updateSMSTemplate(id: number, data: SMSTemplateUpdate): Promise<SMSTemplate> {

  return await fetchFromApi<SMSTemplate>(`/sms/templates/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function previewSMSTemplate(templateText: string, sampleData: Record<string, any> = {}): Promise<TemplatePreviewResponse> {

  return await fetchFromApi<TemplatePreviewResponse>("/sms/templates/preview", {

    method: "POST",

    body: JSON.stringify({ template_text: templateText, sample_data: sampleData }),

  });

}



export async function getSMSMessages(params: {

  search?: string;

  status?: string;

  message_type?: string;

  page?: number;

  page_size?: number;

} = {}): Promise<SMSMessageListResponse> {

  const query = new URLSearchParams();

  if (params.search) query.append("search", params.search);

  if (params.status && params.status !== "All") query.append("status", params.status);

  if (params.message_type && params.message_type !== "All") query.append("message_type", params.message_type);

  if (params.page) query.append("page", String(params.page));

  if (params.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<SMSMessageListResponse>(`/sms/messages${qs ? `?${qs}` : ""}`);

}



export async function retrySMSMessage(id: number): Promise<SMSMessage> {

  return await fetchFromApi<SMSMessage>(`/sms/messages/${id}/retry`, {

    method: "POST",

  });

}



export async function retryAllFailedSMS(): Promise<{ retried_count: number; message: string }> {

  return await fetchFromApi<{ retried_count: number; message: string }>("/sms/messages/retry-failed", {

    method: "POST",

  });

}



export async function cancelSMSMessage(id: number): Promise<SMSMessage> {

  return await fetchFromApi<SMSMessage>(`/sms/messages/${id}/cancel`, {

    method: "POST",

  });

}



export async function bulkDispatchSMS(messages: SMSBulkDispatchRequest["messages"]): Promise<SMSBulkDispatchResponse> {

  return await fetchFromApi<SMSBulkDispatchResponse>("/sms/bulk-dispatch", {

    method: "POST",

    body: JSON.stringify({ messages }),

  });

}



// ==========================================

// Local-First Backup, Verification & Restore API

// ==========================================



export async function getBackupHealth(): Promise<BackupHealthStatus> {

  return await fetchFromApi<BackupHealthStatus>("/backup/status");

}



export async function getBackupSettings(): Promise<BackupSettings> {

  return await fetchFromApi<BackupSettings>("/backup/settings");

}



export async function updateBackupSettings(data: BackupSettingsUpdate): Promise<BackupSettings> {

  return await fetchFromApi<BackupSettings>("/backup/settings", {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function createBackup(destination: string = "Both"): Promise<BackupCreateResponse> {

  return await fetchFromApi<BackupCreateResponse>("/backup/create", {

    method: "POST",

    body: JSON.stringify({ destination }),

  });

}



export async function getBackupHistory(params: {

  destination?: string;

  status?: string;

  page?: number;

  page_size?: number;

} = {}): Promise<BackupListResponse> {

  const query = new URLSearchParams();

  if (params.destination && params.destination !== "All") query.append("destination", params.destination);

  if (params.status && params.status !== "All") query.append("status", params.status);

  if (params.page) query.append("page", String(params.page));

  if (params.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<BackupListResponse>(`/backup/history${qs ? `?${qs}` : ""}`);

}



export async function restoreBackup(backupId: number, confirmLossWarning: boolean = true): Promise<RestoreResponse> {

  return await fetchFromApi<RestoreResponse>(`/backup/${backupId}/restore`, {

    method: "POST",

    body: JSON.stringify({ backup_id: backupId, confirm_loss_warning: confirmLossWarning }),

  });

}



export async function uploadBackupForPreview(file: File): Promise<RestorePreviewResponse> {

  const baseUrl = getApiBaseUrl();

  const url = `${baseUrl}/backup/upload-preview`;

  const token = getAuthToken();

  const formData = new FormData();

  formData.append("file", file);



  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};



  try {

    const res = await fetchWithTimeout(url, {

      method: "POST",

      body: formData,

      headers,

      cache: "no-store",

    }, 60000);



    if (!res.ok) {

      let errorData;

      try {

        errorData = await res.json();

      } catch {

        errorData = { message: "Failed to validate backup file." };

      }

      throw new Error(errorData.detail || errorData.message || "This file is not a valid School Fee Management database or is not compatible with this version.");

    }



    return await res.json();

  } catch (err: any) {

    if (err instanceof Error) throw err;

    throw new Error("Cannot connect right now. Please check your internet and try again.");

  }

}



export async function restoreFromUploadedBackup(tempFileToken: string, confirmLossWarning: boolean = true): Promise<RestoreResponse> {

  return await fetchFromApi<RestoreResponse>("/backup/restore-from-upload", {

    method: "POST",

    body: JSON.stringify({ temp_file_token: tempFileToken, confirm_loss_warning: confirmLossWarning }),

  });

}



export async function testBackup(): Promise<TestBackupResponse> {

  return await fetchFromApi<TestBackupResponse>("/backup/test", {

    method: "POST",

  });

}



export async function getGoogleDriveStatus(): Promise<GoogleDriveStatusResponse> {

  return await fetchFromApi<GoogleDriveStatusResponse>("/backup/google-drive/status");

}



export async function setGoogleDriveFolder(folderPath: string): Promise<GoogleDriveStatusResponse> {

  return await fetchFromApi<GoogleDriveStatusResponse>(`/backup/google-drive/set-folder?folder_path=${encodeURIComponent(folderPath)}`, {

    method: "POST",

  });

}



export async function getDriveOnlineStatus(): Promise<DriveOnlineStatus> {
  return await fetchFromApi<DriveOnlineStatus>("/backup/drive/status");
}

export async function connectDriveOnline(): Promise<{ auth_url: string }> {
  return await fetchFromApi<{ auth_url: string }>("/backup/drive/connect", { method: "POST" });
}

export async function uploadBackupToDrive(): Promise<{ success: boolean; file_name: string; uploaded_at: string; status: DriveOnlineStatus }> {
  return await fetchFromApi("/backup/drive/upload", { method: "POST", timeoutMs: 120000 });
}

export async function setDriveAutoUpload(enabled: boolean): Promise<DriveOnlineStatus> {
  return await fetchFromApi<DriveOnlineStatus>("/backup/drive/auto-upload", {
    method: "POST", body: JSON.stringify({ enabled }),
  });
}

export async function disconnectDriveOnline(): Promise<DriveOnlineStatus> {
  return await fetchFromApi<DriveOnlineStatus>("/backup/drive/disconnect", { method: "POST" });
}

export async function clearGoogleDriveFolder(): Promise<GoogleDriveStatusResponse> {

  return await fetchFromApi<GoogleDriveStatusResponse>("/backup/google-drive/clear-folder", {

    method: "POST",

  });

}





// ==========================================

// Offline Installation-Bound Licensing API



// ==========================================



export async function getLicenseStatus(): Promise<LicenseStatus> {

  return await fetchFromApi<LicenseStatus>("/license/status");

}



export async function activateLicense(licenseKey: string): Promise<ActivationResponse> {

  return await fetchFromApi<ActivationResponse>("/license/activate", {

    method: "POST",

    body: JSON.stringify({ license_key: licenseKey }),

  });

}



export async function deactivateLicense(): Promise<{ success: boolean; message: string }> {

  return await fetchFromApi<{ success: boolean; message: string }>("/license/deactivate", {

    method: "POST",

  });

}



export async function getActivationInfo(): Promise<ActivationInfo> {

  return await fetchFromApi<ActivationInfo>("/license/activation-info");

}



export async function getLicenseDiagnostics(): Promise<ValidationDiagnostics> {

  return await fetchFromApi<ValidationDiagnostics>("/license/validate-diagnostics", {

    method: "POST",

  });

}



export async function generateOfflineActivationRequest(licenseKey: string): Promise<OfflineActivationRequestResponse> {

  return await fetchFromApi<OfflineActivationRequestResponse>("/license/generate-offline-request", {

    method: "POST",

    body: JSON.stringify({ license_key: licenseKey }),

  });

}



export async function importOfflineActivationToken(tokenContent: string): Promise<ActivationResponse> {

  return await fetchFromApi<ActivationResponse>("/license/import-offline-token", {

    method: "POST",

    body: JSON.stringify({ token_content: tokenContent }),

  });

}





// ==========================================

// Phase 13: Settings & Staff Access Control API

// ==========================================



export async function getSetupStatus(): Promise<SetupStatusResponse> {

  return await fetchFromApi<SetupStatusResponse>("/auth/setup-status");

}



export async function bootstrapAdmin(data: {

  name: string;

  username: string;

  pin: string;

  confirm_pin: string;

}): Promise<AuthTokenResponse> {

  const res = await fetchFromApi<AuthTokenResponse>("/auth/bootstrap-admin", {

    method: "POST",

    body: JSON.stringify(data),

  });

  if (res.access_token) {

    setAuthToken(res.access_token);

  }

  return res;

}



export async function staffLogin(data: { username: string; pin: string; totp_code?: string; school_code?: string; school_slug?: string }): Promise<AuthTokenResponse> {

  const res = await fetchFromApi<AuthTokenResponse>("/auth/login", {

    method: "POST",

    body: JSON.stringify(data),

  });

  if (res.access_token) {

    setAuthToken(res.access_token);

  }

  return res;

}



export async function registerDemo(data: {
  name: string; email: string; school_name: string;
  phone?: string; pin: string; confirm_pin: string; website?: string;
}): Promise<DemoRegisterResponse> {
  const res = await fetchFromApi<DemoRegisterResponse>("/auth/register-demo", {
    method: "POST",
    body: JSON.stringify(data),
  });
  if (res.access_token) setAuthToken(res.access_token);
  return res;
}

export async function staffLogout(): Promise<{ success: boolean }> {

  try {

    await fetchFromApi<{ success: boolean }>("/auth/logout", { method: "POST" });

  } finally {

    setAuthToken(null);
    try {
      window.localStorage.removeItem("sfm_school_id");
      window.localStorage.removeItem("sfm_school_context_name");
    } catch { /* storage unavailable */ }

  }

  return { success: true };

}



export async function getAuthMe(): Promise<User> {

  return await fetchFromApi<User>("/auth/me");

}



export async function getStaffUsers(params: {

  search?: string;

  role?: string;

  is_active?: boolean;

} = {}): Promise<User[]> {

  const query = new URLSearchParams();

  if (params.search) query.append("search", params.search);

  if (params.role && params.role !== "All") query.append("role", params.role);

  if (params.is_active !== undefined) query.append("is_active", String(params.is_active));



  const qs = query.toString();

  return await fetchFromApi<User[]>(`/users${qs ? `?${qs}` : ""}`);

}



export async function createStaffUser(data: UserCreatePayload): Promise<User> {

  return await fetchFromApi<User>("/users", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateStaffUser(id: number, data: UserUpdatePayload): Promise<User> {

  return await fetchFromApi<User>(`/users/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function resetStaffPin(id: number, data: { pin: string; confirm_pin: string }): Promise<User> {

  return await fetchFromApi<User>(`/users/${id}/reset-pin`, {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function getSchoolProfile(): Promise<SchoolProfile> {

  return await fetchFromApi<SchoolProfile>("/school-profile");

}



export async function updateSchoolProfile(data: SchoolProfileUpdate): Promise<SchoolProfile> {

  const result = await fetchFromApi<SchoolProfile>("/school-profile", {

    method: "PUT",

    body: JSON.stringify(data),

  });

  if (typeof window !== "undefined") {

    window.dispatchEvent(new CustomEvent("school-profile-updated", { detail: result }));

  }

  return result;

}



export async function uploadSchoolLogo(logoData: string): Promise<SchoolProfile> {

  const result = await fetchFromApi<SchoolProfile>("/school-profile/logo", {

    method: "POST",

    body: JSON.stringify({ logo_data: logoData }),

  });

  if (typeof window !== "undefined") {

    window.dispatchEvent(new CustomEvent("school-profile-updated", { detail: result }));

  }

  return result;

}



export async function removeSchoolLogo(): Promise<SchoolProfile> {

  const result = await fetchFromApi<SchoolProfile>("/school-profile/logo", {

    method: "DELETE",

  });

  if (typeof window !== "undefined") {

    window.dispatchEvent(new CustomEvent("school-profile-updated", { detail: result }));

  }

  return result;

}



export async function getSecuritySettings(): Promise<SecuritySettings> {

  return await fetchFromApi<SecuritySettings>("/security-settings");

}



export async function updateSecuritySettings(data: SecuritySettingsUpdate): Promise<SecuritySettings> {

  return await fetchFromApi<SecuritySettings>("/security-settings", {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export interface AuditLogFilterParams {

  module?: string;

  action?: string;

  username?: string;

  status?: string;

  student_id?: number;

  student_name?: string;

  class_name?: string;

  date_range?: string;

  start_date?: string;

  end_date?: string;

  search?: string;

  sort_order?: string;

  page?: number;

  page_size?: number;

}



export async function getAuditLogs(params: AuditLogFilterParams = {}): Promise<AuditLogListResponse> {

  const query = new URLSearchParams();

  if (params.module && params.module !== "All") query.append("module", params.module);

  if (params.action && params.action !== "All") query.append("action", params.action);

  if (params.username && params.username !== "All") query.append("username", params.username);

  if (params.status && params.status !== "All") query.append("status", params.status);

  if (params.student_id) query.append("student_id", String(params.student_id));

  if (params.student_name && params.student_name !== "All") query.append("student_name", params.student_name);

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.date_range && params.date_range !== "all") query.append("date_range", params.date_range);

  if (params.start_date) query.append("start_date", params.start_date);

  if (params.end_date) query.append("end_date", params.end_date);

  if (params.search && params.search.trim()) query.append("search", params.search.trim());

  if (params.sort_order) query.append("sort_order", params.sort_order);

  if (params.page) query.append("page", String(params.page));

  if (params.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<AuditLogListResponse>(`/audit/logs${qs ? `?${qs}` : ""}`);

}



export function getAuditLogsCsvDownloadUrl(params: AuditLogFilterParams = {}): string {

  const query = new URLSearchParams();

  if (params.module && params.module !== "All") query.append("module", params.module);

  if (params.action && params.action !== "All") query.append("action", params.action);

  if (params.username && params.username !== "All") query.append("username", params.username);

  if (params.status && params.status !== "All") query.append("status", params.status);

  if (params.student_id) query.append("student_id", String(params.student_id));

  if (params.student_name && params.student_name !== "All") query.append("student_name", params.student_name);

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.date_range && params.date_range !== "all") query.append("date_range", params.date_range);

  if (params.start_date) query.append("start_date", params.start_date);

  if (params.end_date) query.append("end_date", params.end_date);

  if (params.search && params.search.trim()) query.append("search", params.search.trim());

  if (params.sort_order) query.append("sort_order", params.sort_order);



  const token = getAuthToken();

  if (token) query.append("token", token);



  const base = getApiBaseUrl();

  const qs = query.toString();

  return `${base}/audit/export/csv${qs ? `?${qs}` : ""}`;

}





// ==========================================

// Phase 16: Classes, Sections & Factory Reset API

// ==========================================





export async function getSchoolClasses(activeOnly: boolean = false): Promise<SchoolClass[]> {

  return await fetchFromApi<SchoolClass[]>(`/academic/classes${activeOnly ? "?active_only=true" : ""}`);

}



export async function getAcademicYears(activeOnly: boolean = false): Promise<AcademicYear[]> {

  return await fetchFromApi<AcademicYear[]>(`/academic/years${activeOnly ? "?active_only=true" : ""}`);

}



export async function createAcademicYear(data: AcademicYearCreatePayload): Promise<AcademicYear> {

  return await fetchFromApi<AcademicYear>("/academic/years", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateAcademicYear(id: number, data: AcademicYearUpdatePayload): Promise<AcademicYear> {

  return await fetchFromApi<AcademicYear>(`/academic/years/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function setCurrentAcademicYear(id: number): Promise<AcademicYear> {

  return await fetchFromApi<AcademicYear>(`/academic/years/${id}/set-current`, {

    method: "PUT",

  });

}



export async function getStudentsByClass(

  className: string,

  section?: string,

  academicYearId?: number,

  targetAcademicYearId?: number

): Promise<EnrolledStudentItem[]> {

  const query = new URLSearchParams();

  if (section && section.trim()) {

    query.append("section", section.trim());

  }

  if (academicYearId) {

    query.append("academic_year_id", String(academicYearId));

  }

  if (targetAcademicYearId) {

    query.append("target_academic_year_id", String(targetAcademicYearId));

  }

  const qs = query.toString();

  return await fetchFromApi<EnrolledStudentItem[]>(

    `/academic/classes/${encodeURIComponent(className)}/students${qs ? `?${qs}` : ""}`

  );

}



export async function getStudentEnrollments(studentId: number): Promise<StudentEnrollmentHistoryItem[]> {

  return await fetchFromApi<StudentEnrollmentHistoryItem[]>(`/academic/students/${studentId}/enrollments`);

}



export async function promoteStudents(data: ClassPromotionPayload): Promise<ClassPromotionResponse> {

  return await fetchFromApi<ClassPromotionResponse>("/academic/promote-students", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function createSchoolClass(data: SchoolClassCreatePayload): Promise<SchoolClass> {

  return await fetchFromApi<SchoolClass>("/academic/classes", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateSchoolClass(id: number, data: SchoolClassUpdatePayload): Promise<SchoolClass> {

  return await fetchFromApi<SchoolClass>(`/academic/classes/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function deleteSchoolClass(id: number): Promise<{ success: boolean; message: string }> {

  return await fetchFromApi<{ success: boolean; message: string }>(`/academic/classes/${id}`, {

    method: "DELETE",

  });

}



export async function createSchoolSection(classId: number, data: SchoolSectionCreatePayload): Promise<SchoolSection> {

  return await fetchFromApi<SchoolSection>(`/academic/classes/${classId}/sections`, {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateSchoolSection(sectionId: number, data: SchoolSectionUpdatePayload): Promise<SchoolSection> {

  return await fetchFromApi<SchoolSection>(`/academic/sections/${sectionId}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function deleteSchoolSection(sectionId: number): Promise<{ success: boolean; message: string }> {

  return await fetchFromApi<{ success: boolean; message: string }>(`/academic/sections/${sectionId}`, {

    method: "DELETE",

  });

}



export async function performFactoryReset(data: FactoryResetPayload): Promise<{ success: boolean; message: string }> {

  return await fetchFromApi<{ success: boolean; message: string }>("/academic/factory-reset", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



// ==========================================

// WhatsApp Communication Foundation API

// ==========================================



export async function getWhatsAppSettings(): Promise<WhatsAppSettings> {

  return await fetchFromApi<WhatsAppSettings>("/whatsapp/settings");

}



export async function updateWhatsAppSettings(data: WhatsAppSettingsUpdate): Promise<WhatsAppSettings> {

  return await fetchFromApi<WhatsAppSettings>("/whatsapp/settings", {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function prepareWhatsAppReminder(data: WhatsAppReminderPreviewRequest): Promise<WhatsAppReminderResponse> {

  return await fetchFromApi<WhatsAppReminderResponse>("/whatsapp/prepare-reminder", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



// ==========================================

// Fee Voucher PDF Generation API

// ==========================================



/** Current UI language for backend PDF labels (en default). */
export function currentPdfLang(): "en" | "ur" {
  try {
    return normalizeLanguage(window.localStorage.getItem("sfm_language")) ?? "en";
  } catch {
    return "en";
  }
}

export async function generateFeeVoucher(data: VoucherGenerateRequest): Promise<VoucherGenerateResponse> {

  return await fetchFromApi<VoucherGenerateResponse>("/vouchers/generate", {

    method: "POST",

    body: JSON.stringify({ lang: currentPdfLang(), ...data }),

  });

}



export function getVoucherDownloadUrl(voucherId: string): string {

  const baseUrl = getApiBaseUrl();

  return `${baseUrl}/vouchers/download/${encodeURIComponent(voucherId)}`;

}



// ==========================================

// Student-First Two-Way Siblings API

// ==========================================



export async function searchStudentsForSiblings(search?: string, limit: number = 50): Promise<StudentSiblingItem[]> {

  const params = new URLSearchParams();

  if (search && search.trim()) params.append("search", search.trim());

  if (limit) params.append("limit", String(limit));

  const qs = params.toString();

  return await fetchFromApi<StudentSiblingItem[]>(`/siblings/search${qs ? `?${qs}` : ""}`);

}



export async function getStudentWithSiblings(studentId: number): Promise<StudentWithSiblings> {

  return await fetchFromApi<StudentWithSiblings>(`/siblings/student/${studentId}`);

}



export async function linkSiblings(studentId1: number, studentId2: number): Promise<StudentWithSiblings> {

  return await fetchFromApi<StudentWithSiblings>("/siblings/link", {

    method: "POST",

    body: JSON.stringify({ student_id_1: studentId1, student_id_2: studentId2 }),

  });

}



export async function unlinkSiblings(studentId1: number, studentId2: number): Promise<StudentWithSiblings> {

  return await fetchFromApi<StudentWithSiblings>("/siblings/unlink", {

    method: "POST",

    body: JSON.stringify({ student_id_1: studentId1, student_id_2: studentId2 }),

  });

}



export async function enrollSiblingStudent(anchorStudentId: number, data: StudentFormData): Promise<StudentWithSiblings> {

  return await fetchFromApi<StudentWithSiblings>("/siblings/enroll-sibling", {

    method: "POST",

    body: JSON.stringify({ anchor_student_id: anchorStudentId, student_data: data }),

  });

}



export async function applySiblingConcession(data: SiblingConcessionPayload): Promise<StudentSiblingItem> {

  return await fetchFromApi<StudentSiblingItem>("/siblings/concession", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



// ==========================================

// School Non-Student Expenses API

// ==========================================



export async function getExpenseCategories(activeOnly: boolean = false): Promise<ExpenseCategory[]> {

  return await fetchFromApi<ExpenseCategory[]>(`/expenses/categories${activeOnly ? "?active_only=true" : ""}`);

}



export async function createExpenseCategory(data: ExpenseCategoryCreatePayload): Promise<ExpenseCategory> {

  return await fetchFromApi<ExpenseCategory>("/expenses/categories", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateExpenseCategory(id: number, data: ExpenseCategoryUpdatePayload): Promise<ExpenseCategory> {

  return await fetchFromApi<ExpenseCategory>(`/expenses/categories/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function deleteExpenseCategory(id: number): Promise<{ success: boolean; message: string }> {

  return await fetchFromApi<{ success: boolean; message: string }>(`/expenses/categories/${id}`, {

    method: "DELETE",

  });

}



export async function getExpenses(params?: {

  search?: string;

  category_id?: number;

  payment_method?: string;

  academic_year_id?: number;

  start_date?: string;

  end_date?: string;

  page?: number;

  page_size?: number;

}): Promise<ExpenseListResponse> {

  const query = new URLSearchParams();

  if (params?.search && params.search.trim()) query.append("search", params.search.trim());

  if (params?.category_id) query.append("category_id", String(params.category_id));

  if (params?.payment_method && params.payment_method.trim() && params.payment_method !== "All") {

    query.append("payment_method", params.payment_method.trim());

  }

  if (params?.academic_year_id) query.append("academic_year_id", String(params.academic_year_id));

  if (params?.start_date) query.append("start_date", params.start_date);

  if (params?.end_date) query.append("end_date", params.end_date);

  if (params?.page) query.append("page", String(params.page));

  if (params?.page_size) query.append("page_size", String(params.page_size));



  const qs = query.toString();

  return await fetchFromApi<ExpenseListResponse>(`/expenses${qs ? `?${qs}` : ""}`);

}



export async function getExpenseSummary(params?: {

  academic_year_id?: number;

  start_date?: string;

  end_date?: string;

}): Promise<ExpenseSummaryResponse> {

  const query = new URLSearchParams();

  if (params?.academic_year_id) query.append("academic_year_id", String(params.academic_year_id));

  if (params?.start_date) query.append("start_date", params.start_date);

  if (params?.end_date) query.append("end_date", params.end_date);



  const qs = query.toString();

  return await fetchFromApi<ExpenseSummaryResponse>(`/expenses/summary${qs ? `?${qs}` : ""}`);

}



export async function getExpenseById(id: number): Promise<Expense> {

  return await fetchFromApi<Expense>(`/expenses/${id}`);

}



export async function createExpense(data: ExpenseCreatePayload): Promise<Expense> {

  return await fetchFromApi<Expense>("/expenses", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateExpense(id: number, data: ExpenseUpdatePayload): Promise<Expense> {

  return await fetchFromApi<Expense>(`/expenses/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function deleteExpense(id: number): Promise<{ success: boolean; message: string }> {

  return await fetchFromApi<{ success: boolean; message: string }>(`/expenses/${id}`, {

    method: "DELETE",

  });

}



/* ==========================================================================

   Voucher Customization Template Methods (Foundation)

   ========================================================================== */



export async function getVoucherTemplates(

  school_identifier: string = "default",

  template_type?: string

): Promise<VoucherTemplateListResponse> {

  const query = new URLSearchParams();

  if (school_identifier) query.append("school_identifier", school_identifier);

  if (template_type) query.append("template_type", template_type);

  const qs = query.toString();

  return await fetchFromApi<VoucherTemplateListResponse>(`/voucher-templates${qs ? `?${qs}` : ""}`);

}



export async function getActiveVoucherTemplate(

  school_identifier: string = "default",

  template_type: string = "FEE_VOUCHER"

): Promise<VoucherTemplate> {

  const query = new URLSearchParams();

  if (school_identifier) query.append("school_identifier", school_identifier);

  if (template_type) query.append("template_type", template_type);

  const qs = query.toString();

  return await fetchFromApi<VoucherTemplate>(`/voucher-templates/active${qs ? `?${qs}` : ""}`);

}



export async function getVoucherTemplateById(id: number): Promise<VoucherTemplate> {

  return await fetchFromApi<VoucherTemplate>(`/voucher-templates/${id}`);

}



export async function createVoucherTemplate(data: VoucherTemplateCreatePayload): Promise<VoucherTemplate> {

  return await fetchFromApi<VoucherTemplate>("/voucher-templates", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function updateVoucherTemplate(id: number, data: VoucherTemplateUpdatePayload): Promise<VoucherTemplate> {

  return await fetchFromApi<VoucherTemplate>(`/voucher-templates/${id}`, {

    method: "PUT",

    body: JSON.stringify(data),

  });

}



export async function setActiveVoucherTemplate(id: number): Promise<VoucherTemplate> {

  return await fetchFromApi<VoucherTemplate>(`/voucher-templates/${id}/set-active`, {

    method: "POST",

  });

}



export async function resetVoucherTemplate(id: number): Promise<VoucherTemplate> {

  return await fetchFromApi<VoucherTemplate>(`/voucher-templates/${id}/reset`, {

    method: "POST",

  });

}



export async function deleteVoucherTemplate(id: number): Promise<{ success: boolean; message: string }> {

  return await fetchFromApi<{ success: boolean; message: string }>(`/voucher-templates/${id}`, {

    method: "DELETE",

  });

}



export async function calculateVoucherLayoutFit(data: LayoutFitRequest): Promise<LayoutFitResponse> {

  return await fetchFromApi<LayoutFitResponse>("/voucher-templates/calculate-fit", {

    method: "POST",

    body: JSON.stringify(data),

  });

}



export async function previewCustomVoucherPDF(data: CustomVoucherPDFRequest): Promise<CustomVoucherPDFResponse> {

  return await fetchFromApi<CustomVoucherPDFResponse>("/voucher-templates/preview-pdf", {

    method: "POST",

    body: JSON.stringify({ lang: currentPdfLang(), ...data }),

    timeoutMs: 30000,

  });

}



export async function generateCustomVoucherPDF(data: CustomVoucherPDFRequest): Promise<CustomVoucherPDFResponse> {

  return await fetchFromApi<CustomVoucherPDFResponse>("/voucher-templates/generate-pdf", {

    method: "POST",

    body: JSON.stringify({ lang: currentPdfLang(), ...data }),

    timeoutMs: 60000,

  });

}



export function getCustomVoucherPDFDownloadUrl(fileId: string): string {

  const safeId = fileId.replace(/^preview_/, "preview_");

  const token = getAuthToken();

  const base = getApiBaseUrl();

  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";

  return `${base}/voucher-templates/download-pdf/${safeId}${tokenQuery}`;

}



export async function getFeeCollectionDashboard(params: {

  year?: number;

  month?: number;

  class_name?: string;

  section?: string;

} = {}): Promise<FeeCollectionDashboardMetrics> {

  const query = new URLSearchParams();

  if (params.year) query.append("year", String(params.year));

  if (params.month) query.append("month", String(params.month));

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.section && params.section !== "All") query.append("section", params.section);



  const qs = query.toString();

  return await fetchFromApi<FeeCollectionDashboardMetrics>(`/dashboard/fee-collection${qs ? `?${qs}` : ""}`);

}



export async function getFeeCollectionDrilldown(params: {

  drilldown_type: string;

  year?: number;

  month?: number;

  class_name?: string;

  section?: string;

  search?: string;

}): Promise<FeeCollectionDrilldownResponse> {

  const query = new URLSearchParams();

  query.append("drilldown_type", params.drilldown_type);

  if (params.year) query.append("year", String(params.year));

  if (params.month) query.append("month", String(params.month));

  if (params.class_name && params.class_name !== "All") query.append("class_name", params.class_name);

  if (params.section && params.section !== "All") query.append("section", params.section);

  if (params.search && params.search.trim()) query.append("search", params.search.trim());



  const qs = query.toString();

  return await fetchFromApi<FeeCollectionDrilldownResponse>(`/dashboard/fee-collection/drilldown?${qs}`);

}



export async function getBulkPaymentReceipts(req: BulkReceiptsRequest): Promise<BulkPaymentReceiptsResponse> {

  return await fetchFromApi<BulkPaymentReceiptsResponse>("/payments/bulk-receipts", {

    method: "POST",

    body: JSON.stringify(req),

    timeoutMs: 30000,

  });

}



export async function generateBulkReceiptsPDF(req: BulkReceiptsRequest): Promise<BulkReceiptPDFResponse> {

  return await fetchFromApi<BulkReceiptPDFResponse>("/payments/bulk-receipts/pdf", {

    method: "POST",

    body: JSON.stringify({ lang: currentPdfLang(), ...req }),

    timeoutMs: 60000,

  });

}



export function getBulkReceiptsPDFDownloadUrl(fileId: string): string {

  const cleanId = fileId.replace(/^receipts_/, "receipts_");

  const token = getAuthToken();

  const base = getApiBaseUrl();

  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";

  return `${base}/payments/bulk-receipts/download-pdf/${cleanId}${tokenQuery}`;

}













/** One-click cloud backup: download the full JSON backup bundle. */
export async function downloadBackupExport(): Promise<void> {
  const token = getAuthToken();
  const res = await fetchWithTimeout(`${getApiBaseUrl()}/backup/export`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
  }, 60000);
  if (!res.ok) {
    throw new Error(
      res.status === 403
        ? "Only the Administrator can download a backup."
        : "Backup could not be prepared. Please try again."
    );
  }
  const blob = await res.blob();
  const disposition = res.headers.get("content-disposition") || "";
  const match = disposition.match(/filename="([^"]+)"/);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = match ? match[1] : "school-fee-backup.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

// ==========================================
// Phase 2: backup restore, TOTP, student import, reports, receipt QR
// Response shapes are intentionally tolerant (index signatures) because
// these endpoints were built in parallel with this frontend.
// ==========================================

export type Phase2Record = Record<string, any>;

/** Multipart upload with the auth header (no JSON Content-Type). */
export async function uploadFormData<T>(endpoint: string, formData: FormData): Promise<T> {
  const token = getAuthToken();
  let res: Response;
  try {
    res = await fetchWithTimeout(`${getApiBaseUrl()}${endpoint}`, {
      method: "POST",
      body: formData,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      cache: "no-store",
    }, 60000);
  } catch (err: any) {
    throw new Error(err?.name === "AbortError"
      ? "This is taking longer than usual. Please wait a moment and try again."
      : "Cannot connect right now. Please check your internet and try again.");
  }
  if (!res.ok) {
    let message = "That could not be completed. Please check the file and try again.";
    try {
      const data = await res.json();
      if (typeof data?.detail === "string" && data.detail.length <= 300) message = data.detail;
    } catch { /* keep fallback */ }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

/** Authenticated binary fetch (template download, receipt QR image). */
export async function fetchBlobFromApi(endpoint: string): Promise<Blob> {
  const token = getAuthToken();
  const res = await fetchWithTimeout(`${getApiBaseUrl()}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
  });
  if (!res.ok) {
    const err = new Error(
      res.status === 403
        ? "You do not have permission to perform this action."
        : "That file could not be loaded. Please try again."
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return await res.blob();
}

// --- Backup restore from JSON bundle (admin) ---
export async function restoreBackupJson(bundle: unknown, dryRun: boolean): Promise<Phase2Record> {
  return await fetchFromApi<Phase2Record>("/backup/restore-json", {
    method: "POST",
    body: JSON.stringify({ bundle, confirm: "RESTORE", dry_run: dryRun }),
    timeoutMs: 120000,
  });
}

// --- Two-step verification (TOTP) ---
export async function getTotpStatus(): Promise<Phase2Record> {
  return await fetchFromApi<Phase2Record>("/auth/totp/status");
}
export async function setupTotp(): Promise<{ secret: string; otpauth_uri: string } & Phase2Record> {
  return await fetchFromApi<{ secret: string; otpauth_uri: string } & Phase2Record>("/auth/totp/setup", { method: "POST" });
}
export async function enableTotp(code: string): Promise<Phase2Record> {
  return await fetchFromApi<Phase2Record>("/auth/totp/enable", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}
export async function disableTotp(code: string): Promise<Phase2Record> {
  return await fetchFromApi<Phase2Record>("/auth/totp/disable", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

// --- Student bulk import ---
export async function downloadStudentImportTemplate(): Promise<void> {
  const blob = await fetchBlobFromApi("/students/import/template");
  const isCsv = blob.type.includes("csv") || blob.type.includes("text");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = isCsv ? "student-import-template.csv" : "student-import-template.xlsx";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
export async function previewStudentImport(file: File): Promise<Phase2Record> {
  const formData = new FormData();
  formData.append("file", file);
  return await uploadFormData<Phase2Record>("/students/import/preview", formData);
}
export type StudentImportMode = "skip_duplicates" | "update";
export async function importStudents(file: File, mode: StudentImportMode): Promise<Phase2Record> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("mode", mode);
  return await uploadFormData<Phase2Record>("/students/import", formData);
}

// --- Phase 2 reports ---
export async function getMonthComparisonReport(): Promise<Phase2Record> {
  return await fetchFromApi<Phase2Record>("/reports/month-comparison");
}
export async function getClassCollectionReport(): Promise<Phase2Record> {
  return await fetchFromApi<Phase2Record>("/reports/class-collection");
}
export async function getDailyCashSummary(date?: string): Promise<Phase2Record> {
  const qs = date ? `?date=${encodeURIComponent(date)}` : "";
  return await fetchFromApi<Phase2Record>(`/reports/daily-cash-summary${qs}`);
}

// --- Receipt QR + WhatsApp receipt ---
/** Fetches the QR SVG with auth and returns an object URL (caller revokes). */
export async function fetchReceiptQrObjectUrl(paymentId: number): Promise<string> {
  const blob = await fetchBlobFromApi(`/payments/${paymentId}/receipt-qr.svg`);
  return URL.createObjectURL(blob);
}
export async function getWhatsAppReceiptUrl(paymentId: number): Promise<{ url: string }> {
  return await fetchFromApi<{ url: string }>(`/payments/${paymentId}/whatsapp-receipt`);
}

// --- Phase 4B: Attendance + Exams/Results ---
export type Phase4BRecord = Record<string, any>;
export async function getAttendanceDay(className: string, date: string, section?: string): Promise<Phase4BRecord> {
  const qs = new URLSearchParams({ class_name: className, attendance_date: date });
  if (section) qs.append("section", section);
  return await fetchFromApi<Phase4BRecord>(`/attendance/day?${qs}`);
}
export async function markAttendance(payload: Phase4BRecord): Promise<Phase4BRecord> {
  return await fetchFromApi<Phase4BRecord>("/attendance/mark", { method: "POST", body: JSON.stringify(payload) });
}
export async function getAttendanceMonthly(className: string, month: string, section?: string): Promise<Phase4BRecord> {
  const qs = new URLSearchParams({ class_name: className, month });
  if (section) qs.append("section", section);
  return await fetchFromApi<Phase4BRecord>(`/attendance/monthly-summary?${qs}`);
}
export async function getAbsentList(date: string, className?: string): Promise<Phase4BRecord> {
  const qs = new URLSearchParams({ attendance_date: date });
  if (className) qs.append("class_name", className);
  return await fetchFromApi<Phase4BRecord>(`/attendance/absent?${qs}`);
}
export async function getExamTerms(): Promise<Phase4BRecord[]> {
  return await fetchFromApi<Phase4BRecord[]>("/exams/terms");
}
export async function createExamTerm(payload: Phase4BRecord): Promise<Phase4BRecord> {
  return await fetchFromApi<Phase4BRecord>("/exams/terms", { method: "POST", body: JSON.stringify(payload) });
}
export async function getExamSubjects(termId: number, className?: string): Promise<Phase4BRecord[]> {
  const qs = new URLSearchParams({ exam_term_id: String(termId) });
  if (className) qs.append("class_name", className);
  return await fetchFromApi<Phase4BRecord[]>(`/exams/subjects?${qs}`);
}
export async function createExamSubject(payload: Phase4BRecord): Promise<Phase4BRecord> {
  return await fetchFromApi<Phase4BRecord>("/exams/subjects", { method: "POST", body: JSON.stringify(payload) });
}
export async function getMarksSheet(subjectId: number): Promise<Phase4BRecord> {
  return await fetchFromApi<Phase4BRecord>(`/exams/marks-sheet?exam_subject_id=${subjectId}`);
}
export async function saveMarks(payload: Phase4BRecord): Promise<Phase4BRecord> {
  return await fetchFromApi<Phase4BRecord>("/exams/marks", { method: "POST", body: JSON.stringify(payload) });
}
export async function getExamResults(termId: number, className: string, section?: string): Promise<Phase4BRecord> {
  const qs = new URLSearchParams({ exam_term_id: String(termId), class_name: className });
  if (section) qs.append("section", section);
  return await fetchFromApi<Phase4BRecord>(`/exams/results?${qs}`);
}
export async function fetchResultCardObjectUrl(studentId: number, termId: number): Promise<string> {
  const blob = await fetchBlobFromApi(`/exams/result-card/${studentId}.pdf?exam_term_id=${termId}&lang=${currentPdfLang()}`);
  return URL.createObjectURL(blob);
}

// --- Phase 5: Homework diary + leave applications (staff side) ---
export type Phase5Record = Record<string, any>;
export async function getHomework(params?: Phase5Record): Promise<Phase5Record[]> {
  const qs = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") qs.append(k, String(v));
  });
  const suffix = qs.toString() ? `?${qs}` : "";
  return await fetchFromApi<Phase5Record[]>(`/homework${suffix}`);
}
export async function createHomework(payload: Phase5Record): Promise<Phase5Record> {
  return await fetchFromApi<Phase5Record>("/homework", { method: "POST", body: JSON.stringify(payload) });
}
export async function updateHomework(id: number, payload: Phase5Record): Promise<Phase5Record> {
  return await fetchFromApi<Phase5Record>(`/homework/${id}`, { method: "PUT", body: JSON.stringify(payload) });
}
export async function deleteHomework(id: number): Promise<Phase5Record> {
  return await fetchFromApi<Phase5Record>(`/homework/${id}`, { method: "DELETE" });
}
export async function getLeaveApplications(statusFilter?: string): Promise<Phase5Record[]> {
  const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
  return await fetchFromApi<Phase5Record[]>(`/leave-applications${qs}`);
}
export async function decideLeaveApplication(id: number, decision: string, adminNote?: string): Promise<Phase5Record> {
  return await fetchFromApi<Phase5Record>(`/leave-applications/${id}/decision`, {
    method: "POST",
    body: JSON.stringify({ decision, admin_note: adminNote || undefined }),
  });
}
