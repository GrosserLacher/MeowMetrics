"""DB-Migrations-Tests: frische DB und verlustfreies Upgrade einer Alt-DB (v0.8.x)."""
import os
import sqlite3
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _run_app_init(data_dir: str):
    env = dict(os.environ, DATA_DIR=data_dir, PYTHONPATH=ROOT)
    r = subprocess.run([sys.executable, "-c", "import app.main"], cwd=ROOT, env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


def test_fresh_db_has_vomit_metadata_and_context_events():
    d = tempfile.mkdtemp(prefix="mm-mig-fresh-")
    _run_app_init(d)
    conn = sqlite3.connect(os.path.join(d, "tracker.db"))
    conn.row_factory = sqlite3.Row
    try:
        vcols = {r["name"] for r in conn.execute("PRAGMA table_info(vomits)")}
        for col in ("volume", "consistency", "has_hair", "has_food_pieces", "has_blood", "has_foreign_body", "uid", "fts"):
            assert col in vcols, f"Spalte {col} fehlt in vomits"

        ecols = {r["name"] for r in conn.execute("PRAGMA table_info(context_events)")}
        for col in ("id", "animal_id", "event_type", "title", "notes", "timestamp", "created_at", "created_by", "created_by_name", "uid", "fts"):
            assert col in ecols, f"Spalte {col} fehlt in context_events"
    finally:
        conn.close()


def test_upgrade_legacy_db_preserves_data_and_is_idempotent():
    d = tempfile.mkdtemp(prefix="mm-mig-legacy-")
    db_path = os.path.join(d, "tracker.db")
    conn = sqlite3.connect(db_path)
    # Minimal-Alt-Schema vor v0.8.x (ohne neue vomits-Spalten und ohne context_events)
    conn.execute("CREATE TABLE cats (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL)")
    conn.execute("CREATE TABLE manufacturers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL)")
    conn.execute("CREATE TABLE foods (id INTEGER PRIMARY KEY AUTOINCREMENT, manufacturer_id INTEGER NOT NULL, name TEXT NOT NULL)")
    conn.execute("""CREATE TABLE feedings (
        id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id TEXT, cat_name TEXT NOT NULL,
        manufacturer_id INTEGER, food_id INTEGER, manufacturer_name TEXT NOT NULL,
        food_name TEXT NOT NULL, rating INTEGER NOT NULL, notes TEXT, timestamp TEXT NOT NULL)""")
    conn.execute("""CREATE TABLE vomits (
        id INTEGER PRIMARY KEY AUTOINCREMENT, cat_name TEXT NOT NULL,
        vomit_type TEXT DEFAULT 'food', timestamp TEXT NOT NULL, notes TEXT, image_path TEXT)""")
    conn.execute("INSERT INTO cats (name) VALUES ('Milo')")
    conn.execute("INSERT INTO vomits (cat_name, vomit_type, timestamp, notes) VALUES ('Milo', 'food', '2026-01-10T08:00', 'Alt-Eintrag')")
    conn.commit()
    conn.close()

    # 1. Upgrade + 2. Idempotenz-Lauf
    _run_app_init(d)
    _run_app_init(d)

    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    try:
        row = conn.execute("SELECT * FROM vomits WHERE notes = 'Alt-Eintrag'").fetchone()
        assert row is not None
        assert row["cat_name"] == "Milo"
        assert row["volume"] is None
        assert row["consistency"] is None
        assert int(row["has_hair"] or 0) == 0
        assert int(row["has_blood"] or 0) == 0
        assert int(row["has_foreign_body"] or 0) == 0
        # context_events existiert und ist nutzbar
        assert conn.execute("SELECT COUNT(*) FROM context_events").fetchone()[0] == 0
    finally:
        conn.close()
