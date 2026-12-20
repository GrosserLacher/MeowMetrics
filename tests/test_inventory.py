"""Umfassende Unit- und Integrationstests für die Bestandsverwaltung (Futter & Snacks).
Deckt alle Akzeptanzkriterien (Abschnitt 6) und Randfälle (Abschnitt 4) der Funktionsbeschreibung ab."""
import sqlite3
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

import app.inventory as inv
import app.main as main
import app.push as push


@pytest.fixture(scope="module")
def client():
    c = TestClient(main.app)
    r = c.post("/api/setup-admin", json={"username": "admin", "password": "geheim1234"})
    if r.status_code != 200:
        r = c.post("/api/login", json={"username": "admin", "password": "geheim1234"})
    assert r.status_code == 200
    # Tiere anlegen (4 Tiere für Mehrtier-Tests)
    existing = {a["name"] for a in c.get("/api/cats").json()}
    for name in ("Luna", "Milo", "Simba", "Nala"):
        if name not in existing:
            assert c.post("/api/animals", json={"name": name, "species": "cat"}).status_code == 200
    return c


def _make_item(client, man_name, food_name, kind="food"):
    m = client.post("/api/catalog/manufacturers", json={"name": man_name, "kind": kind}).json()
    f = client.post("/api/foods", json={"manufacturer_id": m["id"], "name": food_name}).json()
    return m["id"], f["id"]


def _stock(client, food_id):
    items = client.get("/api/inventory", params={"include_inactive": "true"}).json()["items"]
    return next(x for x in items if x["food_id"] == food_id)


# ======================= UNIT-TESTS: DEZIMALARITHMETIK & TRIGGER =======================

def test_exact_decimal_hundredths_and_no_float_artifacts():
    assert inv.to_hundredths(0.25) == 25
    assert inv.to_hundredths("0,75") == 75
    assert inv.to_hundredths("0.1") == 10
    assert inv.from_hundredths(100 - 10 - 10 - 10) == 0.7
    assert inv.from_hundredths(100 - 25 - 25 - 25) == 0.25
    assert inv.from_hundredths(30 - 10 - 10 - 10) == 0.0
    assert inv.fmt_qty(200, "de") == "2"
    assert inv.fmt_qty(250, "de") == "2,5"
    assert inv.fmt_qty(25, "de") == "0,25"
    assert inv.fmt_qty(25, "en") == "0.25"
    assert sum(inv.distribute_hundredths(100, 3)) == 100
    assert sum(inv.distribute_hundredths(200, 4)) == 200


@pytest.mark.parametrize("old_h,new_h,min_h,enabled,expected", [
    # Beispiel aus Abschnitt 3.8 mit min_stock = 4 (400)
    (500, 400, 400, True, True),     # 5 -> 4: Mindestbestand erreicht
    (500, 300, 400, True, True),     # 5 -> 3: übersprungen und unterschritten
    (400, 300, 400, True, True),     # 4 -> 3: unterschritten
    (300, 200, 400, True, True),     # 3 -> 2: weiter unterschritten
    (200, 0, 400, True, True),       # 2 -> 0: auf 0 gefallen
    (0, 0, 400, True, False),        # 0 -> 0: kein Spam!
    (200, 300, 400, True, False),    # Bestand steigt: keine Nachricht
    (300, 500, 400, True, False),    # Bestand steigt: keine Nachricht
    # Sonderfall min_stock = 0
    (200, 0, 0, True, True),         # 2 -> 0: feuert 1x
    (0, 0, 0, True, False),          # 0 -> 0: feuert 0x
    # Kein min_stock (NULL) oder Kategorie AUS
    (500, 0, None, True, False),
    (500, 300, 400, False, False),
])
def test_low_stock_trigger_matrix(old_h, new_h, min_h, enabled, expected):
    assert inv.should_notify_low_stock(old_h, new_h, min_h, enabled) is expected


# ======================= INTEGRATION: SETTINGS-TOGGLES =======================

