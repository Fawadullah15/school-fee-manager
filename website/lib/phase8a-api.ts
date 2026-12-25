/** Phase 8A API client: homework submissions/evaluation, birthday alerts,
 * notifications centre, PWA push subscription storage.
 *
 * Free push limits: Web Push has no per-message fee (browser-vendor push
 * services), but needs HTTPS, a self-generated VAPID keypair, per-device
 * user permission, and on iOS an installed PWA (16.4+). Payloads are
 * ~4 KB max, delivery is best-effort/TTL-bound with no receipts, and
 * subscriptions expire. This phase stores subscriptions and previews the
 * exact payload a sender would use; nothing is sent and nothing is paid.
 * The in-app notifications centre is the source of truth. */
import { fetchFromApi } from "@/lib/api";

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

// Homework submissions / evaluation
export const submitHomeworkParent = (b: Rec) =>
  post("/homework-submissions/parent", b);
export const myHomeworkParent = () =>
  fetchFromApi<Rec[]>("/homework-submissions/parent/mine");
export const submitHomeworkStudent = (b: Rec) =>
  post("/homework-submissions/student", b);
export const myHomeworkStudent = () =>
  fetchFromApi<Rec[]>("/homework-submissions/student/mine");
export const listSubmissions = (p?: Rec) =>
  fetchFromApi<Rec[]>(`/homework-submissions${qs(p)}`);
export const recordSubmission = (b: Rec) =>
  post("/homework-submissions/record", b);
export const evaluateSubmission = (id: number, b: Rec) =>
  post(`/homework-submissions/${id}/evaluate`, b);
export const teacherSubmissions = () =>
  fetchFromApi<Rec[]>("/homework-submissions/teacher");
export const teacherEvaluateSubmission = (id: number, b: Rec) =>
  post(`/homework-submissions/teacher/${id}/evaluate`, b);
export const homeworkReport = (p: Rec) =>
  fetchFromApi<Rec>(`/homework-submissions/report${qs(p)}`);

// Birthdays
export const getBirthdays = (p?: Rec) =>
  fetchFromApi<Rec>(`/birthdays${qs(p)}`);
export const setStaffBirthday = (staffId: number, b: Rec) =>
  put(`/birthdays/staff/${staffId}`, b);
export const deleteStaffBirthday = (staffId: number) =>
  del(`/birthdays/staff/${staffId}`);
export const generateBirthdayNotices = (b: Rec = {}) =>
  post("/birthdays/generate-notices", b);

// Notifications centre (audience = staff | parent | student | teacher)
export const createNotification = (b: Rec) => post("/notifications", b);
export const deleteNotification = (id: number) => del(`/notifications/${id}`);
export const getInbox = (audience: string, p?: Rec) =>
  fetchFromApi<Rec[]>(`/notifications/${audience}${qs(p)}`);
export const getUnreadCount = (audience: string) =>
  fetchFromApi<Rec>(`/notifications/${audience}/unread-count`);
export const markNotificationRead = (audience: string, id: number) =>
  post(`/notifications/${audience}/${id}/read`);
export const markAllNotificationsRead = (audience: string) =>
  post(`/notifications/${audience}/read-all`);
export const generateFeeAlerts = (b: Rec = {}) =>
  post("/notifications/generate/fee-alerts", b);
export const generateAbsenceAlerts = (b: Rec = {}) =>
  post("/notifications/generate/absence-alerts", b);
export const generateExamAlerts = (b: Rec = {}) =>
  post("/notifications/generate/exam-alerts", b);

// PWA push: subscription storage + payload preview (no sending)
export const subscribePush = (audience: string, b: Rec) =>
  post(`/notifications/push/${audience}`, b);
export const myPushSubscriptions = () =>
  fetchFromApi<Rec[]>("/notifications/push/staff");
export const deletePushSubscription = (id: number) =>
  del(`/notifications/push/staff/${id}`);
export const getVapidPublicKey = () =>
  fetchFromApi<Rec>("/notifications/push/vapid-public-key");
export const previewPushPayload = (notificationId: number) =>
  post("/notifications/push/payload-preview", {
    notification_id: notificationId,
  });

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** Ask permission, subscribe via the service worker, store server-side.
 * Returns a plain-language result; never throws for expected limits. */
export async function enablePushNotifications(
  audience: string = "staff"
): Promise<{ ok: boolean; message: string }> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)
      || !("PushManager" in window)) {
    return { ok: false, message: "Push is not supported in this browser. "
      + "On iPhone, install the app to the Home Screen first (iOS 16.4+)." };
  }
  const vapid = await getVapidPublicKey().catch(() => null);
  if (!vapid?.configured || !vapid.public_key) {
    return { ok: false, message: "Push keys are not set up yet (free "
      + "VAPID keypair needed). In-app notifications still work." };
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return { ok: false, message: "Notification permission was not granted." };
  }
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapid.public_key),
  });
  const json = subscription.toJSON();
  await subscribePush(audience, {
    endpoint: json.endpoint,
    keys: json.keys,
    user_agent: navigator.userAgent,
  });
  return { ok: true, message: "This device is subscribed for push alerts." };
}
