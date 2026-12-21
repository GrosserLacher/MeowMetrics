"""Tests für Spuck- & Unverträglichkeits-Analytics (Block 1) und Berichtsexport-Integration."""
from datetime import datetime, timedelta
import sqlite3

from fastapi.testclient import TestClient

import app.main as main
from app.analytics_intolerance import (
    compute_intolerance_analytics,
    extract_ingredient_tokens,
    normalize_food_text,
    wilson_lower_bound_pct,
)


def _make_memory_db() -> sqlite3.Connection:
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
    conn.executemany(
        "INSERT INTO vomit_types (key, label, emoji, relevant, sort) VALUES (?, ?, ?, ?, ?)",
        [
            ("food", "Unverdautes Futter", "", 1, 0),
            ("bile_grass", "Galle / Gras", "", 0, 1),
            ("hairball", "Haarballen", "", 0, 2),
            ("other", "Sonstiges", "", 1, 3),
        ],
    )
    conn.commit()
    return conn


def _seed_cat(conn, name: str, species: str = "cat") -> int:
    cur = conn.execute("INSERT INTO cats (name, species) VALUES (?, ?)", (name, species))
    conn.commit()
    return int(cur.lastrowid)


def _seed_feeding(
    conn,
    cat_name: str,
    man_name: str,
    food_name: str,
    ts: datetime,
    *,
    kind: str = "food",
    rating: int = 3,
    batch_id: str = None,
):
    conn.execute(
        "INSERT INTO feedings (batch_id, cat_name, manufacturer_name, food_name, rating, timestamp, kind) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (batch_id, cat_name, man_name, food_name, rating, ts.strftime("%Y-%m-%dT%H:%M"), kind),
    )
    conn.commit()


def _seed_vomit(conn, cat_name: str, ts: datetime, vomit_type: str = "food", notes: str = ""):
    conn.execute(
        "INSERT INTO vomits (cat_name, vomit_type, timestamp, notes) VALUES (?, ?, ?, ?)",
        (cat_name, vomit_type, ts.strftime("%Y-%m-%dT%H:%M"), notes),
    )
    conn.commit()


# ---------- 1. Token-Extraktion & Normalisierung ----------

def test_token_extraction_multi_umlauts_and_boundaries():
    assert normalize_food_text("  Saftiges Huhn & Möhrchen (Bio)! ") == "saftiges huhn moehrchen bio"

    # Mehrfach-Proteine zählen bei beiden Tokens
    toks = {t["token"] for t in extract_ingredient_tokens("Lachs & Huhn")}
    assert toks == {"huhn", "lachs"}

    toks2 = {t["token"] for t in extract_ingredient_tokens("Rind & Hühnerherzen")}
    assert toks2 == {"huhn", "rind"}

    toks3 = {t["token"] for t in extract_ingredient_tokens("Ente, Pute & Huhn")}
    assert toks3 == {"ente", "huhn", "pute"}

    toks4 = {t["token"] for t in extract_ingredient_tokens("Känguru pur + Insekt")}
    assert toks4 == {"insekt", "kaenguru"}

    # Wortgrenzen: Seelachs darf nicht als Lachs matchen, Reis nicht als Ei
    assert {t["token"] for t in extract_ingredient_tokens("Seelachs mit Reis")} == {"reis", "seelachs"}

    # Unbekannte / leere Sortennamen filtern
    assert extract_ingredient_tokens("Multifleisch-Cocktail") == []
    assert extract_ingredient_tokens("") == []
    assert extract_ingredient_tokens(None) == []

    # Erweiterbare benutzerdefinierte Synonyme
    custom = extract_ingredient_tokens("Spezial-Alge Classic", custom_synonyms={"Alge": ["alge", "spirulina"]})
    assert [t["token"] for t in custom] == ["alge"]


def test_wilson_lower_bound_guards_small_samples():
    assert wilson_lower_bound_pct(0, 0) == 0.0
    assert wilson_lower_bound_pct(0, 10) == 0.0
    lo_1_of_1 = wilson_lower_bound_pct(1, 1)
    lo_10_of_10 = wilson_lower_bound_pct(10, 10)
    assert 15.0 < lo_1_of_1 < 25.0
    assert lo_10_of_10 > 70.0


