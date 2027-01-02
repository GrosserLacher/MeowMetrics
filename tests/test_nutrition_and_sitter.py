"""Tests für Lastenheft 1 (Sitter-Notfallpass, Live-Checkliste, Tagebuch-Sync, Push, 1-Seiten-PDF & QR)
und Lastenheft 2 (Kalorien-/NFE-Rechner nach NRC/WSAVA/FEDIAF, Barcode, Preis & Rezeptur-Historie)."""
import io
import sqlite3
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from app import main, nutrition, qr_svg, sitter


@pytest.fixture(scope="module")
def client():
    c = TestClient(main.app)
    st = c.get("/api/auth/status").json()
    if st["needs_setup"]:
        r = c.post("/api/setup-admin", json={"username": "admin", "password": "geheim1234"})
        assert r.status_code == 200
        return c
    conn = sqlite3.connect(main.DB_PATH)
    row = conn.execute("SELECT id FROM users ORDER BY id LIMIT 1").fetchone()
    conn.close()
    tok = main._new_session(row[0])
    c.headers.update({"Authorization": f"Bearer {tok}"})
    return c


def test_nrc_wsava_calorie_and_nfe_formulas():
    # RER = 70 * (4.0 ** 0.75) = 197.9899 -> 198.0 kcal; indoor_neutered cat (1.2) -> 237.6 kcal
    en = nutrition.calc_pet_energy(species="cat", current_weight_kg=4.0, activity_level="indoor_neutered")
    assert en["rer_kcal"] == 198.0
    assert en["factor"] == 1.2
    assert en["der_kcal"] == 237.6
    assert en["basis_source"] == "current"

    # Weight loss uses target_weight_kg (0.8 for cat)
    wl = nutrition.calc_pet_energy(species="cat", current_weight_kg=6.0, target_weight_kg=4.5, activity_level="weight_loss")
    assert wl["basis_weight_kg"] == 4.5
    assert wl["basis_source"] == "target"
    assert wl["factor"] == 0.8

    # Weender NFE + Trockensubstanz + Modifizierte Atwater
    fn = nutrition.calc_food_nutrition(
        protein_pct=10.6, fat_pct=6.5, fiber_pct=0.4, ash_pct=2.2, moisture_pct=79.0,
        pack_size_g=200, price_eur=1.80,
    )
    assert fn["nfe_pct"] == 1.3
    assert fn["dry_matter_pct"] == 21.0
    assert fn["nfe_dm_pct"] == 6.2   # <= 10 % Diabetiker-geeignet
    assert fn["atwater_kcal_100g"] == round(10.6 * 3.5 + 6.5 * 8.5 + 1.3 * 3.5, 1)
    assert fn["effective_kcal_100g"] == fn["atwater_kcal_100g"]
    assert fn["kcal_source"] == "atwater"
    assert fn["price_per_100g"] == 0.9
    assert fn["price_per_kg"] == 9.0

    # Etikett-kcal hat Vorrang vor Atwater
    fn2 = nutrition.calc_food_nutrition(kcal_per_100g=105.0, protein_pct=10.0, fat_pct=5.0, fiber_pct=0.5, ash_pct=2.0, moisture_pct=80.0)
    assert fn2["effective_kcal_100g"] == 105.0
    assert fn2["kcal_source"] == "label"


def test_food_details_barcode_and_recipes_api(client):
    m = client.post("/api/catalog/manufacturers", json={"name": "NutriBrand", "kind": "food"}).json()
    f = client.post("/api/foods", json={"manufacturer_id": m["id"], "name": "Geflügel Paté"}).json()
    fid = f["id"]

    r = client.put(f"/api/foods/{fid}/details", json={
        "barcode": "4017721831234", "consistency": "pate", "pack_size_g": 200,
        "protein_pct": 11.0, "fat_pct": 6.0, "fiber_pct": 0.4, "ash_pct": 2.1, "moisture_pct": 79.0,
        "price_eur": 1.60,
    })
    assert r.status_code == 200
    d = r.json()
    assert d["barcode"] == "4017721831234"
    assert d["consistency"] == "pate"
    assert d["calc"]["nfe_pct"] == 1.5
    assert d["calc"]["price_per_kg"] == 8.0

    # Lokale Barcode-Suche
    hit = client.get("/api/foods/by-barcode/4017721831234").json()
    assert len(hit["matches"]) == 1 and hit["matches"][0]["food_id"] == fid

    # Rezeptur-Historie anlegen & löschen
    rec = client.post(f"/api/foods/{fid}/recipes", json={"changed_date": "2027-01-02", "note": "Neue Rezeptur – wird gemäkelt"})
    assert rec.status_code == 200
    rid = rec.json()["id"]
    det = client.get(f"/api/foods/{fid}/details").json()
    assert len(det["recipes"]) == 1 and det["recipes"][0]["id"] == rid
    assert client.delete(f"/api/foods/recipes/{rid}").status_code == 200

    # Ungültige Konsistenz -> 400
    assert client.put(f"/api/foods/{fid}/details", json={"consistency": "invalid"}).status_code == 400

    # Pet nutrition & sitter profile fields
    aid = client.post("/api/animals", json={"name": "Milo", "species": "cat"}).json()["id"]
    assert client.put(f"/api/animals/{aid}/profile", json={
        "target_weight_kg": 4.3, "activity_level": "indoor_neutered",
        "sitter_notes": "Balkontür zuhalten", "sitter_feeding": "2x 100g", "sitter_meds": "in Paste",
    }).status_code == 200
    prof = next(p for p in client.get("/api/animals/profiles").json() if p["id"] == aid)
    assert prof["target_weight_kg"] == 4.3 and prof["sitter_notes"] == "Balkontür zuhalten"


