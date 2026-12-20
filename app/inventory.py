"""
inventory.py – Bestandsverwaltung für Futter und Snacks (Stückzahl in Hundertsteln für exakte Dezimalarithmetik).

Ablage: app/inventory.py
Wird in app/main.py eingebunden (migrate_inventory() vor migrate_sync(), router einbinden).

Einheit:
  Immer einzelne Futterpäckchen (Stk.). Alle Mengen werden intern als skalierte Ganzzahl (× 100,
  z. B. 0,25 -> 25, 0,5 -> 50, 0,75 -> 75, 1 -> 100) gespeichert und berechnet, sodass keinerlei
  Gleitkomma-Rundungsfehler auftreten.

Standardmenge-Vererbung (3 Stufen):
  1. Sorte (foods.default_amount_h, NULL = erbt Hersteller)
  2. Hersteller (manufacturers.default_amount_h, NULL = erbt Global)
  3. Globaler Standard (settings['inventory_default_amount_h'], Default 100 = 1 Stk.)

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


def distribute_weighted_hundredths(actual_h: int, weights: List[int]) -> List[int]:
    """Verteilt actual_h exakt proportional auf gewichtete Tier-Anforderungen (SUM == actual_h)."""
    n = len(weights)
    if n == 0:
        return []
    total_req = sum(max(0, int(w)) for w in weights)
    if actual_h <= 0 or total_req <= 0:
        return [0] * n
    if actual_h >= total_req:
        return [max(0, int(w)) for w in weights]
    out = [(int(actual_h) * max(0, int(w))) // total_req for w in weights]
    rem = int(actual_h) - sum(out)
    for i in range(n):
        if rem <= 0:
            break
        if out[i] < weights[i]:
            out[i] += 1
            rem -= 1
    return out


def resolve_default_amount_h(food_def_h: Optional[int], man_def_h: Optional[int],
                             global_def_h: Optional[int]) -> Tuple[int, str]:
    """Löst die 3-stufige Vererbung Sorte -> Hersteller -> Global auf."""
    if food_def_h is not None and int(food_def_h) > 0:
        return int(food_def_h), "food"
    if man_def_h is not None and int(man_def_h) > 0:
        return int(man_def_h), "manufacturer"
    g = int(global_def_h) if (global_def_h is not None and int(global_def_h) > 0) else DEFAULT_AMOUNT_H
    return g, "global"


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


def _ensure_foods_default_amount_nullable(conn) -> bool:
    """Entfernt ein altes NOT NULL auf foods.default_amount_h (aus v0.8.0-beta), damit Vererbung (NULL) funktioniert."""
    c = conn.cursor()
    info = c.execute("PRAGMA table_info(foods)").fetchall()
    col = next((r for r in info if r["name"] == "default_amount_h"), None)
    if not col or not int(col["notnull"] or 0):
        return False

    indexes = [
        r["sql"]
        for r in c.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'foods' AND sql IS NOT NULL"
        ).fetchall()
    ]
    triggers = [
        r["sql"]
        for r in c.execute(
            "SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'foods' AND sql IS NOT NULL"
        ).fetchall()
    ]

    col_defs: List[str] = []
    col_names: List[str] = []
    for r in info:
        name = r["name"]
        col_names.append(name)
        if name == "id" and int(r["pk"] or 0) == 1:
            col_defs.append("id INTEGER PRIMARY KEY AUTOINCREMENT")
        elif name == "default_amount_h":
            col_defs.append("default_amount_h INTEGER")
        else:
            ctype = (r["type"] or "").strip()
            parts = [f'"{name}"']
            if ctype:
                parts.append(ctype)
            if int(r["notnull"] or 0):
                parts.append("NOT NULL")
            if r["dflt_value"] is not None:
                parts.append(f"DEFAULT {r['dflt_value']}")
            col_defs.append(" ".join(parts))

    col_defs.append("FOREIGN KEY (manufacturer_id) REFERENCES manufacturers (id) ON DELETE CASCADE")
    col_defs.append("UNIQUE(manufacturer_id, name)")
    cols_csv = ", ".join(f'"{n}"' for n in col_names)

    has_sync_ctx = bool(
        c.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'sync_ctx'").fetchone()
    )
    prev_fk = int(c.execute("PRAGMA foreign_keys").fetchone()[0])
    conn.commit()
    if prev_fk:
        conn.execute("PRAGMA foreign_keys = OFF")
    try:
        c.execute("BEGIN IMMEDIATE")
        if has_sync_ctx:
            c.execute("UPDATE sync_ctx SET active = 1")
        c.execute("DROP TABLE IF EXISTS foods__mig")
        c.execute(f"CREATE TABLE foods__mig ({', '.join(col_defs)})")
        c.execute(f"INSERT INTO foods__mig ({cols_csv}) SELECT {cols_csv} FROM foods")
        c.execute("DROP TABLE foods")
        c.execute("ALTER TABLE foods__mig RENAME TO foods")
        for sql in indexes:
            c.execute(sql)
        for sql in triggers:
            c.execute(sql)
        if has_sync_ctx:
            c.execute("UPDATE sync_ctx SET active = 0")
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        if prev_fk:
            conn.execute("PRAGMA foreign_keys = ON")
    return True


def migrate_inventory():
    """Legt Bestands-Spalten, Vererbungsfelder, Bewegungstabelle und Standard-Einstellungen idempotent an."""
    conn = _db()
    c = conn.cursor()
    # Hersteller: optionale Hersteller-Standardmenge (NULL = erbt globalen Standard)
    _add_col(c, "manufacturers", "default_amount_h", "INTEGER")

    # Stammdaten-Artikel (foods): Bestand, Mindestbestand, optionale Sorten-Standardmenge (NULL = erbt Hersteller)
    _add_col(c, "foods", "stock_h", "INTEGER NOT NULL DEFAULT 0")
    _add_col(c, "foods", "min_stock_h", "INTEGER")
    _add_col(c, "foods", "default_amount_h", "INTEGER")
    _add_col(c, "foods", "inventory_updated_at", "TEXT")
    c.execute("UPDATE foods SET stock_h = 0 WHERE stock_h IS NULL OR stock_h < 0")
    _ensure_foods_default_amount_nullable(conn)

    # Fütterungseinträge (feedings): verwendete Portion je Tier, angeforderte & tatsächlich abgebuchte Menge, Tracking-Flag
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

    # Globale Kategorie-Schalter (Default: AUS / '0') und getrennte globale Standardmengen (Default: 100 = 1 Stk.)
    c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('inventory_enabled_food', '0')")
    c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('inventory_enabled_snacks', '0')")
    c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('inventory_default_amount_h', ?)", (str(DEFAULT_AMOUNT_H),))
    legacy_row = c.execute("SELECT value FROM settings WHERE key = 'inventory_default_amount_h'").fetchone()
    legacy_val = legacy_row["value"] if legacy_row and str(legacy_row["value"]).isdigit() and int(legacy_row["value"]) > 0 else str(DEFAULT_AMOUNT_H)
    c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('inventory_default_amount_food_h', ?)", (legacy_val,))
    c.execute("INSERT OR IGNORE INTO settings (key, value) VALUES ('inventory_default_amount_snacks_h', ?)", (legacy_val,))
    conn.commit()
    conn.close()


# ======================= EINSTELLUNGEN & HELFER =======================

def parse_bool_setting(val: Any) -> bool:
    if isinstance(val, bool):
        return val
    return str(val or "").strip().lower() in ("1", "true", "yes", "on")


def _parse_pos_int(val: Any, fallback: int = DEFAULT_AMOUNT_H) -> int:
    try:
        v = int(val)
        return v if v > 0 else fallback
    except (TypeError, ValueError):
        return fallback


def get_global_default_amounts_h(conn) -> Dict[str, int]:
    rows = conn.execute(
        "SELECT key, value FROM settings WHERE key IN ('inventory_default_amount_h', 'inventory_default_amount_food_h', 'inventory_default_amount_snacks_h')"
    ).fetchall()
    m = {r["key"]: r["value"] for r in rows}
    legacy = _parse_pos_int(m.get("inventory_default_amount_h"), DEFAULT_AMOUNT_H)
    return {
        "food": _parse_pos_int(m.get("inventory_default_amount_food_h"), legacy),
        "snack": _parse_pos_int(m.get("inventory_default_amount_snacks_h"), legacy),
    }


def get_global_default_amount_h(conn, kind: str = "food") -> int:
    g = get_global_default_amounts_h(conn)
    return g["snack"] if kind == "snack" else g["food"]


def get_inventory_settings(conn) -> Dict[str, Any]:
    rows = conn.execute(
        "SELECT key, value FROM settings WHERE key IN ('inventory_enabled_food', 'inventory_enabled_snacks', 'inventory_default_amount_h', 'inventory_default_amount_food_h', 'inventory_default_amount_snacks_h')"
    ).fetchall()
    m = {r["key"]: r["value"] for r in rows}
    legacy = _parse_pos_int(m.get("inventory_default_amount_h"), DEFAULT_AMOUNT_H)
    food_h = _parse_pos_int(m.get("inventory_default_amount_food_h"), legacy)
    snacks_h = _parse_pos_int(m.get("inventory_default_amount_snacks_h"), legacy)
    return {
        "inventory_enabled_food": parse_bool_setting(m.get("inventory_enabled_food", "0")),
        "inventory_enabled_snacks": parse_bool_setting(m.get("inventory_enabled_snacks", "0")),
        "default_amount_food": from_hundredths(food_h),
        "default_amount_snacks": from_hundredths(snacks_h),
        "default_amount_per_pet": from_hundredths(food_h),
    }


def is_category_enabled(conn, kind: str) -> bool:
    if kind not in INVENTORY_KINDS:
        return False
    st = get_inventory_settings(conn)
    return st["inventory_enabled_food"] if kind == "food" else st["inventory_enabled_snacks"]


def _active_kinds(st: Dict[str, Any]) -> List[str]:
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


def _serialize_manufacturer(row, global_defaults: Dict[str, int]) -> Dict[str, Any]:
    kind = row["kind"] or "food"
    g_h = global_defaults.get("snack" if kind == "snack" else "food", DEFAULT_AMOUNT_H)
    man_def_h = row["default_amount_h"]
    if man_def_h is not None and int(man_def_h) <= 0:
        man_def_h = None
    eff_h, src = resolve_default_amount_h(None, man_def_h, g_h)
    return {
        "id": row["id"],
        "name": row["name"],
        "kind": kind,
        "explicit_default_amount_per_pet": from_hundredths(man_def_h),
        "default_amount_per_pet": from_hundredths(eff_h),
        "default_amount_source": src,
    }


def _serialize_item(row, settings: Dict[str, Any], global_defaults: Dict[str, int]) -> Dict[str, Any]:
    kind = row["kind"] or "food"
    g_h = global_defaults.get("snack" if kind == "snack" else "food", DEFAULT_AMOUNT_H)
    stock_h = max(0, int(row["stock_h"] or 0))
    min_h = None if row["min_stock_h"] is None else max(0, int(row["min_stock_h"]))
    food_def_h = row["default_amount_h"]
    if food_def_h is not None and int(food_def_h) <= 0:
        food_def_h = None
    man_def_h = row["man_default_amount_h"]
    if man_def_h is not None and int(man_def_h) <= 0:
        man_def_h = None
    eff_h, src = resolve_default_amount_h(food_def_h, man_def_h, g_h)
    man_eff_h, _ = resolve_default_amount_h(None, man_def_h, g_h)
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
        "default_amount_per_pet": from_hundredths(eff_h),
        "explicit_default_amount_per_pet": from_hundredths(food_def_h),
        "default_amount_source": src,
        "manufacturer_default_amount": from_hundredths(man_def_h),
        "manufacturer_effective_default": from_hundredths(man_eff_h),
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
               f.default_amount_h, m.default_amount_h AS man_default_amount_h,
               f.inventory_updated_at
        FROM foods f
        JOIN manufacturers m ON m.id = f.manufacturer_id
        WHERE f.id = ?
        """,
        (food_id,),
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