# ---------- 2. Zutaten- & Protein-Trigger ----------

def test_ingredients_trigger_counts_rates_lift_and_low_sample():
    conn = _make_memory_db()
    try:
        _seed_cat(conn, "Mia")
        now = datetime(2026, 6, 15, 18, 0)

        # 6x Lachs & Huhn -> 3x Spucken danach (jeweils 1 Ereignis zählt 1x je Token)
        for i in range(6):
            ft = now - timedelta(days=10 - i, hours=6)
            _seed_feeding(conn, "Mia", "MAC's", "Lachs & Huhn", ft)
            if i < 3:
                _seed_vomit(conn, "Mia", ft + timedelta(hours=2), "food")

        # 2x Känguru pur -> 1x Spucken (geringe Fallzahl < 5)
        for i in range(2):
            ft = now - timedelta(days=3 - i, hours=4)
            _seed_feeding(conn, "Mia", "Mjamjam", "Känguru pur", ft)
            if i == 0:
                _seed_vomit(conn, "Mia", ft + timedelta(hours=1, minutes=30), "food")

        # 1x unbekannter Sortenname
        _seed_feeding(conn, "Mia", "Animonda", "Multifleisch-Cocktail", now - timedelta(days=1))

        # 1x Spucken mit 2 vorherigen Huhn-Fütterungen im 12h-Fenster -> darf nur 1x für Huhn zählen
        f_early = now - timedelta(hours=8)
        f_late = now - timedelta(hours=3)
        _seed_feeding(conn, "Mia", "Mjamjam", "Saftiges Huhn", f_early)
        _seed_feeding(conn, "Mia", "MAC's", "Hühnerherzen", f_late)
        _seed_vomit(conn, "Mia", now - timedelta(hours=1), "food")

        res = compute_intolerance_analytics(conn, kind="food", days="30", now=now)
        ing = res["ingredients"]
        by_tok = {x["token"]: x for x in ing["items"]}

        assert ing["unmatched_feeding_count"] == 1
        assert "Multifleisch-Cocktail" in ing["unmatched_foods"]

        # Huhn: 6 + 2 = 8 Fütterungen, 3 + 1 = 4 korrelierte Spuck-Ereignisse -> 50.0%
        assert by_tok["huhn"]["feeding_count"] == 8
        assert by_tok["huhn"]["vomit_count"] == 4
        assert by_tok["huhn"]["vomit_rate_pct"] == 50.0
        assert by_tok["huhn"]["low_sample"] is False
        assert by_tok["huhn"]["lift"] is not None

        # Lachs: 6 Fütterungen, 3 Spuck-Ereignisse -> 50.0%
        assert by_tok["lachs"]["feeding_count"] == 6
        assert by_tok["lachs"]["vomit_count"] == 3
        assert by_tok["lachs"]["low_sample"] is False

        # Känguru: 2 Fütterungen < 5 -> geringe Fallzahl
        assert by_tok["kaenguru"]["feeding_count"] == 2
        assert by_tok["kaenguru"]["vomit_count"] == 1
        assert by_tok["kaenguru"]["vomit_rate_pct"] == 50.0
        assert by_tok["kaenguru"]["low_sample"] is True
    finally:
        conn.close()


# ---------- 3. Latenz-Verteilung ----------

