"""Minimal menu: optional modules hidden by default, toggle restores."""
import sys
import uuid
from pathlib import Path

root_dir = Path(__file__).resolve().parent.parent.parent
if str(root_dir) not in sys.path:
    sys.path.insert(0, str(root_dir))

from backend.app.core.security import create_access_token, hash_pin
from backend.app.models.school import School
from backend.app.models.user import User
from backend.app.services import phase7b_service as svc

SUFFIX = uuid.uuid4().hex[:8]
HIDDEN = ["library", "inventory", "store", "hostel", "behaviour",
          "online_exams"]


def _world(db):
    sfx = uuid.uuid4().hex[:8]
    school = School(name=f"Minimal {sfx}", slug=f"minimal-{sfx}")
    db.add(school); db.commit(); db.refresh(school)
    admin = User(name="Admin", username=f"min_admin_{sfx}",
                 pin_hash=hash_pin("123456"), role="Administrator",
                 is_active=True, school_id=school.id)
    db.add(admin); db.commit(); db.refresh(admin)
    headers = {"Authorization": "Bearer " + create_access_token({
        "sub": admin.username, "uid": admin.id, "role": admin.role,
        "school_id": school.id, "typ": "staff"})}
    return school, headers


def test_hidden_by_default_and_toggle_on_off(client, db):
    school, h = _world(db)
    state = svc.get_modules(db, school.id)
    for key in HIDDEN:
        assert state[key] is False, key
    assert state["attendance"] is True and state["exams"] is True

    # API blocked while off, works after turning on, blocked again off.
    assert client.get("/api/v1/hostel/dorms", headers=h).status_code == 403
    assert client.get("/api/v1/library/books", headers=h).status_code == 403
    on = client.put("/api/v1/customization/modules", headers=h,
                    json={"modules": {"hostel": True, "library": True}})
    assert on.status_code == 200, on.text
    assert on.json()["modules"]["hostel"] is True
    assert client.get("/api/v1/hostel/dorms", headers=h).status_code == 200
    off = client.put("/api/v1/customization/modules", headers=h,
                     json={"modules": {"hostel": False}})
    assert off.json()["modules"]["hostel"] is False
    assert client.get("/api/v1/hostel/dorms", headers=h).status_code == 403
    # Explicit choice preserved; untouched hidden modules stay off.
    state = svc.get_modules(db, school.id)
    assert state["library"] is True and state["store"] is False


def test_portal_modules_endpoint(client, db):
    school, _h = _world(db)
    token = create_access_token({
        "sub": "teacher1", "school_id": school.id, "typ": "teacher"})
    r = client.get("/api/v1/customization/modules/portal",
                   headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    assert r.json()["modules"]["online_exams"] is False
    assert client.get(
        "/api/v1/customization/modules/portal").status_code == 401
