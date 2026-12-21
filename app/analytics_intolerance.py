"""
analytics_intolerance.py – Erweiterte Spuck- & Unverträglichkeits-Analytics (Block 1) für MeowMetrics.

Reine Berechnungslogik (ohne FastAPI-Abhängigkeit) für alle 5 Module:
  1. Zutaten- & Protein-Trigger-Analyse (Text-Mining über food_name)
  2. Latenz-Verteilung (Zeitspanne Fütterung -> Spuck-Ereignis in Buckets)
  3. Nüchtern-Erbrechen-Detektor (bile_grass / Galle & Schaum vs. letzte Mahlzeit)
  4. Relative Risikoberechnung (Normalisierte Spuck-Rate pro Sorte & Marke + Wilson-Untergrenze)
  5. Rolling-Window-Trend (Tierarzt-Frühwarnsystem: 7 / 30 / 90 Tage je Tier)

Hinweis: Statistische Korrelationen und Raten sind Entscheidungshilfen für Haushalt und
Tierarztgespräch – keine medizinische Diagnose.
"""
from collections import defaultdict
from datetime import datetime, timedelta
import math
import re
import sqlite3
from statistics import median
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

try:
    from app.analytics_behavior import (
        UNKNOWN_CATS,
        VALID_KINDS,
        _generated_at_iso,
        _now_local,
        _parse_days,
        _parse_timestamp,
        _resolve_tz,
        _slot_for_hour,
    )
    from app.analytics_quality import compute_confidence, compute_data_quality
except ImportError:  # Start ohne Paketstruktur (z. B. "uvicorn main:app")
    from analytics_behavior import (
        UNKNOWN_CATS,
        VALID_KINDS,
        _generated_at_iso,
        _now_local,
        _parse_days,
        _parse_timestamp,
        _resolve_tz,
        _slot_for_hour,
    )
    from analytics_quality import compute_confidence, compute_data_quality

DISCLAIMER_DE = (
    "Statistische Korrelationen und Raten sind Entscheidungshilfen für Haushalt und "
    "Tierarztgespräch – keine medizinische Diagnose."
)

DEFAULT_MIN_SAMPLES = 5
DEFAULT_FASTING_THRESHOLD_HOURS = 10.0
DEFAULT_CORRELATION_WINDOW_HOURS = 12.0
DEFAULT_FASTING_KEYS = ("bile_grass",)
NEGATIVE_DELTA_LOOKAHEAD_HOURS = 1.0
WILSON_Z_95 = 1.96

DEFAULT_LATENCY_BUCKETS: Tuple[Tuple[str, str, str, float, float], ...] = (
    ("0_1h", "0–1 h", "Schlingen / zu kalt / akute Überladung", 0.0, 1.0),
    ("1_4h", "1–4 h", "Magenreizung / Unverträglichkeit", 1.0, 4.0),
    ("4_12h", "4–12 h", "Verzögerte Reaktion", 4.0, 12.0),
)

