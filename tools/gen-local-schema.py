#!/usr/bin/env python3
"""Erzeugt app/static/local/schema.js aus einer frisch angelegten Server-Datenbank (wie ein Serverstart).

Aufruf:  python tools/gen-local-schema.py           schreibt die Datei
         python tools/gen-local-schema.py --check   prüft nur, ob sie aktuell ist (Exit-Code 1 wenn nicht)

Inhalt: DDL (Tabellen, Indizes, Trigger) und Beispieldaten mit Nullstempel in fts.
Nicht enthalten: Benutzer/Sitzungen, Push-Tabellen und alle Sync-Metadaten (sync_clock, sync_ctx, sync_log,
sync_tomb, sync_pending). Diese legt local/localapi.js in init() selbst an.
"""
import json
import os
import sqlite3
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "app", "static", "local", "schema.js")

# Tabellen, die es lokal nicht gibt (Server-Anmeldung, Push)
SKIP_TABLES = {"users", "sessions", "sync_ops", "push_subs", "push_treat", "push_vac_sent", "push_sent"}
# Tabellen, deren Struktur übernommen wird, deren Zeilen aber nicht
NO_DATA = {"sync_clock", "sync_ctx", "sync_log", "sync_tomb", "sync_pending"}


def fresh_db() -> str:
    d = tempfile.mkdtemp(prefix="mm-schema-")
    env = dict(os.environ, DATA_DIR=d, PYTHONPATH=ROOT)
    env.pop("CORS_ORIGINS", None)
    r = subprocess.run([sys.executable, "-c", "import app.main"], cwd=ROOT, env=env, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit("import app.main fehlgeschlagen:\n" + r.stderr)
    return os.path.join(d, "tracker.db")


def build() -> str:
    conn = sqlite3.connect(fresh_db())
    conn.row_factory = sqlite3.Row
    master = conn.execute("SELECT type, name, tbl_name, sql FROM sqlite_master "
                          "WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid").fetchall()
    ddl = []
    for kind in ("table", "index", "trigger"):   # Reihenfolge: erst Tabellen, dann Indizes, dann Trigger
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
    return ("/* GENERIERT von tools/gen-local-schema.py – nicht von Hand ändern.\n"
            "   Neu erzeugen: python tools/gen-local-schema.py */\n"
            f"window.LOCAL_SCHEMA = {body};\n")


def main():
    text = build()
    if "--check" in sys.argv:
        cur = open(OUT, encoding="utf-8").read() if os.path.exists(OUT) else ""
        if cur != text:
            print("app/static/local/schema.js ist nicht aktuell. Bitte `python tools/gen-local-schema.py` ausführen.")
            sys.exit(1)
        print("schema.js ist aktuell.")
        return
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write(text)
    print(f"geschrieben: {os.path.relpath(OUT, ROOT)}")


if __name__ == "__main__":
    main()
