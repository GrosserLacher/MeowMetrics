"""
analytics_behavior.py – Verhaltens- & Akzeptanz-Analytics (Block 2) für MeowMetrics.

Reine Berechnungslogik (ohne FastAPI-Abhängigkeit) für alle 6 Module:
  1. Tageszeit- & Wochentags-Heatmap (7 Wochentage × 4 Zeitblöcke)
  2. Ermüdungseffekt / Abwechslungs-Score (Streak-Verlauf je Tier & Art)
  3. Gruppen-Harmonie-Score (Mehrtier-Verträglichkeit je Mahlzeiten-Batch)
  4. Hersteller- & Marken-Benchmark (Ø, Streuung, Verweigerung, 12h-Spucken)
  5. Geschmacks-Trend (↑ / → / ↓ Periodenvergleich)
  6. Rotations-Compliance / Abwechslungs-Index (HHI, Katalog-Abdeckung, überfällige Sorten)

Alle Bewertungen werden relativ zur aktuell konfigurierten Skala (2–7 Stufen) normiert.
"""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import math
import sqlite3
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

VALID_KINDS = ("food", "snack", "drink", "all")
BASE_KINDS = ("food", "snack", "drink")
UNKNOWN_CATS = ("Unbekannt", "Unknown")

HEATMAP_SLOTS = (
    ("night", "00–05", 0, 5),
    ("morning", "06–11", 6, 11),
    ("afternoon", "12–17", 12, 17),
    ("evening", "18–23", 18, 23),
)

MIN_SAMPLE_HEATMAP = 3
MIN_SAMPLE_FATIGUE = 3
MIN_SAMPLE_TREND = 3
MIN_SAMPLE_BRAND_CONSISTENCY = 3
TREND_TOLERANCE_NORM = 0.075  # entspricht 0,15 Punkten auf einer 3-stufigen Skala

HARMONY_WEIGHTS = {
    "avg": 0.55,
    "min": 0.30,
    "spread": 0.15,
    "refusal_penalty": 0.35,
}


def _clamp(val: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, val))


def _resolve_tz(tz_param: Optional[str]):
    """Löst eine IANA-Zeitzone (z. B. Europe/Berlin) oder einen Minuten-Offset (z. B. 60, -120) auf."""
    if tz_param is None:
        return None
    raw = str(tz_param).strip()
    if not raw:
        return None
    try:
        offset_min = int(raw)
    except ValueError:
        try:
            return ZoneInfo(raw)
        except ZoneInfoNotFoundError as exc:
            raise ValueError(f"Ungültige Zeitzone: {raw}") from exc
    if not -720 <= offset_min <= 840:
        raise ValueError("Zeitzonen-Offset außerhalb des gültigen Bereichs (-720..840)")
    return timezone(timedelta(minutes=offset_min))


def _now_local(tzinfo, now_override: Optional[datetime] = None) -> datetime:
    if now_override is not None:
        if now_override.tzinfo is not None:
            target = tzinfo or datetime.now().astimezone().tzinfo
            return now_override.astimezone(target).replace(tzinfo=None)
        return now_override
    if tzinfo is not None:
        return datetime.now(tzinfo).replace(tzinfo=None)
    return datetime.now()


def _generated_at_iso(tzinfo, now_override: Optional[datetime] = None) -> str:
    if now_override is not None:
        if now_override.tzinfo is not None:
            return now_override.isoformat(timespec="seconds")
        target = tzinfo or datetime.now().astimezone().tzinfo
        return now_override.replace(tzinfo=target).isoformat(timespec="seconds")
    if tzinfo is not None:
        return datetime.now(tzinfo).isoformat(timespec="seconds")
    return datetime.now().astimezone().isoformat(timespec="seconds")


def _parse_timestamp(ts_str: Optional[str], tzinfo) -> Optional[datetime]:
    """Parst gespeicherte Zeitstempel in lokale Wandzeit (naiv). Offset-Stempel werden in tzinfo überführt."""
    if not ts_str:
        return None
    s = str(ts_str).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is not None:
        target = tzinfo or datetime.now().astimezone().tzinfo
        return dt.astimezone(target).replace(tzinfo=None)
    return dt


def _parse_days(days_param: Optional[Any]) -> Optional[int]:
    if days_param is None:
        return None
    raw = str(days_param).strip().lower()
    if not raw or raw == "all":
        return None
    try:
        val = int(raw)
    except ValueError as exc:
        raise ValueError(f"Ungültiger Zeitraum: {days_param}") from exc
    if not 1 <= val <= 3650:
        raise ValueError("Zeitraum (days) muss zwischen 1 und 3650 liegen")
    return val


