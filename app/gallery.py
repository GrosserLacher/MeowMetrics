"""
gallery.py – Foto-Vergleichs-Timeline für Spuck- & Kot-Fotos (optional auch übrige Befunde).
Ablage: app/gallery.py

Endpunkt:
  GET /api/gallery
    animal      Tiername oder "all" (Standard: "all")
    animal_id   Optionale Tier-ID (überschreibt animal)
    type        default (Spucken + Kot) | all (inkl. Haut/Wunde/Ohren/Sonstiges) | vomit | stool | finding
    relevant    all | 1 | 0   (filtert Spuck-Ereignisse nach futterrelevant; bei relevant=1 nur relevante Spuck-Fotos)
    days        7 | 14 | 30 | 90 | 365 | all  (oder date_from + date_to im Format YYYY-MM-DD)
    limit       Standard 500 (max 2000)
"""
import json
import os
import sqlite3
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException

try:
    from app.findings import safe_upload_path
except ImportError:  # Start ohne Paketstruktur
    from findings import safe_upload_path

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
UPLOAD_DIR = os.path.join(DATA_DIR, "uploads")
router = APIRouter(prefix="/api/gallery")

VALID_TYPES = ("default", "all", "vomit", "stool", "finding")


def _db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _parse_range(
    days: Optional[str],
    date_from: Optional[str],
    date_to: Optional[str],
):
    start_ts, end_ts = None, None
    if date_from or date_to:
        try:
            if date_from:
                d0 = date.fromisoformat(date_from.strip()[:10])
                start_ts = f"{d0.isoformat()}T00:00"
            if date_to:
                d1 = date.fromisoformat(date_to.strip()[:10])
                end_ts = f"{d1.isoformat()}T23:59"
        except ValueError:
            raise HTTPException(status_code=400, detail="Ungültiger Datumsbereich")
        return start_ts, end_ts
    if days and str(days).strip().lower() != "all":
        try:
            d_int = int(days)
            if d_int < 1 or d_int > 3650:
                raise ValueError
        except ValueError:
            raise HTTPException(status_code=400, detail="days muss zwischen 1 und 3650 liegen oder 'all' sein")
        start_ts = (datetime.now() - timedelta(days=d_int)).strftime("%Y-%m-%dT%H:%M")
    return start_ts, end_ts


