"use client";

/**
 * English/Urdu language context. Urdu switches the document to RTL;
 * Noto Nastaliq Urdu comes from next/font/google in app/layout.tsx
 * (build-time download, self-hosted output, no runtime external
 * request, works offline once loaded) with system
 * Nastaliq/Naskh fallbacks. The choice persists in localStorage.
 * Phase 2 finalization: every route has a dictionary page title
 * (PAGE_TITLE_KEYS, shown in the Navbar heading + document title),
 * and shared primary-action labels translate through LABEL_UR.
 */
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LABEL_UR_EXAMS, LABEL_UR_EXTRA, LABEL_UR_PHASE4, LABEL_UR_SUPER_ADMIN } from "@/lib/label-ur";
import {
  LANGUAGE_STORAGE_KEY,
  dirForLanguage,
  normalizeLanguage,
  type Language,
} from "@/lib/language-state";

export type { Language };
export { languageToggleLabel } from "@/lib/language-state";

const STORAGE_KEY = LANGUAGE_STORAGE_KEY;

const en = {
  quickActions: "Quick Actions",
  dashboard: "Dashboard",
  fees: "Fees",
  teachers: "Teachers",
  students: "Students",
  siblings: "Siblings",
  feeGeneration: "Fee Generation",
  feeCollection: "Fee Collection",
  feeSubmission: "Fee Submission",
  payments: "Payments",
  paymentHistory: "Fee Submission History",
  dues: "Dues",
  outstandingDues: "Outstanding Dues",
  reports: "Reports",
  whatsapp: "WhatsApp",
  smsReminders: "SMS Reminders",
  expenses: "Expenses",
  transport: "Transport",
  payroll: "Staff Payroll",
  timetable: "Timetable",
  attendance: "Attendance",
  exams: "Exams & Results",
  settings: "Settings",
  logout: "Logout",
  signIn: "Staff Sign In",
  search: "Search",
  addStudent: "Add Student",
  collectFee: "Collect Fee",
  importStudents: "Import Students",
  mainNavigation: "Main Navigation",
  feeDashboard: "Fee Management Dashboard",
  studentManagement: "Student Management",
  feeSubmissionCollection: "Fee Submission & Collection",
  duesTracking: "Outstanding Dues & Arrears Tracking",
  systemSettings: "System Settings",
  refresh: "Refresh",
  language: "Language",
  switchToUrdu: "Switch to Urdu",
  switchToEnglish: "Switch to English",
  skipToContent: "Skip to main content",
  homework: "Homework Diary",
  leaveApplications: "Leave Applications",
  certificates: "Certificates",
  idCards: "ID & Admit Cards",
  studyMaterial: "Study Material",
  staffAttendance: "Staff Attendance",
  qrAttendance: "QR Attendance",
  examReports: "Exam Reports",
  library: "Library",
  inventory: "Inventory",
  teacherPortal: "Teacher Portal",
  studentPortal: "Student Portal",
  rolesAccess: "Roles & Access",
  admissions: "Admissions",
  enquiries: "Enquiries",
  websiteCms: "Website CMS",
  customization: "Customization",
  timetableGenerator: "Timetable Generator",
  behaviour: "Behaviour",
  questionBank: "Question Bank",
  onlineExams: "Online Exams",
  accounts: "Accounts",
  chat: "Chat",
  frontOffice: "Front Office",
  storePos: "Store / POS",
  hostel: "Hostel",
  reportBuilder: "Report Builder",
  helpCentre: "Help Centre",
  notifications: "Notifications",
  academicSetup: "Academic Setup",
  reminders: "Reminders",
  ownerReports: "Owner Reports",
  parentPortal: "Parent Portal",
  save: "Save",
  cancel: "Cancel",
  delete: "Delete",
  edit: "Edit",
  add: "Add",
  close: "Close",
  loading: "Loading…",
  retry: "Retry",
  previous: "Previous",
  next: "Next",
  showing: "Showing",
  of: "of",
  to: "to",
  classLabel: "Class",
  section: "Section",
  subject: "Subject",
  date: "Date",
  dueDate: "Due Date",
  titleLabel: "Title",
  description: "Description",
  status: "Status",
  actions: "Actions",
  allClasses: "All Classes",
  allStatuses: "All Statuses",
  active: "Active",
  published: "Published",
  draft: "Draft (hidden from parents)",
  optional: "optional",
  allSections: "All sections",
  student: "Student",
  studentName: "Student Name",
  studentId: "Student ID",
  fatherGuardian: "Father / Guardian",
  classSection: "Class & Section",
  monthlyFee: "Monthly Fee",
  phoneNumber: "Phone Number",
  amount: "Amount",
  details: "Details",
  pay: "Pay",
  schoolActive: "School Active",
  dashboardOverview: "Overview of student enrollment, fee collections, remaining dues, and school finances.",
  thisMonth: "This Month",
  lastMonth: "Last Month",
  thisAcademicYear: "This Academic Year",
  allTime: "All Time",
  today: "Today",
  thisWeek: "This Week",
  totalStudents: "Total Students",
  activeStudents: "Active Students",
  expectedFees: "Expected Fees",
  collected: "Collected",
  remaining: "Remaining",
  penalties: "Penalties",
  lateFees: "Late Fees",
  concessions: "Concessions",
  feeDiscounts: "Fee Discounts",
  netRevenue: "Net Revenue",
  collectedMinusExpenses: "Collected - Expenses",
  feeStatusDistribution: "Fee Status Distribution",
  recentPaymentLedger: "Recent Payment Ledger",
  amountPaid: "Amount Paid",
  paid: "Paid",
  partial: "Partial",
  unpaid: "Unpaid",
  viewDues: "View Dues",
  financialReports: "Financial Reports",
  recordStudentPayment: "Record student payment",
  enrollNewStudent: "Enroll new student",
  checkOverdueAging: "Check overdue aging",
  incomeCollectionReports: "Income & collection reports",
  studentsOverview: "Enroll students, assign grade classes, configure monthly tuition fees, and maintain records.",
  unableToLoadStudents: "Unable to load students",
  graduateStudent: "Graduate Student",
  markAsLeft: "Mark as Left School",
  graduated: "Graduated",
  leftSchool: "Left School",
  searchStudentsPlaceholder: "Search by student name, ID, father, phone...",
  inactiveLeft: "Inactive / Left",
  exportCsv: "Export CSV",
  printReport: "Print Report",
  studentDuesList: "Student Dues List",
  classWiseSummary: "Class-wise Summary",
  totalBilled: "Total Billed",
  totalPaid: "Total Paid",
  oldestDue: "Oldest Due",
  aging: "Aging",
  highestDuesFirst: "Highest Dues First",
  lowestDuesFirst: "Lowest Dues First",
  oldestDueFirst: "Oldest Due Date First",
  studentNameAz: "Student Name (A-Z)",
  allAgingBrackets: "All Aging Brackets",
  currentNotOverdue: "Current (Not Overdue)",
  searchDuesPlaceholder: "Search student, roll #, phone...",
  feeCollectionCounter: "Fee Collection Counter",
  paymentReceiptsBulkPrint: "Payment Receipts & Bulk Print",
  counterCashierMode: "Counter Cashier Mode",
  searchSelectStudent: "Search & Select Student",
  settingsOverview: "Manage your institutional profile, staff access, security policies, and data safety.",
  configurationAreas: "Configuration Areas",
  sectionsWord: "sections",
  accessRestricted: "Access Restricted",
  viewerNoSettings: "Your account has a Viewer role and does not have permission to access system settings.",
  openSection: "Open",
  setSchoolsPlan: "Schools & Plan",
  setParentPortal: "Parent Portal & Notices",
  setLicense: "Software License & Activation",
  setProfile: "School Profile & Branding",
  setWhatsapp: "WhatsApp Configuration",
  setGsm: "GSM / SMS Settings",
  setArchived: "Archived Students",
  setClasses: "Classes & Sections",
  setFees: "Fee Configuration",
  setVoucher: "Voucher & Receipt Customization",
  setUsers: "Staff Accounts & Users",
  setSecurity: "Security & Session",
  setBackup: "Database Backup & Safety",
  setAppearance: "Appearance & Theme",
  setAudit: "Activity Log",
  setReset: "Danger Zone & Factory Reset",
  setAbout: "About & Software Information",
  addHomework: "Add Homework",
  editHomework: "Edit Homework",
  homeworkForClass: "Homework for class",
  homeworkDescription: "Homework details (what the child must do)",
  noHomeworkYet: "No homework entries yet. Add the first one above.",
  homeworkSaved: "Homework saved. Parents can see it in the Parent Portal.",
  homeworkDeleted: "Homework entry deleted.",
  sectionAllHint: "Leave section empty for all sections",
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
  approve: "Approve",
  reject: "Reject",
  reason: "Reason",
  parentName: "Parent",
  fromDate: "From",
  toDate: "To",
  adminNote: "Note for parent (optional)",
  noLeaveApplications: "No leave applications.",
  leaveApprovedMsg: "Leave approved. Attendance marked Leave for those dates.",
  leaveRejectedMsg: "Leave application rejected.",
  allLeave: "All",
  parentWelcome: "welcome",
  parentIntro: "Your children's fees, receipts, homework, leave and school notices.",
  parentSignInIntro: "Sign in with your mobile number and the PIN given by the school office.",
  mobileNumber: "Mobile number",
  pinGivenByOffice: "PIN (given by school office)",
  schoolCodeOptional: "School code (only if the office gave you one)",
  signInButton: "Sign In",
  signingIn: "Signing in…",
  signOut: "Sign Out",
  myChildren: "My Children",
  noChildrenLinked: "No children are linked to your account yet. Please ask the school office to link your children.",
  totalFee: "Total fee",
  balance: "Balance",
  viewFeesReceipts: "View Fees & Receipts",
  feeHistory: "Fee History",
  noFeeRecords: "No fee records yet.",
  paymentReceipts: "Payment Receipts",
  noPaymentsYet: "No payments recorded yet.",
  reversed: "reversed",
  due: "Due",
  schoolNotices: "School Notices",
  noNotices: "No notices right now.",
  forAllParents: "For all parents",
  forClass: "For",
  myHomework: "Homework Diary",
  noHomeworkForChildren: "No homework right now.",
  homeworkFor: "For",
  applyForLeave: "Apply for Leave",
  selectChild: "Child",
  leaveReason: "Reason for leave",
  submitLeave: "Submit Leave Application",
  myLeaveApplications: "My Leave Applications",
  noLeaveYet: "You have not applied for leave yet.",
  cancelApplication: "Cancel Application",
  leaveSubmitted: "Leave application submitted. The school office will decide.",
  schoolNote: "School note",
  somethingWrong: "Something went wrong. Please try again or contact the school office.",
  installAppHint: "Tip: use your browser menu \"Add to Home Screen\" to install this app.",
  totalOutstandingDues: "Total Outstanding Dues",
  studentsWithDues: "Students With Dues",
  priorPeriodArrears: "Prior Period Arrears",
  oldestUnpaidAge: "Oldest Unpaid Age",
  daysWord: "days",
  studentAndId: "Student & ID",
  parentMessages: "Parent Messages",
  studentsDirectory: "Students Directory",
  monthlyFeeGeneration: "Monthly Fee Generation",
  smsNotifications: "SMS Notifications",
  staffAccessControl: "Staff & Access Control",
  securitySettings: "Security Settings",
  auditTrail: "Audit Trail",
  backupRestore: "Backup & Restore",
  appearanceTheme: "Appearance & Theme",
  licensingIdentity: "Licensing & Identity",
  whatsappSettings: "WhatsApp Settings",
  schoolProfile: "School Profile",
  receiptSettings: "Receipt Settings",
  voucherCustomization: "Voucher & Receipt Customization",
  classesSections: "Classes & Sections",
  feeConfiguration: "Fee Configuration",
  parentPortalSettings: "Parent Portal & Notices",
  archivedStudents: "Archived Students",
  dangerZone: "Danger Zone & Factory Reset",
  aboutSoftware: "About & Software Information",
  schoolsPlan: "Schools & Plan",
  superAdminCentre: "Quantum AI Super Admin",
  gsmSettings: "GSM / SMS Settings",
  printWord: "Print",
  exportWord: "Export",
  downloadWord: "Download",
  uploadWord: "Upload",
  createWord: "Create",
  generateWord: "Generate",
  sendWord: "Send",
  submitWord: "Submit",
  backWord: "Back",
  viewAll: "View All",
  markAllRead: "Mark all read",
  tryAgain: "Try again",
  addStaff: "Add Staff",
  createPayroll: "Create Payroll",
  finalizePayroll: "Finalize Payroll",
  printPayslip: "Print Payslip",
  addVehicle: "Add Vehicle",
  addRoute: "Add Route",
  assignStudent: "Assign Student",
  addLesson: "Add Lesson",
  printTimetable: "Print Timetable",
  supportContact: "Support Contact",
  supportNotSet: "Support contact not set yet. Ask the school office to add it in Settings.",
  changePin: "Change PIN",
  currentPin: "Current PIN",
  newPin: "New PIN",
  confirmNewPin: "Confirm new PIN",
  changePinIntro: "For your safety, please choose a new PIN before continuing. Do not share it with anyone.",
  pinChanged: "PIN changed. Please continue.",
  pinMismatch: "New PIN and confirmation do not match.",
  pinTooShort: "PIN must be 4 to 8 digits.",
  pinSameAsOld: "New PIN must be different from the current PIN.",
  schoolCode: "School code",
  schoolCodeHint: "Your username exists in more than one school. Enter the school code given by your school office.",
  notificationsLoading: "Loading notifications…",
  notificationsError: "Could not load notifications. Check your connection and try again.",
  noNotifications: "Nothing yet. Parent messages, leave requests and fee payments will appear here.",
  seeAllNotifications: "See all notifications",
  searchingWord: "Searching…",
  noStudentsMatch: "No students match. Check the spelling, or add the student first from Students.",
  studentSearchFailed: "Student search failed. Check your connection and try again.",
  changeWord: "Change",
  staffCount: "Staff Members",
  totalNetPay: "Total Net Pay",
  payrollRuns: "Payroll Runs",
  vehiclesWord: "Vehicles",
  routesWord: "Routes",
  assignedStudentsWord: "Assigned Students",
  lessonsWord: "Lessons",
  paidWord: "Paid",
  unpaidWord: "Unpaid",
  finalizedWord: "Finalized",
  couldNotLoad: "Could not load. Check your connection and try again.",
  noRecordsYet: "No records yet.",
} as const;

