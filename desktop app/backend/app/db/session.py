import json
import logging
from typing import Generator
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from backend.app.core.config import settings

logger = logging.getLogger(__name__)

database_url = settings.get_database_url()

# Enable check_same_thread=False and busy timeout for SQLite multithreaded access
connect_args = {"check_same_thread": False, "timeout": 30} if database_url.startswith("sqlite") else {}


from sqlalchemy.engine import Engine

# Apply SQLite pragmas for performance and crash safety (WAL mode & foreign keys)
if database_url.startswith("sqlite"):
    @event.listens_for(Engine, "connect")
    def set_sqlite_pragma(dbapi_connection, connection_record):
        try:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.execute("PRAGMA journal_mode=WAL;")
            cursor.execute("PRAGMA synchronous=NORMAL;")
            cursor.execute("PRAGMA busy_timeout=30000;")
            cursor.execute("PRAGMA cache_size=-64000;")
            cursor.execute("PRAGMA temp_store=MEMORY;")
            cursor.execute("PRAGMA mmap_size=268435456;")
            cursor.close()
        except Exception:
            pass

    @event.listens_for(Engine, "checkout")
    def set_sqlite_checkout_pragma(dbapi_connection, connection_record, connection_proxy):
        try:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON;")
            cursor.close()
        except Exception:
            pass

if database_url.startswith("sqlite"):
    engine = create_engine(database_url, connect_args=connect_args, echo=False)
else:
    # Neon pooled Postgres: pre-ping avoids stale-connection errors after
    # idle/scale-to-zero periods; small pool suits serverless containers.
    engine = create_engine(
        database_url,
        connect_args=connect_args,
        echo=False,
        pool_pre_ping=True,
        pool_recycle=280,
        pool_size=5,
        max_overflow=5,
        pool_timeout=30,
    )

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

# Phase 3: session-level multi-school isolation (see app/db/tenancy.py)
from backend.app.db.tenancy import register_tenancy_events as _register_tenancy
_register_tenancy()

Base = declarative_base()


class TenantMixin:
    """Phase 3 multi-school: every school-owned row carries school_id.

    Default 1 = the original/default school, so existing single-school
    data and code paths keep working. Session tenant events
    (app/db/tenancy.py) stamp the active school on insert and filter
    every ORM select to it.
    """
    from sqlalchemy import Column as _Column, ForeignKey as _FK, Integer as _Int
    school_id = _Column(_Int, _FK("schools.id"), nullable=False, default=1, server_default="1", index=True)



# Set when the Alembic step in init_db fails (app still starts; see log).
last_migration_error = None


def _run_alembic_migrations(bind_engine, existing_before, expected_tables) -> None:
    """Bring the schema to Alembic head without ever crashing startup.

    - Existing database with no alembic_version (created by create_all in
      earlier versions): stamp at 005 (the pre-Phase-2 schema), then
      upgrade to head — 006 only adds columns/indexes, idempotently.
    - Fresh database (create_all just built the current schema): stamp head.
    - Already versioned: upgrade to head if behind.
    Failures are logged clearly and recorded in ``last_migration_error``;
    the app keeps starting so /health stays up for diagnosis.
    """
    global last_migration_error
    try:
        from pathlib import Path

        from alembic import command
        from alembic.config import Config
        from alembic.runtime.migration import MigrationContext
        from alembic.script import ScriptDirectory

        backend_dir = Path(__file__).resolve().parents[2]
        cfg = Config(str(backend_dir / "alembic.ini"))
        cfg.set_main_option("script_location", str(backend_dir / "alembic"))
        cfg.attributes["configure_logging"] = False
        head = ScriptDirectory.from_config(cfg).get_current_head()

        with bind_engine.begin() as conn:
            current = MigrationContext.configure(conn).get_current_revision()
            cfg.attributes["connection"] = conn
            if current is None:
                if set(existing_before) & set(expected_tables):
                    command.stamp(cfg, "005_student_archival")
                    command.upgrade(cfg, "head")
                else:
                    command.stamp(cfg, "head")
            elif current == "009_phase4c":
                # Parallel-merge legacy: 4C briefly shipped as a second
                # 009 head; it is now 010 after 009_phase4_parent_portal.
                # Parent tables are created by create_all above; stamp to
                # the parent revision then upgrade (010 is idempotent).
                from sqlalchemy import text as _text
                conn.execute(_text(
                    "UPDATE alembic_version SET version_num = "
                    "'009_phase4_parent_portal' WHERE version_num = "
                    "'009_phase4c'"))
                command.upgrade(cfg, "head")
            elif current != head:
                command.upgrade(cfg, "head")
        last_migration_error = None
        logger.info("Database schema at Alembic head (%s).", head)
    except Exception as exc:  # never block startup/health on migration
        last_migration_error = f"{type(exc).__name__}: {exc}"
        logger.error(
            "Alembic migration FAILED; app starting with possibly older "
            "schema. Error: %s", last_migration_error, exc_info=True,
        )



