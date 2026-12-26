"""Unit-Tests für Konfidenz-Ampel, Datenqualitäts-Flags, hours_since_last_stool und Red-Flag-Regeln."""
from datetime import datetime, timedelta
import sqlite3

from app.analytics_quality import (
    compute_confidence,
    compute_data_quality,
    compute_health_signals,
    compute_stool_metrics_for_cat,
    rule_blood_or_foreign_body,
    rule_food_refusal,
    rule_frequent_vomiting,
    rule_no_stool,
)


def _mem_db():
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute("CREATE TABLE cats (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, species TEXT DEFAULT 'cat', sort INTEGER DEFAULT 0)")
    conn.execute("""CREATE TABLE feedings (
        id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id TEXT, cat_name TEXT NOT NULL,
        manufacturer_id INTEGER, food_id INTEGER, manufacturer_name TEXT NOT NULL,
        food_name TEXT NOT NULL, rating INTEGER NOT NULL, notes TEXT, timestamp TEXT NOT NULL, kind TEXT DEFAULT 'food')""")
    conn.execute("""CREATE TABLE vomits (
        id INTEGER PRIMARY KEY AUTOINCREMENT, cat_name TEXT NOT NULL, vomit_type TEXT DEFAULT 'food',
        timestamp TEXT NOT NULL, notes TEXT, image_path TEXT,
        volume TEXT, consistency TEXT, has_hair INTEGER DEFAULT 0, has_food_pieces INTEGER DEFAULT 0,
        has_blood INTEGER DEFAULT 0, has_foreign_body INTEGER DEFAULT 0)""")
    conn.execute("""CREATE TABLE findings (
        id INTEGER PRIMARY KEY AUTOINCREMENT, cat_name TEXT NOT NULL, kind TEXT NOT NULL, bristol INTEGER,
        details TEXT DEFAULT '', location TEXT DEFAULT '', timestamp TEXT NOT NULL, notes TEXT DEFAULT '', images TEXT DEFAULT '[]')""")
    conn.execute("""CREATE TABLE context_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT, animal_id INTEGER, event_type TEXT NOT NULL,
        title TEXT NOT NULL, notes TEXT DEFAULT '', timestamp TEXT NOT NULL, created_at TEXT NOT NULL, created_by_name TEXT)""")
    conn.execute("CREATE TABLE vaccinations (id INTEGER PRIMARY KEY AUTOINCREMENT, cat_id INTEGER NOT NULL, vaccine_name TEXT NOT NULL, date_given TEXT, valid_until TEXT)")
    conn.execute("CREATE TABLE treatments (id INTEGER PRIMARY KEY AUTOINCREMENT, cat_id INTEGER NOT NULL, title TEXT NOT NULL, start_timestamp TEXT NOT NULL, end_timestamp TEXT, notes TEXT DEFAULT '', is_active INTEGER DEFAULT 1)")
    return conn


def test_confidence_levels_and_unknown():
    assert compute_confidence(0)["level"] == "low"
    assert compute_confidence(4)["level"] == "low"
    assert compute_confidence(5)["level"] == "medium"
    assert compute_confidence(14)["level"] == "medium"
    assert compute_confidence(15)["level"] == "high"
    assert compute_confidence(50, is_unknown=True)["level"] == "low"
    assert compute_confidence(50, is_unknown=True)["reason"] == "unknown_animal"


def test_data_quality_flags_unknown_invalid_and_negative_delta():
    conn = _mem_db()
    now = datetime(2026, 6, 15, 12, 0)
    conn.execute("INSERT INTO cats (name) VALUES ('Luna')")
    conn.execute("INSERT INTO feedings (cat_name, manufacturer_name, food_name, rating, timestamp) VALUES ('Luna', 'MAC', 'Huhn', 3, '2026-06-14T10:00')")
    conn.execute("INSERT INTO feedings (cat_name, manufacturer_name, food_name, rating, timestamp) VALUES ('Luna', 'MAC', 'Huhn', 3, 'INVALID_TS')")
    conn.execute("INSERT INTO vomits (cat_name, timestamp) VALUES ('Unbekannt', '2026-06-14T12:00')")
    conn.execute("INSERT INTO vomits (cat_name, timestamp) VALUES ('Luna', '2026-06-14T14:00')")

    dq = compute_data_quality(conn, days="30", negative_delta_count=2, now=now)
    assert dq["unknown_cat_count"] == 1
    assert dq["unknown_cat_share_pct"] == 50.0
    assert dq["invalid_timestamp_count"] == 1
    assert dq["negative_delta_count"] == 2
    assert dq["overall_confidence"] == "low"
    codes = {f["code"] for f in dq["flags"]}
    assert {"unknown_cat_entries", "invalid_timestamps", "negative_latency_deltas"} == codes
    conn.close()