def test_latency_buckets_boundaries_negative_deltas_and_non_relevant():
    conn = _make_memory_db()
    try:
        _seed_cat(conn, "Leo")
        now = datetime(2026, 6, 20, 20, 0)

        # Bucket 0-1 h: exakt 0.0 h und exakt 1.0 h
        t1 = now - timedelta(days=5, hours=10)
        _seed_feeding(conn, "Leo", "M", "Huhn", t1)
        _seed_vomit(conn, "Leo", t1, "food")

        t2 = now - timedelta(days=4, hours=10)
        _seed_feeding(conn, "Leo", "M", "Huhn", t2)
        _seed_vomit(conn, "Leo", t2 + timedelta(hours=1), "food")

        # Bucket 1-4 h: 2.5 h (mit 2 Fütterungen davor -> jüngste Mahlzeit zählt!)
        t3 = now - timedelta(days=3, hours=10)
        _seed_feeding(conn, "Leo", "M", "Rind", t3 - timedelta(hours=5))
        _seed_feeding(conn, "Leo", "M", "Huhn", t3)
        _seed_vomit(conn, "Leo", t3 + timedelta(hours=2, minutes=30), "food")

        # Bucket 4-12 h: exakt 12.0 h
        t4 = now - timedelta(days=2, hours=15)
        _seed_feeding(conn, "Leo", "M", "Lamm", t4)
        _seed_vomit(conn, "Leo", t4 + timedelta(hours=12), "food")

        # Außerhalb 12h (> 12h) -> unmatched
        t5 = now - timedelta(days=8, hours=20)
        _seed_feeding(conn, "Leo", "M", "Ente", t5)
        _seed_vomit(conn, "Leo", t5 + timedelta(hours=13), "food")

        # Negatives Delta (-20 min, keine vorherige Mahlzeit) -> ausgeschlossen & gezählt
        t6 = now - timedelta(days=1, hours=5)
        _seed_vomit(conn, "Leo", t6 - timedelta(minutes=20), "food")
        _seed_feeding(conn, "Leo", "M", "Pute", t6)

        # Irrelevanter Typ (hairball) 30 min nach Mahlzeit -> standardmäßig ausgeschlossen
        t7 = now - timedelta(hours=4)
        _seed_feeding(conn, "Leo", "M", "Huhn", t7)
        _seed_vomit(conn, "Leo", t7 + timedelta(minutes=30), "hairball")

        res_default = compute_intolerance_analytics(conn, kind="food", days="30", now=now)
        lat = res_default["latency"]
        bmap = {b["key"]: b for b in lat["buckets"]}

        assert lat["matched_count"] == 4
        assert lat["negative_delta_count"] == 1
        assert lat["excluded_non_relevant_count"] == 1
        assert bmap["0_1h"]["count"] == 2
        assert bmap["0_1h"]["share_pct"] == 50.0
        assert bmap["1_4h"]["count"] == 1
        assert bmap["1_4h"]["share_pct"] == 25.0
        assert bmap["4_12h"]["count"] == 1
        assert bmap["4_12h"]["share_pct"] == 25.0
        # Deltas: [0.0, 1.0, 2.5, 12.0] -> Median = 1.75, Avg = 3.88
        assert lat["median_hours"] == 1.75
        assert lat["avg_hours"] == 3.88
        assert lat["dominant_bucket"] == "0_1h"

        # Mit include_non_relevant=True fließt hairball (0.5h) mit ein
        res_inc = compute_intolerance_analytics(conn, kind="food", days="30", include_non_relevant=True, now=now)
        lat_inc = res_inc["latency"]
        assert lat_inc["matched_count"] == 5
        assert lat_inc["excluded_non_relevant_count"] == 0
    finally:
        conn.close()


# ---------- 4. Nüchtern-Erbrechen-Detektor ----------

