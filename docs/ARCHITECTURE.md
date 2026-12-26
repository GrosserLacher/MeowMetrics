# System Architecture

MeowMetrics is a lightweight, zero-cloud web and mobile application built with **FastAPI + SQLite** on the backend and **zero-bundler Vanilla JavaScript** on the frontend. The same frontend runs as a browser web app, an installable PWA, and a bundled Capacitor Android APK (in either Server Mode or Local-Only SQLite Mode).

## High-Level Topology

```text
+-------------------------------------------------------------------+
| Clients                                                           |
|  - Browser / PWA (Service Worker mm-static-v2 + IndexedDB)        |
|  - Android APK (Capacitor 7, bundled app/static)                  |
|      * Server Mode: HTTPS + Bearer token + IndexedDB cache/outbox |
|      * Local Mode:  on-device SQLite (localapi.js) + HLC sync     |
+---------------------------------+---------------------------------+
                                  | HTTPS (Cookie / Bearer / ?k=media_key)
                                  v
+-------------------------------------------------------------------+
| FastAPI Application (app/main.py, Uvicorn, GZipMiddleware)        |
|  - Auth & Idempotency Middleware (require_login, X-Client-Id)     |
|  - Domain Routers: cats, extras, health, meds, findings, vets,    |
|    features, inventory, analytics, report, push, sync             |
+---------------------------------+---------------------------------+
                                  | sqlite3 (WAL mode) + filesystem
                                  v
+-------------------------------------------------------------------+
| Persistent Data Volume (DATA_DIR, default /app/data)              |
|  - tracker.db           (SQLite WAL database)                     |
|  - uploads/             (pet, vomit, and finding images)          |
|  - vapid_private.pem    (Web Push VAPID keypair)                  |
+-------------------------------------------------------------------+
```

## Backend Structure (`app/`)

All backend modules use Python's standard `sqlite3` directly (no ORM) and support both package imports (`uvicorn app.main:app`) and flat module imports (`uvicorn main:app`).

| Module | Responsibility |
|---|---|
| `app/main.py` | FastAPI app setup, GZip/CORS middleware, auth/session/idempotency middleware, `/api/bootstrap`, core CRUD (`cats`, `manufacturers`, `foods`, `feedings`, `vomits`), CSV/legacy-PDF/DB exports, PWA index/manifest/SW serving. |
| `app/analytics_behavior.py` | Pure-Python calculation engine (no FastAPI dependency) for all 6 Behavior & Acceptance Analytics modules (Block 2). |
| `app/analytics_intolerance.py` | Pure-Python calculation engine (no FastAPI dependency) for all 5 Vomiting & Intolerance Analytics modules (Block 1: ingredient triggers, latency buckets, fasting detector, relative risk + Wilson bound, 7/30/90-day rolling trends) plus 3-tier confidence & data-quality metadata. |
| `app/analytics_quality.py` | Pure-Python engine for the 3-tier confidence traffic light, data-quality flags, `hours_since_last_stool`, and individually testable deterministic Red-Flag rules. |
| `app/analytics.py` | FastAPI router exposing `GET /api/analytics/behavior`, `GET /api/analytics/intolerance`, and `GET /api/analytics/health-signals`. |
| `app/events.py` | `context_events` table migration and CRUD router (`/api/events`), including optional read-only overlay merging of `vaccinations` and `treatments`. |
| `app/gallery.py` | Chronological photo comparison timeline API (`GET /api/gallery`) across `vomits` and `findings` with `exists_on_disk` verification. |
| `app/inventory.py` | Pantry stock tracking in integer hundredths, 3-level default portions, atomic feeding deductions/reversals, batch purchases, dynamic shopping list, movement audit log. |
| `app/extras.py` | Species, per-kind catalogs (`food`/`snack`/`drink`), configurable vomit categories (`relevant` flag), 2–7 rating levels, default drink. |
| `app/cats.py` | Extended pet profile fields, numeric sort reordering, and pet photo uploads. |
| `app/health.py` | Health measurement fields & values, vaccinations & vaccine types, post-op treatments & care logs. |
| `app/meds.py` | Medications/supplements catalog (fixed units) and batch medication logs. |
| `app/findings.py` | Bristol stool scale (1–7) and photo-backed observations (skin/wound/ear/other, up to 4 images). |
| `app/vets.py` | Vet clinic address book linked from `cats.vet_clinic_id`. |
| `app/features.py` | Per-user feature visibility toggles and onboarding wizard state (`user_features`). |
| `app/audit.py` | Context-var creator attribution (`created_by`, `created_by_name`) written across entry tables. |
| `app/report.py` | Multi-category vet HTML/PDF reports (WeasyPrint, including per-pet vomiting & intolerance analytics summary) and `/api/export/all.zip`. |
| `app/export_all.py` | Shared SQL table definitions for `/api/export/all.zip` (also exported to local Android mode). |
| `app/push.py` | Background VAPID Web Push scheduler (feeding windows, birthdays, vaccines, treatments, inventory alerts). |
| `app/sync.py` | HLC sync triggers, `POST /api/sync`, `/api/sync/status`, and immutable `/api/media/*` endpoints. |

