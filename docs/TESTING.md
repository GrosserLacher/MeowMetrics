# Development, Testing & CI

This guide documents all automated test suites, code generation checks, and CI workflows used in MeowMetrics.

## Prerequisites

- **Backend tests:** Python 3.12+ with `requirements.txt` and `requirements-dev.txt` (`pytest`, `httpx`).
- **Frontend & local-mode tests:** Node.js 22+ (uses built-in `node:sqlite` plus `jsdom` from `tests/frontend/package.json`) and Python 3.12+ for live-server tests.

```bash
pip install -r requirements.txt -r requirements-dev.txt
```

## Backend Test Suite (`pytest`)

Run the full Python test suite from the repository root (`tests/conftest.py` automatically isolates `DATA_DIR` to a temporary directory):

```bash
python -m pytest -v
```

| Test File | Coverage |
|---|---|
| `tests/test_analytics_behavior.py` | All 6 Block-2 analytics modules: empty/minimal DB (`insufficient_data`, `low_sample`), single vs. multi-pet Harmony Score refusal penalty, all `kind` values (`food`/`snack`/`drink`/`all`), variable 2/3/5/7-level rating scales, period trends (`↑`/`→`/`↓`/`new`), timezone & midnight slot shifts (`Europe/Berlin`, `America/New_York`), fatigue streaks, brand benchmark + 12h vomit filtering, rotation HHI & overdue foods, `hide_deleted` & `animal_id`, HTTP auth/400/404 handling. |
| `tests/test_analytics_intolerance.py` | All 5 Block-1 vomiting & intolerance modules: multi-protein & umlaut token extraction, word-boundary precision, custom synonyms, Wilson lower bound, latency buckets (`0–1 h`, `1–4 h`, `4–12 h`), boundary values, negative-delta data-quality count, `include_non_relevant` filtering, `bile_grass` fasting detector with/without prior meal and configurable thresholds, relative risk per-10-feedings + division-by-zero protection, 7/30/90-day rolling trends (empty/single/multi-pet), `hide_deleted`/`cat_name`/HTTP contract, and vet report DE/EN integration. |
| `tests/test_analytics_quality.py` | 3-tier confidence traffic light (`low`/`medium`/`high` + `Unbekannt`), data-quality flags, `hours_since_last_stool` (empty & active), and all 4 deterministic Red-Flag rules including thresholds and false-alarm guards. |
| `tests/test_migrations_v08.py` | Fresh DB schema check and idempotent, lossless upgrade from legacy DBs (`vomits` metadata columns & `context_events`). |
| `tests/test_events_gallery_api.py` | `/api/events` CRUD + read-only health overlays, extended `/api/vomits` metadata, magic-byte upload validation, safe on-disk deletion & path-traversal guard, `/api/gallery` filters + missing-file fallback, and `/api/analytics/health-signals`. |
| `tests/test_vet_summary.py` | Render & smoke tests for the 1-page A4 vet briefing (`/api/export/vet-summary`): empty DB, 30/90-day toggle, `< 2` vs. `≥ 2` weighings, Top-3 suspects with `n` & confidence, no embedded photos, and XSS/HTML escaping. |
| `tests/test_inventory.py` | Exact hundredths decimal arithmetic, low-stock alert transition matrix, category toggle isolation, batch purchases, dynamic shopping list, multi-pet hard-floor capping, edit/delete reversals, untracked legacy safety, 3-level default inheritance, separate Food/Snack defaults, per-pet portions. |
| `tests/test_api.py` | Cookie & Bearer token auth, `media_key` photo access, legacy endpoints, batch edit UID stability, `/api/sync` & `/api/media/*`, CORS configuration. |
| `tests/test_sync_core.py` | Idempotent `migrate_sync()`, INSERT/UPDATE/DELETE triggers, deterministic seed UIDs, HLC field-level conflict resolution, resurrection, pending refs. |
| `tests/test_sync_purge.py` | 90-day tombstone & sync-log purge behavior. |
| `tests/test_sync_random.py` | Randomized 3-node multi-step convergence fuzzing. |
| `tests/test_local_schema.py` | Runs `tools/gen-local-schema.py --check` to ensure `app/static/local/schema.js`, `report-assets.js`, and `reminders-assets.js` match the Python backend. |
| `tests/test_fdroid_meta.py` | Validates `mobile/package.json` & `package-lock.json` version sync, `versionCode` formula, Gradle config, Fastlane metadata & changelogs, 512×512 icon, plugin allowlist, zero proprietary/GMS libraries, minimal Android permissions, and `android.yml` version checks. |

