/** Phase 7C: timetable generator, behaviour/skills, question bank/papers,
 * online MCQ exams. Uses shared fetchFromApi (auth + school header). */
import { fetchFromApi, fetchWithTimeout, getApiBaseUrl, getAuthToken } from "@/lib/api";

export type Rec = Record<string, any>;
const qs = (p?: Rec) => {
  const q = new URLSearchParams();
  Object.entries(p || {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") q.append(k, String(v));
  });
  return q.toString() ? `?${q}` : "";
};
const post = (url: string, body: Rec) =>
  fetchFromApi<Rec>(url, { method: "POST", body: JSON.stringify(body) });
const put = (url: string, body: Rec) =>
  fetchFromApi<Rec>(url, { method: "PUT", body: JSON.stringify(body) });
const del = (url: string) => fetchFromApi<Rec>(url, { method: "DELETE" });

export async function openPrintHtml(endpoint: string) {
  const token = getAuthToken();
  const res = await fetchWithTimeout(`${getApiBaseUrl()}${endpoint}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`Print failed (${res.status})`);
  const url = URL.createObjectURL(await res.blob());
  window.open(url, "_blank");
}

// Timetable generator
export const generateTimetable = (b: Rec) => post("/timetable-generator/generate", b);
export const getGenerationRuns = () => fetchFromApi<Rec[]>("/timetable-generator/runs");
export const applyGenerationRun = (id: number, replace_existing = true) =>
  post(`/timetable-generator/runs/${id}/apply`, { replace_existing });

// Behaviour & skills
export const getBehaviourDomains = () => fetchFromApi<Rec>("/behaviour/domains");
export const createBehaviour = (b: Rec) => post("/behaviour", b);
export const getBehaviour = (p?: Rec) => fetchFromApi<Rec[]>(`/behaviour${qs(p)}`);
export const updateBehaviour = (id: number, b: Rec) => put(`/behaviour/${id}`, b);
export const deleteBehaviour = (id: number) => del(`/behaviour/${id}`);
export const getStudentBehaviourReport = (p: Rec) =>
  fetchFromApi<Rec>(`/behaviour/report/student${qs(p)}`);
export const getClassBehaviourReport = (p: Rec) =>
  fetchFromApi<Rec>(`/behaviour/report/class${qs(p)}`);

// Question bank & papers
export const createQuestion = (b: Rec) => post("/question-bank/questions", b);
export const getQuestions = (p?: Rec) => fetchFromApi<Rec[]>(`/question-bank/questions${qs(p)}`);
export const updateQuestion = (id: number, b: Rec) => put(`/question-bank/questions/${id}`, b);
export const deleteQuestion = (id: number) => del(`/question-bank/questions/${id}`);
export const getQuestionSummary = () => fetchFromApi<Rec>("/question-bank/summary");
export const generatePaper = (b: Rec) => post("/question-bank/papers/generate", b);
export const getPapers = () => fetchFromApi<Rec[]>("/question-bank/papers");
export const printPaper = (id: number) => openPrintHtml(`/question-bank/papers/${id}/print`);
export const printAnswerKey = (id: number) =>
  openPrintHtml(`/question-bank/papers/${id}/answer-key`);

// Online exams (staff)
export const createOnlineExam = (b: Rec) => post("/online-exams", b);
export const getOnlineExams = () => fetchFromApi<Rec[]>("/online-exams");
export const deleteOnlineExam = (id: number) => del(`/online-exams/${id}`);
export const getOnlineExamResults = (id: number) =>
  fetchFromApi<Rec>(`/online-exams/${id}/results`);
// Online exams (student, by code — no answers are returned)
export const fetchExamByCode = (code: string) =>
  fetchFromApi<Rec>(`/online-exams/by-code/${encodeURIComponent(code.trim())}`);
export const submitExamAttempt = (code: string, b: Rec) =>
  post(`/online-exams/by-code/${encodeURIComponent(code.trim())}/attempt`, b);
