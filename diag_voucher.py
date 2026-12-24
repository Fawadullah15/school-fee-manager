"""
Quick diagnostic: start engine, bootstrap admin, create student, call voucher/generate, print full error.
"""
import os, sys, time, socket, subprocess, urllib.request, urllib.error, json
from pathlib import Path

WORKSPACE = Path(r"e:\Antigravity IDE\Antigravity IDE")
ENGINE = WORKSPACE / "desktop app" / "dist" / "engine.exe"
DATA_DIR = WORKSPACE / "School Software Test Sandbox" / "App Data Store"
DATA_DIR.mkdir(parents=True, exist_ok=True)

PYTEMP = WORKSPACE / "pyinstaller_temp"
PYTEMP.mkdir(parents=True, exist_ok=True)

env = os.environ.copy()
env["SFM_DATA_DIR"] = str(DATA_DIR)
env["SFM_TEST_MODE"] = "1"
env["TEMP"] = str(PYTEMP)
env["TMP"] = str(PYTEMP)

def find_free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]

def wait(port, timeout=35):
    t = time.time()
    while time.time()-t < timeout:
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2) as r:
                if r.status == 200: return True
        except: time.sleep(0.4)
    return False

port = find_free_port()
print(f"Starting engine on port {port}...")
proc = subprocess.Popen([str(ENGINE), "--host", "127.0.0.1", "--port", str(port)], env=env)

if not wait(port):
    print("ENGINE DID NOT START")
    proc.kill()
    sys.exit(1)

print("Engine is up. Bootstrapping admin...")
H = {"Content-Type": "application/json"}

def post(url, data, headers=H):
    req = urllib.request.Request(url, data=json.dumps(data).encode(), headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", errors="replace")
        print(f"HTTP ERROR {e.code}: {body}")
        return e.code, {}

BASE = f"http://127.0.0.1:{port}/api/v1"

# Bootstrap admin
status, tok = post(f"{BASE}/auth/bootstrap-admin", {"name": "Admin", "username": "admin", "pin": "1234", "confirm_pin": "1234"})
print(f"Bootstrap: {status}, token present: {'access_token' in tok}")
token = tok.get("access_token", "")
AH = {"Content-Type": "application/json", "Authorization": f"Bearer {token}"}

# Create class
status, cls = post(f"{BASE}/academic/classes", {"name": "Class 5", "display_order": 5, "is_active": True}, AH)
print(f"Class created: {status}, id={cls.get('id')}")
class_id = cls.get("id")

# Create section
status, sec = post(f"{BASE}/academic/classes/{class_id}/sections", {"name": "A"}, AH)
print(f"Section created: {status}")

# Create student
status, stu = post(f"{BASE}/students", {
    "student_id": "STU-DIAG-001", "first_name": "Test", "last_name": "Student",
    "father_name": "Father", "guardian_phone": "03001234567",
    "class_name": "Class 5", "section": "A", "monthly_fee": 5000.0,
    "status": "Active", "admission_date": "2026-01-01"
}, AH)
print(f"Student created: {status}, id={stu.get('id')}")
stu_id = stu.get("id")

# Test voucher generate
import datetime
billing_month = datetime.datetime.now().strftime("%B %Y")
print(f"\nTesting POST /api/v1/vouchers/generate with student_id={stu_id}, billing_month={billing_month}")
status, pdf_res = post(f"{BASE}/vouchers/generate", {"student_id": stu_id, "billing_month": billing_month}, AH)
print(f"Voucher response status: {status}")
print(f"Voucher response: {json.dumps(pdf_res, indent=2)}")

proc.kill()
print("\nDone.")