def test_settings_toggles_isolate_categories_and_preserve_data(client):
    # Standard: beide AUS, getrennte globale Standards je 1.0 Stk.
    st = client.get("/api/inventory/settings").json()
    assert st == {
        "inventory_enabled_food": False,
        "inventory_enabled_snacks": False,
        "default_amount_food": 1.0,
        "default_amount_snacks": 1.0,
        "default_amount_per_pet": 1.0,
    }

    food_mid, food_id = _make_item(client, "InvManFood", "Lachs-Test", "food")
    snack_mid, snack_id = _make_item(client, "InvManSnack", "Knusper-Test", "snack")

    # Werte pflegen, dann nur Futter einschalten (Snacks AUS)
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True, "inventory_enabled_snacks": True}).status_code == 200
    assert client.patch(f"/api/inventory/{food_id}", json={"min_stock": 3, "default_amount_per_pet": 0.5, "target_stock": 5}).status_code == 200
    assert client.patch(f"/api/inventory/{snack_id}", json={"min_stock": 2, "default_amount_per_pet": 0.25, "target_stock": 2}).status_code == 200

    # Snacks deaktivieren -> Daten bleiben erhalten, tauchen aber nirgends auf
    st = client.put("/api/inventory/settings", json={"inventory_enabled_snacks": False}).json()
    assert st["inventory_enabled_food"] is True and st["inventory_enabled_snacks"] is False

    inv_res = client.get("/api/inventory").json()
    assert all(it["kind"] == "food" for it in inv_res["items"])
    assert not any(it["food_id"] == snack_id for it in inv_res["items"])

    sl = client.get("/api/inventory/shopping-list").json()
    assert not any(it["food_id"] == snack_id for it in sl)
    summary = client.get("/api/inventory/alerts/summary").json()
    assert not any(it["food_id"] == snack_id for it in summary["items"])

    # Einkauf für deaktivierte Kategorie wird abgelehnt
    r_bad = client.post("/api/inventory/purchases", json={"items": [{"food_id": snack_id, "quantity": 3}]})
    assert r_bad.status_code == 400

    # Snack füttern bei Snacks AUS -> bucht nichts ab
    r_sn = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3},
        "manufacturer_id": snack_mid, "food_id": snack_id, "kind": "snack",
        "timestamp": "2026-12-01T10:00",
    })
    assert r_sn.status_code == 200
    assert "inventory" not in r_sn.json()
    assert _stock(client, snack_id)["current_stock"] == 2.0

    # Futter füttern bei Futter EIN -> bucht 2 x 0,5 = 1,0 Stk. ab (5 -> 4)
    r_fd = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3},
        "manufacturer_id": food_mid, "food_id": food_id, "kind": "food",
        "timestamp": "2026-12-01T10:05",
    })
    assert r_fd.status_code == 200
    assert r_fd.json()["inventory"]["actual_deducted"] == 1.0
    assert _stock(client, food_id)["current_stock"] == 4.0

    # Futter aus- und wieder einschalten -> Bestand & Schwellenwerte bleiben erhalten
    assert client.put("/api/settings", json={"inventory_enabled_food": "0"}).status_code == 200
    assert client.get("/api/inventory/settings").json()["inventory_enabled_food"] is False
    assert client.put("/api/settings", json={"inventory_enabled_food": "1"}).status_code == 200
    f_after = _stock(client, food_id)
    assert f_after["current_stock"] == 4.0
    assert f_after["min_stock"] == 3.0
    assert f_after["default_amount_per_pet"] == 0.5

    # Snacks wieder einschalten -> Snack-Daten ebenfalls komplett erhalten
    assert client.put("/api/inventory/settings", json={"inventory_enabled_snacks": True}).status_code == 200
    s_after = _stock(client, snack_id)
    assert s_after["current_stock"] == 2.0
    assert s_after["min_stock"] == 2.0
    assert s_after["default_amount_per_pet"] == 0.25


# ======================= EINKAUF VERBUCHEN VS. EINKAUFSLISTE =======================