def test_hours_since_last_stool_empty_and_active():
    conn = _mem_db()
    now = datetime(2026, 6, 15, 12, 0)
    conn.execute("INSERT INTO cats (name) VALUES ('Mia')")

    empty_m = compute_stool_metrics_for_cat(conn, "Mia", now_dt=now)
    assert empty_m["has_entries"] is False
    assert empty_m["hours_since_last_stool"] is None
    assert empty_m["stool_log_active"] is False

    # 1 Eintrag -> noch nicht aktiv (Schwelle >= 2 in 14 Tagen)
    t1 = (now - timedelta(hours=50)).strftime("%Y-%m-%dT%H:%M")
    conn.execute("INSERT INTO findings (cat_name, kind, bristol, timestamp) VALUES ('Mia', 'stool', 4, ?)", (t1,))
    m1 = compute_stool_metrics_for_cat(conn, "Mia", now_dt=now)
    assert m1["hours_since_last_stool"] == 50.0
    assert m1["stool_log_active"] is False
    assert rule_no_stool(m1, cat_id=1, species="cat") is None  # Fehlalarm-Schutz!

    # 2. Eintrag (vor 5 Tagen) -> jetzt aktiv -> 50h triggert Red Flag!
    t2 = (now - timedelta(days=5)).strftime("%Y-%m-%dT%H:%M")
    conn.execute("INSERT INTO findings (cat_name, kind, bristol, timestamp) VALUES ('Mia', 'stool', 4, ?)", (t2,))
    m2 = compute_stool_metrics_for_cat(conn, "Mia", now_dt=now)
    assert m2["stool_log_active"] is True
    alert = rule_no_stool(m2, cat_id=1, species="cat")
    assert alert is not None
    assert alert["rule_id"] == "no_stool_48h"
    assert alert["trigger"]["hours_since_last_stool"] == 50.0
    conn.close()


def test_red_flag_blood_and_foreign_body_window():
    conn = _mem_db()
    now = datetime(2026, 6, 15, 12, 0)
    # Alt (> 7 Tage) -> kein Trigger
    old_ts = (now - timedelta(days=10)).strftime("%Y-%m-%dT%H:%M")
    conn.execute("INSERT INTO vomits (cat_name, timestamp, has_blood) VALUES ('Leo', ?, 1)", (old_ts,))
    assert rule_blood_or_foreign_body(conn, cat_id=1, cat_name="Leo", species="cat", now_dt=now) == []

    # Aktuell (innerhalb 7 Tage): Fremdkörper im Spucken + Blut im Kot
    rec_ts = (now - timedelta(days=2)).strftime("%Y-%m-%dT%H:%M")
    conn.execute("INSERT INTO vomits (cat_name, timestamp, has_foreign_body) VALUES ('Leo', ?, 1)", (rec_ts,))
    conn.execute("INSERT INTO findings (cat_name, kind, bristol, details, timestamp) VALUES ('Leo', 'stool', 5, 'blood,mucus', ?)", (rec_ts,))
    alerts = rule_blood_or_foreign_body(conn, cat_id=1, cat_name="Leo", species="cat", now_dt=now)
    ids = {a["rule_id"] for a in alerts}
    assert ids == {"vomit_foreign_body", "stool_blood"}
    conn.close()


