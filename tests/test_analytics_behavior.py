"""Umfassende Tests für Verhaltens- & Akzeptanz-Analytics (Block 2)."""
from datetime import datetime
import sqlite3

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app.analytics_behavior import compute_behavior_analytics


def _make_memory_db(levels=None) -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute("CREATE TABLE cats (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, species TEXT DEFAULT 'cat', sort INTEGER DEFAULT 0)")
    conn.execute("CREATE TABLE manufacturers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT DEFAULT 'food', UNIQUE(name, kind))")
    conn.execute("CREATE TABLE foods (id INTEGER PRIMARY KEY AUTOINCREMENT, manufacturer_id INTEGER NOT NULL, name TEXT NOT NULL, UNIQUE(manufacturer_id, name))")
    conn.execute("""
        CREATE TABLE feedings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            batch_id TEXT,
            cat_name TEXT NOT NULL,
            manufacturer_id INTEGER,
            food_id INTEGER,
            manufacturer_name TEXT NOT NULL,
            food_name TEXT NOT NULL,
            rating INTEGER NOT NULL,
            notes TEXT,
            timestamp TEXT NOT NULL,
            kind TEXT DEFAULT 'food'
        )
    """)
    conn.execute("CREATE TABLE vomits (id INTEGER PRIMARY KEY AUTOINCREMENT, cat_name TEXT NOT NULL, vomit_type TEXT DEFAULT 'food', timestamp TEXT NOT NULL, notes TEXT, image_path TEXT)")
    conn.execute("CREATE TABLE vomit_types (key TEXT PRIMARY KEY, label TEXT NOT NULL, emoji TEXT DEFAULT '', relevant INTEGER DEFAULT 1, hidden INTEGER DEFAULT 0, sort INTEGER DEFAULT 0)")
    conn.execute("CREATE TABLE rating_levels (score INTEGER PRIMARY KEY, label TEXT NOT NULL, emoji TEXT DEFAULT '')")
    conn.executemany(
        "INSERT INTO vomit_types (key, label, emoji, relevant, sort) VALUES (?, ?, ?, ?, ?)",
        [
            ("food", "Unverdautes Futter", "", 1, 0),
            ("bile_grass", "Galle / Gras", "", 0, 1),
            ("hairball", "Haarballen", "", 0, 2),
            ("other", "Sonstiges", "", 1, 3),
        ],
    )
    lvls = levels or [(1, "Verweigert", ""), (2, "Okay", ""), (3, "Weggeatmet", "")]
    conn.executemany("INSERT INTO rating_levels (score, label, emoji) VALUES (?, ?, ?)", lvls)
    conn.commit()
    return conn


def _add_cat(conn, name, species="cat"):
    cur = conn.execute("INSERT INTO cats (name, species, sort) VALUES (?, ?, (SELECT COALESCE(MAX(sort), 0)+1 FROM cats))", (name, species))
    conn.commit()
    return cur.lastrowid


def _add_food(conn, man_name, food_name, kind="food"):
    row = conn.execute("SELECT id FROM manufacturers WHERE name = ? AND kind = ?", (man_name, kind)).fetchone()
    if row:
        mid = row["id"]
    else:
        mid = conn.execute("INSERT INTO manufacturers (name, kind) VALUES (?, ?)", (man_name, kind)).lastrowid
    frow = conn.execute("SELECT id FROM foods WHERE manufacturer_id = ? AND name = ?", (mid, food_name)).fetchone()
    if frow:
        fid = frow["id"]
    else:
        fid = conn.execute("INSERT INTO foods (manufacturer_id, name) VALUES (?, ?)", (mid, food_name)).lastrowid
    conn.commit()
    return mid, fid


