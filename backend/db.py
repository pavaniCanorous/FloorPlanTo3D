import sqlite3
import threading
from pathlib import Path
from datetime import datetime, timezone

DB_PATH = Path(__file__).parent / "jobs.db"
_lock = threading.Lock()

def init_db():
    with sqlite3.connect(DB_PATH) as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS jobs (
                job_id            TEXT PRIMARY KEY,
                status            TEXT DEFAULT 'pending',
                user_id           TEXT,
                brochure_id       TEXT,
                floorplan_index   INTEGER DEFAULT 0,
                image_url         TEXT,
                glb_s3_url        TEXT,
                scene_s3_url      TEXT,
                scene_json        TEXT,
                error_message     TEXT,
                callback_url      TEXT,
                created_at        TEXT,
                completed_at      TEXT
            )
        """)
        # Migrate existing DBs that predate scene_s3_url / callback_url columns
        existing = {
            row[1] for row in conn.execute("PRAGMA table_info(jobs)").fetchall()
        }
        for col, definition in [
            ("scene_s3_url", "TEXT"),
            ("callback_url",  "TEXT"),
        ]:
            if col not in existing:
                conn.execute(f"ALTER TABLE jobs ADD COLUMN {col} {definition}")
        conn.commit()

def save_job(job_id: str, req):
    with _lock:
        with sqlite3.connect(DB_PATH) as conn:
            conn.execute("""
                INSERT INTO jobs (
                    job_id, status, user_id, brochure_id,
                    floorplan_index, image_url, callback_url, created_at
                ) VALUES (?,?,?,?,?,?,?,?)
            """, (
                job_id,
                'pending',
                req.user_id,
                req.brochure_id,
                req.floorplan_index,
                req.image_url,
                getattr(req, 'callback_url', None),
                datetime.now(timezone.utc).isoformat()
            ))
            conn.commit()

def update_job(job_id: str, **kwargs):
    if not kwargs:
        return
    fields = ', '.join(f"{k} = ?" for k in kwargs)
    values = list(kwargs.values()) + [job_id]
    with _lock:
        with sqlite3.connect(DB_PATH) as conn:
            conn.execute(
                f"UPDATE jobs SET {fields} WHERE job_id = ?",
                values
            )
            conn.commit()

def get_job(job_id: str):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        row = conn.execute(
            "SELECT * FROM jobs WHERE job_id = ?", (job_id,)
        ).fetchone()
        return dict(row) if row else None

def list_jobs(brochure_id: str):
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        rows = conn.execute(
            "SELECT * FROM jobs WHERE brochure_id = ? ORDER BY floorplan_index",
            (brochure_id,)
        ).fetchall()
        return [dict(r) for r in rows]
