"""Recheck A regression: every portal screen/action + 8 flows.

Isolated demo world: Admin/Teacher/Student/Parent credentials issued
and logged in; all role GET endpoints, the 8 end-to-end flows
(admission, fees, absence, homework, marks, notices/receipts, leave,
parent-office chat) and permission denials (portal->admin, other
child/class/section/school, token interchange). Each check is
recorded in a matrix and any failure fails the test.
"""
import sys, uuid, json
from datetime import date, timedelta, datetime, timezone
from pathlib import Path
root_dir = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(root_dir))
import pytest
from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.attendance_exams import AttendanceRecord, ExamSubject, ExamTerm, ExamMark
from backend.app.models.fee_structure import FeeHead, FeeStructure, FeeStructureItem
from backend.app.models.monthly_fee import MonthlyFee
from backend.app.models.parent_portal import Notice, ParentAccount, ParentStudentLink
from backend.app.models.phase4c import Payslip, PayrollRun, StaffMember, TimetableEntry
from backend.app.models.phase5 import HomeworkEntry, LeaveApplication
from backend.app.models.phase7b import AdmissionApplication
from backend.app.models.school import School
from backend.app.models.student import Student
from backend.app.models.user import User

S = uuid.uuid4().hex[:8]
R = []
def rec(name, ok, detail=""):
    R.append((name, bool(ok), str(detail)[:300]))
    print(f"{'PASS' if ok else 'FAIL'} | {name} | {detail}")
def h(u): return {"Authorization": f"Bearer {create_access_token({'sub': u})}"}
def th(t): return {"Authorization": f"Bearer {t}"}
TODAY = date.today(); Y = (TODAY-timedelta(days=1)).isoformat()

@pytest.fixture(scope="module")
def W():
    return {}