def test_batch_purchase_and_dynamic_shopping_list(client):
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True, "inventory_enabled_snacks": True}).status_code == 200
    _, f1 = _make_item(client, "ShopMan", "Leer-Sorte", "food")
    _, f2 = _make_item(client, "ShopMan", "Knapp-Sorte", "food")
    _, f3 = _make_item(client, "ShopMan", "Ohne-Min", "food")

    assert client.patch(f"/api/inventory/{f1}", json={"min_stock": 4, "target_stock": 0}).status_code == 200
    assert client.patch(f"/api/inventory/{f2}", json={"min_stock": 4, "target_stock": 2}).status_code == 200
    assert client.patch(f"/api/inventory/{f3}", json={"min_stock": None, "target_stock": 0}).status_code == 200

    sl = client.get("/api/inventory/shopping-list").json()
    ids = [x["food_id"] for x in sl]
    # f3 hat min_stock=None -> darf NICHT auf der Einkaufsliste stehen
    assert f3 not in ids
    # f1 (0 Stk.) steht vor f2 (2 Stk.)
    assert ids.index(f1) < ids.index(f2)

    # Homescreen-Summary zeigt beide und meldet empty_count >= 1
    sm = client.get("/api/inventory/alerts/summary").json()
    assert sm["active"] is True
    assert sm["empty_count"] >= 1

    # Batch-Einkauf: mehrere Artikel gleichzeitig einbuchen (in Stk.), atomar
    with patch.object(push, "send_inventory_alert") as mock_alert:
        r = client.post("/api/inventory/purchases", json={
            "items": [
                {"food_id": f1, "quantity": 6},
                {"food_id": f2, "quantity": 3.5},
            ],
            "note": "Wocheneinkauf",
        })
        assert r.status_code == 200
        assert r.json()["count"] == 2
        mock_alert.assert_not_called()  # Bestand steigt -> keine Warnung!

    assert _stock(client, f1)["current_stock"] == 6.0
    assert _stock(client, f2)["current_stock"] == 5.5

    # Beide sind jetzt über min_stock=4 -> verschwinden automatisch aus der Einkaufsliste
    sl_after = [x["food_id"] for x in client.get("/api/inventory/shopping-list").json()]
    assert f1 not in sl_after and f2 not in sl_after

    # Bewegungsverlauf protokolliert purchase
    movs = client.get(f"/api/inventory/{f1}/movements").json()
    assert movs[0]["movement_type"] == "purchase"
    assert movs[0]["delta_actual"] == 6.0
    assert movs[0]["stock_before"] == 0.0 and movs[0]["stock_after"] == 6.0

    # Atomarer Rollback bei ungültiger Position in der Batch
    r_fail = client.post("/api/inventory/purchases", json={
        "items": [{"food_id": f1, "quantity": 2}, {"food_id": 999999, "quantity": 1}],
    })
    assert r_fail.status_code == 404
    assert _stock(client, f1)["current_stock"] == 6.0  # unverändert!


# ======================= MEHRTIER, KAPPUNG, BEARBEITEN, LÖSCHEN =======================

def test_multipet_hard_floor_capping_edit_and_delete(client):
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True}).status_code == 200
    mid, fid = _make_item(client, "MultiMan", "Ente-Pur", "food")
    mid2, fid2 = _make_item(client, "MultiMan", "Huhn-Pur", "food")

    # 4 Tiere x 0,75 = exakt 3,0 Abzug; 4 Tiere x 1,0 = exakt 4,0 Abzug
    assert client.patch(f"/api/inventory/{fid}", json={"target_stock": 10, "default_amount_per_pet": 0.75, "min_stock": 4}).status_code == 200
    r1 = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3, "Simba": 3, "Nala": 3},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "timestamp": "2026-12-02T08:00",
    })
    assert r1.status_code == 200
    assert r1.json()["inventory"]["requested_qty"] == 3.0
    assert r1.json()["inventory"]["actual_deducted"] == 3.0
    assert _stock(client, fid)["current_stock"] == 7.0

    # Überschreiben auf 1,0 Stk. -> 4 x 1,0 = 4,0 Abzug (7 -> 3)
    r2 = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3, "Simba": 3, "Nala": 3},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "portion_per_pet": 1.0,
        "timestamp": "2026-12-02T12:00",
    })
    assert r2.status_code == 200
    assert r2.json()["inventory"]["actual_deducted"] == 4.0
    assert _stock(client, fid)["current_stock"] == 3.0

    # Hard Floor = 0 & Kappung: Bestand = 2, Bedarf = 4 -> Bestand 0, actual_deducted = 2
    assert client.patch(f"/api/inventory/{fid}", json={"target_stock": 2}).status_code == 200
    r_cap = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3, "Simba": 3, "Nala": 3},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "portion_per_pet": 1.0,
        "timestamp": "2026-12-02T18:00",
    })
    assert r_cap.status_code == 200
    inv_cap = r_cap.json()["inventory"]
    assert inv_cap["requested_qty"] == 4.0
    assert inv_cap["actual_deducted"] == 2.0
    assert inv_cap["new_stock"] == 0.0
    assert inv_cap["capped"] is True
    assert _stock(client, fid)["current_stock"] == 0.0

    # Fütterung bei Bestand 0 speicherbar, actual_deducted = 0, KEINE Benachrichtigung (0 -> 0)
    r_zero = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "portion_per_pet": 1.0,
        "timestamp": "2026-12-02T19:00",
    })
    assert r_zero.status_code == 200
    assert r_zero.json()["inventory"]["actual_deducted"] == 0.0
    assert r_zero.json()["inventory"]["alert"] is None

    # Löschen der gekappten Fütterung -> exakt 2 (NICHT 4!) zurückgebucht
    batch_cap = r_cap.json()["batch_id"]
    assert client.delete(f"/api/feedings/batch/{batch_cap}").status_code == 200
    assert _stock(client, fid)["current_stock"] == 2.0

    # Bearbeiten: Artikel A -> Artikel B (erst 2 gutschreiben/neu berechnen, dann von B abbuchen)
    assert client.patch(f"/api/inventory/{fid}", json={"target_stock": 5}).status_code == 200
    assert client.patch(f"/api/inventory/{fid2}", json={"target_stock": 6, "min_stock": 5}).status_code == 200
    r_edit_src = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "portion_per_pet": 1.0,
        "timestamp": "2026-12-03T08:00",
    })
    assert _stock(client, fid)["current_stock"] == 3.0
    b_id = r_edit_src.json()["batch_id"]

    # Ändern auf Artikel B (fid2) mit 3 Tieren x 0,5 = 1,5 Stk. -> fid: 3 -> 5, fid2: 6 -> 4,5 (<= min_stock 5!)
    r_upd = client.put(f"/api/feedings/batch/{b_id}", json={
        "cat_ratings": {"Luna": 3, "Milo": 3, "Simba": 3},
        "manufacturer_id": mid2, "food_id": fid2, "kind": "food",
        "portion_per_pet": 0.5,
        "timestamp": "2026-12-03T08:05",
    })
    assert r_upd.status_code == 200
    assert _stock(client, fid)["current_stock"] == 5.0
    assert _stock(client, fid2)["current_stock"] == 4.5
    assert r_upd.json()["inventory"]["alert"] is not None
    assert r_upd.json()["inventory"]["alert"]["food_id"] == fid2


