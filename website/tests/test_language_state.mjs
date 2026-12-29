/**
 * Regression tests for the 2026-12-29 mixed-language defect:
 * English content mirrored inside an Urdu RTL shell, sidebar Urdu
 * while the page was English, and a stuck "Checking API..." badge.
 *
 * Acceptance rule: Urdu selected = whole software Urdu (rtl);
 * English selected = totally English (ltr). One stored value,
 * direction always derived, stale values self-heal, storage is
 * written only on an explicit choice.
 *
 * Run: node tests/test_language_state.mjs   (from website/)
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const src = readFileSync(new URL("../lib/language-state.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const mod = { exports: {} };
new Function("module", "exports", "require", outputText)(mod, mod.exports, require);
const { normalizeLanguage, dirForLanguage, languageToggleLabel, LANGUAGE_STORAGE_KEY } =
  mod.exports;

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

check("storage key is the single sfm_language key", () => {
  assert.equal(LANGUAGE_STORAGE_KEY, "sfm_language");
});

check("exact values pass through", () => {
  assert.equal(normalizeLanguage("en"), "en");
  assert.equal(normalizeLanguage("ur"), "ur");
});

check("legacy/stale variants normalize to one language", () => {
  for (const v of ["urdu", "UR", "ur-PK", "ur_PK", " Urdu "]) {
    assert.equal(normalizeLanguage(v), "ur", v);
  }
  for (const v of ["english", "EN", "en-US", "en_GB", " English "]) {
    assert.equal(normalizeLanguage(v), "en", v);
  }
});

check("junk/missing values are null (caller falls back to English)", () => {
  for (const v of ["rtl", "ltr", "", "  ", "fr", null, undefined, 42, {}]) {
    assert.equal(normalizeLanguage(v), null, String(v));
  }
});

check("direction is always derived from language", () => {
  assert.equal(dirForLanguage("en"), "ltr");
  assert.equal(dirForLanguage("ur"), "rtl");
});

check("toggle label is written in the current language", () => {
  assert.equal(languageToggleLabel("en"), "Urdu");
  assert.equal(languageToggleLabel("ur"), "English");
});

// Source guards: the pieces that must stay in sync.
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
const provider = readFileSync(new URL("../lib/i18n-context.tsx", import.meta.url), "utf8");
const navbar = readFileSync(new URL("../components/layout/Navbar.tsx", import.meta.url), "utf8");
const api = readFileSync(new URL("../lib/api.ts", import.meta.url), "utf8");

check("pre-paint script sets lang AND dir and self-heals storage", () => {
  assert.ok(layout.includes("d.lang=l"), "sets lang");
  assert.ok(layout.includes("d.dir=(l==='ur'?'rtl':'ltr')"), "derives dir");
  assert.ok(layout.includes("localStorage.setItem('sfm_language',l)"), "self-heals");
  assert.ok(layout.includes("v==='urdu'"), "legacy urdu variant");
});

check("provider writes storage only on explicit choice", () => {
  assert.ok(provider.includes("persistRef"), "explicit-persist ref");
  assert.ok(
    provider.includes("if (persistRef.current === language)"),
    "effect writes only when an explicit choice is pending"
  );
  assert.ok(provider.includes("normalizeLanguage(saved)"), "restore normalizes");
  assert.ok(provider.includes("dirForLanguage(language)"), "dir derived");
});

check("document title follows language in the provider (all shells)", () => {
  assert.ok(provider.includes("document.title"), "provider owns title");
  assert.ok(!navbar.includes("document.title"), "navbar no longer fights it");
});

check("health check times out fast and never stacks", () => {
  assert.ok(api.includes('fetchFromApi<HealthStatus>("/health", { timeoutMs: 10000 })'));
  assert.ok(navbar.includes("healthInFlight"), "in-flight guard");
});

check("no shell hardcodes the other language's toggle label", () => {
  for (const f of ["../components/layout/Navbar.tsx", "../components/roles/RoleShell.tsx",
                   "../components/auth/RoleChooser.tsx", "../app/landing/LandingClient.tsx"]) {
    const s = readFileSync(new URL(f, import.meta.url), "utf8");
    assert.ok(!s.includes(': "اردو"}') && !s.includes('toggleLabel: "اردو"') &&
              !s.includes('urdu: "اردو"'), f);
  }
});

console.log(`\n${passed} passed`);