export type TranslationKey = keyof typeof en;

const ur: Record<TranslationKey, string> = {
  quickActions: "فوری اقدامات",
  dashboard: "ڈیش بورڈ",
  fees: "فیس",
  teachers: "اساتذہ",
  students: "طلبہ",
  siblings: "بہن بھائی",
  feeGeneration: "فیس کی تیاری",
  feeCollection: "فیس وصولی",
  feeSubmission: "فیس جمع کرانا",
  payments: "ادائیگیاں",
  paymentHistory: "فیس جمع کرانے کی تاریخ",
  dues: "بقایاجات",
  outstandingDues: "بقایا واجبات",
  reports: "رپورٹس",
  whatsapp: "واٹس ایپ",
  smsReminders: "ایس ایم ایس یاد دہانی",
  expenses: "اخراجات",
  transport: "ٹرانسپورٹ",
  payroll: "عملے کی تنخواہ",
  timetable: "ٹائم ٹیبل",
  attendance: "حاضری",
  exams: "امتحانات و نتائج",
  settings: "ترتیبات",
  logout: "لاگ آؤٹ",
  signIn: "عملہ لاگ ان",
  search: "تلاش کریں",
  addStudent: "طالب علم شامل کریں",
  collectFee: "فیس وصول کریں",
  importStudents: "طلبہ درآمد کریں",
  mainNavigation: "مرکزی نیویگیشن",
  feeDashboard: "فیس انتظام ڈیش بورڈ",
  studentManagement: "طلبہ کا انتظام",
  feeSubmissionCollection: "فیس جمع و وصولی",
  duesTracking: "بقایا واجبات و بقایاجات کی نگرانی",
  systemSettings: "نظام کی ترتیبات",
  refresh: "تازہ کریں",
  language: "زبان",
  switchToUrdu: "اردو میں تبدیل کریں",
  switchToEnglish: "انگریزی میں تبدیل کریں",
  skipToContent: "مرکزی مواد پر جائیں",
  homework: "ہوم ورک ڈائری",
  leaveApplications: "چھٹی کی درخواستیں",
  certificates: "سرٹیفکیٹ",
  idCards: "شناختی و داخلہ کارڈ",
  studyMaterial: "مطالعاتی مواد",
  staffAttendance: "عملے کی حاضری",
  qrAttendance: "QR حاضری",
  examReports: "امتحانی رپورٹس",
  library: "لائبریری",
  inventory: "انوینٹری",
  teacherPortal: "استاد پورٹل",
  studentPortal: "طالب علم پورٹل",
  rolesAccess: "کردار و رسائی",
  admissions: "داخلے",
  enquiries: "استفسارات",
  websiteCms: "ویب سائٹ",
  customization: "حسب ضرورت",
  timetableGenerator: "ٹائم ٹیبل جنریٹر",
  behaviour: "رویہ",
  questionBank: "سوالات بینک",
  onlineExams: "آن لائن امتحان",
  accounts: "اکاؤنٹس",
  chat: "چیٹ",
  frontOffice: "فرنٹ آفس",
  storePos: "اسٹور",
  hostel: "ہاسٹل",
  reportBuilder: "رپورٹ بلڈر",
  helpCentre: "مدد مرکز",
  notifications: "اطلاعات",
  academicSetup: "تعلیمی ترتیب",
  reminders: "یاد دہانیاں",
  ownerReports: "مالک رپورٹس",
  parentPortal: "والدین پورٹل",
  save: "محفوظ کریں",
  cancel: "منسوخ کریں",
  delete: "حذف کریں",
  edit: "ترمیم کریں",
  add: "شامل کریں",
  close: "بند کریں",
  loading: "لوڈ ہو رہا ہے…",
  retry: "دوبارہ کوشش کریں",
  previous: "پچھلا",
  next: "اگلا",
  showing: "دکھا رہے ہیں",
  of: "از",
  to: "تا",
  classLabel: "جماعت",
  section: "سیکشن",
  subject: "مضمون",
  date: "تاریخ",
  dueDate: "آخری تاریخ",
  titleLabel: "عنوان",
  description: "تفصیل",
  status: "حیثیت",
  actions: "اقدامات",
  allClasses: "تمام جماعتیں",
  allStatuses: "تمام حیثیتیں",
  active: "فعال",
  published: "شائع شدہ",
  draft: "مسودہ (والدین سے پوشیدہ)",
  optional: "اختیاری",
  allSections: "تمام سیکشن",
  student: "طالب علم",
  studentName: "طالب علم کا نام",
  studentId: "طالب علم نمبر",
  fatherGuardian: "والد / سرپرست",
  classSection: "جماعت و سیکشن",
  monthlyFee: "ماہانہ فیس",
  phoneNumber: "فون نمبر",
  amount: "رقم",
  details: "تفصیلات",
  pay: "ادائیگی کریں",
  schoolActive: "اسکول فعال ہے",
  dashboardOverview: "طلبہ کے داخلے، فیس وصولی، بقایا واجبات اور اسکول کے مالی امور کا جائزہ۔",
  thisMonth: "اس مہینے",
  lastMonth: "گزشتہ مہینے",
  thisAcademicYear: "اس تعلیمی سال",
  allTime: "تمام وقت",
  today: "آج",
  thisWeek: "اس ہفتے",
  totalStudents: "کل طلبہ",
  activeStudents: "فعال طلبہ",
  expectedFees: "متوقع فیس",
  collected: "وصول شدہ",
  remaining: "باقی",
  penalties: "جرمانے",
  lateFees: "تاخیر کی فیس",
  concessions: "رعایتیں",
  feeDiscounts: "فیس میں رعایت",
  netRevenue: "خالص آمدنی",
  collectedMinusExpenses: "وصول شدہ - اخراجات",
  feeStatusDistribution: "فیس کی حیثیت کی تقسیم",
  recentPaymentLedger: "حالیہ ادائیگیوں کا ریکارڈ",
  amountPaid: "ادا شدہ رقم",
  paid: "ادا شدہ",
  partial: "جزوی",
  unpaid: "غیر ادا شدہ",
  viewDues: "بقایاجات دیکھیں",
  financialReports: "مالی رپورٹس",
  recordStudentPayment: "طالب علم کی ادائیگی درج کریں",
  enrollNewStudent: "نیا طالب علم داخل کریں",
  checkOverdueAging: "تاخیر شدہ بقایاجات دیکھیں",
  incomeCollectionReports: "آمدنی و وصولی کی رپورٹس",
  studentsOverview: "طلبہ داخل کریں، جماعتیں مقرر کریں، ماہانہ فیس ترتیب دیں اور ریکارڈ برقرار رکھیں۔",
  unableToLoadStudents: "طلبہ لوڈ نہیں ہو سکے",
  graduateStudent: "طالب علم کو فارغ التحصیل کریں",
  markAsLeft: "اسکول چھوڑا ہوا درج کریں",
  graduated: "فارغ التحصیل",
  leftSchool: "اسکول چھوڑ دیا",
  searchStudentsPlaceholder: "طالب علم کا نام، نمبر، والد یا فون تلاش کریں...",
  inactiveLeft: "غیر فعال / چھوڑ گئے",
  exportCsv: "CSV برآمد کریں",
  printReport: "رپورٹ چھاپیں",
  studentDuesList: "طلبہ کے بقایاجات کی فہرست",
  classWiseSummary: "جماعت وار خلاصہ",
  totalBilled: "کل واجب الادا",
  totalPaid: "کل ادا شدہ",
  oldestDue: "سب سے پرانا بقایا",
  aging: "تاخیر کی مدت",
  highestDuesFirst: "سب سے زیادہ بقایا پہلے",
  lowestDuesFirst: "سب سے کم بقایا پہلے",
  oldestDueFirst: "سب سے پرانی تاریخ پہلے",
  studentNameAz: "طالب علم کا نام (الف تا ی)",
  allAgingBrackets: "تمام تاخیر کی مدتیں",
  currentNotOverdue: "موجودہ (تاخیر نہیں)",
  searchDuesPlaceholder: "طالب علم، رول نمبر یا فون تلاش کریں...",
  feeCollectionCounter: "فیس وصولی کاؤنٹر",
  paymentReceiptsBulkPrint: "ادائیگی کی رسیدیں و اجتماعی چھپائی",
  counterCashierMode: "کاؤنٹر کیشیئر موڈ",
  searchSelectStudent: "طالب علم تلاش کر کے منتخب کریں",
  settingsOverview: "اپنے ادارے کا پروفائل، عملے کی رسائی، حفاظتی پالیسیاں اور ڈیٹا کی حفاظت منظم کریں۔",
  configurationAreas: "ترتیب کے شعبے",
  sectionsWord: "شعبے",
  accessRestricted: "رسائی محدود ہے",
  viewerNoSettings: "آپ کے اکاؤنٹ کا کردار ناظر (Viewer) ہے اور آپ کو نظام کی ترتیبات تک رسائی کی اجازت نہیں ہے۔",
  openSection: "کھولیں",
  setSchoolsPlan: "اسکول و پلان",
  setParentPortal: "والدین پورٹل و نوٹس",
  setLicense: "سافٹ ویئر لائسنس و فعالیت",
  setProfile: "اسکول پروفائل و برانڈنگ",
  setWhatsapp: "واٹس ایپ ترتیب",
  setGsm: "GSM / SMS ترتیبات",
  setArchived: "محفوظ شدہ طلبہ",
  setClasses: "جماعتیں و سیکشن",
  setFees: "فیس کی ترتیب",
  setVoucher: "واؤچر و رسید کی تخصیص",
  setUsers: "عملے کے اکاؤنٹس و صارفین",
  setSecurity: "حفاظت و سیشن",
  setBackup: "ڈیٹا بیس بیک اپ و حفاظت",
  setAppearance: "ظاہری شکل و تھیم",
  setAudit: "سرگرمی کا ریکارڈ",
  setReset: "خطرے کا علاقہ و فیکٹری ری سیٹ",
  setAbout: "تعارف و سافٹ ویئر کی معلومات",
  addHomework: "ہوم ورک شامل کریں",
  editHomework: "ہوم ورک میں ترمیم",
  homeworkForClass: "جماعت کے لیے ہوم ورک",
  homeworkDescription: "ہوم ورک کی تفصیل (بچے کو کیا کرنا ہے)",
  noHomeworkYet: "ابھی کوئی ہوم ورک نہیں۔ اوپر پہلا شامل کریں۔",
  homeworkSaved: "ہوم ورک محفوظ ہو گیا۔ والدین اسے والدین پورٹل میں دیکھ سکتے ہیں۔",
  homeworkDeleted: "ہوم ورک حذف کر دیا گیا۔",
  sectionAllHint: "تمام سیکشن کے لیے سیکشن خالی چھوڑیں",
  pending: "زیر التوا",
  approved: "منظور شدہ",
  rejected: "مسترد",
  cancelled: "منسوخ شدہ",
  approve: "منظور کریں",
  reject: "مسترد کریں",
  reason: "وجہ",
  parentName: "والدین",
  fromDate: "از تاریخ",
  toDate: "تا تاریخ",
  adminNote: "والدین کے لیے نوٹ (اختیاری)",
  noLeaveApplications: "کوئی چھٹی کی درخواست نہیں۔",
  leaveApprovedMsg: "چھٹی منظور ہو گئی۔ ان تاریخوں کی حاضری میں چھٹی درج کر دی گئی۔",
  leaveRejectedMsg: "چھٹی کی درخواست مسترد کر دی گئی۔",
  allLeave: "تمام",
  parentWelcome: "خوش آمدید",
  parentIntro: "آپ کے بچوں کی فیس، رسیدیں، ہوم ورک، چھٹی اور اسکول کے نوٹس۔",
  parentSignInIntro: "اپنے موبائل نمبر اور اسکول دفتر کے دیے گئے PIN سے لاگ ان کریں۔",
  mobileNumber: "موبائل نمبر",
  pinGivenByOffice: "PIN (اسکول دفتر کا دیا ہوا)",
  schoolCodeOptional: "اسکول کوڈ (صرف اگر دفتر نے دیا ہو)",
  signInButton: "لاگ ان کریں",
  signingIn: "لاگ ان ہو رہا ہے…",
  signOut: "لاگ آؤٹ",
  myChildren: "میرے بچے",
  noChildrenLinked: "ابھی آپ کے اکاؤنٹ سے کوئی بچہ منسلک نہیں۔ براہ کرم اسکول دفتر سے بچوں کو منسلک کروائیں۔",
  totalFee: "کل فیس",
  balance: "بقایا",
  viewFeesReceipts: "فیس و رسیدیں دیکھیں",
  feeHistory: "فیس کی تاریخ",
  noFeeRecords: "ابھی فیس کا کوئی ریکارڈ نہیں۔",
  paymentReceipts: "ادائیگی کی رسیدیں",
  noPaymentsYet: "ابھی کوئی ادائیگی درج نہیں۔",
  reversed: "واپس کی گئی",
  due: "واجب الادا",
  schoolNotices: "اسکول کے نوٹس",
  noNotices: "اس وقت کوئی نوٹس نہیں۔",
  forAllParents: "تمام والدین کے لیے",
  forClass: "کے لیے",
  myHomework: "ہوم ورک ڈائری",
  noHomeworkForChildren: "اس وقت کوئی ہوم ورک نہیں۔",
  homeworkFor: "کے لیے",
  applyForLeave: "چھٹی کی درخواست دیں",
  selectChild: "بچہ",
  leaveReason: "چھٹی کی وجہ",
  submitLeave: "چھٹی کی درخواست جمع کرائیں",
  myLeaveApplications: "میری چھٹی کی درخواستیں",
  noLeaveYet: "آپ نے ابھی تک چھٹی کی درخواست نہیں دی۔",
  cancelApplication: "درخواست منسوخ کریں",
  leaveSubmitted: "چھٹی کی درخواست جمع ہو گئی۔ اسکول دفتر فیصلہ کرے گا۔",
  schoolNote: "اسکول کا نوٹ",
  somethingWrong: "کچھ غلط ہو گیا۔ براہ کرم دوبارہ کوشش کریں یا اسکول دفتر سے رابطہ کریں۔",
  installAppHint: "مشورہ: اس ایپ کو انسٹال کرنے کے لیے براؤزر مینو سے \"Add to Home Screen\" منتخب کریں۔",
  totalOutstandingDues: "کل بقایا واجبات",
  studentsWithDues: "بقایاجات والے طلبہ",
  priorPeriodArrears: "گزشتہ مدت کے بقایاجات",
  oldestUnpaidAge: "سب سے پرانے بقایا کی مدت",
  daysWord: "دن",
  studentAndId: "طالب علم و نمبر",
  parentMessages: "والدین کے پیغامات",
  studentsDirectory: "طلبہ کی فہرست",
  monthlyFeeGeneration: "ماہانہ فیس کی تیاری",
  smsNotifications: "ایس ایم ایس اطلاعات",
  staffAccessControl: "عملہ و رسائی کا انتظام",
  securitySettings: "حفاظتی ترتیبات",
  auditTrail: "سرگرمی کا ریکارڈ",
  backupRestore: "بیک اپ و بحالی",
  appearanceTheme: "ظاہری شکل و تھیم",
  licensingIdentity: "لائسنس و شناخت",
  whatsappSettings: "واٹس ایپ ترتیبات",
  schoolProfile: "اسکول پروفائل",
  receiptSettings: "رسید کی ترتیبات",
  voucherCustomization: "واؤچر و رسید کی تخصیص",
  classesSections: "جماعتیں و سیکشن",
  feeConfiguration: "فیس کی ترتیب",
  parentPortalSettings: "والدین پورٹل و نوٹس",
  archivedStudents: "محفوظ شدہ طلبہ",
  dangerZone: "خطرے کا علاقہ و فیکٹری ری سیٹ",
  aboutSoftware: "تعارف و سافٹ ویئر کی معلومات",
  schoolsPlan: "اسکول و پلان",
  superAdminCentre: "کوانٹم اے آئی سپر ایڈمن",
  gsmSettings: "GSM / SMS ترتیبات",
  printWord: "چھاپیں",
  exportWord: "برآمد کریں",
  downloadWord: "ڈاؤن لوڈ کریں",
  uploadWord: "اپ لوڈ کریں",
  createWord: "بنائیں",
  generateWord: "تیار کریں",
  sendWord: "بھیجیں",
  submitWord: "جمع کرائیں",
  backWord: "واپس",
  viewAll: "تمام دیکھیں",
  markAllRead: "سب پڑھا ہوا نشان زد کریں",
  tryAgain: "دوبارہ کوشش کریں",
  addStaff: "عملہ شامل کریں",
  createPayroll: "تنخواہ فہرست بنائیں",
  finalizePayroll: "تنخواہ حتمی کریں",
  printPayslip: "تنخواہ پرچی چھاپیں",
  addVehicle: "گاڑی شامل کریں",
  addRoute: "روٹ شامل کریں",
  assignStudent: "طالب علم مقرر کریں",
  addLesson: "سبق شامل کریں",
  printTimetable: "ٹائم ٹیبل چھاپیں",
  supportContact: "معاونت رابطہ",
  supportNotSet: "معاونت رابطہ ابھی مقرر نہیں۔ اسکول آفس سے کہیں کہ ترتیبات میں شامل کریں۔",
  changePin: "PIN تبدیل کریں",
  currentPin: "موجودہ PIN",
  newPin: "نیا PIN",
  confirmNewPin: "نئے PIN کی تصدیق",
  changePinIntro: "آپ کی حفاظت کے لیے جاری رکھنے سے پہلے نیا PIN منتخب کریں۔ اسے کسی کے ساتھ شیئر نہ کریں۔",
  pinChanged: "PIN تبدیل ہو گیا۔ جاری رکھیں۔",
  pinMismatch: "نیا PIN اور تصدیق مطابقت نہیں رکھتے۔",
  pinTooShort: "PIN چار سے آٹھ ہندسوں کا ہونا چاہیے۔",
  pinSameAsOld: "نیا PIN موجودہ PIN سے مختلف ہونا چاہیے۔",
  schoolCode: "اسکول کوڈ",
  schoolCodeHint: "آپ کا صارف نام ایک سے زیادہ اسکولوں میں موجود ہے۔ اسکول آفس کا دیا ہوا اسکول کوڈ درج کریں۔",
  notificationsLoading: "اطلاعات لوڈ ہو رہی ہیں…",
  notificationsError: "اطلاعات لوڈ نہیں ہو سکیں۔ اپنا کنکشن چیک کر کے دوبارہ کوشش کریں۔",
  noNotifications: "ابھی کوئی اطلاع نہیں۔ والدین کا پیغام، چھٹی کی درخواست یا فیس کی ادائیگی یہاں نظر آئے گی۔",
  seeAllNotifications: "تمام اطلاعات دیکھیں",
  searchingWord: "تلاش جاری ہے…",
  noStudentsMatch: "کوئی طالب علم مطابقت نہیں رکھتا۔ املا چیک کریں یا پہلے طلبہ سے طالب علم شامل کریں۔",
  studentSearchFailed: "طالب علم کی تلاش ناکام ہوئی۔ کنکشن چیک کر کے دوبارہ کوشش کریں۔",
  changeWord: "تبدیل کریں",
  staffCount: "عملے کے ارکان",
  totalNetPay: "کل خالص تنخواہ",
  payrollRuns: "تنخواہ کی فہرستیں",
  vehiclesWord: "گاڑیاں",
  routesWord: "روٹس",
  assignedStudentsWord: "مقرر شدہ طلبہ",
  lessonsWord: "اسباق",
  paidWord: "ادا شدہ",
  unpaidWord: "غیر ادا شدہ",
  finalizedWord: "حتمی",
  couldNotLoad: "لوڈ نہیں ہو سکا۔ کنکشن چیک کر کے دوبارہ کوشش کریں۔",
  noRecordsYet: "ابھی کوئی ریکارڈ نہیں۔",
};

