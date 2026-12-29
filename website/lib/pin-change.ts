/**
 * Forced PIN change + per-school username login (Phase 2, defensive).
 *
 * Assumed backend contract (absence of every field below = today's
 * behaviour, nothing changes):
 * - Login and /me responses may carry `must_change_pin: true`
 *   (top level or on the user object; `pin_change_required` and
 *   `mustChangePin` are also accepted).
 * - Change PIN: POST /auth/change-pin (staff), /teacher/change-pin,
 *   /student/change-pin, /parent/change-pin with the session token
 *   and JSON { current_pin, new_pin, confirm_pin }. Success is any
 *   2xx; a fresh `access_token` in the reply replaces the old one.
 * - Ambiguous username across schools: login fails with a detail
 *   mentioning the school code/slug (or error code
 *   `school_code_required`); retrying with `school_code` (and
 *   `school_slug`, same value) in the login body succeeds.
 */
import { fetchWithTimeout, getApiBaseUrl, getAuthToken } from "@/lib/api";

export function mustChangePin(data: any): boolean {
  if (!data) return false;
  const flag = (o: any) =>
    o?.must_change_pin === true ||
    o?.pin_change_required === true ||
    o?.mustChangePin === true;
  return flag(data) || flag(data.user);
}

export function needsSchoolCode(err: any): boolean {
  const code = String(err?.code || err?.error_code || "");
  if (/school_code_required|ambiguous/i.test(code)) return true;
  const msg = String(err?.message || err?.detail || "");
  return /school[_ ]?(code|slug)|multiple schools|which school|ambiguous/i.test(msg);
}

export async function changePin(
  endpoint: string,
  token: string | null,
  currentPin: string,
  newPin: string,
): Promise<any> {
  const bearer = token || getAuthToken();
  const res = await fetchWithTimeout(`${getApiBaseUrl()}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    body: JSON.stringify({
      current_pin: currentPin,
      new_pin: newPin,
      confirm_pin: newPin,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data?.detail === "string" ? data.detail : "";
    throw new Error(detail || "PIN could not be changed. Please try again.");
  }
  return data;
}