def _canonicalise_class_names(engine) -> None:
    """Rename legacy "Class N" to canonical "Grade N" in stored rows.

    Idempotent and safe: only exact Class/grade variants are renamed,
    students/data are never deleted. Duplicate school_classes rows
    (Grade N + Class N for one school) collapse to the Grade row.
    """
    from sqlalchemy import inspect, text
    try:
        insp = inspect(engine)
        tables = set(insp.get_table_names())
        with engine.begin() as conn:
            for table in sorted(tables):
                cols = {c["name"] for c in insp.get_columns(table)}
                if "class_name" in cols:
                    for n in range(1, 13):
                        conn.execute(text(
                            f'UPDATE "{table}" SET class_name = :new '
                            f'WHERE lower(class_name) IN (:a, :b)'),
                            {"new": f"Grade {n}", "a": f"class {n}",
                             "b": f"grade-{n}"})
            if "school_classes" in tables:
                cols = {c["name"] for c in insp.get_columns("school_classes")}
                if "name" in cols:
                    for n in range(1, 13):
                        # drop legacy duplicate when canonical row exists
                        if "school_id" in cols:
                            conn.execute(text(
                                "DELETE FROM school_classes WHERE lower(name) = :a "
                                "AND EXISTS (SELECT 1 FROM school_classes s2 "
                                "WHERE lower(s2.name) = :b AND "
                                "coalesce(s2.school_id,0) = coalesce(school_classes.school_id,0))"),
                                {"a": f"class {n}", "b": f"grade {n}"})
                        conn.execute(text(
                            "UPDATE school_classes SET name = :new "
                            "WHERE lower(name) IN (:a, :b)"),
                            {"new": f"Grade {n}", "a": f"class {n}",
                             "b": f"grade-{n}"})
    except Exception:
        logger.warning("Class-name canonicalisation skipped", exc_info=True)