const dictionaries: Record<Language, Record<TranslationKey, string>> = { en, ur };


/** Every route's page title (Navbar heading + document title).
 *  Keys are dictionary keys, so titles follow the chosen language. */
export const PAGE_TITLE_KEYS: Record<string, TranslationKey> = {
  "/": "feeDashboard",
  "/dashboard": "feeDashboard",
  "/super-admin": "superAdminCentre",
  "/login": "signIn",
  "/admin-login": "signIn",
  "/academic-setup": "academicSetup",
  "/accounts": "accounts",
  "/admissions": "admissions",
  "/attendance": "attendance",
  "/behaviour": "behaviour",
  "/certificates": "certificates",
  "/chat": "parentMessages",
  "/customization": "customization",
  "/dues": "outstandingDues",
  "/enquiries": "enquiries",
  "/exam-reports": "examReports",
  "/exams": "exams",
  "/expenses": "expenses",
  "/fee-generation": "monthlyFeeGeneration",
  "/fee-submission": "feeSubmissionCollection",
  "/fees": "feeConfiguration",
  "/front-office": "frontOffice",
  "/help": "helpCentre",
  "/homework": "homework",
  "/hostel": "hostel",
  "/id-cards": "idCards",
  "/inventory": "inventory",
  "/landing": "feeDashboard",
  "/leave": "leaveApplications",
  "/library": "library",
  "/notifications": "notifications",
  "/online-exams": "onlineExams",
  "/owner-reports": "ownerReports",
  "/parent": "parentPortal",
  "/payments": "paymentHistory",
  "/payroll": "payroll",
  "/qr-attendance": "qrAttendance",
  "/question-bank": "questionBank",
  "/quick-actions": "quickActions",
  "/reminders": "reminders",
  "/report-builder": "reportBuilder",
  "/reports": "financialReports",
  "/roles": "rolesAccess",
  "/settings": "systemSettings",
  "/settings/about": "aboutSoftware",
  "/settings/appearance": "appearanceTheme",
  "/settings/archived": "archivedStudents",
  "/settings/audit": "auditTrail",
  "/settings/backup": "backupRestore",
  "/settings/classes": "classesSections",
  "/settings/fees": "feeConfiguration",
  "/settings/gsm": "gsmSettings",
  "/settings/license": "licensingIdentity",
  "/settings/parent-portal": "parentPortalSettings",
  "/settings/profile": "schoolProfile",
  "/settings/receipt": "receiptSettings",
  "/settings/reset": "dangerZone",
  "/settings/schools": "schoolsPlan",
  "/settings/security": "securitySettings",
  "/settings/users": "staffAccessControl",
  "/settings/voucher-customization": "voucherCustomization",
  "/settings/whatsapp": "whatsappSettings",
  "/siblings": "siblings",
  "/sms": "smsNotifications",
  "/staff-attendance": "staffAttendance",
  "/store": "storePos",
  "/student": "studentPortal",
  "/students": "studentsDirectory",
  "/study-material": "studyMaterial",
  "/teacher": "teacherPortal",
  "/timetable": "timetable",
  "/timetable-generator": "timetableGenerator",
  "/transport": "transport",
  "/website-cms": "websiteCms",
  "/whatsapp": "whatsapp",
};

