"""Phase 7C pure logic: clash-free timetable generation + MCQ auto-marking.

Kept DB-free so it is unit-testable and reused by the endpoints.
Generator: greedy placement over most-constrained requirements first with
deterministic seeded restarts. Hard constraints are never violated in a
returned proposal: a class has one lesson per slot, a teacher teaches one
class per slot, a room hosts one class per slot, teacher-unavailable slots
and per-teacher daily caps are respected. Requirements that cannot be
placed are reported in ``unplaced`` instead of creating a clash.
"""
import random
from collections import defaultdict

DEFAULT_DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]


def _norm_requirements(payload):
    """Accept classes[].subjects[] or a flat requirements[] list."""
    reqs = []
    for r in payload.get("requirements") or []:
        reqs.append(dict(r))
    for cls in payload.get("classes") or []:
        for s in cls.get("subjects") or []:
            reqs.append({
                "class_name": cls.get("class_name"), "section": cls.get("section", "A"),
                "subject": s.get("subject"), "teacher_name": s.get("teacher_name"),
                "periods_per_week": s.get("periods_per_week", 1),
                "room": s.get("room") or cls.get("room"),
            })
    out = []
    for r in reqs:
        if not r.get("class_name") or not r.get("subject"):
            continue
        out.append({
            "class_name": str(r["class_name"]), "section": str(r.get("section") or "A"),
            "subject": str(r["subject"]),
            "teacher_name": (str(r["teacher_name"]) if r.get("teacher_name") else None),
            "periods_per_week": max(0, int(r.get("periods_per_week") or 0)),
            "room": (str(r["room"]) if r.get("room") else None),
        })
    return out


def generate_schedule(payload):
    days = payload.get("days") or DEFAULT_DAYS
    periods = payload.get("periods") or list(range(1, int(payload.get("periods_per_day") or 8) + 1))
    periods = [int(p) for p in periods]
    times = {int(t["period"]): t for t in (payload.get("period_times") or []) if t.get("period")}
    constraints = payload.get("constraints") or {}
    avoid_same_day = constraints.get("avoid_same_subject_twice_per_day", True)
    max_teacher_day = constraints.get("max_periods_per_day_per_teacher")
    unavailable = set()
    for u in constraints.get("teacher_unavailable") or []:
        for p in u.get("periods") or ([u["period"]] if u.get("period") else []):
            unavailable.add((str(u.get("teacher_name")), u.get("day"), int(p)))
    reqs = _norm_requirements(payload)
    seed = int(payload.get("seed") or 42)
    slots = [(d, p) for d in days for p in periods]

    best = None
    for attempt in range(60):
        rng = random.Random(seed + attempt * 1009)
        # Expand to lesson units; most-constrained (busy teacher / many
        # periods) first, shuffled within equal rank per restart.
        teacher_load = defaultdict(int)
        for r in reqs:
            if r["teacher_name"]:
                teacher_load[r["teacher_name"]] += r["periods_per_week"]
        units = []
        for r in reqs:
            units += [dict(r)] * r["periods_per_week"]
        rng.shuffle(units)
        units.sort(key=lambda r: -(teacher_load.get(r["teacher_name"], 0) + r["periods_per_week"]))

        class_busy, teacher_busy, room_busy = set(), set(), set()
        teacher_day_count = defaultdict(int)
        class_subject_day = defaultdict(int)
        placed, unplaced = [], []

        for unit in units:
            candidates = list(slots)
            rng.shuffle(candidates)
            # Prefer days where this class does not yet have the subject,
            # and spread a teacher's lessons across the day.
            candidates.sort(key=lambda s: (
                class_subject_day[(unit["class_name"], unit["section"], unit["subject"], s[0])],
                teacher_day_count[(unit["teacher_name"], s[0])] if unit["teacher_name"] else 0,
            ))

            def ok(day, period, strict_same_day):
                if (unit["class_name"], unit["section"], day, period) in class_busy:
                    return False
                t = unit["teacher_name"]
                if t:
                    if (t, day, period) in teacher_busy or (t, day, period) in unavailable:
                        return False
                    if max_teacher_day and teacher_day_count[(t, day)] >= int(max_teacher_day):
                        return False
                if unit["room"] and (unit["room"], day, period) in room_busy:
                    return False
                if strict_same_day and avoid_same_day and \
                        class_subject_day[(unit["class_name"], unit["section"], unit["subject"], day)] > 0:
                    return False
                return True

            chosen = next((s for s in candidates if ok(*s, True)), None)
            if chosen is None and avoid_same_day:
                # Relax only the soft same-day preference, never a clash.
                chosen = next((s for s in candidates if ok(*s, False)), None)
            if chosen is None:
                unplaced.append(dict(unit))
                continue
            day, period = chosen
            class_busy.add((unit["class_name"], unit["section"], day, period))
            if unit["teacher_name"]:
                teacher_busy.add((unit["teacher_name"], day, period))
                teacher_day_count[(unit["teacher_name"], day)] += 1
            if unit["room"]:
                room_busy.add((unit["room"], day, period))
            class_subject_day[(unit["class_name"], unit["section"], unit["subject"], day)] += 1
            t = times.get(period, {})
            placed.append({
                "class_name": unit["class_name"], "section": unit["section"],
                "day_of_week": day, "period_number": period,
                "start_time": t.get("start_time"), "end_time": t.get("end_time"),
                "subject": unit["subject"], "teacher_name": unit["teacher_name"],
                "room": unit["room"],
            })
        if best is None or len(unplaced) < len(best[1]):
            best = (placed, unplaced)
        if not unplaced:
            break

    placed, unplaced = best
    day_order = {d: i for i, d in enumerate(days)}
    placed.sort(key=lambda e: (e["class_name"], e["section"],
                               day_order.get(e["day_of_week"], 99), e["period_number"]))
    # Summarise unplaced by requirement.
    agg = {}
    for u in unplaced:
        k = (u["class_name"], u["section"], u["subject"], u["teacher_name"])
        agg[k] = agg.get(k, 0) + 1
    unplaced_summary = [{"class_name": k[0], "section": k[1], "subject": k[2],
                         "teacher_name": k[3], "periods_unplaced": v}
                        for k, v in sorted(agg.items(), key=lambda x: str(x[0]))]
    return {"entries": placed, "unplaced": unplaced_summary,
            "placed_count": len(placed), "unplaced_count": len(unplaced),
            "clash_free": not find_clashes(placed),
            "complete": len(unplaced) == 0}