# Kanonische Zutaten- & Protein-Liste (erweiterbar).
# Format je Eintrag: (key, label_de, label_en, [regex-patterns auf normalisiertem Text])
INGREDIENT_DEFINITIONS: Tuple[Tuple[str, str, str, Tuple[str, ...]], ...] = (
    ("huhn", "Huhn", "Chicken", (r"\bhuhn\w*", r"\bhuehn\w*", r"\bhaehn\w*", r"\bchicken\w*")),
    ("gefluegel", "Geflügel", "Poultry", (r"\bgefluegel\w*", r"\bpoultry\w*")),
    ("pute", "Pute", "Turkey", (r"\bpute\w*", r"\btruthahn\w*", r"\bturkey\w*")),
    ("ente", "Ente", "Duck", (r"\bente(?:n|fleisch|herz\w*|leber\w*|brust\w*|magen\w*)?\b", r"\bduck\w*")),
    ("gans", "Gans", "Goose", (r"\bgans\b", r"\bgaense\w*", r"\bgoose\w*")),
    ("fasan", "Fasan", "Pheasant", (r"\bfasan\w*", r"\bpheasant\w*")),
    ("wachtel", "Wachtel", "Quail", (r"\bwachtel\w*", r"\bquail\w*")),
    ("strauss", "Strauß", "Ostrich", (r"\bstrauss\w*", r"\bostrich\w*")),
    ("rind", "Rind", "Beef", (r"\brind\w*", r"\bochse\w*", r"\bbeef\w*")),
    ("kalb", "Kalb", "Veal", (r"\bkalb\w*", r"\bveal\w*")),
    ("schwein", "Schwein", "Pork", (r"\bschwein\w*", r"\biberico\w*", r"\bpork\w*")),
    ("lamm", "Lamm", "Lamb", (r"\blamm\w*", r"\blamb\w*")),
    ("schaf", "Schaf", "Mutton", (r"\bschaf\w*", r"\bmutton\w*")),
    ("ziege", "Ziege", "Goat", (r"\bziege\w*", r"\bgoat\w*")),
    ("kaninchen", "Kaninchen", "Rabbit", (r"\bkaninchen\w*", r"\bhase(?:n|fleisch)?\b", r"\brabbit\w*")),
    ("wild", "Wild", "Venison / Game", (r"\bwild(?:fleisch|schwein|gefluegel)?\b", r"\bhirsch\w*", r"\breh(?:fleisch|herz\w*|leber\w*)?\b", r"\bvenison\w*", r"\bdeer\w*", r"\bboar\w*")),
    ("pferd", "Pferd", "Horse", (r"\bpferd\w*", r"\bross\w*", r"\bhorse\w*")),
    ("kaenguru", "Känguru", "Kangaroo", (r"\bkaenguru\w*", r"\bkangaroo\w*")),
    ("bueffel", "Büffel", "Buffalo", (r"\bbueffel\w*", r"\bbuffalo\w*")),
    ("lachs", "Lachs", "Salmon", (r"\blachs\w*", r"\bsalmon\w*")),
    ("thunfisch", "Thunfisch", "Tuna", (r"\bthunfisch\w*", r"\btuna\w*")),
    ("forelle", "Forelle", "Trout", (r"\bforelle\w*", r"\btrout\w*")),
    ("hering", "Hering", "Herring", (r"\bhering\w*", r"\bherring\w*")),
    ("makrele", "Makrele", "Mackerel", (r"\bmakrele\w*", r"\bmackerel\w*")),
    ("sardine", "Sardine", "Sardine", (r"\bsardine\w*",)),
    ("kabeljau", "Kabeljau", "Cod", (r"\bkabeljau\w*", r"\bdorsch\w*", r"\bcod\b")),
    ("seelachs", "Seelachs", "Pollock", (r"\bseelachs\w*", r"\bpollock\w*")),
    ("rotbarsch", "Rotbarsch", "Redfish", (r"\brotbarsch\w*", r"\bredfish\w*")),
    ("garnele", "Garnele / Krabbe", "Shrimp / Crab", (r"\bgarnele\w*", r"\bshrimp\w*", r"\bkrabbe\w*", r"\bprawn\w*")),
    ("fisch", "Fisch / Meeresfrüchte", "Fish / Seafood", (r"\bfisch\w*", r"\bseefisch\w*", r"\bmeeresfruechte\w*", r"\bfish\b", r"\bseafood\w*")),
    ("insekt", "Insekt", "Insect", (r"\binsekt\w*", r"\bhermetia\w*", r"\bmehlwurm\w*", r"\binsect\w*")),
    ("getreide", "Getreide", "Grain", (r"\bgetreide\w*", r"\bweizen\w*", r"\bmais\w*", r"\bgerste\w*", r"\bhafer\w*", r"\bgrain\w*", r"\bwheat\w*", r"\bcorn\b")),
    ("reis", "Reis", "Rice", (r"\breis\b", r"\brice\b")),
    ("kartoffel", "Kartoffel", "Potato", (r"\bkartoffel\w*", r"\bsuesskartoffel\w*", r"\bpotato\w*")),
    ("kuerbis", "Kürbis", "Pumpkin", (r"\bkuerbis\w*", r"\bpumpkin\w*")),
    ("moehre", "Möhre / Karotte", "Carrot", (r"\bmoehr\w*", r"\bkarott\w*", r"\bcarrot\w*")),
    ("milch", "Milchprodukte", "Dairy", (r"\bmilch\w*", r"\bkaese\w*", r"\bjoghurt\w*", r"\bquark\w*", r"\bsahne\w*", r"\bmilk\w*", r"\bcheese\w*", r"\bdairy\w*")),
    ("ei", "Ei", "Egg", (r"\bei\b", r"\beier\b", r"\beigelb\w*", r"\bvollei\w*", r"\beierschale\w*", r"\beggs?\b")),
)

_COMPILED_INGREDIENTS: List[Tuple[str, str, str, Tuple[re.Pattern, ...]]] = [
    (key, lbl_de, lbl_en, tuple(re.compile(p) for p in patterns))
    for key, lbl_de, lbl_en, patterns in INGREDIENT_DEFINITIONS
]

_UMLAUT_MAP = str.maketrans({
    "ä": "ae",
    "ö": "oe",
    "ü": "ue",
    "ß": "ss",
    "Ä": "ae",
    "Ö": "oe",
    "Ü": "ue",
})


def normalize_food_text(text: Optional[str]) -> str:
    """Normalisiert Sortennamen für das Zutaten-Text-Mining (Kleinbuchstaben, Umlaute, Satzzeichen)."""
    if not text:
        return ""
    s = str(text).strip().lower().translate(_UMLAUT_MAP)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def extract_ingredient_tokens(
    food_name: Optional[str],
    custom_synonyms: Optional[Dict[str, Sequence[str]]] = None,
) -> List[Dict[str, str]]:
    """Extrahiert alle passenden Zutaten-/Protein-Tokens aus einem Sortennamen (Mehrfach-Matches erlaubt)."""
    norm = normalize_food_text(food_name)
    if not norm:
        return []

    found: Dict[str, Dict[str, str]] = {}
    for key, lbl_de, lbl_en, patterns in _COMPILED_INGREDIENTS:
        if any(pat.search(norm) for pat in patterns):
            found[key] = {"token": key, "label": lbl_de, "label_en": lbl_en}

    if custom_synonyms:
        for raw_key, syns in custom_synonyms.items():
            ckey = normalize_food_text(raw_key).replace(" ", "_")
            if not ckey or ckey in found:
                continue
            for syn in syns or ():
                snorm = normalize_food_text(syn)
                if not snorm:
                    continue
                if re.search(rf"\b{re.escape(snorm)}\w*", norm):
                    found[ckey] = {"token": ckey, "label": str(raw_key).strip(), "label_en": str(raw_key).strip()}
                    break

    return [found[k] for k in sorted(found.keys())]


def wilson_lower_bound_pct(successes: int, trials: int, z: float = WILSON_Z_95) -> float:
    """Untere Grenze des 95-%-Wilson-Konfidenzintervalls in Prozent (schützt vor 1/1 = 100 % Fehlschluss)."""
    if trials <= 0 or successes <= 0:
        return 0.0
    p = min(1.0, max(0.0, float(successes) / float(trials)))
    n = float(trials)
    z2 = z * z
    denom = 1.0 + z2 / n
    center = p + z2 / (2.0 * n)
    margin = z * math.sqrt((p * (1.0 - p) + z2 / (4.0 * n)) / n)
    lo = max(0.0, (center - margin) / denom)
    return round(lo * 100.0, 1)


