"""
calendar_sync.py – Automatischer Kalender-Sync & abonnierbarer .ics-Feed (RFC 5545).
Ablage: app/calendar_sync.py

Projektion (deterministisch, identisch zu app/static/local/calendar-events.js):
  - vaccinations: planned_date (geplant) & valid_until (wenn no_expiry=0, nur spätestes je Tier + Impfname) -> Ganztages-Event
  - cats.birthday: jährliches Ganztages-Event (RRULE:FREQ=YEARLY, Schaltjahr-Regel für 29.02.)
  - context_events: nur explizite Einträge mit sync_to_calendar=1 (kein include_health-Overlay)
  - Ausgeschlossen: treatments, treatment_logs, meds, med_logs, health_values, feedings, vomits, findings, Erinnerungs-Events

Endpunkte:
  GET  /calendar/{token}.ics      Öffentlicher .ics-Feed (Token-authentifiziert, ohne Login-Cookie)
  GET  /api/calendar/settings     Status, Feed-Pfad (falls aktiv), Datenschutz-Toggle, Zeitzone
  PUT  /api/calendar/settings     Einstellungen ändern (nur Admin)
  POST /api/calendar/token/rotate Feed-Token neu erzeugen (nur Admin)
"""
import hmac
import os
import re
import secrets
import sqlite3
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import Response
from pydantic import BaseModel

try:
    from zoneinfo import ZoneInfo
except ImportError:  # pragma: no cover
    ZoneInfo = None

try:
    from app.events import EVENT_TYPE_LABELS_DE, EVENT_TYPE_LABELS_EN
except ImportError:
    from events import EVENT_TYPE_LABELS_DE, EVENT_TYPE_LABELS_EN

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
DEFAULT_TZ = os.environ.get("TZ", "Europe/Berlin") or "Europe/Berlin"
PAST_DAYS: Optional[int] = None
DEFAULT_DURATION_MINUTES = 60

router = APIRouter()

_TZ_RE = re.compile(r"^[A-Za-z0-9_+-]+(?:/[A-Za-z0-9_+-]+)*$")


def _db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _get_setting(conn: sqlite3.Connection, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row and row["value"] is not None else default


def _set_setting(conn: sqlite3.Connection, key: str, value: str) -> None:
    conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (key, value))


def _valid_tz(raw: Optional[str]) -> str:
    tz = (raw or "").strip() or DEFAULT_TZ
    if len(tz) > 64 or not _TZ_RE.fullmatch(tz):
        raise HTTPException(status_code=400, detail="Ungültige IANA-Zeitzone")
    if ZoneInfo is not None:
        try:
            ZoneInfo(tz)
        except Exception:
            raise HTTPException(status_code=400, detail=f"Unbekannte Zeitzone: {tz}")
    return tz


def _read_config(conn: sqlite3.Connection) -> Dict[str, Any]:
    enabled = _get_setting(conn, "calendar_feed_enabled", "0") == "1"
    token = _get_setting(conn, "calendar_feed_token", "")
    include_notes = _get_setting(conn, "calendar_include_notes", "0") == "1"
    tz_name = _get_setting(conn, "calendar_timezone", "") or DEFAULT_TZ
    lang = _get_setting(conn, "calendar_lang", "de")
    if lang not in ("de", "en"):
        lang = "de"
    return {
        "enabled": enabled,
        "token": token,
        "include_notes": include_notes,
        "timezone": tz_name,
        "lang": lang,
    }


def _event_title(prefix: str, label: str, title: str) -> str:
    t = (title or "").strip()
    lbl = (label or "").strip()
    if not t:
        return f"{prefix} - {lbl}" if lbl else prefix
    if lbl:
        tl, ll = t.lower(), lbl.lower()
        if tl == ll:
            return f"{prefix} - {lbl}"
        if tl.startswith(ll) and len(t) > len(lbl) and t[len(lbl)] in (":", "-", " "):
            rest = t[len(lbl):].lstrip(" :-").strip()
            return f"{prefix} - {lbl} - {rest}" if rest else f"{prefix} - {lbl}"
        return f"{prefix} - {lbl} - {t}"
    return f"{prefix} - {t}"


def _is_legacy_all_day(raw_ts: str, is_all_day_val: Any) -> bool:
    if is_all_day_val is not None:
        return bool(int(is_all_day_val))
    s = (raw_ts or "").strip()
    if len(s) == 10:
        return True
    return len(s) >= 16 and s[11:16] in ("00:00", "12:00")


