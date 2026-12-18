"""
inventory.py – Bestandsverwaltung für Futter und Snacks (Stückzahl in Hundertsteln für exakte Dezimalarithmetik).

Ablage: app/inventory.py
Wird in app/main.py eingebunden (migrate_inventory() vor migrate_sync(), router einbinden).

Einheit:
  Immer einzelne Futterpäckchen (Stk.). Alle Mengen werden intern als skalierte Ganzzahl (× 100,
  z. B. 0,25 -> 25, 0,5 -> 50, 0,75 -> 75, 1 -> 100) gespeichert und berechnet, sodass keinerlei
  Gleitkomma-Rundungsfehler auftreten.

Lager-Untergrenze (Hard Floor):
  Fest 0. Bestände unter 0 sind ausgeschlossen; Fütterungen werden niemals blockiert.
"""
import os
import sqlite3
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

try:
    from app import audit
    from app import push as push_m
except ImportError:  # Start ohne Paketstruktur (z. B. "uvicorn main:app")
    import audit
    import push as push_m

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
router = APIRouter(prefix="/api")

INVENTORY_KINDS = ("food", "snack")
DEFAULT_AMOUNT_H = 100  # 1,00 Stk.
QUICK_PORTIONS = (0.25, 0.5, 0.75, 1.0)
SETTING_KEYS = {
    "food": "inventory_enabled_food",
    "snack": "inventory_enabled_snacks",
}


# ======================= EXAKTE DEZIMAL-HILFSFUNKTIONEN =======================

