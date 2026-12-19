# Local Mode

The Android app can run without a server ("Local on this device"). All data is stored in an on-device SQLite database (`@capacitor-community/sqlite`) in private app storage, with photos saved as files under `uploads/`.

## Architecture
- `app/static/local/schema.js`, `report-assets.js`, and `reminders-assets.js` are generated from the server code via `python tools/gen-local-schema.py` (`--check` verifies they are up to date; `tests/test_local_schema.py` enforces this automatically). Regenerate them after any change to the server schema, `report.py`, or `push.py`.
- `local/db.js` provides the SQLite adapter (serialization lock, transactions, error codes), `local/localapi.js` implements the server REST API in JavaScript, `local/report.js` generates reports and CSVs, `local/zip.js` handles ZIP archives, and `local/boot.js` handles startup and self-tests.
- The parity test `tests/frontend/local-parity.js` runs the same sequence of operations against both the Python server and the local JavaScript implementation, comparing API responses, report HTML, CSV output, files, and backup restoration.

## Backup & Restore
*More → Data & backup → Create backup* produces a ZIP file containing `meowmetrics.json` (all tables) and `uploads/<photo>`. Without a server, this archive is the sole copy of your data, so store it safely outside the device regularly.
*Restore* replaces all local data. Before anything is modified, the archive is fully validated (checksums), a safety backup of the current state is exported via the share dialog, and the database is replaced inside a single transaction. The device receives a fresh node ID upon restore (important for subsequent synchronization).

## Reports, CSV & Full Export
Reports are generated as standalone HTML files without photos, exported via the Android share dialog, and can be printed to PDF from a browser.
The standard CSV export contains all feedings, matching the server format. *Export all as CSV-ZIP* produces one CSV file per domain (pets, feedings, vomits, stool/findings, medications, health values, vaccinations, treatments, treatment logs). The underlying SQL queries live in `app/export_all.py` and are bundled into the app by the generator; on the server, the same export is served at `/api/export/all.zip`.

## Server Linking
*More → Data & backup → Server connection* links a local database to a MeowMetrics server (HTTPS, `CORS_ORIGINS=https://localhost`).
On initial link, you choose between *Merge* (bidirectional), *Upload local data* (does not pull server data), or *Download server data* (replaces local data after creating a backup). Synchronization runs via `/api/sync` using the same merge core as ZIP backups (`local/synccore.js`), while photos sync over `/api/media/*` (Wi-Fi only by default, up to 100 uploads and 100 downloads per run). Sync runs on app launch, when returning to the app, every 5 minutes, and on demand — only while the app is open.

> **Note on Behavior Analytics:** Basic on-device analytics (variety ranking, acceptance matrix, intolerance radar, variety detail view) work locally. The 6 server-side Behavior & Acceptance Analytics modules (`GET /api/analytics/behavior`) require a server connection.
