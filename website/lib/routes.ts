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
} as const;

export type PortalRole = "teacher" | "student" | "parent";

export const PORTAL_TOKEN_KEYS: Record<PortalRole, string> = {
  teacher: "sfm_teacher_token",
  student: "sfm_student_token",
  parent: "sfm_parent_token",
};

export const LAST_ROLE_KEY = "sfm_last_role";

/** Where the root link sends this browser. Staff sign-in wins;
 *  otherwise a portal token for the last-used role; a single
 *  portal token; several portal tokens with no last role go to
 *  the chooser instead of guessing. Signed out: chooser. */
export function resolveRootTarget(input: {
  staffAuthenticated: boolean;
  portalTokens: Partial<Record<PortalRole, boolean>>;
  lastRole?: string | null;
}): string {
  if (input.staffAuthenticated) return ROUTES.dashboard;
  const roles = (Object.keys(PORTAL_TOKEN_KEYS) as PortalRole[]).filter(
    (r) => input.portalTokens[r]
  );
  const last = input.lastRole as PortalRole | undefined;
  if (last && roles.includes(last)) return ROUTES[last];
  if (roles.length === 1) return ROUTES[roles[0]];
  return ROUTES.chooser;
}