def _vomit_matches_cat(vomit_cat: str, feeding_cat: str) -> bool:
    return vomit_cat == feeding_cat or vomit_cat in UNKNOWN_CATS


def _compute_rolling_bucket(
    vomit_dts: List[datetime],
    now_dt: datetime,
    upper_dt: datetime,
    has_any_history: bool,
) -> Dict[str, Any]:
    """Berechnet 7-, 30- und 90-Tage-Fenster, Raten, Verhältnis zur 90-Tage-Baseline und Status."""
    cut_7 = now_dt - timedelta(days=7)
    cut_30 = now_dt - timedelta(days=30)
    cut_60 = now_dt - timedelta(days=60)
    cut_90 = now_dt - timedelta(days=90)

    c7 = sum(1 for dt in vomit_dts if cut_7 <= dt <= upper_dt)
    c30 = sum(1 for dt in vomit_dts if cut_30 <= dt <= upper_dt)
    c_prev30 = sum(1 for dt in vomit_dts if cut_60 <= dt < cut_30)
    c90 = sum(1 for dt in vomit_dts if cut_90 <= dt <= upper_dt)

    rate_7d_per_7d = round(float(c7), 2)
    rate_7d_per_30d = round(c7 * 30.0 / 7.0, 2)
    rate_30d_per_7d = round(c30 * 7.0 / 30.0, 2)
    rate_30d_per_30d = round(float(c30), 2)
    rate_90d_per_7d = round(c90 * 7.0 / 90.0, 2)
    rate_90d_per_30d = round(c90 * 30.0 / 90.0, 2)

    ratio_7_vs_90 = round(c7 / (c90 * 7.0 / 90.0), 2) if c90 > 0 else None
    ratio_30_vs_90 = round(c30 / (c90 * 30.0 / 90.0), 2) if c90 > 0 else None
    ratio_30_vs_prev30 = round(c30 / c_prev30, 2) if c_prev30 > 0 else None

    comparison_window = "30d"
    if c90 == 0:
        status = "normal" if has_any_history else "insufficient_data"
        ratio = None
    elif c90 < 2:
        status = "insufficient_data"
        ratio = None
    else:
        use_7d = c7 >= 2 and (ratio_7_vs_90 or 0.0) >= (ratio_30_vs_90 or 0.0)
        if use_7d:
            comparison_window = "7d"
            ratio = ratio_7_vs_90
        else:
            comparison_window = "30d"
            ratio = ratio_30_vs_90

        if (c7 >= 2 and (ratio_7_vs_90 or 0.0) >= 2.0) or (c30 >= 3 and (ratio_30_vs_90 or 0.0) >= 2.0):
            status = "spike"
        elif (c7 >= 2 and (ratio_7_vs_90 or 0.0) >= 1.4) or (c30 >= 2 and (ratio_30_vs_90 or 0.0) >= 1.4):
            status = "elevated"
        else:
            status = "normal"

    if status in ("spike", "elevated") and ratio is not None:
        ratio_txt = f"{ratio:.1f}".rstrip("0").rstrip(".").replace(".", ",")
        summary_text = f"↑ {ratio_txt}× häufiger als in den letzten 90 Tagen"
        summary_text_en = f"↑ {ratio:.1f}× more frequent than in the last 90 days"
    elif status == "normal":
        summary_text = "Unauffällig im 90-Tage-Vergleich"
        summary_text_en = "Normal compared to 90-day baseline"
    else:
        summary_text = "Zu wenig Daten für Trendvergleich"
        summary_text_en = "Insufficient data for trend comparison"

    return {
        "count_7d": c7,
        "count_30d": c30,
        "count_prev_30d": c_prev30,
        "count_90d": c90,
        "rate_7d_per_7d": rate_7d_per_7d,
        "rate_7d_per_30d": rate_7d_per_30d,
        "rate_30d_per_7d": rate_30d_per_7d,
        "rate_30d_per_30d": rate_30d_per_30d,
        "rate_90d_per_7d": rate_90d_per_7d,
        "rate_90d_per_30d": rate_90d_per_30d,
        "ratio_7d_vs_90d": ratio_7_vs_90,
        "ratio_30d_vs_90d": ratio_30_vs_90,
        "ratio_30d_vs_prev30d": ratio_30_vs_prev30,
        "comparison_window": comparison_window,
        "ratio": ratio,
        "status": status,
        "summary_text": summary_text,
        "summary_text_en": summary_text_en,
    }


