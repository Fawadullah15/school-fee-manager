/**
 * Regression tests for ready-made voucher presets (lib/voucher-presets.ts).
 * Run: node tests/test_voucher_presets.mjs   (from website/)
 * Transpiles the TS module in-memory; no build step or network needed.
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import assert from "node:assert";

const require = createRequire(import.meta.url);
const ts = require("typescript");
const src = readFileSync(new URL("../lib/voucher-presets.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const mod = { exports: {} };
new Function("module", "exports", "require", outputText)(mod, mod.exports, require);
const {
  VOUCHER_PRESETS,
  buildPresetElements,
  applyPresetToTemplate,
  detectPresetState,
  validatePresetDesign,
  getVoucherPreset,
} = mod.exports;

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const EXPECTED = ["classic", "modern-mono", "compact-thermal", "colour-accent", "bank-challan", "minimal"];

check("six named presets exist with en+ur labels", () => {
  assert.deepEqual(VOUCHER_PRESETS.map((p) => p.id), EXPECTED);
  for (const p of VOUCHER_PRESETS) {
    assert.ok(p.name.en && p.name.ur, `${p.id} name`);
    assert.ok(p.description.en && p.description.ur, `${p.id} description`);
    assert.ok(p.printHint.en && p.printHint.ur, `${p.id} printHint`);
  }
});

for (const type of ["FEE_VOUCHER", "PAYMENT_RECEIPT"]) {
  for (const preset of VOUCHER_PRESETS) {
    check(`${preset.id} (${type}) design is valid and in-bounds`, () => {
      const elements = buildPresetElements(preset, type);
      assert.deepEqual(validatePresetDesign(preset, type, elements), []);
      assert.ok(elements.length >= 8, "has enough elements");
    });
  }
}

check("thermal preset fits an 80mm roll", () => {
  const p = getVoucherPreset("compact-thermal");
  assert.ok(p.layout.custom_paper_width_mm <= 80);
  assert.ok(p.layout.voucher_width_mm + 2 * p.layout.margin_left_mm <= 80);
  assert.equal(p.layout.vouchers_per_page, 1);
});

check("bank challan fits 3 copies across A4 landscape", () => {
  const p = getVoucherPreset("bank-challan");
  const needed =
    3 * p.layout.voucher_width_mm + 2 * p.layout.gap_horizontal_mm +
    p.layout.margin_left_mm + p.layout.margin_right_mm;
  assert.ok(needed <= 297, `needs ${needed}mm of 297mm`);
  assert.ok(p.layout.voucher_height_mm + p.layout.margin_top_mm + p.layout.margin_bottom_mm <= 210);
  assert.equal(p.layout.vouchers_per_page, 3);
});

check("two-up A4 presets fit portrait page height", () => {
  for (const id of ["classic", "modern-mono", "colour-accent"]) {
    const p = getVoucherPreset(id);
    const needed =
      2 * p.layout.voucher_height_mm + p.layout.gap_vertical_mm +
      p.layout.margin_top_mm + p.layout.margin_bottom_mm;
    assert.ok(needed <= 297, `${id} needs ${needed}mm`);
    assert.ok(p.layout.voucher_width_mm + p.layout.margin_left_mm + p.layout.margin_right_mm <= 210);
  }
});

check("minimal is genuinely minimal and 3-up fits", () => {
  const minimal = buildPresetElements(getVoucherPreset("minimal"), "FEE_VOUCHER");
  const classic = buildPresetElements(getVoucherPreset("classic"), "FEE_VOUCHER");
  assert.ok(minimal.length < classic.length);
  const p = getVoucherPreset("minimal");
  assert.ok(3 * p.layout.voucher_height_mm + 2 * p.layout.gap_vertical_mm +
    p.layout.margin_top_mm + p.layout.margin_bottom_mm <= 297);
});

const CURRENT = {
  id: 42,
  name: "My School Voucher",
  template_type: "FEE_VOUCHER",
  is_default: true,
  is_active: true,
  school_identifier: "school-7",
  paper_size: "A4",
  orientation: "portrait",
  margin_top_mm: 10, margin_bottom_mm: 10, margin_left_mm: 10, margin_right_mm: 10,
  voucher_width_mm: 190, voucher_height_mm: 277,
  gap_horizontal_mm: 0, gap_vertical_mm: 0, vouchers_per_page: 1,
  styling_config: { primary_color: "#000000", custom_school_key: "keep-me" },
  fields_config: [
    { field_id: "student_name", label: "Student", is_visible: true, display_order: 1, category: "student" },
    { field_id: "section", label: "Section", is_visible: true, display_order: 2, category: "student" },
    { field_id: "roll_number", label: "Roll", is_visible: false, display_order: 3, category: "student" },
  ],
  header_text: "OLD",
  footer_text: "OLD FOOTER",
  custom_notes: null,
  created_at: "2026-01-01",
  updated_at: "2026-01-01",
};

check("apply preserves identity/admin fields, replaces design only", () => {
  const preset = getVoucherPreset("modern-mono");
  const elements = buildPresetElements(preset, "FEE_VOUCHER");
  const merged = applyPresetToTemplate(preset, CURRENT, "FEE_VOUCHER", elements);
  assert.equal(merged.id, 42);
  assert.equal(merged.school_identifier, "school-7");
  assert.equal(merged.name, "My School Voucher");
  assert.equal(merged.is_active, true);
  assert.equal(merged.styling_config.custom_school_key, "keep-me");
  assert.equal(merged.styling_config.preset_id, "modern-mono");
  assert.equal(merged.styling_config.canvas_elements, elements);
  assert.equal(merged.header_text, "FEE VOUCHER");
  // input record untouched
  assert.equal(CURRENT.header_text, "OLD");
  assert.equal(CURRENT.styling_config.preset_id, undefined);
});

check("apply toggles fields_config visibility per preset", () => {
  const thermal = getVoucherPreset("compact-thermal");
  const merged = applyPresetToTemplate(thermal, CURRENT, "FEE_VOUCHER",
    buildPresetElements(thermal, "FEE_VOUCHER"));
  const byId = Object.fromEntries(merged.fields_config.map((f) => [f.field_id, f.is_visible]));
  assert.equal(byId.student_name, true);
  assert.equal(byId.section, false);
  assert.equal(byId.roll_number, false);
});

check("detectPresetState: pristine after apply, customized after edit", () => {
  const preset = getVoucherPreset("colour-accent");
  const elements = buildPresetElements(preset, "FEE_VOUCHER");
  const merged = applyPresetToTemplate(preset, CURRENT, "FEE_VOUCHER", elements);
  let state = detectPresetState(merged, elements);
  assert.equal(state.preset.id, "colour-accent");
  assert.equal(state.isPristine, true);
  // Simulate a designer edit (move the total) + save/reload round-trip.
  const edited = JSON.parse(JSON.stringify(elements));
  edited.find((e) => e.element_type === "total_payable").y += 5;
  const reloaded = JSON.parse(JSON.stringify(merged));
  state = detectPresetState(reloaded, edited);
  assert.equal(state.preset.id, "colour-accent");
  assert.equal(state.isPristine, false);
  // Reload without edits stays pristine (persistence round-trip).
  state = detectPresetState(reloaded, JSON.parse(JSON.stringify(elements)));
  assert.equal(state.isPristine, true);
});

check("detectPresetState: no preset recorded -> null", () => {
  const state = detectPresetState(CURRENT, []);
  assert.equal(state.preset, null);
  assert.equal(state.isPristine, false);
});

check("receipt presets use receipt title/amount elements, no due date", () => {
  for (const preset of VOUCHER_PRESETS) {
    const elements = buildPresetElements(preset, "PAYMENT_RECEIPT");
    assert.ok(elements.some((e) => e.element_type === "receipt_title"));
    assert.ok(elements.some((e) => e.element_type === "amount_paid"));
    assert.ok(!elements.some((e) => e.id === "el_due_date"));
    const merged = applyPresetToTemplate(preset, CURRENT, "PAYMENT_RECEIPT", elements);
    assert.equal(merged.header_text, "PAYMENT RECEIPT");
  }
});

check("amounts/dates are variables or live elements, never baked", () => {
  for (const preset of VOUCHER_PRESETS) {
    const elements = buildPresetElements(preset, "FEE_VOUCHER");
    const due = elements.find((e) => e.id === "el_due_date");
    assert.ok(due.style.custom_content.includes("{{due_date}}"));
    assert.ok(elements.some((e) => e.element_type === "total_payable"));
    assert.ok(elements.some((e) => e.element_type === "fee_table"));
    assert.ok(elements.some((e) => e.element_type === "billing_month"));
    for (const e of elements) {
      assert.ok(!/Rs\.?\s*[\d,]{3,}/.test(e.style?.custom_content || ""), `${preset.id}/${e.id}`);
    }
  }
});

console.log(`\n${passed} checks passed`);
