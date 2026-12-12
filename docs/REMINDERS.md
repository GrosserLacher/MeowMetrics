# Erinnerungen (lokale Berechnung)

`app/static/local/reminders.js` ist ein Port der Erinnerungslogik aus `app/push.py` als **reine Funktionen** (keine Datenbank, keine Uhr, kein Gerätezugriff).
Texte und Konstanten stehen nur in `push.py` und werden von `tools/gen-local-schema.py` nach `reminders-assets.js` übernommen
(`python tools/gen-local-schema.py` nach Änderungen an `push.py`; pytest prüft mit `--check`).

## Schnittstelle (`window.MMReminders`)
| Funktion | Zweck |
|---|---|
| `due(data, nowLocal, {lang, features, state, nowEpoch})` | Was würde `push.run_once` jetzt an dieses Gerät senden? (Paritätstest) |
| `plan(data, nowLocal, {lang, features, state, horizonDays, feedDays})` | Wann soll welche Benachrichtigung erscheinen? `[{at, immediate, kind, key, title, body, tag}]` |
| `typicalSlots`, `dueSlots`, `dueBirthdays`, `dueVaccinations`, `duePlanned`, `dueTreatments` | Bausteine, 1:1 zu den gleichnamigen Funktionen in `push.py` |

`data` hat die Form von `/api/bootstrap` (`profiles`, `feedings`, `vaccinations`, `treatments`), `nowLocal` ist die Ortszeit als `YYYY-MM-DDTHH:MM`,
`features` sind die Schalter des Benutzers (`push`, `food`, `vaccination`, `treatment`; fehlend = an), `state` der bereits gesendete Stand.

## Abweichungen zu push.py
- Die Textauswahl (`push.pick`) nutzt FNV-1a statt `random.Random(seed)`, damit JS dieselbe Nachricht wählt. Der Server wählt dadurch für dieselben Tiere/Jahre ggf. einen anderen Text als zuvor.
- Futter-Erinnerungen werden nur `feedDays` (Standard 3) Tage vorausgeplant: Die üblichen Zeiten ändern sich, und ein später eingetragenes Futter kann der Plan nicht kennen. Nach jeder Datenänderung neu planen.
- Behandlungen: erste Fälligkeit, danach jeweils nach einem Intervall, bis ein neuer Log-Eintrag die Referenz ändert.

## Tests
`node tests/frontend/reminders-parity.js` (braucht das venv; ruft `tests/reminders_expected.py` auf): vergleicht ~600 Zeitpunkte (de/en, Feature-Schalter, Schalttag, Fenstergrenzen)
mit `push.run_once` und `plan()` mit einem 40-Tage-Lauf von `run_once` (Sendestand bleibt erhalten).
