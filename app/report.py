"""
report.py – Bericht-Export im Look der App.
Ablage: app/report.py

GET /api/export/report
  kinds      Kategorien, kommagetrennt: food,snack,drink,vomit,health   (Mehrfachauswahl)
  animals    Tier-IDs, kommagetrennt (fehlt der Parameter: alle Tiere)
  unknown    1 = Spuck-Ereignisse ohne Tierzuordnung ("Unbekannt") einschliessen
  days       Zeitraum in Tagen (Standard 30)   ODER   date_from + date_to (YYYY-MM-DD)
  mode       split = nach Kategorien getrennt (Standard) | mixed = zeitlich gemischt
  lang       de | en (Standard: Spracheinstellung der App)
  cc         Tierfarben der App, z. B. "1-f4b183,2-a8d5ba"

Das Alter eines Tieres steht genau einmal im Tierkopf (Stand: Tag des Exports).
Dieses Modul stellt ausserdem BASE_CSS, FONT_LINK und HERO_CAT bereit, damit auch der
bestehende Standard-Bericht (main.py) im selben Design erscheint.
"""
import html
import json
import math
import os
import re
import sqlite3
from datetime import date, datetime, timedelta
from typing import Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse, Response

try:
    from weasyprint import HTML
    HAVE_PDF = True
except Exception:  # WeasyPrint (und seine Systembibliotheken) nicht installiert: HTML-Bericht funktioniert weiter
    HAVE_PDF = False

try:
    from app.extras import vomit_label, max_score
except ImportError:  # Start ohne Paketstruktur
    from extras import vomit_label, max_score

try:
    from app.export_all import build_zip
except ImportError:  # Start ohne Paketstruktur
    from export_all import build_zip

try:
    from app.analytics_intolerance import compute_intolerance_analytics
    from app.analytics_quality import compute_health_signals, compute_stool_metrics_for_cat
    from app.events import EVENT_TYPE_LABELS_DE, EVENT_TYPE_LABELS_EN, query_overlay_events
except ImportError:  # Start ohne Paketstruktur
    from analytics_intolerance import compute_intolerance_analytics
    from analytics_quality import compute_health_signals, compute_stool_metrics_for_cat
    from events import EVENT_TYPE_LABELS_DE, EVENT_TYPE_LABELS_EN, query_overlay_events

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")
router = APIRouter(prefix="/api/export")

KIND_KEYS = ("food", "snack", "drink")
ALL_KINDS = KIND_KEYS + ("meds", "vomit", "stool", "finding", "health", "hgraph", "vacc", "treat")
DEFAULT_COLORS = ["#f4b183", "#a8d5ba", "#b9a8e8", "#f2a7c3", "#9fcbe8", "#e8d08a"]
esc = html.escape


def app_name() -> str:
    return os.environ.get("APP_NAME", "MeowMetrics")


# --- Design (entspricht der App: warme Farben, Fraunces + Inter, runde Karten) ---------

FONT_LINK = ('<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600'
             '&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">'
             '<link rel="icon" type="image/svg+xml" href="/static/favicon.svg?v=2">'
             '<link rel="shortcut icon" href="/favicon.ico">')

HERO_CAT = ("<svg class='cat' viewBox='0 0 120 90' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'>"
            "<path d='M20 90V46C20 34 24 24 30 18L28 4L46 14C54 12 66 12 74 14L92 4L90 18C96 24 100 34 100 46V90Z' fill='#fff1e4'/>"
            "<path d='M33 14l1 6-5 3zM87 14l-1 6 5 3z' fill='#f3b9a6'/>"
            "<path d='M38 52q5-7 11 0M71 52q5-7 11 0' fill='none' stroke='#5a3a2e' stroke-width='3' stroke-linecap='round'/>"
            "<path d='M55 61h10l-5 6z' fill='#d9674a'/>"
            "<path d='M60 67q-3 5-9 3M60 67q3 5 9 3' fill='none' stroke='#5a3a2e' stroke-width='2.4' stroke-linecap='round'/>"
            "<path d='M22 58l-14-3M22 64l-14 3M98 58l14-3M98 64l14 3' stroke='#5a3a2e' stroke-width='1.8' stroke-linecap='round'/>"
            "<circle cx='34' cy='62' r='6' fill='#f7b8a8' opacity='.6'/><circle cx='86' cy='62' r='6' fill='#f7b8a8' opacity='.6'/></svg>")

BASE_CSS = """
:root{--bg:#fbf5ee;--card:#fffdfa;--ink:#2d2420;--mut:#85746a;--line:#eddfd2;--acc:#c8563a;--onacc:#fff;--accs:#fbe6dd;
--good:#3f8f5f;--goods:#e1f1e3;--ok:#5a7fb8;--oks:#e5edf8;--bad:#c2453b;--bads:#fbe3df;--hg1:#f9dcc7;--hg2:#f6cfd3}
@page{size:A4 portrait;margin:12mm}
*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:500 12px/1.45 Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg);margin:0;padding:18px;-webkit-font-smoothing:antialiased}
.wrap{max-width:900px;margin:0 auto}
h1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:600;margin:0;color:var(--ink)}
.no-print{background:var(--card);border:1px solid var(--line);color:var(--ink);padding:10px 14px;border-radius:16px;margin:0 auto 16px;max-width:900px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.no-print .hint{color:var(--mut);margin-left:8px}
.btn{background:var(--acc);color:var(--onacc);border:0;padding:9px 14px;border-radius:12px;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}
.btn.gh{background:var(--accs);color:var(--acc)}
.hero{position:relative;overflow:hidden;min-height:112px;padding:20px 140px 18px 22px;border-radius:22px;background:linear-gradient(135deg,var(--hg1),var(--hg2));border:1px solid var(--line);margin-bottom:16px}
.hero h1{font-size:24px;line-height:1.15}
.hero .meta{color:var(--ink);opacity:.75;margin-top:6px;font-size:12px}
.hero .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.hero .cat{position:absolute;right:20px;bottom:-2px;width:96px;height:72px}
.chip{display:inline-block;padding:3px 10px;border-radius:999px;background:rgba(255,253,250,.75);border:1px solid var(--line);font-weight:600;font-size:11px}
h2{font-size:16px;margin:20px 0 10px}
.meta{color:var(--mut);font-size:11.5px;margin-bottom:12px}
.kpi-grid{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px}
.kpi{flex:1 1 120px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 13px}
.kpi .label{font-size:11px;color:var(--mut)}
.kpi .val{font:600 21px/1.2 Fraunces,Georgia,serif;margin-top:2px}
.kpi .val small{font:500 11px Inter,sans-serif;color:var(--mut)}
table{width:100%;border-collapse:separate;border-spacing:0;margin:0 0 14px;font-size:11px;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}
th,td{padding:7px 9px;text-align:left;vertical-align:top;border-top:1px solid var(--line)}
thead th{border-top:0;background:var(--accs);color:var(--acc);font-weight:600}
tr{break-inside:avoid}
.muted{color:var(--mut)}
.pill{display:inline-block;padding:2px 9px;border-radius:8px;font-weight:600;font-size:10.5px;white-space:nowrap}
.pill.good{background:var(--goods);color:var(--good)}.pill.ok{background:var(--oks);color:var(--ok)}
.pill.bad{background:var(--bads);color:var(--bad)}.pill.neutral{background:#f3ebe2;color:var(--mut)}
@media print{body{background:#fff;padding:0}.no-print{display:none!important}}
"""

REPORT_CSS = BASE_CSS + """
h3{font-size:14px;margin:16px 0 8px;break-after:avoid}
.pet{margin-bottom:22px}
.pet+.pet{break-before:page;padding-top:4px}
.pethead{display:flex;align-items:center;gap:14px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:12px 16px;margin-bottom:6px;break-after:avoid}
.pethead h2{margin:0;font-size:20px}
.pethead .sub{color:var(--mut);margin-top:2px}
.av{flex:none;width:46px;height:46px;display:block}
.sum{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}
.nw{white-space:nowrap}
.fields{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start}
.fcard{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 13px;break-inside:avoid}
.fcard h4{margin:0 0 4px;font:600 13px Fraunces,Georgia,serif}
.fcard .big{font:600 22px Fraunces,Georgia,serif}
.fcard .stats{display:flex;flex-wrap:wrap;gap:4px 12px;color:var(--mut);font-size:10.5px;margin-top:2px}
.spark{display:block;width:100%;height:auto;margin:6px 0}
.fcard table{margin:6px 0 0;font-size:10.5px;border-radius:8px}
.fcard th,.fcard td{padding:4px 7px}
.foot{color:var(--mut);font-size:10.5px;text-align:center;margin:18px 0 0}
@media (max-width:640px){.fields{grid-template-columns:1fr}.hero{padding-right:22px}.hero .cat{display:none}}
@media print{.fields{grid-template-columns:1fr 1fr}.hero .cat{display:block}}
"""

REPORT_CSS += """
.emerg{border:2px solid var(--bad);background:var(--bads);border-radius:14px;padding:10px 14px;margin:0 0 12px;break-inside:avoid}
.emerg h3{margin:0 0 6px;font-size:13px;color:var(--bad)}.ek{font-size:11.5px;white-space:pre-wrap;margin-top:2px}
.intol{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 14px;margin:0 0 12px;break-inside:avoid}
.intol h4{margin:0 0 6px;font:600 13px Fraunces,Georgia,serif}
.intol-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px 14px;font-size:11px;margin-bottom:6px}
.intol-blk{padding-top:4px}
.intol-blk strong{display:block;font-size:11px;margin-bottom:3px}
.intol-disc{font-size:10px;color:var(--mut);margin:6px 0 0}
.intol-help{font-size:10px;color:var(--mut);margin:0 0 4px;line-height:1.3;font-weight:400}
.intol table{margin:4px 0 0;font-size:10.5px;border-radius:8px}
.intol th,.intol td{padding:4px 7px}
@media (max-width:640px){.intol-grid{grid-template-columns:1fr}}
"""

# --- Texte ---------------------------------------------------------------------------------