## Database Schema & Startup Migration Order

Schema migrations are additive and idempotent, executed sequentially at import/startup in `app/main.py`:

1. `init_db()` — Base tables (`settings`, `cats`, `manufacturers`, `foods`, `feedings`, `vomits`), `batch_id` backfill, seed food catalog.
2. `extras.migrate()` — `cats.species`/`sort`, `manufacturers.kind` (unique per `(name, kind)`), `feedings.kind`, performance indexes (`ix_feedings_ts`, `ix_feedings_cat_ts`, `ix_feedings_batch`, `ix_vomits_ts`), `vomit_types`, `rating_levels`, default drink.
3. `health.migrate_health()` — `cats.birthday`, `health_fields`, `health_values`, `vaccinations`, `vaccine_types`, `treatments`, `treatment_logs`.
4. `meds.migrate_meds()` — `meds`, `med_logs`.
5. `cats.migrate_cats()` — Extended profile columns (`breed`, `gender_fixed`, `lifestyle`, `color`, `chip_*`, `markings`, `allergies`, `conditions`, `permanent_meds`, `attending_doctor`, `photo`).
6. `findings.migrate_findings()` — `findings` table (including `straining` stool flag).
7. `events.migrate_events()` — `context_events` table and timestamp/animal indexes.
8. `vets.migrate_vets()` — `vet_clinics`, `cats.vet_clinic_id`.
8. `features.migrate_features()` — `user_features` table and legacy settings migration.
9. `inventory.migrate_inventory()` — Stock/portion columns on `manufacturers`, `foods`, `feedings`, `inventory_movements` table, and global food/snack inventory settings.
10. `audit.migrate()` — `created_by` and `created_by_name` columns across log tables.
11. `sync.migrate_sync()` — **Must run last.** Adds `uid`, `fts`, `cat_uid`, creates sync metadata tables, backfills baseline HLCs, and regenerates SQLite triggers for every table in `REGISTRY`.
12. `_enable_wal()` — Enables SQLite `PRAGMA journal_mode = WAL` for concurrent reads during writes.
13. `init_auth_tables()` — Creates server-local `users`, `sessions`, and `sync_ops` (pruning `sync_ops` older than 90 days).

> **Important:** Any schema change to synchronized tables, `report.py`, `export_all.py`, or `push.py` requires running `python tools/gen-local-schema.py` to keep `app/static/local/` in sync (enforced by `tests/test_local_schema.py`).

## Security, Auth & Request Idempotency

All `/api/*` and `/uploads/*` routes (except `/api/auth/status`, `/api/login`, `/api/setup-admin`) pass through `require_login` in `app/main.py`:
- **Passwords:** Salted `hashlib.scrypt` (`n=2^14, r=8, p=1`), constant-time verification via `hmac.compare_digest`, 0.6s delay on failed login.
- **Sessions:** Stored as SHA-256 hashes in `sessions` with 400-day rolling expiration. Browser/PWA uses `HttpOnly`, `SameSite=Lax` cookie (`cft_session`); Android uses `Authorization: Bearer <token>`.
- **Photo access (`media_key`):** Read-only per-user token accepted exclusively on `GET /uploads/*` and `GET /api/media/*` via `?k=<key>`, reset whenever the user's password changes.
- **Idempotency (`X-Client-Id`):** Mutating `/api/*` requests (`POST`/`PUT`/`DELETE`) carrying an `X-Client-Id` header (8–80 chars) are cached in `sync_ops` on HTTP 2xx. Retried offline queue requests replay the original status/body with header `X-Replayed: 1` without duplicating records.