/** Exact English primary-action / heading labels -> Urdu.
 *  Used by the shared Button and SettingsPageShell so main actions
 *  and settings headings follow the language on every page without
 *  each page re-implementing it. Only exact matches translate. */
const LABEL_UR_BASE: Record<string, string> = {
  "Save": "محفوظ کریں", "Save Changes": "تبدیلیاں محفوظ کریں",
  "Cancel": "منسوخ کریں", "Add": "شامل کریں", "Edit": "ترمیم کریں",
  "Delete": "حذف کریں", "Close": "بند کریں", "Refresh": "تازہ کریں",
  "Search": "تلاش کریں", "Retry": "دوبارہ کوشش کریں",
  "Try again": "دوبارہ کوشش کریں", "Print": "چھاپیں",
  "Export": "برآمد کریں", "Export CSV": "CSV برآمد کریں",
  "Download": "ڈاؤن لوڈ کریں", "Upload": "اپ لوڈ کریں",
  "Create": "بنائیں", "Generate": "تیار کریں", "Send": "بھیجیں",
  "Submit": "جمع کرائیں", "Back": "واپس", "Next": "اگلا",
  "Previous": "پچھلا", "View": "دیکھیں", "View All": "تمام دیکھیں",
  "Open": "کھولیں", "Approve": "منظور کریں", "Reject": "مسترد کریں",
  "Pay": "ادائیگی کریں", "Collect Fee": "فیس وصول کریں",
  "Add Student": "طالب علم شامل کریں",
  "Import Students": "طلبہ درآمد کریں",
  "Sign In": "لاگ ان کریں", "Staff Sign In": "عملہ لاگ ان",
  "Logout": "لاگ آؤٹ", "Log Out": "لاگ آؤٹ",
  "Add Staff": "عملہ شامل کریں", "Create Payroll": "تنخواہ فہرست بنائیں",
  "Finalize Payroll": "تنخواہ حتمی کریں",
  "Print Payslip": "تنخواہ پرچی چھاپیں",
  "Add Vehicle": "گاڑی شامل کریں", "Add Route": "روٹ شامل کریں",
  "Assign Student": "طالب علم مقرر کریں", "Assign": "مقرر کریں",
  "Add Lesson": "سبق شامل کریں", "Print Timetable": "ٹائم ٹیبل چھاپیں",
  "Mark all read": "سب پڑھا ہوا نشان زد کریں",
  "Remove": "ہٹائیں", "Change": "تبدیل کریں", "Update": "اپ ڈیٹ کریں",
  "Confirm": "تصدیق کریں", "Yes": "ہاں", "No": "نہیں",
  "Loading…": "لوڈ ہو رہا ہے…", "Loading...": "لوڈ ہو رہا ہے…",
  // Settings page headings (SettingsPageShell title prop)
  "School Profile & Branding": "اسکول پروفائل و برانڈنگ",
  "School Profile": "اسکول پروفائل",
  "WhatsApp Configuration": "واٹس ایپ ترتیب",
  "GSM / SMS Settings": "GSM / SMS ترتیبات",
  "Archived Students": "محفوظ شدہ طلبہ",
  "Classes & Sections": "جماعتیں و سیکشن",
  "Classes & Sections Structure": "جماعتیں و سیکشن کی ساخت",
  "Fee Structure & Configuration": "فیس کی ساخت و ترتیب",
  "Fee Configuration": "فیس کی ترتیب",
  "Voucher & Receipt Customization": "واؤچر و رسید کی تخصیص",
  "Staff Accounts & Users": "عملے کے اکاؤنٹس و صارفین",
  "Security & Session": "حفاظت و سیشن",
  "Database Backup & Safety": "ڈیٹا بیس بیک اپ و حفاظت",
  "Appearance & Theme": "ظاہری شکل و تھیم",
  "Activity Log": "سرگرمی کا ریکارڈ",
  "Danger Zone & Factory Reset": "خطرے کا علاقہ و فیکٹری ری سیٹ",
  "About & Software Information": "تعارف و سافٹ ویئر کی معلومات",
  "Schools & Plan": "اسکول و پلان",
  "Parent Portal & Notices": "والدین پورٹل و نوٹس",
  "Software License & Activation": "سافٹ ویئر لائسنس و فعالیت",
  "Receipt Settings": "رسید کی ترتیبات",
  "Access Restricted": "رسائی محدود ہے",
};

