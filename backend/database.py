"""Database setup for PackGuard.

Supports SQLite locally (default: backend/packguard.db) and PostgreSQL via DATABASE_URL.
Installs append-only immutability triggers on `audit_logs` so rows cannot be modified
or deleted even via raw SQL.
"""

from __future__ import annotations

import os
from pathlib import Path

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import declarative_base, sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent
DEFAULT_DB_PATH = BACKEND_DIR / "packguard.db"

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH.as_posix()}").strip()
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)

IS_SQLITE = DATABASE_URL.startswith("sqlite")

connect_args = {"check_same_thread": False} if IS_SQLITE else {}
engine = create_engine(DATABASE_URL, connect_args=connect_args, future=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)
Base = declarative_base()

if IS_SQLITE:
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.execute("PRAGMA synchronous=NORMAL")
        cursor.close()


def install_audit_immutability_triggers() -> None:
    """Create database-level triggers blocking UPDATE and DELETE on audit_logs."""
    with engine.begin() as conn:
        if IS_SQLITE:
            conn.execute(
                text(
                    """
                    CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_update
                    BEFORE UPDATE ON audit_logs
                    BEGIN
                        SELECT RAISE(ABORT, 'Audit log is immutable');
                    END;
                    """
                )
            )
            conn.execute(
                text(
                    """
                    CREATE TRIGGER IF NOT EXISTS trg_audit_logs_no_delete
                    BEFORE DELETE ON audit_logs
                    BEGIN
                        SELECT RAISE(ABORT, 'Audit log is immutable');
                    END;
                    """
                )
            )
        else:
            # PostgreSQL trigger equivalent
            conn.execute(
                text(
                    """
                    CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
                    RETURNS TRIGGER AS $$
                    BEGIN
                        RAISE EXCEPTION 'Audit log is immutable';
                    END;
                    $$ LANGUAGE plpgsql;
                    """
                )
            )
            conn.execute(
                text(
                    """
                    DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;
                    CREATE TRIGGER trg_audit_logs_no_update
                    BEFORE UPDATE ON audit_logs
                    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
                    """
                )
            )
            conn.execute(
                text(
                    """
                    DROP TRIGGER IF EXISTS trg_audit_logs_no_delete ON audit_logs;
                    CREATE TRIGGER trg_audit_logs_no_delete
                    BEFORE DELETE ON audit_logs
                    FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();
                    """
                )
            )


def drop_audit_immutability_triggers_for_reset() -> None:
    """Explicitly used ONLY by the demo reset endpoint before rebuilding demo tables."""
    with engine.begin() as conn:
        if IS_SQLITE:
            conn.execute(text("DROP TRIGGER IF EXISTS trg_audit_logs_no_update;"))
            conn.execute(text("DROP TRIGGER IF EXISTS trg_audit_logs_no_delete;"))
        else:
            conn.execute(text("DROP TRIGGER IF EXISTS trg_audit_logs_no_update ON audit_logs;"))
            conn.execute(text("DROP TRIGGER IF EXISTS trg_audit_logs_no_delete ON audit_logs;"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
