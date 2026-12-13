#!/usr/bin/env python3
"""Erzeugt für den Paritätstest (tests/frontend/reminders-parity.js) ein Szenario und die Referenzausgabe von app/push.py.

Aufruf:  python tests/reminders_expected.py ausgabe.json     (im venv, wie die übrigen Tests)

Ausgabe (JSON):
  data       Datenstand in der Form von /api/bootstrap (profiles, feedings, vaccinations, treatments)
  probes     [{now, lang, features, expected:[[title, body, tag], ...]}]   push.run_once zu einem Zeitpunkt, jeweils mit leerem Sendestand
  sequence   Lauf von run_once alle 30 Minuten mit durchgehendem Sendestand: [[datum, titel, body, tag], ...]
  picks, rounds   Kontrollwerte für pick() und round()
"""
import json
import os
import random
import sqlite3
import sys
import tempfile
from datetime import date, datetime, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.environ["DATA_DIR"] = tempfile.mkdtemp(prefix="mm-rem-")
os.environ["APP_NAME"] = "MeowMetrics"
sys.path.insert(0, ROOT)

import app.main as main  # noqa: E402  (legt die Datenbank an)
import app.push as push  # noqa: E402
from app import cats as cats_m, health as health_m  # noqa: E402

T0 = date(2026, 11, 20)


def d(offset, hm="00:00"):
    return (T0 + timedelta(days=offset)).isoformat() + "T" + hm


def seed():
    c = sqlite3.connect(main.DB_PATH)
    cats = [("Mia", "cat", "2021-11-21"),            # Geburtstag am Tag T0+1
            ("Rex", "dog", "2019-12-04"),            # 14 Tage vorher: T0
            ("Bello", "dog", "2022-11-20"),          # Geburtstag am Tag T0
            ("Nala", "cat", "2020-02-29"),           # Schalttag
            ("Welpe", "dog", "2026-11-20")]          # unter einem Jahr: keine Nachricht
    for i, (n, sp, bd) in enumerate(cats, start=1):
        c.execute("INSERT INTO cats (name, species, sort, birthday) VALUES (?, ?, ?, ?)", (n, sp, i, bd))
    rng = random.Random(7)
    n = 0

    def feed(cat, ts, batch, kind="food"):
        c.execute("INSERT INTO feedings (batch_id, cat_name, manufacturer_name, food_name, rating, notes, timestamp, kind) "
                  "VALUES (?,?,?,?,3,'',?,?)", (batch, cat, "M", "S", ts, kind))

    for off in range(-20, 1):
        if off < 0:
            for hm, base in (("08", 8 * 60), ("13", 13 * 60), ("19", 19 * 60)):
                m = base + rng.randint(-20, 20)
                ts = d(off, f"{m // 60:02d}:{m % 60:02d}")
                n += 1
                for cat in ("Mia", "Rex"):      # zwei Tiere, eine Runde: zählt einmal
                    feed(cat, ts, f"b{n}")
            n += 2
            feed("Mia", d(off, "10:00"), f"c{n}")        # Paar 10:00 / 10:01 -> Mittel 600,5 (Rundung zur geraden Zahl)
            feed("Mia", d(off, "10:01"), f"c{n + 1}")
            feed("Mia", d(off, "23:30"), f"s{n}", "snack")   # Snacks zählen nicht
            c.execute("INSERT INTO feedings (batch_id, cat_name, manufacturer_name, food_name, rating, notes, timestamp, kind) "
                      "VALUES (NULL,'Rex','M','S',3,'',?, 'food')", (d(off, "21:15"),))   # ohne batch_id (id zählt)
        else:
            feed("Mia", d(0, "08:05"), "today1")
    # Impfungen
    cid = {r[1]: r[0] for r in c.execute("SELECT id, name FROM cats")}
    vac = [("Mia", "Tollwut", "2025-11-18", d(25)[:10], 0, None),
           ("Mia", "Tollwut", "2024-01-01", "2025-01-01", 0, None),    # älterer Eintrag: wird übergangen
           ("Mia", "Leukose", "2025-11-01", d(6)[:10], 0, None),
           ("Rex", "Grundimmunisierung", "2025-11-01", d(-3)[:10], 0, None),
           ("Rex", "Zwinger", "2024-01-01", d(-7)[:10], 0, None),      # an T0 genau -7 Tage (Grenzfall), ab T0+1 zu lange abgelaufen
           ("Rex", "Tollwut", None, None, 0, d(3)[:10]),               # geplant
           ("Mia", "Parasiten", None, None, 0, d(14)[:10]),            # geplant, 14 Tage
           ("Nala", "Tollwut", "2025-01-01", None, 1, None)]           # läuft nie ab
    for name, v, g, u, ne, pl in vac:
        c.execute("INSERT INTO vaccinations (cat_id, vaccine_name, date_given, valid_until, no_expiry, planned_date) VALUES (?,?,?,?,?,?)",
                  (cid[name], v, g, u, ne, pl))
    c.execute("INSERT INTO vaccinations (cat_id, vaccine_name, date_given, valid_until) VALUES (999,'Weg',?,?)", ("2025-01-01", d(2)[:10]))
    # Behandlungen
    def treat(cat, title, start, iv, active=1, logs=()):
        tid = c.execute("INSERT INTO treatments (cat_id, title, start_timestamp, interval_hours, notes, is_active) VALUES (?,?,?,?,'',?)",
                        (cid[cat], title, start, iv, active)).lastrowid
        for ts in logs:
            c.execute("INSERT INTO treatment_logs (treatment_id, timestamp, log_type, value_comment) VALUES (?,?,'Medikament','')", (tid, ts))
    treat("Mia", "Zahn-OP", d(-1, "21:00"), 8, logs=[d(0, "01:00")])       # fällig T0 09:00
    treat("Rex", "Wunde", d(-1, "10:00"), 24)                              # fällig T0 10:00
    treat("Mia", "Alt", d(-9, "10:00"), 6, active=0)                       # abgeschlossen
    treat("Rex", "Ohne Intervall", d(-1, "10:00"), None)
    treat("Bello", "Überfällig", d(-2, "06:00"), 12)                       # schon beim Start überfällig
    c.commit()
    c.close()