def test_untracked_feeding_edit_and_delete_never_inflates_stock(client):
    mid, fid = _make_item(client, "OffMan", "Alt-Sorte", "food")
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": False}).status_code == 200
    assert client.patch(f"/api/inventory/{fid}", json={"target_stock": 5}).status_code == 200

    # Fütterung anlegen während Bestandsverwaltung AUS ist
    r = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "timestamp": "2026-12-04T08:00",
    })
    assert r.status_code == 200
    bid = r.json()["batch_id"]
    assert _stock(client, fid)["current_stock"] == 5.0

    # Bestandsverwaltung einschalten -> Bearbeiten ohne Portion & Löschen darf Bestand NICHT erhöhen
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True}).status_code == 200
    r_u = client.put(f"/api/feedings/batch/{bid}", json={
        "cat_ratings": {"Luna": 2, "Milo": 3},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "notes": "Tippfehler korrigiert",
        "timestamp": "2026-12-04T08:00",
    })
    assert r_u.status_code == 200
    assert _stock(client, fid)["current_stock"] == 5.0

    assert client.delete(f"/api/feedings/batch/{bid}").status_code == 200
    assert _stock(client, fid)["current_stock"] == 5.0


# ======================= BENACHRICHTIGUNGEN, SPRÜCHE, GRUPPENFÜTTERUNG =======================

