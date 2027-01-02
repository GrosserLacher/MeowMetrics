"""
nutrition.py – Kalorien-/NFE-Rechner (NRC/WSAVA/FEDIAF), Barcode/EAN, Preis- & Rezeptur-Tracker.
Ablage: app/nutrition.py

Anerkannte Formeln (transparent offengelegt):
  - RER (Resting Energy Requirement, NRC / WSAVA):  70 * (kg ** 0.75) kcal/Tag
  - DER (Daily Energy Requirement, FEDIAF / WSAVA): RER * Aktivitaets-/Lebensphasenfaktor
  - NFE (Weender-Analyse):                          max(0, 100 - Protein - Fett - Rohfaser - Rohasche - Feuchtigkeit)
  - NFE i. Tr. (Trockensubstanz):                   NFE / (100 - Feuchtigkeit) * 100
  - Umsetzbare Energie (Modifizierte Atwater, NRC/AAFCO, falls kcal/100g nicht angegeben):
      (Protein * 3.5) + (Fett * 8.5) + (NFE * 3.5) kcal/100g

Neue Spalten in "foods" (additiv):
  barcode, consistency, pack_size_g, kcal_per_100g,
  protein_pct, fat_pct, fiber_pct, ash_pct, moisture_pct, price_eur
Neue Tabelle:
  food_recipes (id, food_id, changed_date, note, created_at, created_by, created_by_name)
"""
import json
import os
import re
import sqlite3
import urllib.error
import urllib.request
from datetime import datetime
from typing import Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

try:
    from app import audit
except ImportError:
    import audit

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
router = APIRouter(prefix="/api")

CONSISTENCIES = ("", "pate", "jelly", "gravy", "chunks", "fillet", "dry", "other")
ACTIVITY_LEVELS = ("", "kitten", "indoor_neutered", "adult_intact", "active_outdoor", "senior", "weight_loss")

# Anerkannte DER-Faktoren nach WSAVA Global Nutrition Guidelines / FEDIAF Nutritional Guidelines
CAT_FACTORS: Dict[str, float] = {
    "kitten": 2.5,
    "indoor_neutered": 1.2,
    "adult_intact": 1.4,
    "active_outdoor": 1.6,
    "senior": 1.1,
    "weight_loss": 0.8,
}
DOG_FACTORS: Dict[str, float] = {
    "kitten": 2.5,          # Welpe / Wachstum
    "indoor_neutered": 1.6,
    "adult_intact": 1.8,
    "active_outdoor": 2.2,
    "senior": 1.3,
    "weight_loss": 1.0,
}

FOOD_EXTRA_COLS = (
    ("barcode", "TEXT DEFAULT ''"),
    ("consistency", "TEXT DEFAULT ''"),
    ("pack_size_g", "REAL"),
    ("kcal_per_100g", "REAL"),
    ("protein_pct", "REAL"),
    ("fat_pct", "REAL"),
    ("fiber_pct", "REAL"),
    ("ash_pct", "REAL"),
    ("moisture_pct", "REAL"),
    ("price_eur", "REAL"),
)


