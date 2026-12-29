"use client";

/** Roles & Portal Access (/roles) — admin.
 * Step-by-step credential issuing (teacher / student / parent / staff
 * user) with searchable pickers, copy/print login slips, class-wise
 * bulk issue, account search + reset/disable, custom roles with
 * grouped plain-language permissions, teacher class assignments,
 * login report and the optional IP filter. English + Urdu (RTL).
 * PINs are shown exactly once and never stored in the browser. */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/AppShell";
import { SettingsPageShell } from "@/components/settings/SettingsPageShell";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useLanguage } from "@/lib/i18n-context";
import { getStaffUsers, getStudents } from "@/lib/api";
import { getStaffMembers } from "@/lib/phase6a-api";
import {
  assignCustomRole, checkIp, createCustomRole, createIpRule,
  createTeacherAssignment, deleteCustomRole, deleteIpRule,
  deleteTeacherAssignment, generateCredentials, generateCredentialsBulk,
  getCustomRoles, getIpFilter, getLoginAttempts, getLoginSummary,
  getParentAccounts, getPermissionCatalog, getRoleUsers,
  getStudentAccounts, getTeacherAccounts, getTeacherAssignments,
  setParentAccountActive, setStudentAccountActive,
  setTeacherAccountActive, unassignCustomRole, updateCustomRole,
  updateIpFilter,
} from "@/lib/phase7a-api";
import { ShieldCheck } from "lucide-react";

/* ------------------------------------------------------------------ */
/* Local English / Urdu strings (page-scoped; no shared-file edits)    */
/* ------------------------------------------------------------------ */
const en = {
  title: "Roles & Portal Access",
  desc: "Give teachers, students and parents their portal logins, manage staff roles and permissions, and see who signed in.",
  navIssue: "1 · Give a login", navTeacherClasses: "2 · Teacher classes", navAccounts: "All accounts", navBulk: "Whole class",
  navRoles: "Custom roles", navStaff: "Staff users", navMore: "Report & IP",
  loading: "Loading roles and accounts…",
  loadError: "Could not load roles and portal access. Check your connection and try again.",
  partialError: "Some information could not be loaded. What is shown below may be incomplete — press Retry.",
  retry: "Retry",
  issueTitle: "Give someone a login",
  issueIntro: "Three easy steps. The PIN is shown only once, so copy or print the slip and hand it to the person straight away.",
  step1: "Step 1 — Who is this login for?",
  step2: "Step 2 — Find the person",
  step3: "Step 3 — Create the login",
  teacher: "Teacher", student: "Student", parent: "Parent",
  staffUser: "Staff user (office)",
  teacherHint: "Teacher portal: their classes, attendance, homework and results.",
  studentHint: "Student portal: own fees, results, homework and notices.",
  parentHint: "Parent portal: children's fees, receipts, homework and notices. The parent signs in with their mobile number.",
  staffHint: "Resets the PIN of an office staff account (Administrator / Cashier / Viewer).",
  searchTeacher: "Search teacher by name, job or phone…",
  searchStudent: "Search by student name, class, ID or guardian phone…",
  searchParentStudent: "Search the child by name, class, ID or guardian phone…",
  searchStaffUser: "Search staff user by name or username…",
  noMatch: "No one matches that search.",
  noPeople: "Nobody to choose from yet.",
  noStaffYet: "No staff members yet. Add teachers in Staff / Payroll first, then come back here.",
  noStudentsYet: "No students yet. Add students first, then come back here.",
  showingFirst: "Showing first matches — keep typing to narrow down.",
  change: "Change",
  selected: "Selected",
  alreadyHas: "Already has a login",
  alreadyHasWarn: "This person already has a login. Creating a new one resets their PIN — the old PIN will stop working immediately.",
  willCreate: "A new login will be created for this person.",
  guardianPhone: "Guardian mobile (this becomes the parent's username)",
  noGuardianPhone: "This student has no valid guardian mobile on record, so a parent login cannot be created. Add the guardian phone on the student's record first.",
  createLogin: "Create login & show PIN",
  resetPinBtn: "Reset PIN & show new PIN",
  pickFirst: "Choose a person in Step 2 first.",
  confirmReset: "Reset this PIN? The old PIN will stop working immediately and the person must use the new PIN.",
  slipTitle: "Login slip — give this to the person now",
  slipWarn: "This PIN is shown only once. It cannot be seen again; if it is lost, reset the PIN here.",
  username: "Username", pin: "PIN", loginPage: "Login page",
  copySlip: "Copy slip", printSlip: "Print slip", hideSlip: "Hide PIN",
  copied: "Login slip copied. Paste it into WhatsApp or a message.",
  copyFailed: "Copy failed — please write the username and PIN down instead.",
  accountsTitle: "All portal accounts",
  accountsIntro: "Search every teacher, student and parent login. Reset a forgotten PIN, or disable an account so it cannot sign in.",
  searchAccounts: "Search name, username, class or phone…",
  allKinds: "All kinds", allStatuses: "All statuses",
  active: "Active", disabled: "Disabled",
  noAccounts: "No accounts yet. Give the first login above.",
  noAccountsMatch: "No accounts match that search or filter.",
  resetPin: "Reset PIN", disable: "Disable", enable: "Enable",
  confirmDisable: "Disable this account? The person will not be able to sign in until you enable it again.",
  accountUpdated: "Account updated.",
  lastLogin: "Last sign-in", never: "never",
  children: "Children",
  bulkTitle: "Give logins to a whole class",
  bulkIntro: "Create student or parent logins for an entire class at once and print all the slips together. PINs are shown once — print or copy them before leaving this page.",
  bulkFor: "Logins for", bulkClass: "Class", bulkSection: "Section (optional)",
  allSections: "All sections",
  bulkSafe: "Only people without a login (safe — nobody's PIN changes)",
  bulkReset: "Everyone in the class (resets every PIN — old PINs stop working)",
  bulkCount: "active students in this selection",
  bulkWithout: "without a login yet",
  bulkBtn: "Create class logins",
  confirmBulkReset: "This resets the PIN of EVERYONE in the class. All old PINs will stop working. Continue?",
  bulkDone: "logins created", bulkSkipped: "skipped",
  copyAll: "Copy all slips", printAll: "Print all slips", hideAll: "Hide PINs",
  skippedTitle: "Skipped (with reason)",
  pickClass: "Choose a class first.",
  rolesTitle: "Custom roles & permissions",
  rolesIntro: "A custom role gives a staff member extra permissions on top of their built-in Administrator / Cashier / Viewer role. Example: make a “Fee helper” role that can view students and collect fees, then assign it to your clerk. Tick only what they need — “View” means see only, “Manage” means add, edit and delete.",
  noRoles: "No custom roles yet. Create the first one below.",
  usersWord: "user(s)", inactive: "inactive",
  edit: "Edit", showUsers: "Show users", hideUsers: "Hide users",
  deleteRole: "Delete", remove: "remove",
  confirmDeleteRole: "Delete this role? Staff assigned to it will lose these extra permissions.",
  roleSaved: "Role saved.", roleDeleted: "Role deleted.",
  roleAssigned: "Role assigned.", roleRemoved: "Role removed from user.",
  roleName: "Role name (e.g. Fee helper)",
  roleDesc: "Description (optional)",
  presets: "Quick start:",
  presetFees: "Fee helper", presetAttendance: "Attendance helper",
  presetReadonly: "Read-only viewer", presetClear: "Clear all",
  searchPerms: "Search permissions…",
  selectedPerms: "permissions selected",
  selectAll: "Select all", clearGroup: "Clear",
  createRole: "Create role", saveRole: "Save role", cancelEdit: "Cancel edit",
  assignTitle: "Give a role to a staff user",
  assignRole: "Role", assignUser: "Staff user", assignBtn: "Assign",
  selectRole: "Select role", selectUser: "Select user",
  viewWord: "View only", manageWord: "Add / edit / delete",
  staffTitle: "Staff users (office logins)",
  staffIntro: "Office accounts that sign in to this admin side. Create or deactivate accounts in Staff Accounts & Users; reset a forgotten PIN here.",
  openStaffUsers: "Open Staff Accounts & Users",
  noStaffUsers: "No staff users found.",
  searchStaff: "Search staff users…",
  assignClassTitle: "Assign classes to teachers",
  assignClassIntro: "A teacher only sees classes assigned here (or in the timetable). Pick the teacher, pick the class, press Assign — then the teacher can take attendance, give homework and enter marks for that class.",
  assignSteps: "Step 1: choose teacher  →  Step 2: choose class & subject  →  Step 3: press Assign class.",
  noClassYet: "has no class yet — assign one below so their portal is not empty.",
  quickDemo: "Quick assign demo classes",
  noAssignments: "No extra class assignments yet.",
  teacherAccount: "Teacher account", classWord: "Class", sectionWord: "Section",
  subjectWord: "Subject", classTeacher: "Class teacher",
  assignClassBtn: "Assign class", classAssigned: "Class assigned.",
  assignmentRemoved: "Assignment removed.", selectTeacher: "Select teacher",
  reportTitle: "Login report (last 7 days)",
  attempts: "attempts", successful: "successful", failed: "failed",
  mostFailedIps: "Most failed IPs",
  noAttempts: "No sign-in attempts recorded yet.",
  when: "When", who: "Who", result: "Result", ok: "OK",
  ipTitle: "IP filter (optional)",
  ipIntro: "Off by default. Blocklist denies listed networks; allowlist allows only listed networks (add your own IP first — with no allow rules it stays open so you cannot lock yourself out). Applies to teacher/student sign-in.",
  statusWord: "Status", off: "Off", on: "On",
  blocklist: "Blocklist", allowlist: "Allowlist",
  turnOn: "Turn on", turnOff: "Turn off", ipUpdated: "IP filter updated.",
  listWord: "List", block: "Block", allow: "Allow",
  ipOrNetwork: "IP or network", noteWord: "Note", addRule: "Add rule",
  ruleAdded: "IP rule added.", ruleRemoved: "Rule removed.",
  testIp: "Test an IP", check: "Check",
  ipAllowed: "That IP is allowed", ipDenied: "Denied",
  somethingWrong: "Something went wrong. Please try again.",
  done: "Done.",
};