/** Phase 3: the expanded exact-match dictionary (lib/label-ur.ts,
 *  ~2.8k harvested admin UI strings) merged under the original
 *  hand-written labels, which win on any overlap. */
export const LABEL_UR: Record<string, string> = { ...LABEL_UR_EXTRA, ...LABEL_UR_PHASE4, ...LABEL_UR_EXAMS, ...LABEL_UR_SUPER_ADMIN, ...LABEL_UR_BASE };

/** Phase 4: dictionary entries whose key contains {0}, {1}, … are
 *  message templates. They translate already-interpolated runtime
 *  strings (toasts built with template literals, backend messages)
 *  by pattern match, keeping captured values (names, amounts,
 *  dates) unchanged unless the value itself is a known label. */
let templatePatterns: { re: RegExp; ur: string }[] | null = null;
function getTemplatePatterns() {
  if (templatePatterns) return templatePatterns;
  templatePatterns = [];
  for (const [en, ur] of Object.entries(LABEL_UR)) {
    if (!/\{\d+\}/.test(en)) continue;
    const escaped = en.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(
      "^" + escaped.replace(/\\\{(\d+)\\\}/g, "(.+?)") + "$"
    );
    templatePatterns.push({ re, ur });
  }
  // Longest (most specific) English template first.
  templatePatterns.sort((a, b) => b.re.source.length - a.re.source.length);
  return templatePatterns;
}

