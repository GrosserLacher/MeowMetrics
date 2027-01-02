"""
sitter.py – Katzensitter-Notfallpass, 1-Klick-Share-Link, Live-Checkliste, Notiz-/Foto-Log, Push & 1-Seiten-Notfall-PDF.
Ablage: app/sitter.py

Tabellen (rein additiv):
  sitter_profile   Singleton (id=1) fuer Haushaltsorte, Notfallkontakte, Standard-Checkliste, DSGVO-Tage, Optionen
  sitter_passes    Freigaben mit 256-Bit-Token, Zeitraum, Tier-Auswahl, Aktiv/Widerrufen, Sync- & Push-Schalter
  sitter_checks    Taegliche Checklisten-Haken des Sitters (pass_id, day, task_key, checked_at)
  sitter_logs      Notizen & optionale Fotos des Sitters (pass_id, timestamp, author, note, image_path)

Endpunkte (Besitzer, geschuetzt via require_login):
  GET    /api/sitter/overview
  PUT    /api/sitter/profile
  POST   /api/sitter/passes
  PUT    /api/sitter/passes/{pid}
  POST   /api/sitter/passes/{pid}/revoke
  POST   /api/sitter/passes/{pid}/rotate
  DELETE /api/sitter/passes/{pid}
  GET    /api/export/sitter-pass           (1-Seiten-A4-Notfallpass HTML / Druck)
  GET    /api/export/sitter-pass.pdf       (1-Seiten-A4-Notfallpass PDF via WeasyPrint inkl. QR-Code)

Endpunkte (Sitter, ohne Login & ohne App, gesichert ueber unerratbares Token + noindex):
  GET    /sitter/{token}
  GET    /sitter/{token}/data
  POST   /sitter/{token}/check
  POST   /sitter/{token}/log
  GET    /sitter/{token}/photo/{filename}
"""
import hmac
import html
import json
import os
import re
import secrets
import sqlite3
import uuid
from datetime import date, datetime, timedelta
from typing import List, Optional

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, HTMLResponse, Response
from pydantic import BaseModel

try:
    from weasyprint import HTML as WEASY_HTML
    HAVE_PDF = True
except Exception:
    HAVE_PDF = False

try:
    from app import audit
    from app.findings import _ext_from_bytes, safe_upload_path
    from app.qr_svg import qr_svg
    from app.push import notify_sitter_activity
except ImportError:
    import audit
    from findings import _ext_from_bytes, safe_upload_path
    from qr_svg import qr_svg
    from push import notify_sitter_activity

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")
APP_NAME = os.environ.get("APP_NAME", "MeowMetrics")
MAX_SITTER_PHOTO = 10 * 1024 * 1024

router = APIRouter()

DEFAULT_TASKS = [
    {"key": "feed_am", "label": "Fütterung morgens", "kind": "feed", "time_hint": "08:00"},
    {"key": "water", "label": "Wasser frisch wechseln", "kind": "water", "time_hint": ""},
    {"key": "litter", "label": "Katzenklo reinigen", "kind": "litter", "time_hint": ""},
    {"key": "feed_pm", "label": "Fütterung abends", "kind": "feed", "time_hint": "18:00"},
]
TASK_KINDS = ("feed", "water", "meds", "litter", "other")
NOINDEX_HDR = {"X-Robots-Tag": "noindex, nofollow, noarchive"}