const ur: typeof en = {
  title: "کردار و رسائی",
  desc: "اساتذہ، طلبہ اور والدین کو پورٹل لاگ ان دیں، عملے کے کردار و اجازتیں سنبھالیں، اور دیکھیں کس نے سائن ان کیا۔",
  navIssue: "۱ · لاگ ان دیں", navTeacherClasses: "۲ · استاد کی کلاسیں", navAccounts: "تمام اکاؤنٹس", navBulk: "پوری کلاس",
  navRoles: "خصوصی کردار", navStaff: "عملے کے صارفین", navMore: "رپورٹ و IP",
  loading: "کردار اور اکاؤنٹس لوڈ ہو رہے ہیں…",
  loadError: "کردار اور رسائی لوڈ نہیں ہو سکی۔ کنکشن چیک کر کے دوبارہ کوشش کریں۔",
  partialError: "کچھ معلومات لوڈ نہیں ہو سکیں۔ نیچے دکھائی دینے والی معلومات نامکمل ہو سکتی ہیں — دوبارہ کوشش دبائیں۔",
  retry: "دوبارہ کوشش",
  issueTitle: "کسی کو لاگ ان دیں",
  issueIntro: "تین آسان مرحلے۔ پن صرف ایک بار دکھائی دیتا ہے، اس لیے پرچی کاپی یا پرنٹ کر کے فوراً اس شخص کو دے دیں۔",
  step1: "مرحلہ 1 — یہ لاگ ان کس کے لیے ہے؟",
  step2: "مرحلہ 2 — شخص تلاش کریں",
  step3: "مرحلہ 3 — لاگ ان بنائیں",
  teacher: "استاد", student: "طالب علم", parent: "والدین",
  staffUser: "عملے کا صارف (دفتر)",
  teacherHint: "استاد پورٹل: ان کی کلاسیں، حاضری، ہوم ورک اور نتائج۔",
  studentHint: "طالب علم پورٹل: اپنی فیس، نتائج، ہوم ورک اور نوٹس۔",
  parentHint: "والدین پورٹل: بچوں کی فیس، رسیدیں، ہوم ورک اور نوٹس۔ والدین اپنے موبائل نمبر سے سائن ان کرتے ہیں۔",
  staffHint: "دفتر کے عملے کے اکاؤنٹ (ایڈمنسٹریٹر / کیشیئر / ناظر) کا پن دوبارہ بناتا ہے۔",
  searchTeacher: "استاد کو نام، عہدے یا فون سے تلاش کریں…",
  searchStudent: "طالب علم کو نام، کلاس، آئی ڈی یا سرپرست کے فون سے تلاش کریں…",
  searchParentStudent: "بچے کو نام، کلاس، آئی ڈی یا سرپرست کے فون سے تلاش کریں…",
  searchStaffUser: "عملے کے صارف کو نام یا صارف نام سے تلاش کریں…",
  noMatch: "اس تلاش سے کوئی نہیں ملا۔",
  noPeople: "ابھی منتخب کرنے کے لیے کوئی نہیں۔",
  noStaffYet: "ابھی عملے کے ارکان نہیں۔ پہلے عملہ / تنخواہ میں اساتذہ شامل کریں، پھر یہاں واپس آئیں۔",
  noStudentsYet: "ابھی طلبہ نہیں۔ پہلے طلبہ شامل کریں، پھر یہاں واپس آئیں۔",
  showingFirst: "پہلے نتائج دکھائے جا رہے ہیں — مزید لکھ کر تلاش محدود کریں۔",
  change: "تبدیل کریں",
  selected: "منتخب",
  alreadyHas: "پہلے سے لاگ ان موجود ہے",
  alreadyHasWarn: "اس شخص کا لاگ ان پہلے سے موجود ہے۔ نیا بنانے سے پن بدل جائے گا — پرانا پن فوراً کام کرنا بند کر دے گا۔",
  willCreate: "اس شخص کے لیے نیا لاگ ان بنایا جائے گا۔",
  guardianPhone: "سرپرست کا موبائل (یہی والدین کا صارف نام ہوگا)",
  noGuardianPhone: "اس طالب علم کا درست سرپرست موبائل ریکارڈ میں نہیں، اس لیے والدین کا لاگ ان نہیں بن سکتا۔ پہلے طالب علم کے ریکارڈ میں سرپرست کا فون شامل کریں۔",
  createLogin: "لاگ ان بنائیں اور پن دکھائیں",
  resetPinBtn: "پن دوبارہ بنائیں اور نیا پن دکھائیں",
  pickFirst: "پہلے مرحلہ 2 میں شخص منتخب کریں۔",
  confirmReset: "یہ پن دوبارہ بنائیں؟ پرانا پن فوراً کام کرنا بند کر دے گا اور نیا پن استعمال کرنا ہوگا۔",
  slipTitle: "لاگ ان پرچی — ابھی اس شخص کو دے دیں",
  slipWarn: "یہ پن صرف ایک بار دکھائی دیتا ہے۔ دوبارہ نہیں دیکھا جا سکتا؛ گم ہو جائے تو یہاں سے پن دوبارہ بنائیں۔",
  username: "صارف نام", pin: "پن", loginPage: "لاگ ان صفحہ",
  copySlip: "پرچی کاپی کریں", printSlip: "پرچی پرنٹ کریں", hideSlip: "پن چھپائیں",
  copied: "لاگ ان پرچی کاپی ہو گئی۔ واٹس ایپ یا پیغام میں چسپاں کریں۔",
  copyFailed: "کاپی نہیں ہو سکی — براہ کرم صارف نام اور پن لکھ لیں۔",
  accountsTitle: "تمام پورٹل اکاؤنٹس",
  accountsIntro: "ہر استاد، طالب علم اور والدین کا لاگ ان تلاش کریں۔ بھولا ہوا پن دوبارہ بنائیں، یا اکاؤنٹ بند کریں تاکہ سائن ان نہ ہو سکے۔",
  searchAccounts: "نام، صارف نام، کلاس یا فون تلاش کریں…",
  allKinds: "تمام اقسام", allStatuses: "تمام حالتیں",
  active: "فعال", disabled: "بند",
  noAccounts: "ابھی کوئی اکاؤنٹ نہیں۔ اوپر پہلا لاگ ان دیں۔",
  noAccountsMatch: "اس تلاش یا فلٹر سے کوئی اکاؤنٹ نہیں ملا۔",
  resetPin: "پن دوبارہ بنائیں", disable: "بند کریں", enable: "فعال کریں",
  confirmDisable: "یہ اکاؤنٹ بند کریں؟ دوبارہ فعال کرنے تک یہ شخص سائن ان نہیں کر سکے گا۔",
  accountUpdated: "اکاؤنٹ اپڈیٹ ہو گیا۔",
  lastLogin: "آخری سائن ان", never: "کبھی نہیں",
  children: "بچے",
  bulkTitle: "پوری کلاس کو لاگ ان دیں",
  bulkIntro: "پوری کلاس کے طلبہ یا والدین کے لاگ ان ایک ساتھ بنائیں اور تمام پرچیاں اکٹھی پرنٹ کریں۔ پن صرف ایک بار دکھائی دیتے ہیں — اس صفحے سے جانے سے پہلے پرنٹ یا کاپی کر لیں۔",
  bulkFor: "لاگ ان برائے", bulkClass: "کلاس", bulkSection: "سیکشن (اختیاری)",
  allSections: "تمام سیکشن",
  bulkSafe: "صرف جن کا لاگ ان نہیں (محفوظ — کسی کا پن نہیں بدلے گا)",
  bulkReset: "کلاس کے سب لوگ (ہر پن بدل جائے گا — پرانے پن کام نہیں کریں گے)",
  bulkCount: "اس انتخاب میں فعال طلبہ",
  bulkWithout: "جن کا ابھی لاگ ان نہیں",
  bulkBtn: "کلاس کے لاگ ان بنائیں",
  confirmBulkReset: "اس سے کلاس کے ہر شخص کا پن بدل جائے گا۔ تمام پرانے پن کام کرنا بند کر دیں گے۔ جاری رکھیں؟",
  bulkDone: "لاگ ان بن گئے", bulkSkipped: "چھوڑ دیے گئے",
  copyAll: "تمام پرچیاں کاپی کریں", printAll: "تمام پرچیاں پرنٹ کریں", hideAll: "پن چھپائیں",
  skippedTitle: "چھوڑ دیے گئے (وجہ کے ساتھ)",
  pickClass: "پہلے کلاس منتخب کریں۔",
  rolesTitle: "خصوصی کردار و اجازتیں",
  rolesIntro: "خصوصی کردار عملے کے رکن کو ان کے بنیادی ایڈمنسٹریٹر / کیشیئر / ناظر کردار کے اوپر اضافی اجازتیں دیتا ہے۔ مثال: ”فیس مددگار“ کردار بنائیں جو طلبہ دیکھ سکے اور فیس لے سکے، پھر اپنے کلرک کو دے دیں۔ صرف ضرورت کی اجازتیں منتخب کریں — ”دیکھیں“ کا مطلب صرف دیکھنا، ”انتظام“ کا مطلب شامل کرنا، بدلنا اور حذف کرنا ہے۔",
  noRoles: "ابھی کوئی خصوصی کردار نہیں۔ نیچے پہلا بنائیں۔",
  usersWord: "صارف", inactive: "غیر فعال",
  edit: "تبدیل کریں", showUsers: "صارفین دکھائیں", hideUsers: "صارفین چھپائیں",
  deleteRole: "حذف کریں", remove: "ہٹائیں",
  confirmDeleteRole: "یہ کردار حذف کریں؟ جن عملے کو یہ ملا ہے ان کی یہ اضافی اجازتیں ختم ہو جائیں گی۔",
  roleSaved: "کردار محفوظ ہو گیا۔", roleDeleted: "کردار حذف ہو گیا۔",
  roleAssigned: "کردار دے دیا گیا۔", roleRemoved: "صارف سے کردار ہٹا دیا گیا۔",
  roleName: "کردار کا نام (مثلاً فیس مددگار)",
  roleDesc: "تفصیل (اختیاری)",
  presets: "فوری آغاز:",
  presetFees: "فیس مددگار", presetAttendance: "حاضری مددگار",
  presetReadonly: "صرف دیکھنے والا", presetClear: "سب صاف کریں",
  searchPerms: "اجازتیں تلاش کریں…",
  selectedPerms: "اجازتیں منتخب",
  selectAll: "سب منتخب کریں", clearGroup: "صاف کریں",
  createRole: "کردار بنائیں", saveRole: "کردار محفوظ کریں", cancelEdit: "تبدیلی منسوخ کریں",
  assignTitle: "عملے کے صارف کو کردار دیں",
  assignRole: "کردار", assignUser: "عملے کا صارف", assignBtn: "دیں",
  selectRole: "کردار منتخب کریں", selectUser: "صارف منتخب کریں",
  viewWord: "صرف دیکھیں", manageWord: "شامل / تبدیل / حذف",
  staffTitle: "عملے کے صارفین (دفتر لاگ ان)",
  staffIntro: "دفتر کے اکاؤنٹس جو اس ایڈمن طرف سائن ان کرتے ہیں۔ اکاؤنٹ بنانا یا بند کرنا عملے کے اکاؤنٹس میں کریں؛ بھولا ہوا پن یہاں دوبارہ بنائیں۔",
  openStaffUsers: "عملے کے اکاؤنٹس کھولیں",
  noStaffUsers: "عملے کا کوئی صارف نہیں ملا۔",
  searchStaff: "عملے کے صارفین تلاش کریں…",
  assignClassTitle: "اساتذہ کو کلاسیں دیں",
  assignClassIntro: "استاد صرف وہی کلاسیں دیکھتا ہے جو یہاں دی جائیں (یا ٹائم ٹیبل میں ہوں)۔ استاد چنیں، کلاس چنیں، بٹن دبائیں — پھر استاد حاضری، ہوم ورک اور نمبر لگا سکے گا۔",
  assignSteps: "قدم ۱: استاد چنیں  ←  قدم ۲: کلاس اور مضمون چنیں  ←  قدم ۳: کلاس دیں دبائیں۔",
  noClassYet: "کو ابھی کوئی کلاس نہیں ملی — نیچے سے کلاس دیں تاکہ ان کا پورٹل خالی نہ ہو۔",
  quickDemo: "ڈیمو کلاسیں فوراً دیں",
  noAssignments: "ابھی اضافی کلاس ذمہ داریاں نہیں۔",
  teacherAccount: "استاد اکاؤنٹ", classWord: "کلاس", sectionWord: "سیکشن",
  subjectWord: "مضمون", classTeacher: "کلاس استاد",
  assignClassBtn: "کلاس دیں", classAssigned: "کلاس دے دی گئی۔",
  assignmentRemoved: "ذمہ داری ہٹا دی گئی۔", selectTeacher: "استاد منتخب کریں",
  reportTitle: "لاگ ان رپورٹ (پچھلے 7 دن)",
  attempts: "کوششیں", successful: "کامیاب", failed: "ناکام",
  mostFailedIps: "سب سے زیادہ ناکام IP",
  noAttempts: "ابھی سائن ان کی کوئی کوشش درج نہیں۔",
  when: "کب", who: "کون", result: "نتیجہ", ok: "ٹھیک",
  ipTitle: "IP فلٹر (اختیاری)",
  ipIntro: "بطور ڈیفالٹ بند ہے۔ بلاک لسٹ درج نیٹ ورکس کو روکتی ہے؛ اجازت لسٹ صرف درج نیٹ ورکس کو اجازت دیتی ہے (پہلے اپنا IP شامل کریں — اجازت کے اصول نہ ہوں تو کھلا رہتا ہے تاکہ آپ خود باہر نہ رہ جائیں)۔ استاد/طالب علم سائن ان پر لاگو ہوتا ہے۔",
  statusWord: "حالت", off: "بند", on: "آن",
  blocklist: "بلاک لسٹ", allowlist: "اجازت لسٹ",
  turnOn: "آن کریں", turnOff: "بند کریں", ipUpdated: "IP فلٹر اپڈیٹ ہو گیا۔",
  listWord: "فہرست", block: "روکیں", allow: "اجازت دیں",
  ipOrNetwork: "IP یا نیٹ ورک", noteWord: "نوٹ", addRule: "اصول شامل کریں",
  ruleAdded: "IP اصول شامل ہو گیا۔", ruleRemoved: "اصول ہٹا دیا گیا۔",
  testIp: "IP جانچیں", check: "جانچیں",
  ipAllowed: "اس IP کو اجازت ہے", ipDenied: "روکا گیا",
  somethingWrong: "کچھ غلط ہو گیا۔ دوبارہ کوشش کریں۔",
  done: "ہو گیا۔",
};