/** Generic backend-error shapes shown to users (display layer).
 *  Captured nouns translate only on an exact dictionary match. */
const BACKEND_PATTERNS: { re: RegExp; ur: string }[] = [
  { re: /^(.+?) not found\.?$/i, ur: "{0} نہیں ملا۔" },
  { re: /^(.+?) already exists\.?$/i, ur: "{0} پہلے سے موجود ہے۔" },
  { re: /^(.+?) is required\.?$/i, ur: "{0} ضروری ہے۔" },
  { re: /^(.+?) is invalid\.?$/i, ur: "{0} درست نہیں ہے۔" },
  { re: /^invalid (.+?)\.?$/i, ur: "غلط {0}۔" },
  { re: /^(.+?) cannot be (?:deleted|removed).*$/i, ur: "{0} حذف نہیں ہو سکتا۔" },
  { re: /^(.+?) cannot be empty\.?$/i, ur: "{0} خالی نہیں ہو سکتا۔" },
  { re: /^(?:unauthorized|not authenticated).*$/i, ur: "لاگ ان ضروری ہے۔ دوبارہ لاگ ان کریں۔" },
  { re: /^(?:forbidden|permission denied|not permitted).*$/i, ur: "آپ کو اس کی اجازت نہیں ہے۔" },
  { re: /^(?:internal server error|server error).*$/i, ur: "سرور میں خرابی ہوئی۔ دوبارہ کوشش کریں۔" },
  { re: /^(?:network error|failed to fetch).*$/i, ur: "کنکشن نہیں ہو سکا۔ انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔" },
  { re: /^(.+?) must be (?:greater than|more than) (.+?)\.?$/i, ur: "{0}، {1} سے زیادہ ہونا چاہیے۔" },
  { re: /^(.+?) must be (?:less than|at most) (.+?)\.?$/i, ur: "{0}، {1} سے کم ہونا چاہیے۔" },
  { re: /^insufficient (.+?)\.?$/i, ur: "{0} ناکافی ہے۔" },
  { re: /^(.+?) is not (?:active|available)\.?$/i, ur: "{0} فعال / دستیاب نہیں ہے۔" },
];

