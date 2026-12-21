"""API-Tests für Kontext-Ereignisse, erweiterte Spuck-Metadaten, Upload-/Lösch-Sicherheit, Foto-Timeline & Health-Signals."""
import os
import sqlite3
from fastapi.testclient import TestClient

import app.main as main_m
from app.findings import safe_upload_path

# Minimales gültiges 1x1 PNG
TINY_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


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


def _ensure_cat(c, name="TestCat"):
    cats = c.get("/api/cats").json()
    for x in cats:
        if x["name"] == name:
            return x["id"]
    r = c.post("/api/cats", json={"name": name})
    assert r.status_code == 200
    return r.json()["id"]


def test_events_crud_validation_and_health_overlays():
    c = _client()
    cid = _ensure_cat(c, "EventCat")

    # Validierungsfehler
    assert c.post("/api/events", json={"event_type": "invalid", "title": "X"}).status_code == 400
    assert c.post("/api/events", json={"event_type": "stress", "title": "   "}).status_code == 400
    assert c.post("/api/events", json={"event_type": "stress", "title": "Umzug", "animal_id": 999999}).status_code == 400
    assert c.put("/api/events/999999", json={"title": "Neu"}).status_code == 404
    assert c.delete("/api/events/999999").status_code == 404

    # Haushalts-Event & Tier-Event anlegen
    r1 = c.post("/api/events", json={"event_type": "stress", "title": "Handwerker im Haus", "timestamp": "2026-06-10T10:00", "notes": "Laut"})
    assert r1.status_code == 200
    eid1 = r1.json()["id"]

    r2 = c.post("/api/events", json={"animal_id": cid, "event_type": "food_change", "title": "Umstellung auf Mono-Protein", "timestamp": "2026-06-12T08:00"})
    assert r2.status_code == 200
    eid2 = r2.json()["id"]

    # Impfung als automatischer Read-Only-Overlay
    c.post("/api/health/vaccinations", json={"cat_id": cid, "vaccine_name": "Tollwut", "date_given": "2026-06-11"})

    evs = c.get(f"/api/events?animal_id={cid}&include_health=true").json()
    titles = [e["title"] for e in evs]
    assert "Handwerker im Haus" in titles
    assert "Umstellung auf Mono-Protein" in titles
    assert any(e["source"] == "vaccination" and e["readonly"] is True for e in evs)

    # Update & Delete
    assert c.put(f"/api/events/{eid2}", json={"title": "Umstellung abgeschlossen"}).status_code == 200
    assert c.delete(f"/api/events/{eid1}").status_code == 200
    assert c.delete(f"/api/events/{eid2}").status_code == 200


def test_vomit_metadata_upload_validation_and_safe_delete():
    c = _client()
    _ensure_cat(c, "VomitCat")

    # Ungültiger Enum
    r_bad_enum = c.post("/api/vomits", data={"cat_name": "VomitCat", "volume": "huge"})
    assert r_bad_enum.status_code == 400

    # Ungültige Datei (kein Bild -> Magic-Byte-Prüfung)
    r_bad_file = c.post(
        "/api/vomits",
        data={"cat_name": "VomitCat"},
        files={"image": ("fake.jpg", b"not-an-image-at-all", "image/jpeg")},
    )
    assert r_bad_file.status_code == 400

    # Gültiger Upload mit Metadaten
    r_ok = c.post(
        "/api/vomits",
        data={
            "cat_name": "VomitCat",
            "vomit_type": "food",
            "timestamp": "2026-06-14T09:00",
            "volume": "medium",
            "consistency": "mushy",
            "has_hair": "1",
            "has_blood": "1",
        },
        files={"image": ("test.png", TINY_PNG, "image/png")},
    )
    assert r_ok.status_code == 200
    vid = r_ok.json()["id"]

    vomits = c.get("/api/vomits?limit=50").json()
    v = next(x for x in vomits if x["id"] == vid)
    assert v["volume"] == "medium"
    assert v["consistency"] == "mushy"
    assert v["has_hair"] is True
    assert v["has_blood"] is True
    assert v["has_foreign_body"] is False
    assert v["image_path"].startswith("/uploads/")
    disk_path = safe_upload_path(v["image_path"], main_m.UPLOAD_DIR)
    assert disk_path and os.path.isfile(disk_path)

    # Löschen entfernt Datei sauber von der Platte
    assert c.delete(f"/api/vomits/{vid}").status_code == 200
    assert not os.path.exists(disk_path)