def collect_calendar_events(
    conn: sqlite3.Connection,
    *,
    today: Optional[date] = None,
    lang: str = "de",
    include_notes: bool = False,
    tz_name: str = DEFAULT_TZ,
    past_days: Optional[int] = PAST_DAYS,
) -> List[Dict[str, Any]]:
    """Erzeugt die deterministische Liste aller Kalender-Einträge (Vergangenheit + Zukunft, keine Löschung vergangener Termine)."""
    ref_today = today or date.today()
    cutoff = (ref_today - timedelta(days=max(0, int(past_days)))) if past_days is not None else None
    en = (lang == "en")
    labels = EVENT_TYPE_LABELS_EN if en else EVENT_TYPE_LABELS_DE
    household_lbl = "Household" if en else "Haushalt"

    cats = {}
    for r in conn.execute("SELECT * FROM cats ORDER BY sort, id").fetchall():
        keys = r.keys()
        cats[int(r["id"])] = {
            "id": int(r["id"]),
            "uid": (r["uid"] if "uid" in keys and r["uid"] else f"cat-{r['id']}"),
            "name": (r["name"] or "").strip() or f"Tier {r['id']}",
            "birthday": (r["birthday"] or "").strip() if "birthday" in keys else "",
        }

    events: List[Dict[str, Any]] = []

    # 1) Geburtstage (jährliches Ganztages-Event, Schaltjahr-Regel für 29.02.)
    for c in cats.values():
        b_raw = c["birthday"]
        if not b_raw:
            continue
        try:
            b_date = date.fromisoformat(b_raw[:10])
        except ValueError:
            continue
        rrule = "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1" if (b_date.month == 2 and b_date.day == 29) else "FREQ=YEARLY"
        events.append({
            "key": f"bday:{c['uid']}",
            "uid": f"bday-{c['uid']}@meowmetrics.local",
            "kind": "birthday",
            "summary": f"{c['name']} - {'Birthday' if en else 'Geburtstag'} ({b_date.year})",
            "description": "",
            "all_day": True,
            "start": b_date.isoformat(),
            "end": (b_date + timedelta(days=1)).isoformat(),
            "rrule": rrule,
            "timezone": tz_name,
        })

    # 2) Impfungen: geplante Termine (planned_date) und späteste Fälligkeit (valid_until bei no_expiry=0)
    try:
        v_rows = conn.execute("SELECT * FROM vaccinations").fetchall()
    except sqlite3.OperationalError:
        v_rows = []

    newest_valid: Dict[tuple, Any] = {}
    for v in v_rows:
        cid = int(v["cat_id"])
        cat = cats.get(cid)
        if not cat:
            continue
        keys = v.keys()
        vuid = (v["uid"] if "uid" in keys and v["uid"] else f"vac-{v['id']}")
        vname = (v["vaccine_name"] or "").strip()
        if not vname:
            continue
        date_given = (v["date_given"] or "").strip() if "date_given" in keys else ""
        planned_raw = (v["planned_date"] or "").strip() if "planned_date" in keys else ""
        valid_raw = (v["valid_until"] or "").strip() if "valid_until" in keys else ""
        no_expiry = bool(v["no_expiry"]) if "no_expiry" in keys else False

        if planned_raw and not date_given:
            try:
                p_date = date.fromisoformat(planned_raw[:10])
            except ValueError:
                p_date = None
            if p_date and (cutoff is None or p_date >= cutoff):
                events.append({
                    "key": f"vac-plan:{vuid}",
                    "uid": f"vac-plan-{vuid}@meowmetrics.local",
                    "kind": "vaccination_planned",
                    "summary": f"{cat['name']} - {'Vaccination planned' if en else 'Impfung geplant'} - {vname}",
                    "description": "",
                    "all_day": True,
                    "start": p_date.isoformat(),
                    "end": (p_date + timedelta(days=1)).isoformat(),
                    "rrule": "",
                    "timezone": tz_name,
                })

        if valid_raw and not no_expiry:
            try:
                u_date = date.fromisoformat(valid_raw[:10])
            except ValueError:
                u_date = None
            if u_date:
                dedup_key = (cid, vname.lower())
                prev = newest_valid.get(dedup_key)
                if prev is None or u_date > prev["u_date"] or (u_date == prev["u_date"] and int(v["id"]) > prev["id"]):
                    newest_valid[dedup_key] = {
                        "id": int(v["id"]),
                        "uid": vuid,
                        "cat_name": cat["name"],
                        "vaccine_name": vname,
                        "u_date": u_date,
                    }

    for item in newest_valid.values():
        if cutoff is not None and item["u_date"] < cutoff:
            continue
        events.append({
            "key": f"vac-due:{item['uid']}",
            "uid": f"vac-due-{item['uid']}@meowmetrics.local",
            "kind": "vaccination_due",
            "summary": f"{item['cat_name']} - {'Vaccination due' if en else 'Impfung fällig'} - {item['vaccine_name']}",
            "description": "",
            "all_day": True,
            "start": item["u_date"].isoformat(),
            "end": (item["u_date"] + timedelta(days=1)).isoformat(),
            "rrule": "",
            "timezone": tz_name,
        })

    # 3) Explizite context_events mit sync_to_calendar=1 (keine Overlays)
    try:
        ev_rows = conn.execute("SELECT * FROM context_events").fetchall()
    except sqlite3.OperationalError:
        ev_rows = []

    for r in ev_rows:
        keys = r.keys()
        sync_flag = bool(r["sync_to_calendar"]) if "sync_to_calendar" in keys and r["sync_to_calendar"] is not None else (r["event_type"] == "vet_visit")
        if not sync_flag:
            continue
        ts_raw = (r["timestamp"] or "").strip()
        if len(ts_raw) < 10:
            continue
        try:
            ev_date = date.fromisoformat(ts_raw[:10])
        except ValueError:
            continue
        if cutoff is not None and ev_date < cutoff:
            continue
        aid = r["animal_id"]
        if aid is not None:
            cat = cats.get(int(aid))
            prefix = cat["name"] if cat else household_lbl
        else:
            prefix = household_lbl
        et = (r["event_type"] or "other").strip().lower()
        lbl = labels.get(et, et)
        summary = _event_title(prefix, lbl, r["title"] or "")
        euid = (r["uid"] if "uid" in keys and r["uid"] else f"ev-{r['id']}")
        all_day = _is_legacy_all_day(ts_raw, r["is_all_day"] if "is_all_day" in keys else None)
        desc = (r["notes"] or "").strip() if include_notes else ""

        if all_day:
            events.append({
                "key": f"ev:{euid}",
                "uid": f"ev-{euid}@meowmetrics.local",
                "kind": f"event:{et}",
                "summary": summary,
                "description": desc,
                "all_day": True,
                "start": ev_date.isoformat(),
                "end": (ev_date + timedelta(days=1)).isoformat(),
                "rrule": "",
                "timezone": tz_name,
            })
        else:
            try:
                start_dt = datetime.fromisoformat(ts_raw[:16])
            except ValueError:
                continue
            dur = r["duration_minutes"] if "duration_minutes" in keys and r["duration_minutes"] else DEFAULT_DURATION_MINUTES
            end_dt = start_dt + timedelta(minutes=int(dur))
            events.append({
                "key": f"ev:{euid}",
                "uid": f"ev-{euid}@meowmetrics.local",
                "kind": f"event:{et}",
                "summary": summary,
                "description": desc,
                "all_day": False,
                "start": start_dt.strftime("%Y-%m-%dT%H:%M"),
                "end": end_dt.strftime("%Y-%m-%dT%H:%M"),
                "rrule": "",
                "timezone": tz_name,
            })

    events.sort(key=lambda e: (e["start"], e["key"]))
    return events