def _slot_for_hour(hour: int) -> str:
    for slot_id, _, start_h, end_h in HEATMAP_SLOTS:
        if start_h <= hour <= end_h:
            return slot_id
    return "evening"


def _norm_rating(rating: float, min_score: int, span: int) -> float:
    return _clamp((float(rating) - float(min_score)) / float(span), 0.0, 1.0)


def _std_dev(values: List[float]) -> float:
    if len(values) < 2:
        return 0.0
    mean = sum(values) / len(values)
    var = sum((v - mean) ** 2 for v in values) / len(values)
    return math.sqrt(var)


def _compute_batch_harmony(
    ratings: List[int],
    min_score: int,
    span: int,
) -> Dict[str, Any]:
    """Berechnet Harmonie-Score (0–100) für eine Mahlzeiten-Runde."""
    norms = [_norm_rating(r, min_score, span) for r in ratings]
    n = len(ratings)
    avg_norm = sum(norms) / n
    min_norm = min(norms)
    max_norm = max(norms)
    spread = max_norm - min_norm
    refusal_count = sum(1 for r in ratings if r <= min_score)
    refusal_ratio = refusal_count / n

    if n == 1:
        score = round(100.0 * avg_norm, 1)
        single_pet = True
    else:
        raw = (
            HARMONY_WEIGHTS["avg"] * avg_norm
            + HARMONY_WEIGHTS["min"] * min_norm
            + HARMONY_WEIGHTS["spread"] * (1.0 - spread)
            - HARMONY_WEIGHTS["refusal_penalty"] * refusal_ratio
        )
        score = round(100.0 * _clamp(raw, 0.0, 1.0), 1)
        single_pet = False

    return {
        "harmony_score": score,
        "single_pet": single_pet,
        "avg_norm": avg_norm,
        "min_rating": min(ratings),
        "spread": spread,
        "refusal_count": refusal_count,
        "participant_count": n,
    }


def _classify_trend(
    curr_norms: List[float],
    prev_norms: List[float],
    min_score: int,
    span: int,
    min_n: int = MIN_SAMPLE_TREND,
) -> Dict[str, Any]:
    curr_n = len(curr_norms)
    prev_n = len(prev_norms)
    curr_avg_n = (sum(curr_norms) / curr_n) if curr_n else None
    prev_avg_n = (sum(prev_norms) / prev_n) if prev_n else None
    curr_avg_s = (min_score + curr_avg_n * span) if curr_avg_n is not None else None
    prev_avg_s = (min_score + prev_avg_n * span) if prev_avg_n is not None else None

    if curr_n >= 1 and prev_n == 0:
        direction = "new"
        symbol = None
        insufficient = True
        delta_n = None
        delta_s = None
    elif curr_n < min_n or prev_n < min_n:
        direction = "insufficient_data"
        symbol = None
        insufficient = True
        delta_n = round(curr_avg_n - prev_avg_n, 4) if (curr_avg_n is not None and prev_avg_n is not None) else None
        delta_s = round(curr_avg_s - prev_avg_s, 3) if (curr_avg_s is not None and prev_avg_s is not None) else None
    else:
        delta_n = round(curr_avg_n - prev_avg_n, 4)
        delta_s = round(curr_avg_s - prev_avg_s, 3)
        insufficient = False
        if delta_n >= TREND_TOLERANCE_NORM:
            direction = "up"
            symbol = "↑"
        elif delta_n <= -TREND_TOLERANCE_NORM:
            direction = "down"
            symbol = "↓"
        else:
            direction = "stable"
            symbol = "→"

    return {
        "direction": direction,
        "symbol": symbol,
        "insufficient_data": insufficient,
        "current_count": curr_n,
        "previous_count": prev_n,
        "current_avg_norm": round(curr_avg_n, 4) if curr_avg_n is not None else None,
        "previous_avg_norm": round(prev_avg_n, 4) if prev_avg_n is not None else None,
        "current_avg_score": round(curr_avg_s, 2) if curr_avg_s is not None else None,
        "previous_avg_score": round(prev_avg_s, 2) if prev_avg_s is not None else None,
        "delta_norm": delta_n,
        "delta_score": delta_s,
    }