function fillTemplate(ur: string, values: string[], language: Language): string {
  return ur.replace(/\{(\d+)\}/g, (_, i) => {
    const v = values[Number(i)] ?? "";
    // Known label values (statuses, methods) translate; names,
    // amounts and dates have no exact entry and stay unchanged.
    return LABEL_UR[v.trim()] ?? v;
  });
}

/** Translate a message template with values, e.g.
 *  tlf("Created {0} vouchers for {1}.", n, month). The Urdu
 *  template (dictionary key = English template) puts values in
 *  Urdu word order; numbers/dates/amounts/names are unchanged. */
export function translateTemplate(
  template: string,
  language: Language,
  values: (string | number | null | undefined)[]
): string {
  const strValues = values.map((v) => (v === null || v === undefined ? "" : String(v)));
  if (language !== "ur") {
    return template.replace(/\{(\d+)\}/g, (_, i) => strValues[Number(i)] ?? "");
  }
  const ur = LABEL_UR[template];
  if (ur) return fillTemplate(ur, strValues, language);
  // No template entry: translate the static parts as a whole label
  // if possible, else keep English order with values filled in.
  return template.replace(/\{(\d+)\}/g, (_, i) => strValues[Number(i)] ?? "");
}

export function translateLabel(label: string, language: Language): string {
  if (language !== "ur" || typeof label !== "string") return label;
  const trimmed = label.trim();
  const direct = LABEL_UR[trimmed];
  if (direct && !/\{\d+\}/.test(direct)) return direct;
  // JSX entity form ("Exams &amp; Results") vs plain form.
  const decoded = trimmed.replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"');
  if (decoded !== trimmed && LABEL_UR[decoded]) return LABEL_UR[decoded];
  const encoded = trimmed.replace(/&/g, "&amp;");
  if (encoded !== trimmed && LABEL_UR[encoded]) return LABEL_UR[encoded];
  // Decorated labels: leading bullet and/or trailing colon/asterisk
  // ("• Father:", "Class:", "Amount *") translate by their core.
  const m = trimmed.match(/^(•\s*|·\s*)?(.+?)(\s*[:*])?$/);
  if (m) {
    const core = LABEL_UR[m[2].trim()] ?? LABEL_UR[m[2].trim().replace(/&amp;/g, "&")];
    if (core && !/\{\d+\}/.test(core)) return `${m[1] ?? ""}${core}${m[3] ? m[3].trim() === ":" ? ":" : " *" : ""}`;
  }
  // Interpolated runtime string matching a {0} template entry.
  for (const { re, ur } of getTemplatePatterns()) {
    const hit = trimmed.match(re);
    if (hit) return fillTemplate(ur, hit.slice(1), language);
  }
  // Generic backend-error shapes.
  for (const { re, ur } of BACKEND_PATTERNS) {
    const hit = trimmed.match(re);
    if (hit) return fillTemplate(ur, hit.slice(1), language);
  }
  return label;
}