type Kind = "staff" | "student" | "parent" | "staff_user";
type PickItem = { id: number; label: string; sub: string; search: string };
type Slip = { name: string; detail?: string; username: string; pin: string;
  login_path: string; kind?: string; note?: string };

const inputCls = "block mt-1 border rounded-lg px-3 py-2 min-h-[44px] w-full bg-white";
const sectionCls = "border rounded-xl p-4 mb-6 bg-white";
const chipCls = "inline-flex items-center gap-1 border rounded-full px-3 py-1 text-sm min-h-[36px]";

function norm(s: any) { return String(s ?? "").toLowerCase(); }
function digits(s: any) { return String(s ?? "").replace(/\D/g, ""); }

/** Searchable picker: type to filter by name / class / phone, tap to pick. */
function Picker({ items, value, onPick, placeholder, emptyText, noMatchText,
  showingText, changeText, selectedText }: {
  items: PickItem[]; value: PickItem | null;
  onPick: (item: PickItem | null) => void; placeholder: string;
  emptyText: string; noMatchText: string; showingText: string;
  changeText: string; selectedText: string;
}) {
  const { tl, tlf } = useLanguage();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const needle = norm(q).trim();
    const d = digits(q);
    if (!needle) return items;
    return items.filter((i) => norm(i.search).includes(needle)
      || (d.length >= 3 && digits(i.search).includes(d)));
  }, [items, q]);
  if (value) {
    return (
      <div className="flex items-center gap-2 flex-wrap border rounded-lg px-3 py-2 mt-1 bg-green-50">
        <span className="text-sm"><strong>{selectedText}:</strong>{" "}
          {tl(String(value.label ?? ""))}{value.sub ? <span className="text-gray-600"> · {value.sub}</span> : null}
        </span>
        <button type="button" className="underline text-sm min-h-[44px] px-2"
          onClick={() => { onPick(null); setQ(""); setOpen(true); }}>
          {changeText}</button>
      </div>
    );
  }
  if (!items.length) return <p className="text-sm mt-2 text-gray-600">{emptyText}</p>;
  return (
    <div className="relative">
      <input className={inputCls} value={q} placeholder={placeholder}
        aria-label={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      {open && (
        <div className="border rounded-lg mt-1  overflow-y-auto bg-white ">
          {matches.length === 0 && (
            <p className="text-sm p-3 text-gray-600">{noMatchText}</p>)}
          {matches.slice(0, 30).map((i) => (
            <button key={i.id} type="button"
              className="block w-full text-left px-3 py-2 min-h-[44px] border-b"
              onClick={() => { onPick(i); setOpen(false); }}>
              <span className="font-medium">{tl(String(i.label ?? ""))}</span>
              {i.sub ? <span className="text-sm text-gray-600"> · {i.sub}</span> : null}
            </button>
          ))}
          {matches.length > 30 && (
            <p className="text-xs p-2 text-gray-500">
              {showingText} ({matches.length})</p>)}
        </div>
      )}
    </div>
  );
}

