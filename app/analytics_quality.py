"""
analytics_quality.py – Konfidenz-Ampel, Datenqualitäts-Flags, Kot-Metriken & deterministische Red-Flag-Engine.
Ablage: app/analytics_quality.py

Reine Berechnungslogik (ohne FastAPI-Abhängigkeit) – jede Regel einzeln testbar.
Hinweis: Regelbasierte Warnsignale ersetzen keine tierärztliche Diagnose.
"""
from datetime import datetime, timedelta
import sqlite3
from typing import Any, Dict, List, Optional, Sequence

try:
    from app.analytics_behavior import (
        UNKNOWN_CATS,
        _generated_at_iso,
        _now_local,
        _parse_days,
        _parse_timestamp,
        _resolve_tz,
    )
    from app.events import query_overlay_events
except ImportError:  # Start ohne Paketstruktur
    from analytics_behavior import (
        UNKNOWN_CATS,
        _generated_at_iso,
        _now_local,
        _parse_days,
        _parse_timestamp,
        _resolve_tz,
    )
    from events import query_overlay_events


RED_FLAG_DISCLAIMER_DE = (
    "Bitte tierärztliche Abklärung erwägen – regelbasierter Hinweis auf Basis deiner "
    "dokumentierten Einträge, keine medizinische Diagnose."
)
RED_FLAG_DISCLAIMER_EN = (
    "Please consider veterinary evaluation – rule-based alert from your logged data, "
    "not a medical diagnosis."
)

DEFAULT_VOMIT_24H_THRESHOLD = 3
DEFAULT_REFUSAL_HOURS = 24.0
DEFAULT_DRY_FOOD_REFUSAL_HOURS = 36.0
DEFAULT_DRY_FOOD_ESCALATION_HOURS = 12.0
DEFAULT_REFUSAL_ACTIVITY_DAYS = 7
DEFAULT_STOOL_HOURS = 48.0
DEFAULT_STOOL_ACTIVE_MIN = 2
DEFAULT_STOOL_ACTIVE_DAYS = 14
DEFAULT_BLOOD_FOREIGN_DAYS = 7

CONFIDENCE_LABELS_DE = {"low": "niedrig", "medium": "mittel", "high": "hoch"}
CONFIDENCE_LABELS_EN = {"low": "low", "medium": "medium", "high": "high"}


def _table_exists(conn: sqlite3.Connection, name: str) -> bool:
    return bool(conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone())


def compute_confidence(n: int, *, is_unknown: bool = False) -> Dict[str, Any]:
    """Zentrale 3-stufige Konfidenz-Ampel:
    - low: n < 5 oder fehlende Tierzuordnung ('Unbekannt')
    - medium: 5 <= n < 15
    - high: n >= 15
    """
    cnt = max(0, int(n or 0))
    if is_unknown:
        level = "low"
        reason = "unknown_animal"
    elif cnt < 5:
        level = "low"
        reason = "small_sample"
    elif cnt < 15:
        level = "medium"
        reason = "moderate_sample"
    else:
        level = "high"
        reason = "sufficient_sample"
    return {
        "level": level,
        "label_de": CONFIDENCE_LABELS_DE[level],
        "label_en": CONFIDENCE_LABELS_EN[level],
        "n": cnt,
        "reason": reason,
    }