def test_fasting_detector_with_without_prior_meal_and_thresholds():
    conn = _make_memory_db()
    try:
        _seed_cat(conn, "Milo")
        now = datetime(2026, 6, 20, 12, 0)

        # Ereignis 1: keine vorherige Mahlzeit -> no_prior_feeding (nicht als >= 10h fälschen!)
        _seed_vomit(conn, "Milo", now - timedelta(days=10), "bile_grass")

        # Ereignis 2: Abendessen 20:00, Galle um 06:30 (+10.5 h) -> Nüchtern bei 10h, NICHT bei 12h
        meal1 = datetime(2026, 6, 17, 20, 0)
        _seed_feeding(conn, "Milo", "MAC's", "Huhn", meal1, kind="food")
        # Snack zwischendurch zählt nicht als Hauptmahlzeit (primär kind='food')
        _seed_feeding(conn, "Milo", "SnackCo", "Leckerli", meal1 + timedelta(hours=5), kind="snack")
        _seed_vomit(conn, "Milo", meal1 + timedelta(hours=10, minutes=30), "bile_grass")

        # Ereignis 3: Abendessen 19:00, Galle um 08:00 (+13.0 h) -> Nüchtern bei 10h und 12h
        meal2 = datetime(2026, 6, 18, 19, 0)
        _seed_feeding(conn, "Milo", "MAC's", "Rind", meal2, kind="food")
        _seed_vomit(conn, "Milo", meal2 + timedelta(hours=13), "bile_grass")

        # Ereignis 4: nur 4h nach Hauptmahlzeit -> nicht nüchtern
        meal3 = datetime(2026, 6, 19, 12, 0)
        _seed_feeding(conn, "Milo", "MAC's", "Ente", meal3, kind="food")
        _seed_vomit(conn, "Milo", meal3 + timedelta(hours=4), "bile_grass")

        res10 = compute_intolerance_analytics(conn, days="30", fasting_threshold_hours=10.0, now=now)
        f10 = res10["fasting"]
        assert f10["total_bile_events"] == 4
        assert f10["no_prior_feeding_count"] == 1
        assert f10["evaluated_events"] == 3
        assert f10["fasting_count"] == 2
        assert f10["fasting_share_pct"] == 50.0
        assert f10["alert"] is True
        assert f10["hint"] is not None
        assert any(e["status"] == "no_prior_feeding" and e["hours_since_last_feeding"] is None for e in f10["events"])

        res12 = compute_intolerance_analytics(conn, days="30", fasting_threshold_hours=12.0, now=now)
        f12 = res12["fasting"]
        assert f12["fasting_count"] == 1
        assert f12["alert"] is False
    finally:
        conn.close()


# ---------- 5. Relative Risikoberechnung & Division-by-Zero-Schutz ----------

def test_relative_risk_rates_and_division_by_zero_guard():
    conn = _make_memory_db()
    try:
        _seed_cat(conn, "Nala")
        now = datetime(2026, 6, 20, 18, 0)

        # Häufige Sorte: 10 Fütterungen (Tag 25..16), 2 Spuck-Ereignisse -> 2.0 / 10 Fütt., 20.0%, sufficient
        for i in range(10):
            ft = now - timedelta(days=25 - i, hours=4)
            _seed_feeding(conn, "Nala", "MAC's", "Rind pur", ft)
            if i in (1, 5):
                _seed_vomit(conn, "Nala", ft + timedelta(hours=2), "food")

        # Seltene Sorte: 1 Fütterung, 1 Spuck-Ereignis -> 10.0 / 10 Fütt., 100.0%, low_sample=True
        ft_rare = now - timedelta(days=2, hours=5)
        _seed_feeding(conn, "Nala", "Mjamjam", "Känguru pur", ft_rare)
        _seed_vomit(conn, "Nala", ft_rare + timedelta(hours=1), "food")

        # Edge Case Division-by-Zero: Fütterung 2h VOR dem 7-Tage-Fenster, Spucken 1h IM 7-Tage-Fenster
        ft_edge = now - timedelta(days=7, hours=2)
        _seed_feeding(conn, "Nala", "EdgeBrand", "Strauß pur", ft_edge)
        _seed_vomit(conn, "Nala", now - timedelta(days=6, hours=22), "food")

        res30 = compute_intolerance_analytics(conn, days="30", now=now)
        by_food = {x["food_name"]: x for x in res30["relative_risk"]["by_food"]}
        assert by_food["Rind pur"]["rate_per_feeding"] == 0.2
        assert by_food["Rind pur"]["rate_per_10_feedings"] == 2.0
        assert by_food["Rind pur"]["rate_pct"] == 20.0
        assert by_food["Rind pur"]["low_sample"] is False
        assert by_food["Känguru pur"]["rate_pct"] == 100.0
        assert by_food["Känguru pur"]["low_sample"] is True
        assert by_food["Känguru pur"]["wilson_lower_pct"] < 30.0
        # Sortierung: ausreichende Fallzahl mit Treffern vor low_sample
        assert res30["relative_risk"]["by_food"][0]["food_name"] == "Rind pur"

        # 7-Tage-Fenster: Strauß pur hat 0 Fütterungen im Fenster, aber 1 Lookback-Treffer -> kein ZeroDivisionError
        res7 = compute_intolerance_analytics(conn, days="7", now=now)
        edge_row = next(x for x in res7["relative_risk"]["by_food"] if x["food_name"] == "Strauß pur")
        assert edge_row["feeding_count"] == 0
        assert edge_row["vomit_count"] == 1
        assert edge_row["rate_per_10_feedings"] is None
        assert edge_row["rate_pct"] is None
    finally:
        conn.close()