def test_red_flag_frequent_vomiting_all_types_and_threshold():
    conn = _mem_db()
    now = datetime(2026, 6, 15, 18, 0)
    # 2x in 24h -> noch kein Alert bei Schwelle 3
    for h in (2, 10):
        ts = (now - timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M")
        conn.execute("INSERT INTO vomits (cat_name, vomit_type, timestamp) VALUES ('Mia', 'bile_grass', ?)", (ts,))
    assert rule_frequent_vomiting(conn, cat_id=1, cat_name="Mia", species="cat", now_dt=now, threshold=3) is None

    # 3. Ereignis (Haarballen -> zählt mit, da ALLE Spuck-Ereignisse!) -> triggert
    ts3 = (now - timedelta(hours=18)).strftime("%Y-%m-%dT%H:%M")
    conn.execute("INSERT INTO vomits (cat_name, vomit_type, timestamp) VALUES ('Mia', 'hairball', ?)", (ts3,))
    alert = rule_frequent_vomiting(conn, cat_id=1, cat_name="Mia", species="cat", now_dt=now, threshold=3)
    assert alert is not None
    assert alert["rule_id"] == "frequent_vomiting_24h"
    assert alert["trigger"]["count"] == 3
    conn.close()


def test_red_flag_food_refusal_and_false_alarm_protection():
    conn = _mem_db()
    now = datetime(2026, 6, 15, 18, 0)

    # Keine Fütterung in 7 Tagen -> Fehlalarm-Schutz greift
    assert rule_food_refusal(conn, cat_id=1, cat_name="Milo", species="cat", now_dt=now) is None

    # Vor 30h positiv gefüttert, vor 4h nur verweigert (rating=1) -> triggert!
    t_pos = (now - timedelta(hours=30)).strftime("%Y-%m-%dT%H:%M")
    t_ref = (now - timedelta(hours=4)).strftime("%Y-%m-%dT%H:%M")
    conn.execute("INSERT INTO feedings (cat_name, manufacturer_name, food_name, rating, timestamp, kind) VALUES ('Milo', 'M', 'F', 3, ?, 'food')", (t_pos,))
    conn.execute("INSERT INTO feedings (cat_name, manufacturer_name, food_name, rating, timestamp, kind) VALUES ('Milo', 'M', 'F', 1, ?, 'food')", (t_ref,))
    # Trinken zählt nicht als positive Fütterung
    conn.execute("INSERT INTO feedings (cat_name, manufacturer_name, food_name, rating, timestamp, kind) VALUES ('Milo', 'Std', 'Wasser', 3, ?, 'drink')", (t_ref,))
    alert = rule_food_refusal(conn, cat_id=1, cat_name="Milo", species="cat", now_dt=now)
    assert alert is not None
    assert alert["rule_id"] == "food_refusal_24h"
    assert alert["severity"] == "high"
    assert "Trockenfutter" in alert["detail_de"]
    assert "dry food" in alert["detail_en"].lower()
    assert alert["trigger"]["hours_since_last_positive"] == 30.0

    # Mit aktiver Trockenfutter-Option (36h): nach 30h noch kein Alert!
    assert rule_food_refusal(conn, cat_id=1, cat_name="Milo", species="cat", now_dt=now, dry_food_always=True) is None

    # Nach 40h (36h < 40h <= 48h): gelber Hinweis (severity='notice', level='warning')
    now_40 = now + timedelta(hours=10)
    a_warn = rule_food_refusal(conn, cat_id=1, cat_name="Milo", species="cat", now_dt=now_40, dry_food_always=True)
    assert a_warn is not None
    assert a_warn["rule_id"] == "food_refusal_36h_notice"
    assert a_warn["severity"] == "notice"
    assert a_warn["level"] == "warning"

    # Nach 50h (> 48h, +12h nach 36h): roter Warnhinweis (severity='high', level='danger')
    now_50 = now + timedelta(hours=20)
    a_red = rule_food_refusal(conn, cat_id=1, cat_name="Milo", species="cat", now_dt=now_50, dry_food_always=True)
    assert a_red is not None
    assert a_red["rule_id"] == "food_refusal_48h"
    assert a_red["severity"] == "high"
    assert a_red["level"] == "danger"

    # Jetzt positive Fütterung (rating=2) vor 2h -> Alert verschwindet
    t_ok = (now - timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M")
    conn.execute("INSERT INTO feedings (cat_name, manufacturer_name, food_name, rating, timestamp, kind) VALUES ('Milo', 'M', 'F', 2, ?, 'food')", (t_ok,))
    assert rule_food_refusal(conn, cat_id=1, cat_name="Milo", species="cat", now_dt=now) is None
    conn.close()


def test_compute_health_signals_aggregation():
    conn = _mem_db()
    now = datetime(2026, 6, 15, 18, 0)
    conn.execute("INSERT INTO cats (name, species) VALUES ('Luna', 'cat')")
    conn.execute("INSERT INTO vomits (cat_name, timestamp, has_blood) VALUES ('Luna', '2026-06-15T10:00', 1)")
    res = compute_health_signals(conn, days="30", now=now)
    assert res["red_flags"]["has_red_flags"] is True
    assert res["red_flags"]["count"] == 1
    assert len(res["stool_metrics"]) == 1
    assert res["stool_metrics"][0]["hours_since_last_stool"] is None
    conn.close()


def test_red_flag_push_only_for_red_alerts_not_yellow_notice():
    from app.push import _due_red_flags, red_flag_message

    conn = _mem_db()
    conn.execute("CREATE TABLE push_sent (day TEXT, slot TEXT, tz INTEGER, PRIMARY KEY (day, slot, tz))")
    conn.execute("INSERT INTO cats (name, species) VALUES ('Milo', 'cat')")
    now = datetime(2026, 6, 15, 18, 0)
    t_40 = (now - timedelta(hours=40)).strftime("%Y-%m-%dT%H:%M")
    conn.execute(
        "INSERT INTO feedings (cat_name, manufacturer_name, food_name, rating, timestamp, kind) "
        "VALUES ('Milo', 'M', 'F', 3, ?, 'food')",
        (t_40,),
    )

    # Mit Trockenfutter-Option nach 40h: nur gelber Hinweis -> KEIN Push!
    assert _due_red_flags(conn, now, 120, 1, dry_food_always=True) == []

    # Ohne Trockenfutter-Option nach 40h: roter Warnhinweis -> Push fällig!
    due = _due_red_flags(conn, now, 120, 1, dry_food_always=False)
    assert len(due) == 1
    msg = red_flag_message("de", due[0]["alert"])
    assert "Warnhinweis" in msg["title"]
    assert "Milo" in msg["body"]

    # Nach 50h mit Trockenfutter-Option: roter Warnhinweis -> Push fällig!
    due_50 = _due_red_flags(conn, now + timedelta(hours=10), 120, 1, dry_food_always=True)
    assert len(due_50) == 1
    conn.close()