def _add_batch(conn, batch_id, man_id, food_id, man_name, food_name, cat_ratings, ts, kind="food"):
    for cat, rating in cat_ratings.items():
        conn.execute(
            """INSERT INTO feedings (batch_id, cat_name, manufacturer_id, food_id, manufacturer_name, food_name, rating, timestamp, kind)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (batch_id, cat, man_id, food_id, man_name, food_name, rating, ts, kind),
        )
    conn.commit()


# ======================= 1. Leere DB & minimale Daten =======================

def test_empty_db_returns_clean_structure():
    conn = _make_memory_db()
    res = compute_behavior_analytics(conn, kind="food", days="30", now=datetime(2026, 12, 15, 12, 0))
    assert res["generated_at"]
    assert res["scale"]["min_score"] == 1
    assert res["scale"]["max_score"] == 3
    assert res["scale"]["span"] == 2
    assert res["summary"]["feeding_count"] == 0
    assert res["summary"]["avg_norm"] is None
    assert len(res["heatmap"]["cells"]) == 28
    assert all(c["count"] == 0 and c["avg_norm"] is None and c["low_sample"] is False for c in res["heatmap"]["cells"])
    assert res["fatigue"]["insufficient_data"] is True
    assert res["fatigue"]["fatigue_delta"] is None
    assert res["harmony"]["overall_score"] is None
    assert res["food_ranking"] == []
    assert res["brands"] == []
    assert res["trends"]["overall"]["insufficient_data"] is True
    assert res["rotation"]["variety_index"] is None
    assert res["rotation"]["overdue_foods"] == []


def test_minimal_data_marks_insufficient_and_low_sample():
    conn = _make_memory_db()
    _add_cat(conn, "Mia")
    mid, fid = _add_food(conn, "MAC's", "Huhn")
    _add_batch(conn, "b1", mid, fid, "MAC's", "Huhn", {"Mia": 3}, "2026-12-14T08:30")
    _add_batch(conn, "b2", mid, fid, "MAC's", "Huhn", {"Mia": 2}, "2026-12-14T18:30")

    res = compute_behavior_analytics(conn, kind="food", days="30", now=datetime(2026, 12, 15, 12, 0))
    assert res["fatigue"]["insufficient_data"] is True
    assert res["fatigue"]["sample_size"] == 2
    assert res["trends"]["overall"]["direction"] == "new"
    assert res["trends"]["overall"]["insufficient_data"] is True
    non_empty = [c for c in res["heatmap"]["cells"] if c["count"] > 0]
    assert len(non_empty) == 2
    assert all(c["low_sample"] is True for c in non_empty)
    assert res["brands"][0]["consistency"] == "insufficient"


# ======================= 2. Einzeltier vs. Mehrtier-Harmonie =======================

def test_harmony_score_single_vs_multipet_refusal_penalty():
    levels_5 = [(i, f"Stufe {i}", "") for i in range(1, 6)]
    conn = _make_memory_db(levels=levels_5)
    for name in ("Mia", "Leo", "Nala"):
        _add_cat(conn, name)
    mid, f_div = _add_food(conn, "Marke A", "Polarisierend")
    _, f_cons = _add_food(conn, "Marke A", "Konsens")
    _, f_solo = _add_food(conn, "Marke A", "Solo")

    # Polarisierend: 2x 5/5, 1x 1/5 -> avg_norm=0.6667, min=0, spread=1, refusal_ratio=1/3 -> stark bestraft (~25)
    _add_batch(conn, "b1", mid, f_div, "Marke A", "Polarisierend", {"Mia": 5, "Leo": 5, "Nala": 1}, "2026-12-10T08:00")
    # Konsens: 3x 4/5 -> avg_norm=0.75, min=0.75, spread=0, refusal=0 -> sehr harmonisch (~78.8)
    _add_batch(conn, "b2", mid, f_cons, "Marke A", "Konsens", {"Mia": 4, "Leo": 4, "Nala": 4}, "2026-12-11T08:00")
    # Solo: 1 Tier mit 4/5 -> single_pet=True, harmony=75.0
    _add_batch(conn, "b3", mid, f_solo, "Marke A", "Solo", {"Mia": 4}, "2026-12-12T08:00")

    res = compute_behavior_analytics(conn, kind="food", days="30", now=datetime(2026, 12, 15, 12, 0))
    by_food = {x["food_name"]: x for x in res["food_ranking"]}

    assert by_food["Solo"]["single_pet"] is True
    assert by_food["Solo"]["harmony_score"] == 75.0

    assert by_food["Polarisierend"]["single_pet"] is False
    assert by_food["Polarisierend"]["min_rating"] == 1
    assert by_food["Polarisierend"]["refusal_count"] == 1
    assert by_food["Polarisierend"]["participant_count"] == 3
    assert by_food["Polarisierend"]["harmony_score"] == pytest.approx(25.0, abs=0.2)

    assert by_food["Konsens"]["harmony_score"] == pytest.approx(78.8, abs=0.2)
    assert by_food["Konsens"]["harmony_score"] > by_food["Polarisierend"]["harmony_score"] + 50


# ======================= 3. Alle kind-Werte =======================

def test_all_kinds_food_snack_drink_and_all():
    conn = _make_memory_db()
    _add_cat(conn, "Mia")
    m_f, f_f = _add_food(conn, "M1", "Nassfutter", "food")
    m_s, f_s = _add_food(conn, "M2", "Knusper", "snack")
    m_d, f_d = _add_food(conn, "Standard", "Wasser", "drink")

    _add_batch(conn, "bf", m_f, f_f, "M1", "Nassfutter", {"Mia": 3}, "2026-12-10T08:00", kind="food")
    _add_batch(conn, "bs", m_s, f_s, "M2", "Knusper", {"Mia": 2}, "2026-12-10T12:00", kind="snack")
    _add_batch(conn, "bd", m_d, f_d, "Standard", "Wasser", {"Mia": 1}, "2026-12-10T18:00", kind="drink")

    for k, expected_name in (("food", "Nassfutter"), ("snack", "Knusper"), ("drink", "Wasser")):
        r = compute_behavior_analytics(conn, kind=k, days="30", now=datetime(2026, 12, 15, 12, 0))
        assert r["summary"]["feeding_count"] == 1
        assert [x["food_name"] for x in r["food_ranking"]] == [expected_name]

    r_all = compute_behavior_analytics(conn, kind="all", days="30", now=datetime(2026, 12, 15, 12, 0))
    assert r_all["summary"]["feeding_count"] == 3
    assert {x["kind"] for x in r_all["food_ranking"]} == {"food", "snack", "drink"}
    assert r_all["rotation"]["total_catalog_foods"] == 3
    assert r_all["rotation"]["coverage_ratio"] == 1.0


# ======================= 4. Variable Bewertungsstufen (2, 3, 5, 7) =======================

@pytest.mark.parametrize("n_levels", [2, 3, 5, 7])
def test_variable_rating_scales_normalization_consistent(n_levels):
    levels = [(i, f"L{i}", "") for i in range(1, n_levels + 1)]
    conn = _make_memory_db(levels=levels)
    _add_cat(conn, "Mia")
    _add_cat(conn, "Leo")
    mid, fid = _add_food(conn, "BrandX", "Sorte1")

    # Bestmögliche (max) und schlechteste (min=1) Bewertung
    _add_batch(conn, "b1", mid, fid, "BrandX", "Sorte1", {"Mia": n_levels, "Leo": n_levels}, "2026-12-10T08:00")
    _add_batch(conn, "b2", mid, fid, "BrandX", "Sorte1", {"Mia": 1, "Leo": 1}, "2026-12-11T08:00")

    res = compute_behavior_analytics(conn, kind="food", days="30", now=datetime(2026, 12, 15, 12, 0))
    assert res["scale"]["min_score"] == 1
    assert res["scale"]["max_score"] == n_levels
    assert res["scale"]["span"] == n_levels - 1
    assert res["summary"]["avg_norm"] == pytest.approx(0.5, abs=1e-4)
    assert res["summary"]["refusal_rate"] == pytest.approx(0.5, abs=1e-4)
    assert res["brands"][0]["std_dev"] == pytest.approx(0.5, abs=1e-4)


# ======================= 5. Trends, Zeitfenster, Tagesgrenzen & Zeitzonen =======================

def test_trends_up_down_stable_and_period_boundaries():
    conn = _make_memory_db()
    _add_cat(conn, "Mia")
    mid, f_up = _add_food(conn, "B", "Aufsteiger")
    _, f_dn = _add_food(conn, "B", "Absteiger")
    _, f_st = _add_food(conn, "B", "Konstant")

    now = datetime(2026, 12, 15, 12, 0)
    # Vorperiode (15..28 Tage alt bei days=14): 2026-11-17T12:00 .. 2026-12-01T12:00
    for i, day in enumerate((20, 22, 25)):
        _add_batch(conn, f"pu{i}", mid, f_up, "B", "Aufsteiger", {"Mia": 1}, f"2026-11-{day:02d}T10:00")
        _add_batch(conn, f"pd{i}", mid, f_dn, "B", "Absteiger", {"Mia": 3}, f"2026-11-{day:02d}T11:00")
        _add_batch(conn, f"ps{i}", mid, f_st, "B", "Konstant", {"Mia": 2}, f"2026-11-{day:02d}T12:00")

    # Aktuelle Periode (0..14 Tage alt): 2026-12-01T12:00 .. 2026-12-15T12:00
    for i, day in enumerate((3, 7, 12)):
        _add_batch(conn, f"cu{i}", mid, f_up, "B", "Aufsteiger", {"Mia": 3}, f"2026-12-{day:02d}T10:00")
        _add_batch(conn, f"cd{i}", mid, f_dn, "B", "Absteiger", {"Mia": 1}, f"2026-12-{day:02d}T11:00")
        _add_batch(conn, f"cs{i}", mid, f_st, "B", "Konstant", {"Mia": 2}, f"2026-12-{day:02d}T12:00")

    res = compute_behavior_analytics(conn, kind="food", days="14", now=now)
    by_food = {x["food_name"]: x["trend"] for x in res["food_ranking"]}

    assert by_food["Aufsteiger"]["direction"] == "up"
    assert by_food["Aufsteiger"]["symbol"] == "↑"
    assert by_food["Aufsteiger"]["delta_score"] == 2.0

    assert by_food["Absteiger"]["direction"] == "down"
    assert by_food["Absteiger"]["symbol"] == "↓"
    assert by_food["Absteiger"]["delta_score"] == -2.0

    assert by_food["Konstant"]["direction"] == "stable"
    assert by_food["Konstant"]["symbol"] == "→"
    assert by_food["Konstant"]["delta_score"] == 0.0


def test_timezone_offset_shifts_day_and_slot_for_offset_timestamps():
    conn = _make_memory_db()
    _add_cat(conn, "Mia")
    mid, fid = _add_food(conn, "B", "Mitternacht")
    # 2026-12-14 (Montag) 23:30 UTC -> in Europe/Berlin (+1) Dienstag (weekday=1) 00:30 (slot=night)
    # -> in America/New_York (-5) Montag (weekday=0) 18:30 (slot=evening)
    _add_batch(conn, "b1", mid, fid, "B", "Mitternacht", {"Mia": 3}, "2026-12-14T23:30:00Z")

    res_berlin = compute_behavior_analytics(conn, kind="food", days="all", tz="Europe/Berlin", now=datetime(2026, 12, 16, 12, 0))
    cells_b = [c for c in res_berlin["heatmap"]["cells"] if c["count"] > 0]
    assert len(cells_b) == 1
    assert cells_b[0]["weekday"] == 1
    assert cells_b[0]["slot"] == "night"

    res_ny = compute_behavior_analytics(conn, kind="food", days="all", tz="America/New_York", now=datetime(2026, 12, 16, 12, 0))
    cells_ny = [c for c in res_ny["heatmap"]["cells"] if c["count"] > 0]
    assert len(cells_ny) == 1
    assert cells_ny[0]["weekday"] == 0
    assert cells_ny[0]["slot"] == "evening"


# ======================= 6. Ermüdung, Marken-Benchmark, Rotation & Gelöschte Tiere =======================

def test_fatigue_brand_benchmark_and_rotation():
    conn = _make_memory_db()
    _add_cat(conn, "Mia")
    m1, f1 = _add_food(conn, "MarkeGut", "Huhn")
    _, f2 = _add_food(conn, "MarkeGut", "Lachs")
    m2, f3 = _add_food(conn, "MarkeMix", "Rind")
    _, f4 = _add_food(conn, "MarkeMix", "Ente")

    now = datetime(2026, 12, 20, 12, 0)
    # Überfällige Lieblingssorte (vor 25 Tagen zuletzt)
    _add_batch(conn, "old1", m1, f2, "MarkeGut", "Lachs", {"Mia": 3}, "2026-11-25T08:00")
    # 3 Zyklen mit Wiederholungs-Ermüdung: 1x=3, 2x=2, 3x=1
    seq = [
        ("2026-12-10T08:00", m1, f1, "MarkeGut", "Huhn", 3),
        ("2026-12-10T18:00", m1, f1, "MarkeGut", "Huhn", 2),
        ("2026-12-11T08:00", m1, f1, "MarkeGut", "Huhn", 1),
        ("2026-12-11T18:00", m2, f3, "MarkeMix", "Rind", 3),
        ("2026-12-12T08:00", m2, f3, "MarkeMix", "Rind", 2),
        ("2026-12-12T18:00", m2, f3, "MarkeMix", "Rind", 1),
        ("2026-12-13T08:00", m1, f1, "MarkeGut", "Huhn", 3),
        ("2026-12-13T18:00", m1, f1, "MarkeGut", "Huhn", 2),
        ("2026-12-14T08:00", m1, f1, "MarkeGut", "Huhn", 1),
    ]
    for i, (ts, mid, fid, mn, fn, r) in enumerate(seq):
        _add_batch(conn, f"s{i}", mid, fid, mn, fn, {"Mia": r}, ts)

    # Futterrelevantes Spucken 2h nach MarkeMix Rind + nicht-relevanter Haarballen (darf nicht zählen)
    conn.execute("INSERT INTO vomits (cat_name, vomit_type, timestamp) VALUES ('Mia', 'food', '2026-12-12T10:00')")
    conn.execute("INSERT INTO vomits (cat_name, vomit_type, timestamp) VALUES ('Mia', 'hairball', '2026-12-10T10:00')")
    conn.commit()

    res = compute_behavior_analytics(conn, kind="food", days="14", overdue_days=14, now=now)

    # Ermüdung: streak 1 = Ø 3.0, streak 2+ = Ø 1.5 -> delta = -1.5
    fat = res["fatigue"]
    assert fat["insufficient_data"] is False
    assert fat["fatigue_delta"] == pytest.approx(-1.5, abs=0.01)
    assert fat["delta_streak_3_plus"] == pytest.approx(-2.0, abs=0.01)

    # Marken-Benchmark + Spuck-Zuordnung
    bmap = {b["manufacturer_name"]: b for b in res["brands"]}
    assert bmap["MarkeMix"]["vomit_hits"] >= 1
    assert bmap["MarkeGut"]["vomit_hits"] == 0  # Haarballen ignoriert

    # Rotation: 2 von 4 Katalog-Sorten im 14-Tage-Fenster genutzt, Lachs überfällig (25 Tage)
    rot = res["rotation"]
    assert rot["total_catalog_foods"] == 4
    assert rot["catalog_foods_used"] == 2
    assert rot["coverage_ratio"] == 0.5
    assert 0.0 < rot["variety_index"] < 100.0
    assert any(x["food_name"] == "Lachs" and x["days_since_last_fed"] == 25 for x in rot["overdue_foods"])


def test_hide_deleted_and_animal_filter():
    conn = _make_memory_db()
    mia_id = _add_cat(conn, "Mia")
    mid, fid = _add_food(conn, "M", "F")
    _add_batch(conn, "b1", mid, fid, "M", "F", {"Mia": 3, "Geloescht": 1}, "2026-12-14T08:00")

    res_all = compute_behavior_analytics(conn, kind="food", days="30", hide_deleted=False, now=datetime(2026, 12, 15, 12, 0))
    assert res_all["summary"]["feeding_count"] == 2

    res_hide = compute_behavior_analytics(conn, kind="food", days="30", hide_deleted=True, now=datetime(2026, 12, 15, 12, 0))
    assert res_hide["summary"]["feeding_count"] == 1

    res_mia = compute_behavior_analytics(conn, kind="food", animal_id=mia_id, days="30", now=datetime(2026, 12, 15, 12, 0))
    assert res_mia["summary"]["feeding_count"] == 1
    assert res_mia["filters"]["animal_name"] == "Mia"
    assert res_mia["food_ranking"][0]["single_pet"] is True


# ======================= 7. HTTP-Endpunkt & Fehlerbehandlung =======================

def test_http_analytics_behavior_endpoint_and_auth(tmp_path, monkeypatch):
    import app.analytics as analytics_mod
    import app.extras as extras_mod

    iso_db = str(tmp_path / "analytics_http.db")
    monkeypatch.setattr(main, "DB_PATH", iso_db)
    monkeypatch.setattr(extras_mod, "DB_PATH", iso_db)
    monkeypatch.setattr(analytics_mod, "DB_PATH", iso_db)
    main.init_db()
    extras_mod.migrate()
    main.init_auth_tables()

    anon = TestClient(main.app)
    assert anon.get("/api/analytics/behavior").status_code == 401

    c = TestClient(main.app)
    r = c.post("/api/setup-admin", json={"username": "admin_an", "password": "geheim1234"})
    assert r.status_code == 200

    ok = c.get("/api/analytics/behavior?kind=all&days=30&tz=Europe/Berlin")
    assert ok.status_code == 200
    body = ok.json()
    for key in ("generated_at", "filters", "scale", "summary", "heatmap", "fatigue", "harmony", "food_ranking", "brands", "trends", "rotation"):
        assert key in body

    assert c.get("/api/analytics/behavior?kind=invalid").status_code == 400
    assert c.get("/api/analytics/behavior?days=0").status_code == 400
    assert c.get("/api/analytics/behavior?tz=Mars/Olympus").status_code == 400
    assert c.get("/api/analytics/behavior?animal_id=999999").status_code == 404
