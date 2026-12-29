/**
 * School support contact (Phase 2). Configurable per school; never
 * invented. Resolution order, all defensive:
 * 1. GET /settings/support-contact { phone, email, whatsapp }
 *    (backend stream is adding this setting).
 * 2. support_phone / support_email / support_whatsapp fields on
 *    GET /school-profile, if the backend exposes them there.
 * 3. Last-known cached value (public/help screens before sign-in).
 * Nothing configured = honest empty state in the UI
 * ("Support contact not set yet"), not a placeholder number.
 * The Quantum AI number printed on receipts/vouchers/about is the
 * product maker's own contact and is separate from this.
 */
import { fetchFromApi, getAuthToken } from "@/lib/api";

export interface SupportContact {
  phone?: string;
  email?: string;
  whatsapp?: string;
}

const CACHE_KEY = "sfm_support_contact";

function clean(v: unknown): string | undefined {
  const s = typeof v === "string" ? v.trim() : "";
  return s ? s : undefined;
}

export function supportFromProfile(profile: any): SupportContact {
  const nested = profile?.support_contact || {};
  return {
    phone: clean(profile?.support_phone) || clean(nested.phone),
    email: clean(profile?.support_email) || clean(nested.email),
    whatsapp: clean(profile?.support_whatsapp) || clean(nested.whatsapp),
  };
}

export function hasSupportContact(c: SupportContact | null): boolean {
  return !!(c && (c.phone || c.email || c.whatsapp));
}

export function cachedSupportContact(): SupportContact | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function cache(c: SupportContact) {
  try {
    if (hasSupportContact(c)) localStorage.setItem(CACHE_KEY, JSON.stringify(c));
    else localStorage.removeItem(CACHE_KEY);
  } catch { /* ignore */ }
}

export async function loadSupportContact(): Promise<SupportContact | null> {
  if (!getAuthToken()) return cachedSupportContact();
  try {
    const data: any = await fetchFromApi("/settings/support-contact");
    // Backend shape: { school, global_contact, effective, source }.
    const eff = data?.effective || data?.school || data?.global_contact || data;
    const contact: SupportContact = {
      phone: clean(eff?.phone) || clean(data?.phone) || clean(data?.support_phone),
      email: clean(eff?.email) || clean(data?.email) || clean(data?.support_email),
      whatsapp: clean(eff?.whatsapp) || clean(data?.whatsapp) || clean(data?.support_whatsapp),
    };
    cache(contact);
    return hasSupportContact(contact) ? contact : null;
  } catch { /* setting endpoint not there yet: try school profile */ }
  try {
    const profile: any = await fetchFromApi("/school-profile");
    const contact = supportFromProfile(profile);
    cache(contact);
    return hasSupportContact(contact) ? contact : null;
  } catch {
    return cachedSupportContact();
  }
}
