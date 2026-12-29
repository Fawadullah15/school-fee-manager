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
const { ROUTES, resolveRootTarget } = mod.exports;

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

console.log(`\n${passed} passed`);