def find_clashes(entries):
    """Return clash descriptions (empty list = clash-free)."""
    clashes, seen = [], {}
    for e in entries:
        checks = [
            ("class", (e["class_name"], e.get("section", "A"), e["day_of_week"], e["period_number"])),
        ]
        if e.get("teacher_name"):
            checks.append(("teacher", (e["teacher_name"], e["day_of_week"], e["period_number"])))
        if e.get("room"):
            checks.append(("room", (e["room"], e["day_of_week"], e["period_number"])))
        for kind, key in checks:
            if (kind, key) in seen:
                clashes.append({"type": kind, "key": [str(x) for x in key],
                                "subject": e.get("subject")})
            seen[(kind, key)] = e
    return clashes


def _norm_answer(a):
    return str(a).strip().lower() if a is not None else ""


def answer_is_correct(given, correct, options=None):
    """Accept option letter (A/B/C/D), 0/1-based index, or full option text."""
    if given is None or _norm_answer(given) == "":
        return False
    g, c = _norm_answer(given), _norm_answer(correct)
    if g == c:
        return True
    opts = [_norm_answer(o) for o in (options or [])]

    def resolve(v):
        """Map a value to the option text it refers to, if any."""
        if v in opts:
            return v
        if len(v) == 1 and v.isalpha():
            i = ord(v) - 97
            if 0 <= i < len(opts):
                return opts[i]
        if v.isdigit():
            for i in (int(v), int(v) - 1):  # 0-based then 1-based
                if 0 <= i < len(opts):
                    return opts[i]
        return None

    rg, rc = resolve(g), resolve(c)
    return rg is not None and rc is not None and rg == rc


def auto_mark(questions, answers, negative_marking=0.0, pass_percentage=40.0):
    """questions: snapshot dicts; answers: {question_id: answer} (str keys ok)."""
    answers = {str(k): v for k, v in (answers or {}).items()}
    detail, score, total = [], 0.0, 0.0
    correct = wrong = unanswered = 0
    for q in questions:
        marks = float(q.get("marks") or 1)
        total += marks
        given = answers.get(str(q.get("question_id", q.get("id"))))
        if given is None or _norm_answer(given) == "":
            unanswered += 1
            awarded, is_correct = 0.0, False
        elif answer_is_correct(given, q.get("correct_answer"), q.get("options")):
            correct += 1
            awarded, is_correct = marks, True
        else:
            wrong += 1
            awarded, is_correct = -abs(float(negative_marking or 0)), False
        score += awarded
        detail.append({"question_id": q.get("question_id", q.get("id")),
                       "given_answer": given, "correct_answer": q.get("correct_answer"),
                       "is_correct": is_correct, "marks_awarded": round(awarded, 2),
                       "marks": marks})
    score = round(max(0.0, score), 2)  # never below zero overall
    pct = round(100.0 * score / total, 2) if total else 0.0
    return {"score": score, "total_marks": round(total, 2), "percentage": pct,
            "correct_count": correct, "wrong_count": wrong,
            "unanswered_count": unanswered,
            "passed": pct >= float(pass_percentage or 0), "detail": detail}
