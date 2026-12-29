/**
 * Regression tests for the 2026-12-29 clear-links defect:
 * role chooser and admin dashboard shared the root link.
 * Run: node tests/test_routes.mjs   (from website/)
 */
import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const src = readFileSync(new URL("../lib/routes.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const mod = { exports: {} };
new Function("module", "exports", "require", outputText)(mod, mod.exports, require);
const { ROUTES, resolveRootTarget, safeNextPath, loginRedirectFor } = mod.exports;

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

check("link map is clear and separate", () => {
  assert.equal(ROUTES.chooser, "/login");
  assert.equal(ROUTES.adminLogin, "/admin-login");
  assert.equal(ROUTES.dashboard, "/dashboard");
  assert.equal(ROUTES.teacher, "/teacher");
  assert.equal(ROUTES.student, "/student");
  assert.equal(ROUTES.parent, "/parent");
  const paths = Object.values(ROUTES);
  assert.equal(new Set(paths).size, paths.length, "no two screens share a link");
});

check("root redirect: signed out goes to chooser", () => {
  assert.equal(
    resolveRootTarget({ staffAuthenticated: false, portalTokens: {} }),
    "/login"
  );
});

check("root redirect: staff goes to dashboard", () => {
  assert.equal(
    resolveRootTarget({ staffAuthenticated: true, portalTokens: { parent: true } }),
    "/dashboard"
  );
});

check("root redirect: single portal token goes to that home", () => {
  for (const role of ["teacher", "student", "parent"]) {
    assert.equal(
      resolveRootTarget({ staffAuthenticated: false, portalTokens: { [role]: true } }),
      `/${role}`
    );
  }
});

check("root redirect: several portal tokens use last role, else chooser", () => {
  const tokens = { teacher: true, parent: true };
  assert.equal(
    resolveRootTarget({ staffAuthenticated: false, portalTokens: tokens, lastRole: "parent" }),
    "/parent"
  );
  assert.equal(
    resolveRootTarget({ staffAuthenticated: false, portalTokens: tokens, lastRole: "student" }),
    "/login"
  );
  assert.equal(
    resolveRootTarget({ staffAuthenticated: false, portalTokens: tokens }),
    "/login"
  );
});

check("route pages exist", () => {
  for (const p of ["../app/page.tsx", "../app/login/page.tsx",
                   "../app/admin-login/page.tsx", "../app/dashboard/page.tsx",
                   "../app/teacher/page.tsx", "../app/student/page.tsx",
                   "../app/parent/page.tsx"]) {
    assert.ok(existsSync(new URL(p, import.meta.url)), p);
  }
});

check("internal links use the clear paths", () => {
  const sidebar = readFileSync(new URL("../components/layout/Sidebar.tsx", import.meta.url), "utf8");
  assert.ok(sidebar.includes('href: "/dashboard"'));
  assert.ok(!sidebar.includes('href: "/"'));
  const manifest = readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8");
  assert.ok(manifest.includes('"start_url": "/login"'));
  const navbar = readFileSync(new URL("../components/layout/Navbar.tsx", import.meta.url), "utf8");
  assert.ok(navbar.includes('router.replace("/login")'), "staff logout to chooser");
  for (const role of ["teacher", "student", "parent"]) {
    const page = readFileSync(new URL(`../app/${role}/page.tsx`, import.meta.url), "utf8");
    assert.ok(page.includes('window.location.href = "/login"'), `${role} logout to chooser`);
  }
});

check("signed-out protected page redirects to chooser with next", () => {
  assert.equal(loginRedirectFor("/fee-generation"), "/login?next=%2Ffee-generation");
  assert.equal(loginRedirectFor("/dashboard"), "/login?next=%2Fdashboard");
  assert.equal(loginRedirectFor("/settings/users"), "/login?next=%2Fsettings%2Fusers");
  assert.equal(loginRedirectFor("/login"), "/login");
  assert.equal(loginRedirectFor(null), "/login");
});

check("next cannot become an open redirect or a loop", () => {
  for (const bad of ["https://evil.example", "//evil.example", "\\evil.example",
                     "/\\evil.example", "%2f%2fevil.example", "javascript:alert(1)",
                     "/", "/login", "/admin-login", "/landing", "", null, undefined]) {
    assert.equal(safeNextPath(bad), null, String(bad));
  }
  assert.equal(safeNextPath("/fee-generation"), "/fee-generation");
  assert.equal(safeNextPath("/students?class=5"), "/students?class=5");
});

check("AppShell redirects signed out, no modal over protected page", () => {
  const shell = readFileSync(new URL("../components/layout/AppShell.tsx", import.meta.url), "utf8");
  assert.ok(shell.includes("router.replace(loginRedirectFor(pathname))"));
  assert.ok(!shell.includes("LoginModal"), "no global staff login modal in AppShell");
  assert.ok(!shell.includes("Authentication Required"), "no auth panel on protected URL");
  const login = readFileSync(new URL("../app/login/page.tsx", import.meta.url), "utf8");
  assert.ok(login.includes("safeNextPath"), "chooser validates next");
  const admin = readFileSync(new URL("../app/admin-login/page.tsx", import.meta.url), "utf8");
  assert.ok(admin.includes("safeNextPath"), "admin sign-in validates next");
});

check("parent respects saved English, reminders guards empty shapes", () => {
  const parent = readFileSync(new URL("../app/parent/page.tsx", import.meta.url), "utf8");
  assert.ok(parent.includes('!window.localStorage.getItem("sfm_language")'),
    "saved language wins over Urdu-first default");
  const rem = readFileSync(new URL("../app/reminders/page.tsx", import.meta.url), "utf8");
  assert.ok(rem.includes("(due.reminders || []).length"), "due list guarded");
  assert.ok(rem.includes("Array.isArray(r)"), "rules guarded");
});

console.log(`\n${passed} passed`);
