/**
 * Regression tests: Super Admin Platform Control is a separate
 * shell from distributed school software (2026-12-30).
 * Run: node tests/test_platform_mode.mjs (from website/)
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const ts = require("typescript");
function load(rel) {
  const src = readFileSync(new URL(rel, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", outputText)(mod, mod.exports, require);
  return mod.exports;
}
const pm = load("../lib/platform-mode.ts");
const routes = load("../lib/routes.ts");
let passed = 0;
const check = (name, fn) => { fn(); passed += 1; console.log(`ok - ${name}`); };

check("only /super-admin uses the platform shell", () => {
  assert.equal(pm.shellVariantForPath("/super-admin"), "platform");
  assert.equal(pm.shellVariantForPath("/super-admin/"), "platform");
  for (const p of ["/dashboard", "/students", "/teacher", "/parent", "/login", null]) {
    assert.equal(pm.shellVariantForPath(p), "school", String(p));
  }
});

check("owner lands in Platform Control, school admin in school", () => {
  assert.equal(pm.staffHomeFor(true), "/super-admin");
  assert.equal(pm.staffHomeFor(false), "/dashboard");
  assert.equal(routes.resolveRootTarget({
    staffAuthenticated: true, staffIsSuperAdmin: true, portalTokens: {},
  }), "/super-admin");
  assert.equal(routes.resolveRootTarget({
    staffAuthenticated: true, staffIsSuperAdmin: false, portalTokens: {},
  }), "/dashboard");
  assert.equal(routes.ROUTES.superAdmin, "/super-admin");
});

check("school context enter/read/exit round-trip", () => {
  const store = new Map();
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };
  assert.equal(pm.readSchoolContext(storage), null);
  pm.enterSchoolContext(storage, { id: 7, name: "Chain School" });
  assert.deepEqual(pm.readSchoolContext(storage), { id: "7", name: "Chain School" });
  pm.exitSchoolContext(storage);
  assert.equal(pm.readSchoolContext(storage), null);
});

check("shells are distinct in source", () => {
  const shell = readFileSync(new URL("../components/layout/AppShell.tsx", import.meta.url), "utf8");
  assert.ok(shell.includes("PlatformSidebar"), "platform sidebar used");
  assert.ok(shell.includes("Platform Control is owner only"), "owner-only page");
  assert.ok(shell.includes("Back to Platform Control"), "mode exit banner");
  const sidebar = readFileSync(new URL("../components/layout/Sidebar.tsx", import.meta.url), "utf8");
  assert.ok(!sidebar.includes("/super-admin"), "no platform controls in school sidebar");
  const platform = readFileSync(new URL("../components/layout/PlatformSidebar.tsx", import.meta.url), "utf8");
  assert.ok(platform.includes("Quantum AI")); assert.ok(!platform.includes("Owner only. Schools cannot enter"), "minimal sidebar");
  assert.ok(!platform.includes("/fee-generation") && !platform.includes("/students"),
    "no school daily modules in platform nav");
  const page = readFileSync(new URL("../app/super-admin/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes('variant="platform"'));
  assert.ok(!page.includes("How access flows"), "no large access box");
  assert.ok(!page.includes("You give school access"), "minimal: no subtitle clutter");
  assert.ok(page.includes("School onboarding checklist"));
  assert.ok(page.includes("Open school software"));
});

check("owner entry clear at top of chooser, demo name hidden in owner context", () => {
  const chooser = readFileSync(new URL("../components/auth/RoleChooser.tsx", import.meta.url), "utf8");
  assert.ok(chooser.includes("Platform Control — Owner sign in"));
  assert.ok(chooser.includes("ownerContext ? \"Quantum AI\""));
  assert.ok(chooser.indexOf("ownerTitle") < chooser.indexOf("schoolSection}"), "owner card before school cards");
  const login = readFileSync(new URL("../app/login/page.tsx", import.meta.url), "utf8");
  assert.ok(login.includes("ownerContext={nextPath === ROUTES.superAdmin}"));
  assert.ok(login.includes("adminLogin}?next="), "next preserved to admin sign-in");
});

check("super admin buttons give visible feedback (2027-01-01)", () => {
  const page = readFileSync(new URL("../app/super-admin/page.tsx", import.meta.url), "utf8");
  assert.ok(page.includes('role="dialog"') && page.includes('aria-modal="true"'), "Open shows visible modal, not offscreen detail");
  assert.ok(page.includes("Opening school…") && page.includes("detailLoading"), "Open loading feedback");
  assert.ok(page.includes('setStateFilter("paid")') && page.includes('setStateFilter("expiring")') && page.includes('setTab("leads")'), "stat cards navigate/filter");
  assert.ok(page.includes("Loading schools…") && page.includes("!loading && schools.length === 0"), "no false empty while loading");
  assert.ok(page.includes('onClick={() => setShowCreate(false)}>{tl("Cancel")}'), "create form Cancel");
  const nav = readFileSync(new URL("../components/layout/Navbar.tsx", import.meta.url), "utf8");
  assert.ok(nav.includes("Account menu") && nav.includes("navbar-account-menu"), "account chip opens menu");
  assert.ok(nav.includes("/settings/users") && nav.includes('tl("Logout")'), "menu settings + logout");
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.ok(css.includes(".app-navbar { flex-wrap: wrap"), "header wraps, no clip");
  const ur = readFileSync(new URL("../lib/label-ur.ts", import.meta.url), "utf8");
  assert.ok(ur.includes("Loading schools…") && ur.includes("Opening school…"), "Urdu loading labels");
});

console.log(`\n${passed} passed`);
