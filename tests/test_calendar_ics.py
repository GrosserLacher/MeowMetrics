"""Tests für automatischen Kalender-Sync, .ics-Feed (RFC 5545), Token-Rotation, Datenschutz & Ausschlüsse."""
import sqlite3
from datetime import date, datetime, timedelta

from fastapi.testclient import TestClient

import app.calendar_sync as cal_m
import app.main as main_m


def _client():
    c = TestClient(main_m.app)
    st = c.get("/api/auth/status").json()
    if st["needs_setup"]:
        r = c.post("/api/setup-admin", json={"username": "admin", "password": "geheim1234"})
        assert r.status_code == 200
        return c
    conn = sqlite3.connect(main_m.DB_PATH)
    row = conn.execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()
    conn.close()
    tok = main_m._new_session(row[0])
    c.headers.update({"Authorization": f"Bearer {tok}"})
    return c


def _ensure_cat(c, name, birthday=None):
    cid = None
    for x in c.get("/api/cats").json():
        if x["name"] == name:
            cid = x["id"]
            break
    if cid is None:
        r = c.post("/api/cats", json={"name": name})
        assert r.status_code == 200
        cid = r.json()["id"]
    if birthday:
        rb = c.put(f"/api/health/birthday/{cid}", json={"birthday": birthday})
        assert rb.status_code == 200
    return cid


def test_calendar_token_auth_rotation_and_privacy():
    c = _client()
    anon = TestClient(main_m.app)

    # Standardmäßig aus
    st0 = c.get("/api/calendar/settings").json()
    assert st0["include_notes"] is False

    # Aktivieren erzeugt Token
    st1 = c.put("/api/calendar/settings", json={"enabled": True, "timezone": "Europe/Berlin", "lang": "de"}).json()
    assert st1["enabled"] is True
    assert st1["feed_path"].startswith("/calendar/")
    assert st1["feed_path"].endswith(".ics")
    old_path = st1["feed_path"]

    # Öffentlicher Zugriff ohne Cookie
    r_ok = anon.get(old_path)
    assert r_ok.status_code == 200
    assert "text/calendar" in r_ok.headers["content-type"]
    assert "BEGIN:VCALENDAR\r\n" in r_ok.text
    assert "END:VCALENDAR\r\n" in r_ok.text

    # Falsches Token -> 404
    assert anon.get("/calendar/ungueltig123.ics").status_code == 404

    # Token-Rotation invalidiert alten Link sofort
    st2 = c.post("/api/calendar/token/rotate").json()
    assert st2["feed_path"] != old_path
    assert anon.get(old_path).status_code == 404
    assert anon.get(st2["feed_path"]).status_code == 200


