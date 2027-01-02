#!/usr/bin/env python3
"""Erzeugt app/static/local/schema.js, report-assets.js und reminders-assets.js aus dem Server-Code.

Aufruf:  python tools/gen-local-schema.py           schreibt die Dateien
         python tools/gen-local-schema.py --check   prüft nur, ob sie aktuell sind (Exit-Code 1 wenn nicht)

schema.js:        DDL (Tabellen, Indizes, Trigger) und Beispieldaten mit Nullstempel in fts.
report-assets.js: CSS, Texte und Konstanten des Berichts aus app/report.py (damit sie nur einmal gepflegt werden).
reminders-assets.js: Texte und Konstanten der Erinnerungen aus app/push.py.
Nicht im Schema: Benutzer/Sitzungen, Push und Sync-Metadaten (legt localapi.js in init() selbst an).
"""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "app", "static", "local")
SKIP_TABLES = {"users", "sessions", "sync_ops", "push_subs", "push_treat", "push_vac_sent", "push_sent",
               "sitter_passes", "sitter_checks", "sitter_logs"}
NO_DATA = {"sync_clock", "sync_ctx", "sync_log", "sync_tomb", "sync_pending"}


def server_env() -> dict:
    d = tempfile.mkdtemp(prefix="mm-schema-")
    env = dict(os.environ, DATA_DIR=d, PYTHONPATH=ROOT, PYTHONIOENCODING="utf-8")
    env.pop("CORS_ORIGINS", None)
    return env


