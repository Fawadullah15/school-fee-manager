/**
 * Labelled sample data for ?demo=1 (screenshots + preview only).
 * Never mixed with real API data: demo mode makes no API calls and
 * the shell shows a permanent "Demo data" banner.
 */
import { todayISO, todayName } from "@/lib/role-api";

const day = todayName();
const today = todayISO();
const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

/** Demo online exams + question bank (labelled sample data only).
 *  `correct_answer` exists here ONLY so a demo attempt can be marked
 *  locally; the exam UI never renders it, and the real student API
 *  returns questions without answers. */
export const demoQuestions = [
  { id: 501, subject: "Mathematics", class_name: "Class 6", chapter: "Fractions", difficulty: "easy", question_type: "mcq", question_text: "What is 15 + 27?", options: ["32", "42", "52", "62"], correct_answer: "B", marks: 1 },
  { id: 502, subject: "Mathematics", class_name: "Class 6", chapter: "Fractions", difficulty: "easy", question_type: "mcq", question_text: "Which of these is a fraction?", options: ["3/4", "7", "100", "0"], correct_answer: "A", marks: 1 },
  { id: 503, subject: "Mathematics", class_name: "Class 6", chapter: "Decimals", difficulty: "medium", question_type: "mcq", question_text: "What is 0.5 + 0.25?", options: ["0.55", "0.75", "1.25", "0.30"], correct_answer: "B", marks: 2 },
  { id: 504, subject: "Mathematics", class_name: "Class 7", chapter: "Algebra", difficulty: "medium", question_type: "mcq", question_text: "If x + 5 = 12, what is x?", options: ["5", "6", "7", "17"], correct_answer: "C", marks: 1 },
  { id: 505, subject: "Science", class_name: "Class 6", chapter: "Water Cycle", difficulty: "easy", question_type: "mcq", question_text: "Water vapour cooling and turning back into liquid is called?", options: ["Evaporation", "Condensation", "Melting", "Freezing"], correct_answer: "B", marks: 1 },
  { id: 506, subject: "Science", class_name: "Class 8", chapter: "Cells", difficulty: "hard", question_type: "mcq", question_text: "Which part of the cell controls its activities?", options: ["Cell wall", "Cytoplasm", "Nucleus", "Vacuole"], correct_answer: "C", marks: 2 },
];

export const demoOnlineExams = [
  {
    id: 601, title: "Mathematics fractions quiz", subject: "Mathematics", class_name: "Class 6",
    exam_code: "MTH6K2QX", starts_at: hoursFromNow(-1), ends_at: hoursFromNow(5),
    duration_minutes: 20, pass_percentage: 40, negative_marking: 0, max_attempts: 1,
    question_count: 3, total_marks: 4, attempt_count: 12, window_status: "open",
    attempts_used: 0, attempts_left: 1, result: null,
    questions: demoQuestions.slice(0, 3).map((q) => ({
      question_id: q.id, question_text: q.question_text, options: q.options, marks: q.marks,
    })),
  },
  {
    id: 602, title: "Science water cycle test", subject: "Science", class_name: "Class 6",
    exam_code: "SCI6P9RT", starts_at: hoursFromNow(26), ends_at: hoursFromNow(30),
    duration_minutes: 30, pass_percentage: 50, negative_marking: 0.25, max_attempts: 2,
    question_count: 1, total_marks: 1, attempt_count: 0, window_status: "upcoming",
    attempts_used: 0, attempts_left: 2, result: null, questions: [],
  },
  {
    id: 603, title: "Mathematics decimals test", subject: "Mathematics", class_name: "Class 6",
    exam_code: "MTH6D4WZ", starts_at: hoursFromNow(-50), ends_at: hoursFromNow(-46),
    duration_minutes: 20, pass_percentage: 40, negative_marking: 0, max_attempts: 1,
    question_count: 3, total_marks: 4, attempt_count: 28, window_status: "closed",
    attempts_used: 1, attempts_left: 0,
    result: { score: 3, total_marks: 4, percentage: 75, passed: true },
    questions: [],
  },
];

export const demoExamResults = {
  exam: { id: 603, title: "Mathematics decimals test", subject: "Mathematics", class_name: "Class 6", total_marks: 4 },
  attempt_count: 3, average_percentage: 66.7, pass_count: 2, fail_count: 1, highest_score: 4,
  attempts: [
    { id: 1, rank: 1, student_name: "Fatima Noor", student_code: "S-102", score: 4, total_marks: 4, percentage: 100, passed: true },
    { id: 2, rank: 2, student_name: "Ali Hassan", student_code: "S-101", score: 3, total_marks: 4, percentage: 75, passed: true },
    { id: 3, rank: 3, student_name: "Bilal Ahmed", student_code: "S-103", score: 1, total_marks: 4, percentage: 25, passed: false },
  ],
};

