/** Phase 7D API client: accounts, email, chat, front-office, store, hostel,
 * report builder, backup schedule, API keys, help centre. */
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

// Accounts
export const seedChart = () => post("/accounts/chart/seed");
export const getChart = (p?: Rec) => fetchFromApi<Rec[]>(`/accounts/chart${qs(p)}`);
export const createAccount = (b: Rec) => post("/accounts/chart", b);
export const getJournal = (p?: Rec) => fetchFromApi<Rec[]>(`/accounts/journal${qs(p)}`);
export const createJournal = (b: Rec) => post("/accounts/journal", b);
export const voidJournal = (id: number) => post(`/accounts/journal/${id}/void`);
export const getTrialBalance = () => fetchFromApi<Rec>("/accounts/trial-balance");
export const getIncomeStatement = (p?: Rec) =>
  fetchFromApi<Rec>(`/accounts/income-statement${qs(p)}`);
export const getBalanceSheet = () => fetchFromApi<Rec>("/accounts/balance-sheet");

// Email templates / queue (mailto, no paid sending)
export const getEmailTemplates = () => fetchFromApi<Rec[]>("/email/templates");
export const createEmailTemplate = (b: Rec) => post("/email/templates", b);
export const deleteEmailTemplate = (id: number) => del(`/email/templates/${id}`);
export const getEmailQueue = (p?: Rec) => fetchFromApi<Rec[]>(`/email/queue${qs(p)}`);
export const queueEmail = (b: Rec) => post("/email/queue", b);
export const markEmailSent = (id: number) => post(`/email/queue/${id}/mark-sent`);

// Chat
export const getChannels = () => fetchFromApi<Rec[]>("/chat/channels");
export const createChannel = (b: Rec) => post("/chat/channels", b);
export const getMessages = (channelId: number, sinceId?: number) =>
  fetchFromApi<Rec[]>(`/chat/channels/${channelId}/messages${qs({ since_id: sinceId })}`);
export const postMessage = (channelId: number, b: Rec) =>
  post(`/chat/channels/${channelId}/messages`, b);
export const deleteMessage = (id: number) => del(`/chat/messages/${id}`);

// Parent <-> office chat (role separation; staff side)
export const getOfficeChatThreads = () =>
  fetchFromApi<Rec[]>("/office-chat/threads");
export const getOfficeChatMessages = (threadId: number) =>
  fetchFromApi<Rec[]>(`/office-chat/threads/${threadId}/messages`);
export const replyOfficeChat = (threadId: number, body: string) =>
  post(`/office-chat/threads/${threadId}/messages`, { body });
export const closeOfficeChat = (threadId: number) =>
  post(`/office-chat/threads/${threadId}/close`);

// Front office
export const getFrontOfficeLogs = (p?: Rec) =>
  fetchFromApi<Rec[]>(`/front-office/logs${qs(p)}`);
export const createFrontOfficeLog = (b: Rec) => post("/front-office/logs", b);
export const updateFrontOfficeLog = (id: number, b: Rec) => put(`/front-office/logs/${id}`, b);
export const getFrontOfficeSummary = () => fetchFromApi<Rec>("/front-office/summary");

// Store / POS
export const getProducts = (p?: Rec) => fetchFromApi<Rec[]>(`/store/products${qs(p)}`);
export const createProduct = (b: Rec) => post("/store/products", b);
export const updateProduct = (id: number, b: Rec) => put(`/store/products/${id}`, b);
export const getSales = (p?: Rec) => fetchFromApi<Rec[]>(`/store/sales${qs(p)}`);
export const createSale = (b: Rec) => post("/store/sales", b);
export const getStoreSummary = () => fetchFromApi<Rec>("/store/summary");

// Hostel
export const getDorms = () => fetchFromApi<Rec[]>("/hostel/dorms");
export const createDorm = (b: Rec) => post("/hostel/dorms", b);
export const getRooms = (p?: Rec) => fetchFromApi<Rec[]>(`/hostel/rooms${qs(p)}`);
export const createRoom = (b: Rec) => post("/hostel/rooms", b);
export const getAllocations = (p?: Rec) => fetchFromApi<Rec[]>(`/hostel/allocations${qs(p)}`);
export const createAllocation = (b: Rec) => post("/hostel/allocations", b);
export const checkoutAllocation = (id: number) => post(`/hostel/allocations/${id}/checkout`);
export const getHostelSummary = () => fetchFromApi<Rec>("/hostel/summary");

// Report builder
export const getReportDatasets = () => fetchFromApi<Rec[]>("/report-builder/datasets");
export const runReport = (b: Rec) => post("/report-builder/run", b);
export const exportReport = (b: Rec) => post("/report-builder/export", b);
export const getReportDefinitions = () => fetchFromApi<Rec[]>("/report-builder/definitions");
export const createReportDefinition = (b: Rec) => post("/report-builder/definitions", b);
export const runReportDefinition = (id: number) => post(`/report-builder/definitions/${id}/run`);
export const deleteReportDefinition = (id: number) => del(`/report-builder/definitions/${id}`);

// Backup schedule
export const getBackupSchedule = () => fetchFromApi<Rec>("/backup-schedule");
export const updateBackupSchedule = (b: Rec) => put("/backup-schedule", b);
export const checkBackupDue = () => fetchFromApi<Rec>("/backup-schedule/check");
export const markBackupDone = () => post("/backup-schedule/mark-done");

// API keys + docs
export const getApiKeys = () => fetchFromApi<Rec[]>("/api-keys");
export const createApiKey = (b: Rec) => post("/api-keys", b);
export const revokeApiKey = (id: number) => post(`/api-keys/${id}/revoke`);
export const getApiDocs = () => fetchFromApi<Rec>("/api-keys/docs");

// Help centre
export const seedHelp = () => post("/help/seed");
export const getHelpArticles = (p?: Rec) => fetchFromApi<Rec[]>(`/help/articles${qs(p)}`);
export const createHelpArticle = (b: Rec) => post("/help/articles", b);
export const deleteHelpArticle = (id: number) => del(`/help/articles/${id}`);
