# Lokaler Modus

Die Android-App kann ohne Server laufen („Lokal auf diesem Gerät“). Die Daten liegen in einer SQLite-Datenbank
(`@capacitor-community/sqlite`) im geschützten App-Speicher, Fotos als Dateien unter `uploads/`.

## Aufbau
- `app/static/local/schema.js` und `report-assets.js` werden aus dem Server-Code erzeugt: `python tools/gen-local-schema.py`
  (`--check` prüft, ob sie aktuell sind; der pytest-Test `tests/test_local_schema.py` macht das automatisch).
  Nach jeder Änderung am Server-Schema oder an `report.py` neu erzeugen.
- `local/db.js` Adapter (Reihenfolge-Sperre, Transaktionen, Fehlercodes), `local/localapi.js` die Server-API in JavaScript,
  `local/report.js` Bericht und CSV, `local/zip.js` ZIP, `local/boot.js` Start und Selbsttest.
- Der Paritätstest `tests/frontend/local-parity.js` führt denselben Ablauf gegen den Python-Server und die lokale Variante aus
  und vergleicht Antworten, Bericht-HTML, CSV, Dateien und die Wiederherstellung.

## Sicherung
*Mehr → Daten & Backup → Sicherung erstellen* liefert eine ZIP-Datei: `meowmetrics.json` (alle Tabellen) und `uploads/<Foto>`.
Ohne Server ist sie die einzige Kopie der Daten, deshalb regelmäßig außerhalb des Geräts ablegen.
*Wiederherstellen* ersetzt alle lokalen Daten. Die Datei wird vollständig geprüft (Prüfsummen), bevor etwas geändert wird;
die Datenbank wird in einer Transaktion ersetzt. Das Gerät bekommt dabei eine neue Knoten-ID (wichtig für den späteren Abgleich).

## Bericht, CSV und Gesamtexport
Der Bericht ist eine HTML-Datei ohne Fotos. Er wird über den Teilen-Dialog gespeichert oder versendet und im Browser als PDF gedruckt.
Die CSV enthält wie am Server alle Fütterungen. *Alles als CSV-ZIP exportieren* liefert eine CSV je Bereich (Tiere, Fütterungen,
Spucken, Kot/Befunde, Präparate, Messwerte, Impfungen, Behandlungen, Behandlungs-Einträge). Die Abfragen stehen in `app/export_all.py`
und werden mit dem Generator in die App übernommen; der Export gibt es am Server unter `/api/export/all.zip`.
Vor dem Wiederherstellen wird der aktuelle Stand automatisch über den Teilen-Dialog gesichert.

## Noch offen
Abgleich mit einem Server (MS5), Android-Benachrichtigungen (MS6).

## Server-Verbindung
*Mehr → Daten & Backup → Server-Verbindung* verbindet die lokale Datenbank mit einem MeowMetrics-Server (HTTPS, `CORS_ORIGINS=https://localhost`).
Bei der ersten Verbindung wählst du: *Zusammenführen* (beide Richtungen), *Lokale Daten hochladen* (Serverbestand wird nicht geladen)
oder *Serverdaten herunterladen* (lokale Daten werden ersetzt, vorher Sicherung). Abgleich über `/api/sync` mit demselben Kern wie die Sicherung
(`local/synccore.js`), Fotos über `/api/media/*` (standardmäßig nur im WLAN, je Lauf höchstens 100 hoch und 100 herunter).
Er läuft beim Start, beim Zurückkehren in die App, alle 5 Minuten und per Knopf – nur bei geöffneter App.
