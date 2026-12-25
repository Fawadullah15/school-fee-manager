"""Phase 6C: library + inventory endpoints (schemas inline, new-file only).

Integration (coordinator, shared files): register models in db/base.py,
add migration for the 7 tables, mount in api.py:
    api_router.include_router(phase6c.library_router, prefix="/library", tags=["Library (Phase 6C)"])
    api_router.include_router(phase6c.inventory_router, prefix="/inventory", tags=["Inventory (Phase 6C)"])
Auth follows existing patterns: reads = active user, writes =
cashier-or-admin, deletes = admin. Every query is explicitly scoped to
the active school (active_tenant or the user's school_id) in addition to
the session tenancy filter.
"""
from datetime import date, timedelta
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.core.auth_deps import (get_current_active_user, require_admin,
                                        require_cashier_or_admin)
from backend.app.db.session import get_db
from backend.app.db.tenancy import active_tenant
from backend.app.models.phase6c import (InventoryCategory, InventoryItem,
                                        InventoryMovement, InventorySupplier,
                                        LibraryBook, LibraryIssue, LibraryMember)
from backend.app.models.user import User

library_router = APIRouter()
inventory_router = APIRouter()

DEFAULT_FINE_PER_DAY = 10.0
DEFAULT_LOAN_DAYS = 14
DATE_PATTERN = r"^\d{4}-\d{2}-\d{2}$"


def _school(db, user):
    return active_tenant(db) or getattr(user, "school_id", None) or 1


def _parse(d, field="date"):
    try:
        return date.fromisoformat(d)
    except Exception:
        raise HTTPException(422, f"Invalid {field}: {d!r} (expected YYYY-MM-DD)")


def _get(db, model, row_id, school, label):
    row = db.query(model).filter(model.id == row_id,
                                 model.school_id == school).first()
    if not row:
        raise HTTPException(404, f"{label} not found")
    return row


# ---------------- schemas ----------------
class BookIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=300)
    author: Optional[str] = Field(None, max_length=200)
    isbn: Optional[str] = Field(None, max_length=32)
    category: Optional[str] = Field(None, max_length=100)
    publisher: Optional[str] = Field(None, max_length=200)
    shelf_location: Optional[str] = Field(None, max_length=100)
    total_copies: int = Field(1, ge=1, le=100000)
    is_active: bool = True


class BookUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=300)
    author: Optional[str] = None
    isbn: Optional[str] = None
    category: Optional[str] = None
    publisher: Optional[str] = None
    shelf_location: Optional[str] = None
    total_copies: Optional[int] = Field(None, ge=1)
    is_active: Optional[bool] = None


class MemberIn(BaseModel):
    member_type: str = Field(..., pattern="^(student|staff)$")
    name: str = Field(..., min_length=1, max_length=200)
    student_id: Optional[int] = None
    staff_ref: Optional[str] = Field(None, max_length=100)
    class_name: Optional[str] = Field(None, max_length=50)
    phone: Optional[str] = Field(None, max_length=30)
    is_active: bool = True


class MemberUpdate(BaseModel):
    member_type: Optional[str] = Field(None, pattern="^(student|staff)$")
    name: Optional[str] = Field(None, min_length=1)
    student_id: Optional[int] = None
    staff_ref: Optional[str] = None
    class_name: Optional[str] = None
    phone: Optional[str] = None
    is_active: Optional[bool] = None


class IssueIn(BaseModel):
    book_id: int
    member_id: int
    issue_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    due_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    loan_days: int = Field(DEFAULT_LOAN_DAYS, ge=1, le=365)
    fine_per_day: float = Field(DEFAULT_FINE_PER_DAY, ge=0)
    notes: Optional[str] = None


class ReturnIn(BaseModel):
    return_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    # Per-day fine rate setting: payload overrides the rate stored at issue.
    fine_per_day: Optional[float] = Field(None, ge=0)
    fine_paid: bool = False
    notes: Optional[str] = None


class CategoryIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    description: Optional[str] = None
    is_active: bool = True


class SupplierIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    phone: Optional[str] = None
    email: Optional[str] = None
    address: Optional[str] = None
    is_active: bool = True


class ItemIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    sku: Optional[str] = Field(None, max_length=64)
    category_id: Optional[int] = None
    supplier_id: Optional[int] = None
    unit: str = Field("pcs", max_length=30)
    unit_price: float = Field(0, ge=0)
    sale_price: float = Field(0, ge=0)
    opening_stock: int = Field(0, ge=0)
    reorder_level: int = Field(5, ge=0)
    is_active: bool = True


class ItemUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1)
    sku: Optional[str] = None
    category_id: Optional[int] = None
    supplier_id: Optional[int] = None
    unit: Optional[str] = None
    unit_price: Optional[float] = Field(None, ge=0)
    sale_price: Optional[float] = Field(None, ge=0)
    reorder_level: Optional[int] = Field(None, ge=0)
    is_active: Optional[bool] = None


class MovementIn(BaseModel):
    movement_type: str = Field(..., pattern="^(receive|issue|sell)$")
    quantity: int = Field(..., gt=0)
    unit_price: Optional[float] = Field(None, ge=0)
    movement_date: Optional[str] = Field(None, pattern=DATE_PATTERN)
    reference: Optional[str] = Field(None, max_length=200)
    notes: Optional[str] = None


# ---------------- serializers ----------------
def _issued_count(db, book_id, school):
    return db.query(func.count(LibraryIssue.id)).filter(
        LibraryIssue.book_id == book_id, LibraryIssue.school_id == school,
        LibraryIssue.status == "Issued").scalar() or 0


def _book_out(db, b, school, issued=None):
    if issued is None:
        issued = _issued_count(db, b.id, school)
    return {"id": b.id, "title": b.title, "author": b.author, "isbn": b.isbn,
            "category": b.category, "publisher": b.publisher,
            "shelf_location": b.shelf_location, "total_copies": b.total_copies,
            "issued_copies": issued,
            "available_copies": max(0, b.total_copies - issued),
            "is_active": b.is_active, "school_id": b.school_id}


def _member_out(m):
    return {"id": m.id, "member_type": m.member_type, "name": m.name,
            "student_id": m.student_id, "staff_ref": m.staff_ref,
            "class_name": m.class_name, "phone": m.phone,
            "is_active": m.is_active, "school_id": m.school_id}


def _issue_out(db, i, school, as_of=None, book=None, member=None):
    if book is None:
        book = db.query(LibraryBook).filter(LibraryBook.id == i.book_id,
                                            LibraryBook.school_id == school).first()
    if member is None:
        member = db.query(LibraryMember).filter(LibraryMember.id == i.member_id,
                                                LibraryMember.school_id == school).first()
    today = as_of or date.today()
    overdue = 0
    if i.status == "Issued":
        overdue = max(0, (today - _parse(i.due_date, "due_date")).days)
    return {"id": i.id, "book_id": i.book_id,
            "book_title": book.title if book else None,
            "member_id": i.member_id,
            "member_name": member.name if member else None,
            "member_type": member.member_type if member else None,
            "issue_date": i.issue_date, "due_date": i.due_date,
            "return_date": i.return_date, "status": i.status,
            "is_overdue": i.status == "Issued" and overdue > 0,
            "overdue_days": i.overdue_days if i.status == "Returned" else overdue,
            "fine_per_day": i.fine_per_day,
            "fine_amount": i.fine_amount if i.status == "Returned"
                           else round(overdue * i.fine_per_day, 2),
            "fine_paid": i.fine_paid, "notes": i.notes,
            "school_id": i.school_id}


def _cat_out(c):
    return {"id": c.id, "name": c.name, "description": c.description,
            "is_active": c.is_active, "school_id": c.school_id}


def _sup_out(s):
    return {"id": s.id, "name": s.name, "phone": s.phone, "email": s.email,
            "address": s.address, "is_active": s.is_active, "school_id": s.school_id}


def _item_out(db, it, school, cat=None, sup=None, _bulk=False):
    if not _bulk:
        cat = db.query(InventoryCategory).filter(
            InventoryCategory.id == it.category_id,
            InventoryCategory.school_id == school).first() if it.category_id else None
        sup = db.query(InventorySupplier).filter(
            InventorySupplier.id == it.supplier_id,
            InventorySupplier.school_id == school).first() if it.supplier_id else None
    return {"id": it.id, "name": it.name, "sku": it.sku,
            "category_id": it.category_id,
            "category_name": cat.name if cat else None,
            "supplier_id": it.supplier_id,
            "supplier_name": sup.name if sup else None,
            "unit": it.unit, "unit_price": it.unit_price,
            "sale_price": it.sale_price, "stock_quantity": it.stock_quantity,
            "reorder_level": it.reorder_level,
            "is_low_stock": it.stock_quantity <= it.reorder_level,
            "stock_value": round(it.stock_quantity * it.unit_price, 2),
            "is_active": it.is_active, "school_id": it.school_id}