def test_notifications_quotes_group_feeding_and_push_reuse(client):
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True}).status_code == 200
    mid, fid = _make_item(client, "PushMan", "Rind-Delux", "food")

    # Test-Push-Abo direkt in push_subs anlegen (nutzt bestehende push.py-Tabelle!)
    conn = push._db()
    conn.execute("DELETE FROM push_subs")
    uid = conn.execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()["id"]
    conn.execute(
        "INSERT INTO push_subs (endpoint, user_id, p256dh, auth, lang, tz, created) VALUES (?,?,?,?,?,?,?)",
        ("https://push.example/sub1", uid, "k1", "a1", "de", 60, 1.0),
    )
    conn.execute(
        "INSERT INTO push_subs (endpoint, user_id, p256dh, auth, lang, tz, created) VALUES (?,?,?,?,?,?,?)",
        ("https://push.example/sub2", uid, "k2", "a2", "en", 60, 1.0),
    )
    conn.commit()
    conn.close()

    sent_payloads = []
    def fake_send(sub, payload):
        sent_payloads.append((sub["endpoint"], sub["lang"], payload))
        return True, ""

    # min_stock = 4, Bestand = 5 -> 4 -> 3 -> 2 -> 0 -> 0 -> 5
    # Raising min_stock alleine darf KEINE Push-Benachrichtigung senden
    assert client.patch(f"/api/inventory/{fid}", json={"target_stock": 5}).status_code == 200
    with patch.object(push, "_send", side_effect=fake_send), patch.object(push, "HAVE_PUSH", True):
        r_cfg = client.patch(f"/api/inventory/{fid}", json={"min_stock": 6})
        assert r_cfg.status_code == 200
        assert r_cfg.json()["alert"] is None
        assert len(sent_payloads) == 0

        # Jetzt min_stock = 4 setzen
        assert client.patch(f"/api/inventory/{fid}", json={"min_stock": 4}).status_code == 200
        assert len(sent_payloads) == 0

        # 5 -> 4: feuert 1x (2 Subscriber = 2 Payloads für 1 Event)
        sent_payloads.clear()
        r1 = client.patch(f"/api/inventory/{fid}", json={"delta": -1, "note": "Verdorben"})
        assert r1.status_code == 200 and r1.json()["alert"]["sent"] == 2
        q1 = r1.json()["alert"]["quote_idx"]
        de_msg = [p for _, l, p in sent_payloads if l == "de"][0]
        en_msg = [p for _, l, p in sent_payloads if l == "en"][0]
        assert "PushMan – Rind-Delux" in de_msg["body"] and "4" in de_msg["body"]
        assert "PushMan – Rind-Delux" in en_msg["body"] and "4" in en_msg["body"]

        # 4 -> 3: feuert 1x, anderer Spruch (keine direkte Wiederholung!)
        sent_payloads.clear()
        r2 = client.patch(f"/api/inventory/{fid}", json={"delta": -1})
        assert r2.json()["alert"]["sent"] == 2
        q2 = r2.json()["alert"]["quote_idx"]
        assert q2 != q1

        # 3 -> 2 -> 0: feuert jeweils 1x, bei 0 inkl. Leer-Sonderhinweis
        r3 = client.patch(f"/api/inventory/{fid}", json={"delta": -1})
        assert r3.json()["alert"]["sent"] == 2
        r4 = client.patch(f"/api/inventory/{fid}", json={"delta": -2})
        assert r4.json()["alert"]["sent"] == 2
        assert "offiziell leer" in r4.json()["alert"]["body"]

        # 0 -> 0: feuert 0x!
        sent_payloads.clear()
        r5 = client.patch(f"/api/inventory/{fid}", json={"delta": -1})
        assert r5.json()["alert"] is None
        assert r5.json()["capped"] is True
        assert len(sent_payloads) == 0

        # Gruppenfütterung von 4 Tieren (5 -> 1): feuert GENAU 1 Benachrichtigung (nicht 4!)
        assert client.patch(f"/api/inventory/{fid}", json={"target_stock": 5}).status_code == 200
        sent_payloads.clear()
        r_grp = client.post("/api/feedings", json={
            "cat_ratings": {"Luna": 3, "Milo": 3, "Simba": 3, "Nala": 3},
            "manufacturer_id": mid, "food_id": fid, "kind": "food",
            "portion_per_pet": 1.0,
            "timestamp": "2026-12-05T08:00",
        })
        assert r_grp.status_code == 200
        assert len(r_grp.json()["inventory"]["alerts"]) == 1
        assert len([p for _, l, p in sent_payloads if l == "de"]) == 1
        assert _stock(client, fid)["current_stock"] == 1.0

    # Aufräumen
    conn = push._db()
    conn.execute("DELETE FROM push_subs")
    conn.commit()
    conn.close()


# ======================= RUNDUNGSSICHERHEIT & KATALOG-LÖSCHEN =======================

