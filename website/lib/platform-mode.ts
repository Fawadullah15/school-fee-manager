/**
 * Platform vs school distinction (Fawadullah, 2026-12-30):
 * the Quantum AI Super Admin runs a separate Platform Control
 * shell; each distributed school runs its own tenant shell.
 * The owner may open one school's software in a labelled school
 * context (existing X-School-Id tenancy header) and exit back.
 */
export const SCHOOL_CONTEXT_ID_KEY = "sfm_school_id";
export const SCHOOL_CONTEXT_NAME_KEY = "sfm_school_context_name";

export type ShellVariant = "platform" | "school";

export function shellVariantForPath(pathname: string | null | undefined): ShellVariant {
  const p = (pathname || "").replace(/\/+$/, "") || "/";
  return p === "/super-admin" || p.startsWith("/super-admin/") ? "platform" : "school";
}

/** Staff home after sign-in: platform owner lands in Platform
 *  Control, every school user lands in their school software. */
export function staffHomeFor(isSuperAdmin: boolean): string {
  return isSuperAdmin ? "/super-admin" : "/dashboard";
}

export interface SchoolContext { id: string; name: string }

export function readSchoolContext(
  storage: Pick<Storage, "getItem"> | null | undefined,
): SchoolContext | null {
  try {
    const id = storage?.getItem(SCHOOL_CONTEXT_ID_KEY);
    if (!id) return null;
    return { id, name: storage?.getItem(SCHOOL_CONTEXT_NAME_KEY) || "" };
  } catch {
    return null;
  }
}

export function enterSchoolContext(
  storage: Pick<Storage, "setItem">,
  school: { id: number | string; name: string },
): void {
  storage.setItem(SCHOOL_CONTEXT_ID_KEY, String(school.id));
  storage.setItem(SCHOOL_CONTEXT_NAME_KEY, school.name || "");
}

export function exitSchoolContext(storage: Pick<Storage, "removeItem">): void {
  storage.removeItem(SCHOOL_CONTEXT_ID_KEY);
  storage.removeItem(SCHOOL_CONTEXT_NAME_KEY);
}