TXT = {
    "de": dict(
        title="Bericht", created="Erstellt am", period="Zeitraum", animals="Tiere",
        kinds=dict(food="Futter", snack="Snacks", drink="Getränke", meds="Präparate", vomit="Spucken", stool="Kot", finding="Auffälligkeiten", health="Messwerte", hgraph="Gesundheitsgraphen", vacc="Impfstatus", treat="Behandlungen"),
        vet="Tierarzt", health_title="Gesundheit", v_vaccine="Impfung", v_given="Gegeben", v_until="Gültig bis", v_status="Status", v_valid="gültig", v_soon="läuft bald ab", v_expired="abgelaufen", v_none="Keine Impfungen eingetragen.", v_days_left="noch {n} Tage", v_days_ago="seit {n} Tagen",
        fkind=dict(skin="Haut", wound="Wunde", ear="Ohren", other="Sonstiges"), flags=dict(blood="Blut", mucus="Schleim", worms="Würmer", straining="Pressen"),
        bristol_l=["Harte, einzelne Klümpchen", "Klumpige Wurst", "Wurst mit Rissen", "Glatte, weiche Wurst", "Weiche Klümpchen", "Breiig", "Flüssig"],
        bristol="Bristol", location="Stelle", photos="Fotos", detail="Details",
        t_active="aktiv", t_done="abgeschlossen", t_start="Start", t_end="Ende", t_interval="Intervall", t_every="alle {n} Std.",
        t_none_interval="kein festes Intervall", t_notes="Anweisungen", t_type="Art", t_desc="Beschreibung", t_nologs="Keine Log-Einträge.", t_logs="Einträge",
        med="Präparat", dose="Dosis", with_food="mit Fütterung",
        species=dict(cat="Katze", dog="Hund"), born="geboren am", age="Alter am Exporttag", no_birthday="Geburtstag nicht eingetragen",
        unknown="Unbekannt", unknown_note="Spuck-Ereignisse ohne Tierzuordnung",
        time="Zeitpunkt", item="Hersteller & Sorte", rating="Bewertung", note="Notiz", category="Kategorie",
        before="Davor gefüttert (12 h, ohne Getränke)", none_before="keine Mahlzeit gefunden",
        none_entries="Keine Einträge im Zeitraum.", no_values="Keine Werte im Zeitraum.", last_known="Zuletzt gemessen",
        value="Wert", last="Zuletzt", change="Veränderung", min="Min", max="Max", count="Messungen",
        entries=("Eintrag", "Einträge"), scale="Bewertungsskala", print_btn="🖨️ Als PDF speichern / Drucken", close="Schließen",
        hint="Wähle im Druckdialog „Als PDF speichern“.", days="Tage",
        years=("Jahr", "Jahre"), months=("Monat", "Monate"), day_words=("Tag", "Tage"),
        footer="Dient der Dokumentation und ersetzt keine tierärztliche Beratung.", relevant="futterrelevant",
        timeline="Zeitverlauf", details="Details", total="gesamt", dfmt="%d.%m.%Y %H:%M", dshort="%d.%m.%Y",
    ),
    "en": dict(
        title="Report", created="Created on", period="Period", animals="Animals",
        kinds=dict(food="Food", snack="Snacks", drink="Drinks", meds="Medication", vomit="Vomiting", stool="Stool", finding="Observations", health="Measurements", hgraph="Health charts", vacc="Vaccinations", treat="Treatments"),
        vet="Vet", health_title="Health", v_vaccine="Vaccine", v_given="Given", v_until="Valid until", v_status="Status", v_valid="valid", v_soon="expires soon", v_expired="expired", v_none="No vaccinations recorded.", v_days_left="{n} days left", v_days_ago="{n} days ago",
        fkind=dict(skin="Skin", wound="Wound", ear="Ears", other="Other"), flags=dict(blood="Blood", mucus="Mucus", worms="Worms", straining="Straining"),
        bristol_l=["Hard lumps", "Lumpy sausage", "Sausage with cracks", "Smooth, soft sausage", "Soft blobs", "Mushy", "Liquid"],
        bristol="Bristol", location="Location", photos="Photos", detail="Details",
        t_active="active", t_done="completed", t_start="Start", t_end="End", t_interval="Interval", t_every="every {n} h",
        t_none_interval="no fixed interval", t_notes="Instructions", t_type="Type", t_desc="Description", t_nologs="No log entries.", t_logs="entries",
        med="Medication", dose="Dose", with_food="with feeding",
        species=dict(cat="Cat", dog="Dog"), born="born on", age="Age on export day", no_birthday="Birthday not set",
        unknown="Unknown", unknown_note="Vomiting incidents without an assigned animal",
        time="Time", item="Brand & variety", rating="Rating", note="Notes", category="Category",
        before="Fed before (12 h, excl. drinks)", none_before="no meal found",
        none_entries="No entries in this period.", no_values="No values in this period.", last_known="Last measured",
        value="Value", last="Latest", change="Change", min="Min", max="Max", count="Measurements",
        entries=("entry", "entries"), scale="Rating scale", print_btn="🖨️ Save as PDF / Print", close="Close",
        hint="Choose “Save as PDF” in the print dialog.", days="days",
        years=("year", "years"), months=("month", "months"), day_words=("day", "days"),
        footer="For documentation only; does not replace veterinary advice.", relevant="food-related",
        timeline="Timeline", details="Details", total="total", dfmt="%Y-%m-%d %H:%M", dshort="%Y-%m-%d",
    ),
}


EXTRA = {
    "de": dict(lifestyle=dict(indoor="Hauskatze", occasional="Hauskatze (gelegentlich Freigang)", outdoor="Freigänger"), emerg="Notfall-Info", allergies="Allergien / Unverträglichkeiten",
               conditions="Chronische Diagnosen / Vorerkrankungen", permanent_meds="Dauerhafte Medikation & Hinweise", v_planned="geplant", v_noexp="kein Ablauf",
               intol_h_trend="Spuck-Ereignisse der letzten 7/30/90 Tage; \u201eErh\u00f6ht/Sprung\u201c = deutlich h\u00e4ufiger als im eigenen 90-Tage-Durchschnitt.",
               intol_h_latency="Zeit von der letzten Mahlzeit bis zum Spucken: 0\u20131 h oft Schlingen/zu kalt, 1\u20134 h Magenreizung, 4\u201312 h verz\u00f6gerte Reaktion.",
               intol_h_fasting="Galle/Schaum-Spucken ab 10 h nach der letzten Mahlzeit weist auf zu lange Futterpausen hin (z. B. \u00fcber Nacht).",
               intol_h_ing="Zutaten aus den Sortennamen; Zahl = Spucken / F\u00fctterungen mit dieser Zutat. Bei wenigen F\u00fctterungen kaum aussagekr\u00e4ftig.",
               intol_h_risk="Spucken je 10 F\u00fctterungen der Sorte (vergleichbar trotz unterschiedlicher H\u00e4ufigkeit); geringe Fallzahl = weniger als 5 F\u00fctterungen.",
               intol_title="Spuck- & Unverträglichkeits-Analyse", intol_trend="Häufigkeitstrend (7 / 30 / 90 Tage)", intol_latency="Latenz Fütterung → Spucken (0–12 h)",
               intol_fasting="Nüchtern-Erbrechen (Galle / Schaum, ≥ 10 h Pause)", intol_ing="Zutaten- & Protein-Trigger", intol_risk="Relative Spuck-Rate je Sorte",
               intol_rate="Rate", intol_per10="je 10 Fütt.", intol_low="geringe Fallzahl", intol_median="Median", intol_fasting_hit="Nüchtern-Auffälligkeiten",
               intol_no_prior="ohne vorherige Mahlzeit", intol_disc="Statistische Korrelationen und Raten sind Entscheidungshilfen für Haushalt und Tierarztgespräch – keine medizinische Diagnose.",
               intol_spike="Erhöht (Sprung)", intol_elevated="Leicht erhöht", intol_normal="Normal", intol_insuff="Wenig Daten",
               intol_d7="7 T.", intol_d30="30 T.", intol_d90="90 T.", intol_more="häufiger als in den letzten 90 Tagen"),
    "en": dict(lifestyle=dict(indoor="Indoor cat", occasional="Mostly indoor (occasional outdoor)", outdoor="Outdoor cat"), emerg="Emergency info", allergies="Allergies / intolerances",
               conditions="Chronic diagnoses / pre-existing conditions", permanent_meds="Permanent medication & notes", v_planned="planned", v_noexp="no expiry",
               intol_h_trend="Vomiting events in the last 7/30/90 days; \u201cElevated/Spike\u201d = clearly more frequent than the pet's own 90-day average.",
               intol_h_latency="Time from the last meal to vomiting: 0\u20131 h often gulping/too cold, 1\u20134 h stomach irritation, 4\u201312 h delayed reaction.",
               intol_h_fasting="Bile/foam vomiting 10 h or more after the last meal points to overly long fasting gaps (e.g. overnight).",
               intol_h_ing="Ingredients taken from variety names; number = vomiting / feedings with that ingredient. Little meaning with few feedings.",
               intol_h_risk="Vomiting per 10 feedings of the variety (comparable despite different frequency); low sample = fewer than 5 feedings.",
               intol_title="Vomiting & Intolerance Analysis", intol_trend="Frequency trend (7 / 30 / 90 days)", intol_latency="Latency feeding → vomiting (0–12 h)",
               intol_fasting="Fasting vomiting (bile / foam, ≥ 10 h gap)", intol_ing="Ingredient & protein triggers", intol_risk="Relative vomiting rate per variety",
               intol_rate="Rate", intol_per10="per 10 feedings", intol_low="low sample", intol_median="Median", intol_fasting_hit="Fasting alerts",
               intol_no_prior="no prior meal", intol_disc="Statistical correlations and rates support household and veterinary discussions – not a medical diagnosis.",
               intol_spike="Spike", intol_elevated="Elevated", intol_normal="Normal", intol_insuff="Insufficient data",
               intol_d7="7d", intol_d30="30d", intol_d90="90d", intol_more="more frequent than in the last 90 days"),
}


def _db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def _num(x: float, lang: str) -> str:
    s = f"{x:.2f}".rstrip("0").rstrip(".")
    s = "0" if s in ("", "-0") else s
    return s.replace(".", ",") if lang == "de" else s


def _ent(n: int, t: dict) -> str:
    return t["entries"][0 if n == 1 else 1]


def _cls(ratio: float) -> str:
    return "good" if ratio >= 0.83 else ("ok" if ratio >= 0.6 else "bad")


def _age(b: date, today: date, t: dict) -> str:
    y, m = today.year - b.year, today.month - b.month
    if today.day < b.day:
        m -= 1
    if m < 0:
        y, m = y - 1, m + 12
    if y < 0:
        return ""
    w = lambda n, pair: f"{n} {pair[0] if n == 1 else pair[1]}"
    if y > 0:
        return w(y, t["years"]) + (", " + w(m, t["months"]) if m else "")
    if m > 0:
        return w(m, t["months"])
    return w(max(0, (today - b).days), t["day_words"])


def _fmt_dt(s: str, t: dict) -> str:
    try:
        return datetime.fromisoformat(s).strftime(t["dfmt"])
    except (ValueError, TypeError):
        return s or ""


def _nice_ticks(lo: float, hi: float, n: int = 4) -> list:
    if hi == lo:
        lo, hi = lo - 1, hi + 1
    raw = (hi - lo) / n
    mag = 10 ** math.floor(math.log10(raw))
    step = next(m * mag for m in (1, 2, 2.5, 5, 10) if m * mag >= raw)
    v, out = math.floor(lo / step + 1e-9) * step, []
    for _ in range(30):
        out.append(round(v, 6))
        if v >= hi - 1e-9:
            break
        v += step
    return out


def _chart(pts, unit: str, lang: str, band=None) -> str:
    """Liniendiagramm mit Achsen. pts = [(datetime, value)], mindestens 2 Punkte, aufsteigend."""
    if len(pts) < 2:
        return ""
    W, H, L, R, T, B = 360, 170, 40, 12, 12, 24
    t0, t1 = pts[0][0].timestamp(), pts[-1][0].timestamp()
    if t0 == t1:
        t0, t1 = t0 - 43200, t1 + 43200
    ys = [v for _, v in pts]
    lo, hi = min(ys), max(ys)
    if band:
        lo, hi = min(lo, band[0] - 0.2), max(hi, band[1] + 0.2)
    ticks = _nice_ticks(lo, hi)
    y0, y1 = ticks[0], ticks[-1]
    sx = lambda t: L + (t - t0) / (t1 - t0) * (W - L - R)
    sy = lambda v: T + (1 - (v - y0) / (y1 - y0)) * (H - T - B)
    long_range = (t1 - t0) > 3e7
    fmt = (lambda t: datetime.fromtimestamp(t).strftime("%m/%y")) if long_range else (
        (lambda t: datetime.fromtimestamp(t).strftime("%d.%m.")) if lang == "de" else (lambda t: datetime.fromtimestamp(t).strftime("%m-%d")))
    line = " ".join(f"{sx(d.timestamp()):.1f},{sy(v):.1f}" for d, v in pts)
    lx, ly = sx(pts[-1][0].timestamp()), sy(pts[-1][1])
    out = [f'<svg class="spark" viewBox="0 0 {W} {H}" aria-hidden="true">']
    if band:
        out.append(f'<rect x="{L}" y="{sy(band[1]):.1f}" width="{W - L - R}" height="{sy(band[0]) - sy(band[1]):.1f}" fill="rgba(63,143,95,.14)"/>')
    for v in ticks:
        out.append(f'<line x1="{L}" x2="{W - R}" y1="{sy(v):.1f}" y2="{sy(v):.1f}" stroke="#eddfd2" stroke-width="1"/>'
                   f'<text x="{L - 5}" y="{sy(v) + 3.5:.1f}" text-anchor="end" font-size="10" fill="#85746a">{_num(v, lang)}</text>')
    for i in range(4):
        t = t0 + (t1 - t0) * i / 3
        anchor = "start" if i == 0 else ("end" if i == 3 else "middle")
        out.append(f'<text x="{sx(t):.1f}" y="{H - 7}" text-anchor="{anchor}" font-size="10" fill="#85746a">{fmt(t)}</text>')
    out.append(f'<polygon points="{sx(t0):.1f},{sy(y0):.1f} {line} {lx:.1f},{sy(y0):.1f}" fill="#c8563a" opacity=".10"/>')
    out.append(f'<polyline fill="none" stroke="#c8563a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="{line}"/>')
    if len(pts) <= 45:
        out += [f'<circle cx="{sx(d.timestamp()):.1f}" cy="{sy(v):.1f}" r="2.8" fill="#fff" stroke="#c8563a" stroke-width="1.8"/>' for d, v in pts]
    out.append(f'<circle cx="{lx:.1f}" cy="{ly:.1f}" r="4.5" fill="#c8563a"/>'
               f'<text x="{min(lx, W - R - 3):.1f}" y="{ly - 8:.1f}" text-anchor="end" font-size="11" font-weight="700" fill="#2d2420">{_num(pts[-1][1], lang)}</text></svg>')
    return "".join(out)


