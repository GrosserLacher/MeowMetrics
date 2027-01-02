import os
import io
import re
import csv
import html
import json
import time
import hmac
import hashlib
import secrets
import sqlite3
import shutil
import uuid
from datetime import datetime, timedelta
from typing import List, Optional, Dict
from fastapi import FastAPI, HTTPException, UploadFile, File, Form, Request, Response
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, StreamingResponse, HTMLResponse, JSONResponse
from pydantic import BaseModel

# =====================================================================================
#  NAME DER ANWENDUNG – hier einfach anpassen (oder per Umgebungsvariable APP_NAME).
#  Wird überall verwendet: Browser-Tab, App-Name auf dem Homescreen (manifest),
#  Berichte/Export, Push-Nachrichten und API-Titel.
# =====================================================================================
APP_NAME = os.environ.get("APP_NAME", "MeowMetrics")
os.environ["APP_NAME"] = APP_NAME   # damit auch push.py / report.py den Namen kennen


def _load_app_version() -> str:
    env_v = (os.environ.get("APP_VERSION") or "").strip()
    if env_v:
        return env_v
    try:
        pkg = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "mobile", "package.json")
        with open(pkg, encoding="utf-8") as f:
            return str(json.load(f).get("version") or "").strip()
    except (OSError, ValueError):
        return ""


APP_VERSION = _load_app_version()

try:
    from app.extras import (router as extras_router, migrate, vomit_keys, relevant_keys,
                            vomit_label, rating_labels, max_score)
    from app.health import router as health_router, migrate_health
    from app.meds import router as meds_router, migrate_meds
    from app.cats import router as cats_router, migrate_cats
    from app.findings import router as findings_router, migrate_findings, _ext_from_bytes, safe_upload_path
    from app.events import router as events_router, migrate_events
    from app.gallery import router as gallery_router
    from app.vets import router as vets_router, migrate_vets, list_vets
    from app.features import router as features_router, migrate_features
    from app.inventory import router as inventory_router, migrate_inventory
    from app.nutrition import router as nutrition_router, migrate_nutrition
    from app.sitter import router as sitter_router, migrate_sitter
    from app import audit
    from app import extras as extras_m, meds as meds_m, findings as findings_m, health as health_m, cats as cats_m, features as features_m, inventory as inventory_m, events as events_m, nutrition as nutrition_m, sitter as sitter_m
    from app.push import router as push_router, start_scheduler
    from app.sync import router as sync_router, migrate_sync
    from app.report import router as report_router, REPORT_CSS, FONT_LINK, HERO_CAT
    from app.analytics import router as analytics_router
    from app.calendar_sync import router as calendar_router
    from app import calendar_sync as calendar_m
except ImportError:  # Start ohne Paketstruktur (z. B. "uvicorn main:app")
    from extras import (router as extras_router, migrate, vomit_keys, relevant_keys,
                        vomit_label, rating_labels, max_score)
    from health import router as health_router, migrate_health
    from meds import router as meds_router, migrate_meds
    from cats import router as cats_router, migrate_cats
    from findings import router as findings_router, migrate_findings, _ext_from_bytes, safe_upload_path
    from events import router as events_router, migrate_events
    from gallery import router as gallery_router
    from vets import router as vets_router, migrate_vets, list_vets
    from features import router as features_router, migrate_features
    from inventory import router as inventory_router, migrate_inventory
    from nutrition import router as nutrition_router, migrate_nutrition
    from sitter import router as sitter_router, migrate_sitter
    import audit
    import extras as extras_m, meds as meds_m, findings as findings_m, health as health_m, cats as cats_m, features as features_m, inventory as inventory_m, events as events_m, nutrition as nutrition_m, sitter as sitter_m
    from push import router as push_router, start_scheduler
    from sync import router as sync_router, migrate_sync
    from report import router as report_router, REPORT_CSS, FONT_LINK, HERO_CAT
    from analytics import router as analytics_router
    from calendar_sync import router as calendar_router
    import calendar_sync as calendar_m

app = FastAPI(title=APP_NAME)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")
DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
KINDS = ("food", "snack", "drink")
IMG_EXT = (".jpg", ".jpeg", ".png", ".webp", ".gif", ".heic", ".heif")
MAX_VOMIT_BYTES = 12 * 1024 * 1024
VOMIT_VOLUMES = ("small", "medium", "large")
VOMIT_CONSISTENCIES = ("liquid", "foamy", "mushy", "solid")

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(STATIC_DIR, exist_ok=True)


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = get_db()
    c = conn.cursor()
    c.execute("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
    c.execute("CREATE TABLE IF NOT EXISTS cats (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL)")
    c.execute("CREATE TABLE IF NOT EXISTS manufacturers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT DEFAULT 'food', UNIQUE (name, kind))")
    c.execute("""
        CREATE TABLE IF NOT EXISTS foods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            manufacturer_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            FOREIGN KEY (manufacturer_id) REFERENCES manufacturers (id) ON DELETE CASCADE,
            UNIQUE(manufacturer_id, name)
        )
    """)
    c.execute("""
        CREATE TABLE IF NOT EXISTS feedings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            batch_id TEXT,
            cat_name TEXT NOT NULL,
            manufacturer_id INTEGER,
            food_id INTEGER,
            manufacturer_name TEXT NOT NULL,
            food_name TEXT NOT NULL,
            rating INTEGER NOT NULL,
            notes TEXT,
            timestamp TEXT NOT NULL
        )
    """)
    cols = [row["name"] for row in c.execute("PRAGMA table_info(feedings)").fetchall()]
    if "batch_id" not in cols:
        c.execute("ALTER TABLE feedings ADD COLUMN batch_id TEXT")

    # Alte Einträge ohne batch_id nach (Zeitpunkt + Futter + Notiz) gruppieren
    if c.execute("SELECT COUNT(*) AS cnt FROM feedings WHERE batch_id IS NULL OR batch_id = ''").fetchone()["cnt"] > 0:
        groups = c.execute("""
            SELECT timestamp, manufacturer_name, food_name, IFNULL(notes, '') AS n
            FROM feedings WHERE batch_id IS NULL OR batch_id = ''
            GROUP BY timestamp, manufacturer_name, food_name, IFNULL(notes, '')
        """).fetchall()
        for g in groups:
            c.execute("""
                UPDATE feedings SET batch_id = ?
                WHERE (batch_id IS NULL OR batch_id = '') AND timestamp = ?
                  AND manufacturer_name = ? AND food_name = ? AND IFNULL(notes, '') = ?
            """, (str(uuid.uuid4()), g["timestamp"], g["manufacturer_name"], g["food_name"], g["n"]))

    c.execute("""
        CREATE TABLE IF NOT EXISTS vomits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            cat_name TEXT NOT NULL,
            vomit_type TEXT DEFAULT 'food',
            timestamp TEXT NOT NULL,
            notes TEXT,
            image_path TEXT
        )
    """)
    v_cols = [row["name"] for row in c.execute("PRAGMA table_info(vomits)").fetchall()]
    if "vomit_type" not in v_cols:
        c.execute("ALTER TABLE vomits ADD COLUMN vomit_type TEXT DEFAULT 'food'")
        c.execute("UPDATE vomits SET vomit_type = 'food' WHERE vomit_type IS NULL OR vomit_type = ''")
    for col, ddl in (
        ("volume", "TEXT"),
        ("consistency", "TEXT"),
        ("has_hair", "INTEGER DEFAULT 0"),
        ("has_food_pieces", "INTEGER DEFAULT 0"),
        ("has_blood", "INTEGER DEFAULT 0"),
        ("has_foreign_body", "INTEGER DEFAULT 0"),
    ):
        if col not in v_cols:
            c.execute(f"ALTER TABLE vomits ADD COLUMN {col} {ddl}")

    if c.execute("SELECT COUNT(*) AS cnt FROM manufacturers").fetchone()["cnt"] == 0:
        default_data = {
            "MAC's": ["Rind & Hühnerherzen", "Ente, Pute & Huhn", "Lachs & Huhn"],
            "Mjamjam": ["Saftiges Huhn an Möhrchen", "Känguru pur", "Insekt & Huhn"],
            "Catz Finefood": ["Geflügel", "Wild & Rotbarsch", "Lamm & Kaninchen"],
            "Animonda Carny": ["Rind pur", "Rind + Huhn", "Multifleisch-Cocktail"],
        }
        for man_name, food_list in default_data.items():
            c.execute("INSERT INTO manufacturers (name) VALUES (?)", (man_name,))
            man_id = c.lastrowid
            for f_name in food_list:
                c.execute("INSERT INTO foods (manufacturer_id, name) VALUES (?, ?)", (man_id, f_name))

    for k, v in {"language": "de", "rating_3": "Weggeatmet", "rating_2": "Okay",
                 "rating_1": "Verweigert", "setup_completed": "0"}.items():
        c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)", (k, v))

    # Katzen aus der Historie übernehmen (Upgrade-Fall)
    cat_cnt = c.execute("SELECT COUNT(*) AS cnt FROM cats").fetchone()["cnt"]
    feed_cnt = c.execute("SELECT COUNT(*) AS cnt FROM feedings").fetchone()["cnt"]
    vomit_cnt = c.execute("SELECT COUNT(*) AS cnt FROM vomits").fetchone()["cnt"]
    if cat_cnt == 0 and (feed_cnt > 0 or vomit_cnt > 0):
        existing = set()
        for tbl in ("feedings", "vomits"):
            for r in c.execute(f"SELECT DISTINCT cat_name FROM {tbl}").fetchall():
                if r["cat_name"] and r["cat_name"] != "Unbekannt":
                    existing.add(r["cat_name"])
        for cname in sorted(existing):
            c.execute("INSERT OR IGNORE INTO cats (name) VALUES (?)", (cname,))
        if existing:
            c.execute("UPDATE settings SET value = '1' WHERE key = 'setup_completed'")

    conn.commit()
    conn.close()