def _mov_out(db, m, school, item=None, _bulk=False):
    if not _bulk:
        item = db.query(InventoryItem).filter(InventoryItem.id == m.item_id,
                                              InventoryItem.school_id == school).first()
    return {"id": m.id, "item_id": m.item_id,
            "item_name": item.name if item else None,
            "movement_type": m.movement_type, "quantity": m.quantity,
            "unit_price": m.unit_price, "total_amount": m.total_amount,
            "resulting_stock": m.resulting_stock,
            "movement_date": m.movement_date, "reference": m.reference,
            "notes": m.notes, "school_id": m.school_id}


# --- bulk list serializers: constant query count regardless of rows ---
def _books_out(db, books, school):
    counts = {}
    if books:
        counts = dict(db.query(LibraryIssue.book_id, func.count(LibraryIssue.id))
                      .filter(LibraryIssue.school_id == school,
                              LibraryIssue.status == "Issued",
                              LibraryIssue.book_id.in_([b.id for b in books]))
                      .group_by(LibraryIssue.book_id).all())
    return [_book_out(db, b, school, issued=counts.get(b.id, 0)) for b in books]


def _issues_out(db, rows, school, as_of=None):
    books, members = {}, {}
    if rows:
        books = {b.id: b for b in db.query(LibraryBook).filter(
            LibraryBook.school_id == school,
            LibraryBook.id.in_({r.book_id for r in rows})).all()}
        members = {m.id: m for m in db.query(LibraryMember).filter(
            LibraryMember.school_id == school,
            LibraryMember.id.in_({r.member_id for r in rows})).all()}
    return [_issue_out(db, r, school, as_of=as_of,
                       book=books.get(r.book_id),
                       member=members.get(r.member_id)) for r in rows]


def _items_out(db, items, school):
    cats, sups = {}, {}
    if items:
        cat_ids = {i.category_id for i in items if i.category_id}
        sup_ids = {i.supplier_id for i in items if i.supplier_id}
        if cat_ids:
            cats = {c.id: c for c in db.query(InventoryCategory).filter(
                InventoryCategory.school_id == school,
                InventoryCategory.id.in_(cat_ids)).all()}
        if sup_ids:
            sups = {x.id: x for x in db.query(InventorySupplier).filter(
                InventorySupplier.school_id == school,
                InventorySupplier.id.in_(sup_ids)).all()}
    return [_item_out(db, i, school, cat=cats.get(i.category_id),
                      sup=sups.get(i.supplier_id), _bulk=True) for i in items]


def _movs_out(db, rows, school):
    items = {}
    if rows:
        items = {i.id: i for i in db.query(InventoryItem).filter(
            InventoryItem.school_id == school,
            InventoryItem.id.in_({r.item_id for r in rows})).all()}
    return [_mov_out(db, m, school, item=items.get(m.item_id), _bulk=True)
            for m in rows]


def _apply(row, payload, exclude=()):
    for k, v in payload.model_dump(exclude_unset=True).items():
        if k not in exclude:
            setattr(row, k, v)


# ---------------- library: books ----------------
@library_router.post("/books", status_code=status.HTTP_201_CREATED)
def create_book(payload: BookIn, staff: User = Depends(require_cashier_or_admin),
                db: Session = Depends(get_db)):
    school = _school(db, staff)
    book = LibraryBook(school_id=school, **payload.model_dump())
    db.add(book); db.commit(); db.refresh(book)
    return _book_out(db, book, school)


@library_router.get("/books")
def list_books(search: Optional[str] = None, category: Optional[str] = None,
               available_only: bool = False,
               limit: int = Query(500, ge=1, le=500),
               offset: int = Query(0, ge=0),
               staff: User = Depends(get_current_active_user),
               db: Session = Depends(get_db)):
    school = _school(db, staff)
    q = db.query(LibraryBook).filter(LibraryBook.school_id == school)
    if category:
        q = q.filter(LibraryBook.category == category)
    if search:
        like = f"%{search}%"
        q = q.filter(LibraryBook.title.ilike(like) | LibraryBook.author.ilike(like)
                     | LibraryBook.isbn.ilike(like))
    if available_only:
        issued_sq = (db.query(LibraryIssue.book_id,
                              func.count(LibraryIssue.id).label("n"))
                     .filter(LibraryIssue.school_id == school,
                             LibraryIssue.status == "Issued")
                     .group_by(LibraryIssue.book_id).subquery())
        q = (q.outerjoin(issued_sq, issued_sq.c.book_id == LibraryBook.id)
             .filter(LibraryBook.total_copies
                     > func.coalesce(issued_sq.c.n, 0)))
    books = q.order_by(LibraryBook.title).offset(offset).limit(limit).all()
    return _books_out(db, books, school)