# ---------- 6. Rolling-Window-Trends (7 / 30 / 90 Tage) ----------

def test_unknown_vomits_not_attributed_to_every_pet_by_default():
    conn = _make_memory_db()
    try:
        _seed_cat(conn, "Mia")
        _seed_cat(conn, "Leo")
        now = datetime(2026, 6, 20, 18, 0)
        t = now - timedelta(days=2, hours=5)
        for name in ("Mia", "Leo"):
            _seed_feeding(conn, name, "M", "Huhn pur", t)
        _seed_vomit(conn, "Unbekannt", t + timedelta(hours=2), "food")

        res = compute_intolerance_analytics(conn, days="30", now=now)
        assert res["relative_risk"]["by_food"][0]["vomit_count"] == 0
        assert res["summary"]["unknown_vomit_excluded"] == 1
        assert res["summary"]["vomit_count_evaluated"] == 0

        res_inc = compute_intolerance_analytics(conn, days="30", include_unknown=True, now=now)
        assert res_inc["relative_risk"]["by_food"][0]["vomit_count"] == 1
        assert res_inc["filters"]["include_unknown"] is True
    finally:
        conn.close()


# ---------- 6b. Rolling-Window-Trends (7 / 30 / 90 Tage) ----------

def test_rolling_window_trends_empty_single_and_multi_pet():
    conn = _make_memory_db()
    try:
        now = datetime(2026, 6, 20, 12, 0)

        # Leere DB -> insufficient_data, keine Abstürze
        empty_res = compute_intolerance_analytics(conn, now=now)
        assert empty_res["rolling_trends"]["overall"]["status"] == "insufficient_data"
        assert empty_res["rolling_trends"]["per_pet"] == []

        _seed_cat(conn, "Mia")
        _seed_cat(conn, "Leo")

        # Mia: 3 relevante Spuck-Ereignisse in letzten 7 Tagen, 1 vor 50 Tagen -> 90d = 4 -> 7d-Rate >> 90d-Rate -> spike
        _seed_feeding(conn, "Mia", "M", "Huhn", now - timedelta(days=5))
        _seed_vomit(conn, "Mia", now - timedelta(days=50), "food")
        _seed_vomit(conn, "Mia", now - timedelta(days=5), "food")
        _seed_vomit(conn, "Mia", now - timedelta(days=3), "food")
        _seed_vomit(conn, "Mia", now - timedelta(days=1), "food")
        # Plus 2 nicht-relevante Haarballen für Mia
        _seed_vomit(conn, "Mia", now - timedelta(days=2), "hairball")
        _seed_vomit(conn, "Mia", now - timedelta(days=4), "hairball")

        # Leo: Fütterungen vorhanden, 0 Spucken in 90 Tagen -> normal
        _seed_feeding(conn, "Leo", "M", "Lachs", now - timedelta(days=2))

        res = compute_intolerance_analytics(conn, days="14", now=now)
        per_pet = {p["cat_name"]: p for p in res["rolling_trends"]["per_pet"]}

        # Mia: spike (und days="14" darf das 90-Tage-Fenster NICHT abschneiden!)
        assert per_pet["Mia"]["count_7d"] == 3
        assert per_pet["Mia"]["count_30d"] == 3
        assert per_pet["Mia"]["count_90d"] == 4
        assert per_pet["Mia"]["status"] == "spike"
        assert per_pet["Mia"]["ratio"] >= 2.0
        assert "häufiger als in den letzten 90 Tagen" in per_pet["Mia"]["summary_text"]
        assert per_pet["Mia"]["all"]["count_7d"] == 5

        # Leo: normal
        assert per_pet["Leo"]["count_90d"] == 0
        assert per_pet["Leo"]["status"] == "normal"

        # Sortierung: spike vor normal
        assert res["rolling_trends"]["per_pet"][0]["cat_name"] == "Mia"
    finally:
        conn.close()


