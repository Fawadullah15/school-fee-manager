/** Phase 7A: teacher/student portals, custom roles, auto credentials,
 * login report, IP allow/block.
 *
 * Staff/admin calls use the shared fetchFromApi (staff token). Portal
 * calls use their OWN token storage and never the staff token, mirroring
 * the parent portal.
 */
import { fetchFromApi, fetchWithTimeout, getApiBaseUrl } from "@/lib/api";

export type Rec = Record<string, any>;
const post = (url: string, body: Rec) =>
  fetchFromApi<Rec>(url, { method: "POST", body: JSON.stringify(body) });

// --- Portal (teacher/student) direct fetch with portal token --------------
export async function portalFetch<T>(
  path: string, token?: string, init?: RequestInit,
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
    throw new Error(
      typeof data?.detail === "string" ? data.detail
        : "Something went wrong. Please try again or contact the school office.");
  }
  return data as T;
}

export const teacherLogin = (username: string, pin: string, school_slug?: string) =>
  portalFetch<Rec>("/phase7a/teacher/login", undefined, {
    method: "POST",
    body: JSON.stringify({ username, pin, school_slug: school_slug || null }),
  });
export const studentLogin = (username: string, pin: string, school_slug?: string) =>
  portalFetch<Rec>("/phase7a/student/login", undefined, {
    method: "POST",
    body: JSON.stringify({ username, pin, school_slug: school_slug || null }),
  });

// --- Admin: accounts, assignments, credentials ----------------------------
export const getTeacherAccounts = () => fetchFromApi<Rec[]>("/phase7a/teacher-accounts");
export const getStudentAccounts = () => fetchFromApi<Rec[]>("/phase7a/student-accounts");
export const setTeacherAccountActive = (id: number, is_active: boolean) =>
  fetchFromApi<Rec>(`/phase7a/teacher-accounts/${id}`, {
    method: "PATCH", body: JSON.stringify({ is_active }) });
export const setStudentAccountActive = (id: number, is_active: boolean) =>
  fetchFromApi<Rec>(`/phase7a/student-accounts/${id}`, {
    method: "PATCH", body: JSON.stringify({ is_active }) });
export const getTeacherAssignments = () =>
  fetchFromApi<Rec[]>("/phase7a/teacher-assignments");
export const createTeacherAssignment = (b: Rec) => post("/phase7a/teacher-assignments", b);
export const deleteTeacherAssignment = (id: number) =>
  fetchFromApi<Rec>(`/phase7a/teacher-assignments/${id}`, { method: "DELETE" });
/** Returns the new PIN exactly once — show it, never store it. */
export const generateCredentials = (b: Rec) => post("/phase7a/credentials/generate", b);
/** Class-wise bulk issue; PINs in `slips` are shown exactly once. */
export const generateCredentialsBulk = (b: Rec) =>
  post("/phase7a/credentials/bulk", b);
export const getParentAccounts = () =>
  fetchFromApi<Rec[]>("/phase7a/parent-accounts");
export const setParentAccountActive = (id: number, is_active: boolean) =>
  fetchFromApi<Rec>(`/phase7a/parent-accounts/${id}`, {
    method: "PATCH", body: JSON.stringify({ is_active }) });

// --- Custom roles / permissions -------------------------------------------
export const getPermissionCatalog = () =>
  fetchFromApi<Rec[]>("/phase7a/permissions/catalog");
export const getMyPermissions = () => fetchFromApi<Rec>("/phase7a/permissions/me");
export const checkPermission = (permission: string) =>
  fetchFromApi<Rec>(`/phase7a/permissions/check?permission=${encodeURIComponent(permission)}`);
export const getCustomRoles = () => fetchFromApi<Rec[]>("/phase7a/roles");
export const createCustomRole = (b: Rec) => post("/phase7a/roles", b);
export const updateCustomRole = (id: number, b: Rec) =>
  fetchFromApi<Rec>(`/phase7a/roles/${id}`, { method: "PATCH", body: JSON.stringify(b) });
export const deleteCustomRole = (id: number) =>
  fetchFromApi<Rec>(`/phase7a/roles/${id}`, { method: "DELETE" });
export const getRoleUsers = (id: number) => fetchFromApi<Rec[]>(`/phase7a/roles/${id}/users`);
export const assignCustomRole = (id: number, user_id: number) =>
  post(`/phase7a/roles/${id}/assign`, { user_id });
export const unassignCustomRole = (id: number, user_id: number) =>
  fetchFromApi<Rec>(`/phase7a/roles/${id}/assign/${user_id}`, { method: "DELETE" });

// --- Login report + IP filter ---------------------------------------------
export const getLoginAttempts = (actor_type?: string) =>
  fetchFromApi<Rec[]>(`/phase7a/login-attempts?limit=100${
    actor_type ? `&actor_type=${encodeURIComponent(actor_type)}` : ""}`);
export const getLoginSummary = (days = 7) =>
  fetchFromApi<Rec>(`/phase7a/login-attempts/summary?days=${days}`);
export const getIpFilter = () => fetchFromApi<Rec>("/phase7a/ip-filter");
export const updateIpFilter = (enabled: boolean, mode: string) =>
  fetchFromApi<Rec>("/phase7a/ip-filter", {
    method: "PUT", body: JSON.stringify({ enabled, mode }) });
export const createIpRule = (b: Rec) => post("/phase7a/ip-filter/rules", b);
export const deleteIpRule = (id: number) =>
  fetchFromApi<Rec>(`/phase7a/ip-filter/rules/${id}`, { method: "DELETE" });
export const checkIp = (ip_address: string) => post("/phase7a/ip-filter/check", { ip_address });