## Frontend Architecture (`app/static/`)

The frontend is a build-free single-page application loaded directly by `app/static/index.html` (cache-busted via `?v=27`; `window.APP_VERSION` is injected by both the server and the Android bundle):
- **Data access (`api.js`):** Single `BACKEND` gateway abstracting browser cookies, Android Bearer tokens, and Local Mode (`BACKEND.local`).
- **State (`state.js`):** Global state loaded via a single `GET /api/bootstrap` call, grouped into in-memory batches (`B0`/`B`, `V0`/`V`, `MG0`/`MG`, `FD0`/`FD`, `CATS`, `CAT`, `RL`, `INV`, `PRF`, `VAC`, `TR`, `VETS`). `applyHide()` respects the `HD` ("Hide deleted animals") toggle.
- **Rendering (`app.js`, `views/*.js`):** Declarative HTML string rendering with delegated `click`/`input`/`change` listeners (`data-a`, `data-b`, `data-e`). Modular views: `today.js`, `history.js`, `analytics.js`, `gallery.js`, `pets.js`, `inventory.js`, `sheet.js`, `more.js`, `crop.js`, `common.js`.
- **Screen transitions, gestures, bottom-sheets & haptics (`app.js`, `sheet.js`, `common.js`, `styles.css`):** Pure CSS crossfade + subtle lift (`150 ms`, `cubic-bezier(0.22, 1, 0.36, 1)`, `opacity` + `translate3d`) on decoupled view/subview containers so top/bottom navigation and `.seg` sub-bars stay fixed. Unchanged view HTML skips DOM replacement to avoid remounting charts/heatmaps; bottom-sheets support drag-to-dismiss with `overscroll-behavior: contain` and background scroll lock; history cards provide a 3-dot (`⋮`) fallback menu plus configurable touch swipe gestures (*Separate right/left*, *Both actions on left swipe*, or *Off*) and confirmation + 4.5s optimistic Undo-Toast on log deletions. Scroll position is preserved for `Verlauf` and `Fotos` (reset on filter changes). Main tab switches, FAB actions, and gesture thresholds trigger native Android haptics (`MMNative.haptic` via `performHapticFeedback`, no `VIBRATE` permission required) or `navigator.vibrate` fallback, disabled under `prefers-reduced-motion: reduce` (which, together with `@media print`, disables all animations and transitions).
- **i18n (`i18n.js`):** German source strings translated live into English (or additional languages) via a `MutationObserver` on `document.body` supporting exact matches, substring replacements, and regex patterns.
- **Theming (`app.js`, `styles.css`):** CSS custom properties (`--bg`, `--card`, `--nav`, `--ink`, `--mut`, `--acc`, `--good`, `--ok`, `--warn`, `--bad`, etc.), automatic/manual Dark & Light modes, 9 Material-inspired presets, custom fonts, and adaptive desktop sidebar vs. compact floating rounded mobile PWA bottom bar.

## Offline PWA Strategy

1. **Service Worker (`app/static/sw.js`, cache `mm-static-v8`):**
   - Navigation (`/`): network-first, falls back to cached shell when offline.
   - Static assets & fonts: stale-while-revalidate.
   - `/api/*` and `/sw.js`: never cached by the Service Worker (all data caching lives in IndexedDB).
2. **IndexedDB (`meowmetrics`, managed by `sync.js`):**
   - `kv` store: caches `bootstrap`, `me`, `prefs`, `lastsync`, and per-filter analytics snapshots (`an:<filterKey>` and `an:int:<filterKey>`).
   - `outbox` store: persists offline mutations with generated UUID `X-Client-Id`, immediately merged into local views via `applyPending()` with a *"Waiting for sync"* pill, and flushed on `online`, `visibilitychange`, or every 30s.

## Deployment & Runtime

- **Container (`Dockerfile`):** `python:3.12-slim` with Pango/HarfBuzz/DejaVu/Liberation system packages for WeasyPrint PDF generation, running `uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips=*`.
- **Compose (`docker-compose.yml`):** Exposes `8090:8000`, mounts `./data:/app/data`, sets `TZ=Europe/Berlin` and `CORS_ORIGINS=https://localhost`.
- **Reverse Proxy:** Terminate TLS in front of port `8090` (Caddy, Nginx, Traefik) for PWA installability, Web Push, camera capture, and Android HTTPS connectivity.
