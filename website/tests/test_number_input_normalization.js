/**
 * Normalizes numeric input strings to prevent unwanted leading zeros (e.g. "0100" -> "100", "05" -> "5")
 * while strictly preserving intentional zeros ("0"), decimals ("0.5", "0.05"), negative numbers ("-5"),
 * and empty strings ("").
 */
const normalizeNumericInput = (val) => {
  if (val === "" || val === null || val === undefined) return "";
  // Keep valid solitary zero, negative sign, negative zero
  if (val === "0" || val === "-0" || val === "-") return val;
  // Keep decimals starting with 0. or -0. (e.g. "0.5", "0.", "0.05", "-0.25")
  if (/^-?0\./.test(val)) return val;
  // Strip unwanted leading zero(s) before non-zero digits (e.g. "0100" -> "100", "05" -> "5", "-050" -> "-50")
  if (/^-?0+[1-9]/.test(val)) {
    return val.replace(/^(-?)0+([1-9])/, "$1$2");
  }
  // If multiple zeros with no decimal (e.g. "00" or "000"), normalize to single "0"
  if (/^-?0{2,}$/.test(val)) {
    return val.replace(/^(-?)0+$/, "$10");
  }
  return val;
};

function runTests() {
  console.log("==================================================");
  console.log("RUNNING GLOBAL NUMBER INPUT NORMALIZATION TESTS");
  console.log("==================================================");

  const testCases = [
    { name: "1. Empty field -> type 5", input: "5", expected: "5" },
    { name: "2. Empty field -> type 100", input: "100", expected: "100" },
    { name: "3. Default 0 -> user types 1 after 0 ('01')", input: "01", expected: "1" },
    { name: "4. Default 0 -> user types 100 after 0 ('0100')", input: "0100", expected: "100" },
    { name: "5. Default 0 -> user types 5 after 0 ('05')", input: "05", expected: "5" },
    { name: "6. Default 0 -> user types 50 after 0 ('050')", input: "050", expected: "50" },
    { name: "7. User types 1000", input: "1000", expected: "1000" },
    { name: "8. User enters intentional 0", input: "0", expected: "0" },
    { name: "9. Decimal typing in progress ('0.')", input: "0.", expected: "0." },
    { name: "10. Decimal field with value 0.5", input: "0.5", expected: "0.5" },
    { name: "11. Decimal field with value 0.05", input: "0.05", expected: "0.05" },
    { name: "12. Decimal field with value 10.5", input: "10.5", expected: "10.5" },
    { name: "13. Percentage field value 25", input: "25", expected: "25" },
    { name: "14. Percentage field with accidental leading zero ('025')", input: "025", expected: "25" },
    { name: "15. Editing existing 100 to 10", input: "10", expected: "10" },
    { name: "16. Deleting value completely (empty string)", input: "", expected: "" },
    { name: "17. Negative sign typing ('-')", input: "-", expected: "-" },
    { name: "18. Negative zero typing ('-0')", input: "-0", expected: "-0" },
    { name: "19. Negative number with accidental leading zero ('-050')", input: "-050", expected: "-50" },
    { name: "20. Negative decimal ('-0.5')", input: "-0.5", expected: "-0.5" },
    { name: "21. Double zeros ('00') normalized to single '0'", input: "00", expected: "0" },
    { name: "22. Triple zeros ('000') normalized to single '0'", input: "000", expected: "0" },
  ];

  let passed = 0;
  for (const tc of testCases) {
    const actual = normalizeNumericInput(tc.input);
    if (actual === tc.expected) {
      console.log(`[PASS] ${tc.name}: input="${tc.input}" -> "${actual}"`);
      passed++;
    } else {
      console.error(`[FAIL] ${tc.name}: input="${tc.input}", expected="${tc.expected}", got="${actual}"`);
      process.exit(1);
    }
  }

  console.log("==================================================");
  console.log(`ALL ${passed}/${testCases.length} NUMBER INPUT NORMALIZATION TESTS PASSED!`);
  console.log("==================================================");
}

runTests();
