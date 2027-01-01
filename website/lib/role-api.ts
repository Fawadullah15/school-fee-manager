/**
 * Role API client (R2 UI side, R3+R5 shells).
 *
 * Strategy: call the role API groups first; if they are not there yet
 * (404 / 405 / 501, older backend) fall back to the existing portal
 * endpoint that already works in production. Writes only fall back on
 * those "not implemented" statuses, never on network errors, so a
 * request is never silently submitted twice. Where no existing
 * endpoint exists, `UnavailableError` is thrown and the shell shows a
 * calm "not switched on yet" empty state instead of an error.
 *
 * ACTUAL BACKEND ROUTES (desktop app/backend/app/api/v1/endpoints/
 * role_portals.py, mounted in api.py; base URL already ends /api/v1):
 *
 * Teacher (teacher token): POST /teacher/login, GET /teacher/me|home|
 *   classes|students|timetable|attendance|homework|homework-submissions|
 *   exams/subjects|exams/marks|notices|leave|payslips|notifications;
 *   POST /teacher/attendance|homework|notices,
 *   POST /teacher/homework-submissions/{id}/evaluate
 *     {status:"evaluated"|"returned", marks_obtained?, total_marks?, remarks?},
 *   POST /teacher/exams/marks {exam_subject_id, marks:[{student_id,
 *     marks_obtained, is_absent}]} (sheet: GET /teacher/exams/marks?
 *     exam_subject_id=..; subjects: GET /teacher/exams/subjects).
 * Student (student token): POST /student/login, GET /student/me|home|
 *   timetable|attendance|fees|results|homework|homework/submissions|
 *   notices|study-material|services|leave|notifications;
 *   POST /student/homework/submit {homework_entry_id, submission_text}.
 *   Attendance: {present,absent,leave,marked_days,
 *   attendance_percentage,records:[{date,status}]} (normalized below).
 *   Library rides on GET /student/services -> {transport, library:
 *   [{book,author,issue_date,due_date,is_overdue,...}], hostel}.
 *   No student exam-list endpoint exists: Exams tab lists nothing and
 *   keeps the existing /online-exams/by-code/* flow.
 * Parent (parent token; office collection only, chat = office):
 *   POST /parent/login, GET /parent/me|home|children|children/{id}|
 *   children/{id}/attendance|children/{id}/results|
 *   children/{id}/homework|children/{id}/services|homework|notices|
 *   leave|notifications|chat/threads|chat/threads/{id}/messages;
 *   POST /parent/leave, /parent/leave/{id}/cancel,
 *   POST /parent/chat/messages {body, student_id?, subject?}
 *     -> {thread, message}; messages {sender_type:"parent"|"staff"}.
 *   Staff side of chat: /office-chat/threads* (admin shell, not here).
 *
 * Existing fallbacks (older backend): /parent-portal/*,
 * /phase7a/teacher/*, /phase7a/student/*, /homework-submissions/*
 * (portal token), /online-exams/by-code/* (public by code).
 */
import { fetchWithTimeout, getApiBaseUrl } from "@/lib/api";

export type Rec = Record<string, any>;

export class ApiError extends Error {
  status: number;
  /** Structured backend detail (e.g. blueprint {message, section,
   *  available, needed}) preserved so the UI can map it to a clear
   *  message in the selected language instead of a generic toast. */
  detail?: unknown;
  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

/** Feature exists in UI but the backend endpoint is not live yet. */
export class UnavailableError extends Error {
  constructor() {
    super("unavailable");
  }
}

const NOT_IMPLEMENTED = new Set([404, 405, 501]);

export async function portalFetch<T>(
  path: string,
  token?: string,
  init?: RequestInit,
): Promise<T> {
  const res = await fetchWithTimeout(`${getApiBaseUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.detail;
    throw new ApiError(
      typeof detail === "string"
        ? detail
        : typeof detail?.message === "string"
          ? detail.message
          : "Something went wrong. Please try again or contact the school office.",
      res.status,
      detail,
    );
  }
  return data as T;
}

const post = (body: Rec): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});

/**
 * Try the new role endpoint; on "not implemented" use the existing
 * portal endpoint. `fallback === null` means no existing endpoint:
 * throws UnavailableError so the UI can show its empty state.
 */
export async function roleCall<T>(
  primary: () => Promise<T>,
  fallback: (() => Promise<T>) | null,
): Promise<T> {
  try {
    return await primary();
  } catch (err) {
    if (err instanceof ApiError && NOT_IMPLEMENTED.has(err.status)) {
      if (fallback) return fallback();
      throw new UnavailableError();
    }
    throw err;
  }
}

/** Tolerate bare arrays and {items|results|data:[...]} wrappers. */
export function asList<T = Rec>(data: any): T[] {
  if (Array.isArray(data)) return data as T[];
  for (const key of ["items", "results", "data", "students", "children"]) {
    if (Array.isArray(data?.[key])) return data[key] as T[];
  }
  return [];
}

export const qs = (params: Rec) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") q.append(k, String(v));
  });
  const s = q.toString();
  return s ? `?${s}` : "";
};

export { post as postBody };

/** ?demo=1 → labelled sample data, no API calls (screenshots/preview). */
export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("demo") === "1";
}

/** ?tab=homework deep link / screenshot entry point. */
export function initialTab(valid: string[], fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const tab = new URLSearchParams(window.location.search).get("tab") || "";
  return valid.includes(tab) ? tab : fallback;
}

/** ?lang=ur|en explicit choice (screenshots, shared links). */
export function langParam(): "en" | "ur" | null {
  if (typeof window === "undefined") return null;
  const lang = new URLSearchParams(window.location.search).get("lang");
  return lang === "ur" || lang === "en" ? lang : null;
}

/** Backend attendance {marked_days, attendance_percentage, records}
 *  -> shell shape {total, percent, days}. Demo/legacy shape passes. */
export function normalizeAttendance(data: Rec | null | undefined): Rec | null {
  if (!data) return null;
  return {
    ...data,
    total: data.total ?? data.marked_days ?? 0,
    percent: data.percent ?? data.attendance_percentage ?? null,
    days: data.days ?? data.records ?? [],
  };
}

/** Backend submission {status:submitted|evaluated|returned,
 *  marks_obtained, total_marks, remarks} -> shell {status, grade,
 *  feedback}. Demo/legacy grade+feedback passes through. */
export function normalizeSubmission(sub: Rec | null | undefined): Rec | null {
  if (!sub) return null;
  const grade =
    sub.grade ??
    (sub.marks_obtained != null
      ? `${sub.marks_obtained}${sub.total_marks != null ? `/${sub.total_marks}` : ""}`
      : null);
  return { ...sub, grade, feedback: sub.feedback ?? sub.remarks ?? null };
}

export const rs = (n: number | null | undefined) =>
  `Rs ${Number(n || 0).toLocaleString("en-PK")}`;

export const todayISO = () => new Date().toISOString().slice(0, 10);

/** Monday..Sunday names as the timetable API returns them. */
export function todayName(): string {
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][
    new Date().getDay()
  ];
}

export function fmtDate(value?: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? String(value)
    : d.toLocaleDateString("en-PK", { day: "numeric", month: "short", year: "numeric" });
}

/** Optional-module state for portal tabs (hidden modules stay out). */
export async function fetchPortalModules(
  token: string, demo: boolean,
): Promise<Record<string, boolean>> {
  if (demo || !token) return {};
  try {
    const r = await portalFetch<{ modules: Record<string, boolean> }>(
      "/customization/modules/portal", token);
    return r.modules || {};
  } catch { return {}; }
}