interface LanguageContextType {
  language: Language;
  dir: "ltr" | "rtl";
  setLanguage: (lang: Language, persist?: boolean) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey) => string;
  /** Translate an exact English UI label via LABEL_UR (Urdu only). */
  tl: (label: string) => string;
  /** Translate a {0}/{1} message template with values (Urdu order). */
  tlf: (template: string, ...values: (string | number | null | undefined)[]) => string;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("en");
  const languageRef = useRef<Language>("en");
  // Storage is written ONLY for an explicit choice (toggle, ?lang=,
  // setLanguage with persist). Restoring on mount and transient
  // defaults (parent portal Urdu-first) never write, so the stored
  // value can never fight the visible language (2026-12-29 defect:
  // stored "en" while the shell rendered Urdu RTL).
  const persistRef = useRef<Language | null>(null);
  const touchedRef = useRef(false);
  const pathname = usePathname();

  const applyLanguage = useCallback((lang: Language) => {
    languageRef.current = lang;
    setLanguageState(lang);
  }, []);

  // Restore persisted choice before paint on the client (the
  // pre-paint script in app/layout.tsx already set lang/dir, so
  // RTL layout is correct from first paint; this syncs React state
  // in the same frame). Static export: no SSR value to match.
  // Legacy/stale values ("urdu", "ur-PK", "EN", junk) normalize and
  // self-heal in storage so no mixed state can survive a reload.
  const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;
  useIsomorphicLayoutEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const normalized = normalizeLanguage(saved) ?? "en";
      if (saved !== null && saved !== normalized) {
        window.localStorage.setItem(STORAGE_KEY, normalized);
      }
      // A child screen may already have set a transient default
      // (child effects run first); don't override it on restore.
      if (!touchedRef.current) applyLanguage(normalized);
    } catch {
      // storage unavailable; keep English
    }
  }, [applyLanguage]);

  // html lang/dir are always derived from the one language state.
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = dirForLanguage(language);
    if (persistRef.current === language) {
      persistRef.current = null;
      try {
        window.localStorage.setItem(STORAGE_KEY, language);
      } catch {
        // ignore
      }
    }
  }, [language]);

  const setLanguage = useCallback((lang: Language, persist = true) => {
    touchedRef.current = true;
    persistRef.current = persist ? lang : null;
    applyLanguage(lang);
  }, [applyLanguage]);
  const toggleLanguage = useCallback(() => {
    touchedRef.current = true;
    const next: Language = languageRef.current === "ur" ? "en" : "ur";
    persistRef.current = next;
    try {
      // Explicit choice: portal Urdu-first defaults no longer apply.
      window.localStorage.setItem("sfm_parent_lang_set", "1");
    } catch { /* ignore */ }
    applyLanguage(next);
  }, [applyLanguage]);
  const t = useCallback(
    (key: TranslationKey) => dictionaries[language][key] ?? en[key] ?? key,
    [language]
  );
  const tl = useCallback((label: string) => translateLabel(label, language), [language]);
  const tlf = useCallback(
    (template: string, ...values: (string | number | null | undefined)[]) =>
      translateTemplate(template, language, values),
    [language]
  );

  // Document title follows the selected language on EVERY shell
  // (admin, teacher, student, parent, public). Before this, portal
  // and public pages kept the English metadata title in Urdu mode.
  useEffect(() => {
    const path = pathname && pathname.length > 1
      ? pathname.replace(/\/+$/, "")
      : pathname || "/";
    const brand = tl("School Fee Manager");
    if (path === "/landing") {
      document.title = brand;
      return;
    }
    const key = PAGE_TITLE_KEYS[path] ||
      PAGE_TITLE_KEYS[Object.keys(PAGE_TITLE_KEYS)
        .filter((r) => r !== "/" && path.startsWith(r + "/"))
        .sort((a, b) => b.length - a.length)[0] || ""];
    document.title = key ? `${t(key)} · ${brand}` : brand;
  }, [pathname, language, t, tl]);

  return (
    <LanguageContext.Provider
      value={{ language, dir: dirForLanguage(language), setLanguage, toggleLanguage, t, tl, tlf }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within a LanguageProvider");
  return ctx;
}