def _compute_streak_stats(
    rows: List[Dict[str, Any]],
    key_fn,
    min_score: int,
    span: int,
    min_n: int = MIN_SAMPLE_FATIGUE,
) -> Dict[str, Any]:
    """Berechnet Streak-Statistik (1, 2, 3, 4+) und Ermüdungs-Delta je Tier & Art."""
    grouped: Dict[Tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
    for row in rows:
        grouped[(row["cat_name"], row["kind"])].append(row)

    buckets: Dict[str, List[float]] = defaultdict(list)
    streak1_norms: List[float] = []
    streak2p_norms: List[float] = []
    streak3p_norms: List[float] = []

    for items in grouped.values():
        items.sort(key=lambda x: (x["dt"], x["id"]))
        prev_key = None
        streak = 0
        for it in items:
            cur_key = key_fn(it)
            if cur_key == prev_key:
                streak += 1
            else:
                streak = 1
                prev_key = cur_key
            nval = it["norm"]
            bkey = str(streak) if streak <= 3 else "4+"
            buckets[bkey].append(nval)
            if streak == 1:
                streak1_norms.append(nval)
            else:
                streak2p_norms.append(nval)
                if streak >= 3:
                    streak3p_norms.append(nval)

    by_streak = []
    for label in ("1", "2", "3", "4+"):
        vals = buckets.get(label, [])
        if vals:
            avg_n = sum(vals) / len(vals)
            by_streak.append({
                "streak": label,
                "count": len(vals),
                "avg_norm": round(avg_n, 4),
                "avg_score": round(min_score + avg_n * span, 2),
                "low_sample": len(vals) < min_n,
            })

    sample_size = len(rows)
    repeat_sample = len(streak2p_norms)
    insufficient = len(streak1_norms) < min_n or repeat_sample < min_n

    s1_avg_n = (sum(streak1_norms) / len(streak1_norms)) if streak1_norms else None
    s2_avg_n = (sum(streak2p_norms) / repeat_sample) if repeat_sample else None
    s3_avg_n = (sum(streak3p_norms) / len(streak3p_norms)) if streak3p_norms else None

    if insufficient or s1_avg_n is None or s2_avg_n is None:
        fatigue_delta_norm = None
        fatigue_delta = None
    else:
        fatigue_delta_norm = round(s2_avg_n - s1_avg_n, 4)
        fatigue_delta = round((s2_avg_n - s1_avg_n) * span, 2)

    if len(streak1_norms) >= min_n and len(streak3p_norms) >= min_n and s1_avg_n is not None and s3_avg_n is not None:
        delta3_norm = round(s3_avg_n - s1_avg_n, 4)
        delta3 = round((s3_avg_n - s1_avg_n) * span, 2)
    else:
        delta3_norm = None
        delta3 = None

    return {
        "insufficient_data": insufficient,
        "sample_size": sample_size,
        "repeat_sample_size": repeat_sample,
        "min_sample": min_n,
        "streak_1_avg_norm": round(s1_avg_n, 4) if s1_avg_n is not None else None,
        "streak_1_avg_score": round(min_score + s1_avg_n * span, 2) if s1_avg_n is not None else None,
        "streak_2_plus_avg_norm": round(s2_avg_n, 4) if s2_avg_n is not None else None,
        "streak_2_plus_avg_score": round(min_score + s2_avg_n * span, 2) if s2_avg_n is not None else None,
        "fatigue_delta_norm": fatigue_delta_norm,
        "fatigue_delta": fatigue_delta,
        "delta_streak_3_plus_norm": delta3_norm,
        "delta_streak_3_plus": delta3,
        "by_streak": by_streak,
    }


def _has_vomit_hit(
    feeding_dt: datetime,
    cat_name: str,
    kind: str,
    vomits_by_cat: Dict[str, List[datetime]],
    unknown_vomits: List[datetime],
) -> bool:
    if kind == "drink":
        return False
    end_dt = feeding_dt + timedelta(hours=12)
    for v_dt in vomits_by_cat.get(cat_name, ()):
        if feeding_dt <= v_dt <= end_dt:
            return True
    for v_dt in unknown_vomits:
        if feeding_dt <= v_dt <= end_dt:
            return True
    return False


def compute_behavior_analytics(
    conn: sqlite3.Connection,
    *,
    kind: str = "food",
    animal_id: Optional[int] = None,
    days: Optional[Any] = None,
    hide_deleted: bool = False,
    overdue_days: int = 14,
    tz: Optional[str] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Berechnet alle 6 Block-2-Analytics-Module aus der SQLite-Verbindung."""
    kind_norm = (kind or "food").strip().lower()
    if kind_norm not in VALID_KINDS:
        raise ValueError(f"Ungültige Art (kind): {kind}")

    window_days = _parse_days(days)
    if overdue_days < 1 or overdue_days > 3650:
        raise ValueError("overdue_days muss zwischen 1 und 3650 liegen")

    tzinfo = _resolve_tz(tz)
    now_dt = _now_local(tzinfo, now_override=now)
    upper_dt = now_dt if now is not None else (now_dt + timedelta(minutes=5))
    generated_at = _generated_at_iso(tzinfo, now_override=now)

    # Bewertungs-Skala (2–7 Stufen)
    lvl_rows = conn.execute("SELECT score, label, emoji FROM rating_levels ORDER BY score ASC").fetchall()
    if lvl_rows:
        levels = [{"score": int(r["score"]), "label": r["label"], "emoji": r["emoji"] or ""} for r in lvl_rows]
    else:
        levels = [
            {"score": 1, "label": "Verweigert", "emoji": ""},
            {"score": 2, "label": "Okay", "emoji": ""},
            {"score": 3, "label": "Weggeatmet", "emoji": ""},
        ]
    min_score = levels[0]["score"]
    max_score = levels[-1]["score"]
    span = max(1, max_score - min_score)

    # Aktive Tiere & optionaler Tier-Filter
    cat_rows = conn.execute("SELECT id, name, species FROM cats ORDER BY sort, id").fetchall()
    active_cats = {int(r["id"]): {"id": int(r["id"]), "name": r["name"], "species": r["species"] or "cat"} for r in cat_rows}
    active_names = {c["name"] for c in active_cats.values()}

    animal_filter: Optional[Dict[str, Any]] = None
    if animal_id is not None:
        if animal_id not in active_cats:
            raise LookupError("Tier nicht gefunden")
        animal_filter = active_cats[animal_id]

    # Katalog laden (für Abdeckungsquote, Hersteller-IDs, Sorten-IDs)
    if kind_norm == "all":
        cat_sql = """
            SELECT m.id AS manufacturer_id, m.name AS manufacturer_name,
                   COALESCE(m.kind, 'food') AS kind, f.id AS food_id, f.name AS food_name
            FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id
        """
        catalog_rows = conn.execute(cat_sql).fetchall()
    else:
        cat_sql = """
            SELECT m.id AS manufacturer_id, m.name AS manufacturer_name,
                   COALESCE(m.kind, 'food') AS kind, f.id AS food_id, f.name AS food_name
            FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id
            WHERE COALESCE(m.kind, 'food') = ?
        """
        catalog_rows = conn.execute(cat_sql, (kind_norm,)).fetchall()

    catalog_food_map: Dict[Tuple[str, str, str], Tuple[int, int]] = {}
    catalog_brand_counts: Dict[str, int] = defaultdict(int)
    catalog_brand_ids: Dict[str, int] = {}
    for cr in catalog_rows:
        ck = (cr["kind"], cr["manufacturer_name"], cr["food_name"])
        catalog_food_map[ck] = (int(cr["manufacturer_id"]), int(cr["food_id"]))
        catalog_brand_counts[cr["manufacturer_name"]] += 1
        catalog_brand_ids.setdefault(cr["manufacturer_name"], int(cr["manufacturer_id"]))
    total_catalog_foods = len(catalog_food_map)

    # Relevante Spuck-Ereignisse laden (für 12h-Korrelation)
    rel_rows = conn.execute("SELECT key FROM vomit_types WHERE relevant = 1").fetchall()
    rel_keys = {r["key"] for r in rel_rows} or {"food", "other"}

    vomit_rows = conn.execute("SELECT cat_name, vomit_type, timestamp FROM vomits").fetchall()
    vomits_by_cat: Dict[str, List[datetime]] = defaultdict(list)
    unknown_vomits: List[datetime] = []
    for vr in vomit_rows:
        vtype = vr["vomit_type"] or "food"
        if vtype not in rel_keys:
            continue
        v_dt = _parse_timestamp(vr["timestamp"], tzinfo)
        if v_dt is None:
            continue
        vcat = vr["cat_name"] or ""
        if vcat in UNKNOWN_CATS:
            unknown_vomits.append(v_dt)
        else:
            if animal_filter is not None and vcat != animal_filter["name"]:
                continue
            if hide_deleted and animal_filter is None and vcat not in active_names:
                continue
            vomits_by_cat[vcat].append(v_dt)

    # Alle Fütterungen im gewählten kind & Tier-Filter laden (Historie für Rotation & Trends nötig)
    if kind_norm == "all":
        f_rows = conn.execute(
            "SELECT id, batch_id, cat_name, manufacturer_id, food_id, manufacturer_name, food_name, "
            "rating, timestamp, COALESCE(kind, 'food') AS kind FROM feedings ORDER BY timestamp ASC, id ASC"
        ).fetchall()
    else:
        f_rows = conn.execute(
            "SELECT id, batch_id, cat_name, manufacturer_id, food_id, manufacturer_name, food_name, "
            "rating, timestamp, COALESCE(kind, 'food') AS kind FROM feedings "
            "WHERE COALESCE(kind, 'food') = ? ORDER BY timestamp ASC, id ASC",
            (kind_norm,),
        ).fetchall()

    all_feedings: List[Dict[str, Any]] = []
    for r in f_rows:
        cname = r["cat_name"] or ""
        if animal_filter is not None and cname != animal_filter["name"]:
            continue
        if hide_deleted and animal_filter is None and cname not in active_names:
            continue
        dt = _parse_timestamp(r["timestamp"], tzinfo)
        if dt is None:
            continue
        rating = int(r["rating"])
        nval = _norm_rating(rating, min_score, span)
        fkind = r["kind"] or "food"
        vhit = _has_vomit_hit(dt, cname, fkind, vomits_by_cat, unknown_vomits)
        all_feedings.append({
            "id": int(r["id"]),
            "batch_id": r["batch_id"] or f"single_{r['id']}",
            "cat_name": cname,
            "manufacturer_id": r["manufacturer_id"],
            "food_id": r["food_id"],
            "manufacturer_name": r["manufacturer_name"] or "",
            "food_name": r["food_name"] or "",
            "rating": rating,
            "norm": nval,
            "refusal": rating <= min_score,
            "timestamp": r["timestamp"],
            "dt": dt,
            "kind": fkind,
            "vomit_hit": vhit,
        })

    # Fenster-Filter anwenden
    if window_days is not None:
        window_start = now_dt - timedelta(days=window_days)
        window_feedings = [f for f in all_feedings if window_start <= f["dt"] <= upper_dt]
    else:
        window_feedings = [f for f in all_feedings if f["dt"] <= upper_dt]

    # ---------- 2.1 Tageszeit- & Wochentags-Heatmap ----------
    hm_buckets: Dict[Tuple[int, str], List[Dict[str, Any]]] = defaultdict(list)
    for f in window_feedings:
        hm_buckets[(f["dt"].weekday(), _slot_for_hour(f["dt"].hour))].append(f)

    heatmap_cells = []
    for wd in range(7):
        for slot_id, _, _, _ in HEATMAP_SLOTS:
            items = hm_buckets.get((wd, slot_id), [])
            cnt = len(items)
            if cnt == 0:
                heatmap_cells.append({
                    "weekday": wd,
                    "slot": slot_id,
                    "count": 0,
                    "avg_norm": None,
                    "avg_score": None,
                    "refusal_rate": None,
                    "low_sample": False,
                })
            else:
                avg_n = sum(x["norm"] for x in items) / cnt
                ref_rate = sum(1 for x in items if x["refusal"]) / cnt
                heatmap_cells.append({
                    "weekday": wd,
                    "slot": slot_id,
                    "count": cnt,
                    "avg_norm": round(avg_n, 4),
                    "avg_score": round(min_score + avg_n * span, 2),
                    "refusal_rate": round(ref_rate, 4),
                    "low_sample": cnt < MIN_SAMPLE_HEATMAP,
                })

    heatmap = {
        "slots": [{"id": sid, "hours": hrs} for sid, hrs, _, _ in HEATMAP_SLOTS],
        "min_sample": MIN_SAMPLE_HEATMAP,
        "total_count": len(window_feedings),
        "cells": heatmap_cells,
    }

    # ---------- 2.2 Ermüdungseffekt / Abwechslungs-Score ----------
    fatigue_variety = _compute_streak_stats(
        window_feedings,
        key_fn=lambda x: (x["manufacturer_name"], x["food_name"]),
        min_score=min_score,
        span=span,
    )
    fatigue_brand = _compute_streak_stats(
        window_feedings,
        key_fn=lambda x: x["manufacturer_name"],
        min_score=min_score,
        span=span,
    )
    fatigue = {**fatigue_variety, "by_brand": fatigue_brand}

    # ---------- 2.5 Geschmacks-Trend (Periodenvergleich) ----------
    trend_days = window_days if window_days is not None else 30
    curr_start = now_dt - timedelta(days=trend_days)
    prev_start = now_dt - timedelta(days=2 * trend_days)

    overall_curr: List[float] = []
    overall_prev: List[float] = []
    food_curr: Dict[Tuple[str, str, str], List[float]] = defaultdict(list)
    food_prev: Dict[Tuple[str, str, str], List[float]] = defaultdict(list)

    for f in all_feedings:
        dt = f["dt"]
        fk = (f["kind"], f["manufacturer_name"], f["food_name"])
        if curr_start <= dt <= upper_dt:
            overall_curr.append(f["norm"])
            food_curr[fk].append(f["norm"])
        elif prev_start <= dt < curr_start:
            overall_prev.append(f["norm"])
            food_prev[fk].append(f["norm"])

    overall_trend = _classify_trend(overall_curr, overall_prev, min_score, span)

    # ---------- 2.3 Gruppen-Harmonie-Score & Sorten-Ranking ----------
    batches: Dict[str, Dict[str, Any]] = {}
    for f in window_feedings:
        bid = f["batch_id"]
        b = batches.get(bid)
        if b is None:
            b = {
                "batch_id": bid,
                "kind": f["kind"],
                "manufacturer_name": f["manufacturer_name"],
                "food_name": f["food_name"],
                "manufacturer_id": f["manufacturer_id"],
                "food_id": f["food_id"],
                "cats": {},
                "vomit_hits": 0,
            }
            batches[bid] = b
        b["cats"][f["cat_name"]] = f["rating"]
        if f["vomit_hit"]:
            b["vomit_hits"] += 1

    food_agg: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    all_batch_harmonies: List[float] = []
    multi_pet_batch_harmonies: List[float] = []

    for b in batches.values():
        ratings = list(b["cats"].values())
        bh = _compute_batch_harmony(ratings, min_score, span)
        all_batch_harmonies.append(bh["harmony_score"])
        if not bh["single_pet"]:
            multi_pet_batch_harmonies.append(bh["harmony_score"])

        fk = (b["kind"], b["manufacturer_name"], b["food_name"])
        agg = food_agg.get(fk)
        if agg is None:
            cat_ids = catalog_food_map.get(fk)
            agg = {
                "kind": b["kind"],
                "manufacturer_name": b["manufacturer_name"],
                "food_name": b["food_name"],
                "manufacturer_id": cat_ids[0] if cat_ids else b["manufacturer_id"],
                "food_id": cat_ids[1] if cat_ids else b["food_id"],
                "in_catalog": cat_ids is not None,
                "norms": [],
                "ratings": [],
                "batch_harmonies": [],
                "spreads": [],
                "refusal_count": 0,
                "batch_count": 0,
                "multi_pet_batch_count": 0,
                "max_participants": 0,
                "total_participants": 0,
                "vomit_hits": 0,
            }
            food_agg[fk] = agg

        for r in ratings:
            agg["ratings"].append(r)
            agg["norms"].append(_norm_rating(r, min_score, span))
        agg["batch_harmonies"].append(bh["harmony_score"])
        agg["spreads"].append(bh["spread"])
        agg["refusal_count"] += bh["refusal_count"]
        agg["batch_count"] += 1
        if not bh["single_pet"]:
            agg["multi_pet_batch_count"] += 1
        agg["max_participants"] = max(agg["max_participants"], bh["participant_count"])
        agg["total_participants"] += bh["participant_count"]
        agg["vomit_hits"] += b["vomit_hits"]

    food_ranking = []
    trend_counts = {"up": 0, "stable": 0, "down": 0, "new": 0, "insufficient_data": 0}
    for fk, agg in food_agg.items():
        n = len(agg["ratings"])
        avg_n = sum(agg["norms"]) / n
        harmony_avg = sum(agg["batch_harmonies"]) / len(agg["batch_harmonies"])
        avg_spread = sum(agg["spreads"]) / len(agg["spreads"])
        ftrend = _classify_trend(food_curr.get(fk, []), food_prev.get(fk, []), min_score, span)
        trend_counts[ftrend["direction"]] = trend_counts.get(ftrend["direction"], 0) + 1
        food_ranking.append({
            "kind": agg["kind"],
            "manufacturer_id": agg["manufacturer_id"],
            "food_id": agg["food_id"],
            "manufacturer_name": agg["manufacturer_name"],
            "food_name": agg["food_name"],
            "in_catalog": agg["in_catalog"],
            "feeding_count": n,
            "batch_count": agg["batch_count"],
            "multi_pet_batch_count": agg["multi_pet_batch_count"],
            "participant_count": agg["max_participants"],
            "avg_participants": round(agg["total_participants"] / agg["batch_count"], 2),
            "single_pet": agg["multi_pet_batch_count"] == 0,
            "avg_norm": round(avg_n, 4),
            "avg_score": round(min_score + avg_n * span, 2),
            "harmony_score": round(harmony_avg, 1),
            "min_rating": min(agg["ratings"]),
            "spread": round(avg_spread, 4),
            "refusal_count": agg["refusal_count"],
            "refusal_rate": round(agg["refusal_count"] / n, 4),
            "vomit_hits": agg["vomit_hits"],
            "trend": ftrend,
        })

    food_ranking.sort(key=lambda x: (x["avg_norm"], x["feeding_count"], x["food_name"].lower()), reverse=True)

    harmony_summary = {
        "overall_score": round(sum(all_batch_harmonies) / len(all_batch_harmonies), 1) if all_batch_harmonies else None,
        "multi_pet_score": round(sum(multi_pet_batch_harmonies) / len(multi_pet_batch_harmonies), 1) if multi_pet_batch_harmonies else None,
        "total_batches": len(all_batch_harmonies),
        "multi_pet_batches": len(multi_pet_batch_harmonies),
        "single_pet_mode": len(multi_pet_batch_harmonies) == 0,
        "weights": dict(HARMONY_WEIGHTS),
    }

    trends = {
        "window_days": trend_days,
        "min_sample": MIN_SAMPLE_TREND,
        "tolerance_norm": TREND_TOLERANCE_NORM,
        "overall": overall_trend,
        "summary": trend_counts,
    }

    # ---------- 2.4 Hersteller- & Marken-Benchmark ----------
    brand_groups: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    for f in window_feedings:
        brand_groups[f["manufacturer_name"]].append(f)

    brands = []
    for mname, items in brand_groups.items():
        cnt = len(items)
        norms = [x["norm"] for x in items]
        avg_n = sum(norms) / cnt
        sd_n = _std_dev(norms)
        ref_rate = sum(1 for x in items if x["refusal"]) / cnt
        vhits = sum(1 for x in items if x["vomit_hit"])
        varieties = {(x["kind"], x["food_name"]) for x in items}
        kinds_present = sorted({x["kind"] for x in items})

        if cnt < MIN_SAMPLE_BRAND_CONSISTENCY:
            consistency = "insufficient"
        elif sd_n <= 0.15:
            consistency = "high"
        elif sd_n <= 0.30:
            consistency = "medium"
        else:
            consistency = "low"

        brands.append({
            "manufacturer_id": catalog_brand_ids.get(mname) or items[0]["manufacturer_id"],
            "manufacturer_name": mname,
            "kinds": kinds_present,
            "food_count": len(varieties),
            "catalog_food_count": catalog_brand_counts.get(mname, 0),
            "feeding_count": cnt,
            "avg_norm": round(avg_n, 4),
            "avg_score": round(min_score + avg_n * span, 2),
            "std_dev": round(sd_n, 4),
            "std_dev_score": round(sd_n * span, 2),
            "consistency": consistency,
            "refusal_rate": round(ref_rate, 4),
            "vomit_hits": vhits,
        })

    brands.sort(key=lambda x: (x["avg_norm"], x["feeding_count"], x["manufacturer_name"].lower()), reverse=True)

    # ---------- 2.6 Rotations-Compliance / Monotonie-Index ----------
    variety_counts: Dict[Tuple[str, str, str], int] = defaultdict(int)
    for f in window_feedings:
        variety_counts[(f["kind"], f["manufacturer_name"], f["food_name"])] += 1

    unique_foods_used = len(variety_counts)
    catalog_foods_used = sum(1 for fk in variety_counts if fk in catalog_food_map)
    total_window_n = len(window_feedings)

    if total_window_n > 0:
        hhi = sum((c / total_window_n) ** 2 for c in variety_counts.values())
        variety_index = round((1.0 - hhi) * 100.0, 1)
    else:
        hhi = None
        variety_index = None

    coverage_ratio = round(catalog_foods_used / total_catalog_foods, 4) if total_catalog_foods > 0 else None

    # Überfällige Sorten über die gesamte Historie (unabhängig vom days-Fenster)
    hist_by_food: Dict[Tuple[str, str, str], Dict[str, Any]] = {}
    for f in all_feedings:
        if f["dt"] > upper_dt:
            continue
        fk = (f["kind"], f["manufacturer_name"], f["food_name"])
        rec = hist_by_food.get(fk)
        if rec is None:
            cat_ids = catalog_food_map.get(fk)
            rec = {
                "kind": f["kind"],
                "manufacturer_name": f["manufacturer_name"],
                "food_name": f["food_name"],
                "manufacturer_id": cat_ids[0] if cat_ids else f["manufacturer_id"],
                "food_id": cat_ids[1] if cat_ids else f["food_id"],
                "in_catalog": cat_ids is not None,
                "last_dt": f["dt"],
                "last_ts": f["timestamp"],
                "last_ratings": [f["rating"]],
                "norms": [f["norm"]],
                "vomit_hits": 1 if f["vomit_hit"] else 0,
            }
            hist_by_food[fk] = rec
        else:
            rec["norms"].append(f["norm"])
            if f["vomit_hit"]:
                rec["vomit_hits"] += 1
            if f["dt"] > rec["last_dt"]:
                rec["last_dt"] = f["dt"]
                rec["last_ts"] = f["timestamp"]
                rec["last_ratings"] = [f["rating"]]
            elif f["dt"] == rec["last_dt"]:
                rec["last_ratings"].append(f["rating"])

    overdue_foods = []
    for rec in hist_by_food.values():
        days_since = int((now_dt - rec["last_dt"]).total_seconds() // 86400)
        if days_since < overdue_days:
            continue
        avg_n = sum(rec["norms"]) / len(rec["norms"])
        last_avg_r = sum(rec["last_ratings"]) / len(rec["last_ratings"])
        last_n = _norm_rating(last_avg_r, min_score, span)
        overdue_foods.append({
            "kind": rec["kind"],
            "manufacturer_id": rec["manufacturer_id"],
            "food_id": rec["food_id"],
            "manufacturer_name": rec["manufacturer_name"],
            "food_name": rec["food_name"],
            "in_catalog": rec["in_catalog"],
            "last_fed_at": rec["last_ts"],
            "days_since_last_fed": days_since,
            "last_rating": round(last_avg_r, 2),
            "last_rating_norm": round(last_n, 4),
            "avg_norm": round(avg_n, 4),
            "avg_score": round(min_score + avg_n * span, 2),
            "feeding_count": len(rec["norms"]),
            "vomit_hits": rec["vomit_hits"],
        })

    overdue_foods.sort(
        key=lambda x: (
            1 if x["vomit_hits"] == 0 else 0,
            1 if x["in_catalog"] else 0,
            x["avg_norm"],
            x["days_since_last_fed"],
        ),
        reverse=True,
    )

    rotation = {
        "unique_foods_used": unique_foods_used,
        "catalog_foods_used": catalog_foods_used,
        "total_catalog_foods": total_catalog_foods,
        "coverage_ratio": coverage_ratio,
        "hhi": round(hhi, 4) if hhi is not None else None,
        "variety_index": variety_index,
        "overdue_days": overdue_days,
        "overdue_foods": overdue_foods,
    }

    return {
        "generated_at": generated_at,
        "filters": {
            "kind": kind_norm,
            "animal_id": animal_id,
            "animal_name": animal_filter["name"] if animal_filter else None,
            "days": window_days if window_days is not None else "all",
            "hide_deleted": bool(hide_deleted),
            "overdue_days": overdue_days,
            "tz": tz or None,
        },
        "scale": {
            "min_score": min_score,
            "max_score": max_score,
            "span": span,
            "levels": levels,
        },
        "summary": {
            "feeding_count": total_window_n,
            "batch_count": len(batches),
            "avg_norm": round(sum(f["norm"] for f in window_feedings) / total_window_n, 4) if total_window_n else None,
            "avg_score": round(min_score + (sum(f["norm"] for f in window_feedings) / total_window_n) * span, 2) if total_window_n else None,
            "refusal_rate": round(sum(1 for f in window_feedings if f["refusal"]) / total_window_n, 4) if total_window_n else None,
        },
        "heatmap": heatmap,
        "fatigue": fatigue,
        "harmony": harmony_summary,
        "food_ranking": food_ranking,
        "brands": brands,
        "trends": trends,
        "rotation": rotation,
    }