def collect(now_utc, lang, user_id=None):
    out = []

    def send(sub, payload):
        out.append([payload["title"], payload["body"], payload["tag"]])
        return True, ""
    conn = push._db()
    conn.execute("DELETE FROM push_subs")
    conn.execute("INSERT INTO push_subs (endpoint, user_id, p256dh, auth, lang, tz, created) VALUES ('e1', ?, 'x', 'y', ?, 0, 0)", (user_id, lang))
    conn.commit()
    conn.close()
    push.run_once(now_utc, send)
    return out


def reset_state():
    conn = push._db()
    for t in ("push_sent", "push_treat", "push_vac_sent"):
        conn.execute(f"DELETE FROM {t}")
    conn.commit()
    conn.close()


def main_():
    seed()
    data = {"profiles": cats_m.profiles(), "feedings": main.get_feedings(limit=5000),
            "vaccinations": health_m.list_vaccinations(cat_id=None),
            "treatments": health_m.list_treatments(cat_id=None, active=None)}
    # Zeitpunkte: Raster über drei Tage, dazu Randfälle (Schalttag, Fenstergrenzen)
    times = [datetime.combine(T0, datetime.min.time()) + timedelta(minutes=20 * i) for i in range(0, 3 * 72 + 1)]
    for day in ("2027-02-14", "2027-02-28", "2027-03-01", "2028-02-15", "2028-02-28", "2028-02-29"):
        for hm in ("08:59", "09:00", "11:59", "12:00"):
            times.append(datetime.fromisoformat(f"{day}T{hm}"))
    fx_variants = [None, {"push": True, "food": False, "vaccination": True, "treatment": True},
                   {"push": True, "food": True, "vaccination": False, "treatment": False}, {"push": False}]
    probes = []
    conn = push._db()
    for i, fx in enumerate(fx_variants):
        uid = None
        if fx is not None:
            uid = 100 + i
            conn.execute("INSERT OR REPLACE INTO user_features (user_id, features, setup_done) VALUES (?, ?, 1)", (uid, json.dumps(fx)))
    conn.commit()
    conn.close()
    for lang in ("de", "en"):
        for i, fx in enumerate(fx_variants):
            for t in times:
                if fx is not None and (t.minute != 0 or t.hour % 3 != 0):
                    continue          # Varianten mit Schaltern nur an einem dünneren Raster
                if lang == "en" and fx is not None:
                    continue
                reset_state()
                exp = collect(t, lang, None if fx is None else 100 + i)
                probes.append({"now": t.strftime("%Y-%m-%dT%H:%M"), "lang": lang, "features": fx, "expected": exp})
    # Durchgehender Lauf (Sendestand bleibt erhalten)
    reset_state()
    seq = []
    t = datetime.combine(T0, datetime.min.time())
    while t < datetime.combine(T0 + timedelta(days=40), datetime.min.time()):
        for title, body, tag in collect(t, "de"):
            seq.append([t.strftime("%Y-%m-%d"), title, body, tag])
        t += timedelta(minutes=30)
    picks = []
    for seed_s in ("1:pre:2026", "vac:3:Tollwut:30:2026-12-15", "Ärger:ß€😀", "x"):
        for n in (1, 2, 3, 7):
            picks.append([seed_s, n, push.pick(seed_s, list(range(n)))])
    rounds = [[x, round(x)] for x in (0.5, 1.5, 2.5, 449.5, 450.5, 600.5, 601.5, 10.49, 10.51)]
    json.dump({"data": data, "probes": probes, "sequence": seq, "picks": picks, "rounds": rounds, "t0": T0.isoformat()},
              open(sys.argv[1], "w", encoding="utf-8"), ensure_ascii=False)
    print(f"{len(probes)} Zeitpunkte, {len(seq)} Nachrichten im Durchlauf")


if __name__ == "__main__":
    main_()