def test_sequential_decimal_deductions_and_catalog_delete_safety(client):
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True}).status_code == 200
    mid, fid = _make_item(client, "DecMan", "Fein-Paté", "food")
    assert client.patch(f"/api/inventory/{fid}", json={"target_stock": 1.0}).status_code == 200

    # Dreimal 0,1 abziehen -> exakt 0,7 (kein 0.7000000000000001)
    batches = []
    for i in range(3):
        r = client.post("/api/feedings", json={
            "cat_ratings": {"Luna": 3},
            "manufacturer_id": mid, "food_id": fid, "kind": "food",
            "portion_per_pet": 0.1,
            "timestamp": f"2026-12-06T0{i + 1}:00",
        })
        assert r.status_code == 200
        batches.append(r.json()["batch_id"])
    assert _stock(client, fid)["current_stock"] == 0.7

    # Dreimal 0,25 abziehen -> 0,7 -> 0,45 -> 0,2 -> 0 (gekappt, actual_deducted = 0,2)
    for i in range(3):
        r = client.post("/api/feedings", json={
            "cat_ratings": {"Luna": 3},
            "manufacturer_id": mid, "food_id": fid, "kind": "food",
            "portion_per_pet": 0.25,
            "timestamp": f"2026-12-06T1{i}:00",
        })
        assert r.status_code == 200
    assert _stock(client, fid)["current_stock"] == 0.0
    assert r.json()["inventory"]["actual_deducted"] == 0.2

    # Artikel im Katalog löschen -> bestehende Fütterungen & Bewegungen crashen nicht
    assert client.delete(f"/api/foods/{fid}").status_code == 200
    assert client.get("/api/feedings").status_code == 200
    assert client.get("/api/bootstrap").status_code == 200
    assert len(client.get(f"/api/inventory/{fid}/movements").json()) >= 6
    # Löschen einer älteren Fütterung dieses gelöschten Artikels crasht nicht
    assert client.delete(f"/api/feedings/batch/{batches[0]}").status_code == 200


# ======================= 3-STUFEN-VERERBUNG & INDIVIDUELLE TIERMENGEN =======================

def test_three_level_default_inheritance(client):
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True, "default_amount_per_pet": 0.5}).status_code == 200
    mid, fid = _make_item(client, "InheritMan", "Standard-Sorte", "food")

    # 1) Weder Hersteller noch Sorte gesetzt -> erbt globalen Standard (0,5)
    it = _stock(client, fid)
    assert it["default_amount_per_pet"] == 0.5
    assert it["explicit_default_amount_per_pet"] is None
    assert it["default_amount_source"] == "global"

    # 2) Hersteller-Standard setzen (0,75) -> Sorte erbt Hersteller (0,75)
    rm = client.patch(f"/api/inventory/manufacturers/{mid}", json={"default_amount_per_pet": 0.75})
    assert rm.status_code == 200
    assert rm.json()["manufacturer"]["default_amount_per_pet"] == 0.75
    assert rm.json()["manufacturer"]["default_amount_source"] == "manufacturer"
    it = _stock(client, fid)
    assert it["default_amount_per_pet"] == 0.75
    assert it["explicit_default_amount_per_pet"] is None
    assert it["default_amount_source"] == "manufacturer"

    # 3) Explizite Sorten-Standardmenge setzen (0,25) -> überschreibt Hersteller
    assert client.patch(f"/api/inventory/{fid}", json={"default_amount_per_pet": 0.25}).status_code == 200
    it = _stock(client, fid)
    assert it["default_amount_per_pet"] == 0.25
    assert it["explicit_default_amount_per_pet"] == 0.25
    assert it["default_amount_source"] == "food"

    # 4) Sorten-Standard leeren (null) -> fällt zurück auf Hersteller (0,75)
    assert client.patch(f"/api/inventory/{fid}", json={"default_amount_per_pet": None}).status_code == 200
    it = _stock(client, fid)
    assert it["default_amount_per_pet"] == 0.75
    assert it["default_amount_source"] == "manufacturer"

    # 5) Hersteller-Standard leeren (null) -> fällt zurück auf Global (0,5)
    assert client.patch(f"/api/inventory/manufacturers/{mid}", json={"default_amount_per_pet": None}).status_code == 200
    it = _stock(client, fid)
    assert it["default_amount_per_pet"] == 0.5
    assert it["default_amount_source"] == "global"

    # Globalen Standard wieder auf 1,0 zurücksetzen
    assert client.put("/api/inventory/settings", json={"default_amount_per_pet": 1.0}).status_code == 200


