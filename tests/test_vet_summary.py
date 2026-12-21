"""Render- und Smoke-Tests für den automatischen 1-Seiten-Tierarzt-Anamnesebogen."""
from datetime import datetime, timedelta
from fastapi.testclient import TestClient

import app.main as main_m


import sqlite3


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


def test_vet_summary_empty_and_404():
    c = _client()
    r = c.get("/api/export/vet-summary?days=30&autoprint=0")
    assert r.status_code == 200
    assert "text/html" in r.headers["content-type"]
    assert "Tierarzt-1-Seiten-Anamnesebogen" in r.text or "1-Seiten-Anamnesebogen" in r.text
    assert c.get("/api/export/vet-summary?animal_id=999999").status_code == 404


def test_vet_summary_content_confidence_xss_and_no_embedded_photos():
    c = _client()
    # Tier mit Sonderzeichen / XSS-Payload im Namen
    xss_name = 'Mimi <script>alert("xss")</script>'
    r_cat = c.post("/api/cats", json={"name": xss_name})
    if r_cat.status_code == 200:
        cid = r_cat.json()["id"]
    else:
        cid = next(x["id"] for x in c.get("/api/cats").json() if x["name"] == xss_name)

    # Gewicht: zuerst nur 1 Wiegung -> Hinweis "< 2 Wiegungen"
    fields = c.get("/api/health/overview").json()["fields"]
    wfield = next(f for f in fields if f["name"] == "Gewicht")
    now = datetime.now()
    c.post("/api/health/values", json={"cat_id": cid, "field_id": wfield["id"], "value": 4.2, "ts": (now - timedelta(days=1)).strftime("%Y-%m-%dT10:00")})

    r1 = c.get(f"/api/export/vet-summary?animal_id={cid}&days=30&autoprint=0")
    assert r1.status_code == 200
    assert "<script>alert" not in r1.text
    assert "&lt;script&gt;alert" in r1.text
    assert "Weniger als 2 Wiegungen" in r1.text

    # 2. Wiegung -> Delta absolut & %
    c.post("/api/health/values", json={"cat_id": cid, "field_id": wfield["id"], "value": 4.5, "ts": (now - timedelta(days=10)).strftime("%Y-%m-%dT10:00")})

    # Fütterung + korreliertes Spucken mit Metadaten + Kontext-Ereignis
    man = c.post("/api/catalog/manufacturers", json={"name": "VetBrand", "kind": "food"}).json()
    food = c.post("/api/foods", json={"manufacturer_id": man["id"], "name": "Lachs & Huhn"}).json()
    ft = (now - timedelta(days=2)).strftime("%Y-%m-%dT08:00")
    vt = (now - timedelta(days=2)).strftime("%Y-%m-%dT10:00")
    c.post("/api/feedings", json={"cat_ratings": {xss_name: 3}, "manufacturer_id": man["id"], "food_id": food["id"], "timestamp": ft, "kind": "food"})
    c.post("/api/vomits", data={"cat_name": xss_name, "vomit_type": "food", "timestamp": vt, "has_blood": "1", "notes": "<b>Notiz</b>"})
    c.post("/api/events", json={"animal_id": cid, "event_type": "vet_visit", "title": "Checkup <img>", "timestamp": (now - timedelta(days=5)).strftime("%Y-%m-%dT09:00")})

    r2 = c.get(f"/api/export/vet-summary?animal_id={cid}&days=90&autoprint=0")
    assert r2.status_code == 200
    html = r2.text
    assert "90 Tage" in html
    assert "VetBrand" in html and "Lachs &amp; Huhn" in html
    assert "n=1" in html and "niedrig" in html
    assert "Blut: 1×" in html
    assert "Checkup &lt;img&gt;" in html
    assert "keine medizinische Diagnose" in html
    # Keine eingebetteten Spuck-/Kot-Foto-<img>-Tags im 1-Pager
    assert "/uploads/" not in html