def test_sitter_pass_lifecycle_live_checklist_diary_sync_push_and_pdf(client):
    aid = client.post("/api/animals", json={"name": "Luna", "species": "cat", "birthday": "2022-04-01"}).json()["id"]
    client.put(f"/api/animals/{aid}/profile", json={"sitter_notes": "Versteckt sich unter dem Bett", "sitter_feeding": "100g morgens"})
    v = client.post("/api/vets", json={"name": "Tierklinik 24h", "phone": "+4912345", "is_emergency": True}).json()
    assert v["is_emergency"] == 1

    # Haushaltsprofil pflegen
    pr = client.put("/api/sitter/profile", json={
        "owner_name": "Alex", "owner_phone": "+49170111", "backup_name": "Nachbar", "backup_phone": "+49170222",
        "loc_food": "Küchenschrank links", "loc_litter": "Bad", "litter_interval": "2x täglich",
        "sync_to_diary": True, "push_on_activity": True, "auto_delete_days": 14,
    })
    assert pr.status_code == 200 and pr.json()["loc_food"] == "Küchenschrank links"

    # Sitter-Pass anlegen
    created = client.post("/api/sitter/passes", json={
        "title": "Wochenende", "sitter_name": "Anna", "date_from": "2027-01-10", "date_to": "2027-01-12",
        "animal_ids": [aid], "sync_to_diary": True, "push_on_activity": True,
    })
    assert created.status_code == 200
    sp = created.json()
    token = sp["token"]
    assert len(token) >= 32 and sp["is_active"] is True

    # Oeffentliche Sitter-Seite ohne Login-Cookie abrufen + noindex Header
    from fastapi.testclient import TestClient
    from app import main
    anon = TestClient(main.app)
    page = anon.get(f"/sitter/{token}")
    assert page.status_code == 200
    assert "noindex" in page.headers.get("x-robots-tag", "")
    assert "noindex" in page.text

    data = anon.get(f"/sitter/{token}/data").json()
    assert data["pets"][0]["name"] == "Luna"
    assert data["emergency_clinic"]["name"] == "Tierklinik 24h"

    # Abhaken durch Sitter -> uebertraegt in Tagebuch & loest Push-Helper aus
    with patch.object(sitter, "notify_sitter_activity", return_value=1) as mock_push:
        chk = anon.post(f"/sitter/{token}/check", json={
            "task_key": "feed_am", "task_label": "Fütterung morgens", "task_kind": "feed", "checked": True,
        })
        assert chk.status_code == 200
        assert len(chk.json()["checks"]) == 1
        assert mock_push.called

    feedings = client.get("/api/feedings").json()
    assert any("Sitter-Checkliste" in (f.get("notes") or "") for f in feedings)

    # Sitter-Notiz mit Foto (PNG Magic Bytes)
    png = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    with patch.object(sitter, "notify_sitter_activity", return_value=1) as mock_push2:
        lg = anon.post(f"/sitter/{token}/log", data={"note": "Hat alles aufgefressen!"},
                       files={"image": ("ok.png", io.BytesIO(png), "image/png")})
        assert lg.status_code == 200
        logs = lg.json()["logs"]
        assert len(logs) == 1 and logs[0]["photo_file"]
        assert mock_push2.called
        ph = anon.get(f"/sitter/{token}/photo/{logs[0]['photo_file']}")
        assert ph.status_code == 200 and ph.content == png

    # 1-Seiten-Notfallpass HTML + eingebetteter QR-Code + PDF (WeasyPrint)
    html_resp = client.get(f"/api/export/sitter-pass?pass_id={sp['id']}")
    assert html_resp.status_code == 200 and "<svg" in html_resp.text and "Luna" in html_resp.text
    assert qr_svg.qr_svg("https://example.org/sitter/abc").startswith("<svg")
    pdf_resp = client.get(f"/api/export/sitter-pass.pdf?pass_id={sp['id']}")
    assert pdf_resp.status_code == 200 and pdf_resp.content.startswith(b"%PDF")

    # Zugriff widerrufen -> oeffentlicher Link gibt sofort 404
    assert client.post(f"/api/sitter/passes/{sp['id']}/revoke").status_code == 200
    assert anon.get(f"/sitter/{token}").status_code == 404
    assert anon.get(f"/sitter/{token}/data").status_code == 404