export const demoParentOnlineResults = [
  { id: 603, exam_id: 603, title: "Mathematics decimals test", subject: "Mathematics", class_name: "Class 6", score: 3, total_marks: 4, percentage: 75, passed: true, submitted_at: hoursFromNow(-46) },
  { id: 604, exam_id: 604, title: "Science cells quiz", subject: "Science", class_name: "Class 6", score: 2, total_marks: 2, percentage: 100, passed: true, submitted_at: hoursFromNow(-120) },
];

export const demoTeacher = {
  name: "Miss Ayesha Khan",
  schoolName: "Sunrise Public School",
  classes: [
    { class_name: "Class 6", section: "A", student_count: 32, subjects: ["Mathematics", "Science"], is_class_teacher: true },
    { class_name: "Class 7", section: "B", student_count: 28, subjects: ["Mathematics"], is_class_teacher: false },
    { class_name: "Class 8", section: "A", student_count: 30, subjects: ["Science"], is_class_teacher: false },
  ],
  timetable: [
    { id: 1, day_of_week: day, period_number: 1, start_time: "08:00", end_time: "08:40", subject: "Mathematics", class_name: "Class 6", section: "A", room: "12" },
    { id: 2, day_of_week: day, period_number: 3, start_time: "09:40", end_time: "10:20", subject: "Mathematics", class_name: "Class 7", section: "B", room: "9" },
    { id: 3, day_of_week: day, period_number: 5, start_time: "11:20", end_time: "12:00", subject: "Science", class_name: "Class 8", section: "A", room: "Lab 1" },
    { id: 4, day_of_week: "Monday", period_number: 2, start_time: "08:40", end_time: "09:20", subject: "Science", class_name: "Class 6", section: "A", room: "12" },
  ],
  homework: [
    { id: 11, class_name: "Class 6", section: "A", subject: "Mathematics", description: "Exercise 4.2, questions 1–8 in your notebook.", homework_date: today, due_date: today },
    { id: 12, class_name: "Class 7", section: "B", subject: "Mathematics", description: "Revise chapter 3 for tomorrow's test.", homework_date: today, due_date: today },
  ],
  submissions: [
    { id: 101, homework_id: 11, student_name: "Ali Hassan", class_name: "Class 6", section: "A", subject: "Mathematics", submitted_at: today, submission_text: "Done in notebook, page 42. Question 7 was difficult.", status: "Submitted", grade: null, feedback: null },
    { id: 102, homework_id: 11, student_name: "Fatima Noor", class_name: "Class 6", section: "A", subject: "Mathematics", submitted_at: today, submission_text: "All questions completed.", status: "Checked", grade: "9/10", feedback: "Very neat work." },
  ],
  roster: [
    { student_id: 1, name: "Ali Hassan", student_code: "S-101", status: "Present" },
    { student_id: 2, name: "Fatima Noor", student_code: "S-102", status: "Present" },
    { student_id: 3, name: "Bilal Ahmed", student_code: "S-103", status: "Absent" },
    { student_id: 4, name: "Zainab Tariq", student_code: "S-104", status: "Present" },
    { student_id: 5, name: "Usman Khalid", student_code: "S-105", status: "Leave" },
    { student_id: 6, name: "Hira Shahid", student_code: "S-106", status: "Present" },
  ],
  marks: {
    terms: [{ id: 1, name: "First Term" }, { id: 2, name: "Mid Term" }],
    total_marks: 50,
    students: [
      { student_id: 1, name: "Ali Hassan", student_code: "S-101", marks_obtained: 42, is_absent: false },
      { student_id: 2, name: "Fatima Noor", student_code: "S-102", marks_obtained: 47, is_absent: false },
      { student_id: 3, name: "Bilal Ahmed", student_code: "S-103", marks_obtained: null, is_absent: true },
      { student_id: 4, name: "Zainab Tariq", student_code: "S-104", marks_obtained: 39, is_absent: false },
    ],
  },
  notices: [
    { id: 21, title: "Science exhibition", body: "Class 8 projects must be ready by Friday morning.", class_name: "Class 8", published_at: today },
  ],
};