def compute_intolerance_analytics(
    conn: sqlite3.Connection,
    *,
    kind: str = "food",
    animal_id: Optional[int] = None,
    cat_name: Optional[str] = None,
    days: Optional[Any] = None,
    hide_deleted: bool = False,
    include_non_relevant: bool = False,
    include_unknown: bool = False,
    min_samples: int = DEFAULT_MIN_SAMPLES,
    fasting_threshold_hours: float = DEFAULT_FASTING_THRESHOLD_HOURS,
    correlation_window_hours: float = DEFAULT_CORRELATION_WINDOW_HOURS,
    fasting_keys: Optional[Sequence[str]] = None,
    custom_synonyms: Optional[Dict[str, Sequence[str]]] = None,
    tz: Optional[str] = None,
    now: Optional[datetime] = None,
    date_from: Optional[datetime] = None,
    date_to: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Berechnet alle 5 Block-1-Spuck- & Unverträglichkeits-Analytics-Module aus der SQLite-Verbindung."""
    kind_norm = (kind or "food").strip().lower()
    if kind_norm not in VALID_KINDS:
        raise ValueError(f"Ungültige Art (kind): {kind}")

    window_days = _parse_days(days)
    if min_samples < 1 or min_samples > 1000:
        raise ValueError("min_samples muss zwischen 1 und 1000 liegen")
    if fasting_threshold_hours < 1.0 or fasting_threshold_hours > 72.0:
        raise ValueError("fasting_threshold_hours muss zwischen 1 und 72 liegen")
    if correlation_window_hours < 1.0 or correlation_window_hours > 48.0:
        raise ValueError("correlation_window_hours muss zwischen 1 und 48 liegen")

    tzinfo = _resolve_tz(tz)
    now_dt = _now_local(tzinfo, now_override=now)
    upper_dt = date_to if date_to is not None else (now_dt if now is not None else (now_dt + timedelta(minutes=5)))
    generated_at = _generated_at_iso(tzinfo, now_override=now)

    # Aktive Tiere & optionaler Tier-Filter (animal_id oder cat_name)
    cat_rows = conn.execute("SELECT id, name, species FROM cats ORDER BY sort, id").fetchall()
    active_cats = {
        int(r["id"]): {"id": int(r["id"]), "name": r["name"], "species": r["species"] or "cat"}
        for r in cat_rows
    }
    active_names = {c["name"] for c in active_cats.values()}

    target_cat_name: Optional[str] = None
    animal_filter: Optional[Dict[str, Any]] = None
    if animal_id is not None:
        if animal_id not in active_cats:
            raise LookupError("Tier nicht gefunden")
        animal_filter = active_cats[animal_id]
        target_cat_name = animal_filter["name"]
    elif cat_name is not None and str(cat_name).strip():
        target_cat_name = str(cat_name).strip()
        matched_cat = next((c for c in active_cats.values() if c["name"] == target_cat_name), None)
        if matched_cat is not None:
            animal_filter = matched_cat

    # Spuck-Kategorien (relevant-Flag)
    vt_rows = conn.execute("SELECT key, label, emoji, relevant, hidden FROM vomit_types ORDER BY sort, key").fetchall()
    rel_keys = {r["key"] for r in vt_rows if int(r["relevant"] or 0) == 1} or {"food", "other"}
    effective_fasting_keys = tuple(fasting_keys) if fasting_keys else DEFAULT_FASTING_KEYS
    fasting_key_set = set(effective_fasting_keys)

    # Alle Fütterungen laden (vollständige Historie für Nüchtern-Erbrechen-Detektor & History-Check)
    f_rows = conn.execute(
        "SELECT id, batch_id, cat_name, manufacturer_id, food_id, manufacturer_name, food_name, "
        "rating, timestamp, COALESCE(kind, 'food') AS kind FROM feedings ORDER BY timestamp ASC, id ASC"
    ).fetchall()

    all_feedings_unfiltered_kind: List[Dict[str, Any]] = []
    feeding_cats_seen: set = set()
    for r in f_rows:
        cname = r["cat_name"] or ""
        if target_cat_name is not None and cname != target_cat_name:
            continue
        if hide_deleted and target_cat_name is None and cname not in active_names:
            continue
        dt = _parse_timestamp(r["timestamp"], tzinfo)
        if dt is None:
            continue
        feeding_cats_seen.add(cname)
        all_feedings_unfiltered_kind.append({
            "id": int(r["id"]),
            "batch_id": r["batch_id"] or f"single_{r['id']}",
            "cat_name": cname,
            "manufacturer_id": r["manufacturer_id"],
            "food_id": r["food_id"],
            "manufacturer_name": r["manufacturer_name"] or "",
            "food_name": r["food_name"] or "",
            "timestamp": r["timestamp"],
            "dt": dt,
            "kind": (r["kind"] or "food").lower(),
        })

    # Art-Filter für Futter-Spuck-Korrelation (bei kind="all" Getränke ausschließen, damit Wasser kein Trigger wird)
    if kind_norm == "all":
        corr_feedings_all = [f for f in all_feedings_unfiltered_kind if f["kind"] != "drink"]
    else:
        corr_feedings_all = [f for f in all_feedings_unfiltered_kind if f["kind"] == kind_norm]

    # Primärmahlzeiten (kind == 'food') für den Nüchtern-Erbrechen-Detektor
    primary_meals_all = [f for f in all_feedings_unfiltered_kind if f["kind"] == "food"]

    # Alle Spuck-Ereignisse laden
    v_rows = conn.execute(
        "SELECT id, cat_name, COALESCE(vomit_type, 'food') AS vomit_type, timestamp, notes "
        "FROM vomits ORDER BY timestamp ASC, id ASC"
    ).fetchall()

    all_vomits: List[Dict[str, Any]] = []
    unknown_excluded = 0
    for vr in v_rows:
        vcat = vr["cat_name"] or ""
        is_unknown = vcat in UNKNOWN_CATS
        if is_unknown and not include_unknown:
            # Ohne Tierzuordnung: würde sonst bei JEDEM Tier als Treffer zählen -> standardmäßig ausgeschlossen
            unknown_excluded += 1
            continue
        if not is_unknown:
            if target_cat_name is not None and vcat != target_cat_name:
                continue
            if hide_deleted and target_cat_name is None and vcat not in active_names:
                continue
        v_dt = _parse_timestamp(vr["timestamp"], tzinfo)
        if v_dt is None:
            continue
        vtype = vr["vomit_type"] or "food"
        all_vomits.append({
            "id": int(vr["id"]),
            "cat_name": vcat,
            "is_unknown": is_unknown,
            "vomit_type": vtype,
            "relevant": vtype in rel_keys,
            "timestamp": vr["timestamp"],
            "dt": v_dt,
            "notes": vr["notes"] or "",
        })

    # Zeitfenster-Grenzen für Module 2.1–2.4
    if date_from is not None:
        window_start: Optional[datetime] = date_from
    elif window_days is not None:
        window_start = now_dt - timedelta(days=window_days)
    else:
        window_start = None

    def _in_window(dt: datetime) -> bool:
        if window_start is not None and dt < window_start:
            return False
        return dt <= upper_dt

    window_feedings = [f for f in corr_feedings_all if _in_window(f["dt"])]
    window_vomits_all = [v for v in all_vomits if _in_window(v["dt"])]

    # Für futterbezogene Analysen (2.1, 2.2, 2.4): Standard nur relevant == True
    if include_non_relevant:
        analysis_vomits = list(window_vomits_all)
        excluded_non_relevant = 0
    else:
        analysis_vomits = [v for v in window_vomits_all if v["relevant"]]
        excluded_non_relevant = len(window_vomits_all) - len(analysis_vomits)

    # Korrelations-Lookback: für Spuck-Ereignisse am Fensterbeginn auch Fütterungen bis zu 12h vor Fensterstart prüfen
    lookback_start = (window_start - timedelta(hours=correlation_window_hours)) if window_start is not None else None
    corr_candidates = [
        f for f in corr_feedings_all
        if (lookback_start is None or f["dt"] >= lookback_start) and f["dt"] <= upper_dt + timedelta(hours=NEGATIVE_DELTA_LOOKAHEAD_HOURS)
    ]

    # ---------- Korrelation Fütterungen <-> Spuck-Ereignisse (0..correlation_window_hours) ----------
    corr_window_sec = correlation_window_hours * 3600.0
    neg_lookahead_sec = NEGATIVE_DELTA_LOOKAHEAD_HOURS * 3600.0

    vomit_to_prior_feedings: Dict[int, List[Tuple[float, Dict[str, Any]]]] = {}
    negative_delta_count = 0

    for v in analysis_vomits:
        prior: List[Tuple[float, Dict[str, Any]]] = []
        has_near_future = False
        for f in corr_candidates:
            if not _vomit_matches_cat(v["cat_name"], f["cat_name"]):
                continue
            delta_sec = (v["dt"] - f["dt"]).total_seconds()
            if 0.0 <= delta_sec <= corr_window_sec:
                prior.append((delta_sec / 3600.0, f))
            elif -neg_lookahead_sec <= delta_sec < 0.0:
                has_near_future = True
        if prior:
            prior.sort(key=lambda x: x[0])  # kleinstes Delta (jüngste Mahlzeit) zuerst
            vomit_to_prior_feedings[v["id"]] = prior
        elif has_near_future:
            negative_delta_count += 1

    # ---------- 2.1 Zutaten- & Protein-Trigger-Analyse ----------
    token_meta: Dict[str, Dict[str, str]] = {}
    token_feedings: Dict[str, int] = defaultdict(int)
    token_foods: Dict[str, set] = defaultdict(set)
    unmatched_feeding_count = 0
    unmatched_foods: set = set()

    for f in window_feedings:
        toks = extract_ingredient_tokens(f["food_name"], custom_synonyms=custom_synonyms)
        if not toks:
            unmatched_feeding_count += 1
            if f["food_name"]:
                unmatched_foods.add(f["food_name"])
            continue
        for tinfo in toks:
            tk = tinfo["token"]
            token_meta[tk] = tinfo
            token_feedings[tk] += 1
            token_foods[tk].add(f["food_name"])

    # Korrelierte Spuck-Ereignisse je Token (dedupliziert pro Spuck-Ereignis)
    token_vomits: Dict[str, int] = defaultdict(int)
    for v in analysis_vomits:
        priors = vomit_to_prior_feedings.get(v["id"], [])
        if not priors:
            continue
        seen_tokens_for_vomit: set = set()
        for _dh, f in priors:
            for tinfo in extract_ingredient_tokens(f["food_name"], custom_synonyms=custom_synonyms):
                tk = tinfo["token"]
                token_meta.setdefault(tk, tinfo)
                seen_tokens_for_vomit.add(tk)
        for tk in seen_tokens_for_vomit:
            token_vomits[tk] += 1

    total_window_feedings = len(window_feedings)
    total_correlated_vomits = len(vomit_to_prior_feedings)
    baseline_rate_pct = (
        round((total_correlated_vomits / total_window_feedings) * 100.0, 1)
        if total_window_feedings > 0
        else None
    )

    ingredient_items: List[Dict[str, Any]] = []
    for tk, meta in token_meta.items():
        fcnt = token_feedings.get(tk, 0)
        vcnt = token_vomits.get(tk, 0)
        if fcnt == 0 and vcnt == 0:
            continue
        rate_pct = round((vcnt / fcnt) * 100.0, 1) if fcnt > 0 else None
        lift = (
            round(rate_pct / baseline_rate_pct, 2)
            if (rate_pct is not None and baseline_rate_pct is not None and baseline_rate_pct > 0)
            else None
        )
        low_sample = fcnt < min_samples
        conf = compute_confidence(fcnt)
        ingredient_items.append({
            "token": tk,
            "label": meta["label"],
            "label_en": meta["label_en"],
            "feeding_count": fcnt,
            "vomit_count": vcnt,
            "vomit_rate_pct": rate_pct,
            "baseline_rate_pct": baseline_rate_pct,
            "lift": lift,
            "wilson_lower_pct": wilson_lower_bound_pct(vcnt, fcnt) if fcnt > 0 else 0.0,
            "low_sample": low_sample,
            "confidence": conf["level"],
            "confidence_label": conf["label_de"],
            "confidence_label_en": conf["label_en"],
            "food_examples": sorted(token_foods.get(tk, set()))[:5],
        })

    ingredient_items.sort(
        key=lambda x: (
            0 if (x["vomit_count"] > 0 and not x["low_sample"]) else (1 if x["vomit_count"] > 0 else 2),
            -(x["vomit_rate_pct"] if x["vomit_rate_pct"] is not None else -1.0),
            -x["vomit_count"],
            -x["feeding_count"],
            x["token"],
        )
    )

    ingredients_result = {
        "min_samples": min_samples,
        "baseline_rate_pct": baseline_rate_pct,
        "total_feedings": total_window_feedings,
        "total_correlated_vomits": total_correlated_vomits,
        "unmatched_feeding_count": unmatched_feeding_count,
        "unmatched_foods": sorted(unmatched_foods)[:10],
        "items": ingredient_items,
    }

    # ---------- 2.2 Latenz-Verteilung (jüngste vorherige Mahlzeit im Korrelationsfenster) ----------
    # Buckets dynamisch ans Korrelationsfenster anpassen, falls > 12 h
    latency_defs = list(DEFAULT_LATENCY_BUCKETS)
    if correlation_window_hours != DEFAULT_CORRELATION_WINDOW_HOURS:
        last_key, _lbl, hint, lo_h, _hi = latency_defs[-1]
        hi_label = f"{int(correlation_window_hours)}" if float(correlation_window_hours).is_integer() else f"{correlation_window_hours:g}"
        latency_defs[-1] = (last_key, f"{int(lo_h)}–{hi_label} h", hint, lo_h, correlation_window_hours)

    bucket_counts: Dict[str, int] = {b[0]: 0 for b in latency_defs}
    matched_deltas: List[float] = []

    for v in analysis_vomits:
        priors = vomit_to_prior_feedings.get(v["id"])
        if not priors:
            continue
        delta_h = priors[0][0]  # jüngste vorherige Mahlzeit
        matched_deltas.append(delta_h)
        for idx, (bkey, _lbl, _hint, lo_h, hi_h) in enumerate(latency_defs):
            if idx == 0:
                in_b = lo_h <= delta_h <= hi_h
            else:
                in_b = lo_h < delta_h <= hi_h
            if in_b:
                bucket_counts[bkey] += 1
                break

    matched_lat_cnt = len(matched_deltas)
    latency_buckets = []
    for bkey, blbl, bhint, lo_h, hi_h in latency_defs:
        cnt = bucket_counts[bkey]
        share = round((cnt / matched_lat_cnt) * 100.0, 1) if matched_lat_cnt > 0 else 0.0
        latency_buckets.append({
            "key": bkey,
            "label": blbl,
            "hint": bhint,
            "min_hours": lo_h,
            "max_hours": hi_h,
            "count": cnt,
            "share_pct": share,
        })

    dominant_bucket = (
        max(latency_buckets, key=lambda b: b["count"])["key"]
        if matched_lat_cnt > 0
        else None
    )

    latency_result = {
        "window_hours": correlation_window_hours,
        "total_vomits_evaluated": len(analysis_vomits),
        "matched_count": matched_lat_cnt,
        "unmatched_count": len(analysis_vomits) - matched_lat_cnt,
        "negative_delta_count": negative_delta_count,
        "excluded_non_relevant_count": excluded_non_relevant,
        "median_hours": round(float(median(matched_deltas)), 2) if matched_lat_cnt > 0 else None,
        "avg_hours": round(sum(matched_deltas) / matched_lat_cnt, 2) if matched_lat_cnt > 0 else None,
        "dominant_bucket": dominant_bucket,
        "buckets": latency_buckets,
    }

    # ---------- 2.3 Nüchtern-Erbrechen-Detektor (bile_grass vs. letzte Hauptmahlzeit) ----------
    bile_vomits = [v for v in window_vomits_all if v["vomit_type"] in fasting_key_set]
    fasting_events: List[Dict[str, Any]] = []
    fasting_count = 0
    no_prior_feeding_count = 0
    fasting_gaps: List[float] = []
    evaluated_gaps: List[float] = []
    hour_counts: Dict[int, int] = defaultdict(int)
    weekday_counts: Dict[int, int] = defaultdict(int)
    slot_counts: Dict[str, int] = defaultdict(int)

    for v in bile_vomits:
        last_meal_dt: Optional[datetime] = None
        for f in primary_meals_all:
            if f["dt"] > v["dt"]:
                break  # primary_meals_all ist chronologisch aufsteigend sortiert
            if not _vomit_matches_cat(v["cat_name"], f["cat_name"]):
                continue
            last_meal_dt = f["dt"]

        if last_meal_dt is None:
            no_prior_feeding_count += 1
            fasting_events.append({
                "timestamp": v["timestamp"],
                "cat_name": v["cat_name"],
                "vomit_type": v["vomit_type"],
                "hours_since_last_feeding": None,
                "is_fasting": False,
                "status": "no_prior_feeding",
            })
            continue

        gap_h = (v["dt"] - last_meal_dt).total_seconds() / 3600.0
        evaluated_gaps.append(gap_h)
        is_fasting = gap_h >= fasting_threshold_hours
        if is_fasting:
            fasting_count += 1
            fasting_gaps.append(gap_h)
            hour_counts[v["dt"].hour] += 1
            weekday_counts[v["dt"].weekday()] += 1
            slot_counts[_slot_for_hour(v["dt"].hour)] += 1

        fasting_events.append({
            "timestamp": v["timestamp"],
            "cat_name": v["cat_name"],
            "vomit_type": v["vomit_type"],
            "hours_since_last_feeding": round(gap_h, 2),
            "is_fasting": is_fasting,
            "status": "fasting" if is_fasting else "normal",
        })

    total_bile = len(bile_vomits)
    evaluated_bile = total_bile - no_prior_feeding_count
    fasting_share_pct = round((fasting_count / total_bile) * 100.0, 1) if total_bile > 0 else None
    fasting_share_eval_pct = round((fasting_count / evaluated_bile) * 100.0, 1) if evaluated_bile > 0 else None
    fasting_alert = fasting_count >= 2 and (fasting_share_eval_pct or 0.0) >= 40.0
    thr_txt = f"{int(fasting_threshold_hours)}" if float(fasting_threshold_hours).is_integer() else f"{fasting_threshold_hours:g}"
    fasting_hint = (
        f"Häufiges Galle-/Schaum-Erbrechen nach langen Futterpausen (≥ {thr_txt} h) – "
        "spätere Abendmahlzeit oder kleinere Zwischenmahlzeiten prüfen."
        if fasting_alert
        else None
    )

    fasting_result = {
        "threshold_hours": fasting_threshold_hours,
        "fasting_keys": list(effective_fasting_keys),
        "total_bile_events": total_bile,
        "evaluated_events": evaluated_bile,
        "fasting_count": fasting_count,
        "no_prior_feeding_count": no_prior_feeding_count,
        "fasting_share_pct": fasting_share_pct,
        "fasting_share_evaluated_pct": fasting_share_eval_pct,
        "avg_gap_hours": round(sum(fasting_gaps) / len(fasting_gaps), 2) if fasting_gaps else None,
        "median_gap_hours": round(float(median(fasting_gaps)), 2) if fasting_gaps else None,
        "typical_hours": [
            {"hour": h, "count": c}
            for h, c in sorted(hour_counts.items(), key=lambda x: (-x[1], x[0]))[:4]
        ],
        "typical_weekdays": [
            {"weekday": w, "count": c}
            for w, c in sorted(weekday_counts.items(), key=lambda x: (-x[1], x[0]))[:4]
        ],
        "typical_slots": [
            {"slot": s, "count": c}
            for s, c in sorted(slot_counts.items(), key=lambda x: (-x[1], x[0]))
        ],
        "alert": fasting_alert,
        "hint": fasting_hint,
        "events": list(reversed(fasting_events))[:10],
    }

    # ---------- 2.4 Relative Risikoberechnung (Normalisierte Spuck-Rate pro Sorte & Marke) ----------
    food_feed_counts: Dict[Tuple[str, str, str], int] = defaultdict(int)
    brand_feed_counts: Dict[str, int] = defaultdict(int)
    for f in window_feedings:
        fkey = (f["manufacturer_name"], f["food_name"], f["kind"])
        food_feed_counts[fkey] += 1
        brand_feed_counts[f["manufacturer_name"]] += 1

    food_vomit_counts: Dict[Tuple[str, str, str], int] = defaultdict(int)
    brand_vomit_counts: Dict[str, int] = defaultdict(int)
    for v in analysis_vomits:
        priors = vomit_to_prior_feedings.get(v["id"], [])
        if not priors:
            continue
        seen_foods: set = set()
        seen_brands: set = set()
        for _dh, f in priors:
            seen_foods.add((f["manufacturer_name"], f["food_name"], f["kind"]))
            seen_brands.add(f["manufacturer_name"])
        for fk in seen_foods:
            food_vomit_counts[fk] += 1
        for bk in seen_brands:
            brand_vomit_counts[bk] += 1

    def _build_risk_row(feed_cnt: int, vomit_cnt: int) -> Dict[str, Any]:
        if feed_cnt > 0:
            rate_per_feeding = round(vomit_cnt / feed_cnt, 4)
            rate_per_10 = round((vomit_cnt / feed_cnt) * 10.0, 2)
            rate_pct = round((vomit_cnt / feed_cnt) * 100.0, 1)
            wilson_lo = wilson_lower_bound_pct(vomit_cnt, feed_cnt)
        else:
            rate_per_feeding = None
            rate_per_10 = None
            rate_pct = None
            wilson_lo = 0.0
        low_sample = feed_cnt < min_samples
        conf = compute_confidence(feed_cnt)
        return {
            "feeding_count": feed_cnt,
            "vomit_count": vomit_cnt,
            "rate_per_feeding": rate_per_feeding,
            "rate_per_10_feedings": rate_per_10,
            "rate_pct": rate_pct,
            "wilson_lower_pct": wilson_lo,
            "low_sample": low_sample,
            "reliability": "low_sample" if low_sample else "sufficient",
            "confidence": conf["level"],
            "confidence_label": conf["label_de"],
            "confidence_label_en": conf["label_en"],
        }

    risk_by_food: List[Dict[str, Any]] = []
    for (mname, fname, fkind) in set(food_feed_counts.keys()) | set(food_vomit_counts.keys()):
        fcnt = food_feed_counts.get((mname, fname, fkind), 0)
        vcnt = food_vomit_counts.get((mname, fname, fkind), 0)
        if fcnt == 0 and vcnt == 0:
            continue
        risk_by_food.append({
            "manufacturer_name": mname,
            "food_name": fname,
            "kind": fkind,
            **_build_risk_row(fcnt, vcnt),
        })

    risk_by_food.sort(
        key=lambda x: (
            0 if (x["vomit_count"] > 0 and not x["low_sample"]) else (1 if x["vomit_count"] > 0 else 2),
            -(x["rate_pct"] if x["rate_pct"] is not None else -1.0),
            -x["wilson_lower_pct"],
            -x["vomit_count"],
            -x["feeding_count"],
            x["manufacturer_name"].lower(),
            x["food_name"].lower(),
        )
    )

    risk_by_brand: List[Dict[str, Any]] = []
    for mname in set(brand_feed_counts.keys()) | set(brand_vomit_counts.keys()):
        fcnt = brand_feed_counts.get(mname, 0)
        vcnt = brand_vomit_counts.get(mname, 0)
        if fcnt == 0 and vcnt == 0:
            continue
        risk_by_brand.append({
            "manufacturer_name": mname,
            **_build_risk_row(fcnt, vcnt),
        })

    risk_by_brand.sort(
        key=lambda x: (
            0 if (x["vomit_count"] > 0 and not x["low_sample"]) else (1 if x["vomit_count"] > 0 else 2),
            -(x["rate_pct"] if x["rate_pct"] is not None else -1.0),
            -x["wilson_lower_pct"],
            -x["vomit_count"],
            -x["feeding_count"],
            x["manufacturer_name"].lower(),
        )
    )

    relative_risk_result = {
        "min_samples": min_samples,
        "by_food": risk_by_food,
        "by_brand": risk_by_brand,
    }

    # ---------- 2.5 Rolling-Window-Trend (7 / 30 / 90 Tage, Tierarzt-Frühwarnsystem) ----------
    # Immer auf vollständiger Historie bis trend_anchor (unabhängig vom days-Filter)
    trend_anchor = now_dt if (now is not None or date_to is None) else date_to
    trend_upper = trend_anchor if now is not None else upper_dt

    rel_dts_by_cat: Dict[str, List[datetime]] = defaultdict(list)
    all_dts_by_cat: Dict[str, List[datetime]] = defaultdict(list)
    all_rel_dts: List[datetime] = []
    all_total_dts: List[datetime] = []

    for v in all_vomits:
        if v["dt"] > trend_upper:
            continue
        all_total_dts.append(v["dt"])
        if v["relevant"]:
            all_rel_dts.append(v["dt"])
        if not v["is_unknown"]:
            all_dts_by_cat[v["cat_name"]].append(v["dt"])
            if v["relevant"]:
                rel_dts_by_cat[v["cat_name"]].append(v["dt"])

    if target_cat_name is not None:
        trend_pet_names = [target_cat_name]
    else:
        ordered_active = [c["name"] for c in active_cats.values()]
        extra_hist = sorted(
            n for n in all_dts_by_cat.keys()
            if n not in active_names and not hide_deleted
        )
        trend_pet_names = ordered_active + extra_hist

    status_rank = {"spike": 0, "elevated": 1, "normal": 2, "insufficient_data": 3}
    per_pet_trends: List[Dict[str, Any]] = []
    active_by_name = {c["name"]: c for c in active_cats.values()}

    for pname in trend_pet_names:
        has_hist = pname in feeding_cats_seen or len(all_dts_by_cat.get(pname, ())) > 0
        rel_stats = _compute_rolling_bucket(rel_dts_by_cat.get(pname, []), trend_anchor, trend_upper, has_hist)
        all_stats = _compute_rolling_bucket(all_dts_by_cat.get(pname, []), trend_anchor, trend_upper, has_hist)
        primary = all_stats if include_non_relevant else rel_stats
        cat_meta = active_by_name.get(pname)
        per_pet_trends.append({
            "cat_id": cat_meta["id"] if cat_meta else None,
            "cat_name": pname,
            "active": cat_meta is not None,
            **primary,
            "relevant": rel_stats,
            "all": all_stats,
        })

    per_pet_trends.sort(key=lambda x: (status_rank.get(x["status"], 9), -(x["ratio"] or 0.0), -x["count_30d"], x["cat_name"].lower()))

    has_any_data = bool(all_feedings_unfiltered_kind or all_vomits)
    overall_rel = _compute_rolling_bucket(all_rel_dts, trend_anchor, trend_upper, has_any_data)
    overall_all = _compute_rolling_bucket(all_total_dts, trend_anchor, trend_upper, has_any_data)
    overall_primary = overall_all if include_non_relevant else overall_rel

    rolling_trends_result = {
        "anchor": trend_anchor.isoformat(timespec="seconds"),
        "windows_days": [7, 30, 90],
        "mode": "all" if include_non_relevant else "relevant",
        "overall": {
            **overall_primary,
            "relevant": overall_rel,
            "all": overall_all,
        },
        "per_pet": per_pet_trends,
    }

    data_quality_result = compute_data_quality(
        conn,
        animal_id=animal_filter["id"] if animal_filter else None,
        cat_name=target_cat_name,
        days=window_days if window_days is not None else "all",
        negative_delta_count=negative_delta_count,
        tz=tz,
        now=now,
    )

    return {
        "generated_at": generated_at,
        "disclaimer": DISCLAIMER_DE,
        "filters": {
            "kind": kind_norm,
            "animal_id": animal_filter["id"] if animal_filter else None,
            "cat_name": target_cat_name,
            "days": window_days if window_days is not None else "all",
            "hide_deleted": bool(hide_deleted),
            "include_non_relevant": bool(include_non_relevant),
            "include_unknown": bool(include_unknown),
            "min_samples": min_samples,
            "fasting_threshold_hours": fasting_threshold_hours,
            "correlation_window_hours": correlation_window_hours,
            "tz": tz,
        },
        "summary": {
            "feeding_count": total_window_feedings,
            "unknown_vomit_excluded": unknown_excluded,
            "vomit_count_all": len(window_vomits_all),
            "vomit_count_evaluated": len(analysis_vomits),
            "vomit_count_correlated": total_correlated_vomits,
            "baseline_rate_pct": baseline_rate_pct,
        },
        "data_quality": data_quality_result,
        "ingredients": ingredients_result,
        "latency": latency_result,
        "fasting": fasting_result,
        "relative_risk": relative_risk_result,
        "rolling_trends": rolling_trends_result,
    }