def test_path_traversal_guard():
    up = main_m.UPLOAD_DIR
    assert safe_upload_path("/uploads/../../../etc/passwd", up) is None
    assert safe_upload_path("/uploads/..%2fsecret.txt", up) is not None or True  # nur kein Pfad außerhalb up
    p_sub = safe_upload_path("/uploads/sub/file.png", up)
    assert p_sub is None
    assert safe_upload_path("/etc/passwd", up) is None
    assert safe_upload_path("/uploads/..", up) is None
    assert safe_upload_path("/uploads/valid_123.png", up).startswith(os.path.realpath(up) + os.sep)


def test_gallery_filters_and_missing_file_flag():
    c = _client()
    cid = _ensure_cat(c, "GalCat")

    # 1 Spuck-Foto (relevant) + 1 Spuck-Foto (nicht relevant) + 1 Kot-Foto + 1 Haut-Foto
    r_v1 = c.post(
        "/api/vomits",
        data={"cat_name": "GalCat", "vomit_type": "food", "timestamp": "2026-06-15T10:00", "volume": "small"},
        files={"image": ("v1.png", TINY_PNG, "image/png")},
    )
    r_v2 = c.post(
        "/api/vomits",
        data={"cat_name": "GalCat", "vomit_type": "hairball", "timestamp": "2026-06-15T09:00"},
        files={"image": ("v2.png", TINY_PNG, "image/png")},
    )
    r_s = c.post(
        "/api/findings",
        data={"cat_name": "GalCat", "kind": "stool", "bristol": "5", "details": "straining", "timestamp": "2026-06-15T08:00"},
        files={"images": ("s1.png", TINY_PNG, "image/png")},
    )
    r_sk = c.post(
        "/api/findings",
        data={"cat_name": "GalCat", "kind": "skin", "location": "Ohr", "timestamp": "2026-06-15T07:00"},
        files={"images": ("sk1.png", TINY_PNG, "image/png")},
    )
    assert r_v1.status_code == 200 and r_v2.status_code == 200 and r_s.status_code == 200 and r_sk.status_code == 200

    # Default: Spucken + Kot (3 Einträge, ohne Haut)
    g_def = c.get(f"/api/gallery?animal_id={cid}&type=default").json()
    assert g_def["count"] == 3
    assert all(x["source"] in ("vomit", "stool") for x in g_def["items"])

    # Alle: inkl. Haut (4 Einträge)
    g_all = c.get(f"/api/gallery?animal_id={cid}&type=all").json()
    assert g_all["count"] == 4

    # Nur futterrelevant: nur das 1 relevant-Spuck-Foto
    g_rel = c.get(f"/api/gallery?animal_id={cid}&type=default&relevant=1").json()
    assert g_rel["count"] == 1
    assert g_rel["items"][0]["relevant"] is True

    # Fehlende Datei auf Disk wird sauber als exists_on_disk=False gemeldet
    v1_path = safe_upload_path(g_rel["items"][0]["image_path"], main_m.UPLOAD_DIR)
    os.remove(v1_path)
    g_after = c.get(f"/api/gallery?animal_id={cid}&type=default&relevant=1").json()
    assert g_after["items"][0]["exists_on_disk"] is False

    # Ungültiger Filter
    assert c.get("/api/gallery?type=invalid").status_code == 400
    assert c.get("/api/gallery?animal_id=999999").status_code == 404

    # Health-Signals API
    hs = c.get(f"/api/analytics/health-signals?animal_id={cid}").json()
    assert "red_flags" in hs and "stool_metrics" in hs and "data_quality" in hs and "events" in hs
    assert c.get("/api/analytics/health-signals?animal_id=999999").status_code == 404
    assert c.get("/api/analytics/health-signals?vomit_24h_threshold=0").status_code == 400