export const demoStudent = {
  me: { name: "Ali Hassan", class_name: "Class 6", section: "A", student_code: "S-101" },
  schoolName: "Sunrise Public School",
  homework: [
    { id: 11, subject: "Mathematics", description: "Exercise 4.2, questions 1–8 in your notebook.", homework_date: today, due_date: today, submission: null },
    { id: 13, subject: "English", description: "Write 10 lines on 'My School'.", homework_date: today, due_date: today, submission: { status: "Checked", grade: "9/10", feedback: "Very neat work." } },
    { id: 14, subject: "Science", description: "Draw and label the water cycle.", homework_date: today, due_date: today, submission: { status: "Submitted", grade: null, feedback: null } },
  ],
  results: [
    {
      term_id: 1, term_name: "First Term", academic_year: "2026–27",
      subjects: [
        { subject: "Mathematics", marks_obtained: 84, total_marks: 100, is_absent: false, remarks: "Good progress" },
        { subject: "English", marks_obtained: 78, total_marks: 100, is_absent: false, remarks: null },
        { subject: "Science", marks_obtained: 91, total_marks: 100, is_absent: false, remarks: "Excellent" },
        { subject: "Urdu", marks_obtained: 88, total_marks: 100, is_absent: false, remarks: null },
      ],
    },
  ],
  attendance: {
    present: 86, absent: 4, leave: 2, total: 92, percent: 93,
    days: [
      { date: today, status: "Present" },
      { date: today, status: "Present" },
      { date: today, status: "Absent" },
      { date: today, status: "Present" },
      { date: today, status: "Leave" },
    ],
  },
  material: [
    { id: 31, subject: "Mathematics", chapter: "Chapter 4", title: "Fractions — class notes", description: "Worked examples from today's lesson.", file_url: null },
    { id: 32, subject: "Science", chapter: "Chapter 2", title: "Water cycle diagram", description: null, file_url: null },
  ],
  exams: [
    { id: 41, title: "Mathematics monthly test", subject: "Mathematics", exam_date: today, start_time: "09:00" },
    { id: 42, title: "Science quiz", subject: "Science", exam_date: today, start_time: "11:00" },
  ],
  library: [
    { id: 51, title: "The Little Prince", author: "Antoine de Saint-Exupéry", issued_date: today, due_date: today, is_overdue: false },
    { id: 52, title: "Urdu Kahani Collection", author: "School Library", issued_date: today, due_date: today, is_overdue: true },
  ],
  notices: [
    { id: 61, title: "Sports day practice", body: "Practice starts after school on Thursday. Bring sports shoes.", published_at: today },
  ],
  fees: { balance: 4500, fees: [], payments: [] },
};

export const demoParent = {
  parentName: "Muhammad Hassan",
  schoolName: "Sunrise Public School",
  children: [
    { student_id: 1, name: "Ali Hassan", student_code: "S-101", class_name: "Class 6", section: "A", status: "Active", total_due: 27000, total_paid: 22500, balance: 4500 },
    { student_id: 2, name: "Amina Hassan", student_code: "S-204", class_name: "Class 3", section: "B", status: "Active", total_due: 18000, total_paid: 18000, balance: 0 },
  ],
  detail: {
    child: { student_id: 1, name: "Ali Hassan", student_code: "S-101", class_name: "Class 6", section: "A", status: "Active", total_due: 27000, total_paid: 22500, balance: 4500 },
    fees: [
      { billing_period: "December 2026", due_date: today, total_due: 4500, paid_amount: 0, balance: 4500, status: "Unpaid" },
      { billing_period: "November 2026", due_date: today, total_due: 4500, paid_amount: 4500, balance: 0, status: "Paid" },
      { billing_period: "October 2026", due_date: today, total_due: 4500, paid_amount: 4500, balance: 0, status: "Paid" },
    ],
    payments: [
      { receipt_number: "RC-1042", payment_date: today, amount: 4500, payment_method: "Cash", is_reversed: false },
      { receipt_number: "RC-0987", payment_date: today, amount: 4500, payment_method: "Cash", is_reversed: false },
    ],
  },
  attendance: {
    present: 86, absent: 4, leave: 2, total: 92, percent: 93,
    days: [
      { date: today, status: "Present" },
      { date: today, status: "Absent" },
      { date: today, status: "Present" },
    ],
  },
  results: demoStudent.results,
  homework: [
    { id: 11, class_name: "Class 6", section: "A", subject: "Mathematics", title: null, description: "Exercise 4.2, questions 1–8 in your notebook.", homework_date: today, due_date: today, for_children: ["Ali Hassan"] },
    { id: 15, class_name: "Class 3", section: "B", subject: "Urdu", title: null, description: "Read page 18 aloud twice.", homework_date: today, due_date: today, for_children: ["Amina Hassan"] },
  ],
  leave: [
    { id: 71, student_id: 1, student_name: "Ali Hassan", class_name: "Class 6", section: "A", start_date: today, end_date: today, reason: "Fever — doctor has advised rest.", status: "Pending", admin_note: null },
  ],
  notices: [
    { id: 81, title: "Winter timing", body: "School will start at 8:30 AM from Monday.", audience: "all", class_name: null, published_at: today },
    { id: 82, title: "Class 6 parent meeting", body: "Please come on Saturday at 10 AM.", audience: "class", class_name: "Class 6", published_at: today },
  ],
  chat: [
    { id: 91, sender: "office", body: "Assalam-o-Alaikum. December fee voucher is ready.", created_at: today },
    { id: 92, sender: "parent", body: "Wa Alaikum Assalam. I will pay at the office tomorrow, InshaAllah.", created_at: today },
    { id: 93, sender: "office", body: "JazakAllah. Please bring the voucher with you.", created_at: today },
  ],
};
