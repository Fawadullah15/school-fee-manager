/**
 * Clear link map (2026-12-29: chooser and dashboard shared the
 * root link, which confused everyone).
 *
 *   /            redirect only: signed out -> /login,
 *                signed in -> that role's home. Old bookmarks work.
 *   /login       role chooser (Who is signing in?)
 *   /admin-login staff (Admin) sign-in form
 *   /dashboard   staff/Admin home
 *   /teacher     teacher sign-in + home
 *   /student     student sign-in + home
 *   /parent      parent sign-in + home
 *   /landing     public sales page
 *   /super-admin Quantum AI Platform Control (owner only)
 */
export const ROUTES = {
  root: "/",
  chooser: "/login",
  adminLogin: "/admin-login",
  dashboard: "/dashboard",
  teacher: "/teacher",
  student: "/student",
  parent: "/parent",
  landing: "/landing",
  tryDemo: "/try-demo",
  superAdmin: "/super-admin",
} as const;

export type PortalRole = "teacher" | "student" | "parent";

export const PORTAL_TOKEN_KEYS: Record<PortalRole, string> = {
  teacher: "sfm_teacher_token",
  student: "sfm_student_token",
  parent: "sfm_parent_token",
};

export const LAST_ROLE_KEY = "sfm_last_role";

/** Public/entry links that must never be a post-sign-in target
 *  (returning there would loop or strand the user). */
const NON_RETURN_PATHS = new Set<string>([
  ROUTES.root,
  ROUTES.chooser,
  ROUTES.adminLogin,
  ROUTES.landing,
  ROUTES.tryDemo,
]);

/** Validate a `next` return destination: only a same-site
 *  protected path survives. Absolute URLs, protocol-relative
 *  `//host`, backslashes, control characters and entry links
 *  are rejected, so `next` can never become an open redirect. */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value) return null;
  let path = value.trim();
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (!path.startsWith("/") || path.startsWith("//")) return null;
  if (path.includes("\\") || /[\u0000-\u001f\u007f]/.test(path)) return null;
  const pathname = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (NON_RETURN_PATHS.has(pathname)) return null;
  return path;
}

/** Where a signed-out visit to a protected staff page goes:
 *  the /login chooser, carrying the intended page as `next`
 *  when it is a safe return destination. */
export function loginRedirectFor(pathname: string | null | undefined): string {
  const next = safeNextPath(pathname);
  return next ? `${ROUTES.chooser}?next=${encodeURIComponent(next)}` : ROUTES.chooser;
}

/** Where the root link sends this browser. Staff sign-in wins;
 *  otherwise a portal token for the last-used role; a single
 *  portal token; several portal tokens with no last role go to
 *  the chooser instead of guessing. Signed out: chooser. */
export function resolveRootTarget(input: {
  staffAuthenticated: boolean;
  staffIsSuperAdmin?: boolean;
  portalTokens: Partial<Record<PortalRole, boolean>>;
  lastRole?: string | null;
}): string {
  if (input.staffAuthenticated) return input.staffIsSuperAdmin ? ROUTES.superAdmin : ROUTES.dashboard;
  const roles = (Object.keys(PORTAL_TOKEN_KEYS) as PortalRole[]).filter(
    (r) => input.portalTokens[r]
  );
  const last = input.lastRole as PortalRole | undefined;
  if (last && roles.includes(last)) return ROUTES[last];
  if (roles.length === 1) return ROUTES[roles[0]];
  return ROUTES.chooser;
}