@library_router.get("/books/{book_id}")
def get_book(book_id: int, staff: User = Depends(get_current_active_user),
             db: Session = Depends(get_db)):
    school = _school(db, staff)
    return _book_out(db, _get(db, LibraryBook, book_id, school, "Book"), school)


@library_router.get("/books/{book_id}/availability")
def book_availability(book_id: int, staff: User = Depends(get_current_active_user),
                      db: Session = Depends(get_db)):
    school = _school(db, staff)
    b = _book_out(db, _get(db, LibraryBook, book_id, school, "Book"), school)
    return {"book_id": b["id"], "title": b["title"],
            "total_copies": b["total_copies"], "issued_copies": b["issued_copies"],
            "available_copies": b["available_copies"],
            "is_available": b["available_copies"] > 0}


@library_router.put("/books/{book_id}")
def update_book(book_id: int, payload: BookUpdate,
                staff: User = Depends(require_cashier_or_admin),
                db: Session = Depends(get_db)):
    school = _school(db, staff)
    book = _get(db, LibraryBook, book_id, school, "Book")
    if payload.total_copies is not None:
        issued = _issued_count(db, book.id, school)
        if payload.total_copies < issued:
            raise HTTPException(409, f"Cannot set total copies below the {issued} currently issued.")
    _apply(book, payload); db.commit(); db.refresh(book)
    return _book_out(db, book, school)