function slipText(s: Slip, t: typeof en) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${s.name}${s.detail ? ` (${s.detail})` : ""}\n${t.username}: ${s.username}\n${t.pin}: ${s.pin}\n${t.loginPage}: ${origin}${s.login_path}`;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  }
}

export default function RolesPage() {
  const { success, error } = useToast();
  const { language , tl} = useLanguage();
  const t = language === "ur" ? ur : en;
  const [catalog, setCatalog] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [teacherAccounts, setTeacherAccounts] = useState<any[]>([]);
  const [studentAccounts, setStudentAccounts] = useState<any[]>([]);
  const [parentAccounts, setParentAccounts] = useState<any[]>([]);
  const [assignments, setAssignments] = useState<any[]>([]);
  const [attempts, setAttempts] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [ip, setIp] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [partial, setPartial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>("staff");
  const [picked, setPicked] = useState<PickItem | null>(null);
  const [issued, setIssued] = useState<Slip | null>(null);
  const [bulkKind, setBulkKind] = useState<"student" | "parent">("student");
  const [bulkClass, setBulkClass] = useState("");
  const [bulkSection, setBulkSection] = useState("");
  const [bulkSafe, setBulkSafe] = useState(true);
  const [bulkResult, setBulkResult] = useState<any>(null);
  const [printSlips, setPrintSlips] = useState<Slip[]>([]);
  const [acctQ, setAcctQ] = useState("");
  const [acctKind, setAcctKind] = useState("all");
  const [acctStatus, setAcctStatus] = useState("all");
  const [staffQ, setStaffQ] = useState("");
  const [roleForm, setRoleForm] = useState({ name: "", description: "",
    permissions: [] as string[] });
  const [editingRole, setEditingRole] = useState<number | null>(null);
  const [permQ, setPermQ] = useState("");
  const [assign, setAssign] = useState({ role_id: "", user: null as PickItem | null });
  const [roleUsers, setRoleUsers] = useState<Record<number, any[] | null>>({});
  const [tassign, setTassign] = useState({ teacher_account_id: "",
    class_name: "", section: "", subject: "", is_class_teacher: false });
  const [ipForm, setIpForm] = useState({ list_type: "block", cidr: "", note: "" });
  const [ipTest, setIpTest] = useState("");
  const slipRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const jobs: [string, Promise<any>, (v: any) => void][] = [
      ["catalog", getPermissionCatalog(), setCatalog],
      ["roles", getCustomRoles(), setRoles],
      ["users", getStaffUsers(), (v) => setUsers(v as any[])],
      ["staff", getStaffMembers(), (v) => setStaff(v as any[])],
      ["teacherAccounts", getTeacherAccounts(), setTeacherAccounts],
      ["studentAccounts", getStudentAccounts(), setStudentAccounts],
      ["parentAccounts", getParentAccounts(), setParentAccounts],
      ["assignments", getTeacherAssignments(), setAssignments],
      ["attempts", getLoginAttempts(), setAttempts],
      ["students", getStudents({ page_size: 5000 } as any),
        (v) => setStudents((v as any)?.items || v || [])],
      ["summary", getLoginSummary(7), setSummary],
      ["ip", getIpFilter(), setIp],
    ];
    const results = await Promise.allSettled(jobs.map((j) => j[1]));
    let failed = 0;
    results.forEach((r, i) => {
      if (r.status === "fulfilled") jobs[i][2](r.value);
      else failed += 1;
    });
    setLoadFailed(failed === jobs.length);
    setPartial(failed > 0 && failed < jobs.length);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try { await fn(); success(ok); await load(); }
    catch (err: any) { error(err?.message || t.somethingWrong); }
    setBusy(false);
  };

  /* ---- pickers ---- */
  const teacherItems: PickItem[] = useMemo(() => staff
    .filter((s) => s.is_active !== false)
    .map((s) => ({ id: s.id, label: s.name,
      sub: [s.designation, s.phone].filter(Boolean).join(" · "),
      search: `${s.name} ${s.designation || ""} ${s.phone || ""}` })),
    [staff]);
  const studentItems: PickItem[] = useMemo(() => students
    .filter((s) => !s.status || s.status === "Active")
    .map((s) => ({ id: s.id,
      label: s.full_name || `${s.first_name || ""} ${s.last_name || ""}`.trim(),
      sub: `${s.class_name}${s.section ? ` (${s.section})` : ""} · ${s.student_id}`
        + (s.guardian_phone ? ` · ${s.guardian_phone}` : ""),
      search: `${s.full_name || ""} ${s.first_name || ""} ${s.last_name || ""} `
        + `${s.class_name} ${s.section || ""} ${s.student_id} `
        + `${s.father_name || ""} ${s.guardian_phone || ""}` })),
    [students]);
  const staffUserItems: PickItem[] = useMemo(() => users.map((u) => ({
    id: u.id, label: u.name, sub: `${u.username} · ${u.role}`,
    search: `${u.name} ${u.username} ${u.role}` })), [users]);

  const pickedStudent = useMemo(() => (kind === "student" || kind === "parent")
    && picked ? students.find((s) => s.id === picked.id) : null,
    [kind, picked, students]);
  const existingLogin = useMemo(() => {
    if (!picked) return false;
    if (kind === "staff")
      return teacherAccounts.some((a) => a.staff_member_id === picked.id);
    if (kind === "student")
      return studentAccounts.some((a) => a.student_id === picked.id);
    if (kind === "parent" && pickedStudent)
      return parentAccounts.some(
        (a) => digits(a.phone) === digits(pickedStudent.guardian_phone));
    return kind === "staff_user";
  }, [kind, picked, pickedStudent, teacherAccounts, studentAccounts, parentAccounts]);
  const parentPhoneOk = kind !== "parent" || !pickedStudent
    || digits(pickedStudent.guardian_phone).length >= 10;

  const issue = async (payload: any) => {
    setBusy(true); setIssued(null);
    try {
      const r = await generateCredentials(payload);
      setIssued(r as Slip);
      await load();
      setTimeout(() => slipRef.current?.scrollIntoView(
        { behavior: "smooth", block: "center" }), 50);
    } catch (err: any) { error(err?.message || t.somethingWrong); }
    setBusy(false);
  };

  const issuePicked = () => {
    if (!picked) return;
    if (existingLogin && !window.confirm(t.confirmReset)) return;
    issue({ kind, target_id: picked.id,
      create_parent_for_student: kind === "parent" });
  };

  const resetAccount = (a: any) => {
    if (!window.confirm(t.confirmReset)) return;
    if (a.kind === "teacher")
      issue({ kind: "staff", target_id: a.staff_member_id });
    else if (a.kind === "student")
      issue({ kind: "student", target_id: a.student_id });
    else issue({ kind: "parent", target_id: a.id });
  };

  const printNow = (slips: Slip[]) => {
    setPrintSlips(slips);
    setTimeout(() => window.print(), 80);
  };

  const doCopy = async (text: string) => {
    if (await copyText(text)) success(t.copied);
    else error(t.copyFailed);
  };

  /* ---- bulk ---- */
  const classNames = useMemo(() => Array.from(new Set(
    students.map((s) => s.class_name).filter(Boolean))).sort(), [students]);
  const sectionNames = useMemo(() => Array.from(new Set(students
    .filter((s) => s.class_name === bulkClass)
    .map((s) => s.section).filter(Boolean))).sort(), [students, bulkClass]);
  const bulkStudents = useMemo(() => students.filter((s) =>
    s.class_name === bulkClass && (!s.status || s.status === "Active")
    && (!bulkSection || s.section === bulkSection)),
    [students, bulkClass, bulkSection]);
  const bulkWithout = useMemo(() => {
    if (bulkKind === "student") {
      const have = new Set(studentAccounts.map((a) => a.student_id));
      return bulkStudents.filter((s) => !have.has(s.id)).length;
    }
    const phones = new Set(parentAccounts.map((a) => digits(a.phone)));
    const seen = new Set<string>(); let n = 0;
    bulkStudents.forEach((s) => {
      const p = digits(s.guardian_phone);
      if (p.length >= 10 && !phones.has(p) && !seen.has(p)) { seen.add(p); n += 1; }
    });
    return n;
  }, [bulkKind, bulkStudents, studentAccounts, parentAccounts]);

  const runBulk = async () => {
    if (!bulkClass) { error(t.pickClass); return; }
    if (!bulkSafe && !window.confirm(t.confirmBulkReset)) return;
    setBusy(true); setBulkResult(null);
    try {
      const r = await generateCredentialsBulk({ kind: bulkKind,
        class_name: bulkClass, section: bulkSection || null,
        only_without_account: bulkSafe });
      setBulkResult(r);
      success(`${r.issued} ${t.bulkDone}`);
      await load();
    } catch (err: any) { error(err?.message || t.somethingWrong); }
    setBusy(false);
  };

  /* ---- unified accounts ---- */
  const accounts = useMemo(() => {
    const rows: any[] = [
      ...teacherAccounts.map((a) => ({ ...a, kind: "teacher",
        kindLabel: t.teacher,
        detail: [a.designation, a.phone].filter(Boolean).join(" · "),
        search: `${a.name || ""} ${a.username} ${a.designation || ""} ${a.phone || ""}` })),
      ...studentAccounts.map((a) => ({ ...a, kind: "student",
        kindLabel: t.student,
        detail: `${a.class_name || ""}${a.section ? ` (${a.section})` : ""}`
          + ` · ${a.student_code || ""}`
          + (a.guardian_phone ? ` · ${a.guardian_phone}` : ""),
        search: `${a.name || ""} ${a.username} ${a.class_name || ""} `
          + `${a.student_code || ""} ${a.father_name || ""} ${a.guardian_phone || ""}` })),
      ...parentAccounts.map((a) => ({ ...a, kind: "parent",
        kindLabel: t.parent,
        detail: `${t.children}: ${(a.children || []).map((c: any) =>
          `${c.name} (${c.class_name}${c.section ? " " + c.section : ""})`).join(", ") || "—"}`,
        search: `${a.name || ""} ${a.phone} ${(a.children || [])
          .map((c: any) => c.name).join(" ")}` })),
    ];
    const needle = norm(acctQ).trim(); const d = digits(acctQ);
    return rows.filter((r) =>
      (acctKind === "all" || r.kind === acctKind)
      && (acctStatus === "all" || (acctStatus === "active") === !!r.is_active)
      && (!needle || norm(r.search).includes(needle)
        || (d.length >= 3 && digits(r.search).includes(d))));
  }, [teacherAccounts, studentAccounts, parentAccounts, acctQ, acctKind, acctStatus, t]);

  const toggleAccount = (a: any) => {
    if (a.is_active && !window.confirm(t.confirmDisable)) return;
    const fn = a.kind === "teacher" ? setTeacherAccountActive
      : a.kind === "student" ? setStudentAccountActive : setParentAccountActive;
    run(() => fn(a.id, !a.is_active), t.accountUpdated);
  };

  /* ---- custom roles ---- */
  const permGroups = useMemo(() => {
    const groups = new Map<string, any[]>();
    catalog.forEach((p) => {
      const mod = String(p.key).split(".")[0];
      if (!groups.has(mod)) groups.set(mod, []);
      groups.get(mod)!.push(p);
    });
    const needle = norm(permQ).trim();
    return Array.from(groups.entries()).map(([mod, perms]) => ({
      mod,
      label: (perms.find((p) => p.key === `${mod}.view`)?.label || mod)
        .replace(/^View /, "").replace(/^./, (c: string) => c.toUpperCase()),
      perms: needle ? perms.filter((p) => norm(p.label).includes(needle)
        || norm(p.key).includes(needle)) : perms,
    })).filter((g) => g.perms.length);
  }, [catalog, permQ]);
  const permLabel = useCallback((key: string) =>
    catalog.find((p) => p.key === key)?.label || key, [catalog]);
  const togglePerm = (key: string) =>
    setRoleForm((f) => ({ ...f, permissions: f.permissions.includes(key)
      ? f.permissions.filter((p) => p !== key) : [...f.permissions, key] }));
  const setPerms = (keys: string[]) =>
    setRoleForm((f) => ({ ...f, permissions: Array.from(new Set(keys)) }));
  const preset = (name: string) => {
    const keys = catalog.map((p) => p.key);
    if (name === "clear") setPerms([]);
    else if (name === "readonly")
      setPerms(keys.filter((k) => k.endsWith(".view")
        && !["users", "backup", "audit", "payroll", "accounts",
          "api_keys", "owner_reports", "schools"].includes(k.split(".")[0])));
    else if (name === "fees")
      setPerms(["dashboard.view", "students.view", "fees.view",
        "fees.collect", "fees.generate", "reports.view"]
        .filter((k) => keys.includes(k)));
    else if (name === "attendance")
      setPerms(["dashboard.view", "students.view", "attendance.view",
        "attendance.mark", "homework.view", "notices.view"]
        .filter((k) => keys.includes(k)));
  };
  const saveRole = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (editingRole) await updateCustomRole(editingRole, roleForm);
      else await createCustomRole(roleForm);
      setRoleForm({ name: "", description: "", permissions: [] });
      setEditingRole(null);
    }, t.roleSaved);
  };

  const kindHint = kind === "staff" ? t.teacherHint
    : kind === "student" ? t.studentHint
    : kind === "parent" ? t.parentHint : t.staffHint;
  const pickerItems = kind === "staff" ? teacherItems
    : kind === "staff_user" ? staffUserItems : studentItems;
  const pickerPlaceholder = kind === "staff" ? t.searchTeacher
    : kind === "student" ? t.searchStudent
    : kind === "parent" ? t.searchParentStudent : t.searchStaffUser;
  const pickerEmpty = kind === "staff" ? t.noStaffYet
    : kind === "staff_user" ? t.noStaffUsers : t.noStudentsYet;

  const slipCard = (s: Slip, key: React.Key) => (
    <div key={key} className="border-2 border-amber-400 rounded-xl p-4 bg-amber-50">
      <div className="font-semibold">{s.name}
        {s.detail ? <span className="text-sm font-normal text-gray-600"> · {s.detail}</span> : null}
      </div>
      <div className="mt-1 text-base">
        {t.username}: <strong dir="ltr">{s.username}</strong><br />
        {t.pin}: <strong dir="ltr" className="text-xl ">{s.pin}</strong><br />
        {t.loginPage}: <span dir="ltr">{s.login_path}</span>
      </div>
    </div>
  );

  return (
    <AppShell>
      <SettingsPageShell
        title={t.title}
        description={t.desc}
        icon={<ShieldCheck size={24} color="#fff" />}
        accentColor="#7C3AED" accentBg="#F5F3FF" tag={tl("Access Control")}
        adminOnly={true}
      >
       <div style={language === "ur" ? { lineHeight: 2 } : undefined}>
        {/* Print-only slips: printing shows slips, not the whole page. */}
        <style>{`@media print {
          body * { visibility: hidden !important; }
          #sfm-print-slips, #sfm-print-slips * { visibility: visible !important; }
          #sfm-print-slips { position: absolute; inset: 0; padding: 16px;
            display: grid; grid-template-columns: 1fr 1fr; gap: 12px;
            align-content: start; }
        }
        @media screen { #sfm-print-slips { display: none; } }`}</style>
        <div id="sfm-print-slips" aria-hidden="true">
          {printSlips.map((s, i) => slipCard(s, i))}
        </div>

        <nav className="flex gap-2 flex-wrap mb-6" aria-label={t.title}>
          {[[t.navIssue, "#issue"], [t.navTeacherClasses, "#teacher-classes"], [t.navAccounts, "#accounts"],
            [t.navBulk, "#bulk"], [t.navRoles, "#roles"],
            [t.navStaff, "#staff-users"], [t.navMore, "#report"]]
            .map(([label, href]) => (
              <a key={href} href={href} className={chipCls}>{tl(String(label ?? ""))}</a>))}
        </nav>

        {loading && <p className="text-sm mb-6" role="status">{t.loading}</p>}
        {loadFailed && (
          <div className="border bg-red-50 rounded-xl p-4 mb-6" role="alert">
            <p className="text-sm mb-2">{t.loadError}</p>
            <Button onClick={() => { setLoading(true); load(); }}>{t.retry}</Button>
          </div>
        )}
        {partial && !loading && (
          <div className="border border-amber-300 bg-amber-50 rounded-xl p-4 mb-6" role="alert">
            <p className="text-sm mb-2">{t.partialError}</p>
            <Button variant="outline" onClick={() => load()}>{t.retry}</Button>
          </div>
        )}

        {/* ---------- Step-by-step: give a login ---------- */}
        <section id="issue" className={sectionCls}>
          <h2 className="font-semibold text-lg mb-1">{t.issueTitle}</h2>
          <p className="text-sm mb-4 text-gray-600">{t.issueIntro}</p>

          <h3 className="font-medium mb-2">{t.step1}</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2" role="radiogroup" aria-label={t.step1}>
            {([["staff", t.teacher], ["student", t.student],
               ["parent", t.parent], ["staff_user", t.staffUser]] as [Kind, string][])
              .map(([k, label]) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k}
                  className="border rounded-xl px-3 py-3 min-h-[48px] font-medium"
                  style={kind === k
                    ? { background: "#111318", color: "#fff", borderColor: "#111318" }
                    : { background: "#fff" }}
                  onClick={() => { setKind(k); setPicked(null); }}>
                  {tl(String(label ?? ""))}</button>
              ))}
          </div>
          <p className="text-sm text-gray-600 mb-4">{kindHint}</p>

          <h3 className="font-medium mb-1">{t.step2}</h3>
          <Picker items={pickerItems} value={picked} onPick={setPicked}
            placeholder={pickerPlaceholder} emptyText={pickerEmpty}
            noMatchText={t.noMatch} showingText={t.showingFirst}
            changeText={t.change} selectedText={t.selected} />

          {picked && kind === "parent" && pickedStudent && (
            parentPhoneOk ? (
              <p className="text-sm mt-3">{t.guardianPhone}:{" "}
                <strong dir="ltr">{pickedStudent.guardian_phone}</strong></p>
            ) : (
              <p className="text-sm mt-3 text-red-700" role="alert">
                {t.noGuardianPhone}</p>
            )
          )}
          {picked && (
            <p className={`text-sm mt-3 rounded-lg px-3 py-2 ${
              existingLogin ? "bg-amber-50 border border-amber-300" : "bg-green-50 border border-green-300"}`}>
              {existingLogin ? `⚠ ${t.alreadyHasWarn}` : t.willCreate}</p>
          )}

          <h3 className="font-medium mt-4 mb-2">{t.step3}</h3>
          <Button disabled={busy || !picked || !parentPhoneOk}
            onClick={issuePicked} className="min-h-[48px]">
            {existingLogin ? t.resetPinBtn : t.createLogin}</Button>
          {!picked && <p className="text-sm text-gray-500 mt-2">{t.pickFirst}</p>}

          {issued && (
            <div ref={slipRef} className="mt-4" role="alert">
              <h3 className="font-semibold mb-2">{t.slipTitle}</h3>
              {slipCard(issued, "issued")}
              <p className="text-sm text-gray-600 mt-2">{t.slipWarn}</p>
              <div className="flex gap-2 flex-wrap mt-3">
                <Button type="button" onClick={() => doCopy(slipText(issued, t))}>
                  {t.copySlip}</Button>
                <Button type="button" variant="outline"
                  onClick={() => printNow([issued])}>{t.printSlip}</Button>
                <Button type="button" variant="ghost"
                  onClick={() => setIssued(null)}>{t.hideSlip}</Button>
              </div>
            </div>
          )}
        </section>

        {/* ---------- Teacher class assignments ---------- */}
        <section id="teacher-classes" className={sectionCls}>
          <h2 className="font-semibold text-lg mb-1">{t.assignClassTitle}</h2>
          <p className="text-sm mb-2 text-gray-600">{t.assignClassIntro}</p>
          <p className="text-sm mb-3 font-medium">{t.assignSteps}</p>
          {teacherAccounts.filter((a) => !assignments.some(
            (x) => x.teacher_account_id === a.id)).map((a) => (
            <p key={a.id} className="text-sm mb-2 border border-amber-300 bg-amber-50 rounded-xl px-3 py-2">
              ⚠ <strong>{a.name}</strong> {t.noClassYet}{" "}
              <button type="button" className="underline font-semibold min-h-[44px]"
                onClick={() => setTassign({ ...tassign, teacher_account_id: String(a.id) })}>
                {t.selectTeacher}</button>{" "}
              <button type="button" disabled={busy}
                className="underline font-semibold min-h-[44px]"
                onClick={() => {
                  const classes = Array.from(new Set(students.map(
                    (x) => x.class_name).filter(Boolean))).sort();
                  const cls = classes.includes("Grade 3") ? tl("Grade 3") : classes[0];
                  if (!cls) return;
                  run(async () => {
                    for (const subject of ["Maths", "English", "Urdu"]) {
                      try {
                        await createTeacherAssignment({
                          teacher_account_id: a.id, class_name: cls,
                          section: "A", subject,
                          is_class_teacher: subject === "Maths",
                        });
                      } catch { /* already assigned */ }
                    }
                  }, t.classAssigned);
                }}>{t.quickDemo}{' '}{tl("(Grade 3-A)")}</button>
            </p>))}
          {!loading && assignments.length === 0 && (
            <p className="text-sm text-gray-600 mb-3">{t.noAssignments}</p>)}
          {assignments.map((a) => {
            const acct = teacherAccounts.find(
              (x) => x.id === a.teacher_account_id);
            return (
              <p key={a.id} className="text-sm py-1">
                {acct ? `${acct.name} (${acct.username})`
                  : `${t.teacherAccount} #${a.teacher_account_id}`}
                {" · "}{a.class_name}{a.section ? ` (${a.section})` : ""}
                {a.subject ? ` · ${a.subject}` : ""}
                {a.is_class_teacher ? ` · ${t.classTeacher}` : ""}{" "}
                <button className="underline min-h-[44px] px-1" disabled={busy}
                  onClick={() => run(() => deleteTeacherAssignment(a.id),
                    t.assignmentRemoved)}>{t.remove}</button></p>
            );
          })}
          <div className="flex gap-2 flex-wrap items-end mt-2">
            <label className="text-sm">{t.teacher}
              <select className={inputCls} value={tassign.teacher_account_id}
                onChange={(e) => setTassign(
                  { ...tassign, teacher_account_id: e.target.value })}>
                <option value="">{t.selectTeacher}</option>
                {teacherAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.username})</option>))}
              </select></label>
            <label className="text-sm">{t.classWord}
              <select className={inputCls} value={tassign.class_name}
                onChange={(e) => setTassign(
                  { ...tassign, class_name: e.target.value })}>
                <option value="">{t.pickClass}</option>
                {Array.from(new Set(students.map((x) => x.class_name).filter(Boolean)))
                  .sort().map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
              </select></label>
            <label className="text-sm">{t.sectionWord}
              <select className={inputCls} value={tassign.section}
                onChange={(e) => setTassign(
                  { ...tassign, section: e.target.value })}>
                <option value="">{t.allSections}</option>
                {["A", "B", "C", "D"].map((x) =>
                  <option key={x} value={x}>{tl(String(x ?? ""))}</option>)}
              </select></label>
            <label className="text-sm">{t.subjectWord}
              <input className={inputCls} list="sfm-subjects" value={tassign.subject}
                placeholder={tl("Maths / English / Urdu…")}
                onChange={(e) => setTassign(
                  { ...tassign, subject: e.target.value })} /></label>
            <label className="text-sm flex gap-2 items-center min-h-[44px]">
              <input type="checkbox" checked={tassign.is_class_teacher}
                onChange={(e) => setTassign(
                  { ...tassign, is_class_teacher: e.target.checked })} />
              {t.classTeacher}</label>
            <Button disabled={busy || !tassign.teacher_account_id
              || !tassign.class_name} className="min-h-[48px]"
              onClick={() => run(() => createTeacherAssignment({
                teacher_account_id: Number(tassign.teacher_account_id),
                class_name: tassign.class_name,
                section: tassign.section.trim() || null,
                subject: tassign.subject.trim() || null,
                is_class_teacher: tassign.is_class_teacher,
              }), t.classAssigned)}>{t.assignClassBtn}</Button>
          </div>
          <datalist id="sfm-subjects">
            {["Maths", "English", "Urdu", "Science", "Islamiat", "Computer", "Social Studies"]
              .map((x) => <option key={x} value={x} />)}
          </datalist>
        </section>

        
        {/* ---------- All accounts ---------- */}
        <section id="accounts" className={sectionCls}>
          <h2 className="font-semibold text-lg mb-1">{t.accountsTitle}</h2>
          <p className="text-sm mb-3 text-gray-600">{t.accountsIntro}</p>
          <div className="flex gap-2 flex-wrap mb-3">
            <input className={`${inputCls} flex-1 min-w-[200px]`} value={acctQ}
              placeholder={t.searchAccounts} aria-label={t.searchAccounts}
              onChange={(e) => setAcctQ(e.target.value)} />
            <select className="border rounded-lg px-3 py-2 min-h-[44px] bg-white"
              value={acctKind} aria-label={t.allKinds}
              onChange={(e) => setAcctKind(e.target.value)}>
              <option value="all">{t.allKinds}</option>
              <option value="teacher">{t.teacher}</option>
              <option value="student">{t.student}</option>
              <option value="parent">{t.parent}</option>
            </select>
            <select className="border rounded-lg px-3 py-2 min-h-[44px] bg-white"
              value={acctStatus} aria-label={t.allStatuses}
              onChange={(e) => setAcctStatus(e.target.value)}>
              <option value="all">{t.allStatuses}</option>
              <option value="active">{t.active}</option>
              <option value="disabled">{t.disabled}</option>
            </select>
          </div>
          {!loading && teacherAccounts.length + studentAccounts.length
            + parentAccounts.length === 0 && (
            <p className="text-sm text-gray-600">{t.noAccounts}</p>)}
          {accounts.length === 0 && teacherAccounts.length + studentAccounts.length
            + parentAccounts.length > 0 && (
            <p className="text-sm text-gray-600">{t.noAccountsMatch}</p>)}
          <div className="">
            {accounts.slice(0, 100).map((a) => (
              <div key={`${a.kind}-${a.id}`}
                className="py-3 flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[220px]">
                  <span className="font-medium">{a.name || a.username}</span>{" "}
                  <span className={chipCls}>{a.kindLabel}</span>{" "}
                  <span className={`text-sm font-medium ${
                    a.is_active ? "text-emerald-700" : "text-red-700"}`}>
                    {a.is_active ? t.active : t.disabled}</span>
                  <div className="text-sm text-gray-600">
                    <span dir="ltr">{a.username}</span>
                    {a.detail ? ` · ${a.detail}` : ""}
                    {" · "}{t.lastLogin}: {a.last_login_at
                      ? new Date(a.last_login_at).toLocaleString() : t.never}
                  </div>
                </div>
                <Button size="sm" variant="outline" disabled={busy}
                  className="min-h-[44px]"
                  onClick={() => resetAccount(a)}>{t.resetPin}</Button>
                <Button size="sm" variant={a.is_active ? "danger" : "primary"}
                  disabled={busy} className="min-h-[44px]"
                  onClick={() => toggleAccount(a)}>
                  {a.is_active ? t.disable : t.enable}</Button>
              </div>
            ))}
          </div>
          {accounts.length > 100 && (
            <p className="text-xs text-gray-500 mt-2">
              {t.showingFirst} ({accounts.length})</p>)}
        </section>

        {/* ---------- Bulk class issue ---------- */}
        <section id="bulk" className={sectionCls}>
          <h2 className="font-semibold text-lg mb-1">{t.bulkTitle}</h2>
          <p className="text-sm mb-3 text-gray-600">{t.bulkIntro}</p>
          <div className="flex gap-2 flex-wrap items-end">
            <label className="text-sm">{t.bulkFor}
              <select className={inputCls} value={bulkKind}
                onChange={(e) => setBulkKind(e.target.value as any)}>
                <option value="student">{t.student}</option>
                <option value="parent">{t.parent}</option>
              </select></label>
            <label className="text-sm">{t.bulkClass}
              <select className={inputCls} value={bulkClass}
                onChange={(e) => { setBulkClass(e.target.value); setBulkSection(""); }}>
                <option value="">{t.pickClass}</option>
                {classNames.map((c) => <option key={c} value={c}>{tl(String(c ?? ""))}</option>)}
              </select></label>
            <label className="text-sm">{t.bulkSection}
              <select className={inputCls} value={bulkSection}
                onChange={(e) => setBulkSection(e.target.value)}>
                <option value="">{t.allSections}</option>
                {sectionNames.map((s) => <option key={s} value={s}>{tl(String(s ?? ""))}</option>)}
              </select></label>
          </div>
          <div className="mt-3 space-y-2">
            <label className="flex gap-2 text-sm min-h-[44px]" style={{ width: "100%" }}>
              <input type="radio" className="mt-1" checked={bulkSafe}
                onChange={() => setBulkSafe(true)} /> {t.bulkSafe}</label>
            <label className="flex gap-2 text-sm min-h-[44px]" style={{ width: "100%" }}>
              <input type="radio" className="mt-1" checked={!bulkSafe}
                onChange={() => setBulkSafe(false)} /> {t.bulkReset}</label>
          </div>
          {bulkClass && (
            <p className="text-sm mt-2">
              <strong>{bulkStudents.length}</strong> {t.bulkCount}
              {" · "}<strong>{bulkWithout}</strong> {t.bulkWithout}</p>
          )}
          <Button disabled={busy || !bulkClass} onClick={runBulk}
            className="min-h-[48px] mt-3">{t.bulkBtn}</Button>

          {bulkResult && (
            <div className="mt-4" role="alert">
              <p className="font-semibold">
                {bulkResult.issued} {t.bulkDone}
                {bulkResult.skipped?.length
                  ? ` · ${bulkResult.skipped.length} ${t.bulkSkipped}` : ""}
              </p>
              {bulkResult.slips?.length > 0 && (
                <>
                  <div className="grid md:grid-cols-2 gap-3 mt-3">
                    {bulkResult.slips.map((s: Slip, i: number) => slipCard(s, i))}
                  </div>
                  <div className="flex gap-2 flex-wrap mt-3">
                    <Button type="button" onClick={() => doCopy(
                      bulkResult.slips.map((s: Slip) => slipText(s, t)).join("\n\n"))}>
                      {t.copyAll}</Button>
                    <Button type="button" variant="outline"
                      onClick={() => printNow(bulkResult.slips)}>{t.printAll}</Button>
                    <Button type="button" variant="ghost"
                      onClick={() => setBulkResult(null)}>{t.hideAll}</Button>
                  </div>
                </>
              )}
              {bulkResult.skipped?.length > 0 && (
                <div className="mt-3">
                  <h3 className="font-medium text-sm">{t.skippedTitle}</h3>
                  <ul className="text-sm text-gray-600 list-disc pl-5">
                    {bulkResult.skipped.map((x: any, i: number) => (
                      <li key={i}>{x.name} — {x.reason}</li>))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        {/* ---------- Custom roles ---------- */}
        <section id="roles" className={sectionCls}>
          <h2 className="font-semibold text-lg mb-1">{t.rolesTitle}</h2>
          <p className="text-sm mb-3 text-gray-600">{t.rolesIntro}</p>
          {!loading && roles.length === 0 && (
            <p className="text-sm text-gray-600 mb-3">{t.noRoles}</p>)}
          {roles.map((r) => (
            <div key={r.id} className="border rounded-xl p-3 mb-2">
              <strong>{r.name}</strong>
              {r.is_active ? "" : ` (${t.inactive})`}
              {" · "}{r.assigned_user_count} {t.usersWord}
              {r.description ? (
                <div className="text-sm text-gray-600">{r.description}</div>) : null}
              <div className="flex gap-1 flex-wrap mt-2">
                {(r.permissions || []).length === 0
                  ? <span className="text-sm text-gray-500">—</span>
                  : r.permissions.map((p: string) => (
                    <span key={p} className={chipCls} title={p}>
                      {permLabel(p)}</span>))}
              </div>
              {roleUsers[r.id] && roleUsers[r.id]!.map((u: any) => (
                <div key={u.user_id} className="text-sm mt-1">
                  {u.name} (<span dir="ltr">{u.username}</span>){" "}
                  <button className="underline min-h-[44px] px-1" disabled={busy}
                    onClick={() => run(async () => {
                      await unassignCustomRole(r.id, u.user_id);
                      setRoleUsers({ ...roleUsers, [r.id]: null });
                    }, t.roleRemoved)}>{t.remove}</button>
                </div>
              ))}
              <div className="flex gap-2 flex-wrap mt-2">
                <Button size="sm" variant="outline" disabled={busy}
                  className="min-h-[44px]" onClick={() => {
                    setEditingRole(r.id);
                    setRoleForm({ name: r.name,
                      description: r.description || "",
                      permissions: r.permissions || [] });
                  }}>{t.edit}</Button>
                <Button size="sm" variant="outline" disabled={busy}
                  className="min-h-[44px]" onClick={async () => {
                    if (roleUsers[r.id]) {
                      setRoleUsers({ ...roleUsers, [r.id]: null });
                    } else {
                      try {
                        setRoleUsers({ ...roleUsers,
                          [r.id]: await getRoleUsers(r.id) });
                      } catch (err: any) {
                        error(err?.message || t.somethingWrong);
                      }
                    }
                  }}>{roleUsers[r.id] ? t.hideUsers : t.showUsers}</Button>
                <Button size="sm" variant="danger" disabled={busy}
                  className="min-h-[44px]" onClick={() => {
                    if (window.confirm(t.confirmDeleteRole))
                      run(() => deleteCustomRole(r.id), t.roleDeleted);
                  }}>{t.deleteRole}</Button>
              </div>
            </div>
          ))}

          <form onSubmit={saveRole} className="mt-4">
            <div className="grid md:grid-cols-2 gap-3">
              <label className="text-sm">{t.roleName}
                <input className={inputCls} value={roleForm.name} required
                  onChange={(e) => setRoleForm(
                    { ...roleForm, name: e.target.value })} /></label>
              <label className="text-sm">{t.roleDesc}
                <input className={inputCls} value={roleForm.description}
                  onChange={(e) => setRoleForm(
                    { ...roleForm, description: e.target.value })} /></label>
            </div>
            <div className="flex gap-2 flex-wrap items-center mt-3">
              <span className="text-sm font-medium">{t.presets}</span>
              <Button type="button" size="sm" variant="outline"
                className="min-h-[44px]" onClick={() => preset("fees")}>
                {t.presetFees}</Button>
              <Button type="button" size="sm" variant="outline"
                className="min-h-[44px]" onClick={() => preset("attendance")}>
                {t.presetAttendance}</Button>
              <Button type="button" size="sm" variant="outline"
                className="min-h-[44px]" onClick={() => preset("readonly")}>
                {t.presetReadonly}</Button>
              <Button type="button" size="sm" variant="ghost"
                className="min-h-[44px]" onClick={() => preset("clear")}>
                {t.presetClear}</Button>
              <span className="text-sm text-gray-600">
                {roleForm.permissions.length} {t.selectedPerms}</span>
            </div>
            <input className={`${inputCls} mt-3`} value={permQ}
              placeholder={t.searchPerms} aria-label={t.searchPerms}
              onChange={(e) => setPermQ(e.target.value)} />
            <div className="grid md:grid-cols-2 gap-3 my-3">
              {permGroups.map((g) => (
                <fieldset key={g.mod} className="border rounded-xl p-3">
                  <legend className="text-sm font-semibold px-1">{tl(String(g.label ?? ""))}</legend>
                  {g.perms.map((p) => (
                    <label key={p.key}
                      className="text-sm flex gap-2 items-center min-h-[44px]" style={{ width: "100%" }}>
                      <input type="checkbox"
                        checked={roleForm.permissions.includes(p.key)}
                        onChange={() => togglePerm(p.key)} />
                      <span>{tl(String(p.label ?? ""))}
                        {(p.key.endsWith(".view") || p.key.endsWith(".manage")) && (
                          <span className="text-gray-400"> · {
                            p.key.endsWith(".view") ? t.viewWord : t.manageWord}
                          </span>)}</span>
                    </label>
                  ))}
                  <div className="flex gap-3 mt-1">
                    <button type="button" className="underline text-sm min-h-[44px]"
                      onClick={() => setPerms([...roleForm.permissions,
                        ...g.perms.map((p) => p.key)])}>{t.selectAll}</button>
                    <button type="button" className="underline text-sm min-h-[44px]"
                      onClick={() => setPerms(roleForm.permissions.filter(
                        (k) => !g.perms.some((p) => p.key === k)))}>
                      {t.clearGroup}</button>
                  </div>
                </fieldset>
              ))}
            </div>
            <div className="flex gap-2 flex-wrap">
              <Button disabled={busy} className="min-h-[48px]">
                {editingRole ? t.saveRole : t.createRole}</Button>
              {editingRole && (
                <Button type="button" variant="ghost" className="min-h-[48px]"
                  onClick={() => { setEditingRole(null);
                    setRoleForm({ name: "", description: "", permissions: [] }); }}>
                  {t.cancelEdit}</Button>
              )}
            </div>
          </form>

          <h3 className="font-medium mt-6 mb-2">{t.assignTitle}</h3>
          <div className="grid md:grid-cols-2 gap-3 items-start">
            <label className="text-sm">{t.assignRole}
              <select className={inputCls} value={assign.role_id}
                onChange={(e) => setAssign({ ...assign, role_id: e.target.value })}>
                <option value="">{t.selectRole}</option>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>))}
              </select></label>
            <div className="text-sm">{t.assignUser}
              <Picker items={staffUserItems} value={assign.user}
                onPick={(u) => setAssign({ ...assign, user: u })}
                placeholder={t.searchStaffUser} emptyText={t.noStaffUsers}
                noMatchText={t.noMatch} showingText={t.showingFirst}
                changeText={t.change} selectedText={t.selected} />
            </div>
          </div>
          <Button disabled={busy || !assign.role_id || !assign.user}
            className="min-h-[48px] mt-3"
            onClick={() => run(async () => {
              await assignCustomRole(Number(assign.role_id), assign.user!.id);
              setAssign({ role_id: "", user: null });
            }, t.roleAssigned)}>{t.assignBtn}</Button>
        </section>

        {/* ---------- Staff users ---------- */}
        <section id="staff-users" className={sectionCls}>
          <h2 className="font-semibold text-lg mb-1">{t.staffTitle}</h2>
          <p className="text-sm mb-3 text-gray-600">{t.staffIntro}</p>
          <Link href="/settings/users"
            className="underline text-sm inline-block min-h-[44px] py-2">
            {t.openStaffUsers}</Link>
          <input className={inputCls} value={staffQ}
            placeholder={t.searchStaff} aria-label={t.searchStaff}
            onChange={(e) => setStaffQ(e.target.value)} />
          {!loading && users.length === 0 && (
            <p className="text-sm text-gray-600 mt-3">{t.noStaffUsers}</p>)}
          <div className="mt-2">
            {users.filter((u) => !staffQ
              || norm(`${u.name} ${u.username} ${u.role}`).includes(norm(staffQ)))
              .map((u) => (
                <div key={u.id}
                  className="py-3 flex flex-wrap items-center gap-2">
                  <div className="flex-1 min-w-[200px]">
                    <span className="font-medium">{u.name}</span>{" "}
                    <span className={chipCls}>{tl(String(u.role ?? ""))}</span>{" "}
                    <span className={`text-sm font-medium ${
                      u.is_active === false ? "text-red-700" : "text-emerald-700"}`}>
                      {u.is_active === false ? t.disabled : t.active}</span>
                    <div className="text-sm text-gray-600" dir="ltr">{u.username}</div>
                  </div>
                  <Button size="sm" variant="outline" disabled={busy}
                    className="min-h-[44px]" onClick={() => {
                      if (window.confirm(t.confirmReset))
                        issue({ kind: "staff_user", target_id: u.id });
                    }}>{t.resetPin}</Button>
                </div>
              ))}
          </div>
        </section>

        {/* ---------- Login report + IP filter ---------- */}
        <section id="report" className={sectionCls}>
          <h2 className="font-semibold text-lg mb-2">{t.reportTitle}</h2>
          {summary && <p className="text-sm">{summary.total} {t.attempts} ·{" "}
            {summary.success} {t.successful} · {summary.failed} {t.failed}</p>}
          {summary?.top_failed_ips?.length > 0 && (
            <p className="text-sm">{t.mostFailedIps}: {summary.top_failed_ips
              .map((x: any) => `${x.ip_address} (${x.failed})`).join(", ")}</p>)}
          {!loading && attempts.length === 0 && (
            <p className="text-sm text-gray-600 mt-2">{t.noAttempts}</p>)}
          {attempts.length > 0 && (
            <div className="overflow-x-auto mt-2">
              <table className="text-sm w-full">
                <thead><tr className="text-left">
                  <th className="py-1 px-2">{t.when}</th>
                  <th className="py-1 px-2">{t.who}</th>
                  <th className="py-1 px-2">{t.username}</th>
                  <th className="py-1 px-2">{t.result}</th>
                  <th className="py-1">{tl("IP")}</th>
                </tr></thead>
                <tbody>
                  {attempts.slice(0, 30).map((a) => (
                    <tr key={a.id} className="border-t">
                      <td className="py-1 px-2">{a.created_at
                        ? new Date(a.created_at).toLocaleString() : ""}</td>
                      <td className="py-1 px-2">{a.actor_type}</td>
                      <td className="py-1 px-2" dir="ltr">{a.identifier}</td>
                      <td className="py-1 px-2">{a.success
                        ? t.ok : `${t.failed} (${a.reason || ""})`}</td>
                      <td className="py-1" dir="ltr">{a.ip_address || ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={sectionCls}>
          <h2 className="font-semibold text-lg mb-1">{t.ipTitle}</h2>
          <p className="text-sm mb-3 text-gray-600">{t.ipIntro}</p>
          {ip && (
            <>
              <p className="text-sm">{t.statusWord}: <strong>
                {ip.enabled
                  ? `${t.on} (${ip.mode === "allowlist" ? t.allowlist : t.blocklist})`
                  : t.off}</strong></p>
              {(ip.rules || []).map((r: any) => (
                <p key={r.id} className="text-sm py-1">
                  {r.list_type === "allow" ? t.allow : t.block}:{" "}
                  <span dir="ltr">{r.cidr}</span>
                  {r.note ? ` — ${r.note}` : ""}{" "}
                  <button className="underline min-h-[44px] px-1" disabled={busy}
                    onClick={() => run(() => deleteIpRule(r.id), t.ruleRemoved)}>
                    {t.remove}</button></p>
              ))}
              <div className="flex gap-2 flex-wrap items-end mt-2">
                <label className="text-sm">{t.listWord}
                  <select className={inputCls} id="ip-mode" defaultValue={ip.mode}>
                    <option value="blocklist">{t.blocklist}</option>
                    <option value="allowlist">{t.allowlist}</option>
                  </select></label>
                <Button disabled={busy} className="min-h-[48px]"
                  onClick={() => run(() => updateIpFilter(!ip.enabled,
                    (document.getElementById("ip-mode") as HTMLSelectElement)
                      ?.value || ip.mode), t.ipUpdated)}>
                  {ip.enabled ? t.turnOff : t.turnOn}</Button>
              </div>
            </>
          )}
          <div className="flex gap-2 flex-wrap items-end mt-3">
            <label className="text-sm">{t.listWord}
              <select className={inputCls} value={ipForm.list_type}
                onChange={(e) => setIpForm(
                  { ...ipForm, list_type: e.target.value })}>
                <option value="block">{t.block}</option>
                <option value="allow">{t.allow}</option>
              </select></label>
            <label className="text-sm">{t.ipOrNetwork}
              <input className={inputCls} value={ipForm.cidr} dir="ltr"
                placeholder={tl("203.0.113.5 or 203.0.113.0/24")}
                onChange={(e) => setIpForm(
                  { ...ipForm, cidr: e.target.value })} /></label>
            <label className="text-sm">{t.noteWord}
              <input className={inputCls} value={ipForm.note}
                onChange={(e) => setIpForm(
                  { ...ipForm, note: e.target.value })} /></label>
            <Button disabled={busy || !ipForm.cidr} className="min-h-[48px]"
              onClick={() => run(async () => {
                await createIpRule({ list_type: ipForm.list_type,
                  cidr: ipForm.cidr.trim(), note: ipForm.note.trim() || null });
                setIpForm({ list_type: "block", cidr: "", note: "" });
              }, t.ruleAdded)}>{t.addRule}</Button>
          </div>
          <div className="flex gap-2 flex-wrap items-end mt-3">
            <label className="text-sm">{t.testIp}
              <input className={inputCls} value={ipTest} dir="ltr"
                onChange={(e) => setIpTest(e.target.value)} /></label>
            <Button disabled={busy || !ipTest} className="min-h-[48px]"
              onClick={async () => {
                try {
                  const r = await checkIp(ipTest.trim());
                  if (r.allowed) success(t.ipAllowed);
                  else error(`${t.ipDenied} (${r.reason})`);
                } catch (err: any) { error(err?.message || t.somethingWrong); }
              }}>{t.check}</Button>
          </div>
        </section>
       </div>
      </SettingsPageShell>
    </AppShell>
  );
}