## Frontend, Offline & Local-Mode Parity Suite (`tests/frontend/run.sh`)

Run all Node/JSDOM suites against fresh live `uvicorn` instances (port `8123` must be free):

```bash
bash tests/frontend/run.sh
```

| Script | What It Tests |
|---|---|
| `smoke.js` | Browser DOM rendering, tab navigation, pet profiles, back-button history stack, feeding sheet creation without animation flicker, backup/sync placement, login hints, `MMNative.setBars`, treatment completion flow, zero JS errors. |
| `appshell.js` | Browser vs. Android `MeowMetricsApp` user-agent layout differences (sidebar vs. bottom PWA bar, server switcher visibility). |
| `bundled.js` | Full Android bundled APK lifecycle: mode selection, HTTPS server ping/login, instant offline startup from IndexedDB cache, offline outbox queuing and reconnect flush, optimistic fast-save on slow servers, logout cleanup. |
| `analytics-test.js` | End-to-end Block-1 & Block-2 analytics and features UI: default-collapsed state (`aria-expanded="false"`) and expand/collapse toggles across all 12 analytics cards, all 5 Block-1 intolerance cards + separate *Intolerance Radar*, `include_non_relevant` UI toggle, Block-2 Harmony Score sort toggle & heatmap cell click, `i`-icon explanation popups, IndexedDB offline snapshot rendering with `Offline-Stand` badge, reconnect refresh, Feeding Sheet Rotation Impulse, collapsible *More → Features* & onboarding wizard categories (default collapsed) with *All on* / *Custom* master switches, and Local Mode notice. |
| `local-parity.js` | 533-assertion parity test executing identical operations against both the Python FastAPI server and `app/static/local/localapi.js` (on `node:sqlite`), comparing JSON responses, HTML reports, CSVs, photos, and restore behavior. |
| `inventory-local-test.js` | Local-mode pantry inventory deductions, hard-floor capping, decimal precision, 3-level defaults, and notification triggers. |
| `db-test.js`, `zip-test.js`, `merge-test.js`, `purge-test.js` | On-device SQLite adapter, CRC-32 ZIP archives, HLC backup merge, and client tombstone purge. |
| `reminders-parity.js`, `notify-test.js` | ~600-point Python/JS reminder parity against `push.run_once` and Android `@capacitor/local-notifications` scheduling rules. |
| `local-boot.js`, `sync-test.js`, `link-test.js` | Standalone local-mode UI boot & self-test, bidirectional server sync, and initial server linking strategies (*Merge*, *Upload*, *Download*). |

## Regenerating Local Schema & Assets

Whenever you modify database migrations, `app/report.py`, `app/export_all.py`, or `app/push.py`:

```bash
python tools/gen-local-schema.py
python tools/gen-local-schema.py --check
```

## Testing the Android Web Bundle

Verify `mobile/www` builds cleanly without overwriting tracked files:

```bash
WWW_OUT=/tmp/mm-www node mobile/scripts/build-www.mjs
```

## GitHub Actions CI Workflows

- `.github/workflows/test.yml` — Runs on pushes to `main` and all pull requests: executes `python -m pytest -q` followed by `bash tests/frontend/run.sh` (Python 3.12 + Node 22).
- `.github/workflows/docker-publish.yml` — Builds and publishes multi-arch container images to `ghcr.io/grosserlacher/meowmetrics`.
- `.github/workflows/android.yml` — Builds debug APKs on PRs / `mobile/` changes and signed release APKs on `v*.*.*` tags (verifying tag matches `mobile/package.json` `version` and `versionCode`).