def _ics_escape(text: str) -> str:
    return (
        (text or "")
        .replace("\\", "\\\\")
        .replace("\r\n", "\n")
        .replace("\r", "\n")
        .replace("\n", "\\n")
        .replace(";", "\\;")
        .replace(",", "\\,")
    )


def _fold_line(line: str) -> str:
    """RFC 5545 Section 3.1: max 75 Oktette pro Zeile, Umbruch mit CRLF + Leerzeichen."""
    raw = line.encode("utf-8")
    if len(raw) <= 75:
        return line
    parts: List[str] = []
    cur = ""
    limit = 75
    for ch in line:
        ch_len = len(ch.encode("utf-8"))
        if len(cur.encode("utf-8")) + ch_len > limit:
            parts.append(cur)
            cur = ch
            limit = 74  # Platz für führendes Leerzeichen der Folgezeile
        else:
            cur += ch
    if cur:
        parts.append(cur)
    return "\r\n ".join(parts)


def _fmt_utc_dt(ts16: str, tz_name: str) -> Optional[str]:
    if ZoneInfo is None:
        return None
    try:
        dt = datetime.fromisoformat(ts16[:16]).replace(tzinfo=ZoneInfo(tz_name))
        return dt.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    except Exception:
        return None


def render_ics(
    events: List[Dict[str, Any]],
    *,
    cal_name: str = "MeowMetrics",
    tz_name: str = DEFAULT_TZ,
    dtstamp_utc: Optional[datetime] = None,
) -> str:
    stamp = (dtstamp_utc or datetime.now(timezone.utc)).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//MeowMetrics//Calendar Sync//EN",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        f"X-WR-CALNAME:{_ics_escape(cal_name)}",
        f"X-WR-TIMEZONE:{_ics_escape(tz_name)}",
    ]
    for ev in events:
        lines.append("BEGIN:VEVENT")
        lines.append(f"UID:{_ics_escape(ev['uid'])}")
        lines.append(f"DTSTAMP:{stamp}")
        if ev["all_day"]:
            ds = ev["start"].replace("-", "")
            de = ev["end"].replace("-", "")
            lines.append(f"DTSTART;VALUE=DATE:{ds}")
            lines.append(f"DTEND;VALUE=DATE:{de}")
        else:
            ev_tz = ev.get("timezone") or tz_name
            utc_s = _fmt_utc_dt(ev["start"], ev_tz)
            utc_e = _fmt_utc_dt(ev["end"], ev_tz)
            if utc_s and utc_e:
                lines.append(f"DTSTART:{utc_s}")
                lines.append(f"DTEND:{utc_e}")
            else:
                ds = ev["start"].replace("-", "").replace(":", "") + "00"
                de = ev["end"].replace("-", "").replace(":", "") + "00"
                lines.append(f"DTSTART;TZID={_ics_escape(ev_tz)}:{ds}")
                lines.append(f"DTEND;TZID={_ics_escape(ev_tz)}:{de}")
        if ev.get("rrule"):
            lines.append(f"RRULE:{ev['rrule']}")
        lines.append(f"SUMMARY:{_ics_escape(ev['summary'])}")
        if ev.get("description"):
            lines.append(f"DESCRIPTION:{_ics_escape(ev['description'])}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold_line(x) for x in lines) + "\r\n"


def _require_admin(request: Request) -> None:
    user = getattr(request.state, "user", None)
    if not user or not user.get("is_admin"):
        raise HTTPException(status_code=403, detail="Nur für Administratoren")


def _public_settings(cfg: Dict[str, Any], is_admin: bool) -> Dict[str, Any]:
    token = cfg["token"]
    active = bool(cfg["enabled"] and token)
    return {
        "enabled": active,
        "has_token": bool(token),
        "feed_path": f"/calendar/{token}.ics" if active else "",
        "include_notes": cfg["include_notes"],
        "timezone": cfg["timezone"],
        "lang": cfg["lang"],
        "is_admin": is_admin,
    }


class CalendarSettingsIn(BaseModel):
    enabled: Optional[bool] = None
    include_notes: Optional[bool] = None
    timezone: Optional[str] = None
    lang: Optional[str] = None


@router.get("/api/calendar/settings")
def get_calendar_settings(request: Request):
    user = getattr(request.state, "user", None)
    is_admin = bool(user and user.get("is_admin"))
    conn = _db()
    try:
        cfg = _read_config(conn)
        return _public_settings(cfg, is_admin)
    finally:
        conn.close()


@router.put("/api/calendar/settings")
def update_calendar_settings(data: CalendarSettingsIn, request: Request):
    _require_admin(request)
    conn = _db()
    try:
        cfg = _read_config(conn)
        if data.enabled is not None:
            _set_setting(conn, "calendar_feed_enabled", "1" if data.enabled else "0")
            if data.enabled and not cfg["token"]:
                _set_setting(conn, "calendar_feed_token", secrets.token_urlsafe(32))
        if data.include_notes is not None:
            _set_setting(conn, "calendar_include_notes", "1" if data.include_notes else "0")
        if data.timezone is not None:
            _set_setting(conn, "calendar_timezone", _valid_tz(data.timezone))
        if data.lang is not None:
            if data.lang not in ("de", "en"):
                raise HTTPException(status_code=400, detail="Ungültige Sprache")
            _set_setting(conn, "calendar_lang", data.lang)
        conn.commit()
        return _public_settings(_read_config(conn), True)
    finally:
        conn.close()


@router.post("/api/calendar/token/rotate")
def rotate_calendar_token(request: Request):
    _require_admin(request)
    conn = _db()
    try:
        new_token = secrets.token_urlsafe(32)
        _set_setting(conn, "calendar_feed_token", new_token)
        _set_setting(conn, "calendar_feed_enabled", "1")
        conn.commit()
        return _public_settings(_read_config(conn), True)
    finally:
        conn.close()


@router.get("/calendar/{token}.ics")
def calendar_ics_feed(token: str):
    conn = _db()
    try:
        cfg = _read_config(conn)
        stored = cfg["token"]
        if not cfg["enabled"] or not stored or not hmac.compare_digest(stored, token):
            raise HTTPException(status_code=404, detail="Kalender-Feed nicht gefunden")
        events = collect_calendar_events(
            conn,
            lang=cfg["lang"],
            include_notes=cfg["include_notes"],
            tz_name=cfg["timezone"],
        )
        cal_name = os.environ.get("APP_NAME", "MeowMetrics") or "MeowMetrics"
        ics = render_ics(events, cal_name=cal_name, tz_name=cfg["timezone"])
        return Response(
            content=ics,
            media_type="text/calendar; charset=utf-8",
            headers={
                "Content-Disposition": 'inline; filename="meowmetrics.ics"',
                "Cache-Control": "no-store",
            },
        )
    finally:
        conn.close()
