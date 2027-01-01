import assert from "node:assert";
import fs from "node:fs";
const sidebar = fs.readFileSync(
  new URL("../components/layout/Sidebar.tsx", import.meta.url), "utf8");
const groups = [...sidebar.matchAll(/\{ id: "(\w+)", labelKey:/g)]
  .map((m) => m[1]);
assert.deepEqual(groups, ["dashboard", "students", "fees", "attendance",
  "teachers", "exams", "reports", "settings"]);
for (const [href, mod] of [["/hostel", "hostel"], ["/store", "store"],
  ["/inventory", "inventory"], ["/library", "library"],
  ["/behaviour", "behaviour"], ["/online-exams", "online_exams"]]) {
  assert.ok(sidebar.includes(`href: "${href}", module: "${mod}"`),
    `${href} must be module-gated`);
}
assert.ok(!sidebar.includes("sidebar-search"), "no menu search clutter");
assert.ok(!sidebar.includes("Favourites"), "no favourites clutter");
const dash = fs.readFileSync(
  new URL("../app/dashboard/page.tsx", import.meta.url), "utf8");
assert.equal((dash.match(/<MetricCard/g) || []).length, 4,
  "dashboard keeps four numbers");
console.log("minimal menu ok");