def compute_data_quality(
    conn: sqlite3.Connection,
    *,
    animal_id: Optional[int] = None,
    cat_name: Optional[str] = None,
    days: Optional[Any] = None,
    negative_delta_count: int = 0,
    tz: Optional[str] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Erfasst Datenqualitäts-Flags: Anteil Unbekannt, ungültige Zeitstempel, negative Latenz-Deltas."""
    tzinfo = _resolve_tz(tz)
    now_dt = _now_local(tzinfo, now_override=now)
    window_days = _parse_days(days)
    cutoff = (now_dt - timedelta(days=window_days)) if window_days is not None else None

    target_cat = cat_name
    if animal_id is not None and not target_cat:
        row = conn.execute("SELECT name FROM cats WHERE id = ?", (animal_id,)).fetchone()
        if row:
            target_cat = row["name"]

    invalid_ts_count = 0
    total_feedings = 0
    for r in conn.execute("SELECT cat_name, timestamp FROM feedings").fetchall():
        cname = r["cat_name"] or ""
        if target_cat and cname != target_cat:
            continue
        dt = _parse_timestamp(r["timestamp"], tzinfo)
        if dt is None:
            invalid_ts_count += 1
            continue
        if cutoff is not None and dt < cutoff:
            continue
        total_feedings += 1

    unknown_vomits = 0
    total_vomits = 0
    for r in conn.execute("SELECT cat_name, timestamp FROM vomits").fetchall():
        cname = r["cat_name"] or ""
        is_unk = cname in UNKNOWN_CATS
        if target_cat and not is_unk and cname != target_cat:
            continue
        dt = _parse_timestamp(r["timestamp"], tzinfo)
        if dt is None:
            invalid_ts_count += 1
            continue
        if cutoff is not None and dt < cutoff:
            continue
        if is_unk:
            unknown_vomits += 1
        total_vomits += 1

    unknown_findings = 0
    total_findings = 0
    if _table_exists(conn, "findings"):
        for r in conn.execute("SELECT cat_name, timestamp FROM findings").fetchall():
            cname = r["cat_name"] or ""
            is_unk = cname in UNKNOWN_CATS
            if target_cat and not is_unk and cname != target_cat:
                continue
            dt = _parse_timestamp(r["timestamp"], tzinfo)
            if dt is None:
                invalid_ts_count += 1
                continue
            if cutoff is not None and dt < cutoff:
                continue
            if is_unk:
                unknown_findings += 1
            total_findings += 1

    incident_total = total_vomits + total_findings
    unknown_total = unknown_vomits + unknown_findings
    unknown_share_pct = round((unknown_total / incident_total) * 100.0, 1) if incident_total > 0 else 0.0

    neg_cnt = max(0, int(negative_delta_count or 0))
    flags: List[Dict[str, Any]] = []
    if unknown_total > 0:
        sev = "warn" if unknown_share_pct >= 20.0 else "info"
        flags.append({
            "code": "unknown_cat_entries",
            "severity": sev,
            "count": unknown_total,
            "share_pct": unknown_share_pct,
            "message_de": f"{unknown_total} Vorfall-Eintrag/Einträge ohne Tierzuordnung („Unbekannt“, {unknown_share_pct:.1f} %).",
            "message_en": f"{unknown_total} incident(s) without an assigned animal ('Unknown', {unknown_share_pct:.1f}%).",
        })
    if invalid_ts_count > 0:
        flags.append({
            "code": "invalid_timestamps",
            "severity": "warn",
            "count": invalid_ts_count,
            "message_de": f"{invalid_ts_count} Eintrag/Einträge mit fehlendem oder ungültigem Zeitstempel.",
            "message_en": f"{invalid_ts_count} entry/entries with missing or invalid timestamps.",
        })
    if neg_cnt > 0:
        flags.append({
            "code": "negative_latency_deltas",
            "severity": "warn",
            "count": neg_cnt,
            "message_de": f"{neg_cnt} Spuck-Ereignis(se) mit negativer Zeitdifferenz zur Mahlzeit (Zeitstempel prüfen).",
            "message_en": f"{neg_cnt} vomiting event(s) with negative latency relative to a meal (check timestamps).",
        })

    base_conf = compute_confidence(total_feedings)
    overall_level = base_conf["level"]
    if invalid_ts_count > 0 or unknown_share_pct >= 25.0:
        overall_level = "low"
    elif (unknown_total > 0 or neg_cnt > 0) and overall_level == "high":
        overall_level = "medium"

    return {
        "overall_confidence": overall_level,
        "overall_confidence_label_de": CONFIDENCE_LABELS_DE[overall_level],
        "overall_confidence_label_en": CONFIDENCE_LABELS_EN[overall_level],
        "total_feedings": total_feedings,
        "total_incidents": incident_total,
        "unknown_cat_count": unknown_total,
        "unknown_cat_share_pct": unknown_share_pct,
        "invalid_timestamp_count": invalid_ts_count,
        "negative_delta_count": neg_cnt,
        "flags": flags,
    }


def compute_stool_metrics_for_cat(
    conn: sqlite3.Connection,
    cat_name: str,
    *,
    now_dt: datetime,
    tzinfo=None,
    active_min_entries: int = DEFAULT_STOOL_ACTIVE_MIN,
    active_days: int = DEFAULT_STOOL_ACTIVE_DAYS,
) -> Dict[str, Any]:
    """Berechnet hours_since_last_stool und 7/14/30/90-Tage-Kot-Zähler für ein Tier."""
    rows = (
        conn.execute(
            "SELECT id, timestamp, bristol, details FROM findings WHERE kind = 'stool' AND cat_name = ? "
            "ORDER BY timestamp DESC, id DESC",
            (cat_name,),
        ).fetchall()
        if _table_exists(conn, "findings")
        else []
    )

    dts: List[datetime] = []
    last_row = None
    last_dt: Optional[datetime] = None
    for r in rows:
        dt = _parse_timestamp(r["timestamp"], tzinfo)
        if dt is None:
            continue
        if dt > now_dt + timedelta(minutes=5):
            continue
        dts.append(dt)
        if last_dt is None or dt > last_dt:
            last_dt = dt
            last_row = r

    cut_7 = now_dt - timedelta(days=7)
    cut_active = now_dt - timedelta(days=active_days)
    cut_30 = now_dt - timedelta(days=30)
    cut_90 = now_dt - timedelta(days=90)

    c7 = sum(1 for d in dts if d >= cut_7)
    c_act = sum(1 for d in dts if d >= cut_active)
    c30 = sum(1 for d in dts if d >= cut_30)
    c90 = sum(1 for d in dts if d >= cut_90)

    hours_since = round(max(0.0, (now_dt - last_dt).total_seconds() / 3600.0), 1) if last_dt is not None else None
    return {
        "cat_name": cat_name,
        "has_entries": len(dts) > 0,
        "last_stool_timestamp": last_row["timestamp"] if last_row else None,
        "last_bristol": int(last_row["bristol"]) if (last_row and last_row["bristol"] is not None) else None,
        "hours_since_last_stool": hours_since,
        "count_7d": c7,
        "count_14d": c_act,
        "count_30d": c30,
        "count_90d": c90,
        "stool_log_active": c_act >= active_min_entries,
    }


def _fmt_ts_short(ts: str) -> str:
    try:
        return datetime.fromisoformat(ts[:16]).strftime("%d.%m.%Y %H:%M")
    except ValueError:
        return ts or ""


# ---------- Einzelne, deterministische & separat testbare Red-Flag-Regeln ----------

def rule_blood_or_foreign_body(
    conn: sqlite3.Connection,
    *,
    cat_id: Optional[int],
    cat_name: str,
    species: str,
    now_dt: datetime,
    tzinfo=None,
    window_days: int = DEFAULT_BLOOD_FOREIGN_DAYS,
) -> List[Dict[str, Any]]:
    """Regel 1: Blut oder Fremdkörper bei Spuck- oder Kot-Eintrag innerhalb der letzten window_days (Standard 7 Tage)."""
    alerts: List[Dict[str, Any]] = []
    cutoff = now_dt - timedelta(days=window_days)

    v_cols = {r["name"] for r in conn.execute("PRAGMA table_info(vomits)").fetchall()}
    if "has_blood" in v_cols or "has_foreign_body" in v_cols:
        for r in conn.execute(
            "SELECT id, timestamp, vomit_type, COALESCE(has_blood, 0) AS has_blood, "
            "COALESCE(has_foreign_body, 0) AS has_foreign_body FROM vomits WHERE cat_name = ? ORDER BY timestamp DESC",
            (cat_name,),
        ).fetchall():
            dt = _parse_timestamp(r["timestamp"], tzinfo)
            if dt is None or dt < cutoff or dt > now_dt + timedelta(minutes=5):
                continue
            if r["has_blood"]:
                alerts.append({
                    "rule_id": "vomit_blood",
                    "animal_id": cat_id,
                    "cat_name": cat_name,
                    "species": species,
                    "severity": "high",
                    "title_de": f"{cat_name}: Blut im Erbrochenen dokumentiert",
                    "title_en": f"{cat_name}: Blood in vomit logged",
                    "detail_de": f"Ausgelöst durch Spuck-Eintrag #{r['id']} vom {_fmt_ts_short(r['timestamp'])} (Flag: Blut).",
                    "detail_en": f"Triggered by vomit entry #{r['id']} on {r['timestamp'][:16]} (flag: blood).",
                    "trigger": {"source": "vomit", "entry_id": int(r["id"]), "timestamp": r["timestamp"], "flag": "has_blood"},
                })
            if r["has_foreign_body"]:
                alerts.append({
                    "rule_id": "vomit_foreign_body",
                    "animal_id": cat_id,
                    "cat_name": cat_name,
                    "species": species,
                    "severity": "high",
                    "title_de": f"{cat_name}: Fremdkörper im Erbrochenen dokumentiert",
                    "title_en": f"{cat_name}: Foreign body in vomit logged",
                    "detail_de": f"Ausgelöst durch Spuck-Eintrag #{r['id']} vom {_fmt_ts_short(r['timestamp'])} (Flag: Fremdkörper).",
                    "detail_en": f"Triggered by vomit entry #{r['id']} on {r['timestamp'][:16]} (flag: foreign body).",
                    "trigger": {"source": "vomit", "entry_id": int(r["id"]), "timestamp": r["timestamp"], "flag": "has_foreign_body"},
                })

    if _table_exists(conn, "findings"):
        for r in conn.execute(
            "SELECT id, timestamp, bristol, details FROM findings WHERE kind = 'stool' AND cat_name = ? ORDER BY timestamp DESC",
            (cat_name,),
        ).fetchall():
            dt = _parse_timestamp(r["timestamp"], tzinfo)
            if dt is None or dt < cutoff or dt > now_dt + timedelta(minutes=5):
                continue
            flags = {x.strip() for x in (r["details"] or "").split(",") if x.strip()}
            if "blood" in flags:
                alerts.append({
                    "rule_id": "stool_blood",
                    "animal_id": cat_id,
                    "cat_name": cat_name,
                    "species": species,
                    "severity": "high",
                    "title_de": f"{cat_name}: Blut im Kot dokumentiert",
                    "title_en": f"{cat_name}: Blood in stool logged",
                    "detail_de": f"Ausgelöst durch Kot-Eintrag #{r['id']} vom {_fmt_ts_short(r['timestamp'])} (Bristol {r['bristol'] or '?'}, Flag: Blut).",
                    "detail_en": f"Triggered by stool entry #{r['id']} on {r['timestamp'][:16]} (Bristol {r['bristol'] or '?'}, flag: blood).",
                    "trigger": {"source": "stool", "entry_id": int(r["id"]), "timestamp": r["timestamp"], "flag": "blood"},
                })

    return alerts


def rule_frequent_vomiting(
    conn: sqlite3.Connection,
    *,
    cat_id: Optional[int],
    cat_name: str,
    species: str,
    now_dt: datetime,
    tzinfo=None,
    threshold: int = DEFAULT_VOMIT_24H_THRESHOLD,
    window_hours: float = 24.0,
) -> Optional[Dict[str, Any]]:
    """Regel 2: >= threshold (Standard 3) Spuck-Ereignisse eines Tieres innerhalb von 24 h (ALLE Spuck-Typen)."""
    cutoff = now_dt - timedelta(hours=window_hours)
    hits: List[Dict[str, Any]] = []
    for r in conn.execute(
        "SELECT id, timestamp, vomit_type FROM vomits WHERE cat_name = ? ORDER BY timestamp DESC",
        (cat_name,),
    ).fetchall():
        dt = _parse_timestamp(r["timestamp"], tzinfo)
        if dt is None or dt < cutoff or dt > now_dt + timedelta(minutes=5):
            continue
        hits.append({"id": int(r["id"]), "timestamp": r["timestamp"], "vomit_type": r["vomit_type"] or "food"})

    if len(hits) < threshold:
        return None
    latest_ts = hits[0]["timestamp"]
    return {
        "rule_id": "frequent_vomiting_24h",
        "animal_id": cat_id,
        "cat_name": cat_name,
        "species": species,
        "severity": "high",
        "title_de": f"{cat_name}: {len(hits)}× Spucken in den letzten {int(window_hours)} h",
        "title_en": f"{cat_name}: {len(hits)} vomiting events in the last {int(window_hours)} h",
        "detail_de": f"Schwellenwert ≥ {threshold} in {int(window_hours)} h erreicht ({len(hits)} Einträge, zuletzt {_fmt_ts_short(latest_ts)}).",
        "detail_en": f"Threshold ≥ {threshold} in {int(window_hours)} h reached ({len(hits)} entries, latest {latest_ts[:16]}).",
        "trigger": {
            "source": "vomit",
            "count": len(hits),
            "threshold": threshold,
            "window_hours": window_hours,
            "entry_ids": [h["id"] for h in hits],
            "latest_timestamp": latest_ts,
        },
    }


def rule_food_refusal(
    conn: sqlite3.Connection,
    *,
    cat_id: Optional[int],
    cat_name: str,
    species: str,
    now_dt: datetime,
    tzinfo=None,
    refusal_hours: float = DEFAULT_REFUSAL_HOURS,
    activity_days: int = DEFAULT_REFUSAL_ACTIVITY_DAYS,
    dry_food_always: bool = False,
    escalation_hours: float = DEFAULT_DRY_FOOD_ESCALATION_HOURS,
) -> Optional[Dict[str, Any]]:
    """Regel 3: Keine positive Fütterung (food/snack mit rating > 1).
    - dry_food_always=False: direkt roter Warnhinweis nach refusal_hours (Standard 24 h) inkl. Hinweis auf Trockenfutter-Option.
    - dry_food_always=True: nach 36 h gelber Hinweis (severity='notice'), 12 h später (48 h) roter Warnhinweis.
    Fehlalarm-Schutz: greift nur, wenn das Tier in den letzten activity_days (7 T.) mind. 1× gefüttert wurde.
    """
    eff_hours = DEFAULT_DRY_FOOD_REFUSAL_HOURS if (dry_food_always and refusal_hours == DEFAULT_REFUSAL_HOURS) else refusal_hours
    act_cutoff = now_dt - timedelta(days=activity_days)
    pos_cutoff = now_dt - timedelta(hours=eff_hours)

    any_recent = False
    last_any_dt: Optional[datetime] = None
    last_any_ts: Optional[str] = None
    last_pos_dt: Optional[datetime] = None
    last_pos_ts: Optional[str] = None
    has_pos_in_window = False

    for r in conn.execute(
        "SELECT id, timestamp, rating, COALESCE(kind, 'food') AS kind FROM feedings "
        "WHERE cat_name = ? AND COALESCE(kind, 'food') IN ('food', 'snack') ORDER BY timestamp DESC",
        (cat_name,),
    ).fetchall():
        dt = _parse_timestamp(r["timestamp"], tzinfo)
        if dt is None or dt > now_dt + timedelta(minutes=5):
            continue
        if dt >= act_cutoff:
            any_recent = True
        if last_any_dt is None or dt > last_any_dt:
            last_any_dt = dt
            last_any_ts = r["timestamp"]
        if int(r["rating"] or 0) > 1:
            if last_pos_dt is None or dt > last_pos_dt:
                last_pos_dt = dt
                last_pos_ts = r["timestamp"]
            if dt >= pos_cutoff:
                has_pos_in_window = True

    if not any_recent or has_pos_in_window:
        return None

    hours_since_pos = (
        round((now_dt - last_pos_dt).total_seconds() / 3600.0, 1)
        if last_pos_dt is not None
        else None
    )
    hours_since_any = (
        round((now_dt - last_any_dt).total_seconds() / 3600.0, 1)
        if last_any_dt is not None
        else None
    )
    elapsed_hours = hours_since_pos if hours_since_pos is not None else (hours_since_any or 0.0)
    cat_hint_de = " (bei Katzen besonders zeitnah abklären)" if species == "cat" else ""
    cat_hint_en = " (especially urgent for cats)" if species == "cat" else ""
    ref_de = f"Letzte positive Fütterung: {_fmt_ts_short(last_pos_ts)} (vor {hours_since_pos:.1f} h)." if last_pos_ts else f"Letzter Eintrag: {_fmt_ts_short(last_any_ts or '')} (verweigert)."
    ref_en = f"Last positive feeding: {last_pos_ts[:16]} ({hours_since_pos:.1f} h ago)." if last_pos_ts else f"Last entry: {(last_any_ts or '')[:16]} (refused)."

    if dry_food_always:
        red_hours = eff_hours + escalation_hours
        if elapsed_hours <= red_hours:
            return {
                "rule_id": "food_refusal_36h_notice",
                "animal_id": cat_id,
                "cat_name": cat_name,
                "species": species,
                "severity": "notice",
                "level": "warning",
                "title_de": f"{cat_name}: Hinweis – Keine positive Fütterung seit > {int(eff_hours)} h",
                "title_en": f"{cat_name}: Notice – No positive feeding for > {int(eff_hours)} h",
                "detail_de": f"{ref_de} Option „Trockenfutter immer verfügbar“ ist aktiv – nach {int(red_hours)} h folgt ein roter Warnhinweis.",
                "detail_en": f"{ref_en} “Dry food always available” is active – a red warning alert will trigger after {int(red_hours)} h.",
                "trigger": {
                    "source": "feeding",
                    "hours_since_last_positive": hours_since_pos,
                    "last_positive_timestamp": last_pos_ts,
                    "last_feeding_timestamp": last_any_ts,
                    "threshold_hours": eff_hours,
                    "escalation_hours": red_hours,
                    "dry_food_always": True,
                },
            }
        return {
            "rule_id": "food_refusal_48h",
            "animal_id": cat_id,
            "cat_name": cat_name,
            "species": species,
            "severity": "high" if species == "cat" else "medium",
            "level": "danger",
            "title_de": f"{cat_name}: Keine positive Fütterung seit > {int(red_hours)} h{cat_hint_de}",
            "title_en": f"{cat_name}: No positive feeding for > {int(red_hours)} h{cat_hint_en}",
            "detail_de": f"{ref_de} Option „Trockenfutter immer verfügbar“ (36 h) ist aktiv – bitte ggf. tierärztlich abklären.",
            "detail_en": f"{ref_en} “Dry food always available” (36 h) is active – please consider consulting a vet.",
            "trigger": {
                "source": "feeding",
                "hours_since_last_positive": hours_since_pos,
                "last_positive_timestamp": last_pos_ts,
                "last_feeding_timestamp": last_any_ts,
                "threshold_hours": red_hours,
                "dry_food_always": True,
            },
        }

    return {
        "rule_id": "food_refusal_24h",
        "animal_id": cat_id,
        "cat_name": cat_name,
        "species": species,
        "severity": "high" if species == "cat" else "medium",
        "level": "danger",
        "title_de": f"{cat_name}: Keine positive Fütterung seit > {int(eff_hours)} h{cat_hint_de}",
        "title_en": f"{cat_name}: No positive feeding for > {int(eff_hours)} h{cat_hint_en}",
        "detail_de": f"{ref_de} Steht immer Trockenfutter bereit? Unter Mehr → Funktionen → Füttern kannst du die Schwelle auf 36 h anpassen.",
        "detail_en": f"{ref_en} Is dry food always available? You can adjust the threshold to 36 h under More → Features → Feeding.",
        "trigger": {
            "source": "feeding",
            "hours_since_last_positive": hours_since_pos,
            "last_positive_timestamp": last_pos_ts,
            "last_feeding_timestamp": last_any_ts,
            "threshold_hours": eff_hours,
            "dry_food_always": False,
        },
    }


def rule_no_stool(
    stool_metrics: Dict[str, Any],
    *,
    cat_id: Optional[int],
    species: str,
    threshold_hours: float = DEFAULT_STOOL_HOURS,
) -> Optional[Dict[str, Any]]:
    """Regel 4: Kein dokumentierter Kotabsatz > 48 h (nur wenn Kot-Log für dieses Tier aktiv genutzt wird)."""
    if not stool_metrics.get("stool_log_active"):
        return None
    hrs = stool_metrics.get("hours_since_last_stool")
    if hrs is None or hrs <= threshold_hours:
        return None
    cat_name = stool_metrics["cat_name"]
    last_ts = stool_metrics.get("last_stool_timestamp") or ""
    return {
        "rule_id": "no_stool_48h",
        "animal_id": cat_id,
        "cat_name": cat_name,
        "species": species,
        "severity": "medium",
        "title_de": f"{cat_name}: Kein dokumentierter Kotabsatz seit {hrs:.1f} h (> {int(threshold_hours)} h)",
        "title_en": f"{cat_name}: No logged stool for {hrs:.1f} h (> {int(threshold_hours)} h)",
        "detail_de": f"Letzter Kot-Eintrag: {_fmt_ts_short(last_ts)} ({stool_metrics['count_14d']} Einträge in den letzten 14 Tagen).",
        "detail_en": f"Last stool entry: {last_ts[:16]} ({stool_metrics['count_14d']} entries in the last 14 days).",
        "trigger": {
            "source": "stool",
            "hours_since_last_stool": hrs,
            "last_stool_timestamp": last_ts,
            "threshold_hours": threshold_hours,
            "count_14d": stool_metrics["count_14d"],
        },
    }


def compute_health_signals(
    conn: sqlite3.Connection,
    *,
    animal_id: Optional[int] = None,
    days: Optional[Any] = "30",
    vomit_24h_threshold: int = DEFAULT_VOMIT_24H_THRESHOLD,
    refusal_hours: float = DEFAULT_REFUSAL_HOURS,
    dry_food_always: bool = False,
    stool_hours: float = DEFAULT_STOOL_HOURS,
    blood_days: int = DEFAULT_BLOOD_FOREIGN_DAYS,
    include_health_events: bool = True,
    tz: Optional[str] = None,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Aggregiert Red-Flags, hours_since_last_stool, Datenqualität und Event-Overlays."""
    if vomit_24h_threshold < 1 or vomit_24h_threshold > 50:
        raise ValueError("vomit_24h_threshold muss zwischen 1 und 50 liegen")
    if refusal_hours < 1 or refusal_hours > 168:
        raise ValueError("refusal_hours muss zwischen 1 und 168 liegen")
    if stool_hours < 1 or stool_hours > 336:
        raise ValueError("stool_hours muss zwischen 1 und 336 liegen")
    if blood_days < 1 or blood_days > 90:
        raise ValueError("blood_days muss zwischen 1 und 90 liegen")

    tzinfo = _resolve_tz(tz)
    now_dt = _now_local(tzinfo, now_override=now)
    window_days = _parse_days(days)
    generated_at = _generated_at_iso(tzinfo, now_override=now)

    cat_rows = conn.execute("SELECT id, name, species FROM cats ORDER BY sort, id").fetchall()
    cats = [{"id": int(r["id"]), "name": r["name"], "species": r["species"] or "cat"} for r in cat_rows]
    if animal_id is not None:
        cats = [c for c in cats if c["id"] == animal_id]
        if not cats:
            raise LookupError("Tier nicht gefunden")

    stool_metrics: List[Dict[str, Any]] = []
    alerts: List[Dict[str, Any]] = []

    for c in cats:
        sm = compute_stool_metrics_for_cat(conn, c["name"], now_dt=now_dt, tzinfo=tzinfo)
        sm["animal_id"] = c["id"]
        stool_metrics.append(sm)

        alerts.extend(rule_blood_or_foreign_body(
            conn, cat_id=c["id"], cat_name=c["name"], species=c["species"],
            now_dt=now_dt, tzinfo=tzinfo, window_days=blood_days,
        ))
        a_vomit = rule_frequent_vomiting(
            conn, cat_id=c["id"], cat_name=c["name"], species=c["species"],
            now_dt=now_dt, tzinfo=tzinfo, threshold=vomit_24h_threshold,
        )
        if a_vomit:
            alerts.append(a_vomit)
        a_ref = rule_food_refusal(
            conn, cat_id=c["id"], cat_name=c["name"], species=c["species"],
            now_dt=now_dt, tzinfo=tzinfo, refusal_hours=refusal_hours,
            dry_food_always=dry_food_always,
        )
        if a_ref:
            alerts.append(a_ref)
        a_stool = rule_no_stool(sm, cat_id=c["id"], species=c["species"], threshold_hours=stool_hours)
        if a_stool:
            alerts.append(a_stool)

    sev_rank = {"high": 0, "medium": 1, "notice": 2, "low": 3}
    alerts.sort(key=lambda a: (sev_rank.get(a["severity"], 9), a["cat_name"].lower(), a["rule_id"]))

    dq = compute_data_quality(conn, animal_id=animal_id, days=days, tz=tz, now=now)

    start_ts = (now_dt - timedelta(days=window_days)).strftime("%Y-%m-%dT%H:%M") if window_days is not None else None
    end_ts = (now_dt + timedelta(days=1)).strftime("%Y-%m-%dT%H:%M")
    events = query_overlay_events(
        conn,
        animal_id=animal_id,
        start_ts=start_ts,
        end_ts=end_ts,
        include_household=True,
        include_health=include_health_events,
        limit=200,
    )

    return {
        "generated_at": generated_at,
        "red_flags": {
            "has_red_flags": len(alerts) > 0,
            "count": len(alerts),
            "disclaimer_de": RED_FLAG_DISCLAIMER_DE,
            "disclaimer_en": RED_FLAG_DISCLAIMER_EN,
            "thresholds": {
                "vomit_24h": vomit_24h_threshold,
                "refusal_hours": DEFAULT_DRY_FOOD_REFUSAL_HOURS if (dry_food_always and refusal_hours == DEFAULT_REFUSAL_HOURS) else refusal_hours,
                "dry_food_always": dry_food_always,
                "stool_hours": stool_hours,
                "blood_days": blood_days,
            },
            "alerts": alerts,
        },
        "stool_metrics": stool_metrics,
        "data_quality": dq,
        "events": events,
    }