init_db()
migrate()                       # Tierarten, Reihenfolge, kind-Spalten, Spuck-Kategorien, Bewertungsstufen
app.include_router(extras_router)
migrate_health()                # Geburtstag, Gesundheitsfelder und -werte
app.include_router(health_router)
migrate_meds()                  # Präparate (Medikamente, Pasten, Pulver, Supplemente)
app.include_router(meds_router)
migrate_cats()                  # erweiterte Tier-Stammdaten (nach migrate_health)
app.include_router(cats_router)
migrate_findings()              # Kot (Bristol) und Befunde mit Fotos (Haut, Wunden, Ohren)
app.include_router(findings_router)
migrate_events()                # Kontext-Ereignisse (Event-Overlays im Zeitstrahl & TA-Bericht)
app.include_router(events_router)
app.include_router(gallery_router)  # Foto-Vergleichs-Timeline (Spuck- & Kot-Fotos)
migrate_vets()                  # Tierarztpraxen (Adressbuch) + Zuordnung zu den Tieren
app.include_router(vets_router)
app.include_router(features_router)   # Funktionen ein-/ausschalten + Erst-Auswahl (pro Benutzer)
migrate_features()
migrate_inventory()             # Bestandsverwaltung (Futter & Snacks, Bewegungsverlauf, Einstellungen)
app.include_router(inventory_router)
migrate_nutrition()             # Kalorien/NFE-Rechner, Barcode/EAN, Preis- & Rezeptur-Tracker
app.include_router(nutrition_router)
migrate_sitter()                # Katzensitter-Notfallpass, Live-Checkliste & 1-Seiten-PDF
app.include_router(sitter_router)
audit.migrate()                 # Spalten created_by / created_by_name (wer hat's eingetragen)
migrate_sync()                  # Sync-Fundament: uid, Feld-Zeitstempel, Trigger (muss nach allen anderen Migrationen laufen)
app.include_router(sync_router)  # /api/sync, /api/media


def _enable_wal():
    """WAL-Modus: Lesen blockiert nicht mehr durch Schreiben, Schreibvorgänge sind schneller."""
    try:
        conn = sqlite3.connect(DB_PATH)
        conn.execute("PRAGMA journal_mode = WAL")
        conn.close()
    except sqlite3.Error:
        pass


_enable_wal()
app.add_middleware(GZipMiddleware, minimum_size=1024)   # JSON/HTML/JS komprimiert übertragen (deutlich weniger Daten)


@app.get("/api/bootstrap")
def bootstrap(request: Request):
    """Alle Daten, die die App beim Laden braucht, in EINER Antwort (statt ~18 einzelner Abfragen)."""
    return {
        "animals": extras_m.animals(),
        "food": extras_m.catalog("food"), "snack": extras_m.catalog("snack"), "drink": extras_m.catalog("drink"),
        "feedings": get_feedings(limit=5000),
        "vomits": get_vomits(limit=2000),
        "vomit_types": extras_m.vomit_types(include_hidden=True),
        "rating_levels": extras_m.rating_levels(),
        "default_drink": extras_m.get_default_drink(),
        "meds": meds_m.list_meds(), "med_logs": meds_m.list_logs(limit=5000),
        "findings": findings_m.list_findings(kind=None, limit=3000),
        "features": features_m.read_features(request),
        "health_overview": health_m.overview(),
        "health_values": health_m.list_values(limit=5000, cat_id=None),
        "profiles": cats_m.profiles(),
        "vaccinations": health_m.list_vaccinations(cat_id=None),
        "treatments": health_m.list_treatments(cat_id=None, active=None),
        "vets": list_vets(),
        "vaccine_types": health_m.list_vaccine_types(),
        "inventory": inventory_m.bootstrap_data(),
        "context_events": events_m.list_events(limit=2000),
        "calendar": calendar_m.get_calendar_settings(request),
        "food_details": nutrition_m.list_food_details(),
        "food_recipes": nutrition_m.list_food_recipes(),
        "sitter": sitter_m.sitter_overview(),
    }
app.include_router(push_router)  # Push-Erinnerung (braucht das Paket "pywebpush")
app.include_router(report_router)  # Bericht-Export mit Mehrfachauswahl (Futter, Snacks, Getränke, Spucken, Gesundheit)
app.include_router(analytics_router)  # Verhaltens- & Akzeptanz-Analytics (Block 2)
app.include_router(calendar_router)  # Automatischer Kalender-Sync & .ics-Feed


@app.on_event("startup")
async def _start_push_scheduler():
    start_scheduler()


# ======================= BENUTZER & LOGIN =======================

COOKIE = "cft_session"
SESSION_DAYS = 400                      # so lange bleibt ein Gerät angemeldet
OPEN_PATHS = {"/api/auth/status", "/api/login", "/api/setup-admin"}


def init_auth_tables():
    conn = get_db()
    conn.execute("""CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL,
        pw_hash TEXT NOT NULL, is_admin INTEGER DEFAULT 0, prefs TEXT DEFAULT '{}')""")
    if "media_key" not in {r["name"] for r in conn.execute("PRAGMA table_info(users)")}:
        conn.execute("ALTER TABLE users ADD COLUMN media_key TEXT")   # Lesezugriff auf Fotos für die Android-App (per Adresse)
    conn.execute("""CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created REAL, last_seen REAL)""")
    # Offline-Synchronisation: bereits verarbeitete Anfragen (Kennung vom Gerät), damit nichts doppelt gespeichert wird
    conn.execute("CREATE TABLE IF NOT EXISTS sync_ops (client_id TEXT PRIMARY KEY, created REAL, status INTEGER, body BLOB)")
    conn.execute("DELETE FROM sync_ops WHERE created < ?", (time.time() - 90 * 86400,))
    conn.commit()
    conn.close()


init_auth_tables()


def hash_pw(pw: str) -> str:
    salt = secrets.token_bytes(16)
    return salt.hex() + ":" + hashlib.scrypt(pw.encode(), salt=salt, n=2**14, r=8, p=1).hex()


def check_pw(pw: str, stored: str) -> bool:
    salt, h = stored.split(":")
    test = hashlib.scrypt(pw.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1).hex()
    return hmac.compare_digest(test, h)