def init_db() -> None:
    """
    Initialize and create all defined database tables, and run safe schema migrations.
    """
    import backend.app.db.base  # noqa: F401
    from backend.app.db.base import Base as AppBase
    from sqlalchemy import inspect, text
    existing_before = set(inspect(engine).get_table_names())
    expected_tables = set(AppBase.metadata.tables.keys())

    if not database_url.startswith("sqlite"):
        # Fast cold start: one inspector query instead of create_all's
        # per-table checks against Neon. Only create when something is
        # actually missing; never alters or drops existing tables.
        existing = existing_before
        expected = expected_tables
        if not expected.issubset(existing):
            AppBase.metadata.create_all(bind=engine)
    else:
        AppBase.metadata.create_all(bind=engine)

    _run_alembic_migrations(engine, existing_before, expected_tables)
    _canonicalise_class_names(engine)

    # Phase 3: guarantee the default school row exists (id=1).
    try:
        from backend.app.db.tenancy import ensure_default_school
        _db = SessionLocal()
        try:
            ensure_default_school(_db)
        finally:
            _db.close()
    except Exception:
        logger.warning("Default school seed skipped", exc_info=True)

    # Safe SQLite migration: Ensure performance indexes and schema integrity
    if database_url.startswith("sqlite"):
        with engine.connect() as conn:
            try:
                # 0. Ensure students table has all columns if upgrading from earlier/restored database version
                cols_res = conn.execute(text("PRAGMA table_info(students)")).fetchall()
                cols = [r[1] for r in cols_res]
                if cols:
                    if "archive_reason" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN archive_reason VARCHAR(20) NULL;"))
                    if "archived_at" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN archived_at DATETIME NULL;"))
                    if "emergency_contact" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN emergency_contact VARCHAR(20) NULL;"))
                    if "date_of_birth" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN date_of_birth DATE NULL;"))
                    if "address" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN address TEXT NULL;"))
                    if "remarks" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN remarks TEXT NULL;"))
                    if "gender" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN gender VARCHAR(10) DEFAULT 'Male';"))
                    if "section" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN section VARCHAR(20) NULL;"))
                    if "discount" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN discount FLOAT DEFAULT 0.0;"))
                    if "created_at" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN created_at DATETIME NULL;"))
                    if "updated_at" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN updated_at DATETIME NULL;"))
                    if "sibling_group_id" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN sibling_group_id INTEGER NULL;"))
                    if "sibling_concession_type" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN sibling_concession_type VARCHAR(20) DEFAULT 'None';"))
                    if "sibling_concession_value" not in cols:
                        conn.execute(text("ALTER TABLE students ADD COLUMN sibling_concession_value FLOAT DEFAULT 0.0;"))

                    conn.execute(text("CREATE TABLE IF NOT EXISTS sibling_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name VARCHAR(100) NULL);"))

                    # 3-Status Migration & Cleanup: Delete ARCHIVED status rows and dependent demo records
                    conn.execute(text("PRAGMA foreign_keys = OFF;"))
                    conn.execute(text("""
                        DELETE FROM monthly_fee_items WHERE monthly_fee_id IN (
                            SELECT id FROM monthly_fees WHERE student_id IN (SELECT id FROM students WHERE lower(status) = 'archived')
                        );
                    """))
                    conn.execute(text("DELETE FROM monthly_fees WHERE student_id IN (SELECT id FROM students WHERE lower(status) = 'archived');"))
                    conn.execute(text("DELETE FROM payments WHERE student_id IN (SELECT id FROM students WHERE lower(status) = 'archived');"))
                    conn.execute(text("DELETE FROM student_concessions WHERE student_id IN (SELECT id FROM students WHERE lower(status) = 'archived');"))
                    conn.execute(text("DELETE FROM students WHERE lower(status) = 'archived';"))
                    conn.execute(text("UPDATE students SET status = 'Left' WHERE lower(status) in ('left', 'leftschool', 'left_school');"))
                    conn.execute(text("UPDATE students SET status = 'Graduated' WHERE lower(status) = 'graduated';"))
                    conn.execute(text("UPDATE students SET status = 'Active' WHERE lower(status) = 'active' OR status IS NULL OR status = '' OR lower(status) not in ('left', 'graduated', 'active');"))
                    conn.execute(text("PRAGMA foreign_keys = ON;"))




                    # Data repair for legacy rows
                    conn.execute(text("UPDATE students SET monthly_fee = 0.0 WHERE monthly_fee IS NULL;"))
                    conn.execute(text("UPDATE students SET discount = 0.0 WHERE discount IS NULL;"))
                    conn.execute(text("UPDATE students SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL;"))
                    conn.execute(text("UPDATE students SET updated_at = CURRENT_TIMESTAMP WHERE updated_at IS NULL;"))
                conn.commit()


                # 0b. Ensure license_info table school_identifier column is nullable
                lic_cols_res = conn.execute(text("PRAGMA table_info(license_info)")).fetchall()
                lic_cols = [r[1] for r in lic_cols_res]
                school_id_col = next((r for r in lic_cols_res if r[1] == "school_identifier"), None)
                if school_id_col and school_id_col[3] == 1:
                    target_cols = [c.name for c in AppBase.metadata.tables["license_info"].columns]
                    common_cols = [c for c in lic_cols if c in target_cols]
                    # Column names come from metadata intersection only;
                    # quote each identifier anyway.
                    cols_str = ", ".join(
                        '"' + c.replace('"', '""') + '"' for c in common_cols)
                    conn.execute(text("ALTER TABLE license_info RENAME TO _license_info_legacy;"))
                    AppBase.metadata.tables["license_info"].create(bind=conn)
                    if common_cols:
                        conn.execute(text(f"INSERT INTO license_info ({cols_str}) SELECT {cols_str} FROM _license_info_legacy;"))
                    conn.execute(text("DROP TABLE _license_info_legacy;"))
                    conn.commit()

                # 0c. Ensure system_settings table has updated_at if restored from legacy version
                sett_cols_res = conn.execute(text("PRAGMA table_info(system_settings)")).fetchall()
                sett_cols = [r[1] for r in sett_cols_res]
                if sett_cols and "updated_at" not in sett_cols:
                    conn.execute(text("ALTER TABLE system_settings ADD COLUMN updated_at DATETIME NULL;"))
                    conn.commit()

                # 0d. Ensure AcademicYear and StudentEnrollment backfill
                ay_count = conn.execute(text("SELECT COUNT(*) FROM academic_years;")).scalar()
                if ay_count == 0:
                    conn.execute(text("""
                        INSERT INTO academic_years (school_id, name, is_current, is_active, description, created_at, updated_at)
                        VALUES (1, '2025-26', 1, 1, 'Current Academic Session', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
                    """))
                    conn.commit()

                curr_ay_id = conn.execute(text("SELECT id FROM academic_years WHERE is_current = 1 LIMIT 1;")).scalar()
                if not curr_ay_id:
                    curr_ay_id = conn.execute(text("SELECT id FROM academic_years ORDER BY id ASC LIMIT 1;")).scalar()

                if curr_ay_id:
                    conn.execute(text("""
                        INSERT OR IGNORE INTO student_enrollments (school_id, student_id, academic_year_id, class_name, section, status, created_at, updated_at)
                        SELECT school_id, id, :ay_id, class_name, section, status, created_at, updated_at
                        FROM students
                        WHERE id NOT IN (
                            SELECT student_id FROM student_enrollments WHERE academic_year_id = :ay_id
                        );
                    """), {"ay_id": int(curr_ay_id)})
                    conn.commit()

                # 0e. Ensure default Expense Categories exist
                cat_count = conn.execute(text("SELECT COUNT(*) FROM expense_categories;")).scalar()
                if cat_count == 0:
                    default_cats = [
                        ("Utilities", "Electricity, gas, water, and internet bills"),
                        ("Building & Construction", "New construction, campus expansion, and structural work"),
                        ("Maintenance & Repairs", "Electrical, plumbing, painting, and facility repairs"),
                        ("Salaries & Staff", "Teacher salaries, staff wages, and honorariums"),
                        ("Stationery & Supplies", "Office stationery, printing papers, and classroom materials"),
                        ("Furniture & Fixtures", "Desks, chairs, whiteboards, and classroom furniture"),
                        ("Equipment & IT", "Computers, printers, sound systems, and laboratory apparatus"),
                        ("Transportation & Fuel", "School vans, bus maintenance, fuel, and vehicle taxes"),
                        ("Rent & Lease", "Campus building, sports ground, or parking rent"),
                        ("Cleaning & Sanitation", "Cleaning supplies, hygiene products, and janitorial items"),
                        ("Security & Safety", "Security guards, CCTV maintenance, and fire safety"),
                        ("Events & Activities", "Sports day, annual functions, exams, and competitions"),
                        ("Software & Subscriptions", "Domain, hosting, SMS gateways, and software licenses"),
                        ("Taxes & Govt Fees", "Board affiliation fees, professional taxes, and licenses"),
                        ("Miscellaneous", "General miscellaneous daily expenses"),
                    ]
                    for name, desc in default_cats:
                        conn.execute(text("""
                            INSERT INTO expense_categories (school_id, name, description, is_active, created_at, updated_at)
                            VALUES (1, :name, :desc, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
                        """), {"name": name, "desc": desc})
                    conn.commit()

                # 0f. Ensure Late Fee columns exist on monthly_fees
                fee_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(monthly_fees);")).fetchall()]
                if "late_fee" not in fee_cols:
                    conn.execute(text("ALTER TABLE monthly_fees ADD COLUMN late_fee FLOAT DEFAULT 0.0 NOT NULL;"))
                if "is_penalty_waived" not in fee_cols:
                    conn.execute(text("ALTER TABLE monthly_fees ADD COLUMN is_penalty_waived BOOLEAN DEFAULT 0 NOT NULL;"))
                if "waived_late_fee" not in fee_cols:
                    conn.execute(text("ALTER TABLE monthly_fees ADD COLUMN waived_late_fee FLOAT DEFAULT 0.0 NOT NULL;"))
                if "penalty_waived_reason" not in fee_cols:
                    conn.execute(text("ALTER TABLE monthly_fees ADD COLUMN penalty_waived_reason VARCHAR(255);"))
                if "penalty_waived_by" not in fee_cols:
                    conn.execute(text("ALTER TABLE monthly_fees ADD COLUMN penalty_waived_by INTEGER REFERENCES users(id) ON DELETE SET NULL;"))
                if "penalty_waived_at" not in fee_cols:
                    conn.execute(text("ALTER TABLE monthly_fees ADD COLUMN penalty_waived_at TIMESTAMP;"))
                conn.commit()

                # 0g. Ensure default Late Fee / Penalty Settings exist
                setting_val = conn.execute(text("SELECT value FROM system_settings WHERE key = 'late_fee_settings';")).scalar()
                if not setting_val:
                    default_late_fee_json = json.dumps({
                        "is_enabled": False,
                        "penalty_type": "Fixed",
                        "penalty_value": 500.0,
                        "frequency": "Monthly",
                        "apply_after_days": 0
                    })
                    conn.execute(text("""
                        INSERT OR REPLACE INTO system_settings (key, value, updated_at)
                        VALUES ('late_fee_settings', :val, CURRENT_TIMESTAMP);
                    """), {"val": default_late_fee_json})
                    conn.commit()

                # 0h. Ensure template_type column exists on voucher_templates
                vch_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(voucher_templates);")).fetchall()]
                if vch_cols and "template_type" not in vch_cols:
                    conn.execute(text("ALTER TABLE voucher_templates ADD COLUMN template_type VARCHAR(50) DEFAULT 'FEE_VOUCHER';"))
                    conn.execute(text("UPDATE voucher_templates SET template_type = 'FEE_VOUCHER' WHERE template_type IS NULL;"))
                    conn.commit()

                # 0i. Ensure structured columns exist on audit_logs
                audit_cols = [row[1] for row in conn.execute(text("PRAGMA table_info(audit_logs);")).fetchall()]
                if audit_cols:
                    if "entity_type" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN entity_type VARCHAR(50) NULL;"))
                    if "entity_id" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN entity_id VARCHAR(50) NULL;"))
                    if "student_id" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN student_id INTEGER NULL;"))
                    if "student_name" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN student_name VARCHAR(150) NULL;"))
                    if "class_name" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN class_name VARCHAR(50) NULL;"))
                    if "amount" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN amount FLOAT NULL;"))
                    if "previous_value" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN previous_value TEXT NULL;"))
                    if "new_value" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN new_value TEXT NULL;"))
                    if "metadata_json" not in audit_cols:
                        conn.execute(text("ALTER TABLE audit_logs ADD COLUMN metadata_json TEXT NULL;"))
                    conn.commit()

                # 0j. Ensure receipt_sequences table exists
                conn.execute(text("""
                    CREATE TABLE IF NOT EXISTS receipt_sequences (
                        series VARCHAR(50) PRIMARY KEY,
                        last_sequence INTEGER NOT NULL DEFAULT 0,
                        updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                    );
                """))
                conn.commit()

                # 0k. Ensure installation_code is initialized
                from backend.app.core.installation import get_installation_code
                inst_code = get_installation_code()
                conn.execute(text("""
                    INSERT OR IGNORE INTO system_settings (key, value, updated_at)
                    VALUES ('installation_code', :code, CURRENT_TIMESTAMP);
                """), {"code": inst_code})
                conn.commit()

                # 0l. Legacy Payment Migration: Ensure all historical payments have unique REC-YYYY-XXXXXXXX-000XXX numbers
                legacy_payments = conn.execute(text("""
                    SELECT id, payment_date, receipt_number
                    FROM payments
                    ORDER BY id ASC;
                """)).fetchall()

                if legacy_payments:
                    # Group and migrate if needed
                    series_max_seq = {}
                    for row in legacy_payments:
                        p_id, p_date, p_rec = row[0], row[1] or "2026-01-01", row[2]
                        p_year = p_date[:4] if len(str(p_date)) >= 4 else "2026"
                        series_key = f"REC-{p_year}-{inst_code}"
                        
                        needs_migration = False
                        if not p_rec or not str(p_rec).startswith(f"REC-{p_year}-{inst_code}-"):
                            needs_migration = True

                        if needs_migration:
                            cur_seq = series_max_seq.get(series_key, 0) + 1
                            series_max_seq[series_key] = cur_seq
                            new_rec_num = f"{series_key}-{cur_seq:06d}"
                            conn.execute(
                                text("UPDATE payments SET receipt_number = :rec WHERE id = :id;"),
                                {"rec": new_rec_num, "id": p_id},
                            )
                        else:
                            # Parse existing sequence number to ensure monotonic continuity
                            try:
                                seq_part = int(str(p_rec).split("-")[-1])
                                series_max_seq[series_key] = max(series_max_seq.get(series_key, 0), seq_part)
                            except Exception:
                                pass

                    # Persist max sequence counter to receipt_sequences table
                    for s_key, max_s in series_max_seq.items():
                        conn.execute(text("""
                            INSERT INTO receipt_sequences (series, last_sequence, updated_at)
                            VALUES (:series, :seq, CURRENT_TIMESTAMP)
                            ON CONFLICT(series) DO UPDATE SET
                                last_sequence = MAX(receipt_sequences.last_sequence, excluded.last_sequence),
                                updated_at = CURRENT_TIMESTAMP;
                        """), {"series": s_key, "seq": max_s})
                    conn.commit()

            except Exception as e:
                logger.warning(f"Database schema migration notice: {e}")

            try:
                # 1. Resolve existing duplicate active configurations by keeping the latest active record
                conn.execute(
                    text("""
                    UPDATE fee_structures
                    SET is_active = 0
                    WHERE id NOT IN (
                        SELECT MAX(id)
                        FROM fee_structures
                        WHERE is_active = 1
                        GROUP BY school_id, LOWER(TRIM(class_name))
                    ) AND is_active = 1;
                    """)
                )
                conn.commit()

                # 2. Performance Indexes on Students, Payments, MonthlyFees, and Expenses
                performance_indexes = [
                    # Per-school: two schools may both have an active
                    # "Grade 1" structure (demo registration).
                    "DROP INDEX IF EXISTS uq_fee_structures_active_class;",
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_fee_structures_active_school_class ON fee_structures(school_id, class_name) WHERE is_active = 1;",
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_receipt_number ON payments(receipt_number);",
                    "CREATE INDEX IF NOT EXISTS ix_students_first_name ON students(first_name);",
                    "CREATE INDEX IF NOT EXISTS ix_students_last_name ON students(last_name);",
                    "CREATE INDEX IF NOT EXISTS ix_students_father_name ON students(father_name);",
                    "CREATE INDEX IF NOT EXISTS ix_students_guardian_phone ON students(guardian_phone);",
                    "CREATE INDEX IF NOT EXISTS ix_students_class_status ON students(class_name, status);",
                    "CREATE INDEX IF NOT EXISTS ix_payments_student_date ON payments(student_id, payment_date);",
                    "CREATE INDEX IF NOT EXISTS ix_payments_date_reversed ON payments(payment_date, is_reversed);",
                    "CREATE INDEX IF NOT EXISTS ix_payments_receipt_number ON payments(receipt_number);",
                    "CREATE INDEX IF NOT EXISTS ix_monthly_fees_student_status ON monthly_fees(student_id, status);",
                    "CREATE INDEX IF NOT EXISTS ix_monthly_fees_class_status ON monthly_fees(class_name, status);",
                    "CREATE INDEX IF NOT EXISTS ix_student_siblings_1 ON student_siblings(student_id_1);",
                    "CREATE INDEX IF NOT EXISTS ix_student_siblings_2 ON student_siblings(student_id_2);",
                    "CREATE INDEX IF NOT EXISTS ix_student_enrollments_student_id ON student_enrollments(student_id);",
                    "CREATE INDEX IF NOT EXISTS ix_student_enrollments_year_class ON student_enrollments(academic_year_id, class_name);",
                    "CREATE UNIQUE INDEX IF NOT EXISTS uq_student_academic_year ON student_enrollments(student_id, academic_year_id);",
                    "CREATE INDEX IF NOT EXISTS ix_expenses_date ON expenses(expense_date);",
                    "CREATE INDEX IF NOT EXISTS ix_expenses_category ON expenses(category_id);",
                    "CREATE INDEX IF NOT EXISTS ix_expenses_year ON expenses(academic_year_id);",
                    "CREATE INDEX IF NOT EXISTS ix_voucher_templates_school ON voucher_templates(school_identifier);",
                    "CREATE INDEX IF NOT EXISTS ix_voucher_templates_default ON voucher_templates(school_identifier, is_default);",
                ]
                for idx_sql in performance_indexes:
                    conn.execute(text(idx_sql))
                conn.commit()


                # 3. Ensure default VoucherTemplate exists if table is initialized
                vt_count = conn.execute(text("SELECT COUNT(*) FROM voucher_templates;")).scalar()
                if vt_count == 0:
                    from backend.app.services.voucher_template_service import voucher_template_service
                    db_temp = SessionLocal()
                    try:
                        voucher_template_service.ensure_default_template_exists(db_temp, "default")
                    finally:
                        db_temp.close()
            except Exception as e:
                logger.warning(f"Database table post-init notice: {e}")






def get_db() -> Generator[Session, None, None]:
    """
    FastAPI dependency that provides a database session.
    Closes the session automatically upon request completion.
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

