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

## Bericht und CSV
Der Bericht ist eine HTML-Datei mit eingebetteten Fotos (bis 40 MB). Sie wird über den Teilen-Dialog gespeichert oder versendet
und im Browser als PDF gedruckt. CSV wie am Server.

## Noch offen
Abgleich mit einem Server (MS5), Android-Benachrichtigungen (MS6).