def _db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def migrate_sitter():
    """Idempotent & verlustfrei: legt Sitter-Tabellen an."""
    conn = _db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS sitter_profile (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            owner_name TEXT DEFAULT '',
            owner_phone TEXT DEFAULT '',
            backup_name TEXT DEFAULT '',
            backup_phone TEXT DEFAULT '',
            backup_note TEXT DEFAULT '',
            emergency_clinic_name TEXT DEFAULT '',
            emergency_clinic_phone TEXT DEFAULT '',
            emergency_clinic_address TEXT DEFAULT '',
            loc_food TEXT DEFAULT '',
            loc_water TEXT DEFAULT '',
            loc_litter TEXT DEFAULT '',
            litter_interval TEXT DEFAULT '',
            loc_carrier TEXT DEFAULT '',
            loc_trash TEXT DEFAULT '',
            house_notes TEXT DEFAULT '',
            default_tasks TEXT DEFAULT '[]',
            auto_delete_days INTEGER DEFAULT 30,
            sync_to_diary INTEGER DEFAULT 0,
            push_on_activity INTEGER DEFAULT 1
        )
    """)
    conn.execute(
        "INSERT OR IGNORE INTO sitter_profile (id, default_tasks) VALUES (1, ?)",
        (json.dumps(DEFAULT_TASKS, ensure_ascii=False),),
    )
    conn.execute("""
        CREATE TABLE IF NOT EXISTS sitter_passes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            token TEXT UNIQUE NOT NULL,
            title TEXT NOT NULL DEFAULT '',
            sitter_name TEXT DEFAULT '',
            date_from TEXT DEFAULT '',
            date_to TEXT DEFAULT '',
            animal_ids TEXT DEFAULT '[]',
            is_active INTEGER DEFAULT 1,
            sync_to_diary INTEGER DEFAULT 0,
            push_on_activity INTEGER DEFAULT 1,
            auto_delete_days INTEGER DEFAULT 30,
            created_at TEXT NOT NULL,
            revoked_at TEXT,
            created_by INTEGER,
            created_by_name TEXT
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS sitter_checks (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pass_id INTEGER NOT NULL,
            day TEXT NOT NULL,
            task_key TEXT NOT NULL,
            task_label TEXT NOT NULL,
            task_kind TEXT DEFAULT 'other',
            checked_at TEXT NOT NULL,
            diary_ref TEXT DEFAULT '',
            UNIQUE(pass_id, day, task_key),
            FOREIGN KEY (pass_id) REFERENCES sitter_passes(id) ON DELETE CASCADE
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS sitter_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            pass_id INTEGER NOT NULL,
            timestamp TEXT NOT NULL,
            author TEXT DEFAULT 'Sitter',
            note TEXT DEFAULT '',
            image_path TEXT DEFAULT '',
            FOREIGN KEY (pass_id) REFERENCES sitter_passes(id) ON DELETE CASCADE
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS ix_sitter_checks_pass_day ON sitter_checks(pass_id, day)")
    conn.execute("CREATE INDEX IF NOT EXISTS ix_sitter_logs_pass_ts ON sitter_logs(pass_id, timestamp DESC)")
    conn.commit()
    conn.close()


def _prune_old_sitter_data(conn: sqlite3.Connection):
    """DSGVO-Aufraeumen: loescht alte Sitter-Checks & Logs gemaess auto_delete_days."""
    passes = conn.execute("SELECT id, auto_delete_days FROM sitter_passes WHERE COALESCE(auto_delete_days, 0) > 0").fetchall()
    now = datetime.now()
    for p in passes:
        days = int(p["auto_delete_days"] or 0)
        if days <= 0:
            continue
        cutoff_day = (now - timedelta(days=days)).strftime("%Y-%m-%d")
        cutoff_ts = (now - timedelta(days=days)).strftime("%Y-%m-%dT%H:%M")
        conn.execute("DELETE FROM sitter_checks WHERE pass_id = ? AND day < ?", (p["id"], cutoff_day))
        old_logs = conn.execute("SELECT id, image_path FROM sitter_logs WHERE pass_id = ? AND timestamp < ?", (p["id"], cutoff_ts)).fetchall()
        for lg in old_logs:
            _remove_upload(lg["image_path"])
        if old_logs:
            conn.execute("DELETE FROM sitter_logs WHERE pass_id = ? AND timestamp < ?", (p["id"], cutoff_ts))


def _remove_upload(rel: Optional[str]):
    if not rel:
        return
    try:
        path = safe_upload_path(rel)
        if path and os.path.exists(path):
            os.remove(path)
    except OSError:
        pass


def _clean_tasks(raw) -> List[dict]:
    if not isinstance(raw, list):
        return list(DEFAULT_TASKS)
    out = []
    seen = set()
    for idx, it in enumerate(raw[:20]):
        if not isinstance(it, dict):
            continue
        lbl = str(it.get("label") or "").strip()[:120]
        if not lbl:
            continue
        key = re.sub(r"[^a-zA-Z0-9_-]", "", str(it.get("key") or f"t{idx + 1}"))[:32] or f"t{idx + 1}"
        if key in seen:
            key = f"{key}_{idx + 1}"
        seen.add(key)
        kind = str(it.get("kind") or "other")
        if kind not in TASK_KINDS:
            kind = "other"
        th = str(it.get("time_hint") or "").strip()[:20]
        out.append({"key": key, "label": lbl, "kind": kind, "time_hint": th})
    return out


def get_sitter_profile(conn: Optional[sqlite3.Connection] = None) -> dict:
    own = conn is None
    conn = conn or _db()
    row = conn.execute("SELECT * FROM sitter_profile WHERE id = 1").fetchone()
    if own:
        conn.close()
    if not row:
        return {
            "owner_name": "", "owner_phone": "", "backup_name": "", "backup_phone": "", "backup_note": "",
            "emergency_clinic_name": "", "emergency_clinic_phone": "", "emergency_clinic_address": "",
            "loc_food": "", "loc_water": "", "loc_litter": "", "litter_interval": "",
            "loc_carrier": "", "loc_trash": "", "house_notes": "",
            "default_tasks": list(DEFAULT_TASKS), "auto_delete_days": 30,
            "sync_to_diary": False, "push_on_activity": True,
        }
    d = dict(row)
    try:
        tasks = json.loads(d.get("default_tasks") or "[]")
    except ValueError:
        tasks = list(DEFAULT_TASKS)
    d["default_tasks"] = _clean_tasks(tasks) if tasks else list(DEFAULT_TASKS)
    d["sync_to_diary"] = bool(d.get("sync_to_diary"))
    d["push_on_activity"] = bool(d.get("push_on_activity", 1))
    d["auto_delete_days"] = int(d.get("auto_delete_days") if d.get("auto_delete_days") is not None else 30)
    d.pop("id", None)
    d.pop("uid", None)
    d.pop("fts", None)
    return d


def _age_str(bday: str) -> str:
    if not bday:
        return ""
    try:
        d = date.fromisoformat(bday[:10])
    except ValueError:
        return ""
    t = date.today()
    y = t.year - d.year
    m = t.month - d.month
    if t.day < d.day:
        m -= 1
    if m < 0:
        y -= 1
        m += 12
    if y < 0:
        return ""
    if y > 0:
        return f"{y} {'Jahr' if y == 1 else 'Jahre'}" + (f", {m} Mon." if m else "")
    return f"{m} {'Monat' if m == 1 else 'Monate'}" if m > 0 else f"{max(0, (t - d).days)} Tage"


def _pass_dict(conn: sqlite3.Connection, row: sqlite3.Row) -> dict:
    today = date.today().isoformat()
    try:
        aids = [int(x) for x in json.loads(row["animal_ids"] or "[]") if str(x).isdigit()]
    except ValueError:
        aids = []
    checks = [dict(c) for c in conn.execute(
        "SELECT id, day, task_key, task_label, task_kind, checked_at, diary_ref FROM sitter_checks WHERE pass_id = ? AND day = ? ORDER BY checked_at",
        (row["id"], today),
    ).fetchall()]
    all_checks_count = conn.execute("SELECT COUNT(*) AS n FROM sitter_checks WHERE pass_id = ?", (row["id"],)).fetchone()["n"]
    logs = [dict(l) for l in conn.execute(
        "SELECT id, timestamp, author, note, image_path FROM sitter_logs WHERE pass_id = ? ORDER BY timestamp DESC, id DESC LIMIT 30",
        (row["id"],),
    ).fetchall()]
    return {
        "id": row["id"],
        "token": row["token"],
        "share_path": f"/sitter/{row['token']}",
        "title": row["title"] or "",
        "sitter_name": row["sitter_name"] or "",
        "date_from": row["date_from"] or "",
        "date_to": row["date_to"] or "",
        "animal_ids": aids,
        "is_active": bool(row["is_active"]),
        "sync_to_diary": bool(row["sync_to_diary"]),
        "push_on_activity": bool(row["push_on_activity"]),
        "auto_delete_days": int(row["auto_delete_days"] or 0),
        "created_at": row["created_at"],
        "revoked_at": row["revoked_at"] or "",
        "created_by_name": row["created_by_name"] or "",
        "today_checks": checks,
        "total_checks": all_checks_count,
        "logs": logs,
    }


def _find_active_pass(conn: sqlite3.Connection, token: str) -> sqlite3.Row:
    if not token or len(token) < 16 or len(token) > 128:
        raise HTTPException(status_code=404, detail="Sitter-Link ungültig oder abgelaufen")
    rows = conn.execute("SELECT * FROM sitter_passes WHERE is_active = 1").fetchall()
    for r in rows:
        if hmac.compare_digest(r["token"], token):
            return r
    raise HTTPException(status_code=404, detail="Sitter-Link ungültig oder widerrufen")


def _build_pass_payload(conn: sqlite3.Connection, p_row: Optional[sqlite3.Row], animal_ids_override: Optional[List[int]] = None) -> dict:
    prof = get_sitter_profile(conn)
    aids = animal_ids_override
    if aids is None and p_row is not None:
        try:
            aids = [int(x) for x in json.loads(p_row["animal_ids"] or "[]") if str(x).isdigit()]
        except ValueError:
            aids = []
    cats_rows = conn.execute("SELECT * FROM cats ORDER BY sort, id").fetchall()
    if aids:
        cats_rows = [c for c in cats_rows if c["id"] in aids]
    vets = {v["id"]: dict(v) for v in conn.execute("SELECT id, name, address, phone, email, COALESCE(is_emergency, 0) AS is_emergency FROM vet_clinics").fetchall()}
    emerg_vet = next((v for v in vets.values() if v.get("is_emergency")), None)
    meds = [dict(m) for m in conn.execute("SELECT id, name, dose, unit FROM meds WHERE COALESCE(hidden, 0) = 0 ORDER BY sort, name COLLATE NOCASE").fetchall()]

    gen_map = {"female": "Weiblich", "female_spayed": "Weiblich, kastriert", "male": "Männlich", "male_neutered": "Männlich, kastriert"}
    life_map = {"indoor": "Wohnungskatze", "occasional": "Gelegentlicher Freigang", "outdoor": "Freigänger"}
    pets = []
    vet_contacts = {}
    for c in cats_rows:
        ck = c.keys()
        vc = vets.get(c["vet_clinic_id"]) if "vet_clinic_id" in ck and c["vet_clinic_id"] else None
        if vc:
            vet_contacts[vc["id"]] = vc
        photo_rel = (c["photo"] or "") if "photo" in ck else ""
        pets.append({
            "id": c["id"],
            "name": c["name"],
            "species": (c["species"] or "cat") if "species" in ck else "cat",
            "age": _age_str(c["birthday"] or "") if "birthday" in ck else "",
            "gender": gen_map.get((c["gender_fixed"] or "") if "gender_fixed" in ck else "", ""),
            "lifestyle": life_map.get((c["lifestyle"] or "") if "lifestyle" in ck else "", ""),
            "breed": (c["breed"] or "") if "breed" in ck else "",
            "color": (c["color"] or "") if "color" in ck else "",
            "chip_number": (c["chip_number"] or "") if "chip_number" in ck else "",
            "markings": (c["markings"] or "") if "markings" in ck else "",
            "allergies": (c["allergies"] or "") if "allergies" in ck else "",
            "conditions": (c["conditions"] or "") if "conditions" in ck else "",
            "permanent_meds": (c["permanent_meds"] or "") if "permanent_meds" in ck else "",
            "attending_doctor": (c["attending_doctor"] or "") if "attending_doctor" in ck else "",
            "sitter_notes": (c["sitter_notes"] or "") if "sitter_notes" in ck else "",
            "sitter_feeding": (c["sitter_feeding"] or "") if "sitter_feeding" in ck else "",
            "sitter_meds": (c["sitter_meds"] or "") if "sitter_meds" in ck else "",
            "photo_file": os.path.basename(photo_rel) if photo_rel else "",
            "vet": vc,
        })

    emergency_clinic = {
        "name": prof.get("emergency_clinic_name") or (emerg_vet["name"] if emerg_vet else ""),
        "phone": prof.get("emergency_clinic_phone") or (emerg_vet["phone"] if emerg_vet else ""),
        "address": prof.get("emergency_clinic_address") or (emerg_vet["address"] if emerg_vet else ""),
    }

    today = date.today().isoformat()
    checks, logs = [], []
    pass_info = None
    if p_row is not None:
        checks = [dict(c) for c in conn.execute(
            "SELECT task_key, task_label, task_kind, checked_at FROM sitter_checks WHERE pass_id = ? AND day = ? ORDER BY checked_at",
            (p_row["id"], today),
        ).fetchall()]
        logs = [
            {
                "id": l["id"],
                "timestamp": l["timestamp"],
                "author": l["author"] or "Sitter",
                "note": l["note"] or "",
                "photo_file": os.path.basename(l["image_path"]) if l["image_path"] else "",
            }
            for l in conn.execute(
                "SELECT id, timestamp, author, note, image_path FROM sitter_logs WHERE pass_id = ? ORDER BY timestamp DESC, id DESC LIMIT 20",
                (p_row["id"],),
            ).fetchall()
        ]
        pass_info = {
            "id": p_row["id"],
            "title": p_row["title"] or "Sitter-Notfallpass",
            "sitter_name": p_row["sitter_name"] or "",
            "date_from": p_row["date_from"] or "",
            "date_to": p_row["date_to"] or "",
            "token": p_row["token"],
        }

    return {
        "app_name": os.environ.get("APP_NAME", APP_NAME),
        "today": today,
        "pass": pass_info,
        "profile": prof,
        "pets": pets,
        "vets": list(vet_contacts.values()),
        "emergency_clinic": emergency_clinic,
        "meds": meds,
        "tasks": prof["default_tasks"],
        "checks": checks,
        "logs": logs,
    }


# ---------------------------------------------------------------------------------------------
#  Besitzer-API (/api/sitter/*)
# ---------------------------------------------------------------------------------------------

class SitterProfileIn(BaseModel):
    owner_name: Optional[str] = None
    owner_phone: Optional[str] = None
    backup_name: Optional[str] = None
    backup_phone: Optional[str] = None
    backup_note: Optional[str] = None
    emergency_clinic_name: Optional[str] = None
    emergency_clinic_phone: Optional[str] = None
    emergency_clinic_address: Optional[str] = None
    loc_food: Optional[str] = None
    loc_water: Optional[str] = None
    loc_litter: Optional[str] = None
    litter_interval: Optional[str] = None
    loc_carrier: Optional[str] = None
    loc_trash: Optional[str] = None
    house_notes: Optional[str] = None
    default_tasks: Optional[List[dict]] = None
    auto_delete_days: Optional[int] = None
    sync_to_diary: Optional[bool] = None
    push_on_activity: Optional[bool] = None


class SitterPassIn(BaseModel):
    title: str = ""
    sitter_name: str = ""
    date_from: str = ""
    date_to: str = ""
    animal_ids: List[int] = []
    sync_to_diary: Optional[bool] = None
    push_on_activity: Optional[bool] = None
    auto_delete_days: Optional[int] = None


class SitterPassUpdateIn(BaseModel):
    title: Optional[str] = None
    sitter_name: Optional[str] = None
    date_from: Optional[str] = None
    date_to: Optional[str] = None
    animal_ids: Optional[List[int]] = None
    is_active: Optional[bool] = None
    sync_to_diary: Optional[bool] = None
    push_on_activity: Optional[bool] = None
    auto_delete_days: Optional[int] = None


def _sent(data: BaseModel) -> dict:
    return data.model_dump(exclude_unset=True) if hasattr(data, "model_dump") else data.dict(exclude_unset=True)


def _clean_date(val: str) -> str:
    s = (val or "").strip()
    if not s:
        return ""
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        raise HTTPException(status_code=400, detail="Datum ungültig (JJJJ-MM-TT)")
    return s


@router.get("/api/sitter/overview")
def sitter_overview():
    conn = _db()
    _prune_old_sitter_data(conn)
    conn.commit()
    prof = get_sitter_profile(conn)
    rows = conn.execute("SELECT * FROM sitter_passes ORDER BY is_active DESC, id DESC").fetchall()
    passes = [_pass_dict(conn, r) for r in rows]
    conn.close()
    return {"profile": prof, "passes": passes}


@router.put("/api/sitter/profile")
def update_sitter_profile(data: SitterProfileIn):
    sent = _sent(data)
    text_limits = {
        "owner_name": 120, "owner_phone": 40, "backup_name": 120, "backup_phone": 40, "backup_note": 240,
        "emergency_clinic_name": 140, "emergency_clinic_phone": 40, "emergency_clinic_address": 300,
        "loc_food": 240, "loc_water": 240, "loc_litter": 240, "litter_interval": 120,
        "loc_carrier": 240, "loc_trash": 240, "house_notes": 2000,
    }
    upd = {}
    for k, v in sent.items():
        if k in text_limits:
            upd[k] = str(v or "").strip()[:text_limits[k]]
        elif k == "default_tasks":
            upd[k] = json.dumps(_clean_tasks(v), ensure_ascii=False)
        elif k == "auto_delete_days":
            days = max(0, min(365, int(v or 0)))
            upd[k] = days
        elif k in ("sync_to_diary", "push_on_activity"):
            upd[k] = 1 if v else 0
    conn = _db()
    if upd:
        cols = ", ".join(f"{k} = ?" for k in upd)
        conn.execute(f"UPDATE sitter_profile SET {cols} WHERE id = 1", tuple(upd.values()))
        conn.commit()
    prof = get_sitter_profile(conn)
    conn.close()
    return prof


@router.post("/api/sitter/passes")
def create_sitter_pass(data: SitterPassIn):
    conn = _db()
    prof = get_sitter_profile(conn)
    token = secrets.token_urlsafe(32)
    title = (data.title or "").strip()[:120] or "Sitter-Einsatz"
    sname = (data.sitter_name or "").strip()[:80]
    dfrom = _clean_date(data.date_from)
    dto = _clean_date(data.date_to)
    aids = [int(x) for x in (data.animal_ids or []) if isinstance(x, int) and x > 0]
    sync_d = 1 if (data.sync_to_diary if data.sync_to_diary is not None else prof["sync_to_diary"]) else 0
    push_a = 1 if (data.push_on_activity if data.push_on_activity is not None else prof["push_on_activity"]) else 0
    ad = max(0, min(365, int(data.auto_delete_days if data.auto_delete_days is not None else prof["auto_delete_days"])))
    uid, uname = audit.who()
    now_iso = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    cur = conn.execute(
        """INSERT INTO sitter_passes
           (token, title, sitter_name, date_from, date_to, animal_ids, is_active, sync_to_diary, push_on_activity, auto_delete_days, created_at, created_by, created_by_name)
           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)""",
        (token, title, sname, dfrom, dto, json.dumps(aids), sync_d, push_a, ad, now_iso, uid, uname),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM sitter_passes WHERE id = ?", (cur.lastrowid,)).fetchone()
    out = _pass_dict(conn, row)
    conn.close()
    return out


@router.put("/api/sitter/passes/{pid}")
def update_sitter_pass(pid: int, data: SitterPassUpdateIn):
    sent = _sent(data)
    upd = {}
    if "title" in sent:
        upd["title"] = str(sent["title"] or "").strip()[:120] or "Sitter-Einsatz"
    if "sitter_name" in sent:
        upd["sitter_name"] = str(sent["sitter_name"] or "").strip()[:80]
    if "date_from" in sent:
        upd["date_from"] = _clean_date(sent["date_from"] or "")
    if "date_to" in sent:
        upd["date_to"] = _clean_date(sent["date_to"] or "")
    if "animal_ids" in sent:
        upd["animal_ids"] = json.dumps([int(x) for x in (sent["animal_ids"] or []) if isinstance(x, int) and x > 0])
    if "is_active" in sent:
        upd["is_active"] = 1 if sent["is_active"] else 0
        upd["revoked_at"] = None if sent["is_active"] else datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    if "sync_to_diary" in sent:
        upd["sync_to_diary"] = 1 if sent["sync_to_diary"] else 0
    if "push_on_activity" in sent:
        upd["push_on_activity"] = 1 if sent["push_on_activity"] else 0
    if "auto_delete_days" in sent:
        upd["auto_delete_days"] = max(0, min(365, int(sent["auto_delete_days"] or 0)))
    conn = _db()
    if not conn.execute("SELECT 1 FROM sitter_passes WHERE id = ?", (pid,)).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Sitter-Pass nicht gefunden")
    if upd:
        cols = ", ".join(f"{k} = ?" for k in upd)
        conn.execute(f"UPDATE sitter_passes SET {cols} WHERE id = ?", (*upd.values(), pid))
        conn.commit()
    row = conn.execute("SELECT * FROM sitter_passes WHERE id = ?", (pid,)).fetchone()
    out = _pass_dict(conn, row)
    conn.close()
    return out


@router.post("/api/sitter/passes/{pid}/revoke")
def revoke_sitter_pass(pid: int):
    conn = _db()
    now_iso = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    cur = conn.execute("UPDATE sitter_passes SET is_active = 0, revoked_at = ? WHERE id = ?", (now_iso, pid))
    conn.commit()
    if not cur.rowcount:
        conn.close()
        raise HTTPException(status_code=404, detail="Sitter-Pass nicht gefunden")
    row = conn.execute("SELECT * FROM sitter_passes WHERE id = ?", (pid,)).fetchone()
    out = _pass_dict(conn, row)
    conn.close()
    return out


@router.post("/api/sitter/passes/{pid}/rotate")
def rotate_sitter_pass(pid: int):
    conn = _db()
    new_token = secrets.token_urlsafe(32)
    cur = conn.execute("UPDATE sitter_passes SET token = ?, is_active = 1, revoked_at = NULL WHERE id = ?", (new_token, pid))
    conn.commit()
    if not cur.rowcount:
        conn.close()
        raise HTTPException(status_code=404, detail="Sitter-Pass nicht gefunden")
    row = conn.execute("SELECT * FROM sitter_passes WHERE id = ?", (pid,)).fetchone()
    out = _pass_dict(conn, row)
    conn.close()
    return out


@router.delete("/api/sitter/passes/{pid}")
def delete_sitter_pass(pid: int):
    conn = _db()
    logs = conn.execute("SELECT image_path FROM sitter_logs WHERE pass_id = ?", (pid,)).fetchall()
    for lg in logs:
        _remove_upload(lg["image_path"])
    conn.execute("DELETE FROM sitter_checks WHERE pass_id = ?", (pid,))
    conn.execute("DELETE FROM sitter_logs WHERE pass_id = ?", (pid,))
    conn.execute("DELETE FROM sitter_passes WHERE id = ?", (pid,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


# ---------------------------------------------------------------------------------------------
#  1-Seiten-Notfallpass (HTML / Druck & PDF mit QR-Code)
# ---------------------------------------------------------------------------------------------

def _esc(x) -> str:
    return html.escape(str(x or ""), quote=True)


def _render_emergency_pass_html(data: dict, share_url: str = "", autoprint: int = 0) -> str:
    prof = data["profile"]
    pets = data["pets"]
    vets = data["vets"]
    emerg = data["emergency_clinic"]
    pinfo = data["pass"] or {}
    title = pinfo.get("title") or "Katzensitter-Notfallpass"
    period = ""
    if pinfo.get("date_from") or pinfo.get("date_to"):
        period = f"{pinfo.get('date_from') or '…'} bis {pinfo.get('date_to') or '…'}"
    qr = qr_svg(share_url, size=104, quiet=3) if share_url else ""

    contacts_html = []
    if prof.get("owner_name") or prof.get("owner_phone"):
        contacts_html.append(f"<div class='cbox'><b>Besitzer</b><div>{_esc(prof.get('owner_name'))}</div><div class='tel'>{_esc(prof.get('owner_phone'))}</div></div>")
    if prof.get("backup_name") or prof.get("backup_phone"):
        bnote = f"<small>{_esc(prof.get('backup_note'))}</small>" if prof.get("backup_note") else ""
        contacts_html.append(f"<div class='cbox'><b>Ersatzkontakt</b><div>{_esc(prof.get('backup_name'))}</div><div class='tel'>{_esc(prof.get('backup_phone'))}</div>{bnote}</div>")
    for v in vets[:2]:
        contacts_html.append(f"<div class='cbox'><b>Tierarzt</b><div>{_esc(v['name'])}</div><div class='tel'>{_esc(v['phone'])}</div><small>{_esc(v['address'])}</small></div>")
    if emerg.get("name") or emerg.get("phone"):
        contacts_html.append(f"<div class='cbox emerg'><b>24h-Tierklinik</b><div>{_esc(emerg.get('name'))}</div><div class='tel'>{_esc(emerg.get('phone'))}</div><small>{_esc(emerg.get('address'))}</small></div>")

    pets_html = []
    for p in pets:
        meta = " · ".join(x for x in [p["age"], p["gender"], p["lifestyle"], p["breed"], f"Chip: {p['chip_number']}" if p["chip_number"] else ""] if x)
        meds_txt = " · ".join(x for x in [p["permanent_meds"], p["sitter_meds"]] if x)
        pets_html.append(f"""
        <div class='pet'>
          <div class='phead'><b>{_esc(p['name'])}</b><span>{_esc(meta)}</span></div>
          {f"<div class='pline warn'><b>Allergien / Medizin:</b> {_esc(' · '.join(x for x in [p['allergies'], p['conditions']] if x))}</div>" if (p['allergies'] or p['conditions']) else ''}
          {f"<div class='pline'><b>Fütterung:</b> {_esc(p['sitter_feeding'])}</div>" if p['sitter_feeding'] else ''}
          {f"<div class='pline'><b>Medikation:</b> {_esc(meds_txt)}</div>" if meds_txt else ''}
          {f"<div class='pline'><b>Besonderheiten &amp; Verstecke:</b> {_esc(p['sitter_notes'])}</div>" if p['sitter_notes'] else ''}
        </div>""")

    locs = [
        ("Futter-Lagerort", prof.get("loc_food")),
        ("Wassernäpfe", prof.get("loc_water")),
        ("Katzenklo", " · ".join(x for x in [prof.get("loc_litter"), f"Intervall: {prof.get('litter_interval')}" if prof.get("litter_interval") else ""] if x)),
        ("Transportbox", prof.get("loc_carrier")),
        ("Müllbeutel / Streu", prof.get("loc_trash")),
        ("Haushaltshinweise", prof.get("house_notes")),
    ]
    loc_rows = "".join(f"<tr><th>{_esc(k)}</th><td>{_esc(v)}</td></tr>" for k, v in locs if v)
    tasks_list = "".join(
        "<li><span class='chk'>☐</span> " + _esc(t["label"])
        + (f" <small>({_esc(t['time_hint'])})</small>" if t.get("time_hint") else "")
        + "</li>"
        for t in data["tasks"]
    )
    print_js = "<script>window.onload=()=>window.print()</script>" if autoprint else ""

    return f"""<!DOCTYPE html>
<html lang="de"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow">
<title>{_esc(title)} – {_esc(data['app_name'])}</title>
<style>
@page{{size:A4 portrait;margin:10mm}}
*{{box-sizing:border-box}}
body{{font:500 10.5px/1.38 Inter,system-ui,sans-serif;color:#231b18;margin:0;background:#fff}}
.head{{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;border-bottom:2px solid #c8563a;padding-bottom:8px;margin-bottom:10px}}
.head h1{{font:700 19px/1.15 Georgia,serif;margin:0;color:#c8563a}}
.head .sub{{color:#6b5c54;margin-top:3px;font-size:10.5px}}
.qrbox{{text-align:center;border:1px solid #e6d7cb;border-radius:10px;padding:5px 7px;flex:none}}
.qrbox small{{display:block;font-size:8.5px;color:#6b5c54;margin-top:2px}}
.sec{{margin-bottom:9px}}
.sec h2{{font:700 11.5px/1.2 Georgia,serif;margin:0 0 5px;color:#5a3a2e;text-transform:uppercase;letter-spacing:.04em}}
.cgrid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px}}
.cbox{{border:1px solid #e5d8cd;border-radius:8px;padding:6px 8px;background:#fffcf9}}
.cbox.emerg{{border-color:#c2453b;background:#fff4f2}}
.cbox b{{display:block;font-size:9.5px;color:#85746a;text-transform:uppercase}}
.cbox.emerg b{{color:#c2453b}}
.cbox .tel{{font-weight:700;font-size:11.5px;margin-top:1px}}
.pet{{border:1px solid #e5d8cd;border-radius:8px;padding:7px 9px;margin-bottom:6px;background:#fffdfa;page-break-inside:avoid}}
.phead{{display:flex;justify-content:space-between;gap:8px;align-items:baseline;border-bottom:1px solid #f0e4da;padding-bottom:3px;margin-bottom:4px}}
.phead b{{font:700 13px Georgia,serif}}
.phead span{{color:#6b5c54;font-size:9.5px}}
.pline{{margin-top:3px;white-space:pre-wrap}}
.pline.warn{{color:#9e2a22;background:#fff2f0;padding:3px 6px;border-radius:5px}}
.two{{display:grid;grid-template-columns:1.25fr 1fr;gap:10px;align-items:start}}
table.loc{{width:100%;border-collapse:collapse;font-size:10px}}
table.loc th{{text-align:left;width:36%;color:#6b5c54;padding:3px 6px 3px 0;vertical-align:top;border-bottom:1px solid #f0e4da}}
table.loc td{{padding:3px 0;border-bottom:1px solid #f0e4da;white-space:pre-wrap}}
ul.chklist{{list-style:none;margin:0;padding:0;display:grid;gap:4px}}
ul.chklist li{{border:1px solid #eee2d8;border-radius:6px;padding:4px 7px}}
.chk{{font-weight:700;margin-right:4px}}
.foot{{margin-top:8px;padding-top:5px;border-top:1px solid #e5d8cd;font-size:8.5px;color:#85746a;display:flex;justify-content:space-between}}
</style>{print_js}</head>
<body>
<div class="head">
  <div>
    <h1>{_esc(title)}</h1>
    <div class="sub">{_esc(data['app_name'])} · Notfallpass für Kühlschrank / Wohnungstür{f' · Zeitraum: {_esc(period)}' if period else ''}{f" · Sitter: {_esc(pinfo.get('sitter_name'))}" if pinfo.get('sitter_name') else ''}</div>
  </div>
  {f"<div class='qrbox'>{qr}<small>Live-Checkliste scannen</small></div>" if qr else ''}
</div>
<div class="sec"><h2>Notfallkontakte</h2><div class="cgrid">{''.join(contacts_html) or '<div class="cbox">Noch keine Kontakte hinterlegt.</div>'}</div></div>
<div class="sec"><h2>Tiere, Routinen &amp; Besonderheiten</h2>{''.join(pets_html) or '<p>Noch keine Tiere hinterlegt.</p>'}</div>
<div class="two">
  <div class="sec"><h2>Haushalt &amp; Lagerorte</h2>{f'<table class="loc">{loc_rows}</table>' if loc_rows else '<p>Keine Ortsangaben hinterlegt.</p>'}</div>
  <div class="sec"><h2>Tages-Checkliste</h2><ul class="chklist">{tasks_list}</ul></div>
</div>
<div class="foot"><span>Erstellt am {date.today().strftime('%d.%m.%Y')} · Nicht für Suchmaschinen indexiert</span><span>{_esc(share_url)}</span></div>
</body></html>"""


@router.get("/api/export/sitter-pass", response_class=HTMLResponse)
def export_sitter_pass_html(request: Request, pass_id: Optional[int] = None, autoprint: int = 0):
    conn = _db()
    p_row = None
    if pass_id is not None:
        p_row = conn.execute("SELECT * FROM sitter_passes WHERE id = ?", (pass_id,)).fetchone()
    else:
        p_row = conn.execute("SELECT * FROM sitter_passes WHERE is_active = 1 ORDER BY id DESC LIMIT 1").fetchone()
    data = _build_pass_payload(conn, p_row)
    conn.close()
    share_url = ""
    if p_row and p_row["is_active"]:
        base = str(request.base_url).rstrip("/")
        share_url = f"{base}/sitter/{p_row['token']}"
    return HTMLResponse(_render_emergency_pass_html(data, share_url=share_url, autoprint=autoprint), headers=NOINDEX_HDR)


@router.get("/api/export/sitter-pass.pdf")
def export_sitter_pass_pdf(request: Request, pass_id: Optional[int] = None):
    if not HAVE_PDF:
        raise HTTPException(status_code=501, detail="PDF-Erzeugung ist auf dem Server nicht installiert (weasyprint)")
    resp = export_sitter_pass_html(request, pass_id=pass_id, autoprint=0)
    pdf_bytes = WEASY_HTML(string=resp.body.decode("utf-8")).write_pdf()
    fname = f"sitter_notfallpass_{date.today().isoformat()}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{fname}"', **NOINDEX_HDR},
    )


# ---------------------------------------------------------------------------------------------
#  Oeffentliche Sitter-Ansicht (/sitter/{token} – kein Login, keine App, noindex)
# ---------------------------------------------------------------------------------------------

class SitterCheckIn(BaseModel):
    task_key: str
    task_label: str = ""
    task_kind: str = "other"
    checked: bool = True


def _sync_check_to_diary(conn: sqlite3.Connection, p_row: sqlite3.Row, task_label: str, task_kind: str) -> str:
    """Optionaler Uebertrag abgehakter Sitter-Fuetterungen/-Praeparate ins normale Tagebuch."""
    if not p_row["sync_to_diary"] or task_kind not in ("feed", "meds"):
        return ""
    try:
        aids = [int(x) for x in json.loads(p_row["animal_ids"] or "[]") if str(x).isdigit()]
    except ValueError:
        aids = []
    cats = conn.execute("SELECT id, name FROM cats ORDER BY sort, id").fetchall()
    if aids:
        cats = [c for c in cats if c["id"] in aids]
    if not cats:
        return ""
    now_iso = datetime.now().strftime("%Y-%m-%dT%H:%M")
    who = f"Sitter ({p_row['sitter_name']})" if p_row["sitter_name"] else "Sitter"
    bid = f"sit-{uuid.uuid4().hex[:12]}"
    if task_kind == "feed":
        m = conn.execute("SELECT id, name FROM manufacturers WHERE COALESCE(kind, 'food') = 'food' ORDER BY id LIMIT 1").fetchone()
        f = conn.execute("SELECT id, name FROM foods WHERE manufacturer_id = ? ORDER BY id LIMIT 1", (m["id"],)).fetchone() if m else None
        max_r = conn.execute("SELECT COALESCE(MAX(score), 3) AS mx FROM rating_levels").fetchone()["mx"]
        for c in cats:
            conn.execute(
                """INSERT INTO feedings (batch_id, cat_name, manufacturer_id, food_id, manufacturer_name, food_name, rating, notes, timestamp, kind, created_by_name)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'food', ?)""",
                (bid, c["name"], m["id"] if m else None, f["id"] if f else None,
                 m["name"] if m else "Sitter-Plan", f["name"] if f else task_label[:80],
                 int(max_r), f"Per Sitter-Checkliste: {task_label}", now_iso, who),
            )
        return f"feeding:{bid}"
    if task_kind == "meds":
        med = conn.execute("SELECT id, name, dose, unit FROM meds WHERE COALESCE(hidden, 0) = 0 ORDER BY sort, id LIMIT 1").fetchone()
        mname = med["name"] if med else task_label[:80]
        dose = (f"{med['dose']} {med['unit']}".strip() if med and med["dose"] else "")
        for c in cats:
            conn.execute(
                """INSERT INTO med_logs (batch_id, cat_id, cat_name, med_id, med_name, dose, with_food, timestamp, notes, created_by_name)
                   VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)""",
                (bid, c["id"], c["name"], med["id"] if med else None, mname, dose, now_iso, f"Per Sitter-Checkliste: {task_label}", who),
            )
        return f"med:{bid}"
    return ""


@router.get("/sitter/{token}/data")
def sitter_public_data(token: str):
    conn = _db()
    _prune_old_sitter_data(conn)
    conn.commit()
    p_row = _find_active_pass(conn, token)
    payload = _build_pass_payload(conn, p_row)
    conn.close()
    return Response(content=json.dumps(payload, ensure_ascii=False), media_type="application/json", headers=NOINDEX_HDR)


@router.post("/sitter/{token}/check")
def sitter_public_check(token: str, data: SitterCheckIn):
    conn = _db()
    p_row = _find_active_pass(conn, token)
    today = date.today().isoformat()
    key = re.sub(r"[^a-zA-Z0-9_-]", "", (data.task_key or "").strip())[:32]
    if not key:
        conn.close()
        raise HTTPException(status_code=400, detail="Aufgaben-Schlüssel fehlt")
    label = (data.task_label or key).strip()[:120]
    kind = data.task_kind if data.task_kind in TASK_KINDS else "other"
    now_iso = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    if data.checked:
        existing = conn.execute(
            "SELECT id, diary_ref FROM sitter_checks WHERE pass_id = ? AND day = ? AND task_key = ?",
            (p_row["id"], today, key),
        ).fetchone()
        diary_ref = existing["diary_ref"] if existing else _sync_check_to_diary(conn, p_row, label, kind)
        conn.execute(
            """INSERT INTO sitter_checks (pass_id, day, task_key, task_label, task_kind, checked_at, diary_ref)
               VALUES (?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT(pass_id, day, task_key) DO UPDATE SET checked_at = excluded.checked_at, task_label = excluded.task_label""",
            (p_row["id"], today, key, label, kind, now_iso, diary_ref),
        )
        conn.commit()
        if p_row["push_on_activity"]:
            who = p_row["sitter_name"] or "Sitter"
            notify_sitter_activity("Sitter-Checkliste", f"{who} hat abgehakt: {label}", tag=f"sitter-{p_row['id']}-{key}")
    else:
        conn.execute("DELETE FROM sitter_checks WHERE pass_id = ? AND day = ? AND task_key = ?", (p_row["id"], today, key))
        conn.commit()
    payload = _build_pass_payload(conn, p_row)
    conn.close()
    return Response(content=json.dumps({"status": "ok", "checks": payload["checks"]}, ensure_ascii=False),
                    media_type="application/json", headers=NOINDEX_HDR)


@router.post("/sitter/{token}/log")
async def sitter_public_log(token: str, note: str = Form(""), author: str = Form(""),
                            image: Optional[UploadFile] = File(None)):
    conn = _db()
    p_row = _find_active_pass(conn, token)
    txt = (note or "").strip()[:1500]
    who = (author or "").strip()[:60] or p_row["sitter_name"] or "Sitter"
    img_rel = ""
    if image is not None and image.filename:
        raw = await image.read(MAX_SITTER_PHOTO + 1)
        if len(raw) > MAX_SITTER_PHOTO:
            conn.close()
            raise HTTPException(status_code=413, detail="Foto zu groß (max. 10 MB)")
        ext = _ext_from_bytes(raw[:16])
        if not ext:
            conn.close()
            raise HTTPException(status_code=400, detail="Nur JPG, PNG, WebP oder GIF erlaubt")
        os.makedirs(UPLOAD_DIR, exist_ok=True)
        fname = f"sitter_{p_row['id']}_{datetime.now().strftime('%Y%m%d_%H%M%S_%f')}{ext}"
        with open(os.path.join(UPLOAD_DIR, fname), "wb") as out:
            out.write(raw)
        img_rel = f"/uploads/{fname}"
    if not txt and not img_rel:
        conn.close()
        raise HTTPException(status_code=400, detail="Bitte eine Notiz eingeben oder ein Foto wählen")
    now_iso = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    conn.execute(
        "INSERT INTO sitter_logs (pass_id, timestamp, author, note, image_path) VALUES (?, ?, ?, ?, ?)",
        (p_row["id"], now_iso, who, txt, img_rel),
    )
    conn.commit()
    if p_row["push_on_activity"]:
        body = f"{who}: {txt}" if txt else f"{who} hat ein Foto gesendet."
        notify_sitter_activity("Nachricht vom Sitter", body, tag=f"sitter-log-{p_row['id']}")
    payload = _build_pass_payload(conn, p_row)
    conn.close()
    return Response(content=json.dumps({"status": "ok", "logs": payload["logs"]}, ensure_ascii=False),
                    media_type="application/json", headers=NOINDEX_HDR)


@router.get("/sitter/{token}/photo/{filename}")
def sitter_public_photo(token: str, filename: str):
    if "/" in filename or "\\" in filename or ".." in filename:
        raise HTTPException(status_code=400, detail="Ungültiger Dateiname")
    conn = _db()
    p_row = _find_active_pass(conn, token)
    payload = _build_pass_payload(conn, p_row)
    conn.close()
    allowed = {p["photo_file"] for p in payload["pets"] if p["photo_file"]} | {l["photo_file"] for l in payload["logs"] if l["photo_file"]}
    if filename not in allowed:
        raise HTTPException(status_code=404, detail="Foto nicht gefunden")
    path = safe_upload_path(f"/uploads/{filename}")
    if not path or not os.path.exists(path):
        raise HTTPException(status_code=404, detail="Datei nicht gefunden")
    return FileResponse(path, headers=NOINDEX_HDR)


SITTER_PAGE_HTML = """<!DOCTYPE html>
<html lang="de"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>Sitter-Notfallpass</title>
<style>
:root{--bg:#fbf5ee;--card:#fffdfa;--ink:#2d2420;--mut:#7c6b61;--line:#eadcd0;--acc:#c8563a;--good:#3f8f5f;--goods:#e1f1e3;--bad:#c2453b;--bads:#fbe3df}
@media (prefers-color-scheme:dark){:root{--bg:#1a1411;--card:#241c18;--ink:#f5ebe3;--mut:#b5a398;--line:#3b2e27;--acc:#f08a6b;--good:#7bd39b;--goods:#1f3a29;--bad:#ff8f84;--bads:#4a2320}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:500 15px/1.45 system-ui,-apple-system,sans-serif;padding:12px 14px 40px}
.wrap{max-width:600px;margin:0 auto}
h1{font:700 22px/1.2 Georgia,serif;margin:0}
h2{font:700 16px/1.2 Georgia,serif;margin:0 0 10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px;margin-bottom:12px}
.hero{background:linear-gradient(135deg,color-mix(in srgb,var(--acc) 18%,var(--card)),var(--card))}
.muted{color:var(--mut);font-size:13.5px}
.calls{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px;margin-top:10px}
.call{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border-radius:12px;text-decoration:none;color:var(--ink);border:1px solid var(--line);background:var(--bg)}
.call.emerg{border-color:var(--bad);background:var(--bads)}
.call b{font-size:12px;color:var(--mut);text-transform:uppercase}.call.emerg b{color:var(--bad)}
.call span{font-weight:700;font-size:14px}
.task{display:flex;align-items:center;gap:12px;width:100%;text-align:left;border:1px solid var(--line);background:var(--bg);color:inherit;border-radius:13px;padding:12px;margin-bottom:8px;cursor:pointer;font:inherit}
.task.done{background:var(--goods);border-color:var(--good)}
.chk{width:24px;height:24px;border-radius:8px;border:2px solid var(--mut);display:grid;place-items:center;flex:none;font-weight:700}
.task.done .chk{background:var(--good);border-color:var(--good);color:#fff}
.grow{flex:1;min-width:0}
details{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:var(--bg)}
summary{cursor:pointer;font-weight:700;list-style:none;display:flex;justify-content:space-between;align-items:center}
summary::-webkit-details-marker{display:none}
.warn{background:var(--bads);color:var(--bad);padding:8px 10px;border-radius:10px;margin:6px 0;font-size:13.5px}
.kv{margin-top:6px;font-size:14px;white-space:pre-wrap}.kv b{color:var(--mut);font-size:12px;display:block}
input,textarea{width:100%;padding:10px 12px;border-radius:11px;border:1px solid var(--line);background:var(--bg);color:var(--ink);font:inherit;margin-bottom:8px}
.btn{border:0;border-radius:12px;padding:12px 16px;background:var(--acc);color:#fff;font:600 15px inherit;width:100%;cursor:pointer}
.btn:disabled{opacity:.5}
.log{border-top:1px solid var(--line);padding:8px 0}.log:first-child{border-top:0}
.log img,.petph{max-width:100%;border-radius:10px;margin-top:6px;display:block}
.petph{width:64px;height:64px;object-fit:cover;border-radius:50%;margin:0 10px 0 0;flex:none}
.row{display:flex;align-items:center;gap:8px}
#toast{position:fixed;left:50%;bottom:18px;transform:translateX(-50%);background:#222;color:#fff;padding:10px 16px;border-radius:999px;font-size:14px;display:none}
</style></head>
<body><div class="wrap" id="root"><div class="card">Lade Sitter-Pass …</div></div><div id="toast"></div>
<script>
const TOKEN=__TOKEN__;
const BASE='/sitter/'+encodeURIComponent(TOKEN);
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tel=s=>'tel:'+String(s||'').replace(/[^\\d+]/g,'');
const toast=m=>{const e=document.getElementById('toast');e.textContent=m;e.style.display='block';clearTimeout(toast._t);toast._t=setTimeout(()=>e.style.display='none',2800)};
let DATA=null;
async function load(){
  const r=await fetch(BASE+'/data');
  if(!r.ok){document.getElementById('root').innerHTML='<div class="card"><h2>Link nicht mehr aktiv</h2><p class="muted">Dieser Sitter-Link wurde widerrufen oder ist ungültig.</p></div>';return}
  DATA=await r.json();render();
}
function render(){
  const d=DATA,p=d.profile||{},info=d.pass||{};
  const doneMap=Object.fromEntries((d.checks||[]).map(c=>[c.task_key,c]));
  const calls=[];
  if(p.owner_phone)calls.push({c:'',l:'Besitzer',n:p.owner_name||'Besitzer',t:p.owner_phone});
  if(p.backup_phone)calls.push({c:'',l:'Ersatzkontakt',n:p.backup_name||'Ersatz',t:p.backup_phone});
  (d.vets||[]).forEach(v=>{if(v.phone)calls.push({c:'',l:'Tierarzt',n:v.name,t:v.phone})});
  if(d.emergency_clinic&&d.emergency_clinic.phone)calls.push({c:'emerg',l:'24h-Tierklinik',n:d.emergency_clinic.name||'Tierklinik',t:d.emergency_clinic.phone});
  const tasks=(d.tasks||[]).map(t=>{
    const ck=doneMap[t.key];
    return `<button type="button" class="task ${ck?'done':''}" onclick="toggleTask('${esc(t.key)}')">
      <span class="chk">${ck?'✓':''}</span>
      <span class="grow"><b>${esc(t.label)}</b>${t.time_hint?` <span class="muted">(${esc(t.time_hint)})</span>`:''}${ck?`<div class="muted">Erledigt um ${esc((ck.checked_at||'').slice(11,16))}</div>`:''}</span>
    </button>`;
  }).join('');
  const pets=(d.pets||[]).map(x=>`<details open><summary><span class="row">${x.photo_file?`<img class="petph" src="${BASE}/photo/${encodeURIComponent(x.photo_file)}" alt="">`:''}<span>${esc(x.name)}<div class="muted">${esc([x.age,x.gender,x.lifestyle].filter(Boolean).join(' · '))}</div></span></span></summary>
    ${(x.allergies||x.conditions)?`<div class="warn"><b>Notfall / Medizin:</b> ${esc([x.allergies,x.conditions].filter(Boolean).join(' · '))}</div>`:''}
    ${x.sitter_feeding?`<div class="kv"><b>Fütterungsplan</b>${esc(x.sitter_feeding)}</div>`:''}
    ${(x.permanent_meds||x.sitter_meds)?`<div class="kv"><b>Medikation &amp; Trick</b>${esc([x.permanent_meds,x.sitter_meds].filter(Boolean).join('\\n'))}</div>`:''}
    ${x.sitter_notes?`<div class="kv"><b>Besonderheiten &amp; Verstecke</b>${esc(x.sitter_notes)}</div>`:''}
    ${x.chip_number?`<div class="kv"><b>Chip / TASSO</b>${esc(x.chip_number)}</div>`:''}
  </details>`).join('');
  const locs=[['Futter',p.loc_food],['Wasser',p.loc_water],['Katzenklo',[p.loc_litter,p.litter_interval?'Intervall: '+p.litter_interval:''].filter(Boolean).join(' · ')],['Transportbox',p.loc_carrier],['Müllbeutel / Streu',p.loc_trash],['Hinweise',p.house_notes]].filter(x=>x[1]);
  const logs=(d.logs||[]).map(l=>`<div class="log"><div class="muted"><b>${esc(l.author)}</b> · ${esc((l.timestamp||'').replace('T',' ').slice(0,16))}</div>${l.note?`<div style="white-space:pre-wrap;margin-top:3px">${esc(l.note)}</div>`:''}${l.photo_file?`<img src="${BASE}/photo/${encodeURIComponent(l.photo_file)}" alt="Foto">`:''}</div>`).join('');
  document.getElementById('root').innerHTML=`
    <div class="card hero">
      <h1>${esc(info.title||'Sitter-Notfallpass')}</h1>
      <div class="muted">${esc(d.app_name)} · Heute ${esc(d.today)}${(info.date_from||info.date_to)?' · '+esc(info.date_from||'…')+' – '+esc(info.date_to||'…'):''}</div>
      ${calls.length?`<div class="calls">${calls.map(x=>`<a class="call ${x.c}" href="${tel(x.t)}"><b>${esc(x.l)}</b><span>${esc(x.n)}</span><small class="muted">${esc(x.t)}</small></a>`).join('')}</div>`:''}
    </div>
    <div class="card"><h2>Tages-Checkliste (${esc(d.today)})</h2>${tasks||'<p class="muted">Keine Aufgaben hinterlegt.</p>'}</div>
    <div class="card"><h2>Kurze Nachricht / Foto</h2>
      <form id="lform" onsubmit="sendLog(event)">
        <textarea id="lnote" rows="2" placeholder="z. B. Hat alles aufgefressen, alles bestens!"></textarea>
        <input id="limg" type="file" accept="image/*">
        <button class="btn" id="lbtn" type="submit">Eintrag senden</button>
      </form>
      ${logs?`<div style="margin-top:12px">${logs}</div>`:''}
    </div>
    <div class="card"><h2>Tiere &amp; Routinen</h2>${pets||'<p class="muted">Keine Tiere hinterlegt.</p>'}</div>
    ${locs.length?`<div class="card"><h2>Haushalt &amp; Orte</h2><details open><summary>Alle Lagerorte anzeigen</summary>${locs.map(([k,v])=>`<div class="kv"><b>${esc(k)}</b>${esc(v)}</div>`).join('')}</details></div>`:''}
  `;
}
async function toggleTask(key){
  const t=(DATA.tasks||[]).find(x=>x.key===key);if(!t)return;
  const done=(DATA.checks||[]).some(c=>c.task_key===key);
  const r=await fetch(BASE+'/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({task_key:t.key,task_label:t.label,task_kind:t.kind||'other',checked:!done})});
  if(!r.ok){toast('Speichern fehlgeschlagen');return}
  const j=await r.json();DATA.checks=j.checks||[];render();toast(!done?'Abgehakt ✓':'Haken entfernt');
}
async function sendLog(ev){
  ev.preventDefault();
  const btn=document.getElementById('lbtn'),note=document.getElementById('lnote').value.trim(),f=document.getElementById('limg').files[0];
  if(!note&&!f){toast('Bitte Notiz oder Foto eingeben');return}
  btn.disabled=true;
  const fd=new FormData();fd.append('note',note);if(f)fd.append('image',f);
  const r=await fetch(BASE+'/log',{method:'POST',body:fd});
  btn.disabled=false;
  if(!r.ok){toast('Senden fehlgeschlagen');return}
  const j=await r.json();DATA.logs=j.logs||[];render();toast('Nachricht gesendet ✓');
}
load();
</script></body></html>"""


@router.get("/sitter/{token}", response_class=HTMLResponse)
def sitter_public_page(token: str):
    conn = _db()
    _find_active_pass(conn, token)
    conn.close()
    page = SITTER_PAGE_HTML.replace("__TOKEN__", json.dumps(token))
    return HTMLResponse(page, headers=NOINDEX_HDR)