def _band(name: str, unit: str, species: str):
    """Grober Normalbereich für Temperatur (nur zur Orientierung)."""
    if "temp" in name.lower() or unit == "°C":
        return (37.5, 39.2) if species == "dog" else (38.0, 39.2)
    return None


def _avatar(letter: str, color: str, dog: bool = False) -> str:
    """Avatar wie in der App: Kreis mit Initiale und Katzen-/Hundeohren (als SVG, damit es auch im PDF stimmt)."""
    ears = ("<ellipse cx='8' cy='27' rx='5.5' ry='11' transform='rotate(12 8 27)'/><ellipse cx='44' cy='27' rx='5.5' ry='11' transform='rotate(-12 44 27)'/>"
            if dog else "<polygon points='8,22 10,4 25,12'/><polygon points='44,22 42,4 27,12'/>")
    return (f"<svg class='av' viewBox='0 0 52 52' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'><g fill='{color}'>{ears}"
            f"<circle cx='26' cy='29' r='21'/></g><text x='26' y='36' text-anchor='middle' font-size='22' font-weight='700' "
            f"font-family='Inter,Helvetica,Arial,sans-serif' fill='{_text_color(color)}'>{esc(letter)}</text></svg>")


def _text_color(hexcol: str) -> str:
    n = int(hexcol[1:], 16)
    lum = (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255
    return "#1d1a17" if lum > 0.6 else "#fff"


@router.get("/report", response_class=HTMLResponse)
def export_report(kinds: str = ",".join(ALL_KINDS), animals: Optional[str] = None, unknown: int = 0,
                  days: int = 30, date_from: Optional[str] = None, date_to: Optional[str] = None,
                  lang: Optional[str] = None, cc: str = "", mode: str = "split", autoprint: int = 1,
                  analyses: Optional[str] = None):
    mixed = mode == "mixed"   # mixed = alle Kategorien in zeitlicher Abfolge, split = nach Kategorien getrennt
    conn = _db()
    s_map = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings")}
    lang = lang if lang in TXT else (s_map.get("language") if s_map.get("language") in TXT else "de")
    t = {**TXT[lang], **EXTRA[lang]}
    multi = conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"] > 1   # "eingetragen von" nur bei mehreren Benutzern

    def byc(row):
        try:
            n = row["created_by_name"]
        except (IndexError, KeyError):
            n = None
        return f"<div class='muted'>{esc(n)}</div>" if multi and n else ""

    sel = [k for k in ALL_KINDS if k in {x.strip() for x in kinds.split(",")}] or list(ALL_KINDS)
    food_kinds = [k for k in KIND_KEYS if k in sel]
    an_keys = ("trend", "latency", "fasting", "ingredients", "risk")   # wählbare Spuck-Auswertungen im Bericht
    an_sel = set(an_keys) if analyses is None else {x.strip() for x in analyses.split(",") if x.strip() in an_keys}

    # Zeitraum
    now = datetime.now()
    try:
        if not (date_from and date_to):
            raise ValueError
        d0, d1 = date.fromisoformat(date_from), date.fromisoformat(date_to)
        if d0 > d1:
            d0, d1 = d1, d0
        start, end = f"{d0.isoformat()}T00:00", f"{d1.isoformat()}T23:59"
    except ValueError:
        days = max(1, min(3650, days))
        st = now - timedelta(days=days)
        d0, d1 = st.date(), now.date()
        start, end = st.strftime("%Y-%m-%dT%H:%M"), f"{d1.isoformat()}T23:59"
    n_days = (d1 - d0).days + 1

    # Tiere und Farben (gleiche Zuordnung wie in der App: Reihenfolge -> Farbpalette)
    rows = conn.execute("SELECT id, name, species, birthday, vet_clinic_id, attending_doctor, allergies, conditions, permanent_meds, lifestyle FROM cats ORDER BY sort, id").fetchall()
    clinics = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM vet_clinics")}
    custom = {}
    for part in cc.split(","):
        m = re.fullmatch(r"(\d+)-([0-9a-fA-F]{6})", part.strip())
        if m:
            custom[int(m.group(1))] = "#" + m.group(2).lower()
    ids = None if animals is None else {int(x) for x in animals.split(",") if x.strip().isdigit()}
    pets = []
    for i, r in enumerate(rows):
        if ids is None or r["id"] in ids:
            pets.append(dict(r, color=custom.get(r["id"], DEFAULT_COLORS[i % 6])))
    show_unknown = bool(unknown) and ("vomit" in sel or "stool" in sel)
    pet_names = {p["name"] for p in pets}

    # Daten
    levels = {r["score"]: (r["label"], r["emoji"] or "") for r in conn.execute("SELECT score, label, emoji FROM rating_levels")}
    top = max_score()
    feeds = {}
    if food_kinds and pets:
        q = ",".join("?" * len(food_kinds))
        for f in conn.execute(f"SELECT * FROM feedings WHERE COALESCE(kind,'food') IN ({q}) AND timestamp >= ? AND timestamp <= ? "
                              "ORDER BY timestamp DESC, id DESC", (*food_kinds, start, end)):
            if f["cat_name"] in pet_names:
                feeds.setdefault((f["cat_name"], f["kind"] or "food"), []).append(f)

    meds_by_cat = {}
    if "meds" in sel and pets:
        for m in conn.execute("SELECT * FROM med_logs WHERE timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC, id DESC", (start, end)):
            if m["cat_name"] in pet_names:
                meds_by_cat.setdefault(m["cat_name"], []).append(m)

    stool_by, find_by = {}, {}
    if ("stool" in sel or "finding" in sel) and (pets or show_unknown):
        for f in conn.execute("SELECT * FROM findings WHERE timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC, id DESC", (start, end)):
            key = "?" if f["cat_name"] in ("Unbekannt", "Unknown") else f["cat_name"]
            if key != "?" and key not in pet_names:
                continue
            if key == "?" and not show_unknown:
                continue
            if f["kind"] == "stool" and "stool" in sel:
                stool_by.setdefault(key, []).append(f)
            elif f["kind"] != "stool" and "finding" in sel:
                find_by.setdefault(key, []).append(f)

    vacc_by_cat = {}
    if "vacc" in sel and pets:
        pidv = ",".join(str(p["id"]) for p in pets)
        for v in conn.execute(f"SELECT * FROM vaccinations WHERE cat_id IN ({pidv}) ORDER BY COALESCE(valid_until, '9999'), id"):
            vacc_by_cat.setdefault(v["cat_id"], []).append(v)

    treats_by_cat = {}
    if "treat" in sel and pets:
        pid2 = ",".join(str(p["id"]) for p in pets)
        for tr in conn.execute(f"SELECT * FROM treatments WHERE cat_id IN ({pid2}) AND start_timestamp <= ? "
                               "AND (end_timestamp IS NULL OR end_timestamp >= ?) ORDER BY start_timestamp", (end, start)):
            logs = conn.execute("SELECT timestamp, log_type, value_comment, created_by_name FROM treatment_logs WHERE treatment_id = ? ORDER BY timestamp, id",
                                (tr["id"],)).fetchall()
            treats_by_cat.setdefault(tr["cat_id"], []).append((tr, logs))

    vtypes = {r["key"]: (r["emoji"] or "", bool(r["relevant"])) for r in conn.execute("SELECT key, emoji, relevant FROM vomit_types")}
    vomits = {}
    if "vomit" in sel:
        for v in conn.execute("SELECT * FROM vomits WHERE timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC", (start, end)):
            if v["cat_name"] in pet_names or (show_unknown and v["cat_name"] in ("Unbekannt", "Unknown")):
                key = "?" if v["cat_name"] in ("Unbekannt", "Unknown") else v["cat_name"]
                vomits.setdefault(key, []).append(v)

    def meals_before(cat_name, ts):
        try:
            dt = datetime.fromisoformat(ts)
        except ValueError:
            return []
        a, b = (dt - timedelta(hours=12)).strftime("%Y-%m-%dT%H:%M"), dt.strftime("%Y-%m-%dT%H:%M")
        base = ("SELECT timestamp, manufacturer_name, food_name FROM feedings WHERE COALESCE(kind,'food') IN ('food','snack') "
                "AND timestamp >= ? AND timestamp <= ? ")
        if cat_name == "?":
            return conn.execute(base + "ORDER BY timestamp DESC", (a, b)).fetchall()
        return conn.execute(base + "AND cat_name = ? ORDER BY timestamp DESC", (a, b, cat_name)).fetchall()

    fields, hvals, hlast = [], {}, {}
    if ("health" in sel or "hgraph" in sel) and pets:
        fields = conn.execute("SELECT id, name, unit FROM health_fields WHERE hidden = 0 ORDER BY sort, id").fetchall()
        pid = ",".join(str(p["id"]) for p in pets)
        for v in conn.execute(f"SELECT * FROM health_values WHERE cat_id IN ({pid}) AND ts >= ? AND ts <= ? ORDER BY ts", (start, end)):
            hvals.setdefault((v["cat_id"], v["field_id"]), []).append(v)
        for p in pets:
            for f in fields:
                if (p["id"], f["id"]) not in hvals:
                    r = conn.execute("SELECT value, ts FROM health_values WHERE cat_id = ? AND field_id = ? ORDER BY ts DESC LIMIT 1",
                                     (p["id"], f["id"])).fetchone()
                    if r:
                        hlast[(p["id"], f["id"])] = r
    # Texte der Spuck-Kategorien vorab holen, dann Verbindung schliessen
    vlabels = {k: vomit_label(k, lang) for k in {v["vomit_type"] or "food" for lst in vomits.values() for v in lst}}
    meals = {}
    for key, lst in vomits.items():
        for v in lst:
            if vtypes.get(v["vomit_type"] or "food", ("", True))[1]:
                meals[v["id"]] = [dict(x) for x in meals_before(key, v["timestamp"])]

    # Spuck- & Unverträglichkeits-Analytics je Tier (für den Tierarztbericht, sobald Spucken gewählt ist)
    intol_by_pet = {}
    if "vomit" in sel and pets and an_sel:
        win_from_dt = datetime.fromisoformat(start)
        win_to_dt = datetime.fromisoformat(end)
        anchor_day = min(now.date(), d1)
        anchor_dt = datetime(anchor_day.year, anchor_day.month, anchor_day.day, 23, 59)
        for p in pets:
            res = compute_intolerance_analytics(
                conn,
                kind="all",
                cat_name=p["name"],
                hide_deleted=False,
                include_non_relevant=False,
                now=anchor_dt,
                date_from=win_from_dt,
                date_to=win_to_dt,
            )
            tr_pet = (res["rolling_trends"]["per_pet"] or [None])[0]
            has_v = res["summary"]["vomit_count_all"] > 0 or (tr_pet is not None and tr_pet["count_90d"] > 0)
            if has_v:
                intol_by_pet[p["name"]] = res
    conn.close()

    # --- Rendering -------------------------------------------------------------------------
    def rating_pill(r):
        lab, em = levels.get(r, (str(r), ""))
        return f"<span class='pill {_cls(r / top)}'>{esc((em + ' ' + lab).strip())} ({r})</span>"

    def food_section(name, kind):
        lst = feeds.get((name, kind), [])
        h = f"<h3>{esc(t['kinds'][kind])}</h3>"
        if not lst:
            return h + f"<p class='muted'>{t['none_entries']}</p>"
        avg = sum(f["rating"] for f in lst) / len(lst)
        out = (h + f"<div class='sum'><span class='pill neutral'>{len(lst)} {_ent(len(lst), t)}</span>"
               f"<span class='pill {_cls(avg / top)}'>Ø {_num(avg, lang)} / {top}</span></div>"
               f"<table><thead><tr><th style='width:112px'>{t['time']}</th><th>{t['item']}</th><th style='width:150px'>{t['rating']}</th>"
               f"<th style='width:28%'>{t['note']}</th></tr></thead><tbody>")
        for f in lst:
            out += (f"<tr><td class='nw'>{_fmt_dt(f['timestamp'], t)}{byc(f)}</td><td><strong>{esc(f['manufacturer_name'])}</strong> – {esc(f['food_name'])}</td>"
                    f"<td>{rating_pill(f['rating'])}</td><td>{esc(f['notes'] or '–')}</td></tr>")
        return out + "</tbody></table>"

    def _thumbs(f):
        try:
            paths = [x for x in json.loads(f["images"] or "[]") if str(x).startswith("/uploads/")]
        except ValueError:
            paths = []
        return ("<div class='thumbs'>" + "".join(f"<a href='{esc(x)}' target='_blank'><img src='{esc(x)}' alt=''></a>" for x in paths) + "</div>") if paths else ""

    def _bristol(n):
        cls = "good" if n in (3, 4) else ("ok" if n in (2, 5) else "bad")
        return f"<span class='pill {cls}'>{t['bristol']} {n} · {esc(t['bristol_l'][n - 1])}</span>"

    def _flags(f):
        fl = [x for x in (f["details"] or "").split(",") if x in t["flags"]]
        return "".join(f" <span class='pill bad'>{esc(t['flags'][x])}</span>" for x in fl)

    def stool_section(key):
        lst = stool_by.get(key, [])
        h = f"<h3>{esc(t['kinds']['stool'])}</h3>"
        if not lst:
            return h + f"<p class='muted'>{t['none_entries']}</p>"
        out = (h + f"<div class='sum'><span class='pill neutral'>{len(lst)} {_ent(len(lst), t)}</span></div>"
               f"<table><thead><tr><th style='width:112px'>{t['time']}</th><th>{t['bristol']}</th><th style='width:30%'>{t['note']}</th>"
               f"<th style='width:28%'>{t['photos']}</th></tr></thead><tbody>")
        for f in lst:
            out += (f"<tr><td class='nw'>{_fmt_dt(f['timestamp'], t)}{byc(f)}</td><td>{_bristol(f['bristol'] or 4)}{_flags(f)}</td>"
                    f"<td>{esc(f['notes'] or '–')}</td><td>{_thumbs(f) or '–'}</td></tr>")
        return out + "</tbody></table>"

    def finding_section(key):
        lst = find_by.get(key, [])
        h = f"<h3>{esc(t['kinds']['finding'])}</h3>"
        if not lst:
            return h + f"<p class='muted'>{t['none_entries']}</p>"
        out = (h + f"<div class='sum'><span class='pill neutral'>{len(lst)} {_ent(len(lst), t)}</span></div>"
               f"<table><thead><tr><th style='width:112px'>{t['time']}</th><th style='width:26%'>{t['category']}</th><th>{t['note']}</th>"
               f"<th style='width:28%'>{t['photos']}</th></tr></thead><tbody>")
        for f in lst:
            loc = f"<div class='muted'>{t['location']}: {esc(f['location'])}</div>" if f["location"] else ""
            out += (f"<tr><td class='nw'>{_fmt_dt(f['timestamp'], t)}{byc(f)}</td><td><span class='pill k-finding'>{esc(t['fkind'].get(f['kind'], f['kind']))}</span>{loc}</td>"
                    f"<td>{esc(f['notes'] or '–')}</td><td>{_thumbs(f) or '–'}</td></tr>")
        return out + "</tbody></table>"

    def vacc_section(p):
        lst = vacc_by_cat.get(p["id"], [])
        h = f"<h3>{esc(t['kinds']['vacc'])}</h3>"
        if not lst:
            return h + f"<p class='muted'>{t['v_none']}</p>"
        out = (h + f"<table><thead><tr><th>{t['v_vaccine']}</th><th style='width:20%'>{t['v_given']}</th><th style='width:20%'>{t['v_until']}</th>"
               f"<th style='width:26%'>{t['v_status']}</th></tr></thead><tbody>")
        today = now.date()
        for v in lst:
            def d_(x):
                try:
                    return date.fromisoformat(x).strftime(t["dshort"]) if x else "–"
                except ValueError:
                    return "–"
            st = "<span class='muted'>–</span>"
            if v["planned_date"] and not v["date_given"]:
                st = f"<span class='pill ok'>{t['v_planned']}</span> <span class='muted'>{d_(v['planned_date'])}</span>"
            elif v["no_expiry"]:
                st = f"<span class='pill good'>{t['v_noexp']}</span>"
            elif v["valid_until"]:
                try:
                    left = (date.fromisoformat(v["valid_until"]) - today).days
                    if left < 0:
                        st = f"<span class='pill bad'>{t['v_expired']}</span> <span class='muted'>{t['v_days_ago'].format(n=-left)}</span>"
                    elif left <= 30:
                        st = f"<span class='pill ok'>{t['v_soon']}</span> <span class='muted'>{t['v_days_left'].format(n=left)}</span>"
                    else:
                        st = f"<span class='pill good'>{t['v_valid']}</span>"
                except ValueError:
                    pass
            out += (f"<tr><td><strong>{esc(v['vaccine_name'])}</strong>{byc(v)}</td><td>{d_(v['date_given'])}</td>"
                    f"<td>{d_(v['valid_until'])}</td><td>{st}</td></tr>")
        return out + "</tbody></table>"

    def treat_section(p):
        lst = treats_by_cat.get(p["id"], [])
        h = f"<h3>{esc(t['kinds']['treat'])}</h3>"
        if not lst:
            return h + f"<p class='muted'>{t['none_entries']}</p>"
        out = h
        for tr, logs in lst:
            active = bool(tr["is_active"])
            status = f"<span class='pill {'bad' if active else 'neutral'}'>{t['t_active'] if active else t['t_done']}</span>"
            iv = t["t_every"].format(n=tr["interval_hours"]) if tr["interval_hours"] else t["t_none_interval"]
            meta = f"{t['t_start']}: {_fmt_dt(tr['start_timestamp'], t)}"
            if tr["end_timestamp"]:
                meta += f" · {t['t_end']}: {_fmt_dt(tr['end_timestamp'], t)}"
            meta += f" · {t['t_interval']}: {iv} · {len(logs)} {t['t_logs']}"
            note = f"<div class='tnote'><strong>{t['t_notes']}:</strong> {esc(tr['notes'])}</div>" if tr["notes"] else ""
            rows_ = "".join(f"<tr><td class='nw'>{_fmt_dt(l['timestamp'], t)}{byc(l)}</td><td><span class='pill k-treat'>{esc(l['log_type'])}</span></td>"
                            f"<td>{esc(l['value_comment'] or '–')}</td></tr>" for l in logs)
            table = (f"<table><thead><tr><th style='width:112px'>{t['time']}</th><th style='width:150px'>{t['t_type']}</th>"
                     f"<th>{t['t_desc']}</th></tr></thead><tbody>{rows_}</tbody></table>") if logs else f"<p class='muted' style='margin:0'>{t['t_nologs']}</p>"
            out += f"<div class='tcard'><h4>{esc(tr['title'])} {status}</h4><div class='tmeta'>{meta}</div>{note}{table}</div>"
        return out

    def med_section(name):
        lst = meds_by_cat.get(name, [])
        h = f"<h3>{esc(t['kinds']['meds'])}</h3>"
        if not lst:
            return h + f"<p class='muted'>{t['none_entries']}</p>"
        out = (h + f"<div class='sum'><span class='pill neutral'>{len(lst)} {_ent(len(lst), t)}</span></div>"
               f"<table><thead><tr><th style='width:112px'>{t['time']}</th><th>{t['med']}</th><th style='width:26%'>{t['dose']}</th>"
               f"<th style='width:24%'>{t['note']}</th></tr></thead><tbody>")
        for m in lst:
            wf = f" <span class='pill k-food'>{t['with_food']}</span>" if m["with_food"] else ""
            out += (f"<tr><td class='nw'>{_fmt_dt(m['timestamp'], t)}{byc(m)}</td><td><strong>{esc(m['med_name'])}</strong></td>"
                    f"<td>{esc(m['dose'] or '–')}{wf}</td><td>{esc(m['notes'] or '–')}</td></tr>")
        return out + "</tbody></table>"

    def _vomit_meta_pills(v):
        keys = v.keys() if hasattr(v, "keys") else ()
        vol_map = {"small": ("Klein", "Small"), "medium": ("Mittel", "Medium"), "large": ("Groß", "Large")}
        con_map = {"liquid": ("Flüssig", "Liquid"), "foamy": ("Schaumig", "Foamy"), "mushy": ("Breiig", "Mushy"), "solid": ("Fest", "Solid")}
        flg_map = [("has_hair", "Haare", "Hair", "neutral"), ("has_food_pieces", "Futterstücke", "Food pieces", "neutral"),
                   ("has_blood", "Blut", "Blood", "bad"), ("has_foreign_body", "Fremdkörper", "Foreign body", "bad")]
        li = 1 if lang == "en" else 0
        out = []
        vol = v["volume"] if "volume" in keys else None
        con = v["consistency"] if "consistency" in keys else None
        if vol in vol_map:
            out.append(f"<span class='pill neutral'>{esc(vol_map[vol][li])}</span>")
        if con in con_map:
            out.append(f"<span class='pill neutral'>{esc(con_map[con][li])}</span>")
        for fk, de_l, en_l, pcls in flg_map:
            if fk in keys and v[fk]:
                out.append(f"<span class='pill {pcls}'>{esc(en_l if li else de_l)}</span>")
        return (" <div style='margin-top:3px'>" + " ".join(out) + "</div>") if out else ""

    def vomit_section(key):
        lst = vomits.get(key, [])
        h = f"<h3>{esc(t['kinds']['vomit'])}</h3>"
        if not lst:
            return h + f"<p class='muted'>{t['none_entries']}</p>"
        n_rel = sum(1 for v in lst if vtypes.get(v["vomit_type"] or "food", ("", True))[1])
        out = (h + f"<div class='sum'><span class='pill neutral'>{len(lst)} {_ent(len(lst), t)}</span>"
               f"<span class='pill {'bad' if n_rel else 'neutral'}'>{n_rel}× {t['relevant']}</span></div>"
               f"<table><thead><tr><th style='width:112px'>{t['time']}</th><th style='width:170px'>{t['category']}</th>"
               f"<th>{t['before']}</th><th style='width:24%'>{t['note']}</th></tr></thead><tbody>")
        for v in lst:
            vt = v["vomit_type"] or "food"
            em, rel = vtypes.get(vt, ("", True))
            lab = esc((em + " " + vlabels.get(vt, vt)).strip())
            badge = f"<span class='pill bad'>{lab}</span>" if rel else f"<span class='pill neutral'>{lab}</span>"
            if rel:
                ms = meals.get(v["id"], [])
                before = ("<br>".join(f"{esc(m['timestamp'][11:16])} {esc(m['manufacturer_name'])} – {esc(m['food_name'])}" for m in ms)
                          if ms else f"<span class='muted'>{t['none_before']}</span>")
            else:
                before = "<span class='muted'>–</span>"
            out += (f"<tr><td class='nw'>{_fmt_dt(v['timestamp'], t)}{byc(v)}</td><td>{badge}{_vomit_meta_pills(v)}</td><td>{before}</td>"
                    f"<td>{esc(v['notes'] or '–')}</td></tr>")
        return out + "</tbody></table>"

    graphs_on, values_on = "hgraph" in sel, "health" in sel

    def health_section(p, tables=True):
        h = f"<h3>{esc(t['health_title'])}</h3>"
        if not fields:
            return h + f"<p class='muted'>{t['no_values']}</p>"
        cards = ""
        for f in sorted(fields, key=lambda x: (p["id"], x["id"]) not in hvals):   # Felder mit Werten zuerst
            vs = hvals.get((p["id"], f["id"]), [])
            unit = f" {esc(f['unit'])}" if f["unit"] else ""
            title = f"<h4>{esc(f['name'])}{(' <span class=muted>(' + esc(f['unit']) + ')</span>') if f['unit'] else ''}</h4>"
            if not vs:
                lk = hlast.get((p["id"], f["id"]))
                extra = (f"<div class='stats'><span>{t['last_known']}: <strong>{_num(lk['value'], lang)}{unit}</strong> "
                         f"({_fmt_dt(lk['ts'], t)})</span></div>") if lk else ""
                cards += f"<div class='fcard'>{title}<p class='muted' style='margin:2px 0'>{t['no_values']}</p>{extra}</div>"
                continue
            nums = [v["value"] for v in vs]
            pts_series = [(datetime.fromisoformat(v["ts"]), v["value"]) for v in vs]
            delta = nums[-1] - nums[0]
            stats = (f"<span>{t['count']}: {len(nums)}</span><span>{t['min']}: {_num(min(nums), lang)}</span>"
                     f"<span>{t['max']}: {_num(max(nums), lang)}</span>")
            if len(nums) > 1:
                pct = f" ({'+' if delta > 0 else ''}{_num(delta / nums[0] * 100, lang)} %)" if nums[0] else ""
                stats += f"<span>{t['change']}: {'+' if delta > 0 else ''}{_num(delta, lang)}{unit}{pct}</span>"
            trs = "".join(f"<tr><td class='nw'>{_fmt_dt(v['ts'], t)}{byc(v)}</td><td class='nw'><strong>{_num(v['value'], lang)}</strong>{unit}</td>"
                          f"<td>{esc(v['note'] or '')}</td></tr>" for v in reversed(vs))
            cards += (f"<div class='fcard'>{title}<div><span class='big'>{_num(nums[-1], lang)}</span>{unit} "
                      f"<span class='muted'>· {_fmt_dt(vs[-1]['ts'], t)}</span></div><div class='stats'>{stats}</div>{_chart(pts_series, f['unit'] or '', lang, _band(f['name'], f['unit'] or '', p['species'])) if graphs_on else ''}"
                      + (f"<table><thead><tr><th>{t['time']}</th><th>{t['value']}</th><th>{t['note']}</th></tr></thead><tbody>{trs}</tbody></table>" if (tables and values_on) else "") + "</div>")
        return h + f"<div class='fields'>{cards}</div>"

    def timeline_section(p):
        """Alle gewählten Kategorien eines Tieres in einer Tabelle, neueste zuerst."""
        name, rows_, counts = p["name"], [], {}
        def add(k, ts, detail, note, row=None):
            rows_.append((ts, k, detail, note, row))
            counts[k] = counts.get(k, 0) + 1
        for k in food_kinds:
            for f in feeds.get((name, k), []):
                add(k, f["timestamp"], f"<strong>{esc(f['manufacturer_name'])}</strong> – {esc(f['food_name'])} {rating_pill(f['rating'])}", f["notes"], f)
        for f in stool_by.get(name, []):
            add("stool", f["timestamp"], f"{_bristol(f['bristol'] or 4)}{_flags(f)}{_thumbs(f)}", f["notes"], f)
        for f in find_by.get(name, []):
            loc = f" · {esc(f['location'])}" if f["location"] else ""
            add("finding", f["timestamp"], f"<strong>{esc(t['fkind'].get(f['kind'], f['kind']))}</strong>{loc}{_thumbs(f)}", f["notes"], f)
        for m in meds_by_cat.get(name, []):
            wf = f" <span class='pill k-food'>{t['with_food']}</span>" if m["with_food"] else ""
            add("meds", m["timestamp"], f"<strong>{esc(m['med_name'])}</strong>{(' · ' + esc(m['dose'])) if m['dose'] else ''}{wf}", m["notes"], m)
        for v in vomits.get(name, []):
            vt = v["vomit_type"] or "food"
            em, rel = vtypes.get(vt, ("", True))
            det = f"<span class='pill {'bad' if rel else 'neutral'}'>{esc((em + ' ' + vlabels.get(vt, vt)).strip())}</span>"
            if rel:
                ms = meals.get(v["id"], [])
                det += "<div class='muted' style='margin-top:3px'>" + t["before"] + ": " + (
                    "; ".join(f"{esc(m['timestamp'][11:16])} {esc(m['manufacturer_name'])} – {esc(m['food_name'])}" for m in ms)
                    if ms else t["none_before"]) + "</div>"
            add("vomit", v["timestamp"], det, v["notes"], v)
        if "health" in sel:
            fname = {f["id"]: f for f in fields}
            for (pid_, fid), vs in hvals.items():
                if pid_ == p["id"] and fid in fname:
                    f = fname[fid]
                    for v in vs:
                        add("health", v["ts"], f"<strong>{esc(f['name'])}</strong>: {_num(v['value'], lang)}{(' ' + esc(f['unit'])) if f['unit'] else ''}", v["note"], v)
        h = f"<h3>{t['timeline']}</h3>"
        if not rows_:
            return h + f"<p class='muted'>{t['none_entries']}</p>"
        rows_.sort(key=lambda r: r[0], reverse=True)
        summ = "".join(f"<span class='pill k-{k}'>{counts[k]}× {esc(t['kinds'][k])}</span>" for k in ALL_KINDS if k in counts)
        out = (h + f"<div class='sum'>{summ}</div><table><thead><tr><th style='width:112px'>{t['time']}</th><th style='width:110px'>{t['category']}</th>"
               f"<th>{t['details']}</th><th style='width:24%'>{t['note']}</th></tr></thead><tbody>")
        for ts, k, det, note, row in rows_:
            out += (f"<tr><td class='nw'>{_fmt_dt(ts, t)}{byc(row) if row is not None else ''}</td><td><span class='pill k-{k}'>{esc(t['kinds'][k])}</span></td>"
                    f"<td>{det}</td><td>{esc(note or '–')}</td></tr>")
        return out + "</tbody></table>"

    def intolerance_section(name):
        res = intol_by_pet.get(name)
        if not res:
            return ""
        tr_pet = (res["rolling_trends"]["per_pet"] or [None])[0]
        lat = res["latency"]
        fast = res["fasting"]
        ings = [x for x in res["ingredients"]["items"] if x["vomit_count"] > 0][:5]
        risks = [x for x in res["relative_risk"]["by_food"] if x["vomit_count"] > 0][:5]

        hp = lambda k: f"<div class='intol-help'>{esc(t['intol_h_' + k])}</div>"
        blocks_h = []
        if tr_pet and "trend" in an_sel:
            st = tr_pet["status"]
            st_cls = "bad" if st == "spike" else ("ok" if st == "elevated" else ("good" if st == "normal" else "neutral"))
            st_lbl = {"spike": t["intol_spike"], "elevated": t["intol_elevated"], "normal": t["intol_normal"]}.get(st, t["intol_insuff"])
            ratio_part = f" · ↑ {_num(tr_pet['ratio'], lang)}× {t['intol_more']}" if st in ("spike", "elevated") and tr_pet["ratio"] is not None else ""
            blocks_h.append(
                f"<div class='intol-blk'><strong>{esc(t['intol_trend'])}</strong>{hp('trend')}"
                f"<span class='pill {st_cls}'>{esc(st_lbl)}</span> "
                f"<span>{t['intol_d7']}: {tr_pet['count_7d']} · {t['intol_d30']}: {tr_pet['count_30d']} · {t['intol_d90']}: {tr_pet['count_90d']}{esc(ratio_part)}</span></div>"
            )
        if lat["matched_count"] > 0 and "latency" in an_sel:
            b_txt = " · ".join(f"{esc(b['label'])}: {b['count']} ({_num(b['share_pct'], lang)} %)" for b in lat["buckets"])
            med_txt = f" · {t['intol_median']}: {_num(lat['median_hours'], lang)} h" if lat["median_hours"] is not None else ""
            blocks_h.append(f"<div class='intol-blk'><strong>{esc(t['intol_latency'])}</strong>{hp('latency')}<span>{b_txt}{med_txt}</span></div>")
        if fast["total_bile_events"] > 0 and "fasting" in an_sel:
            f_cls = "bad" if fast["alert"] else "neutral"
            sh_txt = f" ({_num(fast['fasting_share_pct'], lang)} %)" if fast["fasting_share_pct"] is not None else ""
            np_txt = f" · {fast['no_prior_feeding_count']}× {t['intol_no_prior']}" if fast["no_prior_feeding_count"] else ""
            blocks_h.append(
                f"<div class='intol-blk'><strong>{esc(t['intol_fasting'])}</strong>{hp('fasting')}"
                f"<span class='pill {f_cls}'>{fast['fasting_count']}/{fast['total_bile_events']} {esc(t['intol_fasting_hit'])}{sh_txt}</span>{esc(np_txt)}</div>"
            )

        tables_h = ""
        if ings and "ingredients" in an_sel:
            rows_i = "".join(
                f"<tr><td><strong>{esc(x['label_en'] if lang == 'en' else x['label'])}</strong>"
                f"{(' <span class=muted>(' + esc(t['intol_low']) + ')</span>') if x['low_sample'] else ''}</td>"
                f"<td class='nw'>{x['vomit_count']}/{x['feeding_count']}</td>"
                f"<td class='nw'>{_num(x['vomit_rate_pct'], lang) + ' %' if x['vomit_rate_pct'] is not None else '–'}</td></tr>"
                for x in ings
            )
            tables_h += (
                f"<div class='intol-blk'><strong>{esc(t['intol_ing'])}</strong>{hp('ing')}"
                f"<table><thead><tr><th>{esc(t['category'])}</th><th style='width:90px'>{esc(t['count'])}</th><th style='width:90px'>{esc(t['intol_rate'])}</th></tr></thead>"
                f"<tbody>{rows_i}</tbody></table></div>"
            )
        if risks and "risk" in an_sel:
            rows_r = "".join(
                f"<tr><td><strong>{esc(x['manufacturer_name'])}</strong> – {esc(x['food_name'])}"
                f"{(' <span class=muted>(' + esc(t['intol_low']) + ')</span>') if x['low_sample'] else ''}</td>"
                f"<td class='nw'>{x['vomit_count']}/{x['feeding_count']}</td>"
                f"<td class='nw'>{_num(x['rate_per_10_feedings'], lang) + ' ' + esc(t['intol_per10']) + ' (' + _num(x['rate_pct'], lang) + ' %)' if x['rate_per_10_feedings'] is not None else '–'}</td></tr>"
                for x in risks
            )
            tables_h += (
                f"<div class='intol-blk'><strong>{esc(t['intol_risk'])}</strong>{hp('risk')}"
                f"<table><thead><tr><th>{esc(t['item'])}</th><th style='width:90px'>{esc(t['count'])}</th><th style='width:160px'>{esc(t['intol_rate'])}</th></tr></thead>"
                f"<tbody>{rows_r}</tbody></table></div>"
            )

        if not blocks_h and not tables_h:
            return ""
        grid_h = f"<div class='intol-grid'>{''.join(blocks_h)}</div>" if blocks_h else ""
        return f"<div class='intol'><h4>{esc(t['intol_title'])}</h4>{grid_h}{tables_h}<p class='intol-disc'>{esc(t['intol_disc'])}</p></div>"

    def pet_block(p):
        dog = p["species"] == "dog"
        style = f"--ib:{p['color']};--ct:{_text_color(p['color'])}"
        sub = [t["species"]["dog" if dog else "cat"]]
        if not dog and p["lifestyle"] in t["lifestyle"]:
            sub.append(t["lifestyle"][p["lifestyle"]])
        vet = " · ".join(x for x in (p["attending_doctor"] or "", (clinics.get(p["vet_clinic_id"]) or {}).get("name", "")) if x)
        if p["birthday"]:
            try:
                b = date.fromisoformat(p["birthday"])
                a = _age(b, now.date(), t)
                sub.append(f"{t['born']} {b.strftime(t['dshort'])}")
                if a:
                    sub.append(f"{t['age']}: <strong>{a}</strong>")   # Alter: genau einmal, Stand Exporttag
            except ValueError:
                pass
        else:
            sub.append(t["no_birthday"])
        if vet:
            sub.append(f"{t['vet']}: {esc(vet)}")
        tl = mixed and bool(food_kinds or {"meds", "vomit", "stool", "finding"} & set(sel))   # Zeitverlauf nur, wenn es neben Gesundheit etwas zu mischen gibt
        body = health_section(p, tables=not tl) if ("health" in sel or "hgraph" in sel) else ""   # Gesundheit direkt unter dem Tiernamen
        if "vacc" in sel:
            body += vacc_section(p)
        if "treat" in sel:
            body += treat_section(p)   # Behandlungen: Log-Einträge gruppiert unter dem jeweiligen Titel
        if "finding" in sel and not tl:
            body += finding_section(p["name"])   # Auffälligkeiten stehen zwischen Behandlung und Futter
        if tl:
            if "vomit" in sel:
                body += intolerance_section(p["name"])
            body += timeline_section(p)
        else:
            body += "".join(food_section(p["name"], k) for k in food_kinds)
            if "meds" in sel:
                body += med_section(p["name"])
            if "vomit" in sel:
                body += intolerance_section(p["name"])
                body += vomit_section(p["name"])
            if "stool" in sel:
                body += stool_section(p["name"])
        em_rows = "".join(f"<div class='ek'><strong>{esc(t[k])}:</strong> {esc(p[k])}</div>" for k in ("allergies", "conditions", "permanent_meds") if (p[k] or "").strip())
        emerg = f"<div class='emerg'><h3>{esc(t['emerg'])}</h3>{em_rows}</div>" if em_rows else ""
        return (f"<section class='pet'><div class='pethead'>{_avatar(p['name'][:1].upper(), p['color'], dog)}"
                f"<div><h2>{esc(p['name'])}</h2><div class='sub'>{' · '.join(sub)}</div></div></div>{emerg}{body}</section>")

    blocks = "".join(pet_block(p) for p in pets)
    if show_unknown:
        blocks += (f"<section class='pet'><div class='pethead'>{_avatar('?', '#d9c7b8')}"
                   f"<div><h2>{t['unknown']}</h2><div class='sub'>{t['unknown_note']}</div></div></div>{vomit_section('?') if 'vomit' in sel else ''}{stool_section('?') if 'stool' in sel else ''}</section>")
    if not blocks:
        blocks = f"<p class='muted'>{t['none_entries']}</p>"

    # Kennzahlen
    kpis = [(t["animals"], len(pets), "")]   # "Unbekannt" zählt nicht mit
    for k in food_kinds:
        n_k = sum(len(v) for (n, kk), v in feeds.items() if kk == k)
        kpis.append((t["kinds"][k], n_k, _ent(n_k, t)))
    if "stool" in sel:
        n_s = sum(len(v) for k, v in stool_by.items() if k != "?")
        kpis.append((t["kinds"]["stool"], n_s, _ent(n_s, t)))
    if "finding" in sel:
        n_f = sum(len(v) for k, v in find_by.items() if k != "?")
        kpis.append((t["kinds"]["finding"], n_f, _ent(n_f, t)))
    if "treat" in sel:
        n_t = sum(len(v) for v in treats_by_cat.values())
        kpis.append((t["kinds"]["treat"], n_t, ""))
    if "meds" in sel:
        n_m = sum(len(v) for v in meds_by_cat.values())
        kpis.append((t["kinds"]["meds"], n_m, _ent(n_m, t)))
    if "vomit" in sel:
        allv = [v for key, lst in vomits.items() if key != "?" for v in lst]   # ohne "Unbekannt"
        kpis.append((t["kinds"]["vomit"], len(allv), f"{sum(1 for v in allv if vtypes.get(v['vomit_type'] or 'food', ('', True))[1])}× {t['relevant']}"))
    kpi_html = "".join(f"<div class='kpi'><div class='label'>{esc(str(l))}</div><div class='val'>{v}"
                       f"{(' <small>' + esc(s) + '</small>') if s else ''}</div></div>" for l, v, s in kpis)

    name = esc(app_name())
    chips = "".join(f"<span class='chip'>{esc(t['kinds'][k])}</span>" for k in sel)
    chips += "".join(f"<span class='chip'>{esc(p['name'])}</span>" for p in pets)
    scale = ", ".join(f"{s} = {esc(l)}" for s, (l, _e) in sorted(levels.items(), reverse=True))
    period = f"{d0.strftime(t['dshort'])} – {d1.strftime(t['dshort'])} ({n_days} {t['days']})"
    created = now.strftime(t["dfmt"])
    scale_html = f" · {t['scale']}: {scale}" if food_kinds and scale else ""

    doc = f"""<!DOCTYPE html><html lang="{lang}"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{name} – {t['title']} ({created})</title>{FONT_LINK}<style>{REPORT_CSS}</style></head><body>
<div class="no-print"><div><strong>🐾 {name}</strong><span class="hint">{t['hint']}</span></div>
<div style="display:flex;gap:8px"><button class="btn" onclick="window.print()">{t['print_btn']}</button>
<button class="btn gh" onclick="window.close()">{t['close']}</button></div></div>
<div class="wrap">
<header class="hero"><div><h1>{name} – {t['title']}</h1>
<div class="meta">{t['period']}: {period} · {t['created']} {created}{scale_html}</div>
<div class="chips">{chips}</div></div>{HERO_CAT}</header>
<div class="kpi-grid">{kpi_html}</div>
{blocks}
<p class="foot">{t['footer']}</p></div>
{"<script>window.addEventListener('load',()=>{setTimeout(()=>window.print(),600)});</script>" if autoprint else ''}</body></html>"""
    return HTMLResponse(content=doc)


def _prepare_for_pdf(page: str) -> str:
    """Externe Ressourcen (Google Fonts) entfernen und lokale Fotos als file://-Pfad einsetzen.
    Funktioniert unabhängig von der WeasyPrint-Version (kein eigener URL-Fetcher nötig)."""
    page = re.sub(r"<link[^>]+(fonts\.googleapis\.com|favicon|/static/)[^>]*>", "", page)
    up = os.path.join(DATA_DIR, "uploads")
    return re.sub(r"(src=')/uploads/([^'/]+)'", lambda m: f"{m.group(1)}file://{up}/{m.group(2)}'", page)


@router.get("/report.pdf")
def export_report_pdf(kinds: str = ",".join(ALL_KINDS), animals: Optional[str] = None, unknown: int = 0,
                      days: int = 30, date_from: Optional[str] = None, date_to: Optional[str] = None,
                      lang: Optional[str] = None, cc: str = "", mode: str = "split", analyses: Optional[str] = None):
    """Derselbe Bericht wie /report, serverseitig als PDF erzeugt (für Download, Teilen und E-Mail)."""
    if not HAVE_PDF:
        raise HTTPException(status_code=501, detail="PDF-Erzeugung ist auf dem Server nicht installiert (Paket weasyprint)")
    resp = export_report(kinds=kinds, animals=animals, unknown=unknown, days=days, date_from=date_from, date_to=date_to,
                         lang=lang, cc=cc, mode=mode, autoprint=0, analyses=analyses)
    pdf = HTML(string=_prepare_for_pdf(resp.body.decode("utf-8")), base_url="file:///").write_pdf()
    return Response(content=pdf, media_type="application/pdf",
                    headers={"Content-Disposition": 'attachment; filename="report.pdf"', "Cache-Control": "no-store"})
@router.get("/all.zip")
def export_all_zip():
    """Gesamtexport: eine CSV pro Bereich in einer ZIP-Datei."""
    return Response(content=build_zip(), media_type="application/zip",
                    headers={"Content-Disposition": 'attachment; filename="export.zip"', "Cache-Control": "no-store"})


# --- Automatischer 1-Seiten-Tierarzt-Anamnesebogen (A4 Portrait, 1 Seite pro Tier) ----------

ONEPAGER_CSS = BASE_CSS + """
@page{size:A4 portrait;margin:9mm}
body{font-size:11px;line-height:1.36;padding:12px}
.wrap{max-width:820px}
.sheet{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;margin-bottom:16px;page-break-inside:avoid;break-inside:avoid}
.sheet+.sheet{break-before:page;page-break-before:always}
.sh-head{display:flex;align-items:center;justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding-bottom:9px;margin-bottom:10px}
.sh-pet{display:flex;align-items:center;gap:11px}
.sh-pet h1{font-size:19px;line-height:1.15}
.sh-pet .sub{color:var(--mut);font-size:10.5px;margin-top:2px}
.sh-period{text-align:right;font-size:10.5px;color:var(--mut)}
.sh-period strong{color:var(--ink);display:block;font-size:11.5px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-bottom:9px}
.box{background:var(--bg);border:1px solid var(--line);border-radius:11px;padding:8px 10px;page-break-inside:avoid;break-inside:avoid}
.box h3{font-size:12px;margin:0 0 5px;color:var(--ink)}
.box.alert{border:1.5px solid var(--bad);background:var(--bads)}
.box.alert h3{color:var(--bad)}
.kv{display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px dashed var(--line);font-size:10.5px}
.kv:last-child{border-bottom:0}
.bigval{font:600 18px/1.15 Fraunces,Georgia,serif}
.mini-tbl{width:100%;border-collapse:collapse;margin:4px 0 0;font-size:10px;background:var(--card);border:1px solid var(--line);border-radius:8px;overflow:hidden}
.mini-tbl th,.mini-tbl td{padding:3.5px 6px;border-top:1px solid var(--line);text-align:left}
.mini-tbl thead th{border-top:0;background:var(--accs);color:var(--acc);font-weight:600}
.ev-list{margin:3px 0 0;padding:0;list-style:none}
.ev-list li{padding:2.5px 0;border-bottom:1px dashed var(--line);font-size:10px}
.ev-list li:last-child{border-bottom:0}
.disc-foot{margin-top:8px;padding-top:6px;border-top:1px solid var(--line);font-size:9.5px;color:var(--mut);display:flex;justify-content:space-between;gap:8px}
.toggle-grp{display:flex;gap:6px;align-items:center}
@media (max-width:640px){.grid2{grid-template-columns:1fr}}
@media print{
  body{background:#fff;padding:0}
  .sheet{border:0;border-radius:0;padding:0;margin:0}
  .grid2{grid-template-columns:1fr 1fr}
  .no-print{display:none!important}
}
"""


def build_vet_summary_data(conn: sqlite3.Connection, pet: dict, *, days: int = 30, now: Optional[datetime] = None) -> dict:
    """Zentrale Datenaggregation für den 1-Seiten-Tierarzt-Anamnesebogen eines Tieres (reine Daten, unit-testbar)."""
    now_dt = now or datetime.now()
    days_clean = 90 if days == 90 else (max(7, min(365, int(days))) if days else 30)
    start_dt = now_dt - timedelta(days=days_clean)
    start_ts = start_dt.strftime("%Y-%m-%dT%H:%M")
    end_ts = f"{now_dt.date().isoformat()}T23:59"

    # 1. Gewicht
    wf = conn.execute(
        "SELECT id, name, unit FROM health_fields WHERE hidden = 0 AND (lower(name) LIKE '%gewicht%' OR lower(name) LIKE '%weight%' OR lower(unit) = 'kg') "
        "ORDER BY builtin DESC, sort, id LIMIT 1"
    ).fetchone()
    weight_info = {
        "has_field": bool(wf),
        "unit": (wf["unit"] or "kg") if wf else "kg",
        "count_in_period": 0,
        "latest_value": None,
        "latest_ts": None,
        "first_value": None,
        "delta_abs": None,
        "delta_pct": None,
        "insufficient": True,
    }
    if wf:
        wvals = conn.execute(
            "SELECT value, ts FROM health_values WHERE cat_id = ? AND field_id = ? AND ts >= ? AND ts <= ? ORDER BY ts ASC, id ASC",
            (pet["id"], wf["id"], start_ts, end_ts),
        ).fetchall()
        weight_info["count_in_period"] = len(wvals)
        if wvals:
            first_v = float(wvals[0]["value"])
            last_v = float(wvals[-1]["value"])
            weight_info["latest_value"] = round(last_v, 3)
            weight_info["latest_ts"] = wvals[-1]["ts"]
            weight_info["first_value"] = round(first_v, 3)
            if len(wvals) >= 2:
                delta = round(last_v - first_v, 3)
                pct = round((delta / first_v) * 100.0, 1) if first_v else None
                weight_info["delta_abs"] = delta
                weight_info["delta_pct"] = pct
                weight_info["insufficient"] = False
        else:
            lk = conn.execute(
                "SELECT value, ts FROM health_values WHERE cat_id = ? AND field_id = ? ORDER BY ts DESC, id DESC LIMIT 1",
                (pet["id"], wf["id"]),
            ).fetchone()
            if lk:
                weight_info["latest_value"] = round(float(lk["value"]), 3)
                weight_info["latest_ts"] = lk["ts"]

    # 2. Medikamente, Supplements, aktive Behandlungen & Impfstatus
    med_rows = conn.execute(
        "SELECT med_name, dose, COUNT(*) AS cnt, MAX(timestamp) AS last_ts FROM med_logs "
        "WHERE cat_name = ? AND timestamp >= ? AND timestamp <= ? GROUP BY med_name, dose ORDER BY cnt DESC, last_ts DESC LIMIT 6",
        (pet["name"], start_ts, end_ts),
    ).fetchall()
    active_treats = conn.execute(
        "SELECT title, start_timestamp, interval_hours, notes FROM treatments WHERE cat_id = ? AND is_active = 1 ORDER BY start_timestamp DESC",
        (pet["id"],),
    ).fetchall()
    vacs = conn.execute(
        "SELECT vaccine_name, date_given, valid_until, COALESCE(no_expiry, 0) AS no_expiry, planned_date "
        "FROM vaccinations WHERE cat_id = ? ORDER BY COALESCE(valid_until, '9999'), id",
        (pet["id"],),
    ).fetchall()

    # 3. Intoleranz-Analytics (Top-3-Verdächtige inkl. n, Rate/10 & Konfidenz)
    intol = compute_intolerance_analytics(
        conn,
        kind="all",
        cat_name=pet["name"],
        hide_deleted=False,
        include_non_relevant=False,
        now=now_dt,
        date_from=start_dt,
        date_to=now_dt,
    )
    top_foods = [x for x in intol["relative_risk"]["by_food"] if x["vomit_count"] > 0][:3]
    top_ingredients = [x for x in intol["ingredients"]["items"] if x["vomit_count"] > 0][:3]
    trend_pet = (intol["rolling_trends"]["per_pet"] or [None])[0]

    # 4. Spuck-Metadaten-Zusammenfassung & Foto-Anzahl (keine Fotos im 1-Pager!)
    v_rows = conn.execute(
        "SELECT * FROM vomits WHERE cat_name = ? AND timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC",
        (pet["name"], start_ts, end_ts),
    ).fetchall()
    vomit_photo_count = sum(1 for v in v_rows if v["image_path"])
    v_meta_counts = {"has_blood": 0, "has_foreign_body": 0, "has_hair": 0, "has_food_pieces": 0}
    for v in v_rows:
        vk = v.keys()
        for fk in v_meta_counts:
            if fk in vk and v[fk]:
                v_meta_counts[fk] += 1

    # 5. Kot-Metriken & Foto-Anzahl
    stool_m = compute_stool_metrics_for_cat(conn, pet["name"], now_dt=now_dt)
    stool_photo_count = 0
    for f in conn.execute(
        "SELECT images FROM findings WHERE kind = 'stool' AND cat_name = ? AND timestamp >= ? AND timestamp <= ?",
        (pet["name"], start_ts, end_ts),
    ).fetchall():
        try:
            stool_photo_count += len(json.loads(f["images"] or "[]"))
        except ValueError:
            pass

    # 6. Red-Flags & Datenqualität
    signals = compute_health_signals(conn, animal_id=pet["id"], days=str(days_clean), include_health_events=True, now=now_dt)

    # 7. Kontext-Ereignisse & "Auffälligste Änderung seit letztem Besuch"
    all_events = query_overlay_events(
        conn,
        animal_id=pet["id"],
        start_ts=start_ts,
        end_ts=end_ts,
        include_household=True,
        include_health=True,
        limit=12,
    )
    last_vet_visit = conn.execute(
        "SELECT timestamp, title FROM context_events WHERE event_type = 'vet_visit' AND (animal_id = ? OR animal_id IS NULL) "
        "AND timestamp <= ? ORDER BY timestamp DESC LIMIT 1",
        (pet["id"], end_ts),
    ).fetchone()

    changes: List[str] = []
    if signals["red_flags"]["has_red_flags"]:
        for a in signals["red_flags"]["alerts"][:2]:
            changes.append(a["title_de"])
    if not weight_info["insufficient"] and weight_info["delta_pct"] is not None and abs(weight_info["delta_pct"]) >= 3.0:
        sign = "+" if weight_info["delta_abs"] > 0 else ""
        changes.append(f"Gewichtsveränderung: {sign}{weight_info['delta_abs']} {weight_info['unit']} ({sign}{weight_info['delta_pct']} %)")
    if trend_pet and trend_pet["status"] in ("spike", "elevated"):
        changes.append(f"Spuck-Häufigkeit: {trend_pet['summary_text']}")
    if last_vet_visit:
        since_cnt = sum(1 for e in all_events if e["timestamp"] > last_vet_visit["timestamp"])
        changes.append(f"Letzter Tierarztbesuch: {last_vet_visit['timestamp'][:10]} ({last_vet_visit['title']}) – {since_cnt} Ereignis(se) seither")

    return {
        "pet": pet,
        "days": days_clean,
        "period_start": start_dt.date().isoformat(),
        "period_end": now_dt.date().isoformat(),
        "weight": weight_info,
        "med_logs": [dict(r) for r in med_rows],
        "active_treatments": [dict(r) for r in active_treats],
        "vaccinations": [dict(r) for r in vacs],
        "top_foods": top_foods,
        "top_ingredients": top_ingredients,
        "vomit_trend": trend_pet,
        "vomit_period_count": len(v_rows),
        "vomit_meta_counts": v_meta_counts,
        "vomit_photo_count": vomit_photo_count,
        "stool_metrics": stool_m,
        "stool_photo_count": stool_photo_count,
        "red_flags": signals["red_flags"],
        "data_quality": intol["data_quality"],
        "events": all_events[:8],
        "last_vet_visit": dict(last_vet_visit) if last_vet_visit else None,
        "notable_changes": changes,
    }


def _conf_pill(level: str, n: int, lang: str) -> str:
    cls = "good" if level == "high" else ("ok" if level == "medium" else "neutral")
    lbl = {"low": ("niedrig", "low"), "medium": ("mittel", "medium"), "high": ("hoch", "high")}.get(level, ("niedrig", "low"))[1 if lang == "en" else 0]
    return f"<span class='pill {cls}'>{esc(lbl)} (n={int(n)})</span>"


@router.get("/vet-summary", response_class=HTMLResponse)
def export_vet_summary(
    animal_id: Optional[int] = None,
    days: int = 30,
    lang: Optional[str] = None,
    cc: str = "",
    autoprint: int = 1,
):
    """Kompakter 1-Seiten-Anamnesebogen pro Tier (A4 Portrait, optimiert für Tierarztgespräch)."""
    conn = _db()
    try:
        s_map = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM settings")}
        lang = lang if lang in TXT else (s_map.get("language") if s_map.get("language") in TXT else "de")
        t = {**TXT[lang], **EXTRA[lang]}
        en = lang == "en"
        now = datetime.now()
        days_clean = 90 if days == 90 else (max(7, min(365, int(days))) if days else 30)

        rows = conn.execute(
            "SELECT id, name, species, birthday, breed, gender_fixed, vet_clinic_id, attending_doctor, "
            "allergies, conditions, permanent_meds, lifestyle FROM cats ORDER BY sort, id"
        ).fetchall()
        clinics = {r["id"]: dict(r) for r in conn.execute("SELECT * FROM vet_clinics")}
        custom = {}
        for part in cc.split(","):
            m = re.fullmatch(r"(\d+)-([0-9a-fA-F]{6})", part.strip())
            if m:
                custom[int(m.group(1))] = "#" + m.group(2).lower()

        pets = []
        for i, r in enumerate(rows):
            if animal_id is not None and r["id"] != animal_id:
                continue
            pets.append(dict(r, color=custom.get(r["id"], DEFAULT_COLORS[i % 6])))

        if animal_id is not None and not pets:
            raise HTTPException(status_code=404, detail="Tier nicht gefunden")

        summaries = [build_vet_summary_data(conn, p, days=days_clean, now=now) for p in pets]
    finally:
        conn.close()

    ev_labels = EVENT_TYPE_LABELS_EN if en else EVENT_TYPE_LABELS_DE

    def render_sheet(sd: dict) -> str:
        p = sd["pet"]
        dog = p["species"] == "dog"
        sub_parts = [t["species"]["dog" if dog else "cat"]]
        if p.get("breed"):
            sub_parts.append(esc(p["breed"]))
        if p.get("birthday"):
            try:
                b = date.fromisoformat(p["birthday"])
                a = _age(b, now.date(), t)
                if a:
                    sub_parts.append(f"{'Age' if en else 'Alter'}: <strong>{esc(a)}</strong>")
            except ValueError:
                pass
        vet = " · ".join(x for x in (p.get("attending_doctor") or "", (clinics.get(p.get("vet_clinic_id")) or {}).get("name", "")) if x)
        if vet:
            sub_parts.append(f"{t['vet']}: {esc(vet)}")

        # Gewicht
        w = sd["weight"]
        if w["latest_value"] is not None:
            w_val = f"<span class='bigval'>{_num(w['latest_value'], lang)} {esc(w['unit'])}</span> <span class='muted'>({_fmt_dt(w['latest_ts'], t)[:10]})</span>"
            if not w["insufficient"]:
                sign = "+" if w["delta_abs"] > 0 else ""
                pct_s = f" ({sign}{_num(w['delta_pct'], lang)} %)" if w["delta_pct"] is not None else ""
                w_sub = f"<div class='kv'><span>{'Delta in period' if en else 'Veränderung im Zeitraum'} ({w['count_in_period']}×)</span><strong>{sign}{_num(w['delta_abs'], lang)} {esc(w['unit'])}{pct_s}</strong></div>"
            else:
                w_sub = f"<div class='muted'>{'Fewer than 2 weighings in period – no trend calculated.' if en else 'Weniger als 2 Wiegungen im Zeitraum – kein Verlauf berechenbar.'}</div>"
        else:
            w_val = f"<span class='muted'>{'No weight entries yet.' if en else 'Noch keine Gewichtseinträge vorhanden.'}</span>"
            w_sub = ""

        # Meds / Supplements / Impfstatus
        med_lines = []
        if (p.get("permanent_meds") or "").strip():
            med_lines.append(f"<div class='kv'><span>{'Permanent' if en else 'Dauermedikation'}</span><strong>{esc(p['permanent_meds'][:140])}</strong></div>")
        for tr in sd["active_treatments"][:2]:
            med_lines.append(f"<div class='kv'><span>{'Active treatment' if en else 'Aktive Behandlung'}</span><strong>{esc(tr['title'])}</strong></div>")
        for ml in sd["med_logs"][:3]:
            d_txt = f" ({esc(ml['dose'])})" if ml["dose"] else ""
            med_lines.append(f"<div class='kv'><span>{esc(ml['med_name'])}{d_txt}</span><span>{ml['cnt']}×</span></div>")
        if sd["vaccinations"]:
            today = now.date()
            v_chips = []
            for v in sd["vaccinations"][:4]:
                cls = "neutral"
                if v["no_expiry"]:
                    cls = "good"
                elif v["valid_until"]:
                    try:
                        left = (date.fromisoformat(v["valid_until"]) - today).days
                        cls = "bad" if left < 0 else ("ok" if left <= 30 else "good")
                    except ValueError:
                        pass
                v_chips.append(f"<span class='pill {cls}'>{esc(v['vaccine_name'])}</span>")
            med_lines.append(f"<div style='margin-top:4px'>{'Vaccinations' if en else 'Impfstatus'}: {' '.join(v_chips)}</div>")
        med_html = "".join(med_lines) or f"<p class='muted' style='margin:0'>{'No active medications or vaccinations recorded.' if en else 'Keine aktiven Medikamente oder Impfungen hinterlegt.'}</p>"

        # Top-3-Verdächtige (Sorten + Proteine) mit n, Rate/10 & Konfidenz
        if sd["top_foods"]:
            tf_rows = "".join(
                f"<tr><td><strong>{esc(x['manufacturer_name'])}</strong> – {esc(x['food_name'])}</td>"
                f"<td class='nw'>{_num(x['rate_per_10_feedings'], lang) if x['rate_per_10_feedings'] is not None else '–'} / 10</td>"
                f"<td class='nw'>{_conf_pill(x['confidence'], x['feeding_count'], lang)}</td></tr>"
                for x in sd["top_foods"]
            )
            tf_html = (
                f"<table class='mini-tbl'><thead><tr><th>{'Top-3 Suspects (Varieties)' if en else 'Top-3-Verdächtige (Sorten)'}</th>"
                f"<th>{'Rate / 10' if en else 'Rate / 10 Fütt.'}</th><th>{'Confidence' if en else 'Konfidenz'}</th></tr></thead>"
                f"<tbody>{tf_rows}</tbody></table>"
            )
        else:
            tf_html = f"<p class='muted' style='margin:2px 0'>{'No correlated food suspects in this period.' if en else 'Keine korrelierten Futter-Verdächtigen im Zeitraum.'}</p>"

        if sd["top_ingredients"]:
            ti_chips = " ".join(
                f"<span class='pill {'bad' if not x['low_sample'] else 'neutral'}'>{esc(x['label_en'] if en else x['label'])}: "
                f"{x['vomit_count']}/{x['feeding_count']} ({_num(x['vomit_rate_pct'], lang)} %, {esc(x['confidence_label_en'] if en else x['confidence_label'])})</span>"
                for x in sd["top_ingredients"]
            )
            tf_html += f"<div style='margin-top:5px'><strong style='font-size:10px'>{'Protein triggers' if en else 'Protein-Trigger'}:</strong> {ti_chips}</div>"

        # Frequenz Spucken & Kot (7/30/90 T.)
        vt = sd["vomit_trend"]
        v7, v30, v90 = (vt["count_7d"], vt["count_30d"], vt["count_90d"]) if vt else (0, 0, 0)
        sm = sd["stool_metrics"]
        hrs_txt = f"{_num(sm['hours_since_last_stool'], lang)} h" if sm["hours_since_last_stool"] is not None else ("no entries" if en else "kein Eintrag")
        photo_note = []
        if sd["vomit_photo_count"]:
            photo_note.append(f"{sd['vomit_photo_count']} {'vomit photo(s)' if en else 'Spuck-Foto(s)'}")
        if sd["stool_photo_count"]:
            photo_note.append(f"{sd['stool_photo_count']} {'stool photo(s)' if en else 'Kot-Foto(s)'}")
        photo_line = (f"<div class='muted' style='margin-top:4px'>{'Photos in app gallery (not printed): ' if en else 'Fotos in der App-Galerie (nicht gedruckt): '}{', '.join(photo_note)}</div>") if photo_note else ""

        vm = sd["vomit_meta_counts"]
        vm_pills = []
        if vm["has_blood"]:
            vm_pills.append(f"<span class='pill bad'>{'Blood' if en else 'Blut'}: {vm['has_blood']}×</span>")
        if vm["has_foreign_body"]:
            vm_pills.append(f"<span class='pill bad'>{'Foreign body' if en else 'Fremdkörper'}: {vm['has_foreign_body']}×</span>")
        if vm["has_hair"]:
            vm_pills.append(f"<span class='pill neutral'>{'Hair' if en else 'Haare'}: {vm['has_hair']}×</span>")
        if vm["has_food_pieces"]:
            vm_pills.append(f"<span class='pill neutral'>{'Food pieces' if en else 'Futterstücke'}: {vm['has_food_pieces']}×</span>")
        vm_line = f"<div style='margin-top:4px'>{' '.join(vm_pills)}</div>" if vm_pills else ""

        freq_html = (
            f"<div class='kv'><span>{'Vomiting (7 / 30 / 90 d)' if en else 'Spucken (7 / 30 / 90 T.)'}</span><strong>{v7} / {v30} / {v90}</strong></div>"
            f"<div class='kv'><span>{'Stool (7 / 30 / 90 d)' if en else 'Kotabsatz (7 / 30 / 90 T.)'}</span><strong>{sm['count_7d']} / {sm['count_30d']} / {sm['count_90d']}</strong></div>"
            f"<div class='kv'><span>{'Hours since last stool' if en else 'Seit letztem Kotabsatz'}</span><strong>{esc(hrs_txt)}</strong></div>"
            f"{vm_line}{photo_line}"
        )

        # Red-Flags (falls vorhanden)
        rf = sd["red_flags"]
        rf_html = ""
        if rf["has_red_flags"]:
            rf_items = "".join(
                f"<li><strong>{esc(a['title_en'] if en else a['title_de'])}</strong> – {esc(a['detail_en'] if en else a['detail_de'])}</li>"
                for a in rf["alerts"][:4]
            )
            rf_html = (
                f"<div class='box alert' style='margin-bottom:9px'>"
                f"<h3>{'⚠ Warning signals (please consider vet review)' if en else '⚠ Auffällige Warnsignale (tierärztliche Abklärung erwägen)'}</h3>"
                f"<ul class='ev-list'>{rf_items}</ul></div>"
            )

        # Auffälligste Änderungen & Ereignisse
        ch_html = "".join(f"<li><strong>{esc(c)}</strong></li>" for c in sd["notable_changes"][:3])
        ev_html = "".join(
            f"<li><span class='muted'>{esc(e['timestamp'][:10])}</span> · "
            f"<span class='pill neutral'>{esc(ev_labels.get(e['event_type'], e['event_type']))}</span> "
            f"<strong>{esc(e['title'])}</strong>{(' · ' + esc(e['notes'][:60])) if e.get('notes') else ''}</li>"
            for e in sd["events"][:5]
        )
        events_box_body = (
            (f"<ul class='ev-list'>{ch_html}{ev_html}</ul>")
            if (ch_html or ev_html)
            else f"<p class='muted' style='margin:0'>{'No notable changes or context events in this period.' if en else 'Keine besonderen Änderungen oder Ereignisse im Zeitraum.'}</p>"
        )

        dq = sd["data_quality"]
        dq_badge = _conf_pill(dq["overall_confidence"], dq["total_feedings"], lang)

        allergies = (p.get("allergies") or "").strip()
        conds = (p.get("conditions") or "").strip()
        em_line = ""
        if allergies or conds:
            parts = []
            if allergies:
                parts.append(f"<strong>{esc(t['allergies'])}:</strong> {esc(allergies[:120])}")
            if conds:
                parts.append(f"<strong>{esc(t['conditions'])}:</strong> {esc(conds[:120])}")
            em_line = f"<div class='box' style='margin-bottom:9px'>{' · '.join(parts)}</div>"

        return (
            f"<article class='sheet'>"
            f"<header class='sh-head'>"
            f"<div class='sh-pet'>{_avatar(p['name'][:1].upper(), p['color'], dog)}"
            f"<div><h1>{esc(p['name'])}</h1><div class='sub'>{' · '.join(sub_parts)}</div></div></div>"
            f"<div class='sh-period'><strong>{'Vet 1-Page Summary' if en else 'Tierarzt-1-Seiten-Briefing'} ({sd['days']} {'days' if en else 'Tage'})</strong>"
            f"{esc(sd['period_start'])} – {esc(sd['period_end'])} · {'Data quality' if en else 'Datenqualität'}: {dq_badge}</div>"
            f"</header>"
            f"{rf_html}{em_line}"
            f"<div class='grid2'>"
            f"<div class='box'><h3>{'Weight summary' if en else 'Gewichtsverlauf'}</h3>{w_val}{w_sub}</div>"
            f"<div class='box'><h3>{'Medications, Supplements & Vaccines' if en else 'Medikamente, Supplements & Impfstatus'}</h3>{med_html}</div>"
            f"</div>"
            f"<div class='grid2'>"
            f"<div class='box'><h3>{'Top-3 Suspects & Triggers' if en else 'Top-3-Verdächtige & Trigger'}</h3>{tf_html}</div>"
            f"<div class='box'><h3>{'Vomiting & Stool Frequency' if en else 'Spuck- & Ausscheidungs-Frequenz'}</h3>{freq_html}</div>"
            f"</div>"
            f"<div class='box'><h3>{'Notable changes & context events' if en else 'Auffälligste Änderungen & Ereignisse'}</h3>{events_box_body}</div>"
            f"<footer class='disc-foot'><span>{esc(app_name())} · {now.strftime(t['dfmt'])}</span>"
            f"<span>{esc(t['intol_disc'])}</span></footer>"
            f"</article>"
        )

    sheets_html = "".join(render_sheet(s) for s in summaries) or (
        f"<article class='sheet'><p class='muted'>{'No animals configured yet.' if en else 'Noch keine Tiere angelegt.'}</p></article>"
    )

    aid_q = f"&animal_id={animal_id}" if animal_id is not None else ""
    cc_q = f"&cc={esc(cc)}" if cc else ""
    sw_30 = f"/api/export/vet-summary?days=30&lang={lang}&autoprint=0{aid_q}{cc_q}"
    sw_90 = f"/api/export/vet-summary?days=90&lang={lang}&autoprint=0{aid_q}{cc_q}"

    doc = f"""<!DOCTYPE html><html lang="{lang}"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(app_name())} – {'Vet 1-Page Summary' if en else 'Tierarzt-1-Seiten-Anamnesebogen'}</title>{FONT_LINK}<style>{ONEPAGER_CSS}</style></head><body>
<div class="no-print">
  <div><strong>🐾 {esc(app_name())} – {'1-Page Vet Summary' if en else '1-Seiten-Anamnesebogen'}</strong></div>
  <div class="toggle-grp">
    <a class="btn {' ' if days_clean == 30 else 'gh'}" style="text-decoration:none" href="{sw_30}">30 {'days' if en else 'Tage'}</a>
    <a class="btn {' ' if days_clean == 90 else 'gh'}" style="text-decoration:none" href="{sw_90}">90 {'days' if en else 'Tage'}</a>
    <button class="btn" onclick="window.print()">{t['print_btn']}</button>
    <button class="btn gh" onclick="window.close()">{t['close']}</button>
  </div>
</div>
<div class="wrap">{sheets_html}</div>
{"<script>window.addEventListener('load',()=>{setTimeout(()=>window.print(),500)});</script>" if autoprint else ''}
</body></html>"""
    return HTMLResponse(content=doc)


@router.get("/vet-summary.pdf")
def export_vet_summary_pdf(
    animal_id: Optional[int] = None,
    days: int = 30,
    lang: Optional[str] = None,
    cc: str = "",
):
    """Serverseitiges PDF für den 1-Seiten-Anamnesebogen (WeasyPrint)."""
    if not HAVE_PDF:
        raise HTTPException(status_code=501, detail="PDF-Erzeugung ist auf dem Server nicht installiert (Paket weasyprint)")
    resp = export_vet_summary(animal_id=animal_id, days=days, lang=lang, cc=cc, autoprint=0)
    pdf = HTML(string=_prepare_for_pdf(resp.body.decode("utf-8")), base_url="file:///").write_pdf()
    return Response(content=pdf, media_type="application/pdf",
                    headers={"Content-Disposition": 'attachment; filename="vet-summary.pdf"', "Cache-Control": "no-store"})