def _th(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _req_token(request: Request) -> Optional[str]:
    """Sitzungs-Token aus dem Cookie (PWA) oder aus dem Header "Authorization: Bearer ..." (Android-App)."""
    token = request.cookies.get(COOKIE)
    if not token:
        auth = request.headers.get("authorization") or ""
        if auth[:7].lower() == "bearer ":
            token = auth[7:].strip() or None
    return token


def current_user(request: Request):
    token = _req_token(request)
    if not token:
        return None
    conn = get_db()
    row = conn.execute("""
        SELECT u.id, u.username, u.is_admin FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.last_seen > ?
    """, (_th(token), time.time() - SESSION_DAYS * 86400)).fetchone()
    if row:
        conn.execute("UPDATE sessions SET last_seen = ? WHERE token_hash = ?", (time.time(), _th(token)))
        conn.commit()
    conn.close()
    return dict(row) if row else None


def _user_by_media_key(key: Optional[str]):
    """Benutzer zu einem Foto-Schlüssel (nur zum Lesen von Fotos; der Schlüssel erlaubt nichts anderes)."""
    if not key or len(key) < 20 or len(key) > 100:
        return None
    conn = get_db()
    rows = conn.execute("SELECT id, username, is_admin, media_key FROM users WHERE media_key IS NOT NULL").fetchall()
    conn.close()
    for r in rows:
        if hmac.compare_digest(r["media_key"], key):
            return {"id": r["id"], "username": r["username"], "is_admin": r["is_admin"]}
    return None


@app.middleware("http")
async def require_login(request: Request, call_next):
    p = request.url.path
    if (p.startswith("/api/") or p.startswith("/uploads/")) and p not in OPEN_PATHS:
        user = current_user(request)
        if not user and request.method == "GET" and (p.startswith("/uploads/") or p.startswith("/api/media/")):
            user = _user_by_media_key(request.query_params.get("k"))   # <img> kann keinen Authorization-Header senden
        if not user:
            return JSONResponse({"detail": "Nicht angemeldet"}, status_code=401)
        request.state.user = user
        audit.set_user(user)
    cid = request.headers.get("x-client-id")
    if cid and p.startswith("/api/") and request.method in ("POST", "PUT", "DELETE") and 8 <= len(cid) <= 80:
        conn = get_db()
        row = conn.execute("SELECT status, body FROM sync_ops WHERE client_id = ?", (cid,)).fetchone()
        conn.close()
        if row:   # dieselbe Anfrage wurde schon verarbeitet (z. B. Verbindungsabbruch nach dem Speichern): gleiche Antwort, nichts doppelt
            return Response(content=row["body"], status_code=row["status"], media_type="application/json", headers={"X-Replayed": "1"})
        response = await call_next(request)
        body = b"".join([chunk async for chunk in response.body_iterator])
        if response.status_code < 300:
            conn = get_db()
            conn.execute("INSERT OR IGNORE INTO sync_ops (client_id, created, status, body) VALUES (?, ?, ?, ?)", (cid, time.time(), response.status_code, body))
            conn.commit()
            conn.close()
        return Response(content=body, status_code=response.status_code, media_type=response.media_type or "application/json")
    return await call_next(request)


class Credentials(BaseModel):
    username: str
    password: str
    token: bool = False   # True: Sitzungs-Token zusätzlich in der Antwort liefern (für die Android-App)


def _new_session(user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    conn = get_db()
    conn.execute("INSERT INTO sessions (token_hash, user_id, created, last_seen) VALUES (?, ?, ?, ?)",
                 (_th(token), user_id, time.time(), time.time()))
    conn.commit()
    conn.close()
    return token


def _set_cookie(response: Response, request: Request, token: str):
    response.set_cookie(COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True,
                        samesite="lax", secure=request.url.scheme == "https")


@app.get("/api/auth/status")
def auth_status(request: Request, response: Response):
    conn = get_db()
    n = conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"]
    conn.close()
    user = current_user(request)
    if user and request.cookies.get(COOKIE):  # Cookie bei jedem App-Start verlängern
        _set_cookie(response, request, request.cookies.get(COOKIE))
    return {"needs_setup": n == 0, "user": user}


@app.get("/api/auth/media-key")
def media_key(request: Request):
    """Liefert (und erzeugt bei Bedarf) den Foto-Schlüssel des angemeldeten Benutzers."""
    uid = request.state.user["id"]
    conn = get_db()
    row = conn.execute("SELECT media_key FROM users WHERE id = ?", (uid,)).fetchone()
    key = row["media_key"] if row and row["media_key"] else secrets.token_urlsafe(24)
    conn.execute("UPDATE users SET media_key = ? WHERE id = ?", (key, uid))
    conn.commit()
    conn.close()
    return {"key": key}


@app.post("/api/setup-admin")
def setup_admin(data: Credentials, request: Request, response: Response):
    conn = get_db()
    if conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"] > 0:
        conn.close()
        raise HTTPException(status_code=403, detail="Einrichtung bereits abgeschlossen")
    name = data.username.strip()
    if not name or len(data.password) < 8:
        conn.close()
        raise HTTPException(status_code=400, detail="Name angeben, Passwort mind. 8 Zeichen")
    cur = conn.execute("INSERT INTO users (username, pw_hash, is_admin) VALUES (?, ?, 1)", (name, hash_pw(data.password)))
    conn.commit()
    uid = cur.lastrowid
    conn.close()
    _set_cookie(response, request, _new_session(uid))
    return {"status": "ok"}


@app.post("/api/login")
def login(data: Credentials, request: Request, response: Response):
    conn = get_db()
    row = conn.execute("SELECT id, pw_hash FROM users WHERE username = ?", (data.username.strip(),)).fetchone()
    conn.close()
    if not row or not check_pw(data.password, row["pw_hash"]):
        time.sleep(0.6)  # bremst Durchprobieren; zusätzlich Rate-Limit im Reverse Proxy empfohlen
        raise HTTPException(status_code=401, detail="Name oder Passwort falsch")
    new_token = _new_session(row["id"])
    _set_cookie(response, request, new_token)
    return {"status": "ok", "token": new_token} if data.token else {"status": "ok"}


@app.post("/api/logout")
def logout(request: Request, response: Response):
    token = _req_token(request)
    if token:
        conn = get_db()
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_th(token),))
        conn.commit()
        conn.close()
    response.delete_cookie(COOKIE)
    return {"status": "ok"}


@app.post("/api/users")
def create_user(data: Credentials, request: Request):
    if not request.state.user["is_admin"]:
        raise HTTPException(status_code=403, detail="Nur für Administratoren")
    name = data.username.strip()
    if not name or len(data.password) < 8:
        raise HTTPException(status_code=400, detail="Name angeben, Passwort mind. 8 Zeichen")
    conn = get_db()
    try:
        conn.execute("INSERT INTO users (username, pw_hash) VALUES (?, ?)", (name, hash_pw(data.password)))
        conn.commit()
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=400, detail="Benutzer existiert bereits")
    finally:
        conn.close()
    return {"status": "ok"}


class UserUpdate(BaseModel):
    username: Optional[str] = None
    password: Optional[str] = None
    is_admin: Optional[bool] = None


def _admin_only(request: Request):
    if not request.state.user["is_admin"]:
        raise HTTPException(status_code=403, detail="Nur für Administratoren")


@app.get("/api/users")
def list_users(request: Request):
    _admin_only(request)
    conn = get_db()
    rows = conn.execute("SELECT id, username, is_admin FROM users ORDER BY username COLLATE NOCASE").fetchall()
    conn.close()
    return [{"id": r["id"], "username": r["username"], "is_admin": bool(r["is_admin"])} for r in rows]


@app.put("/api/users/{uid}")
def update_user(uid: int, data: UserUpdate, request: Request):
    """Name, Passwort und Administrator-Recht ändern. Ein neues Passwort meldet alle anderen Geräte dieses Benutzers ab."""
    _admin_only(request)
    sent = data.model_dump(exclude_unset=True) if hasattr(data, "model_dump") else data.dict(exclude_unset=True)
    conn = get_db()
    row = conn.execute("SELECT id, is_admin FROM users WHERE id = ?", (uid,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Benutzer nicht gefunden")
    upd = {}
    if "username" in sent:
        name = (sent["username"] or "").strip()
        if not name:
            conn.close()
            raise HTTPException(status_code=400, detail="Name darf nicht leer sein")
        upd["username"] = name[:60]
    if sent.get("password"):
        if len(sent["password"]) < 8:
            conn.close()
            raise HTTPException(status_code=400, detail="Passwort mind. 8 Zeichen")
        upd["pw_hash"] = hash_pw(sent["password"])
    if "is_admin" in sent:
        if not sent["is_admin"] and row["is_admin"]:
            if conn.execute("SELECT COUNT(*) AS n FROM users WHERE is_admin = 1").fetchone()["n"] <= 1:
                conn.close()
                raise HTTPException(status_code=400, detail="Mindestens ein Administrator muss bestehen bleiben")
        upd["is_admin"] = 1 if sent["is_admin"] else 0
    try:
        if upd:
            cols = ", ".join(f"{k} = ?" for k in upd)   # Spaltennamen stammen aus dem Code, nicht vom Client
            conn.execute(f"UPDATE users SET {cols} WHERE id = ?", (*upd.values(), uid))
            if "pw_hash" in upd:
                conn.execute("UPDATE users SET media_key = NULL WHERE id = ?", (uid,))
                keep = _th(_req_token(request) or "") if uid == request.state.user["id"] else ""
                conn.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (uid, keep))
            conn.commit()
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=400, detail="Benutzer existiert bereits")
    finally:
        conn.close()
    return {"status": "ok"}


