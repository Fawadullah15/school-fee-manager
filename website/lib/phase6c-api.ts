/** Phase 6C: Library + Inventory API client (uses shared fetchFromApi). */
import { fetchFromApi } from "@/lib/api";

export type Rec = Record<string, any>;

const qs = (params?: Rec) => {
  const q = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") q.append(k, String(v));
  });
  return q.toString() ? `?${q}` : "";
};
const post = (url: string, body: Rec) =>
  fetchFromApi<Rec>(url, { method: "POST", body: JSON.stringify(body) });
const put = (url: string, body: Rec) =>
  fetchFromApi<Rec>(url, { method: "PUT", body: JSON.stringify(body) });

// Library
export const getBooks = (p?: Rec) => fetchFromApi<Rec[]>(`/library/books${qs(p)}`);
export const createBook = (b: Rec) => post("/library/books", b);
export const updateBook = (id: number, b: Rec) => put(`/library/books/${id}`, b);
export const deleteBook = (id: number) =>
  fetchFromApi<Rec>(`/library/books/${id}`, { method: "DELETE" });
export const getBookAvailability = (id: number) =>
  fetchFromApi<Rec>(`/library/books/${id}/availability`);
export const getMembers = (p?: Rec) => fetchFromApi<Rec[]>(`/library/members${qs(p)}`);
export const createMember = (b: Rec) => post("/library/members", b);
export const updateMember = (id: number, b: Rec) => put(`/library/members/${id}`, b);
export const issueBook = (b: Rec) => post("/library/issues", b);
export const returnBook = (issueId: number, b: Rec = {}) =>
  post(`/library/issues/${issueId}/return`, b);
export const getIssues = (p?: Rec) => fetchFromApi<Rec[]>(`/library/issues${qs(p)}`);
export const getIssuedBooks = () => fetchFromApi<Rec[]>("/library/issues/issued");
export const getOverdueBooks = () => fetchFromApi<Rec[]>("/library/issues/overdue");
export const getLibrarySummary = () => fetchFromApi<Rec>("/library/summary");

// Inventory
export const getInvCategories = () => fetchFromApi<Rec[]>("/inventory/categories");
export const createInvCategory = (b: Rec) => post("/inventory/categories", b);
export const getSuppliers = () => fetchFromApi<Rec[]>("/inventory/suppliers");
export const createSupplier = (b: Rec) => post("/inventory/suppliers", b);
export const getItems = (p?: Rec) => fetchFromApi<Rec[]>(`/inventory/items${qs(p)}`);
export const createItem = (b: Rec) => post("/inventory/items", b);
export const updateItem = (id: number, b: Rec) => put(`/inventory/items/${id}`, b);
export const deleteItem = (id: number) =>
  fetchFromApi<Rec>(`/inventory/items/${id}`, { method: "DELETE" });
export const getLowStock = () => fetchFromApi<Rec[]>("/inventory/items/low-stock");
export const recordMovement = (itemId: number, b: Rec) =>
  post(`/inventory/items/${itemId}/movements`, b);
export const getMovements = (p?: Rec) =>
  fetchFromApi<Rec[]>(`/inventory/movements${qs(p)}`);
export const getSales = (p?: Rec) => fetchFromApi<Rec>(`/inventory/sales${qs(p)}`);
export const getInventorySummary = () => fetchFromApi<Rec>("/inventory/summary");
