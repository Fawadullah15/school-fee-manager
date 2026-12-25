# Role Shells — Frontend (R3 + R5, R4 UI)

Four separated shells on the shared core. Admin keeps its existing
grouped sidebar (`AppShell`); Teacher / Student / Parent get their own
shell (`components/roles/RoleShell.tsx`): desktop side nav, mobile
bottom nav + "More" sheet, Mono Pastel, Urdu RTL, 44px+ targets,
skeleton + empty states. Routes unchanged: `/`, `/teacher`,
`/student`, `/parent` (tabs inside each portal, `?tab=` deep links).

Decisions applied: office collection only (parent voucher + "pay at
school office", no online payment), teacher sees own classes only,
parent Urdu-first with English toggle, chat parent↔office only.

## API strategy

Role API first; on 404/405/501 fall back to the existing portal
endpoint. Writes fall back only on those statuses (never on network
errors) so nothing is submitted twice. Sections with no existing
endpoint show a calm "Not switched on yet" empty state. Full actual
endpoint list with shapes is in the header of `website/lib/role-api.ts`
(backend: `role_portals.py`, mounted `/teacher`, `/student`, `/parent`,
`/office-chat` under `/api/v1`). Summary:

- Teacher: `/teacher/{login,classes,timetable,attendance,homework,
  homework-submissions,exams/subjects,exams/marks,notices}` → fallback
  `/phase7a/teacher/*` and `/homework-submissions/teacher*`. Marks are
  exam-subject based (office sets up terms/subjects); marks + class
  notices have no fallback.
- Student: `/student/{login,me,fees,results,homework,notices,
  study-material,attendance,services}` (library rides on `services`) →
  fallback `/phase7a/student/*`, `/homework-submissions/student*`,
  existing `/online-exams/by-code/*`. No student exam-list endpoint
  exists yet, so Upcoming exams shows the empty state; attendance and
  library have no fallback.
- Parent: `/parent/{login,children,children/{id},children/{id}/
  attendance,children/{id}/results,homework,notices,leave,
  chat/threads,chat/messages}` → fallback `/parent-portal/*`. Child
  attendance/results and office chat have no fallback.

## Demo mode

`?demo=1` on any portal shows clearly labelled sample data (banner:
"Demo data — sample students only") and makes **no API calls**. Used
for screenshots/preview; `?lang=ur|en` and `?tab=<id>` also work.

## Notes / limits

- Parent Urdu default: first parent-shell visit sets Urdu once
  (`sfm_parent_lang_set`); the toggle is respected afterwards. This
  also switches the shared app language (one language context).
- `app/globals.css`: role styles are **append-only** at the end of
  the file (marked section); the existing design layer is untouched.
- Admin home gained a "Today at school" money/quick-actions strip
  from the existing dashboard summary (no new API). "Payments today"
  counts today's entries in the recent-payments list the summary
  already returns, so it is a floor, not a ledger total.
- Token storage keys and login endpoints are unchanged
  (`sfm_parent_token`, `sfm_teacher_token`, `sfm_student_token`).