def test_separate_global_defaults_for_food_and_snacks(client):
    assert client.put("/api/inventory/settings", json={
        "inventory_enabled_food": True,
        "inventory_enabled_snacks": True,
        "default_amount_food": 0.75,
        "default_amount_snacks": 0.25,
    }).status_code == 200
    st = client.get("/api/inventory/settings").json()
    assert st["default_amount_food"] == 0.75
    assert st["default_amount_snacks"] == 0.25

    f_mid, f_id = _make_item(client, "SepGlobFood", "Futter-A", "food")
    s_mid, s_id = _make_item(client, "SepGlobSnack", "Snack-A", "snack")
    assert _stock(client, f_id)["default_amount_per_pet"] == 0.75
    assert _stock(client, f_id)["default_amount_source"] == "global"
    assert _stock(client, s_id)["default_amount_per_pet"] == 0.25
    assert _stock(client, s_id)["default_amount_source"] == "global"

    # Fütterung ohne explizite Portion nutzt den jeweiligen globalen Standard (Futter 0,75 vs. Snack 0,25)
    assert client.patch(f"/api/inventory/{f_id}", json={"target_stock": 5}).status_code == 200
    assert client.patch(f"/api/inventory/{s_id}", json={"target_stock": 5}).status_code == 200
    rf = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3},
        "manufacturer_id": f_mid, "food_id": f_id, "kind": "food",
        "timestamp": "2026-12-08T08:00",
    })
    rs = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 3},
        "manufacturer_id": s_mid, "food_id": s_id, "kind": "snack",
        "timestamp": "2026-12-08T09:00",
    })
    assert rf.json()["inventory"]["actual_deducted"] == 1.5   # 2 x 0,75
    assert rs.json()["inventory"]["actual_deducted"] == 0.5   # 2 x 0,25
    assert client.put("/api/inventory/settings", json={"default_amount_food": 1.0, "default_amount_snacks": 1.0}).status_code == 200


def test_per_pet_individual_portions_deduct_edit_and_delete(client):
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True, "default_amount_per_pet": 0.5}).status_code == 200
    mid, fid = _make_item(client, "PetPortMan", "Gemischt-Sorte", "food")
    assert client.patch(f"/api/inventory/{fid}", json={"target_stock": 5.0}).status_code == 200

    # Luna explizit 1,0 | Milo leer (None -> Standard 0,5) | Simba explizit 0,25 => Gesamt 1,75 Stk. (5,0 -> 3,25)
    r = client.post("/api/feedings", json={
        "cat_ratings": {"Luna": 3, "Milo": 2, "Simba": 3},
        "cat_portions": {"Luna": 1.0, "Milo": None, "Simba": 0.25},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "timestamp": "2026-12-07T08:00",
    })
    assert r.status_code == 200
    inv_r = r.json()["inventory"]
    assert inv_r["requested_qty"] == 1.75
    assert inv_r["actual_deducted"] == 1.75
    assert inv_r["cat_portions"] == {"Luna": 1.0, "Milo": 0.5, "Simba": 0.25}
    assert _stock(client, fid)["current_stock"] == 3.25

    # Bearbeiten: Luna auf 0,5, Milo auf 1,5, Simba entfernen => Gesamt 2,0 Stk. (3,25 + 1,75 - 2,0 = 3,0)
    bid = r.json()["batch_id"]
    ru = client.put(f"/api/feedings/batch/{bid}", json={
        "cat_ratings": {"Luna": 3, "Milo": 3},
        "cat_portions": {"Luna": 0.5, "Milo": 1.5},
        "manufacturer_id": mid, "food_id": fid, "kind": "food",
        "timestamp": "2026-12-07T08:05",
    })
    assert ru.status_code == 200
    assert ru.json()["inventory"]["actual_deducted"] == 2.0
    assert _stock(client, fid)["current_stock"] == 3.0

    # Löschen: exakt 2,0 Stk. zurückbuchen (3,0 -> 5,0)
    assert client.delete(f"/api/feedings/batch/{bid}").status_code == 200
    assert _stock(client, fid)["current_stock"] == 5.0
    assert client.put("/api/inventory/settings", json={"default_amount_per_pet": 1.0}).status_code == 200