def test_calendar_projection_rules_and_exclusions():
    c = _client()
    today = date.today()
    simsa_id = _ensure_cat(c, "Simsa", birthday="2020-02-29")
    labimm_id = _ensure_cat(c, "LaBimm", birthday="2021-05-10")

    # Impfungen: ältere + neuere Tollwut (nur späteste darf erscheinen), geplante Impfung, no_expiry (ausgeschlossen)
    d_old = (today + timedelta(days=10)).isoformat()
    d_new = (today + timedelta(days=40)).isoformat()
    d_plan = (today + timedelta(days=15)).isoformat()
    c.post("/api/health/vaccinations", json={"cat_id": simsa_id, "vaccine_name": "Tollwut", "date_given": (today - timedelta(days=300)).isoformat(), "valid_until": d_old})
    c.post("/api/health/vaccinations", json={"cat_id": simsa_id, "vaccine_name": "Tollwut", "date_given": (today - timedelta(days=10)).isoformat(), "valid_until": d_new})
    c.post("/api/health/vaccinations", json={"cat_id": simsa_id, "vaccine_name": "Katzenschnupfen", "planned_date": d_plan})
    c.post("/api/health/vaccinations", json={"cat_id": simsa_id, "vaccine_name": "Grundimmunisierung", "date_given": (today - timedelta(days=20)).isoformat(), "no_expiry": True})

    # Geplanter TA-Besuch (sync_to_calendar Default = 1 für vet_visit, mit geheimer Notiz)
    future_ts = (datetime.now() + timedelta(days=7)).strftime("%Y-%m-%dT14:30")
    c.post("/api/events", json={"animal_id": labimm_id, "event_type": "vet_visit", "title": "Zahnkontrolle", "notes": "GEHEIME_NOTIZ", "timestamp": future_ts, "is_all_day": False, "duration_minutes": 45})

    # Reines Notiz-Event (Default sync_to_calendar = 0 -> darf nicht erscheinen)
    c.post("/api/events", json={"animal_id": labimm_id, "event_type": "stress", "title": "Staubsauger", "timestamp": future_ts})

    # Vergangenes Event (> 90 Tage Vergangenheit -> bleibt erhalten, nichts wird automatisch gelöscht)
    old_ts = (today - timedelta(days=120)).isoformat() + "T10:00"
    c.post("/api/events", json={"animal_id": labimm_id, "event_type": "vet_visit", "title": "Früherer Besuch", "timestamp": old_ts, "sync_to_calendar": True})

    # Behandlung (muss strikt ausgeschlossen bleiben!)
    c.post("/api/health/treatments", json={"cat_id": simsa_id, "title": "Post-OP Schmerzmittel", "interval_hours": 8})

    conn = cal_m._db()
    try:
        events = cal_m.collect_calendar_events(conn, today=today, lang="de", include_notes=False, tz_name="Europe/Berlin")
    finally:
        conn.close()

    summaries = [e["summary"] for e in events]
    assert "Simsa - Geburtstag (2020)" in summaries
    assert "LaBimm - Geburtstag (2021)" in summaries
    assert "Simsa - Impfung fällig - Tollwut" in summaries
    assert "Simsa - Impfung geplant - Katzenschnupfen" in summaries
    assert "LaBimm - Tierarztbesuch - Zahnkontrolle" in summaries
    assert "LaBimm - Tierarztbesuch - Früherer Besuch" in summaries

    # Deduplizierung Tollwut: genau 1 Eintrag, mit d_new
    rabies = [e for e in events if e["summary"] == "Simsa - Impfung fällig - Tollwut"]
    assert len(rabies) == 1
    assert rabies[0]["start"] == d_new

    # Schaltjahr-Regel für 29.02.
    simsa_bday = [e for e in events if e["summary"] == "Simsa - Geburtstag (2020)"][0]
    assert simsa_bday["rrule"] == "FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1"

    # Ausschlüsse (auf Test-Tiere bezogen, da die Test-DB über mehrere Tests geteilt wird)
    assert not any(s.startswith("Simsa -") and "Grundimmunisierung" in s for s in summaries)
    assert not any(s.startswith("LaBimm -") and "Staubsauger" in s for s in summaries)
    assert not any(s.startswith("Simsa -") and "Post-OP" in s for s in summaries)

    # Datenschutz: Notizen standardmäßig ausgeblendet
    vet_ev = [e for e in events if e["summary"] == "LaBimm - Tierarztbesuch - Zahnkontrolle"][0]
    assert vet_ev["description"] == ""
    assert vet_ev["all_day"] is False

    ics = cal_m.render_ics(events, tz_name="Europe/Berlin")
    assert "GEHEIME_NOTIZ" not in ics
    assert ("DTSTART:" in ics and "Z\r\n" in ics) or "DTSTART;TZID=Europe/Berlin:" in ics
    assert "DTSTART;VALUE=DATE:" in ics
    assert "BEGIN:VALARM" not in ics

    # Mit include_notes=True erscheinen Notizen
    conn = cal_m._db()
    try:
        events_notes = cal_m.collect_calendar_events(conn, today=today, lang="de", include_notes=True, tz_name="Europe/Berlin")
    finally:
        conn.close()
    ics_notes = cal_m.render_ics(events_notes, tz_name="Europe/Berlin")
    assert "GEHEIME_NOTIZ" in ics_notes


def test_ics_line_folding_and_escaping():
    long_title = "Simsa - Tierarztbesuch: " + ("Sehr lange Beschreibung mit, Komma; Semikolon " * 4)
    ics = cal_m.render_ics([{
        "uid": "fold-test@meowmetrics.local",
        "summary": long_title,
        "description": "Zeile 1\nZeile 2",
        "all_day": True,
        "start": "2026-12-30",
        "end": "2026-12-31",
        "rrule": "",
        "timezone": "Europe/Berlin",
    }])
    for line in ics.split("\r\n"):
        assert len(line.encode("utf-8")) <= 75
    assert "\\," in ics
    assert "\\;" in ics
    assert "Zeile 1\\nZeile 2" in ics