def _list_manufacturers(conn, *, kind: Optional[str] = None, include_inactive: bool = False) -> List[Dict[str, Any]]:
    st = get_inventory_settings(conn)
    global_defs = get_global_default_amounts_h(conn)
    active = _active_kinds(st)
    if not include_inactive and not active:
        return []
    allowed = list(INVENTORY_KINDS) if include_inactive else active
    if kind in INVENTORY_KINDS:
        allowed = [k for k in allowed if k == kind]
    if not allowed:
        return []
    ph = ",".join("?" for _ in allowed)
    rows = conn.execute(
        f"""
        SELECT id, name, COALESCE(kind, 'food') AS kind, default_amount_h
        FROM manufacturers
        WHERE COALESCE(kind, 'food') IN ({ph})
        ORDER BY name COLLATE NOCASE
        """,
        tuple(allowed),
    ).fetchall()
    return [_serialize_manufacturer(r, global_defs) for r in rows]


def _list_items(conn, *, kind: Optional[str] = None, status: Optional[str] = None,
                include_inactive: bool = False) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    st = get_inventory_settings(conn)
    global_defs = get_global_default_amounts_h(conn)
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
               f.default_amount_h, m.default_amount_h AS man_default_amount_h,
               f.inventory_updated_at
        FROM foods f
        JOIN manufacturers m ON m.id = f.manufacturer_id
        WHERE COALESCE(m.kind, 'food') IN ({ph})
        ORDER BY m.name COLLATE NOCASE, f.name COLLATE NOCASE
        """,
        tuple(allowed),
    ).fetchall()
    items = [_serialize_item(r, st, global_defs) for r in rows]
    if status == "low":
        items = [x for x in items if x["status"] in ("low", "empty")]
    elif status == "empty":
        items = [x for x in items if x["status"] == "empty"]
    elif status == "ok":
        items = [x for x in items if x["status"] == "ok"]
    return st, items


def _shopping_list(conn) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    st = get_inventory_settings(conn)
    global_defs = get_global_default_amounts_h(conn)
    active = _active_kinds(st)
    if not active:
        return st, []
    ph = ",".join("?" for _ in active)
    rows = conn.execute(
        f"""
        SELECT f.id, f.manufacturer_id, f.name, m.name AS manufacturer_name,
               COALESCE(m.kind, 'food') AS kind,
               COALESCE(f.stock_h, 0) AS stock_h, f.min_stock_h,
               f.default_amount_h, m.default_amount_h AS man_default_amount_h,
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
        tuple(active),
    ).fetchall()
    return st, [_serialize_item(r, st, global_defs) for r in rows]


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
        mans = _list_manufacturers(conn, include_inactive=False)
        _, sl = _shopping_list(conn)
        empty_count = sum(1 for x in sl if x["current_stock"] <= 0)
        return {
            "settings": st,
            "manufacturers": mans,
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

def _format_feeding_note(cat_names: List[str], row_portions_h: Dict[str, int], prefix: str = "") -> str:
    vals = [row_portions_h[n] for n in cat_names]
    if vals and len(set(vals)) == 1:
        body = f"{len(vals)} × {fmt_qty(vals[0])} Stk."
    else:
        body = ", ".join(f"{n}: {fmt_qty(row_portions_h[n])}" for n in cat_names) + " Stk."
    return f"{prefix}{body}"


def _resolve_cat_portions_h(cat_names: List[str], *, default_h: int,
                            portion_per_pet: Optional[float],
                            cat_portions: Optional[Dict[str, Optional[float]]],
                            fallback_per_cat: Optional[Dict[str, int]] = None) -> Dict[str, int]:
    """Berechnet die exakte Portion (in Hundertsteln) je ausgewähltem Tier."""
    out: Dict[str, int] = {}
    uniform_h = to_hundredths(portion_per_pet, allow_zero=False, field_name="Menge pro Tier") \
        if portion_per_pet is not None else None
    for name in cat_names:
        if cat_portions is not None and name in cat_portions and cat_portions[name] is not None and str(cat_portions[name]).strip() != "":
            out[name] = to_hundredths(cat_portions[name], allow_zero=False, field_name=f"Menge für {name}")
        elif uniform_h is not None:
            out[name] = uniform_h
        elif cat_portions is not None:
            # Explizit leer gelassenes Tierfeld -> effektiver Standard
            out[name] = default_h
        elif fallback_per_cat and name in fallback_per_cat and fallback_per_cat[name] > 0:
            out[name] = fallback_per_cat[name]
        else:
            out[name] = default_h
    return out


def apply_feeding_deduction(c, *, food_id: int, kind: str, cat_names: List[str],
                            portion_per_pet: Optional[float],
                            cat_portions: Optional[Dict[str, Optional[float]]],
                            batch_id: str, creator=None) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Bucht den Fütterungsverbrauch (mit individuellen Mengen je Tier) innerhalb einer Transaktion ab."""
    pet_count = len(cat_names)
    if kind not in INVENTORY_KINDS or not is_category_enabled(c, kind):
        return {
            "tracked": False,
            "portion_per_pet_h": None,
            "row_portions_h": {},
            "requested_h": 0,
            "actual_deducted_h": 0,
            "row_deductions_h": {n: 0 for n in cat_names},
            "old_stock_h": None,
            "new_stock_h": None,
            "capped": False,
        }, []

    food = _fetch_food_row(c, food_id)
    if not food:
        return {
            "tracked": False,
            "portion_per_pet_h": None,
            "row_portions_h": {},
            "requested_h": 0,
            "actual_deducted_h": 0,
            "row_deductions_h": {n: 0 for n in cat_names},
            "old_stock_h": None,
            "new_stock_h": None,
            "capped": False,
        }, []

    global_def_h = get_global_default_amount_h(c, food["kind"])
    eff_default_h, _ = resolve_default_amount_h(food["default_amount_h"], food["man_default_amount_h"], global_def_h)
    row_portions_h = _resolve_cat_portions_h(
        cat_names, default_h=eff_default_h, portion_per_pet=portion_per_pet, cat_portions=cat_portions
    )
    weights = [row_portions_h[n] for n in cat_names]
    requested_h = sum(weights)
    old_stock_h = max(0, int(food["stock_h"] or 0))
    new_stock_h = max(0, old_stock_h - requested_h)
    actual_deducted_h = old_stock_h - new_stock_h
    capped = actual_deducted_h < requested_h
    ded_list = distribute_weighted_hundredths(actual_deducted_h, weights)
    row_deductions_h = {cat_names[i]: ded_list[i] for i in range(pet_count)}
    uniq_vals = set(weights)
    uniform_portion_h = next(iter(uniq_vals)) if len(uniq_vals) == 1 else None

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
        note=_format_feeding_note(cat_names, row_portions_h),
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
        "portion_per_pet_h": uniform_portion_h,
        "row_portions_h": row_portions_h,
        "requested_h": requested_h,
        "actual_deducted_h": actual_deducted_h,
        "row_deductions_h": row_deductions_h,
        "old_stock_h": old_stock_h,
        "new_stock_h": new_stock_h,
        "capped": capped,
    }, events


def apply_feeding_update(c, *, batch_id: str, old_rows: list, new_food_id: int, new_kind: str,
                         cat_names: List[str], portion_per_pet: Optional[float],
                         cat_portions: Optional[Dict[str, Optional[float]]],
                         creator=None) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """Korrigiert den Bestand atomar beim Bearbeiten einer Fütterungsrunde (inkl. individueller Tiermengen)."""
    old_tracked = any(int(r["inventory_tracked"] or 0) != 0 for r in old_rows)
    old_actual_h = sum(max(0, int(r["inventory_deducted_h"] or 0)) for r in old_rows)
    old_food_id = old_rows[0]["food_id"] if old_rows else None
    old_per_cat: Dict[str, int] = {}
    for r in old_rows:
        if r["portion_per_pet_h"] is not None and int(r["portion_per_pet_h"]) > 0:
            old_per_cat[r["cat_name"]] = int(r["portion_per_pet_h"])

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

    cat_enabled = new_kind in INVENTORY_KINDS and is_category_enabled(c, new_kind)
    has_explicit = (portion_per_pet is not None) or (cat_portions is not None)
    should_track_new = cat_enabled and (old_tracked or has_explicit)

    if not should_track_new:
        return {
            "tracked": False,
            "portion_per_pet_h": None,
            "row_portions_h": {},
            "requested_h": 0,
            "actual_deducted_h": 0,
            "row_deductions_h": {n: 0 for n in cat_names},
            "old_stock_h": None,
            "new_stock_h": None,
            "capped": False,
        }, []

    new_food = _fetch_food_row(c, new_food_id)
    if not new_food:
        return {
            "tracked": False,
            "portion_per_pet_h": None,
            "row_portions_h": {},
            "requested_h": 0,
            "actual_deducted_h": 0,
            "row_deductions_h": {n: 0 for n in cat_names},
            "old_stock_h": None,
            "new_stock_h": None,
            "capped": False,
        }, []

    global_def_h = get_global_default_amount_h(c, new_food["kind"])
    eff_default_h, _ = resolve_default_amount_h(new_food["default_amount_h"], new_food["man_default_amount_h"], global_def_h)
    fallback_map = old_per_cat if old_food_id == new_food_id else None
    row_portions_h = _resolve_cat_portions_h(
        cat_names, default_h=eff_default_h, portion_per_pet=portion_per_pet,
        cat_portions=cat_portions, fallback_per_cat=fallback_map,
    )
    weights = [row_portions_h[n] for n in cat_names]
    requested_h = sum(weights)
    before_deduct_h = max(0, int(new_food["stock_h"] or 0))
    after_deduct_h = max(0, before_deduct_h - requested_h)
    actual_deducted_h = before_deduct_h - after_deduct_h
    capped = actual_deducted_h < requested_h
    ded_list = distribute_weighted_hundredths(actual_deducted_h, weights)
    row_deductions_h = {cat_names[i]: ded_list[i] for i in range(len(cat_names))}
    uniq_vals = set(weights)
    uniform_portion_h = next(iter(uniq_vals)) if len(uniq_vals) == 1 else None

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
        note=_format_feeding_note(cat_names, row_portions_h, prefix="Bearbeitung: "),
        creator=creator,
    )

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
        "portion_per_pet_h": uniform_portion_h,
        "row_portions_h": row_portions_h,
        "requested_h": requested_h,
        "actual_deducted_h": actual_deducted_h,
        "row_deductions_h": row_deductions_h,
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
    rp = info.get("row_portions_h") or {}
    return {
        "tracked": bool(info.get("tracked")),
        "portion_per_pet": from_hundredths(info.get("portion_per_pet_h")),
        "cat_portions": {k: from_hundredths(v) for k, v in rp.items()},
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
    default_amount_food: Optional[float] = None
    default_amount_snacks: Optional[float] = None
    default_amount_per_pet: Optional[float] = None


class ManufacturerInventoryPatchIn(BaseModel):
    default_amount_per_pet: Optional[float] = None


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
    fields = getattr(data, "model_fields_set", None)
    if fields is None:
        fields = data.__fields_set__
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
        if "default_amount_per_pet" in fields:
            if data.default_amount_per_pet is None:
                raise HTTPException(status_code=400, detail="Globale Standardmenge muss größer als 0 sein")
            h = to_hundredths(data.default_amount_per_pet, allow_zero=False, field_name="Globale Standardmenge")
            conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_h', ?)", (str(h),))
            if "default_amount_food" not in fields:
                conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_food_h', ?)", (str(h),))
            if "default_amount_snacks" not in fields:
                conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_snacks_h', ?)", (str(h),))
        if "default_amount_food" in fields:
            if data.default_amount_food is None:
                raise HTTPException(status_code=400, detail="Globale Standardmenge (Futter) muss größer als 0 sein")
            h = to_hundredths(data.default_amount_food, allow_zero=False, field_name="Globale Standardmenge (Futter)")
            conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_food_h', ?)", (str(h),))
            conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_h', ?)", (str(h),))
        if "default_amount_snacks" in fields:
            if data.default_amount_snacks is None:
                raise HTTPException(status_code=400, detail="Globale Standardmenge (Snacks) muss größer als 0 sein")
            h = to_hundredths(data.default_amount_snacks, allow_zero=False, field_name="Globale Standardmenge (Snacks)")
            conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_snacks_h', ?)", (str(h),))
        conn.commit()
        return get_inventory_settings(conn)
    finally:
        conn.close()


@router.get("/inventory")
def api_get_inventory(kind: Optional[str] = None, status: Optional[str] = None, include_inactive: bool = False):
    conn = _db()
    try:
        st, items = _list_items(conn, kind=kind, status=status, include_inactive=include_inactive)
        mans = _list_manufacturers(conn, kind=kind, include_inactive=include_inactive)
        _, sl = _shopping_list(conn)
        empty_count = sum(1 for x in sl if x["current_stock"] <= 0)
        return {
            "settings": st,
            "manufacturers": mans,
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


@router.patch("/inventory/manufacturers/{man_id}")
@router.put("/inventory/manufacturers/{man_id}")
def api_patch_inventory_manufacturer(man_id: int, data: ManufacturerInventoryPatchIn):
    fields = getattr(data, "model_fields_set", None)
    if fields is None:
        fields = data.__fields_set__
    conn = _db()
    try:
        row = conn.execute("SELECT id, name, COALESCE(kind, 'food') AS kind, default_amount_h FROM manufacturers WHERE id = ?", (man_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Hersteller nicht gefunden")
        if row["kind"] not in INVENTORY_KINDS:
            raise HTTPException(status_code=400, detail="Bestandsverwaltung gilt nur für Futter und Snacks")
        if "default_amount_per_pet" in fields:
            val_h = None if data.default_amount_per_pet is None else to_hundredths(
                data.default_amount_per_pet, allow_zero=False, field_name="Standardmenge"
            )
            conn.execute("UPDATE manufacturers SET default_amount_h = ? WHERE id = ?", (val_h, man_id))
            conn.commit()
        updated = conn.execute("SELECT id, name, COALESCE(kind, 'food') AS kind, default_amount_h FROM manufacturers WHERE id = ?", (man_id,)).fetchone()
        return {"status": "ok", "manufacturer": _serialize_manufacturer(updated, get_global_default_amounts_h(conn))}
    finally:
        conn.close()


@router.patch("/inventory/{food_id}")
@router.put("/inventory/{food_id}")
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
                updates["default_amount_h"] = None
            else:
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
        global_defs = get_global_default_amounts_h(conn)
        updated_row = _fetch_food_row(c, food_id)
        item = _serialize_item(updated_row, st, global_defs)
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
        global_defs = get_global_default_amounts_h(conn)
        updated = []
        now = _now_iso()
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
            updated.append(_serialize_item(_fetch_food_row(c, fid), st, global_defs))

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