def _db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def migrate_nutrition():
    """Idempotent & verlustfrei: ergaenzt Naehrwert-/Barcode-Spalten in foods und Tabelle food_recipes."""
    conn = _db()
    have = {r["name"] for r in conn.execute("PRAGMA table_info(foods)")}
    for col, col_def in FOOD_EXTRA_COLS:
        if col not in have:
            conn.execute(f"ALTER TABLE foods ADD COLUMN {col} {col_def}")
    conn.execute("CREATE INDEX IF NOT EXISTS ix_foods_barcode ON foods(barcode)")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS food_recipes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            food_id INTEGER NOT NULL,
            changed_date TEXT NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            created_by INTEGER,
            created_by_name TEXT,
            FOREIGN KEY (food_id) REFERENCES foods(id) ON DELETE CASCADE
        )
    """)
    conn.execute("CREATE INDEX IF NOT EXISTS ix_food_recipes_food ON food_recipes(food_id, changed_date DESC)")
    conn.commit()
    conn.close()


# ---------------------------------------------------------------------------------------------
#  Anerkannte Berechnungsformeln (NRC 2006 / WSAVA / FEDIAF / AAFCO)
# ---------------------------------------------------------------------------------------------

def calc_rer(weight_kg: Optional[float]) -> Optional[float]:
    if weight_kg is None or weight_kg <= 0:
        return None
    return round(70.0 * (float(weight_kg) ** 0.75), 1)


def infer_activity_key(activity_level: str = "", lifestyle: str = "", gender_fixed: str = "",
                       birthday: str = "") -> str:
    if activity_level in CAT_FACTORS:
        return activity_level
    if birthday:
        try:
            bd = datetime.strptime(birthday[:10], "%Y-%m-%d")
            age_years = (datetime.now() - bd).days / 365.25
            if age_years < 1.0:
                return "kitten"
            if age_years >= 11.0:
                return "senior"
        except ValueError:
            pass
    if lifestyle == "outdoor":
        return "active_outdoor"
    if gender_fixed in ("female", "male"):
        return "adult_intact"
    return "indoor_neutered"


def calc_pet_energy(species: str = "cat", current_weight_kg: Optional[float] = None,
                    target_weight_kg: Optional[float] = None, activity_level: str = "",
                    lifestyle: str = "", gender_fixed: str = "", birthday: str = "") -> dict:
    key = infer_activity_key(activity_level, lifestyle, gender_fixed, birthday)
    factors = DOG_FACTORS if species == "dog" else CAT_FACTORS
    factor = factors.get(key, factors["indoor_neutered"])
    use_target = (key == "weight_loss" and target_weight_kg and target_weight_kg > 0) or (
        (current_weight_kg is None or current_weight_kg <= 0) and target_weight_kg and target_weight_kg > 0
    )
    basis_kg = float(target_weight_kg) if use_target else (
        float(current_weight_kg) if current_weight_kg and current_weight_kg > 0 else None
    )
    basis_source = "target" if use_target else ("current" if basis_kg is not None else "none")
    rer = calc_rer(basis_kg)
    der = round(rer * factor, 1) if rer is not None else None
    return {
        "species": "dog" if species == "dog" else "cat",
        "activity_key": key,
        "factor": factor,
        "basis_weight_kg": round(basis_kg, 3) if basis_kg is not None else None,
        "basis_source": basis_source,
        "rer_kcal": rer,
        "der_kcal": der,
        "formula_rer": "RER = 70 × (Gewicht in kg)^0,75",
        "formula_der": f"DER = RER × {str(factor).replace('.', ',')} (NRC / WSAVA / FEDIAF)",
    }


def calc_food_nutrition(kcal_per_100g: Optional[float] = None, protein_pct: Optional[float] = None,
                        fat_pct: Optional[float] = None, fiber_pct: Optional[float] = None,
                        ash_pct: Optional[float] = None, moisture_pct: Optional[float] = None,
                        pack_size_g: Optional[float] = None, price_eur: Optional[float] = None) -> dict:
    nfe_pct = None
    dry_matter_pct = None
    nfe_dm_pct = None
    atwater_kcal = None
    if all(v is not None for v in (protein_pct, fat_pct, fiber_pct, ash_pct, moisture_pct)):
        p, f, fb, a, m = float(protein_pct), float(fat_pct), float(fiber_pct), float(ash_pct), float(moisture_pct)
        nfe_pct = round(max(0.0, 100.0 - p - f - fb - a - m), 2)
        dry_matter_pct = round(max(0.0, 100.0 - m), 2)
        if dry_matter_pct > 0:
            nfe_dm_pct = round((nfe_pct / dry_matter_pct) * 100.0, 1)
        atwater_kcal = round((p * 3.5) + (f * 8.5) + (nfe_pct * 3.5), 1)
    effective_kcal = None
    kcal_source = "none"
    if kcal_per_100g is not None and float(kcal_per_100g) > 0:
        effective_kcal = round(float(kcal_per_100g), 1)
        kcal_source = "label"
    elif atwater_kcal is not None and atwater_kcal > 0:
        effective_kcal = atwater_kcal
        kcal_source = "atwater"
    price_per_100g = None
    price_per_kg = None
    if price_eur is not None and float(price_eur) >= 0 and pack_size_g is not None and float(pack_size_g) > 0:
        price_per_100g = round((float(price_eur) / float(pack_size_g)) * 100.0, 3)
        price_per_kg = round((float(price_eur) / float(pack_size_g)) * 1000.0, 2)
    return {
        "nfe_pct": nfe_pct,
        "dry_matter_pct": dry_matter_pct,
        "nfe_dm_pct": nfe_dm_pct,
        "atwater_kcal_100g": atwater_kcal,
        "effective_kcal_100g": effective_kcal,
        "kcal_source": kcal_source,
        "price_per_100g": price_per_100g,
        "price_per_kg": price_per_kg,
    }


def _clean_opt_float(val, lo: float, hi: float, label: str) -> Optional[float]:
    if val is None or val == "":
        return None
    try:
        v = float(str(val).replace(",", "."))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail=f"{label} ungültig")
    if v < lo or v > hi:
        raise HTTPException(status_code=400, detail=f"{label} muss zwischen {lo} und {hi} liegen")
    return round(v, 3)


def _clean_barcode(val) -> str:
    s = re.sub(r"\s+", "", str(val or "").strip())
    if not s:
        return ""
    if not re.fullmatch(r"[0-9A-Za-z\-]{4,32}", s):
        raise HTTPException(status_code=400, detail="Barcode/EAN ungültig (4–32 Ziffern/Zeichen)")
    return s


def _food_detail_row(r: sqlite3.Row) -> dict:
    d = {
        "food_id": r["id"],
        "manufacturer_id": r["manufacturer_id"],
        "manufacturer_name": r["manufacturer_name"] if "manufacturer_name" in r.keys() else "",
        "kind": r["kind"] if "kind" in r.keys() else "food",
        "name": r["name"],
        "barcode": r["barcode"] or "",
        "consistency": r["consistency"] or "",
        "pack_size_g": r["pack_size_g"],
        "kcal_per_100g": r["kcal_per_100g"],
        "protein_pct": r["protein_pct"],
        "fat_pct": r["fat_pct"],
        "fiber_pct": r["fiber_pct"],
        "ash_pct": r["ash_pct"],
        "moisture_pct": r["moisture_pct"],
        "price_eur": r["price_eur"],
    }
    d["calc"] = calc_food_nutrition(
        d["kcal_per_100g"], d["protein_pct"], d["fat_pct"], d["fiber_pct"],
        d["ash_pct"], d["moisture_pct"], d["pack_size_g"], d["price_eur"],
    )
    return d


def list_food_details() -> List[dict]:
    conn = _db()
    rows = conn.execute("""
        SELECT f.id, f.manufacturer_id, m.name AS manufacturer_name, COALESCE(m.kind, 'food') AS kind,
               f.name, f.barcode, f.consistency, f.pack_size_g, f.kcal_per_100g,
               f.protein_pct, f.fat_pct, f.fiber_pct, f.ash_pct, f.moisture_pct, f.price_eur
        FROM foods f
        JOIN manufacturers m ON m.id = f.manufacturer_id
        ORDER BY m.name COLLATE NOCASE, f.name COLLATE NOCASE
    """).fetchall()
    conn.close()
    return [_food_detail_row(r) for r in rows]


def list_food_recipes() -> List[dict]:
    conn = _db()
    rows = conn.execute("""
        SELECT id, food_id, changed_date, note, created_at, created_by_name
        FROM food_recipes
        ORDER BY changed_date DESC, id DESC
    """).fetchall()
    conn.close()
    return [dict(r) for r in rows]


class FoodDetailsIn(BaseModel):
    barcode: Optional[str] = None
    consistency: Optional[str] = None
    pack_size_g: Optional[float] = None
    kcal_per_100g: Optional[float] = None
    protein_pct: Optional[float] = None
    fat_pct: Optional[float] = None
    fiber_pct: Optional[float] = None
    ash_pct: Optional[float] = None
    moisture_pct: Optional[float] = None
    price_eur: Optional[float] = None


class RecipeIn(BaseModel):
    changed_date: str
    note: str


def _sent(data: BaseModel) -> dict:
    return data.model_dump(exclude_unset=True) if hasattr(data, "model_dump") else data.dict(exclude_unset=True)


@router.get("/nutrition/summary")
def nutrition_summary():
    return {"food_details": list_food_details(), "food_recipes": list_food_recipes()}


@router.get("/foods/{fid}/details")
def get_food_details(fid: int):
    conn = _db()
    row = conn.execute("""
        SELECT f.id, f.manufacturer_id, m.name AS manufacturer_name, COALESCE(m.kind, 'food') AS kind,
               f.name, f.barcode, f.consistency, f.pack_size_g, f.kcal_per_100g,
               f.protein_pct, f.fat_pct, f.fiber_pct, f.ash_pct, f.moisture_pct, f.price_eur
        FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id
        WHERE f.id = ?
    """, (fid,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Sorte nicht gefunden")
    recs = [dict(r) for r in conn.execute(
        "SELECT id, food_id, changed_date, note, created_at, created_by_name FROM food_recipes WHERE food_id = ? ORDER BY changed_date DESC, id DESC",
        (fid,),
    ).fetchall()]
    conn.close()
    out = _food_detail_row(row)
    out["recipes"] = recs
    return out


@router.put("/foods/{fid}/details")
def update_food_details(fid: int, data: FoodDetailsIn):
    sent = _sent(data)
    updates = {}
    if "barcode" in sent:
        updates["barcode"] = _clean_barcode(sent["barcode"])
    if "consistency" in sent:
        val = str(sent["consistency"] or "").strip()
        if val not in CONSISTENCIES:
            raise HTTPException(status_code=400, detail="Konsistenz ungültig")
        updates["consistency"] = val
    if "pack_size_g" in sent:
        updates["pack_size_g"] = _clean_opt_float(sent["pack_size_g"], 1, 50000, "Packungsgröße (g)")
    if "kcal_per_100g" in sent:
        updates["kcal_per_100g"] = _clean_opt_float(sent["kcal_per_100g"], 1, 1000, "kcal/100g")
    for k, lbl in (
        ("protein_pct", "Rohprotein"), ("fat_pct", "Rohfett"), ("fiber_pct", "Rohfaser"),
        ("ash_pct", "Rohasche"), ("moisture_pct", "Feuchtigkeit"),
    ):
        if k in sent:
            updates[k] = _clean_opt_float(sent[k], 0, 100, lbl)
    if "price_eur" in sent:
        updates["price_eur"] = _clean_opt_float(sent["price_eur"], 0, 10000, "Preis")
    conn = _db()
    if not conn.execute("SELECT 1 FROM foods WHERE id = ?", (fid,)).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Sorte nicht gefunden")
    if updates:
        cols = ", ".join(f"{k} = ?" for k in updates)
        conn.execute(f"UPDATE foods SET {cols} WHERE id = ?", (*updates.values(), fid))
        conn.commit()
    conn.close()
    return get_food_details(fid)


@router.post("/foods/{fid}/recipes")
def add_food_recipe(fid: int, data: RecipeIn):
    day = (data.changed_date or "").strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", day):
        raise HTTPException(status_code=400, detail="Datum ungültig (JJJJ-MM-TT)")
    try:
        datetime.strptime(day, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=400, detail="Datum ungültig")
    note = (data.note or "").strip()[:400]
    if not note:
        raise HTTPException(status_code=400, detail="Beschreibung darf nicht leer sein")
    conn = _db()
    if not conn.execute("SELECT 1 FROM foods WHERE id = ?", (fid,)).fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Sorte nicht gefunden")
    uid, uname = audit.who()
    now_iso = datetime.now().strftime("%Y-%m-%dT%H:%M:%S")
    cur = conn.execute(
        "INSERT INTO food_recipes (food_id, changed_date, note, created_at, created_by, created_by_name) VALUES (?, ?, ?, ?, ?, ?)",
        (fid, day, note, now_iso, uid, uname),
    )
    conn.commit()
    rid = cur.lastrowid
    conn.close()
    return {"id": rid, "food_id": fid, "changed_date": day, "note": note, "created_at": now_iso, "created_by_name": uname}


@router.delete("/foods/recipes/{rid}")
def delete_food_recipe(rid: int):
    conn = _db()
    conn.execute("DELETE FROM food_recipes WHERE id = ?", (rid,))
    conn.commit()
    conn.close()
    return {"status": "deleted"}


@router.get("/foods/by-barcode/{ean}")
def lookup_local_barcode(ean: str):
    code = _clean_barcode(ean)
    if not code:
        return {"matches": []}
    conn = _db()
    rows = conn.execute("""
        SELECT f.id, f.manufacturer_id, m.name AS manufacturer_name, COALESCE(m.kind, 'food') AS kind,
               f.name, f.barcode, f.consistency, f.pack_size_g, f.kcal_per_100g,
               f.protein_pct, f.fat_pct, f.fiber_pct, f.ash_pct, f.moisture_pct, f.price_eur
        FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id
        WHERE f.barcode = ?
    """, (code,)).fetchall()
    conn.close()
    return {"barcode": code, "matches": [_food_detail_row(r) for r in rows]}


@router.get("/nutrition/openpetfoodfacts/{ean}")
def lookup_openpetfoodfacts(ean: str):
    """Expliziter Opt-in-Abruf auf Benutzer-Klick: fragt world.openpetfoodfacts.org (ODbL) nach EAN."""
    code = re.sub(r"\D+", "", ean or "")
    if not re.fullmatch(r"\d{8,14}", code):
        raise HTTPException(status_code=400, detail="Bitte gültige 8- bis 14-stellige EAN eingeben")
    url = f"https://world.openpetfoodfacts.org/api/v2/product/{code}.json"
    req = urllib.request.Request(url, headers={"User-Agent": "MeowMetrics/0.8 (+https://github.com/GrosserLacher/MeowMetrics)"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            payload = json.loads(resp.read().decode("utf-8", errors="replace"))
    except (urllib.error.URLError, TimeoutError, ValueError, OSError):
        raise HTTPException(status_code=502, detail="Open Pet Food Facts derzeit nicht erreichbar")
    if not isinstance(payload, dict) or payload.get("status") != 1 or not isinstance(payload.get("product"), dict):
        return {"found": False, "barcode": code}
    p = payload["product"]
    brand = str(p.get("brands") or "").split(",")[0].strip()[:80]
    name = str(p.get("product_name_de") or p.get("product_name") or "").strip()[:120]
    pack_g = None
    qty = str(p.get("quantity") or "")
    m_g = re.search(r"(\d+(?:[.,]\d+)?)\s*(kg|g)\b", qty, re.I)
    if m_g:
        v = float(m_g.group(1).replace(",", "."))
        pack_g = round(v * 1000.0 if m_g.group(2).lower() == "kg" else v, 1)
    nutr = p.get("nutriments") or {}
    kcal = nutr.get("energy-kcal_100g")
    try:
        kcal = round(float(kcal), 1) if kcal is not None and float(kcal) > 0 else None
    except (TypeError, ValueError):
        kcal = None

    def _num(k):
        v = nutr.get(k)
        try:
            return round(float(v), 2) if v is not None and 0 <= float(v) <= 100 else None
        except (TypeError, ValueError):
            return None

    return {
        "found": True,
        "barcode": code,
        "manufacturer": brand,
        "name": name,
        "pack_size_g": pack_g,
        "kcal_per_100g": kcal,
        "protein_pct": _num("proteins_100g"),
        "fat_pct": _num("fat_100g"),
        "fiber_pct": _num("fiber_100g"),
        "source": "Open Pet Food Facts",
    }