def to_hundredths(value: Any, *, allow_zero: bool = False, field_name: str = "Menge") -> int:
    """Konvertiert eine Zahl oder Dezimal-Zeichenkette exakt in Hundertstel (Ganzzahl)."""
    if value is None or isinstance(value, bool):
        raise HTTPException(status_code=400, detail=f"{field_name} ungültig")
    raw = str(value).strip().replace(",", ".")
    if not raw:
        raise HTTPException(status_code=400, detail=f"{field_name} ungültig")
    try:
        dec = Decimal(raw)
    except InvalidOperation:
        raise HTTPException(status_code=400, detail=f"{field_name} ungültig")
    if not dec.is_finite():
        raise HTTPException(status_code=400, detail=f"{field_name} ungültig")
    scaled = int((dec * Decimal(100)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    if allow_zero:
        if scaled < 0:
            raise HTTPException(status_code=400, detail=f"{field_name} darf nicht negativ sein")
    else:
        if scaled <= 0:
            raise HTTPException(status_code=400, detail=f"{field_name} muss größer als 0 sein")
    return scaled


def to_signed_hundredths(value: Any, *, field_name: str = "Korrektur") -> int:
    """Konvertiert einen vorzeichenbehafteten Delta-Wert exakt in Hundertstel."""
    if value is None or isinstance(value, bool):
        raise HTTPException(status_code=400, detail=f"{field_name} ungültig")
    raw = str(value).strip().replace(",", ".")
    if not raw:
        raise HTTPException(status_code=400, detail=f"{field_name} ungültig")
    try:
        dec = Decimal(raw)
    except InvalidOperation:
        raise HTTPException(status_code=400, detail=f"{field_name} ungültig")
    if not dec.is_finite():
        raise HTTPException(status_code=400, detail=f"{field_name} ungültig")
    return int((dec * Decimal(100)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def from_hundredths(h: Optional[int]) -> Optional[float]:
    if h is None:
        return None
    return round(int(h) / 100.0, 2)


def fmt_qty(h: int, lang: str = "de") -> str:
    """Formatiert Hundertstel sauber ohne unnötige Nachkommastellen (z. B. 200 -> '2', 250 -> '2,5')."""
    neg = h < 0
    v = abs(int(h))
    whole, frac = divmod(v, 100)
    if frac == 0:
        s = str(whole)
    elif frac % 10 == 0:
        s = f"{whole}{',' if lang == 'de' else '.'}{frac // 10}"
    else:
        s = f"{whole}{',' if lang == 'de' else '.'}{frac:02d}"
    return f"-{s}" if neg else s


def distribute_hundredths(total_h: int, count: int) -> List[int]:
    """Verteilt eine Gesamtmenge exakt auf count Zeilen, sodass SUM(result) == total_h gilt."""
    if count <= 0:
        return []
    base, rem = divmod(int(total_h), count)
    return [base + (1 if i < rem else 0) for i in range(count)]


def should_notify_low_stock(old_stock_h: int, new_stock_h: int, min_stock_h: Optional[int],
                            category_enabled: bool) -> bool:
    """Exakte Trigger-Bedingung nach Abschnitt 3.8 der Spezifikation."""
    if not category_enabled or min_stock_h is None:
        return False
    condition_reached = (old_stock_h > min_stock_h) and (new_stock_h == min_stock_h)
    condition_dropped_more = (new_stock_h < min_stock_h) and (new_stock_h < old_stock_h)
    return condition_reached or condition_dropped_more


# ======================= DATENBANK & MIGRATION =======================

def _db():
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    return conn


def _add_col(c, table: str, col: str, ddl: str):
    cols = [r["name"] for r in c.execute(f"PRAGMA table_info({table})").fetchall()]
    if col not in cols:
        c.execute(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}")


def _now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%dT%H:%M:%S")


def migrate_inventory():
    """Legt Bestands-Spalten, Bewegungstabelle und Standard-Einstellungen idempotent an."""
    conn = _db()
    c = conn.cursor()
    # Stammdaten-Artikel (foods): Bestand, Mindestbestand, Standardmenge, Aktualisierungszeitpunkt
    _add_col(c, "foods", "stock_h", "INTEGER NOT NULL DEFAULT 0")
    _add_col(c, "foods", "min_stock_h", "INTEGER")
    _add_col(c, "foods", "default_amount_h", f"INTEGER NOT NULL DEFAULT {DEFAULT_AMOUNT_H}")
    _add_col(c, "foods", "inventory_updated_at", "TEXT")
    c.execute("UPDATE foods SET stock_h = 0 WHERE stock_h IS NULL OR stock_h < 0")
    c.execute(f"UPDATE foods SET default_amount_h = {DEFAULT_AMOUNT_H} WHERE default_amount_h IS NULL OR default_amount_h <= 0")

    # Fütterungseinträge (feedings): verwendete Portion, angeforderte & tatsächlich abgebuchte Menge, Tracking-Flag
    _add_col(c, "feedings", "portion_per_pet_h", "INTEGER")
    _add_col(c, "feedings", "inventory_requested_h", "INTEGER NOT NULL DEFAULT 0")
    _add_col(c, "feedings", "inventory_deducted_h", "INTEGER NOT NULL DEFAULT 0")
    _add_col(c, "feedings", "inventory_tracked", "INTEGER NOT NULL DEFAULT 0")

    # Bewegungsverlauf (Audit-Log; kein ON DELETE CASCADE, damit gelöschte Artikel Historie nicht zerstören)
    c.execute("""
        CREATE TABLE IF NOT EXISTS inventory_movements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            food_id INTEGER,
            manufacturer_name TEXT NOT NULL DEFAULT '',
            food_name TEXT NOT NULL DEFAULT '',
            kind TEXT NOT NULL DEFAULT 'food',
            movement_type TEXT NOT NULL,
            delta_requested_h INTEGER NOT NULL DEFAULT 0,
            delta_actual_h INTEGER NOT NULL DEFAULT 0,
            stock_before_h INTEGER NOT NULL DEFAULT 0,
            stock_after_h INTEGER NOT NULL DEFAULT 0,
            feeding_batch_id TEXT,
            note TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            created_by INTEGER,
            created_by_name TEXT
        )
    """)
    c.execute("CREATE INDEX IF NOT EXISTS ix_inv_mov_food ON inventory_movements (food_id, created_at DESC)")
    c.execute("CREATE INDEX IF NOT EXISTS ix_inv_mov_batch ON inventory_movements (feeding_batch_id)")

    # Globale Kategorie-Schalter (Default: AUS / '0')
    c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('inventory_enabled_food', '0')")
    c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('inventory_enabled_snacks', '0')")
    conn.commit()
    conn.close()


# ======================= EINSTELLUNGEN & HELFER =======================

def parse_bool_setting(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    return str(val or "").strip().lower() in ("1", "true", "yes", "on")


def get_inventory_settings(conn) -> Dict[str, bool]:
    rows = conn.execute(
        "SELECT key, value FROM settings WHERE key IN ('inventory_enabled_food', 'inventory_enabled_snacks')"
    ).fetchall()
    m = {r["key"]: r["value"] for r in rows}
    return {
        "inventory_enabled_food": parse_bool_setting(m.get("inventory_enabled_food", "0")),
        "inventory_enabled_snacks": parse_bool_setting(m.get("inventory_enabled_snacks", "0")),
    }


def is_category_enabled(conn, kind: str) -> bool:
    if kind not in INVENTORY_KINDS:
        return False
    st = get_inventory_settings(conn)
    return st["inventory_enabled_food"] if kind == "food" else st["inventory_enabled_snacks"]


def _active_kinds(st: Dict[str, bool]) -> List[str]:
    out = []
    if st["inventory_enabled_food"]:
        out.append("food")
    if st["inventory_enabled_snacks"]:
        out.append("snack")
    return out


def _item_status(stock_h: int, min_stock_h: Optional[int]) -> str:
    if stock_h <= 0:
        return "empty"
    if min_stock_h is not None and stock_h <= min_stock_h:
        return "low"
    return "ok"


def _serialize_item(row, settings: Dict[str, bool]) -> Dict[str, Any]:
    kind = row["kind"] or "food"
    stock_h = max(0, int(row["stock_h"] or 0))
    min_h = None if row["min_stock_h"] is None else max(0, int(row["min_stock_h"]))
    def_h = int(row["default_amount_h"] or DEFAULT_AMOUNT_H)
    if def_h <= 0:
        def_h = DEFAULT_AMOUNT_H
    active = (kind == "food" and settings["inventory_enabled_food"]) or (
        kind == "snack" and settings["inventory_enabled_snacks"]
    )
    below_min = (min_h is not None) and (stock_h <= min_h)
    deficit_h = max(0, min_h - stock_h) if below_min else 0
    item_name = f"{row['manufacturer_name']} – {row['name']}" if row["manufacturer_name"] else row["name"]
    return {
        "id": row["id"],
        "food_id": row["id"],
        "manufacturer_id": row["manufacturer_id"],
        "manufacturer_name": row["manufacturer_name"],
        "name": row["name"],
        "item_name": item_name,
        "kind": kind,
        "current_stock": from_hundredths(stock_h),
        "min_stock": from_hundredths(min_h),
        "default_amount_per_pet": from_hundredths(def_h),
        "status": _item_status(stock_h, min_h),
        "is_below_min": below_min,
        "deficit": from_hundredths(deficit_h),
        "active": active,
        "inventory_updated_at": row["inventory_updated_at"],
    }


def _fetch_food_row(c, food_id: int):
    return c.execute(
        """
        SELECT f.id, f.manufacturer_id, f.name, COALESCE(m.name, '') AS manufacturer_name,
               COALESCE(m.kind, 'food') AS kind,
               COALESCE(f.stock_h, 0) AS stock_h, f.min_stock_h,
               COALESCE(f.default_amount_h, ?) AS default_amount_h,
               f.inventory_updated_at
        FROM foods f
        JOIN manufacturers m ON m.id = f.manufacturer_id
        WHERE f.id = ?
        """,
        (DEFAULT_AMOUNT_H, food_id),
    ).fetchone()


def _log_movement(c, *, food_id: Optional[int], manufacturer_name: str, food_name: str, kind: str,
                  movement_type: str, delta_requested_h: int, delta_actual_h: int,
                  stock_before_h: int, stock_after_h: int, feeding_batch_id: Optional[str] = None,
                  note: str = "", creator=None):
    uid, uname = creator if creator else audit.who()
    c.execute(
        """
        INSERT INTO inventory_movements (
            food_id, manufacturer_name, food_name, kind, movement_type,
            delta_requested_h, delta_actual_h, stock_before_h, stock_after_h,
            feeding_batch_id, note, created_at, created_by, created_by_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            food_id, manufacturer_name or "", food_name or "", kind or "food", movement_type,
            int(delta_requested_h), int(delta_actual_h), int(stock_before_h), int(stock_after_h),
            feeding_batch_id, (note or "")[:300], _now_iso(), uid, uname,
        ),
    )


def _list_items(conn, *, kind: Optional[str] = None, status: Optional[str] = None,
                include_inactive: bool = False) -> Tuple[Dict[str, bool], List[Dict[str, Any]]]:
    st = get_inventory_settings(conn)
    active = _active_kinds(st)
    if not include_inactive and not active:
        return st, []
    allowed = list(INVENTORY_KINDS) if include_inactive else active
    if kind in INVENTORY_KINDS:
        allowed = [k for k in allowed if k == kind]
    if not allowed:
        return st, []
    ph = ",".join("?" for _ in allowed)
    rows = conn.execute(
        f"""
        SELECT f.id, f.manufacturer_id, f.name, m.name AS manufacturer_name,
               COALESCE(m.kind, 'food') AS kind,
               COALESCE(f.stock_h, 0) AS stock_h, f.min_stock_h,
               COALESCE(f.default_amount_h, ?) AS default_amount_h,
               f.inventory_updated_at
        FROM foods f
        JOIN manufacturers m ON m.id = f.manufacturer_id
        WHERE COALESCE(m.kind, 'food') IN ({ph})
        ORDER BY m.name COLLATE NOCASE, f.name COLLATE NOCASE
        """,
        (DEFAULT_AMOUNT_H, *allowed),
    ).fetchall()
    items = [_serialize_item(r, st) for r in rows]
    if status == "low":
        items = [x for x in items if x["status"] in ("low", "empty")]
    elif status == "empty":
        items = [x for x in items if x["status"] == "empty"]
    elif status == "ok":
        items = [x for x in items if x["status"] == "ok"]
    return st, items


def _shopping_list(conn) -> Tuple[Dict[str, bool], List[Dict[str, Any]]]:
    st = get_inventory_settings(conn)
    active = _active_kinds(st)
    if not active:
        return st, []
    ph = ",".join("?" for _ in active)
    rows = conn.execute(
        f"""
        SELECT f.id, f.manufacturer_id, f.name, m.name AS manufacturer_name,
               COALESCE(m.kind, 'food') AS kind,
               COALESCE(f.stock_h, 0) AS stock_h, f.min_stock_h,
               COALESCE(f.default_amount_h, ?) AS default_amount_h,
               f.inventory_updated_at
        FROM foods f
        JOIN manufacturers m ON m.id = f.manufacturer_id
        WHERE COALESCE(m.kind, 'food') IN ({ph})
          AND f.min_stock_h IS NOT NULL
          AND COALESCE(f.stock_h, 0) <= f.min_stock_h
        ORDER BY
          CASE WHEN COALESCE(f.stock_h, 0) <= 0 THEN 0 ELSE 1 END,
          COALESCE(f.stock_h, 0) ASC,
          (f.min_stock_h - COALESCE(f.stock_h, 0)) DESC,
          m.name COLLATE NOCASE, f.name COLLATE NOCASE
        """,
        (DEFAULT_AMOUNT_H, *active),
    ).fetchall()
    return st, [_serialize_item(r, st) for r in rows]


def _alerts_summary(conn) -> Dict[str, Any]:
    st, sl = _shopping_list(conn)
    empty_count = sum(1 for x in sl if x["current_stock"] <= 0)
    low_count = len(sl) - empty_count
    return {
        "active": bool(sl),
        "total_count": len(sl),
        "empty_count": empty_count,
        "low_count": low_count,
        "items": sl,
        "settings": st,
    }


def bootstrap_data() -> Dict[str, Any]:
    conn = _db()
    try:
        st, items = _list_items(conn, include_inactive=False)
        _, sl = _shopping_list(conn)
        empty_count = sum(1 for x in sl if x["current_stock"] <= 0)
        return {
            "settings": st,
            "items": items,
            "shopping_list": sl,
            "summary": {
                "active": bool(sl),
                "total_count": len(sl),
                "empty_count": empty_count,
                "low_count": len(sl) - empty_count,
            },
        }
    finally:
        conn.close()


# ======================= TRANSAKTIONALE FÜTTERUNGS-HOOKS =======================

def apply_feeding_deduction(c, *, food_id: int, kind: str, pet_count: int,
                            portion_per_pet: Optional[float], batch_id: str,
                            creator=None) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Bucht den Fütterungsverbrauch innerhalb einer laufenden Transaktion ab.
    Gibt (inventory_info, pending_alert_events) zurück."""
    if kind not in INVENTORY_KINDS or not is_category_enabled(c, kind):
        return {
            "tracked": False,
            "portion_per_pet_h": None,
            "requested_h": 0,
            "actual_deducted_h": 0,
            "row_deductions_h": [0] * pet_count,
            "old_stock_h": None,
            "new_stock_h": None,
            "capped": False,
        }, []

    food = _fetch_food_row(c, food_id)
    if not food:
        return {
            "tracked": False,
            "portion_per_pet_h": None,
            "requested_h": 0,
            "actual_deducted_h": 0,
            "row_deductions_h": [0] * pet_count,
            "old_stock_h": None,
            "new_stock_h": None,
            "capped": False,
        }, []

    portion_h = to_hundredths(portion_per_pet, allow_zero=False, field_name="Menge pro Tier") \
        if portion_per_pet is not None else int(food["default_amount_h"] or DEFAULT_AMOUNT_H)
    if portion_h <= 0:
        portion_h = DEFAULT_AMOUNT_H

    requested_h = portion_h * pet_count
    old_stock_h = max(0, int(food["stock_h"] or 0))
    new_stock_h = max(0, old_stock_h - requested_h)
    actual_deducted_h = old_stock_h - new_stock_h
    capped = actual_deducted_h < requested_h

    c.execute(
        "UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?",
        (new_stock_h, _now_iso(), food_id),
    )
    _log_movement(
        c,
        food_id=food_id,
        manufacturer_name=food["manufacturer_name"],
        food_name=food["name"],
        kind=food["kind"],
        movement_type="feeding",
        delta_requested_h=-requested_h,
        delta_actual_h=-actual_deducted_h,
        stock_before_h=old_stock_h,
        stock_after_h=new_stock_h,
        feeding_batch_id=batch_id,
        note=f"{pet_count} × {fmt_qty(portion_h)} Stk.",
        creator=creator,
    )

    events = []
    if should_notify_low_stock(old_stock_h, new_stock_h, food["min_stock_h"], True):
        item_name = f"{food['manufacturer_name']} – {food['name']}" if food["manufacturer_name"] else food["name"]
        events.append({
            "food_id": food_id,
            "item_name": item_name,
            "kind": food["kind"],
            "old_stock_h": old_stock_h,
            "new_stock_h": new_stock_h,
            "min_stock_h": int(food["min_stock_h"]),
        })

    return {
        "tracked": True,
        "portion_per_pet_h": portion_h,
        "requested_h": requested_h,
        "actual_deducted_h": actual_deducted_h,
        "row_deductions_h": distribute_hundredths(actual_deducted_h, pet_count),
        "old_stock_h": old_stock_h,
        "new_stock_h": new_stock_h,
        "capped": capped,
    }, events


def apply_feeding_update(c, *, batch_id: str, old_rows: list, new_food_id: int, new_kind: str,
                         new_pet_count: int, portion_per_pet: Optional[float],
                         creator=None) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Korrigiert den Bestand atomar beim Bearbeiten einer Fütterungsrunde:
    1) Alte tatsächliche Abbuchung (old_actual_deducted) dem alten Artikel zurückbuchen (nur wenn damals getrackt).
    2) Neue Anforderung vom (alten oder neuen) Artikel abbuchen (Hard Floor 0).
    3) Benachrichtigungsprüfung anhand des Netto-Bestands vor vs. nach der Transaktion je betroffenem Artikel."""
    old_tracked = any(int(r["inventory_tracked"] or 0) != 0 for r in old_rows)
    old_actual_h = sum(max(0, int(r["inventory_deducted_h"] or 0)) for r in old_rows)
    old_food_id = old_rows[0]["food_id"] if old_rows else None
    old_portion_h = None
    for r in old_rows:
        if r["portion_per_pet_h"] is not None:
            old_portion_h = int(r["portion_per_pet_h"])
            break

    # Vorher-Bestände vor der Transaktion merken (für exakte Netto-Trigger-Prüfung)
    pre_tx: Dict[int, Dict[str, Any]] = {}
    for fid in {old_food_id, new_food_id}:
        if fid is not None:
            row = _fetch_food_row(c, fid)
            if row:
                pre_tx[fid] = {
                    "stock_h": max(0, int(row["stock_h"] or 0)),
                    "min_stock_h": row["min_stock_h"],
                    "kind": row["kind"],
                    "manufacturer_name": row["manufacturer_name"],
                    "name": row["name"],
                }

    # Schritt 1: Frühere tatsächliche Abbuchung zurückbuchen (exakt old_actual_h!)
    if old_tracked and old_actual_h > 0 and old_food_id is not None and old_food_id in pre_tx:
        old_food = _fetch_food_row(c, old_food_id)
        if old_food:
            before_h = max(0, int(old_food["stock_h"] or 0))
            after_h = before_h + old_actual_h
            c.execute(
                "UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?",
                (after_h, _now_iso(), old_food_id),
            )
            _log_movement(
                c,
                food_id=old_food_id,
                manufacturer_name=old_food["manufacturer_name"],
                food_name=old_food["name"],
                kind=old_food["kind"],
                movement_type="feeding_revert",
                delta_requested_h=old_actual_h,
                delta_actual_h=old_actual_h,
                stock_before_h=before_h,
                stock_after_h=after_h,
                feeding_batch_id=batch_id,
                note="Bearbeitung (Rückbuchung)",
                creator=creator,
            )

    # Schritt 2: Neue Abbuchung prüfen
    cat_enabled = new_kind in INVENTORY_KINDS and is_category_enabled(c, new_kind)
    should_track_new = cat_enabled and (old_tracked or portion_per_pet is not None)

    if not should_track_new:
        return {
            "tracked": False,
            "portion_per_pet_h": None,
            "requested_h": 0,
            "actual_deducted_h": 0,
            "row_deductions_h": [0] * new_pet_count,
            "old_stock_h": None,
            "new_stock_h": None,
            "capped": False,
        }, []

    new_food = _fetch_food_row(c, new_food_id)
    if not new_food:
        return {
            "tracked": False,
            "portion_per_pet_h": None,
            "requested_h": 0,
            "actual_deducted_h": 0,
            "row_deductions_h": [0] * new_pet_count,
            "old_stock_h": None,
            "new_stock_h": None,
            "capped": False,
        }, []

    if portion_per_pet is not None:
        portion_h = to_hundredths(portion_per_pet, allow_zero=False, field_name="Menge pro Tier")
    elif old_portion_h and old_portion_h > 0 and old_food_id == new_food_id:
        portion_h = old_portion_h
    else:
        portion_h = int(new_food["default_amount_h"] or DEFAULT_AMOUNT_H)

    requested_h = portion_h * new_pet_count
    before_deduct_h = max(0, int(new_food["stock_h"] or 0))
    after_deduct_h = max(0, before_deduct_h - requested_h)
    actual_deducted_h = before_deduct_h - after_deduct_h
    capped = actual_deducted_h < requested_h

    c.execute(
        "UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?",
        (after_deduct_h, _now_iso(), new_food_id),
    )
    _log_movement(
        c,
        food_id=new_food_id,
        manufacturer_name=new_food["manufacturer_name"],
        food_name=new_food["name"],
        kind=new_food["kind"],
        movement_type="feeding",
        delta_requested_h=-requested_h,
        delta_actual_h=-actual_deducted_h,
        stock_before_h=before_deduct_h,
        stock_after_h=after_deduct_h,
        feeding_batch_id=batch_id,
        note=f"Bearbeitung: {new_pet_count} × {fmt_qty(portion_h)} Stk.",
        creator=creator,
    )

    # Schritt 3: Netto-Benachrichtigungsprüfung je betroffenem Artikel (nur bei Netto-Verringerung)
    events = []
    for fid, before_info in pre_tx.items():
        cur_row = _fetch_food_row(c, fid)
        if not cur_row:
            continue
        post_stock_h = max(0, int(cur_row["stock_h"] or 0))
        pre_stock_h = before_info["stock_h"]
        if post_stock_h < pre_stock_h:
            enabled = is_category_enabled(c, cur_row["kind"])
            if should_notify_low_stock(pre_stock_h, post_stock_h, cur_row["min_stock_h"], enabled):
                item_name = f"{cur_row['manufacturer_name']} – {cur_row['name']}" if cur_row["manufacturer_name"] else cur_row["name"]
                events.append({
                    "food_id": fid,
                    "item_name": item_name,
                    "kind": cur_row["kind"],
                    "old_stock_h": pre_stock_h,
                    "new_stock_h": post_stock_h,
                    "min_stock_h": int(cur_row["min_stock_h"]),
                })

    return {
        "tracked": True,
        "portion_per_pet_h": portion_h,
        "requested_h": requested_h,
        "actual_deducted_h": actual_deducted_h,
        "row_deductions_h": distribute_hundredths(actual_deducted_h, new_pet_count),
        "old_stock_h": before_deduct_h,
        "new_stock_h": after_deduct_h,
        "capped": capped,
    }, events


def apply_feeding_delete(c, *, batch_id: str, old_rows: list, creator=None) -> Dict[str, Any]:
    """Schreibt beim Löschen einer Fütterung exakt actual_deducted wieder gut (keine Low-Stock-Notification)."""
    old_tracked = any(int(r["inventory_tracked"] or 0) != 0 for r in old_rows)
    old_actual_h = sum(max(0, int(r["inventory_deducted_h"] or 0)) for r in old_rows)
    old_food_id = old_rows[0]["food_id"] if old_rows else None
    if not old_tracked or old_actual_h <= 0 or old_food_id is None:
        return {"reverted": False, "reverted_amount": 0}
    food = _fetch_food_row(c, old_food_id)
    if not food:
        return {"reverted": False, "reverted_amount": 0}
    before_h = max(0, int(food["stock_h"] or 0))
    after_h = before_h + old_actual_h
    c.execute(
        "UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?",
        (after_h, _now_iso(), old_food_id),
    )
    _log_movement(
        c,
        food_id=old_food_id,
        manufacturer_name=food["manufacturer_name"],
        food_name=food["name"],
        kind=food["kind"],
        movement_type="feeding_revert",
        delta_requested_h=old_actual_h,
        delta_actual_h=old_actual_h,
        stock_before_h=before_h,
        stock_after_h=after_h,
        feeding_batch_id=batch_id,
        note="Fütterung gelöscht",
        creator=creator,
    )
    return {
        "reverted": True,
        "food_id": old_food_id,
        "reverted_amount": from_hundredths(old_actual_h),
        "new_stock": from_hundredths(after_h),
    }


def notify_events(events: List[Dict[str, Any]], send=None) -> List[Dict[str, Any]]:
    """Sendet ausgelöste Mindestbestands-Benachrichtigungen über die bestehende Push-Pipeline."""
    alerts = []
    for ev in events:
        res = push_m.send_inventory_alert(
            item_name=ev["item_name"],
            current_stock_h=ev["new_stock_h"],
            min_stock_h=ev["min_stock_h"],
            kind=ev["kind"],
            food_id=ev["food_id"],
            send=send,
        )
        alerts.append(res)
    return alerts


def format_feeding_inventory_response(info: Dict[str, Any], alerts: List[Dict[str, Any]]) -> Dict[str, Any]:
    return {
        "tracked": bool(info.get("tracked")),
        "portion_per_pet": from_hundredths(info.get("portion_per_pet_h")),
        "requested_qty": from_hundredths(info.get("requested_h", 0)),
        "actual_deducted": from_hundredths(info.get("actual_deducted_h", 0)),
        "old_stock": from_hundredths(info.get("old_stock_h")),
        "new_stock": from_hundredths(info.get("new_stock_h")),
        "capped": bool(info.get("capped")),
        "alert": alerts[0] if alerts else None,
        "alerts": alerts,
    }


# ======================= PYDANTIC MODELLE =======================

class InventorySettingsIn(BaseModel):
    inventory_enabled_food: Optional[bool] = None
    inventory_enabled_snacks: Optional[bool] = None


class InventoryPatchIn(BaseModel):
    min_stock: Optional[float] = None
    default_amount_per_pet: Optional[float] = None
    target_stock: Optional[float] = None
    delta: Optional[float] = None
    note: Optional[str] = ""


class PurchaseLineIn(BaseModel):
    food_id: Optional[int] = None
    item_id: Optional[int] = None
    quantity: float


class PurchaseBatchIn(BaseModel):
    items: List[PurchaseLineIn]
    note: Optional[str] = ""


# ======================= API-ENDPUNKTE =======================

@router.get("/inventory/settings")
def api_get_inventory_settings():
    conn = _db()
    try:
        return get_inventory_settings(conn)
    finally:
        conn.close()


@router.put("/inventory/settings")
def api_put_inventory_settings(data: InventorySettingsIn):
    conn = _db()
    try:
        if data.inventory_enabled_food is not None:
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_enabled_food', ?)",
                ("1" if data.inventory_enabled_food else "0",),
            )
        if data.inventory_enabled_snacks is not None:
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_enabled_snacks', ?)",
                ("1" if data.inventory_enabled_snacks else "0",),
            )
        conn.commit()
        return get_inventory_settings(conn)
    finally:
        conn.close()


@router.get("/inventory")
def api_get_inventory(kind: Optional[str] = None, status: Optional[str] = None, include_inactive: bool = False):
    conn = _db()
    try:
        st, items = _list_items(conn, kind=kind, status=status, include_inactive=include_inactive)
        _, sl = _shopping_list(conn)
        empty_count = sum(1 for x in sl if x["current_stock"] <= 0)
        return {
            "settings": st,
            "items": items,
            "summary": {
                "total": len(items),
                "shopping_count": len(sl),
                "empty_count": empty_count,
                "low_count": len(sl) - empty_count,
            },
        }
    finally:
        conn.close()


@router.get("/inventory/shopping-list")
def api_get_shopping_list():
    conn = _db()
    try:
        _, sl = _shopping_list(conn)
        return sl
    finally:
        conn.close()


@router.get("/inventory/alerts/summary")
def api_get_alerts_summary():
    conn = _db()
    try:
        return _alerts_summary(conn)
    finally:
        conn.close()


@router.patch("/inventory/{food_id}")
def api_patch_inventory_item(food_id: int, data: InventoryPatchIn):
    fields = getattr(data, "model_fields_set", None)
    if fields is None:
        fields = data.__fields_set__

    if "target_stock" in fields and "delta" in fields and data.target_stock is not None and data.delta is not None:
        raise HTTPException(status_code=400, detail="Bitte entweder Zielbestand oder Korrektur-Delta angeben, nicht beides")

    conn = _db()
    events: List[Dict[str, Any]] = []
    capped = False
    try:
        c = conn.cursor()
        food = _fetch_food_row(c, food_id)
        if not food:
            raise HTTPException(status_code=404, detail="Artikel nicht gefunden")
        if food["kind"] not in INVENTORY_KINDS:
            raise HTTPException(status_code=400, detail="Bestandsverwaltung gilt nur für Futter und Snacks")

        updates: Dict[str, Any] = {}
        new_min_h = food["min_stock_h"]
        if "min_stock" in fields:
            if data.min_stock is None:
                new_min_h = None
            else:
                new_min_h = to_hundredths(data.min_stock, allow_zero=True, field_name="Mindestbestand")
            updates["min_stock_h"] = new_min_h

        if "default_amount_per_pet" in fields:
            if data.default_amount_per_pet is None:
                raise HTTPException(status_code=400, detail="Standardmenge muss größer als 0 sein")
            updates["default_amount_h"] = to_hundredths(
                data.default_amount_per_pet, allow_zero=False, field_name="Standardmenge"
            )

        old_stock_h = max(0, int(food["stock_h"] or 0))
        new_stock_h = old_stock_h
        stock_adjusted = False
        delta_req_h = 0

        if "target_stock" in fields and data.target_stock is not None:
            new_stock_h = to_hundredths(data.target_stock, allow_zero=True, field_name="Zielbestand")
            delta_req_h = new_stock_h - old_stock_h
            stock_adjusted = True
        elif "delta" in fields and data.delta is not None:
            delta_req_h = to_signed_hundredths(data.delta, field_name="Korrektur")
            raw_after = old_stock_h + delta_req_h
            new_stock_h = max(0, raw_after)
            capped = raw_after < 0
            stock_adjusted = True

        if stock_adjusted:
            updates["stock_h"] = new_stock_h
            updates["inventory_updated_at"] = _now_iso()
        elif updates:
            updates["inventory_updated_at"] = _now_iso()

        if updates:
            cols = ", ".join(f"{k} = ?" for k in updates)
            c.execute(f"UPDATE foods SET {cols} WHERE id = ?", (*updates.values(), food_id))

        if stock_adjusted:
            delta_actual_h = new_stock_h - old_stock_h
            _log_movement(
                c,
                food_id=food_id,
                manufacturer_name=food["manufacturer_name"],
                food_name=food["name"],
                kind=food["kind"],
                movement_type="manual_adjustment",
                delta_requested_h=delta_req_h,
                delta_actual_h=delta_actual_h,
                stock_before_h=old_stock_h,
                stock_after_h=new_stock_h,
                note=(data.note or "").strip() or "Manuelle Korrektur",
            )
            if new_stock_h < old_stock_h:
                enabled = is_category_enabled(c, food["kind"])
                if should_notify_low_stock(old_stock_h, new_stock_h, new_min_h, enabled):
                    item_name = f"{food['manufacturer_name']} – {food['name']}" if food["manufacturer_name"] else food["name"]
                    events.append({
                        "food_id": food_id,
                        "item_name": item_name,
                        "kind": food["kind"],
                        "old_stock_h": old_stock_h,
                        "new_stock_h": new_stock_h,
                        "min_stock_h": int(new_min_h),
                    })

        conn.commit()
        st = get_inventory_settings(conn)
        updated_row = _fetch_food_row(c, food_id)
        item = _serialize_item(updated_row, st)
    finally:
        conn.close()

    alerts = notify_events(events) if events else []
    return {
        "status": "ok",
        "item": item,
        "capped": capped,
        "alert": alerts[0] if alerts else None,
    }


@router.post("/inventory/purchases")
def api_post_purchases(data: PurchaseBatchIn):
    if not data.items:
        raise HTTPException(status_code=400, detail="Mindestens einen Artikel für den Einkauf angeben")

    # Vorab validieren und gleiche Artikel in einer Batch zusammenfassen
    merged: Dict[int, int] = {}
    order: List[int] = []
    for line in data.items:
        fid = line.food_id if line.food_id is not None else line.item_id
        if fid is None or fid <= 0:
            raise HTTPException(status_code=400, detail="Ungültige Artikel-ID")
        qty_h = to_hundredths(line.quantity, allow_zero=False, field_name="Einkaufsmenge")
        if fid not in merged:
            merged[fid] = 0
            order.append(fid)
        merged[fid] += qty_h

    note = (data.note or "").strip() or "Einkauf"
    conn = _db()
    try:
        c = conn.cursor()
        st = get_inventory_settings(conn)
        updated = []
        now = _now_iso()
        # Alle Artikel vor Änderungen prüfen (atomare Transaktion)
        foods = {}
        for fid in order:
            row = _fetch_food_row(c, fid)
            if not row:
                raise HTTPException(status_code=404, detail=f"Artikel {fid} nicht gefunden")
            kind = row["kind"]
            if kind not in INVENTORY_KINDS:
                raise HTTPException(status_code=400, detail="Einkauf ist nur für Futter und Snacks möglich")
            if not is_category_enabled(c, kind):
                raise HTTPException(status_code=400, detail=f"Bestandsverwaltung für {'Futter' if kind == 'food' else 'Snacks'} ist deaktiviert")
            foods[fid] = row

        for fid in order:
            row = foods[fid]
            qty_h = merged[fid]
            before_h = max(0, int(row["stock_h"] or 0))
            after_h = before_h + qty_h
            c.execute(
                "UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?",
                (after_h, now, fid),
            )
            _log_movement(
                c,
                food_id=fid,
                manufacturer_name=row["manufacturer_name"],
                food_name=row["name"],
                kind=row["kind"],
                movement_type="purchase",
                delta_requested_h=qty_h,
                delta_actual_h=qty_h,
                stock_before_h=before_h,
                stock_after_h=after_h,
                note=note,
            )
            updated.append(_serialize_item(_fetch_food_row(c, fid), st))

        conn.commit()
        return {"status": "ok", "count": len(updated), "updated": updated}
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.get("/inventory/{food_id}/movements")
def api_get_movements(food_id: int, limit: int = 50):
    lim = max(1, min(int(limit), 500))
    conn = _db()
    try:
        rows = conn.execute(
            """
            SELECT id, food_id, manufacturer_name, food_name, kind, movement_type,
                   delta_requested_h, delta_actual_h, stock_before_h, stock_after_h,
                   feeding_batch_id, note, created_at, created_by_name
            FROM inventory_movements
            WHERE food_id = ?
            ORDER BY created_at DESC, id DESC
            LIMIT ?
            """,
            (food_id, lim),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "food_id": r["food_id"],
                "manufacturer_name": r["manufacturer_name"],
                "food_name": r["food_name"],
                "kind": r["kind"],
                "movement_type": r["movement_type"],
                "delta_requested": from_hundredths(r["delta_requested_h"]),
                "delta_actual": from_hundredths(r["delta_actual_h"]),
                "stock_before": from_hundredths(r["stock_before_h"]),
                "stock_after": from_hundredths(r["stock_after_h"]),
                "feeding_batch_id": r["feeding_batch_id"],
                "note": r["note"] or "",
                "created_at": r["created_at"],
                "created_by_name": r["created_by_name"] or "",
            }
            for r in rows
        ]
    finally:
        conn.close()