def test_put_aliases_and_legacy_not_null_default_amount_migration(client, tmp_path):
    """PUT-Aliase funktionieren identisch zu PATCH und entfernen altes NOT NULL auf foods.default_amount_h."""
    assert client.put("/api/inventory/settings", json={"inventory_enabled_food": True}).status_code == 200
    mid, fid = _make_item(client, "PutAliasMan", "PutAliasSorte", "food")

    # PUT auf Hersteller und Sorte (inkl. Zurücksetzen auf Standard = null)
    r_man = client.put(f"/api/inventory/manufacturers/{mid}", json={"default_amount_per_pet": 0.5})
    assert r_man.status_code == 200
    assert r_man.json()["manufacturer"]["default_amount_per_pet"] == 0.5

    r_item = client.put(f"/api/inventory/{fid}", json={"default_amount_per_pet": 0.25, "min_stock": 2})
    assert r_item.status_code == 200
    assert r_item.json()["item"]["default_amount_per_pet"] == 0.25
    assert r_item.json()["item"]["default_amount_source"] == "food"

    r_clr = client.put(f"/api/inventory/{fid}", json={"default_amount_per_pet": None, "min_stock": 2})
    assert r_clr.status_code == 200
    assert r_clr.json()["item"]["explicit_default_amount_per_pet"] is None
    assert r_clr.json()["item"]["default_amount_per_pet"] == 0.5
    assert r_clr.json()["item"]["default_amount_source"] == "manufacturer"

    # Isolierte Legacy-DB (Schema aus v0.8.0-beta mit NOT NULL DEFAULT 100 + Sync-Spalten/Indizes/Triggern)
    legacy_db = tmp_path / "legacy_v080_beta.db"
    conn = sqlite3.connect(str(legacy_db))
    conn.row_factory = sqlite3.Row
    conn.executescript("""
        CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE manufacturers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            kind TEXT DEFAULT 'food',
            default_amount_h INTEGER,
            uid TEXT,
            fts TEXT,
            UNIQUE (name, kind)
        );
        CREATE TABLE foods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            manufacturer_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            stock_h INTEGER NOT NULL DEFAULT 0,
            min_stock_h INTEGER,
            default_amount_h INTEGER NOT NULL DEFAULT 100,
            inventory_updated_at TEXT,
            uid TEXT,
            fts TEXT,
            FOREIGN KEY (manufacturer_id) REFERENCES manufacturers (id) ON DELETE CASCADE,
            UNIQUE(manufacturer_id, name)
        );
        CREATE UNIQUE INDEX ux_foods_uid ON foods(uid) WHERE uid IS NOT NULL;
        CREATE TABLE sync_ctx (active INTEGER NOT NULL DEFAULT 0);
        INSERT INTO sync_ctx (active) VALUES (0);
        CREATE TABLE sync_log (id INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT, uid TEXT, node TEXT);
        CREATE TRIGGER sync_foods_au AFTER UPDATE ON foods WHEN (SELECT active FROM sync_ctx) = 0
        BEGIN INSERT INTO sync_log (tbl, uid, node) VALUES ('foods', NEW.uid, 'srv'); END;
        INSERT INTO manufacturers (id, name, kind, default_amount_h, uid) VALUES (1, 'LegacyMan', 'food', 50, 'man:1');
        INSERT INTO foods (id, manufacturer_id, name, stock_h, min_stock_h, default_amount_h, uid, fts)
        VALUES (10, 1, 'LegacyHuhn', 300, 100, 100, 'food:10', '{"name":"t1"}');
    """)
    conn.commit()

    # Vor Migration schlägt NULL-Setzen fehl
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("UPDATE foods SET default_amount_h = NULL WHERE id = 10")
    conn.rollback()

    # Migration ausführen (idempotent)
    assert inv._ensure_foods_default_amount_nullable(conn) is True
    assert inv._ensure_foods_default_amount_nullable(conn) is False

    # Spalte ist jetzt nullable, Daten, Index & Trigger blieben erhalten, sync_log wurde beim Umbau nicht zugemüllt
    info = {r["name"]: r for r in conn.execute("PRAGMA table_info(foods)").fetchall()}
    assert int(info["default_amount_h"]["notnull"]) == 0
    row = conn.execute("SELECT * FROM foods WHERE id = 10").fetchone()
    assert row["name"] == "LegacyHuhn" and row["stock_h"] == 300 and row["min_stock_h"] == 100
    assert row["default_amount_h"] == 100 and row["uid"] == "food:10" and row["fts"] == '{"name":"t1"}'
    assert conn.execute("SELECT COUNT(*) FROM sync_log").fetchone()[0] == 0
    assert conn.execute("SELECT 1 FROM sqlite_master WHERE type='index' AND name='ux_foods_uid'").fetchone()
    assert conn.execute("SELECT 1 FROM sqlite_master WHERE type='trigger' AND name='sync_foods_au'").fetchone()

    # Nach Migration funktioniert Zurücksetzen auf Standard (NULL) inkl. Sync-Trigger
    conn.execute("UPDATE foods SET default_amount_h = NULL WHERE id = 10")
    conn.commit()
    assert conn.execute("SELECT default_amount_h FROM foods WHERE id = 10").fetchone()[0] is None
    assert conn.execute("SELECT COUNT(*) FROM sync_log").fetchone()[0] == 1
    conn.close()