@router.get("")
def get_gallery(
    animal: Optional[str] = None,
    animal_id: Optional[int] = None,
    type: str = "default",
    relevant: str = "all",
    days: Optional[str] = "all",
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    limit: int = 500,
):
    t_norm = (type or "default").strip().lower()
    if t_norm not in VALID_TYPES:
        raise HTTPException(status_code=400, detail=f"Ungültiger Typ (erlaubt: {', '.join(VALID_TYPES)})")
    rel_norm = (relevant or "all").strip().lower()
    if rel_norm not in ("all", "1", "0", "true", "false"):
        raise HTTPException(status_code=400, detail="relevant muss 'all', '1' oder '0' sein")

    start_ts, end_ts = _parse_range(days, date_from, date_to)
    lim = max(1, min(int(limit), 2000))

    conn = _db()
    try:
        target_cat: Optional[str] = None
        if animal_id is not None:
            row = conn.execute("SELECT name FROM cats WHERE id = ?", (animal_id,)).fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Tier nicht gefunden")
            target_cat = row["name"]
        elif animal and animal.strip().lower() != "all":
            target_cat = animal.strip()

        vtypes = {
            r["key"]: {"label": r["label"], "emoji": r["emoji"] or "", "relevant": bool(r["relevant"])}
            for r in conn.execute("SELECT key, label, emoji, relevant FROM vomit_types").fetchall()
        }

        items: List[Dict[str, Any]] = []
        want_vomit = t_norm in ("default", "all", "vomit")
        want_stool = t_norm in ("default", "all", "stool") and rel_norm not in ("1", "true")
        want_other_finding = t_norm in ("all", "finding") and rel_norm not in ("1", "true")

        if want_vomit:
            vq = "SELECT * FROM vomits WHERE image_path IS NOT NULL AND image_path != ''"
            vparams: List[Any] = []
            if target_cat is not None:
                vq += " AND cat_name = ?"
                vparams.append(target_cat)
            if start_ts:
                vq += " AND timestamp >= ?"
                vparams.append(start_ts)
            if end_ts:
                vq += " AND timestamp <= ?"
                vparams.append(end_ts)
            vq += " ORDER BY timestamp DESC, id DESC LIMIT ?"
            vparams.append(lim)

            for r in conn.execute(vq, tuple(vparams)).fetchall():
                vt_key = r["vomit_type"] or "food"
                vt_info = vtypes.get(vt_key, {"label": vt_key, "emoji": "", "relevant": True})
                is_rel = bool(vt_info["relevant"])
                if rel_norm in ("1", "true") and not is_rel:
                    continue
                if rel_norm in ("0", "false") and is_rel:
                    continue

                img_path = r["image_path"]
                real_p = safe_upload_path(img_path, UPLOAD_DIR)
                exists = bool(real_p and os.path.isfile(real_p))
                keys = r.keys()
                flags = []
                for fk in ("has_hair", "has_food_pieces", "has_blood", "has_foreign_body"):
                    if fk in keys and bool(r[fk]):
                        flags.append(fk)

                items.append({
                    "id": f"vomit:{r['id']}",
                    "entry_id": int(r["id"]),
                    "source": "vomit",
                    "finding_kind": None,
                    "cat_name": r["cat_name"],
                    "timestamp": r["timestamp"],
                    "image_path": img_path,
                    "exists_on_disk": exists,
                    "vomit_type": vt_key,
                    "title": f"{vt_info['emoji']} {vt_info['label']}".strip(),
                    "relevant": is_rel,
                    "notes": r["notes"] or "",
                    "meta": {
                        "volume": r["volume"] if "volume" in keys else None,
                        "consistency": r["consistency"] if "consistency" in keys else None,
                        "flags": flags,
                        "has_red_flag": ("has_blood" in flags or "has_foreign_body" in flags),
                    },
                })

        if want_stool or want_other_finding:
            fq = "SELECT * FROM findings WHERE images IS NOT NULL AND images != '' AND images != '[]'"
            fparams: List[Any] = []
            if want_stool and not want_other_finding:
                fq += " AND kind = 'stool'"
            elif want_other_finding and not want_stool:
                fq += " AND kind != 'stool'"
            if target_cat is not None:
                fq += " AND cat_name = ?"
                fparams.append(target_cat)
            if start_ts:
                fq += " AND timestamp >= ?"
                fparams.append(start_ts)
            if end_ts:
                fq += " AND timestamp <= ?"
                fparams.append(end_ts)
            fq += " ORDER BY timestamp DESC, id DESC LIMIT ?"
            fparams.append(lim)

            for r in conn.execute(fq, tuple(fparams)).fetchall():
                try:
                    imgs = json.loads(r["images"] or "[]")
                except ValueError:
                    imgs = []
                if not isinstance(imgs, list):
                    continue
                is_stool = r["kind"] == "stool"
                fl = [x for x in (r["details"] or "").split(",") if x]
                for idx, img_path in enumerate(imgs):
                    if not isinstance(img_path, str) or not img_path:
                        continue
                    real_p = safe_upload_path(img_path, UPLOAD_DIR)
                    exists = bool(real_p and os.path.isfile(real_p))
                    items.append({
                        "id": f"finding:{r['id']}:{idx}",
                        "entry_id": int(r["id"]),
                        "source": "stool" if is_stool else "finding",
                        "finding_kind": r["kind"],
                        "cat_name": r["cat_name"],
                        "timestamp": r["timestamp"],
                        "image_path": img_path,
                        "exists_on_disk": exists,
                        "vomit_type": None,
                        "title": f"Kot · Bristol {r['bristol']}" if is_stool else str(r["kind"]),
                        "relevant": None,
                        "notes": r["notes"] or "",
                        "meta": {
                            "bristol": r["bristol"],
                            "flags": fl,
                            "location": r["location"] or "",
                            "has_red_flag": ("blood" in fl),
                        },
                    })

        items.sort(key=lambda x: (x["timestamp"], x["id"]), reverse=True)
        return {
            "count": len(items[:lim]),
            "total": len(items),
            "items": items[:lim],
        }
    finally:
        conn.close()