@library_router.delete("/books/{book_id}")
def delete_book(book_id: int, staff: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    school = _school(db, staff)
    book = _get(db, LibraryBook, book_id, school, "Book")
    if _issued_count(db, book.id, school):
        raise HTTPException(409, "Book has copies currently issued; return them before deleting.")
    db.delete(book); db.commit()
    return {"deleted": True, "id": book_id}


# ---------------- library: members ----------------
@library_router.post("/members", status_code=status.HTTP_201_CREATED)
def create_member(payload: MemberIn, staff: User = Depends(require_cashier_or_admin),
                  db: Session = Depends(get_db)):
    school = _school(db, staff)
    member = LibraryMember(school_id=school, **payload.model_dump())
    db.add(member); db.commit(); db.refresh(member)
    return _member_out(member)


@library_router.get("/members")
def list_members(member_type: Optional[str] = None, search: Optional[str] = None,
                 limit: int = Query(500, ge=1, le=500),
                 offset: int = Query(0, ge=0),
                 staff: User = Depends(get_current_active_user),
                 db: Session = Depends(get_db)):
    school = _school(db, staff)
    q = db.query(LibraryMember).filter(LibraryMember.school_id == school)
    if member_type:
        q = q.filter(LibraryMember.member_type == member_type)
    if search:
        q = q.filter(LibraryMember.name.ilike(f"%{search}%"))
    return [_member_out(m) for m in
            q.order_by(LibraryMember.name).offset(offset).limit(limit)]


@library_router.put("/members/{member_id}")
def update_member(member_id: int, payload: MemberUpdate,
                  staff: User = Depends(require_cashier_or_admin),
                  db: Session = Depends(get_db)):
    school = _school(db, staff)
    member = _get(db, LibraryMember, member_id, school, "Library member")
    _apply(member, payload); db.commit(); db.refresh(member)
    return _member_out(member)


@library_router.delete("/members/{member_id}")
def delete_member(member_id: int, staff: User = Depends(require_admin),
                  db: Session = Depends(get_db)):
    school = _school(db, staff)
    member = _get(db, LibraryMember, member_id, school, "Library member")
    active = db.query(func.count(LibraryIssue.id)).filter(
        LibraryIssue.member_id == member.id, LibraryIssue.school_id == school,
        LibraryIssue.status == "Issued").scalar()
    if active:
        raise HTTPException(409, "Member has books currently issued; return them before deleting.")
    db.delete(member); db.commit()
    return {"deleted": True, "id": member_id}


# ---------------- library: issue / return ----------------
@library_router.post("/issues", status_code=status.HTTP_201_CREATED)
def issue_book(payload: IssueIn, staff: User = Depends(require_cashier_or_admin),
               db: Session = Depends(get_db)):
    school = _school(db, staff)
    book = _get(db, LibraryBook, payload.book_id, school, "Book")
    member = _get(db, LibraryMember, payload.member_id, school, "Library member")
    if not book.is_active:
        raise HTTPException(409, "Book is inactive and cannot be issued.")
    if not member.is_active:
        raise HTTPException(409, "Library member is inactive.")
    issued = _issued_count(db, book.id, school)
    if issued >= book.total_copies:
        raise HTTPException(409, "No copies available: all copies of this book are issued.")
    duplicate = db.query(LibraryIssue).filter(
        LibraryIssue.book_id == book.id, LibraryIssue.member_id == member.id,
        LibraryIssue.school_id == school, LibraryIssue.status == "Issued").first()
    if duplicate:
        raise HTTPException(409, "This member already has this book issued.")
    issue_date = _parse(payload.issue_date, "issue_date") if payload.issue_date else date.today()
    due = _parse(payload.due_date, "due_date") if payload.due_date \
        else issue_date + timedelta(days=payload.loan_days)
    if due < issue_date:
        raise HTTPException(422, "Due date cannot be before the issue date.")
    row = LibraryIssue(school_id=school, book_id=book.id, member_id=member.id,
                       issue_date=issue_date.isoformat(), due_date=due.isoformat(),
                       status="Issued", fine_per_day=payload.fine_per_day,
                       notes=payload.notes, issued_by_user_id=staff.id)
    db.add(row); db.commit(); db.refresh(row)
    return _issue_out(db, row, school)


@library_router.post("/issues/{issue_id}/return")
def return_book(issue_id: int, payload: ReturnIn,
                staff: User = Depends(require_cashier_or_admin),
                db: Session = Depends(get_db)):
    school = _school(db, staff)
    row = _get(db, LibraryIssue, issue_id, school, "Library issue")
    if row.status == "Returned":
        raise HTTPException(409, "This book has already been returned.")
    ret = _parse(payload.return_date, "return_date") if payload.return_date else date.today()
    if ret < _parse(row.issue_date, "issue_date"):
        raise HTTPException(422, "Return date cannot be before the issue date.")
    rate = payload.fine_per_day if payload.fine_per_day is not None else row.fine_per_day
    overdue = max(0, (ret - _parse(row.due_date, "due_date")).days)
    row.return_date = ret.isoformat()
    row.status = "Returned"
    row.fine_per_day = rate
    row.overdue_days = overdue
    row.fine_amount = round(overdue * rate, 2)
    row.fine_paid = payload.fine_paid or row.fine_amount == 0
    if payload.notes:
        row.notes = payload.notes
    db.commit(); db.refresh(row)
    return _issue_out(db, row, school)


@library_router.get("/issues")
def list_issues(status_filter: Optional[str] = Query(None, alias="status"),
                member_id: Optional[int] = None, book_id: Optional[int] = None,
                limit: int = Query(500, ge=1, le=500),
                offset: int = Query(0, ge=0),
                staff: User = Depends(get_current_active_user),
                db: Session = Depends(get_db)):
    school = _school(db, staff)
    q = db.query(LibraryIssue).filter(LibraryIssue.school_id == school)
    if status_filter:
        q = q.filter(LibraryIssue.status == status_filter)
    if member_id:
        q = q.filter(LibraryIssue.member_id == member_id)
    if book_id:
        q = q.filter(LibraryIssue.book_id == book_id)
    rows = q.order_by(LibraryIssue.due_date).offset(offset).limit(limit).all()
    return _issues_out(db, rows, school)


@library_router.get("/issues/issued")
def all_issued(staff: User = Depends(get_current_active_user),
               db: Session = Depends(get_db)):
    """All books currently out."""
    return list_issues(status_filter="Issued", member_id=None, book_id=None,
                       limit=500, offset=0, staff=staff, db=db)


@library_router.get("/issues/overdue")
def overdue_issues(as_of: Optional[str] = Query(None, pattern=DATE_PATTERN),
                   limit: int = Query(500, ge=1, le=500),
                   offset: int = Query(0, ge=0),
                   staff: User = Depends(get_current_active_user),
                   db: Session = Depends(get_db)):
    school = _school(db, staff)
    today = _parse(as_of, "as_of") if as_of else date.today()
    rows = db.query(LibraryIssue).filter(
        LibraryIssue.school_id == school, LibraryIssue.status == "Issued",
        LibraryIssue.due_date < today.isoformat()
    ).order_by(LibraryIssue.due_date).offset(offset).limit(limit).all()
    return _issues_out(db, rows, school, as_of=today)


@library_router.get("/summary")
def library_summary(staff: User = Depends(get_current_active_user),
                    db: Session = Depends(get_db)):
    school = _school(db, staff)
    total_titles, total_copies = db.query(
        func.count(LibraryBook.id),
        func.coalesce(func.sum(LibraryBook.total_copies), 0)).filter(
        LibraryBook.school_id == school).one()
    issued = _issued_count_all(db, school)
    overdue = db.query(func.count(LibraryIssue.id)).filter(
        LibraryIssue.school_id == school, LibraryIssue.status == "Issued",
        LibraryIssue.due_date < date.today().isoformat()).scalar() or 0
    fines = db.query(func.coalesce(func.sum(LibraryIssue.fine_amount), 0)).filter(
        LibraryIssue.school_id == school, LibraryIssue.status == "Returned",
        LibraryIssue.fine_paid == False).scalar()  # noqa: E712
    return {"total_titles": int(total_titles or 0),
            "total_copies": int(total_copies or 0),
            "issued_copies": issued,
            "available_copies": max(0, int(total_copies or 0) - issued),
            "members": db.query(func.count(LibraryMember.id)).filter(
                LibraryMember.school_id == school).scalar() or 0,
            "overdue_count": overdue, "unpaid_fines": round(float(fines or 0), 2),
            "default_fine_per_day": DEFAULT_FINE_PER_DAY,
            "default_loan_days": DEFAULT_LOAN_DAYS}


def _issued_count_all(db, school):
    return db.query(func.count(LibraryIssue.id)).filter(
        LibraryIssue.school_id == school,
        LibraryIssue.status == "Issued").scalar() or 0


# ---------------- inventory: categories / suppliers ----------------
def _crud_create(db, model, payload, school, out):
    row = model(school_id=school, **payload.model_dump())
    db.add(row); db.commit(); db.refresh(row)
    return out(row)


@inventory_router.post("/categories", status_code=status.HTTP_201_CREATED)
def create_category(payload: CategoryIn, staff: User = Depends(require_cashier_or_admin),
                    db: Session = Depends(get_db)):
    return _crud_create(db, InventoryCategory, payload, _school(db, staff), _cat_out)


@inventory_router.get("/categories")
def list_categories(limit: int = Query(500, ge=1, le=500),
                    offset: int = Query(0, ge=0),
                    staff: User = Depends(get_current_active_user),
                    db: Session = Depends(get_db)):
    school = _school(db, staff)
    return [_cat_out(c) for c in db.query(InventoryCategory).filter(
        InventoryCategory.school_id == school)
        .order_by(InventoryCategory.name).offset(offset).limit(limit)]


@inventory_router.put("/categories/{category_id}")
def update_category(category_id: int, payload: CategoryIn,
                    staff: User = Depends(require_cashier_or_admin),
                    db: Session = Depends(get_db)):
    school = _school(db, staff)
    row = _get(db, InventoryCategory, category_id, school, "Category")
    _apply(row, payload); db.commit(); db.refresh(row)
    return _cat_out(row)


@inventory_router.delete("/categories/{category_id}")
def delete_category(category_id: int, staff: User = Depends(require_admin),
                    db: Session = Depends(get_db)):
    school = _school(db, staff)
    row = _get(db, InventoryCategory, category_id, school, "Category")
    db.delete(row); db.commit()
    return {"deleted": True, "id": category_id}


@inventory_router.post("/suppliers", status_code=status.HTTP_201_CREATED)
def create_supplier(payload: SupplierIn, staff: User = Depends(require_cashier_or_admin),
                    db: Session = Depends(get_db)):
    return _crud_create(db, InventorySupplier, payload, _school(db, staff), _sup_out)


@inventory_router.get("/suppliers")
def list_suppliers(limit: int = Query(500, ge=1, le=500),
                   offset: int = Query(0, ge=0),
                   staff: User = Depends(get_current_active_user),
                   db: Session = Depends(get_db)):
    school = _school(db, staff)
    return [_sup_out(s) for s in db.query(InventorySupplier).filter(
        InventorySupplier.school_id == school)
        .order_by(InventorySupplier.name).offset(offset).limit(limit)]


@inventory_router.put("/suppliers/{supplier_id}")
def update_supplier(supplier_id: int, payload: SupplierIn,
                    staff: User = Depends(require_cashier_or_admin),
                    db: Session = Depends(get_db)):
    school = _school(db, staff)
    row = _get(db, InventorySupplier, supplier_id, school, "Supplier")
    _apply(row, payload); db.commit(); db.refresh(row)
    return _sup_out(row)


@inventory_router.delete("/suppliers/{supplier_id}")
def delete_supplier(supplier_id: int, staff: User = Depends(require_admin),
                    db: Session = Depends(get_db)):
    school = _school(db, staff)
    row = _get(db, InventorySupplier, supplier_id, school, "Supplier")
    db.delete(row); db.commit()
    return {"deleted": True, "id": supplier_id}


# ---------------- inventory: items + movements ----------------
@inventory_router.post("/items", status_code=status.HTTP_201_CREATED)
def create_item(payload: ItemIn, staff: User = Depends(require_cashier_or_admin),
                db: Session = Depends(get_db)):
    school = _school(db, staff)
    if payload.category_id:
        _get(db, InventoryCategory, payload.category_id, school, "Category")
    if payload.supplier_id:
        _get(db, InventorySupplier, payload.supplier_id, school, "Supplier")
    data = payload.model_dump()
    opening = data.pop("opening_stock")
    item = InventoryItem(school_id=school, stock_quantity=opening, **data)
    db.add(item); db.commit(); db.refresh(item)
    if opening:
        db.add(InventoryMovement(
            school_id=school, item_id=item.id, movement_type="receive",
            quantity=opening, unit_price=item.unit_price,
            total_amount=round(opening * item.unit_price, 2),
            resulting_stock=opening, movement_date=date.today().isoformat(),
            reference="Opening stock", created_by_user_id=staff.id))
        db.commit()
    return _item_out(db, item, school)


@inventory_router.get("/items")
def list_items(search: Optional[str] = None, category_id: Optional[int] = None,
               low_stock_only: bool = False,
               limit: int = Query(500, ge=1, le=500),
               offset: int = Query(0, ge=0),
               staff: User = Depends(get_current_active_user),
               db: Session = Depends(get_db)):
    school = _school(db, staff)
    q = db.query(InventoryItem).filter(InventoryItem.school_id == school)
    if category_id:
        q = q.filter(InventoryItem.category_id == category_id)
    if search:
        q = q.filter(InventoryItem.name.ilike(f"%{search}%")
                     | InventoryItem.sku.ilike(f"%{search}%"))
    if low_stock_only:
        q = q.filter(InventoryItem.stock_quantity
                     <= InventoryItem.reorder_level)
    items = q.order_by(InventoryItem.name).offset(offset).limit(limit).all()
    return _items_out(db, items, school)


@inventory_router.get("/items/low-stock")
def low_stock(staff: User = Depends(get_current_active_user),
              db: Session = Depends(get_db)):
    return list_items(search=None, category_id=None, low_stock_only=True,
                      limit=500, offset=0, staff=staff, db=db)


@inventory_router.get("/items/{item_id}")
def get_item(item_id: int, staff: User = Depends(get_current_active_user),
             db: Session = Depends(get_db)):
    school = _school(db, staff)
    return _item_out(db, _get(db, InventoryItem, item_id, school, "Inventory item"), school)


@inventory_router.put("/items/{item_id}")
def update_item(item_id: int, payload: ItemUpdate,
                staff: User = Depends(require_cashier_or_admin),
                db: Session = Depends(get_db)):
    school = _school(db, staff)
    item = _get(db, InventoryItem, item_id, school, "Inventory item")
    if payload.category_id:
        _get(db, InventoryCategory, payload.category_id, school, "Category")
    if payload.supplier_id:
        _get(db, InventorySupplier, payload.supplier_id, school, "Supplier")
    _apply(item, payload); db.commit(); db.refresh(item)
    return _item_out(db, item, school)


@inventory_router.delete("/items/{item_id}")
def delete_item(item_id: int, staff: User = Depends(require_admin),
                db: Session = Depends(get_db)):
    school = _school(db, staff)
    item = _get(db, InventoryItem, item_id, school, "Inventory item")
    db.delete(item); db.commit()
    return {"deleted": True, "id": item_id}


@inventory_router.post("/items/{item_id}/movements", status_code=status.HTTP_201_CREATED)
def record_movement(item_id: int, payload: MovementIn,
                    staff: User = Depends(require_cashier_or_admin),
                    db: Session = Depends(get_db)):
    school = _school(db, staff)
    item = _get(db, InventoryItem, item_id, school, "Inventory item")
    if payload.movement_type == "receive":
        new_stock = item.stock_quantity + payload.quantity
        price = payload.unit_price if payload.unit_price is not None else item.unit_price
    else:  # issue / sell: stock must never go negative
        if payload.quantity > item.stock_quantity:
            raise HTTPException(
                409, f"Insufficient stock: {item.stock_quantity} available, "
                     f"{payload.quantity} requested.")
        new_stock = item.stock_quantity - payload.quantity
        default_price = item.sale_price if payload.movement_type == "sell" else item.unit_price
        price = payload.unit_price if payload.unit_price is not None else default_price
    item.stock_quantity = new_stock
    mov = InventoryMovement(
        school_id=school, item_id=item.id, movement_type=payload.movement_type,
        quantity=payload.quantity, unit_price=price,
        total_amount=round(payload.quantity * price, 2),
        resulting_stock=new_stock,
        movement_date=payload.movement_date or date.today().isoformat(),
        reference=payload.reference, notes=payload.notes,
        created_by_user_id=staff.id)
    db.add(mov); db.commit(); db.refresh(mov)
    out = _mov_out(db, mov, school)
    out["stock_quantity"] = new_stock
    return out


@inventory_router.get("/movements")
def list_movements(item_id: Optional[int] = None,
                   movement_type: Optional[str] = None,
                   limit: int = Query(500, ge=1, le=500),
                   offset: int = Query(0, ge=0),
                   staff: User = Depends(get_current_active_user),
                   db: Session = Depends(get_db)):
    school = _school(db, staff)
    q = db.query(InventoryMovement).filter(InventoryMovement.school_id == school)
    if item_id:
        q = q.filter(InventoryMovement.item_id == item_id)
    if movement_type:
        q = q.filter(InventoryMovement.movement_type == movement_type)
    rows = q.order_by(InventoryMovement.id.desc()).offset(offset).limit(limit).all()
    return _movs_out(db, rows, school)


@inventory_router.get("/items/{item_id}/movements")
def item_movements(item_id: int, staff: User = Depends(get_current_active_user),
                   db: Session = Depends(get_db)):
    school = _school(db, staff)
    _get(db, InventoryItem, item_id, school, "Inventory item")
    return list_movements(item_id=item_id, movement_type=None, limit=500,
                          offset=0, staff=staff, db=db)


@inventory_router.get("/sales")
def sales_record(date_from: Optional[str] = None, date_to: Optional[str] = None,
                 limit: int = Query(500, ge=1, le=500),
                 offset: int = Query(0, ge=0),
                 staff: User = Depends(get_current_active_user),
                 db: Session = Depends(get_db)):
    school = _school(db, staff)
    q = db.query(InventoryMovement).filter(
        InventoryMovement.school_id == school,
        InventoryMovement.movement_type == "sell")
    if date_from:
        q = q.filter(InventoryMovement.movement_date >= date_from)
    if date_to:
        q = q.filter(InventoryMovement.movement_date <= date_to)
    count, total_amount, total_quantity = q.with_entities(
        func.count(InventoryMovement.id),
        func.coalesce(func.sum(InventoryMovement.total_amount), 0.0),
        func.coalesce(func.sum(InventoryMovement.quantity), 0)).one()
    rows = q.order_by(InventoryMovement.id.desc()).offset(offset).limit(limit).all()
    return {"sales": _movs_out(db, rows, school),
            "count": int(count or 0),
            "total_amount": round(float(total_amount or 0.0), 2),
            "total_quantity": int(total_quantity or 0)}


@inventory_router.get("/summary")
def inventory_summary(staff: User = Depends(get_current_active_user),
                      db: Session = Depends(get_db)):
    school = _school(db, staff)
    from sqlalchemy import case as _case
    total_items, stock_units, stock_value, low_stock = db.query(
        func.count(InventoryItem.id),
        func.coalesce(func.sum(InventoryItem.stock_quantity), 0),
        func.coalesce(func.sum(InventoryItem.stock_quantity
                               * InventoryItem.unit_price), 0.0),
        func.coalesce(func.sum(_case(
            (InventoryItem.stock_quantity <= InventoryItem.reorder_level, 1),
            else_=0)), 0),
    ).filter(InventoryItem.school_id == school).one()
    sales = sales_record(date_from=None, date_to=None, limit=1, offset=0,
                         staff=staff, db=db)
    return {"total_items": int(total_items or 0),
            "total_stock_units": int(stock_units or 0),
            "stock_value": round(float(stock_value or 0.0), 2),
            "low_stock_count": int(low_stock or 0),
            "categories": db.query(func.count(InventoryCategory.id)).filter(
                InventoryCategory.school_id == school).scalar() or 0,
            "suppliers": db.query(func.count(InventorySupplier.id)).filter(
                InventorySupplier.school_id == school).scalar() or 0,
            "sales_total_amount": sales["total_amount"],
            "sales_count": sales["count"]}