def test_portals_and_flows_recheck(client, db, W):
    if not db.query(School).filter(School.id==1).first():
        db.add(School(id=1,name="Default",slug="default")); db.commit()
    sb = School(name=f"PB {S}", slug=f"pb-{S}"); db.add(sb); db.commit(); db.refresh(sb)
    admin = User(name="P Admin", username=f"pa_{S}", pin_hash=hash_pin("1234"), role="Administrator", is_active=True, school_id=1)
    adminb = User(name="P AdminB", username=f"pab_{S}", pin_hash=hash_pin("1234"), role="Administrator", is_active=True, school_id=sb.id)
    cashier = User(name="P Cash", username=f"pc_{S}", pin_hash=hash_pin("1234"), role="Cashier", is_active=True, school_id=1)
    db.add_all([admin,adminb,cashier]); db.commit()
    AH, ABH, CH = h(admin.username), h(adminb.username), h(cashier.username)
    # admin login real endpoint
    r = client.post("/api/v1/auth/login", json={"username":admin.username,"pin":"1234"})
    rec("admin login", r.status_code==200, r.status_code)
    if r.status_code==200: AH = th(r.json().get("access_token") or r.json().get("token"))
    cls=f"C{S}"; other=f"O{S}"
    teacher=StaffMember(school_id=1,name=f"TeachA {S}",designation="Teacher",is_active=True)
    teacher2=StaffMember(school_id=1,name=f"TeachB {S}",designation="Teacher",is_active=True)
    db.add_all([teacher,teacher2]); db.commit(); db.refresh(teacher); db.refresh(teacher2)
    def mk(code,cls_,sec="A",sid=1,phone="03001110001",status="Active"):
        s=Student(school_id=sid,student_id=f"{code}-{S}",first_name=code,last_name="T",father_name="F T",
                  guardian_phone=phone,class_name=cls_,section=sec,admission_date="2026-04-01",status=status,monthly_fee=5000)
        db.add(s);db.commit();db.refresh(s);return s
    a1=mk("Aone",cls,"A",phone="03001110001"); a2=mk("Atwo",cls,"A",phone="03001110002")
    b1=mk("Bone",cls,"B",phone="03001110003"); o1=mk("Other",other,"A",phone="03001110004")
    left=mk("Lefty",cls,"A",phone="03001110005",status="Left")
    bs=mk("Bee",cls,"A",sid=sb.id,phone="03001110006")
    db.add_all([
      TimetableEntry(school_id=1,class_name=cls,section="A",day_of_week=TODAY.strftime("%A"),period_number=1,subject="Math",teacher_name=teacher.name,start_time="08:00",end_time="08:45"),
      TimetableEntry(school_id=1,class_name=cls,section="B",day_of_week=TODAY.strftime("%A"),period_number=1,subject="Math",teacher_name=teacher2.name,start_time="08:00",end_time="08:45"),
      Notice(school_id=1,title=f"SchoolNotice {S}",body="hi",audience="school",is_published=True),
      Notice(school_id=1,title=f"ClassNotice {S}",body="hi",audience="class",class_name=cls,is_published=True),
      Notice(school_id=1,title=f"OtherNotice {S}",body="hi",audience="class",class_name=other,is_published=True),
      Notice(school_id=1,title=f"Expired {S}",body="hi",audience="school",is_published=True,expires_at=datetime.now(timezone.utc)-timedelta(days=1)),
      Notice(school_id=1,title=f"Draft {S}",body="hi",audience="school",is_published=False),
      HomeworkEntry(school_id=sb.id,class_name=cls,section="A",subject="Math",title=f"CrossSchoolHW {S}",description="x",homework_date=Y,is_published=True),
    ]); db.commit()
    term=ExamTerm(school_id=1,name=f"T{S}",academic_year="2026");db.add(term);db.commit();db.refresh(term)
    subj={n:ExamSubject(school_id=1,exam_term_id=term.id,class_name=cls,section="A",name=n,total_marks=100,pass_marks=40) for n in ("Math","Science")}
    subjB=ExamSubject(school_id=1,exam_term_id=term.id,class_name=cls,section="B",name="Math",total_marks=100,pass_marks=40)
    db.add_all([*subj.values(),subjB]);db.commit()
    for v in subj.values(): db.refresh(v)
    db.refresh(subjB)
    # draft + finalized payslips
    for st,mo in (("Draft",11),("Finalized",10)):
        run=PayrollRun(school_id=1,payroll_year=2099,payroll_month=mo,status=st,total_amount=1)
        db.add(run);db.commit();db.refresh(run)
        db.add(Payslip(school_id=1,payroll_run_id=run.id,staff_id=teacher.id,basic_salary=mo,net_pay=mo,is_paid=(st=="Finalized")));db.commit()
    def gen(kind,tid,**kw):
        r=client.post("/api/v1/phase7a/credentials/generate",headers=AH,json={"kind":kind,"target_id":tid,**kw})
        assert r.status_code==200,r.text;return r.json()
    tc=gen("staff",teacher.id); sc=gen("student",a1.id); pc=gen("parent",a1.id,create_parent_for_student=True)
    scb=gen("student",b1.id); pcb=gen("parent",b1.id,create_parent_for_student=True)
    def login(kind,cred):
        body={"phone":cred["username"],"pin":cred["pin"]} if kind=="parent" else {"username":cred["username"],"pin":cred["pin"]}
        r=client.post(f"/api/v1/{kind}/login",json=body);assert r.status_code==200,r.text
        # Issued PINs force a first-login change (Phase 2): do it for real.
        assert r.json()["must_change_pin"] is True
        r=client.post(f"/api/v1/{kind}/change-pin",headers=th(r.json()["access_token"]),json={"current_pin":cred["pin"],"new_pin":"112233","confirm_pin":"112233"})
        assert r.status_code==200,r.text;return r.json()["access_token"]
    TH,SH,PH=th(login("teacher",tc)),th(login("student",sc)),th(login("parent",pc))
    SHB,PHB=th(login("student",scb)),th(login("parent",pcb))
    rec("portal logins x5",True)
    # wrong pin / interchange / admin endpoints
    r=client.post("/api/v1/teacher/login",json={"username":tc["username"],"pin":"000000"})
    rec("teacher wrong pin 401",r.status_code==401,r.status_code)
    for name,headers,path in [("teacher->students",TH,"/api/v1/students"),("student->payments",SH,"/api/v1/payments"),
        ("parent->users",PH,"/api/v1/users"),("parent->office-chat",PH,"/api/v1/office-chat/threads"),
        ("teacher->office-chat",TH,"/api/v1/office-chat/threads"),("student->teacher/me",SH,"/api/v1/teacher/me"),
        ("teacher->parent/me",TH,"/api/v1/parent/me"),("parent->student/me",PH,"/api/v1/student/me"),
        ("admin->teacher/me",AH,"/api/v1/teacher/me"),("admin->parent/me",AH,"/api/v1/parent/me"),
        ("cashier->office-chat",CH,"/api/v1/office-chat/threads")]:
        r=client.get(path,headers=headers);rec(f"deny {name}",r.status_code in (401,403),r.status_code)
    # every GET portal endpoint
    gets=[("teacher",TH,["me","home","classes","timetable","homework","homework-submissions","exams/subjects","notices","leave","payslips","notifications"]),
          ("student",SH,["me","home","timetable","attendance","fees","results","homework","homework/submissions","notices","study-material","services","leave","notifications"]),
          ("parent",PH,["me","home","children","homework","homework/submissions","notices","leave","notifications","chat/threads"])]
    for kind,hd,paths in gets:
        for p in paths:
            r=client.get(f"/api/v1/{kind}/{p}",headers=hd);rec(f"GET {kind}/{p}",r.status_code==200,r.status_code)
    for p in [f"children/{a1.id}",f"children/{a1.id}/attendance",f"children/{a1.id}/results",f"children/{a1.id}/homework",f"children/{a1.id}/services"]:
        r=client.get(f"/api/v1/parent/{p}",headers=PH);rec(f"GET parent/{p}",r.status_code==200,r.status_code)
    for sid in (a2.id,b1.id,o1.id,bs.id):
        r=client.get(f"/api/v1/parent/children/{sid}",headers=PH);rec(f"parent other child {sid} 404",r.status_code==404,r.status_code)
    r=client.get("/api/v1/teacher/students",headers=TH,params={"class_name":cls,"section":"A"})
    rec("teacher students A only",r.status_code==200 and {x["student_id"] for x in r.json()}=={a1.id,a2.id},r.text[:200])
    r=client.get("/api/v1/teacher/students",headers=TH,params={"class_name":cls,"section":"B"})
    rec("teacher students B denied",r.status_code==403,r.status_code)
    r=client.get("/api/v1/teacher/students",headers=TH,params={"class_name":cls})
    rec("teacher students whole-class denied (sec teacher)",r.status_code==403,r.status_code)
    r=client.get("/api/v1/teacher/attendance",headers=TH,params={"class_name":cls,"section":"A","date":Y})
    rec("teacher attendance roster",r.status_code==200,r.status_code)
    r=client.get("/api/v1/teacher/exams/marks",headers=TH,params={"exam_subject_id":subj["Math"].id})
    rec("teacher marks sheet Math A",r.status_code==200 and {x["student_id"] for x in r.json()["students"]}=={a1.id,a2.id},r.text[:200])
    r=client.get("/api/v1/teacher/exams/marks",headers=TH,params={"exam_subject_id":subj["Science"].id})
    rec("teacher marks sheet Science denied",r.status_code==403,r.status_code)
    r=client.get("/api/v1/teacher/payslips",headers=TH)
    rec("teacher payslips finalized only",all(x["month"]!=11 for x in r.json()),r.text[:200])
    # notices visibility + expired read
    pn=client.get("/api/v1/parent/notices",headers=PH).json(); titles=[n["title"] for n in pn]
    rec("parent notices scope",f"SchoolNotice {S}" in titles and f"ClassNotice {S}" in titles and f"OtherNotice {S}" not in titles and f"Expired {S}" not in titles and f"Draft {S}" not in titles,titles)
    expired=db.query(Notice).filter(Notice.title==f"Expired {S}").first()
    r=client.post(f"/api/v1/parent/notices/{expired.id}/read",headers=PH)
    rec("expired notice read denied",r.status_code==404,r.status_code)
    draft=db.query(Notice).filter(Notice.title==f"Draft {S}").first()
    r=client.post(f"/api/v1/parent/notices/{draft.id}/read",headers=PH)
    rec("draft notice read denied",r.status_code==404,r.status_code)
    othern=db.query(Notice).filter(Notice.title==f"OtherNotice {S}").first()
    r=client.post(f"/api/v1/parent/notices/{othern.id}/read",headers=PH)
    rec("other-class notice read denied",r.status_code==404,r.status_code)
    schooln=[n for n in pn if n["title"]==f"SchoolNotice {S}"][0]
    r=client.post(f"/api/v1/parent/notices/{schooln['id']}/read",headers=PH);rec("notice read",r.status_code==200,r.status_code)
    r=client.post(f"/api/v1/student/notices/{schooln['id']}/read",headers=SH);rec("student notice read",r.status_code==200,r.status_code)
    r=client.post(f"/api/v1/teacher/notices/{schooln['id']}/read",headers=TH);rec("teacher notice read",r.status_code==200,r.status_code)
    r=client.get(f"/api/v1/office-chat/notices/{schooln['id']}/read-receipts",headers=AH)
    rec("read receipts 3 readers",r.status_code==200 and r.json()["read_count"]>=3,r.text[:250])
    r=client.get(f"/api/v1/office-chat/notices/{schooln['id']}/read-receipts",headers=ABH)
    rec("read receipts cross-school 404",r.status_code==404,r.status_code)
    # teacher notice section scope
    r=client.post("/api/v1/teacher/notices",headers=TH,json={"title":f"SecANotice {S}","body":"A only?","class_name":cls})
    rec("teacher creates class notice",r.status_code==201,r.status_code)
    titles_b=[n["title"] for n in client.get("/api/v1/parent/notices",headers=PHB).json()]
    rec("section-A teacher notice NOT visible to section B parent",f"SecANotice {S}" not in titles_b,titles_b)
    r=client.post("/api/v1/teacher/notices",headers=TH,json={"title":"x","body":"y","class_name":other})
    rec("teacher notice other class denied",r.status_code==403,r.status_code)
    r=client.post("/api/v1/teacher/notices",headers=TH,json={"title":"  ","body":"y","class_name":cls})
    rec("teacher notice blank title denied",r.status_code in (400,422),r.status_code)
    # homework subject scope + dates
    r=client.post("/api/v1/teacher/homework",headers=TH,json={"class_name":cls,"section":"A","subject":"Science","description":"sci","homework_date":Y})
    rec("teacher homework own section (class scope)",r.status_code==201,r.status_code)
    r=client.post("/api/v1/teacher/homework",headers=TH,json={"class_name":cls,"section":"A","subject":"Math","description":"bad date","homework_date":"garbage"})
    rec("teacher homework invalid date denied",r.status_code in (400,422),r.status_code)
    r=client.post("/api/v1/teacher/homework",headers=TH,json={"class_name":cls,"section":"A","subject":"Math","description":"due before","homework_date":Y,"due_date":"2020-01-01"})
    rec("teacher homework due<date denied",r.status_code in (400,422),r.status_code)
    r=client.post("/api/v1/teacher/homework",headers=TH,json={"class_name":cls,"section":"B","subject":"Math","description":"B","homework_date":Y})
    rec("teacher homework section B denied",r.status_code==403,r.status_code)
    r=client.post("/api/v1/teacher/homework",headers=TH,json={"class_name":cls,"section":"A","subject":"Math","title":"HW1","description":"do it","homework_date":Y})
    rec("teacher homework assign",r.status_code==201,r.text[:150]); hw=r.json()["id"]
    # whole-class homework by admin, B student submits, A teacher list leak?
    hw_whole=HomeworkEntry(school_id=1,class_name=cls,section=None,subject="Math",title=f"WholeHW {S}",description="all",homework_date=Y,is_published=True)
    db.add(hw_whole);db.commit();db.refresh(hw_whole)
    r=client.post("/api/v1/student/homework/submit",headers=SHB,json={"homework_entry_id":hw_whole.id,"submission_text":"B secret work"})
    rec("B student submits whole-class HW",r.status_code==201,r.status_code); sub_b=r.json().get("id")
    subs=client.get("/api/v1/teacher/homework-submissions",headers=TH).json()
    rec("A teacher submissions list excludes B student",sub_b not in [x["id"] for x in subs],[x["id"] for x in subs])
    r=client.post(f"/api/v1/teacher/homework-submissions/{sub_b}/evaluate",headers=TH,json={"status":"evaluated","marks_obtained":5,"total_marks":10})
    rec("A teacher evaluate B submission denied",r.status_code==403,r.status_code)
    # student submit/check flow + parent submit other child
    r=client.post("/api/v1/student/homework/submit",headers=SH,json={"homework_entry_id":hw,"submission_text":"my work"})
    rec("student submit",r.status_code==201,r.status_code); sub=r.json()["id"]
    r=client.post("/api/v1/parent/homework/submit",headers=PH,json={"homework_entry_id":hw,"student_id":a2.id,"submission_text":"no"})
    rec("parent submit other child denied",r.status_code in (403,404),r.status_code)
    r=client.post(f"/api/v1/teacher/homework-submissions/{sub}/evaluate",headers=TH,json={"status":"evaluated","marks_obtained":9,"total_marks":10,"remarks":"good"})
    rec("teacher evaluate",r.status_code==200,r.status_code)
    rows=client.get(f"/api/v1/parent/children/{a1.id}/homework",headers=PH).json()
    rec("parent sees checked HW",any(x["id"]==hw and x["submission_status"]=="evaluated" for x in rows),rows[:1])
    pn2=[n["title"] for n in client.get("/api/v1/parent/notifications",headers=PH).json()]
    rec("parent notified HW assigned+checked",any("Homework:" in t for t in pn2) and any("evaluated" in t.lower() or "checked" in t.lower() for t in pn2),pn2)
    # parent homework cross-school
    phw=client.get("/api/v1/parent/homework",headers=PH).json()
    rec("parent homework no cross-school",not any(x.get("title")==f"CrossSchoolHW {S}" for x in phw),[x.get("title") for x in phw])
    # attendance edge
    fut=(TODAY+timedelta(days=30)).isoformat()
    r=client.post("/api/v1/teacher/attendance",headers=TH,json={"class_name":cls,"section":"A","date":fut,"marks":[{"student_id":a1.id,"status":"Absent"}]})
    rec("teacher attendance future denied",r.status_code in (400,422),r.status_code)
    r=client.post("/api/v1/teacher/attendance",headers=TH,json={"class_name":cls,"section":"A","date":"garbage","marks":[{"student_id":a1.id,"status":"Absent"}]})
    rec("teacher attendance invalid date denied",r.status_code in (400,422),r.status_code)
    r=client.post("/api/v1/teacher/attendance",headers=TH,json={"class_name":cls,"section":"A","date":Y,"marks":[{"student_id":left.id,"status":"Absent"}]})
    rec("teacher attendance left student denied",r.status_code in (400,404,422),r.status_code)
    r=client.post("/api/v1/teacher/attendance",headers=TH,json={"class_name":cls,"section":"A","date":Y,"marks":[{"student_id":b1.id,"status":"Absent"}]})
    rec("teacher attendance B student denied",r.status_code in (403,404),r.status_code)
    absent_d=(TODAY-timedelta(days=2)).isoformat()
    r=client.post("/api/v1/teacher/attendance",headers=TH,json={"class_name":cls,"section":"A","date":absent_d,"marks":[{"student_id":a1.id,"status":"Absent"},{"student_id":a2.id,"status":"Present"}]})
    rec("teacher attendance absent",r.status_code==200,r.status_code)
    pn3=[n["title"] for n in client.get("/api/v1/parent/notifications",headers=PH).json()]
    rec("parent notified absent",any("absent" in t.lower() for t in pn3),pn3)
    att=client.get(f"/api/v1/parent/children/{a1.id}/attendance",headers=PH).json()
    rec("parent sees absent record",any(x["date"]==absent_d and x["status"]=="Absent" for x in att["records"]),att)
    # correction absent->present notify?
    client.post("/api/v1/teacher/attendance",headers=TH,json={"class_name":cls,"section":"A","date":absent_d,"marks":[{"student_id":a1.id,"status":"Present"}]})
    pn4=[n["title"] for n in client.get("/api/v1/parent/notifications",headers=PH).json()]
    rec("parent notified absence correction",any("present" in t.lower() or "corrected" in t.lower() for t in pn4),pn4)
    # marks edge
    for name,marks in [("non-numeric",[{"student_id":a1.id,"marks_obtained":"abc"}]),
                       ("bool",[{"student_id":a1.id,"marks_obtained":True}]),
                       ("over",[{"student_id":a1.id,"marks_obtained":101}]),
                       ("negative",[{"student_id":a1.id,"marks_obtained":-1}]),
                       ("left student",[{"student_id":left.id,"marks_obtained":50}]),
                       ("B student",[{"student_id":b1.id,"marks_obtained":50}]),
                       ("duplicate",[{"student_id":a1.id,"marks_obtained":10},{"student_id":a1.id,"marks_obtained":20}])]:
        try:
            r=client.post("/api/v1/teacher/exams/marks",headers=TH,json={"exam_subject_id":subj["Math"].id,"marks":marks})
            code=r.status_code
        except Exception as e:
            code=f"EXC {type(e).__name__}"
        rec(f"marks {name} denied 4xx",isinstance(code,int) and 400<=code<500,code)
    r=client.post("/api/v1/teacher/exams/marks",headers=TH,json={"exam_subject_id":subj["Math"].id,"marks":[{"student_id":a1.id,"marks_obtained":88}]})
    rec("marks save",r.status_code==200,r.status_code)
    pn5=[n["title"] for n in client.get("/api/v1/parent/notifications",headers=PH).json()]
    rec("parent notified result",any("Result available" in t for t in pn5),pn5)
    res=client.get(f"/api/v1/parent/children/{a1.id}/results",headers=PH).json()
    rec("parent sees result 88",res and res[0]["subjects"][0]["marks_obtained"]==88,res)
    # fees/payment flow
    head=FeeHead(school_id=1,name=f"Tuition {S}",fee_type="Recurring",default_amount=5000,is_active=True);db.add(head);db.commit();db.refresh(head)
    st=FeeStructure(school_id=1,class_name=cls,name=f"St {S}",effective_from="2026-01-01",is_active=True);db.add(st);db.commit();db.refresh(st)
    db.add(FeeStructureItem(school_id=1,fee_structure_id=st.id,fee_head_id=head.id,amount=5000));db.commit()
    r=client.post("/api/v1/fee-generation/generate",headers=AH,json={"billing_year":TODAY.year,"billing_month":TODAY.month,"class_name":cls})
    rec("fee generation",r.status_code in (200,201),r.text[:150])
    child=client.get(f"/api/v1/parent/children/{a1.id}",headers=PH).json()
    rec("parent sees voucher/balance",child["child"].get("balance",0)>=5000,child)
    pn6=[n["title"] for n in client.get("/api/v1/parent/notifications",headers=PH).json()]
    rec("parent notified voucher",any("voucher" in t.lower() for t in pn6),pn6)
    r=client.post("/api/v1/payments",headers=CH,json={"student_id":a1.id,"amount":5000,"payment_date":TODAY.isoformat(),"payment_method":"Cash"})
    rec("cashier payment",r.status_code==201,r.text[:200]); pay_id=r.json().get("id")
    pn7=[n["title"] for n in client.get("/api/v1/parent/notifications",headers=PH).json()]
    rec("parent notified payment",any(t=="Payment received" for t in pn7),pn7)
    child2=client.get(f"/api/v1/parent/children/{a1.id}",headers=PH).json()
    rec("parent balance drops",child2["child"].get("balance",99999)<child["child"].get("balance",0),child2["child"].get("balance"))
    # cancelled fee totals
    db.add(MonthlyFee(school_id=1,student_id=a1.id,billing_year=2098,billing_month=1,billing_period="Jan 2098",class_name=cls,total_due=7777,paid_amount=0,status="Cancelled"));db.commit()
    summ=[c for c in client.get("/api/v1/parent/children",headers=PH).json() if c["student_id"]==a1.id][0]
    rec("cancelled fee excluded from total_due",summ["total_due"]<7777,summ)
    sfees=client.get("/api/v1/student/fees",headers=SH).json()
    rec("student fees excludes cancelled voucher",not any(f["status"]=="Cancelled" for f in sfees["fees"]),sfees["fees"])
    # leave flow
    r=client.post("/api/v1/parent/leave",headers=PH,json={"student_id":a1.id,"start_date":Y,"end_date":Y,"reason":"Fever"})
    rec("parent leave apply",r.status_code==201,r.status_code); lid=r.json()["id"]
    r2=client.post("/api/v1/parent/leave",headers=PH,json={"student_id":a1.id,"start_date":Y,"end_date":Y,"reason":"again"})
    rec("duplicate overlapping leave denied",r2.status_code in (400,409,422),r2.status_code)
    r=client.post(f"/api/v1/leave-applications/{lid}/decision",headers=AH,json={"decision":"Approved"})
    rec("admin approve leave",r.status_code==200,r.text[:150])
    recd=db.query(AttendanceRecord).filter(AttendanceRecord.student_id==a1.id,AttendanceRecord.attendance_date==Y).first()
    rec("leave->attendance Leave",recd is not None and recd.status=="Leave",recd.status if recd else None)
    pn8=[n["title"] for n in client.get("/api/v1/parent/notifications",headers=PH).json()]
    rec("parent notified leave approved",any("Leave approved" in t for t in pn8),pn8)
    r=client.post(f"/api/v1/parent/leave/{lid}/cancel",headers=PH)
    rec("cancel approved leave denied",r.status_code==409,r.status_code)
    r=client.post("/api/v1/parent/leave",headers=PH,json={"student_id":a2.id,"start_date":Y,"end_date":Y,"reason":"no"})
    rec("leave other child denied",r.status_code==404,r.status_code)
    tl=client.get("/api/v1/teacher/leave",headers=TH).json()
    rec("teacher sees own-class leave only",any(x["id"]==lid for x in tl) and all(x["section"]=="A" for x in tl),tl[:2])
    # chat flow
    r=client.post("/api/v1/parent/chat/messages",headers=PH,json={"body":"   ","student_id":a1.id})
    rec("chat whitespace denied",r.status_code in (400,422),r.status_code)
    r=client.post("/api/v1/parent/chat/messages",headers=PH,json={"body":"Fee question","student_id":a1.id})
    rec("parent chat send",r.status_code==201,r.status_code); tid=r.json()["thread"]["id"]
    r=client.post("/api/v1/parent/chat/messages",headers=PH,json={"body":"x","student_id":a2.id})
    rec("chat other child denied",r.status_code==404,r.status_code)
    threads=client.get("/api/v1/office-chat/threads",headers=AH).json()
    rec("office sees thread unread",any(t["id"]==tid and t["unread_count"]==1 for t in threads),threads[:1])
    r=client.get(f"/api/v1/office-chat/threads/{tid}/messages",headers=ABH)
    rec("office chat cross-school 404",r.status_code==404,r.status_code)
    msgs=client.get(f"/api/v1/office-chat/threads/{tid}/messages",headers=AH).json()
    rec("office read receipt",msgs and msgs[0]["read_at"],msgs)
    r=client.post(f"/api/v1/office-chat/threads/{tid}/messages",headers=AH,json={"body":"Answer"})
    rec("office reply",r.status_code==201,r.status_code)
    msgs=client.get(f"/api/v1/parent/chat/threads/{tid}/messages",headers=PH).json()
    rec("parent sees reply + receipt",msgs[-1]["sender_type"]=="staff" and msgs[-1]["read_at"],msgs[-1])
    r=client.get(f"/api/v1/parent/chat/threads/{tid}/messages",headers=PHB)
    rec("other parent thread 404",r.status_code==404,r.status_code)
    r=client.post(f"/api/v1/office-chat/threads/{tid}/close",headers=AH)
    rec("office close thread",r.status_code==200 and r.json()["status"]=="closed",r.text[:120])
    r=client.post(f"/api/v1/office-chat/threads/{tid}/messages",headers=AH,json={"body":"reopen?"})
    rec("office reply to closed denied or stays closed",r.status_code in (400,409) or r.json()["thread"]["status"]=="closed",r.text[:150])
    # notifications read other recipient
    notifs=client.get("/api/v1/parent/notifications",headers=PH).json()
    if notifs:
        r=client.post(f"/api/v1/parent/notifications/{notifs[0]['id']}/read",headers=PHB)
        rec("other parent notification read denied",r.status_code==404,r.status_code)
        r=client.post(f"/api/v1/parent/notifications/{notifs[0]['id']}/read",headers=PH)
        rec("notification read own",r.status_code==200,r.status_code)
    # admission chain
    acls=f"Adm{S}"
    st2=FeeStructure(school_id=1,class_name=acls,name=f"AdmSt {S}",effective_from="2026-01-01",is_active=True);db.add(st2);db.commit();db.refresh(st2)
    db.add(FeeStructureItem(school_id=1,fee_structure_id=st2.id,fee_head_id=head.id,amount=4000));db.commit()
    app=AdmissionApplication(school_id=1,reference_code=f"ADM-{S}",child_first_name="New",child_last_name="Kid",class_applying_for=acls,guardian_name="G",guardian_phone="03002220001",status="Approved")
    db.add(app);db.commit();db.refresh(app)
    r=client.post(f"/api/v1/admissions/{app.id}/convert",headers=AH,json={"section":"A","admission_date":TODAY.isoformat()})
    rec("admission convert",r.status_code==200,r.text[:250]); body=r.json()
    rec("admission credentials+voucher",body.get("credentials",{}).get("parent",{}).get("pin") and body.get("first_voucher",{}).get("total_due")==4000,body.get("first_voucher"))
    if body.get("credentials",{}).get("parent",{}).get("pin"):
        r=client.post("/api/v1/parent/login",json={"phone":"03002220001","pin":body["credentials"]["parent"]["pin"]})
        rec("admission parent login",r.status_code==200,r.status_code)
    # same-name second admission welcome notice
    app2=AdmissionApplication(school_id=1,reference_code=f"ADM2-{S}",child_first_name="New",child_last_name="Kid",class_applying_for=other,guardian_name="G2",guardian_phone="03002220002",status="Approved")
    db.add(app2);db.commit();db.refresh(app2)
    r=client.post(f"/api/v1/admissions/{app2.id}/convert",headers=AH,json={"section":"A","admission_date":TODAY.isoformat()})
    rec("admission2 convert",r.status_code==200,r.text[:200])
    if r.status_code==200:
        wn=db.query(Notice).filter(Notice.id==r.json().get("welcome_notice_id")).first()
        rec("welcome notice for 2nd same-name in own class",wn is not None and wn.class_name==other,(wn.title,wn.class_name) if wn else None)
        rec("admission no fee structure explicit",r.json().get("first_voucher",{}).get("status")=="pending_fee_structure",r.json().get("first_voucher"))
    fails=[x for x in R if not x[1]]
    print(f"\nRECHECK-A {len(R)-len(fails)}/{len(R)} pass; fails={len(fails)}")
    assert not fails, fails
