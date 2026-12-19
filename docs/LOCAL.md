# Local Mode (On-Device SQLite)

The Android app can run completely standalone ("Local on this device") without a server. All structured data resides in an on-device SQLite database (`@capacitor-community/sqlite`) in private app storage, and photos are stored as files under `uploads/`.

## Architecture

- **Generated schema & assets (`tools/gen-local-schema.py`):** Three files in `app/static/local/` are generated directly from the Python backend so server and local definitions never drift:
  - `schema.js` — SQLite DDL (tables, indexes, HLC sync triggers) and seed data with zero HLC timestamps.
  - `report-assets.js` — Report CSS, templates, and multi-table CSV-ZIP queries (`app/report.py`, `app/export_all.py`).
  - `reminders-assets.js` — Reminder templates and timing constants (`app/push.py`).
  - Run `python tools/gen-local-schema.py` after any backend DB schema, report, export, or reminder change; `tests/test_local_schema.py` enforces currency with `--check`.
- **Runtime modules (`app/static/local/`):**
  - `db.js` — SQLite driver adapter providing serialization locks, transaction rollback/commit, and normalized error codes.
  - `localapi.js` — JavaScript implementation of the server REST API (`/api/bootstrap`, pets, catalogs, feedings, vomits, meds, findings, health, vets, features, full pantry inventory management, exports).
  - `report.js` — Offline HTML vet report, feeding CSV, and full CSV-ZIP generator.
  - `zip.js` — Zero-dependency ZIP reader/writer with CRC-32 verification.
  - `reminders.js` & `notify.js` — Pure-JS reminder calculator and `@capacitor/local-notifications` scheduler (see [REMINDERS.md](REMINDERS.md)).
  - `synccore.js`, `syncengine.js`, & `linkui.js` — HLC merge core, background server sync loop, and linking UI (see [SYNC.md](SYNC.md)).
  - `boot.js` — Database initialization, schema migration check, and built-in self-test accessible from the mode selection screen.
- **API parity testing:** `tests/frontend/local-parity.js` executes an identical 533-assertion workflow against both the live FastAPI server and `localapi.js` (running on Node 22 `node:sqlite`), verifying response bodies, inventory calculations, HTML reports, CSVs, photos, and restore behavior.

## Backup, Merge & Restore

- **Create backup (*More → Data & backup → Create backup*):** Produces a checksum-verified ZIP containing `meowmetrics.json` (all synchronized tables) and `uploads/<photo>`. Without a server, this archive is the only copy of your data — store it outside the device regularly.
- **Merge backup:** Applies records from a ZIP backup using the same field-level HLC merge rules as server sync (`synccore.js`), preserving newer local edits.
- **Restore backup:** Validates checksums first, exports an automatic safety backup of the current local database via the share dialog, replaces all tables inside a single transaction, and generates a fresh sync node ID (preventing stale cursor conflicts if later linked to a server).

## Reports & Exports in Local Mode

- **Vet report:** Generated as a standalone HTML file (without embedded photos) and exported via the Android share dialog; open in any browser to print as PDF.
- **CSV & CSV-ZIP:** Matches server output for `/api/export/csv` and `/api/export/all.zip` (one CSV per domain table defined in `app/export_all.py`).

## Server Linking

*More → Data & backup → Server connection* links a local database to a self-hosted MeowMetrics server (HTTPS, `CORS_ORIGINS=https://localhost`). On initial link, choose one of three strategies:
- **Merge:** Bidirectional HLC merge keeping newer edits from both sides.
- **Upload local data:** Pushes local records without pulling existing server state first.
- **Download server data:** Replaces local data with server data (after taking a safety backup).

Once linked, `syncengine.js` synchronizes records over `POST /api/sync` and photos over `/api/media/*` (Wi-Fi only by default, max 100 uploads and 100 downloads per cycle) on launch, on app resume, every 5 minutes, and manually while the app is open.

## Feature Scope vs. Server Mode

- **Supported locally:** All feeding, snack, drink, medication, incident (vomit/stool/finding), health measurement, vaccination, treatment, vet clinic, pantry inventory (deductions, batch purchases, shopping list, stock alerts), basic analytics (variety ranking, acceptance matrix, intolerance radar, variety view), exports, and local Android notifications.
- **Server-only:** Multi-user accounts and the 6 server-computed **Behavior & Acceptance Analytics** modules (`GET /api/analytics/behavior`). In local-only mode, the Analytics view displays a clear notice explaining that a server connection is required, together with a direct link to the GitHub repository, while keeping basic local analytics active.