# ---------- 7. HTTP-Contract, Filter, gelöschte Tiere & Berichtsexport ----------

def test_http_contract_filters_and_report_export(tmp_path, monkeypatch):
    import app.analytics as analytics_mod
    import app.audit as audit_mod
    import app.cats as cats_mod
    import app.extras as extras_mod
    import app.features as features_mod
    import app.findings as findings_mod
    import app.health as health_mod
    import app.inventory as inventory_mod
    import app.meds as meds_mod
    import app.report as report_mod
    import app.sync as sync_mod
    import app.vets as vets_mod

    iso_db = str(tmp_path / "intolerance_http.db")
    for mod in (main, analytics_mod, extras_mod, cats_mod, health_mod, meds_mod, findings_mod, vets_mod, features_mod, inventory_mod, audit_mod, sync_mod, report_mod):
        if hasattr(mod, "DB_PATH"):
            monkeypatch.setattr(mod, "DB_PATH", iso_db)

    main.init_db()
    extras_mod.migrate()
    main.migrate_health()
    main.migrate_meds()
    main.migrate_cats()
    main.migrate_findings()
    main.migrate_vets()
    main.migrate_features()
    main.migrate_inventory()
    audit_mod.migrate()
    main.migrate_sync()
    main.init_auth_tables()

    # Unauthentifiziert -> 401
    anon = TestClient(main.app)
    assert anon.get("/api/analytics/intolerance").status_code == 401

    client = TestClient(main.app)
    assert client.post("/api/setup-admin", json={"username": "admin_intol", "password": "secret123"}).status_code == 200
    r_cat = client.post("/api/animals", json={"name": "Luna", "species": "cat"})
    assert r_cat.status_code == 200
    luna_id = r_cat.json()["id"]

    # Ungültige Parameter -> 400 / 404
    assert client.get("/api/analytics/intolerance?kind=invalid").status_code == 400
    assert client.get("/api/analytics/intolerance?days=0").status_code == 400
    assert client.get("/api/analytics/intolerance?animal_id=99999").status_code == 404
    assert client.get("/api/analytics/intolerance?tz=Invalid/Zone").status_code == 400
    assert client.get("/api/analytics/intolerance?fasting_threshold_hours=0.5").status_code == 400

    # Daten anlegen (inkl. gelöschtes historisches Tier "OldCat")
    conn = sqlite3.connect(iso_db)
    conn.row_factory = sqlite3.Row
    try:
        now = datetime.now().replace(second=0, microsecond=0)
        for i in range(5):
            ft = now - timedelta(days=i + 1, hours=5)
            _seed_feeding(conn, "Luna", "MAC's", "Lachs & Huhn", ft, kind="food")
            if i < 2:
                _seed_vomit(conn, "Luna", ft + timedelta(hours=2), "food")
        # Galle 11h nach Mahlzeit
        meal_b = now - timedelta(days=2, hours=13)
        _seed_feeding(conn, "Luna", "MAC's", "Lachs & Huhn", meal_b, kind="food")
        _seed_vomit(conn, "Luna", meal_b + timedelta(hours=11), "bile_grass")
        # Gelöschtes Tier
        _seed_feeding(conn, "OldCat", "MAC's", "Rind pur", now - timedelta(days=2, hours=3))
        _seed_vomit(conn, "OldCat", now - timedelta(days=2, hours=1), "food")
    finally:
        conn.close()

    # Valid Contract
    r_ok = client.get(f"/api/analytics/intolerance?kind=food&animal_id={luna_id}&days=30&tz=Europe/Berlin")
    assert r_ok.status_code == 200
    payload = r_ok.json()
    for key in ("generated_at", "disclaimer", "filters", "summary", "ingredients", "latency", "fasting", "relative_risk", "rolling_trends"):
        assert key in payload
    assert "keine medizinische Diagnose" in payload["disclaimer"]
    assert payload["filters"]["animal_id"] == luna_id

    # hide_deleted Filter
    r_all = client.get("/api/analytics/intolerance?days=30&hide_deleted=false").json()
    r_hd = client.get("/api/analytics/intolerance?days=30&hide_deleted=true").json()
    assert any(p["cat_name"] == "OldCat" for p in r_all["rolling_trends"]["per_pet"])
    assert not any(p["cat_name"] == "OldCat" for p in r_hd["rolling_trends"]["per_pet"])

    # cat_name Filter funktioniert auch für historische Tiere
    r_hist = client.get("/api/analytics/intolerance?cat_name=OldCat&days=30")
    assert r_hist.status_code == 200
    assert r_hist.json()["summary"]["vomit_count_evaluated"] == 1

    # Berichtsexport enthält Intoleranz-Analyse + kurze Erklärtexte (DE & EN, split & mixed) wenn vomit gewählt
    rep_de = client.get("/api/export/report?kinds=food,vomit&days=30&lang=de&autoprint=0")
    assert rep_de.status_code == 200
    assert "Spuck- &amp; Unverträglichkeits-Analyse" in rep_de.text
    assert "Zutaten- &amp; Protein-Trigger" in rep_de.text
    assert "Relative Spuck-Rate je Sorte" in rep_de.text
    assert "Nüchtern-Erbrechen" in rep_de.text
    assert "class='intol-help'" in rep_de.text

    # Gezielte Auswahl einzelner Auswertungen im Bericht (analyses=trend,risk)
    rep_sub = client.get("/api/export/report?kinds=food,vomit&days=30&lang=de&autoprint=0&analyses=trend,risk")
    assert rep_sub.status_code == 200
    assert "Häufigkeitstrend" in rep_sub.text
    assert "Relative Spuck-Rate je Sorte" in rep_sub.text
    assert "Zutaten- &amp; Protein-Trigger" not in rep_sub.text
    assert "Nüchtern-Erbrechen" not in rep_sub.text

    # Keine Auswertung gewählt (analyses=) -> Intoleranz-Kasten komplett ausgeblendet
    rep_none = client.get("/api/export/report?kinds=food,vomit&days=30&lang=de&autoprint=0&analyses=")
    assert rep_none.status_code == 200
    assert "Spuck- &amp; Unverträglichkeits-Analyse" not in rep_none.text

    rep_en = client.get("/api/export/report?kinds=food,vomit&days=30&lang=en&mode=mixed&autoprint=0")
    assert rep_en.status_code == 200
    assert "Vomiting &amp; Intolerance Analysis" in rep_en.text
    assert "Ingredient &amp; protein triggers" in rep_en.text
    assert "class='intol-help'" in rep_en.text

    # Ohne vomit keine Intoleranz-Analyse im Bericht
    rep_no_vomit = client.get("/api/export/report?kinds=food&days=30&lang=de&autoprint=0")
    assert rep_no_vomit.status_code == 200
    assert "Spuck- &amp; Unverträglichkeits-Analyse" not in rep_no_vomit.text

    # Granulare Feature-Schalter (Block 1 + Block 2 + Matrix/Radar) unter /api/features
    r_ft = client.get("/api/features")
    assert r_ft.status_code == 200
    fmap = r_ft.json()["features"]
    for key in (
        "an_intol_trend", "an_intol_risk", "an_intol_ingredients", "an_intol_latency", "an_intol_fasting",
        "an_ranking", "an_heatmap", "an_fatigue", "an_brands", "an_rotation", "an_matrix", "an_radar",
    ):
        assert fmap[key] is True
    r_put = client.put("/api/features", json={"features": {"an_intol_fasting": False, "an_heatmap": False}})
    assert r_put.status_code == 200
    assert r_put.json()["features"]["an_intol_fasting"] is False
    assert r_put.json()["features"]["an_heatmap"] is False
    assert r_put.json()["features"]["an_intol_trend"] is True