@app.delete("/api/users/{uid}")
def delete_user(uid: int, request: Request):
    """Löscht das Konto samt Sitzungen und Push-Abos. Bereits erfasste Einträge behalten den Namen des Erstellers."""
    _admin_only(request)
    if uid == request.state.user["id"]:
        raise HTTPException(status_code=400, detail="Du kannst dein eigenes Konto nicht löschen")
    conn = get_db()
    row = conn.execute("SELECT id, is_admin FROM users WHERE id = ?", (uid,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Benutzer nicht gefunden")
    if row["is_admin"] and conn.execute("SELECT COUNT(*) AS n FROM users WHERE is_admin = 1").fetchone()["n"] <= 1:
        conn.close()
        raise HTTPException(status_code=400, detail="Mindestens ein Administrator muss bestehen bleiben")
    for tbl, col in (("sessions", "user_id"), ("push_subs", "user_id"), ("user_features", "user_id")):
        try:
            conn.execute(f"DELETE FROM {tbl} WHERE {col} = ?", (uid,))
        except sqlite3.OperationalError:   # Tabelle existiert (noch) nicht
            pass
    conn.execute("DELETE FROM users WHERE id = ?", (uid,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


class PasswordChange(BaseModel):
    current: str
    new: str


@app.put("/api/me/password")
def change_own_password(data: PasswordChange, request: Request):
    """Jeder Benutzer ändert sein eigenes Passwort. Alle anderen Geräte dieses Kontos werden abgemeldet."""
    if len(data.new) < 8:
        raise HTTPException(status_code=400, detail="Neues Passwort mind. 8 Zeichen")
    uid = request.state.user["id"]
    conn = get_db()
    row = conn.execute("SELECT pw_hash FROM users WHERE id = ?", (uid,)).fetchone()
    if not row or not check_pw(data.current, row["pw_hash"]):
        conn.close()
        time.sleep(0.6)
        raise HTTPException(status_code=400, detail="Aktuelles Passwort ist falsch")
    conn.execute("UPDATE users SET pw_hash = ?, media_key = NULL WHERE id = ?", (hash_pw(data.new), uid))
    conn.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (uid, _th(_req_token(request) or "")))
    conn.commit()
    conn.close()
    return {"status": "ok"}


@app.get("/api/prefs")
def get_prefs(request: Request):
    conn = get_db()
    row = conn.execute("SELECT prefs FROM users WHERE id = ?", (request.state.user["id"],)).fetchone()
    conn.close()
    return json.loads(row["prefs"] or "{}")


@app.put("/api/prefs")
def put_prefs(prefs: dict, request: Request):
    raw = json.dumps(prefs)
    if len(raw) > 100_000:
        raise HTTPException(status_code=413, detail="Einstellungen zu groß")
    conn = get_db()
    conn.execute("UPDATE users SET prefs = ? WHERE id = ?", (raw, request.state.user["id"]))
    conn.commit()
    conn.close()
    return {"status": "ok"}


# ======================= PYDANTIC MODELLE =======================

class SettingsUpdate(BaseModel):
    language: Optional[str] = None
    rating_3: Optional[str] = None
    rating_2: Optional[str] = None
    rating_1: Optional[str] = None
    setup_completed: Optional[str] = None
    inventory_enabled_food: Optional[object] = None
    inventory_enabled_snacks: Optional[object] = None

class InitialSetupPayload(BaseModel):
    language: str
    cats: List[str]

class CatCreate(BaseModel):
    name: str

class CatUpdate(BaseModel):
    name: str

class ManufacturerCreate(BaseModel):
    name: str

class ManufacturerUpdate(BaseModel):
    name: str

class FoodCreate(BaseModel):
    manufacturer_id: int
    name: str

class FoodUpdate(BaseModel):
    manufacturer_id: int
    name: str

class FeedingBatchPayload(BaseModel):
    cat_ratings: Dict[str, int]
    manufacturer_id: int
    food_id: int
    notes: Optional[str] = ""
    timestamp: Optional[str] = None
    kind: Optional[str] = "food"        # food | snack | drink
    portion_per_pet: Optional[float] = None
    cat_portions: Optional[Dict[str, Optional[float]]] = None


# ======================= SETTINGS & ERST-SETUP =======================

@app.get("/api/settings")
def get_settings():
    conn = get_db()
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    conn.close()
    return {r["key"]: r["value"] for r in rows}


@app.put("/api/settings")
def update_settings(data: SettingsUpdate):
    conn = get_db()
    for k, v in data.dict(exclude_unset=True).items():
        if v is not None:
            if k in ("inventory_enabled_food", "inventory_enabled_snacks"):
                val = "1" if inventory_m.parse_bool_setting(v) else "0"
            else:
                val = str(v).strip()
            conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (k, val))
    conn.commit()
    conn.close()
    return get_settings()


@app.post("/api/setup")
def complete_initial_setup(data: InitialSetupPayload):
    clean = [x.strip() for x in data.cats if x.strip()]
    if not clean:
        raise HTTPException(status_code=400, detail="Mindestens ein Tier angeben")
    conn = get_db()
    c = conn.cursor()
    lang = "en" if data.language == "en" else "de"
    c.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('language', ?)", (lang,))
    for cname in clean:
        c.execute("INSERT OR IGNORE INTO cats (name) VALUES (?)", (cname,))
    c.execute("UPDATE cats SET sort = id WHERE sort IS NULL OR sort = 0")
    c.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('setup_completed', '1')")
    conn.commit()
    conn.close()
    return {"status": "ok"}


# ======================= TIERE (Tabelle "cats") =======================

@app.get("/api/cats")
def get_cats():
    conn = get_db()
    rows = conn.execute("SELECT id, name, species FROM cats ORDER BY sort, id").fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/cats")
def create_cat(data: CatCreate):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name darf nicht leer sein")
    conn = get_db()
    c = conn.cursor()
    try:
        c.execute("INSERT INTO cats (name, sort) VALUES (?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM cats))", (name,))
        conn.commit()
        new_id = c.lastrowid
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Tier existiert bereits")
    conn.close()
    return {"id": new_id, "name": name}


@app.put("/api/cats/{cat_id}")
def update_cat(cat_id: int, data: CatUpdate):
    new_name = data.name.strip()
    if not new_name:
        raise HTTPException(status_code=400, detail="Name darf nicht leer sein")
    conn = get_db()
    c = conn.cursor()
    row = c.execute("SELECT name FROM cats WHERE id = ?", (cat_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Tier nicht gefunden")
    old_name = row["name"]
    try:
        c.execute("UPDATE cats SET name = ? WHERE id = ?", (new_name, cat_id))
        c.execute("UPDATE feedings SET cat_name = ? WHERE cat_name = ?", (new_name, old_name))
        c.execute("UPDATE vomits SET cat_name = ? WHERE cat_name = ?", (new_name, old_name))
        c.execute("UPDATE med_logs SET cat_name = ? WHERE cat_name = ?", (new_name, old_name))
        c.execute("UPDATE findings SET cat_name = ? WHERE cat_name = ?", (new_name, old_name))
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Ein Tier mit diesem Namen existiert bereits")
    conn.close()
    return {"status": "ok", "id": cat_id, "name": new_name}


@app.delete("/api/cats/{cat_id}")
def delete_cat(cat_id: int):
    # Entfernt das Tier nur aus der aktiven Auswahl; die Historie bleibt erhalten.
    conn = get_db()
    conn.execute("DELETE FROM cats WHERE id = ?", (cat_id,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


# ======================= HERSTELLER & SORTEN =======================

@app.get("/api/manufacturers")
def get_manufacturers():
    conn = get_db()
    rows = conn.execute("SELECT id, name, kind FROM manufacturers ORDER BY name COLLATE NOCASE").fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/manufacturers")
def create_manufacturer(data: ManufacturerCreate):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name darf nicht leer sein")
    conn = get_db()
    c = conn.cursor()
    try:
        c.execute("INSERT INTO manufacturers (name) VALUES (?)", (name,))
        conn.commit()
        new_id = c.lastrowid
    except sqlite3.IntegrityError:
        row = c.execute("SELECT id FROM manufacturers WHERE name = ? AND kind = 'food'", (name,)).fetchone()
        new_id = row["id"] if row else None
    finally:
        conn.close()
    return {"id": new_id, "name": name}


@app.put("/api/manufacturers/{man_id}")
def update_manufacturer(man_id: int, data: ManufacturerUpdate):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name darf nicht leer sein")
    conn = get_db()
    c = conn.cursor()
    row = c.execute("SELECT name FROM manufacturers WHERE id = ?", (man_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Hersteller nicht gefunden")
    try:
        c.execute("UPDATE manufacturers SET name = ? WHERE id = ?", (name, man_id))
        c.execute("UPDATE feedings SET manufacturer_name = ? WHERE manufacturer_id = ? OR (manufacturer_name = ? "
                  "AND COALESCE(kind, 'food') = (SELECT COALESCE(kind, 'food') FROM manufacturers WHERE id = ?))",
                  (name, man_id, row["name"], man_id))
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Hersteller existiert bereits")
    conn.close()
    return {"status": "ok", "id": man_id, "name": name}


@app.delete("/api/manufacturers/{man_id}")
def delete_manufacturer(man_id: int):
    conn = get_db()
    conn.execute("DELETE FROM foods WHERE manufacturer_id = ?", (man_id,))
    conn.execute("DELETE FROM manufacturers WHERE id = ?", (man_id,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


@app.get("/api/foods")
def get_foods():
    conn = get_db()
    rows = conn.execute("SELECT id, manufacturer_id, name FROM foods ORDER BY name COLLATE NOCASE").fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/foods")
def create_food(data: FoodCreate):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name darf nicht leer sein")
    conn = get_db()
    c = conn.cursor()
    try:
        c.execute("INSERT INTO foods (manufacturer_id, name) VALUES (?, ?)", (data.manufacturer_id, name))
        conn.commit()
        new_id = c.lastrowid
    except sqlite3.IntegrityError:
        row = c.execute("SELECT id FROM foods WHERE manufacturer_id = ? AND name = ?", (data.manufacturer_id, name)).fetchone()
        new_id = row["id"] if row else None
    finally:
        conn.close()
    return {"id": new_id, "manufacturer_id": data.manufacturer_id, "name": name}


@app.put("/api/foods/{food_id}")
def update_food(food_id: int, data: FoodUpdate):
    name = data.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="Name darf nicht leer sein")
    conn = get_db()
    c = conn.cursor()
    row = c.execute("SELECT name FROM foods WHERE id = ?", (food_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Sorte nicht gefunden")
    try:
        c.execute("UPDATE foods SET name = ?, manufacturer_id = ? WHERE id = ?", (name, data.manufacturer_id, food_id))
        c.execute("UPDATE feedings SET food_name = ?, manufacturer_id = ? WHERE food_id = ? OR food_name = ?",
                  (name, data.manufacturer_id, food_id, row["name"]))
        conn.commit()
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Diese Sorte existiert bereits")
    conn.close()
    return {"status": "ok", "id": food_id, "name": name}


@app.delete("/api/foods/{food_id}")
def delete_food(food_id: int):
    conn = get_db()
    conn.execute("DELETE FROM foods WHERE id = ?", (food_id,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


# ======================= FÜTTERUNGEN (Futter, Snacks, Getränke) =======================

def _write_feedings(c, batch_id: str, data: FeedingBatchPayload, creator=None, inv_info=None):
    man = c.execute("SELECT name FROM manufacturers WHERE id = ?", (data.manufacturer_id,)).fetchone()
    food = c.execute("SELECT name FROM foods WHERE id = ?", (data.food_id,)).fetchone()
    if not man or not food:
        raise HTTPException(status_code=400, detail="Hersteller oder Sorte ungültig")
    top = max_score()
    if any(not 1 <= r <= top for r in data.cat_ratings.values()):
        raise HTTPException(status_code=400, detail=f"Bewertung muss zwischen 1 und {top} liegen")
    ts = data.timestamp or datetime.now().strftime("%Y-%m-%dT%H:%M")
    kind = data.kind if data.kind in KINDS else "food"
    ids = []
    uid, uname = creator if creator else audit.who()
    tracked = 1 if (inv_info and inv_info.get("tracked")) else 0
    row_portions = (inv_info.get("row_portions_h") or {}) if tracked else {}
    row_deds = (inv_info.get("row_deductions_h") or {}) if tracked else {}
    for cat_name, rating in data.cat_ratings.items():
        portion_h = row_portions.get(cat_name) if tracked else None
        req_per_row_h = portion_h if (tracked and portion_h is not None) else 0
        ded_h = row_deds.get(cat_name, 0) if tracked else 0
        c.execute("""
            INSERT INTO feedings (batch_id, cat_name, manufacturer_id, food_id, manufacturer_name,
                                  food_name, rating, notes, timestamp, kind, created_by, created_by_name,
                                  portion_per_pet_h, inventory_requested_h, inventory_deducted_h, inventory_tracked)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (batch_id, cat_name, data.manufacturer_id, data.food_id, man["name"], food["name"],
              rating, data.notes, ts, kind, uid, uname, portion_h, req_per_row_h, ded_h, tracked))
        ids.append(c.lastrowid)
    return ids


@app.get("/api/feedings")
def get_feedings(limit: int = 1000, kind: Optional[str] = None):
    conn = get_db()
    if kind in KINDS:
        rows = conn.execute("SELECT * FROM feedings WHERE kind = ? ORDER BY timestamp DESC, id DESC LIMIT ?",
                            (kind, limit)).fetchall()
    else:
        rows = conn.execute("SELECT * FROM feedings ORDER BY timestamp DESC, id DESC LIMIT ?", (limit,)).fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/feedings")
def create_feeding(data: FeedingBatchPayload):
    if not data.cat_ratings:
        raise HTTPException(status_code=400, detail="Mindestens ein Tier auswählen")
    conn = get_db()
    events = []
    inv_info = {}
    try:
        c = conn.cursor()
        batch_id = str(uuid.uuid4())
        kind = data.kind if data.kind in KINDS else "food"
        man = c.execute("SELECT name FROM manufacturers WHERE id = ?", (data.manufacturer_id,)).fetchone()
        food = c.execute("SELECT name FROM foods WHERE id = ?", (data.food_id,)).fetchone()
        if not man or not food:
            raise HTTPException(status_code=400, detail="Hersteller oder Sorte ungültig")
        top = max_score()
        if any(not 1 <= r <= top for r in data.cat_ratings.values()):
            raise HTTPException(status_code=400, detail=f"Bewertung muss zwischen 1 und {top} liegen")
        inv_info, events = inventory_m.apply_feeding_deduction(
            c,
            food_id=data.food_id,
            kind=kind,
            cat_names=list(data.cat_ratings.keys()),
            portion_per_pet=data.portion_per_pet,
            cat_portions=data.cat_portions,
            batch_id=batch_id,
        )
        ids = _write_feedings(c, batch_id, data, inv_info=inv_info)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    alerts = inventory_m.notify_events(events) if events else []
    res = {"status": "ok", "batch_id": batch_id, "created": ids}
    if inv_info.get("tracked"):
        res["inventory"] = inventory_m.format_feeding_inventory_response(inv_info, alerts)
    return res


@app.put("/api/feedings/batch/{batch_id}")
def update_feeding_batch(batch_id: str, data: FeedingBatchPayload):
    """Bearbeitet eine Runde. Vorhandene Zeilen werden aktualisiert (stabile Kennung für den Sync), entfernte Tiere
    gelöscht, neue Tiere ergänzt. Der ursprüngliche Ersteller bleibt erhalten. Bestandsänderungen laufen atomar mit."""
    if not data.cat_ratings:
        raise HTTPException(status_code=400, detail="Mindestens ein Tier auswählen")
    conn = get_db()
    events = []
    inv_info = {}
    try:
        c = conn.cursor()
        man = c.execute("SELECT name FROM manufacturers WHERE id = ?", (data.manufacturer_id,)).fetchone()
        food = c.execute("SELECT name FROM foods WHERE id = ?", (data.food_id,)).fetchone()
        if not man or not food:
            raise HTTPException(status_code=400, detail="Hersteller oder Sorte ungültig")
        top = max_score()
        if any(not 1 <= r <= top for r in data.cat_ratings.values()):
            raise HTTPException(status_code=400, detail=f"Bewertung muss zwischen 1 und {top} liegen")
        old = c.execute(
            """SELECT id, cat_name, food_id, kind, portion_per_pet_h, inventory_deducted_h,
                      inventory_tracked, created_by, created_by_name
               FROM feedings WHERE batch_id = ? ORDER BY id""",
            (batch_id,),
        ).fetchall()
        existing = {r["cat_name"]: r["id"] for r in old}
        ts = data.timestamp or datetime.now().strftime("%Y-%m-%dT%H:%M")
        kind = data.kind if data.kind in KINDS else "food"
        creator = (old[0]["created_by"], old[0]["created_by_name"]) if old else None

        inv_info, events = inventory_m.apply_feeding_update(
            c,
            batch_id=batch_id,
            old_rows=old,
            new_food_id=data.food_id,
            new_kind=kind,
            cat_names=list(data.cat_ratings.keys()),
            portion_per_pet=data.portion_per_pet,
            cat_portions=data.cat_portions,
            creator=creator,
        )
        tracked = 1 if inv_info.get("tracked") else 0
        row_portions = (inv_info.get("row_portions_h") or {}) if tracked else {}
        row_deds = (inv_info.get("row_deductions_h") or {}) if tracked else {}

        for cat_name, rating in data.cat_ratings.items():
            if cat_name in existing:
                portion_h = row_portions.get(cat_name) if tracked else None
                req_per_row_h = portion_h if (tracked and portion_h is not None) else 0
                ded_h = row_deds.get(cat_name, 0) if tracked else 0
                c.execute("""UPDATE feedings SET manufacturer_id = ?, food_id = ?, manufacturer_name = ?, food_name = ?,
                             rating = ?, notes = ?, timestamp = ?, kind = ?,
                             portion_per_pet_h = ?, inventory_requested_h = ?, inventory_deducted_h = ?, inventory_tracked = ?
                             WHERE id = ?""",
                          (data.manufacturer_id, data.food_id, man["name"], food["name"], rating, data.notes, ts, kind,
                           portion_h, req_per_row_h, ded_h, tracked, existing[cat_name]))
        for cat_name, rid in existing.items():
            if cat_name not in data.cat_ratings:
                c.execute("DELETE FROM feedings WHERE id = ?", (rid,))
        added = {n: r for n, r in data.cat_ratings.items() if n not in existing}
        if added:
            sub = FeedingBatchPayload(cat_ratings=added, manufacturer_id=data.manufacturer_id, food_id=data.food_id,
                                      notes=data.notes, timestamp=ts, kind=kind, portion_per_pet=data.portion_per_pet,
                                      cat_portions=data.cat_portions)
            _write_feedings(c, batch_id, sub, creator, inv_info=inv_info)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    alerts = inventory_m.notify_events(events) if events else []
    res = {"status": "ok"}
    if inv_info.get("tracked"):
        res["inventory"] = inventory_m.format_feeding_inventory_response(inv_info, alerts)
    return res


@app.delete("/api/feedings/batch/{batch_id}")
def delete_feeding_batch(batch_id: str):
    conn = get_db()
    try:
        c = conn.cursor()
        old = c.execute(
            """SELECT id, food_id, inventory_deducted_h, inventory_tracked, created_by, created_by_name
               FROM feedings WHERE batch_id = ? ORDER BY id""",
            (batch_id,),
        ).fetchall()
        inventory_m.apply_feeding_delete(c, batch_id=batch_id, old_rows=old)
        c.execute("DELETE FROM feedings WHERE batch_id = ?", (batch_id,))
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    return {"status": "deleted"}


# ======================= SPUCK-TRACKER (12h-Korrelation) =======================

def get_recent_feedings_for_vomit(conn, cat_name: str, vomit_ts_str: str):
    try:
        vomit_dt = datetime.fromisoformat(vomit_ts_str)
    except ValueError:
        return []
    start_str = (vomit_dt - timedelta(hours=12)).strftime("%Y-%m-%dT%H:%M")
    end_str = vomit_dt.strftime("%Y-%m-%dT%H:%M")
    if cat_name in ("Unbekannt", "Unknown"):
        rows = conn.execute("""
            SELECT cat_name, manufacturer_name, food_name, timestamp, kind FROM feedings
            WHERE timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC
        """, (start_str, end_str)).fetchall()
    else:
        rows = conn.execute("""
            SELECT cat_name, manufacturer_name, food_name, timestamp, kind FROM feedings
            WHERE cat_name = ? AND timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC
        """, (cat_name, start_str, end_str)).fetchall()
    return [dict(r) for r in rows]


def _clean_vomit_enum(raw: Optional[str], allowed: tuple, label: str) -> Optional[str]:
    v = (raw or "").strip().lower()
    if not v:
        return None
    if v not in allowed:
        raise HTTPException(status_code=400, detail=f"Ungültiger Wert für {label} (erlaubt: {', '.join(allowed)})")
    return v


def _parse_vomit_flag(raw: Optional[object]) -> int:
    if isinstance(raw, bool):
        return 1 if raw else 0
    if isinstance(raw, (int, float)):
        return 1 if raw != 0 else 0
    return 1 if str(raw or "").strip().lower() in ("1", "true", "yes", "on") else 0


@app.get("/api/vomits")
def get_vomits(limit: int = 200):
    conn = get_db()
    rows = conn.execute("SELECT * FROM vomits ORDER BY timestamp DESC LIMIT ?", (limit,)).fetchall()
    result = []
    for r in rows:
        item = dict(r)
        item["vomit_type"] = item.get("vomit_type") or "food"
        item["volume"] = item.get("volume") or None
        item["consistency"] = item.get("consistency") or None
        for fk in ("has_hair", "has_food_pieces", "has_blood", "has_foreign_body"):
            item[fk] = bool(item.get(fk))
        item["recent_feedings"] = get_recent_feedings_for_vomit(conn, item["cat_name"], item["timestamp"])
        result.append(item)
    conn.close()
    return result


async def _store_image(image: UploadFile) -> str:
    data = await image.read(MAX_VOMIT_BYTES + 1)
    if len(data) > MAX_VOMIT_BYTES:
        raise HTTPException(status_code=413, detail="Foto zu groß (max. 12 MB)")
    ext = _ext_from_bytes(data[:16])
    if not ext:
        raise HTTPException(status_code=400, detail="Nur Fotos im Format JPG, PNG, WebP oder GIF erlaubt")
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    name = f"vomit_{datetime.now().strftime('%Y%m%d_%H%M%S_%f')}{ext}"
    with open(os.path.join(UPLOAD_DIR, name), "wb") as buffer:
        buffer.write(data)
    return f"/uploads/{name}"


def _remove_image(rel_path: Optional[str]):
    path = safe_upload_path(rel_path, UPLOAD_DIR)
    if path and os.path.exists(path):
        try:
            os.remove(path)
        except OSError:
            pass


@app.post("/api/vomits")
async def create_vomit(
    cat_name: str = Form(...),
    vomit_type: Optional[str] = Form("food"),
    timestamp: Optional[str] = Form(None),
    notes: Optional[str] = Form(""),
    volume: Optional[str] = Form(None),
    consistency: Optional[str] = Form(None),
    has_hair: Optional[str] = Form(None),
    has_food_pieces: Optional[str] = Form(None),
    has_blood: Optional[str] = Form(None),
    has_foreign_body: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
):
    ts = timestamp or datetime.now().strftime("%Y-%m-%dT%H:%M")
    v_type = vomit_type if vomit_type in vomit_keys() else "food"
    vol = _clean_vomit_enum(volume, VOMIT_VOLUMES, "volume")
    cons = _clean_vomit_enum(consistency, VOMIT_CONSISTENCIES, "consistency")
    f_hair = _parse_vomit_flag(has_hair)
    f_food = _parse_vomit_flag(has_food_pieces)
    f_blood = _parse_vomit_flag(has_blood)
    f_foreign = _parse_vomit_flag(has_foreign_body)

    img_rel_path = None
    if image and image.filename:
        img_rel_path = await _store_image(image)
    conn = get_db()
    try:
        c = conn.cursor()
        uid, uname = audit.who()
        c.execute(
            "INSERT INTO vomits (cat_name, vomit_type, timestamp, notes, image_path, volume, consistency, "
            "has_hair, has_food_pieces, has_blood, has_foreign_body, created_by, created_by_name) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (cat_name, v_type, ts, notes, img_rel_path, vol, cons,
             f_hair, f_food, f_blood, f_foreign, uid, uname),
        )
        conn.commit()
        new_id = c.lastrowid
    except Exception:
        _remove_image(img_rel_path)
        raise
    finally:
        conn.close()
    return {"status": "ok", "id": new_id}


@app.put("/api/vomits/{vomit_id}")
async def update_vomit(
    vomit_id: int,
    cat_name: str = Form(...),
    vomit_type: Optional[str] = Form("food"),
    timestamp: Optional[str] = Form(None),
    notes: Optional[str] = Form(""),
    volume: Optional[str] = Form(None),
    consistency: Optional[str] = Form(None),
    has_hair: Optional[str] = Form(None),
    has_food_pieces: Optional[str] = Form(None),
    has_blood: Optional[str] = Form(None),
    has_foreign_body: Optional[str] = Form(None),
    remove_image: Optional[str] = Form(None),
    image: Optional[UploadFile] = File(None),
):
    vol = _clean_vomit_enum(volume, VOMIT_VOLUMES, "volume") if volume is not None else None
    cons = _clean_vomit_enum(consistency, VOMIT_CONSISTENCIES, "consistency") if consistency is not None else None
    conn = get_db()
    row = conn.execute("SELECT * FROM vomits WHERE id = ?", (vomit_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Eintrag nicht gefunden")
    # ausgeblendete eigene Kategorien bleiben erlaubt, wenn der Eintrag sie schon hatte
    v_type = vomit_type if (vomit_type in vomit_keys() or vomit_type == row["vomit_type"]) else "food"
    new_vol = vol if volume is not None else row["volume"]
    new_cons = cons if consistency is not None else row["consistency"]
    f_hair = _parse_vomit_flag(has_hair) if has_hair is not None else int(row["has_hair"] or 0)
    f_food = _parse_vomit_flag(has_food_pieces) if has_food_pieces is not None else int(row["has_food_pieces"] or 0)
    f_blood = _parse_vomit_flag(has_blood) if has_blood is not None else int(row["has_blood"] or 0)
    f_foreign = _parse_vomit_flag(has_foreign_body) if has_foreign_body is not None else int(row["has_foreign_body"] or 0)

    img = row["image_path"]
    new_img = None
    try:
        if image and image.filename:          # neues Foto ersetzt das alte
            new_img = await _store_image(image)
            old_img = img
            img = new_img
        elif remove_image == "1":             # Foto entfernen
            old_img = img
            img = None
        else:
            old_img = None
        conn.execute(
            "UPDATE vomits SET cat_name = ?, vomit_type = ?, timestamp = ?, notes = ?, image_path = ?, "
            "volume = ?, consistency = ?, has_hair = ?, has_food_pieces = ?, has_blood = ?, has_foreign_body = ? "
            "WHERE id = ?",
            (cat_name, v_type, timestamp or row["timestamp"], notes or "", img,
             new_vol, new_cons, f_hair, f_food, f_blood, f_foreign, vomit_id),
        )
        conn.commit()
        if old_img:
            _remove_image(old_img)
    except Exception:
        if new_img:
            _remove_image(new_img)
        raise
    finally:
        conn.close()
    return {"status": "ok"}


@app.delete("/api/vomits/{vomit_id}")
def delete_vomit(vomit_id: int):
    conn = get_db()
    row = conn.execute("SELECT image_path FROM vomits WHERE id = ?", (vomit_id,)).fetchone()
    if row and row["image_path"]:
        _remove_image(row["image_path"])
    conn.execute("DELETE FROM vomits WHERE id = ?", (vomit_id,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


# ======================= EXPORT (CSV & PDF-BERICHT) =======================

KIND_DE = {"food": "Futter", "snack": "Snack", "drink": "Getränk"}
KIND_EN = {"food": "Food", "snack": "Snack", "drink": "Drink"}


@app.get("/api/export/db")
def export_db(request: Request):
    """Konsistente Sicherung der kompletten SQLite-Datenbank (nur Administratoren, enthält auch die Benutzerkonten)."""
    if not request.state.user["is_admin"]:
        raise HTTPException(status_code=403, detail="Nur Administratoren")
    import tempfile
    from starlette.background import BackgroundTask
    fd, tmp = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    src = sqlite3.connect(DB_PATH)
    dst = sqlite3.connect(tmp)
    try:
        src.backup(dst)   # sicher auch während die App läuft
    finally:
        dst.close()
        src.close()
    slug = re.sub(r"[^a-z0-9]+", "_", APP_NAME.lower()).strip("_") or "backup"
    filename = f"{slug}_backup_{datetime.now().strftime('%Y-%m-%d_%H%M')}.db"
    return FileResponse(tmp, media_type="application/octet-stream", filename=filename,
                        background=BackgroundTask(os.remove, tmp))


@app.get("/api/export/csv")
def export_csv(kind: Optional[str] = None, lang: Optional[str] = None):
    conn = get_db()
    s_map = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings").fetchall()}
    lang = lang if lang in ("de", "en") else s_map.get("language", "de")
    r_labels = rating_labels()
    if kind in KINDS:
        feedings = conn.execute("SELECT * FROM feedings WHERE kind = ? ORDER BY timestamp DESC, id DESC", (kind,)).fetchall()
    else:
        feedings = conn.execute("SELECT * FROM feedings ORDER BY timestamp DESC, id DESC").fetchall()
    vomits = conn.execute("SELECT * FROM vomits ORDER BY timestamp DESC").fetchall()
    conn.close()

    rel = relevant_keys()
    food_vomits = []
    for v in vomits:
        vtype = v["vomit_type"] or "food"
        if vtype in rel:
            try:
                food_vomits.append((v["cat_name"], datetime.fromisoformat(v["timestamp"]), vtype, v["timestamp"]))
            except ValueError:
                pass

    out = io.StringIO()
    out.write("\ufeff")  # BOM für Excel
    w = csv.writer(out, delimiter=";")
    if lang == "en":
        w.writerow(["Date", "Time", "Batch_ID", "Type", "Brand", "Variety", "Animal", "Rating_Score",
                    "Rating_Label", "Notes", "Food_Vomit_Within_12h", "Entered_by"])
    else:
        w.writerow(["Datum", "Uhrzeit", "Batch_ID", "Art", "Hersteller", "Sorte", "Tier", "Bewertung_Score",
                    "Bewertung_Text", "Notiz", "Futter_Erbrochen_12h", "Eingetragen_von"])
    names = KIND_EN if lang == "en" else KIND_DE
    for f in feedings:
        ts = f["timestamp"] or ""
        hit = "No" if lang == "en" else "Nein"
        try:
            f_dt = datetime.fromisoformat(ts)
            for v_cat, v_dt, v_type, v_ts in food_vomits:
                if v_cat in (f["cat_name"], "Unbekannt", "Unknown") and 0 <= (v_dt - f_dt).total_seconds() / 3600.0 <= 12:
                    hit = f"{'Yes' if lang == 'en' else 'Ja'} ({v_ts[11:16]} - {vomit_label(v_type, lang)})"
                    break
        except ValueError:
            pass
        w.writerow([ts[:10], ts[11:16] if len(ts) >= 16 else "", f["batch_id"] or "",
                    names.get(f["kind"] or "food", ""), f["manufacturer_name"], f["food_name"], f["cat_name"],
                    f["rating"], r_labels.get(f["rating"], str(f["rating"])), f["notes"] or "", hit, f["created_by_name"] or ""])
    slug = re.sub(r"[^a-z0-9]+", "_", APP_NAME.lower()).strip("_") or "export"
    filename = f"{slug}_export_{datetime.now().strftime('%Y-%m-%d')}.csv"
    return StreamingResponse(iter([out.getvalue()]), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": f'attachment; filename="{filename}"'})


# REPORT_CSS (App-Design) kommt aus report.py


@app.get("/api/export/pdf", response_class=HTMLResponse)
def export_pdf_report(hide_deleted: bool = False, kind: str = "food", lang: Optional[str] = None):
    kind = kind if kind in KINDS else "food"
    conn = get_db()
    s_map = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings").fetchall()}
    lang = lang if lang in ("de", "en") else s_map.get("language", "de")
    r_labels = rating_labels()
    top = max_score()
    rel = relevant_keys()
    animals = conn.execute("SELECT name, species FROM cats ORDER BY sort, id").fetchall()
    active_cats = [a["name"] for a in animals]
    icon = {a["name"]: ("🐶" if a["species"] == "dog" else "🐱") for a in animals}
    active_set = set(active_cats)
    all_feedings = [dict(r) for r in conn.execute(
        "SELECT * FROM feedings WHERE kind = ? ORDER BY timestamp DESC, id DESC", (kind,)).fetchall()]
    all_vomits = [dict(r) for r in conn.execute("SELECT * FROM vomits ORDER BY timestamp DESC").fetchall()]
    conn.close()

    if hide_deleted:
        all_feedings = [f for f in all_feedings if f["cat_name"] in active_set]
        all_vomits = [v for v in all_vomits if v["cat_name"] in active_set or v["cat_name"] in ("Unbekannt", "Unknown")]

    cat_columns = list(active_cats)
    if not hide_deleted:
        for f in all_feedings:
            if f["cat_name"] and f["cat_name"] not in cat_columns:
                cat_columns.append(f["cat_name"])

    food_vomit_events = []
    for v in all_vomits:
        if (v.get("vomit_type") or "food") in rel:
            try:
                food_vomit_events.append((v["cat_name"], datetime.fromisoformat(v["timestamp"])))
            except ValueError:
                pass
    rel_count = len(food_vomit_events)

    summary = {}
    for f in all_feedings:
        key = f"{f['manufacturer_name']} – {f['food_name']}"
        e = summary.setdefault(key, {"label": key, "count": 0, "sum": 0, "cats": {}, "hits": 0, "hit_cats": set()})
        e["count"] += 1
        e["sum"] += f["rating"]
        e["cats"].setdefault(f["cat_name"], []).append(f["rating"])
        try:
            f_dt = datetime.fromisoformat(f["timestamp"])
            for v_cat, v_dt in food_vomit_events:
                if v_cat in (f["cat_name"], "Unbekannt", "Unknown") and 0 <= (v_dt - f_dt).total_seconds() / 3600.0 <= 12:
                    e["hits"] += 1
                    e["hit_cats"].add(f["cat_name"])
                    break
        except ValueError:
            pass
    ranked = sorted(summary.values(), key=lambda x: (x["sum"] / x["count"], x["count"]), reverse=True)

    cutoff = (datetime.now() - timedelta(days=30)).strftime("%Y-%m-%dT%H:%M")
    recent_vomits = [v for v in all_vomits if (v.get("timestamp") or "") >= cutoff]
    recent_feedings = [f for f in all_feedings if (f.get("timestamp") or "") >= cutoff]
    grouped, bmap = [], {}
    for f in recent_feedings:
        k = f.get("batch_id") or f"single_{f['id']}"
        if k not in bmap:
            bmap[k] = {"timestamp": f["timestamp"], "food": f"{f['manufacturer_name']} – {f['food_name']}",
                       "notes": f.get("notes") or "", "items": []}
            grouped.append(bmap[k])
        bmap[k]["items"].append((f["cat_name"], f["rating"]))

    def fmt_dt(s):
        try:
            return datetime.fromisoformat(s).strftime("%d.%m.%Y %H:%M")
        except Exception:
            return s or ""

    def cls(avg):
        return "good" if avg >= top * 0.83 else ("ok" if avg >= top * 0.6 else "bad")

    heads = "".join(f"<th>{icon.get(c, '🐾')} {html.escape(c)}</th>" for c in cat_columns)
    rows = ""
    for it in ranked:
        avg = it["sum"] / it["count"]
        cells = ""
        for c in cat_columns:
            sc = it["cats"].get(c, [])
            if not sc:
                cells += "<td class='muted'>–</td>"
            else:
                ca = sum(sc) / len(sc)
                warn = " ⚠️" if c in it["hit_cats"] else ""
                cells += f"<td><span class='pill {cls(ca)}'>Ø {ca:.1f} ({len(sc)}x){warn}</span></td>"
        vc = f"<span class='pill bad'>⚠️ {it['hits']}x</span>" if it["hits"] else "<span class='muted'>0x</span>"
        rows += (f"<tr><td><strong>{html.escape(it['label'])}</strong></td><td>{it['count']}</td>"
                 f"<td><span class='pill {cls(avg)}'>Ø {avg:.2f} / {top:.2f}</span></td>{cells}<td>{vc}</td></tr>")
    if not rows:
        rows = f"<tr><td colspan='{4 + len(cat_columns)}' class='muted'>Keine Daten vorhanden.</td></tr>"

    vrows = ""
    for v in recent_vomits:
        vt = v.get("vomit_type") or "food"
        lab = html.escape(vomit_label(vt, lang))
        badge = f"<span class='pill bad'>🚨 {lab}</span>" if vt in rel else f"<span class='pill neutral'>ℹ️ {lab}</span>"
        vrows += (f"<tr><td>{fmt_dt(v.get('timestamp', ''))}</td><td><strong>{html.escape(v.get('cat_name', ''))}</strong></td>"
                  f"<td>{badge}</td><td>{html.escape(v.get('notes') or '–')}</td></tr>")
    if not vrows:
        vrows = "<tr><td colspan='4' class='muted'>Keine Spuck-Ereignisse in den letzten 30 Tagen.</td></tr>"

    frows = ""
    for g in grouped:
        rs = ", ".join(f"<strong>{html.escape(c)}:</strong> {html.escape(r_labels.get(r, str(r)))} ({r})" for c, r in g["items"])
        frows += (f"<tr><td style='white-space:nowrap'>{fmt_dt(g['timestamp'])}</td><td><strong>{html.escape(g['food'])}</strong></td>"
                  f"<td>{rs}</td><td>{html.escape(g['notes'] or '–')}</td></tr>")
    if not frows:
        frows = "<tr><td colspan='4' class='muted'>Keine Einträge in den letzten 30 Tagen.</td></tr>"

    total = len(all_feedings)
    overall = f"{sum(f['rating'] for f in all_feedings) / total:.2f}" if total else "–"
    now_str = datetime.now().strftime("%d.%m.%Y %H:%M")
    scale = ", ".join(f"{s} = {html.escape(l)}" for s, l in sorted(r_labels.items(), reverse=True))
    title = KIND_DE[kind]

    doc = f"""<!DOCTYPE html><html lang="{lang}"><head><meta charset="UTF-8">
<title>{html.escape(APP_NAME)} – Bericht {title} ({now_str})</title>{FONT_LINK}<style>{REPORT_CSS}</style></head><body>
<div class="no-print"><div><strong>🐾 {html.escape(APP_NAME)} – Druck- &amp; PDF-Ansicht</strong>
<span style="margin-left:10px;color:#94a3b8">Wähle im Druckdialog „Als PDF speichern“.</span></div>
<div style="display:flex;gap:8px"><button class="btn" onclick="window.print()">🖨️ Als PDF speichern / Drucken</button>
<button class="btn" style="background:#475569" onclick="window.close()">Schließen</button></div></div>
<div class="wrap"><header class="hero"><div><h1>{html.escape(APP_NAME)} – Gesamt-Auswertung &amp; 30-Tage-Bericht ({title})</h1>
<div class="meta">Erstellt am: {now_str} Uhr | Tiere: {html.escape(", ".join(active_cats)) if active_cats else "–"} | Bewertungs-Skala: {scale}</div></div>{HERO_CAT}</header>
<div class="kpi-grid">
<div class="kpi"><div class="label">Einträge gesamt</div><div class="val">{total}</div></div>
<div class="kpi"><div class="label">Ø Akzeptanz (Gesamt)</div><div class="val">{overall} / {top:.2f}</div></div>
<div class="kpi"><div class="label">Spuck-Vorfälle (Gesamt)</div><div class="val">{len(all_vomits)} (davon {rel_count}x futterrelevant)</div></div>
<div class="kpi"><div class="label">Letzte 30 Tage</div><div class="val">{len(grouped)} Runden / {len(recent_vomits)}x Spucken</div></div></div>
<h2>1. Akzeptanz-Matrix (gesamter Zeitraum)</h2>
<p class="meta">Durchschnittliche Bewertung je Sorte und Tier. <strong>⚠️ Spucken (12h)</strong> zählt nur futterrelevante Spuck-Ereignisse.</p>
<table><thead><tr><th>Hersteller &amp; Sorte</th><th>Portionen</th><th>Ø Gesamt</th>{heads}<th>Spucken (12h)</th></tr></thead><tbody>{rows}</tbody></table>
<h2>2. Spuck-Ereignisse der letzten 30 Tage</h2>
<table><thead><tr><th style="width:130px">Zeitpunkt</th><th style="width:120px">Tier</th><th style="width:190px">Kategorie</th><th>Notiz</th></tr></thead><tbody>{vrows}</tbody></table>
<h2>3. Einträge der letzten 30 Tage (gruppiert nach Runde)</h2>
<table><thead><tr><th style="width:130px">Zeitpunkt</th><th style="width:220px">Hersteller &amp; Sorte</th><th>Tiere &amp; Bewertung</th><th style="width:160px">Notiz</th></tr></thead><tbody>{frows}</tbody></table>
</div><script>window.addEventListener('load',()=>{{setTimeout(()=>window.print(),600)}});</script></body></html>"""
    return HTMLResponse(content=doc)


# ======================= STATISCHE DATEIEN & FRONTEND =======================

@app.get("/static/manifest.json")
def manifest():
    # Name der Anwendung kommt aus APP_NAME; alle anderen Felder stehen in static/manifest.json
    data = {"start_url": "/", "display": "standalone"}
    try:
        with open(os.path.join(STATIC_DIR, "manifest.json"), encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        pass
    data["name"] = APP_NAME
    data["short_name"] = APP_NAME
    return JSONResponse(data, media_type="application/manifest+json", headers={"Cache-Control": "no-cache"})


@app.get("/favicon.ico")
def favicon():
    for name, mt in (("favicon.ico", "image/x-icon"), ("favicon-32.png", "image/png"), ("icon-192-v2.png", "image/png")):
        path = os.path.join(STATIC_DIR, name)
        if os.path.exists(path):
            return FileResponse(path, media_type=mt, headers={"Cache-Control": "public, max-age=86400"})
    raise HTTPException(status_code=404, detail="Kein Favicon vorhanden")


app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/sw.js")
def service_worker():
    # Service Worker muss im Root-Scope liegen, damit er die ganze App abdecken darf
    return FileResponse(os.path.join(STATIC_DIR, "sw.js"), media_type="text/javascript",
                        headers={"Service-Worker-Allowed": "/", "Cache-Control": "no-cache"})


@app.get("/")
def serve_index():
    # {{APP_NAME}} und <!--APP_CONFIG--> in index.html werden hier durch den Namen aus APP_NAME ersetzt
    with open(os.path.join(STATIC_DIR, "index.html"), encoding="utf-8") as f:
        page = f.read()
    cfg = "<script>window.APP_NAME=" + json.dumps(APP_NAME).replace("</", "<\\/") + (
        ";window.APP_VERSION=" + json.dumps(APP_VERSION).replace("</", "<\\/") if APP_VERSION else ""
    ) + ";</script>"
    page = page.replace("<!--APP_CONFIG-->", cfg).replace("{{APP_NAME}}", html.escape(APP_NAME))
    return HTMLResponse(page, headers={"Cache-Control": "no-cache"})


# CORS ist standardmäßig aus. Für die Android-App mit gebündeltem Frontend: CORS_ORIGINS=https://localhost
_cors = [o.strip() for o in os.environ.get("CORS_ORIGINS", "").split(",") if o.strip()]
if _cors:
    from fastapi.middleware.cors import CORSMiddleware
    app.add_middleware(CORSMiddleware, allow_origins=_cors, allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"], expose_headers=["X-Replayed"])