def run_py(code: str, env: dict) -> str:
    r = subprocess.run([sys.executable, "-c", code], cwd=ROOT, env=env, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit("Python-Aufruf fehlgeschlagen (läuft das Skript im venv?):\n" + r.stderr)
    return r.stdout


def build_schema(env: dict) -> str:
    run_py("import app.main", env)
    conn = sqlite3.connect(os.path.join(env["DATA_DIR"], "tracker.db"))
    conn.row_factory = sqlite3.Row
    master = conn.execute("SELECT type, name, tbl_name, sql FROM sqlite_master "
                          "WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid").fetchall()
    ddl = []
    for kind in ("table", "index", "trigger"):
        ddl += [" ".join(r["sql"].split()) if kind != "trigger" else r["sql"].strip()
                for r in master if r["type"] == kind and r["tbl_name"] not in SKIP_TABLES]
    seed = []
    for r in master:
        t = r["name"]
        if r["type"] != "table" or t in SKIP_TABLES or t in NO_DATA:
            continue
        cols = [c["name"] for c in conn.execute(f"PRAGMA table_info({t})")]
        rows = [list(x) for x in conn.execute(f"SELECT {', '.join(cols)} FROM {t} ORDER BY rowid")]
        if rows:
            seed.append({"t": t, "c": cols, "r": rows})
    conn.close()
    body = json.dumps({"ddl": ddl, "seed": seed}, ensure_ascii=False, indent=1)
    meta = json.loads(run_py(
        "import json\nfrom app.sync import REGISTRY, NAME_UNIQUE\n"
        "print(json.dumps({'registry': [{'name': s.name, 'cols': s.cols, 'refs': s.refs, 'catname': s.catname} for s in REGISTRY],"
        " 'nameUnique': sorted(NAME_UNIQUE)}))\n", env).strip().splitlines()[-1])
    sync_body = json.dumps(meta, ensure_ascii=False, indent=1)
    return ("/* GENERIERT von tools/gen-local-schema.py – nicht von Hand ändern.\n"
            "   Neu erzeugen: python tools/gen-local-schema.py */\n"
            f"window.LOCAL_SCHEMA = {body};\n"
            f"window.LOCAL_SYNC = {sync_body};\n")


def build_assets(env: dict) -> str:
    code = ("import json\n"
            "from app.report import REPORT_CSS, FONT_LINK, HERO_CAT, TXT, EXTRA\n"
            "from app.extras import EN_VOMIT\n"
            "from app.main import KIND_DE, KIND_EN\n"
            "from app.export_all import TABLES\n"
            "from app.analytics_intolerance import (INGREDIENT_DEFINITIONS, DEFAULT_LATENCY_BUCKETS, "
            "DEFAULT_MIN_SAMPLES, DEFAULT_FASTING_THRESHOLD_HOURS, DEFAULT_CORRELATION_WINDOW_HOURS)\n"
            "intol = {'ingredients': [[k, de, en, list(ps)] for k, de, en, ps in INGREDIENT_DEFINITIONS], "
            "'latencyBuckets': [[k, l, h, lo, hi] for k, l, h, lo, hi in DEFAULT_LATENCY_BUCKETS], "
            "'minSamples': DEFAULT_MIN_SAMPLES, 'fastingHours': DEFAULT_FASTING_THRESHOLD_HOURS, "
            "'corrHours': DEFAULT_CORRELATION_WINDOW_HOURS}\n"
            "print(json.dumps({'css': REPORT_CSS, 'fontLink': FONT_LINK, 'heroCat': HERO_CAT, 'txt': TXT, 'extra': EXTRA,"
            " 'enVomit': EN_VOMIT, 'kindDe': KIND_DE, 'kindEn': KIND_EN, 'exportAll': TABLES, 'intolerance': intol}, ensure_ascii=False))\n")
    data = json.loads(run_py(code, env).strip().splitlines()[-1])
    body = json.dumps(data, ensure_ascii=False, indent=1)
    return ("/* GENERIERT von tools/gen-local-schema.py aus app/report.py und app/export_all.py – nicht von Hand ändern.\n"
            "   Neu erzeugen: python tools/gen-local-schema.py */\n"
            f"window.LOCAL_REPORT = {body};\n")


def build_reminders(env: dict) -> str:
    code = ("import json\n"
            "import app.push as p\n"
            "print(json.dumps({'feed': p.TEXT, 'bday': p.BDAY_TEXT, 'vac': p.VAC_TEXT, 'plan': p.VAC_PLAN_TEXT, 'treat': p.TREAT_TEXT,\n"
            " 'inventory': p.INVENTORY_TEXT, 'inventoryEmpty': p.INVENTORY_EMPTY_TEXT,\n"
            " 'const': {'bdayHour': p.BDAY_HOUR, 'bdayWindow': p.BDAY_WINDOW, 'vacStages': list(p.VAC_STAGES), 'planStages': list(p.PLAN_STAGES),\n"
            " 'bdayAdvance': p.BDAY_ADVANCE, 'delayMin': p.DELAY_MIN, 'windowMin': p.WINDOW_MIN}}, ensure_ascii=False))\n")
    data = json.loads(run_py(code, env).strip().splitlines()[-1])
    body = json.dumps(data, ensure_ascii=False, indent=1)
    return ("/* GENERIERT von tools/gen-local-schema.py aus app/push.py – nicht von Hand ändern.\n"
            "   Neu erzeugen: python tools/gen-local-schema.py */\n"
            f"window.LOCAL_REMINDERS = {body};\n")


def main():
    env = server_env()
    files = {"schema.js": build_schema(env), "report-assets.js": build_assets(env),
             "reminders-assets.js": build_reminders(env)}
    if "--check" in sys.argv:
        bad = [n for n, text in files.items()
               if (open(os.path.join(OUT_DIR, n), encoding="utf-8").read() if os.path.exists(os.path.join(OUT_DIR, n)) else "") != text]
        if bad:
            print("Nicht aktuell: " + ", ".join(bad) + ". Bitte `python tools/gen-local-schema.py` ausführen.")
            sys.exit(1)
        print("Schema und Bericht-Assets sind aktuell.")
        return
    os.makedirs(OUT_DIR, exist_ok=True)
    for n, text in files.items():
        with open(os.path.join(OUT_DIR, n), "w", encoding="utf-8") as f:
            f.write(text)
        print("geschrieben: app/static/local/" + n)


if __name__ == "__main__":
    main()
