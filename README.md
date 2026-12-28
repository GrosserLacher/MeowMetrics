<div align="center">
  <img src="app/static/favicon.svg" alt="MeowMetrics Logo" width="80" height="80" />
  <h1>MeowMetrics</h1>
  <p><strong>Self-hosted &amp; local-first feeding, inventory, analytics, and health diary for cats and dogs.</strong></p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-c8563a.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/backend-FastAPI%20%2B%20SQLite-3f8f5f.svg" alt="FastAPI + SQLite" />
    <img src="https://img.shields.io/badge/clients-PWA%20%2B%20Android%20(Capacitor)-5a7fb8.svg" alt="PWA + Android" />
    <img src="https://img.shields.io/badge/languages-English%20%7C%20Deutsch-85746a.svg" alt="English and German" />
  </p>
</div>

---

**MeowMetrics** helps single- and multi-pet households track daily meals, food acceptance, pantry stock, intolerances, medications, vaccinations, health measurements, and post-op care — without cloud lock-in or third-party tracking.

Run it as a lightweight **self-hosted Docker web app / PWA**, or install the **Android app** (Capacitor, zero Google Play Services) either connected to your server or completely **local-only on-device** with optional bidirectional sync.

<div align="center">
  <img src="docs/screenshots/today-dashboard.png" alt="MeowMetrics Today Dashboard" width="760" />
  <br />
  <sub><em>Today dashboard (desktop web layout): greeting banner with time-of-day pet art, one-tap quick actions, active post-op care banner, stock alerts, and daily per-pet summary.</em></sub>
</div>

---

## Screenshots

<details>
<summary><strong>Show more screenshots</strong> (Mobile PWA, Dark Mode, Analytics, Health Trends &amp; Vet Reports)</summary>

### Mobile PWA & Dark Mode

<div align="center">
  <table>
    <tr>
      <td align="center" width="33%">
        <img src="docs/screenshots/feeding-sheet.png" alt="Quick Feeding Sheet" width="260" /><br />
        <sub><strong>Quick Feeding Sheet</strong><br />Log food, snacks, or drinks for multiple pets with customizable emoji ratings, per-pet portions, rotation impulse, and paired medications.</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/screenshots/today-mobile-dark.png" alt="Today Dashboard in Dark Mode" width="260" /><br />
        <sub><strong>Warm Dark Mode (Mobile PWA)</strong><br />Adaptive bottom navigation bar, floating quick-action button, and active treatment countdowns.</sub>
      </td>
      <td align="center" width="33%">
        <img src="docs/screenshots/history-dark.png" alt="Unified History Timeline" width="260" /><br />
        <sub><strong>Unified Timeline &amp; 12h Correlation</strong><br />Filter feedings, medications, Bristol stool logs, and vomiting incidents with automatic 12-hour meal matching.</sub>
      </td>
    </tr>
  </table>
</div>

### Analytics & Intolerance Radar

<div align="center">
  <img src="docs/screenshots/analytics.png" alt="Analytics, Acceptance Matrix and Intolerance Radar" width="740" />
  <br />
  <sub><em>Behavior &amp; acceptance analytics, variety rankings, multi-pet acceptance matrix, automatic 12h intolerance radar, and rotation compliance.</em></sub>
</div>

### Health Trends & Vet-Ready PDF Reports

<div align="center">
  <table>
    <tr>
      <td align="center" width="50%">
        <img src="docs/screenshots/pet-trends.png" alt="Pet Health Measurements and Weight Trend Curve" width="420" /><br />
        <sub><strong>Measurements &amp; Trend Charts</strong><br />Track weight, height, or custom metrics with monthly trend calculations, normal-range bands, and change alerts.</sub>
      </td>
      <td align="center" width="50%">
        <img src="docs/screenshots/vet-report.png" alt="Vet-Ready PDF and Print Report" width="420" /><br />
        <sub><strong>Vet-Ready Reports (PDF / Print)</strong><br />Export curated reports with emergency medical info, growth/weight graphs, vaccination status, and care logs.</sub>
      </td>
    </tr>
  </table>
</div>

</details>

---

## Key Features

### Feeding, Nutrition & Pantry Inventory
- **Food, Snacks & Drinks:** Separate catalogs of manufacturers and varieties (`food`, `snack`, `drink`) with multi-pet batch logging (`batch_id`), editable rounds, and paired medication logging.
- **Flexible Rating Scale (2–7 Levels):** Configure 2 to 7 acceptance levels with custom labels and emojis (default: *Devoured*, *Okay*, *Refused*). All analytics normalize scores relative to the configured scale.
- **One-Tap Shortcuts & Rotation Impulse:** *"Feed as last time"* and a configurable *Default drink* shortcut on the Today screen, plus a collapsible **Rotation Impulse** box directly in the feeding sheet suggesting overdue well-rated varieties for one-tap selection.
- **Pantry Inventory & Shopping List (Food & Snacks):**
  - Independent household toggles for **Food** and **Snacks**, with exact decimal arithmetic stored internally in hundredths (`0.25`, `0.5`, `0.75`, `1` pcs) and a hard floor at `0` (feeding is never blocked).
  - **3-Level Default Portion Inheritance:** variety overrides manufacturer, which overrides separate global defaults for Food and Snacks; individual per-pet portions can be entered per feeding round.
  - **Batch Purchase Booking, Movement Log & Dynamic Shopping List:** Book multiple purchased items at once, view automatic stock deductions/reversals on feeding edits or deletes, get low/empty stock alerts on the Today screen, and receive Web Push / local Android stock notifications.
- **Automatic Calendar Sync (Android & Server `.ics` Feed):** Syncs vaccinations (planned & due, deduplicated), birthdays (yearly incl. leap-day rule), and planned vet visits / calendar-enabled context events — silently into a dedicated local Android calendar (`MeowMetrics`, F-Droid-ready) or via a token-protected `.ics` feed with offline-generated QR code (`https://` / `webcal://`). See [docs/CALENDAR.md](docs/CALENDAR.md) and [docs/NEXTCLOUD_CALENDAR.md](docs/NEXTCLOUD_CALENDAR.md) (self-hosted Nextcloud / local CA guide).
- **Non-Destructive Master Data:** Renaming pets, manufacturers, or varieties updates historical records; deleting them removes them from active selection while keeping historical logs intact (optionally hidden via *"Hide deleted animals"*).

### Behavior, Acceptance & Intolerance Analytics
Calculated centrally on the server via `GET /api/analytics/behavior` (`app/analytics_behavior.py`) and `GET /api/analytics/intolerance` (`app/analytics_intolerance.py`) through `app/analytics.py`, with unified filters (`kind`: `food` | `snack` | `drink` | `all`, `animal_id` / `cat_name`, `days`: `14` | `30` | `90` | `365` | `all`, `hide_deleted`, `include_non_relevant`, `overdue_days`, and client timezone `tz`). Every analytics card under *History → Analytics* is **collapsible (default collapsed)** with compact summary badges and an accessible **`i` info popup** explaining the metric, formula, and non-diagnostic disclaimer.

**Vomiting & Intolerance Analytics (Block 1):**
1. **Rolling-Window Trend (Vet Early-Warning System):** Counts vomiting events per pet across fixed **7-, 30-, and 90-day** windows (independent of the filter period), comparing recent frequency against the pet's own 90-day baseline (`spike` ≥ 2×, `elevated` ≥ 1.4×, `normal`, `insufficient_data`).
2. **Relative Vomiting Rate (Normalized Risk):** Computes `rate_per_feeding`, `rate_per_10_feedings`, `rate_pct`, and the 95% **Wilson lower bound** per variety and brand so rare and frequent foods stay comparable; samples below `min_samples` (default `5`) are flagged as low-sample. Shown separately from the classic 12h *Intolerance Radar*.
3. **Ingredient & Protein Trigger Analysis:** Normalizes variety names (`food_name`) into protein/ingredient tokens (e.g., *chicken, beef, salmon, duck, lamb, kangaroo, insect*; multi-matches like *"Lachs & Huhn"* count for both) and reports exposure count, correlated vomiting rate, and lift vs. baseline.
4. **Latency Distribution (Feeding → Vomiting):** Measures elapsed time from the most recent correlated meal within 12 hours across `0–1 h` (gulping / cold food), `1–4 h` (stomach irritation / intolerance), and `4–12 h` (delayed reaction), including median/average latency and negative-delta data-quality tracking.
5. **Fasting Vomiting Detector (`bile_grass`):** Evaluates *Bile / Foam / Grass* events against the last prior primary meal (`kind = 'food'`), flagging gaps `≥ 10 h` (configurable), typical hours/weekdays, and explicitly separating events with no prior meal.

**Behavior & Acceptance Analytics (Block 2):**

1. **Time-of-Day & Weekday Heatmap:** 7 weekdays (Mon–Sun) × 4 time blocks (`00–05`, `06–11`, `12–17`, `18–23`) evaluated in local time, showing entry count, normalized/scaled average, refusal rate, interactive cell details, and dashed low-sample markers (`< 3` entries).
2. **Fatigue / Variety Streak Score:** Tracks consecutive feedings of the same variety (and brand) per pet and category (`1×`, `2×`, `3×`, `4+×`), computing `fatigue_delta` between fresh servings and repeats while flagging `insufficient_data` on small samples.
3. **Group Harmony Score (0–100):** Evaluates multi-pet feeding rounds so polarizing foods (e.g., two pets love it, one refuses) are penalized: `55% avg + 30% min + 15% (1 − spread) − 35% refusal share` (single-pet rounds equal the normalized average and are labeled *Single pet*). Includes a ranking sort toggle between **Avg Score** and **Harmony Score**.
4. **Manufacturer & Brand Benchmark:** Aggregates all varieties per brand with variety/feeding counts, average score, spread/consistency classification (*very consistent*, *moderate*, *variable*), refusal rate, and 12-hour relevant vomiting hits. Compact read-only brand metrics also appear directly in *More → Catalog* with a jump link to Analytics.
5. **Taste Trend (`↑` / `→` / `↓`):** Compares the selected period (default 30 days) against the immediately preceding window of equal length using a scale-normalized threshold (`±7.5%`, minimum 3 entries per period), labeling entries without prior data as *New*.
6. **Rotation Compliance & Variety Index:** Reports catalog coverage (`used / total`), a 0–100 variety index based on `1 − HHI` (0 = single variety only, high = balanced rotation), and a prioritized list of overdue varieties (default `≥ 14` days since last fed) with last rating and tolerability.

Additional built-in analytics views:
- **Variety Detail Mode (*Analytics → Variety*):** Per-pet acceptance breakdown, 12h vomiting hits, Harmony Score, and taste trend for any single variety.
- **Acceptance Matrix & 12-Hour Intolerance Radar:** Side-by-side per-pet acceptance table and automatic 12-hour correlation between feedings and food-relevant vomiting categories:

| Vomiting Category | Included in 12h Intolerance Analysis? |
|---|:---:|
| Undigested food | Yes |
| Other / unclear | Yes |
| Bile / foam / grass | No |
| Hairball | No |
| Custom categories | Configurable per category |

> **Local-only Android mode:** Basic on-device analytics (variety ranking, acceptance matrix, intolerance radar, variety view) and the vet HTML report intolerance summary run locally without a server. The server-computed Behavior and Intolerance Analytics modules display an informational card with a link to the GitHub repository when running without a server connection.

### Pet Health, Incidents & Post-Op Care
- **Rich Pet Profiles (Cats & Dogs):** Species, breed, indoor/outdoor lifestyle, birthday & automatic age, sex/neutering status, markings, microchip details, custom avatar colors, and cropped pet photos.
- **Locked Emergency Medical Card:** Allergies, chronic conditions, and permanent medications protected against accidental edits.
- **Vet Clinic Address Book:** Central clinic directory linked per pet with one-tap call, email, maps navigation, and direct report sharing.
- **Incident Documentation:** Track vomiting (customizable categories + optional structured metadata chips for volume, consistency, hair, food pieces, blood, foreign body + validated photo upload), stool consistency (**Bristol Stool Scale 1–7** with 1-Tap quick presets and `blood`/`mucus`/`worms`/`straining` flags), context events (food change, deworming, stress, vet visit, household events), and observations (skin, wounds, ears, other) with up to 4 cropped full-screen photos per entry.
- **Photo Comparison Timeline (*History → Photos*):** Chronological photo gallery for vomiting and stool photos (optionally including skin/wound/ear findings), filterable by pet, type, food-relevance, and timeframe, with lazy loading, missing-file fallback, lightbox zoom, **side-by-side comparison (2 photos)**, and safe on-disk photo deletion.
- **Data Quality, Confidence Traffic Light & Rule-Based Red-Flag Alerts:** 3-tier sample confidence (`low`: `n < 5` or unassigned, `medium`: `5–14`, `high`: `≥ 15`), data-quality flags (`Unbekannt` share, invalid timestamps, negative latency deltas), `hours_since_last_stool` tracking, and deterministic non-diagnostic alert banners (blood/foreign body in 7d, `≥ 3` vomits in 24h, food refusal `> 24h` — or with the *"Dry food always available"* option enabled: yellow notice at `36h` followed by a red warning at `48h` — with 7d activity guard, and no stool `> 48h` only when stool logging is active). Red warning alerts also trigger a daily deduplicated server Web Push notification.
- **Health Measurements & Trends:** Built-in weight/height/temperature fields plus custom metrics, interactive SVG trend curves, monthly slope, normal-range bands, and automatic weight-change (`≥ 5%`) or temperature alerts.
- **Vaccination Pass:** Track core (*Basic immunisation*, *Rabies*), custom, non-expiring, and planned vaccinations with visual status badges.
- **Treatments & Post-Op Care Mode:** Dedicated care phases with configurable check-in intervals (2–168 hours), live countdown banners, structured care logs (*Medication*, *Wound check*, *Food intake*, *General condition*), and archiving.

### Reports, Export & Open Data
- **1-Page Vet Briefing Snapshot (`/api/export/vet-summary`, `/api/export/vet-summary.pdf`):** Compact A4 portrait 1-page-per-pet summary (switchable 30/90 days) with pet metadata, weight delta (or `< 2` weighings notice), active meds/treatments/vaccines, Top-3 suspects & protein triggers with sample size `n`, rate per 10 feedings & confidence badge, 7/30/90-day vomiting/stool frequencies + `hours_since_last_stool`, red-flag signals, notable changes & context events (including read-only vaccines/treatments), photo-count hint (no embedded photos), and non-diagnostic footer disclaimer.
- **Vet-Ready PDF & Print Reports (`/api/export/report`, `/api/export/report.pdf`):** Choose categories, pets, date range (preset or custom), and split vs. chronological layout. When *Vomiting* is selected, each affected pet automatically includes a concise **Vomiting & Intolerance Analysis** summary (7/30/90-day trend, latency distribution, fasting alerts, protein triggers, relative vomiting rates, and disclaimer). Download as PDF via WeasyPrint, print directly, or share/email to the pet's assigned vet clinic. Legacy quick acceptance PDF/HTML export remains available at `/api/export/pdf`.
- **Spreadsheet-Ready CSV (`/api/export/csv`):** Semicolon-separated UTF-8 with BOM (opens directly in Excel), including 12h vomiting correlation and author column.
- **Full CSV-ZIP Bundle (`/api/export/all.zip`):** Exports every domain table (pets, feedings, vomits, stool/findings, medications, health values, vaccinations, treatments, treatment logs) as separate CSV files inside one ZIP archive (available both on the server and in local Android mode).
- **Database Backup (`/api/export/db`):** Consistent online SQLite backup (`sqlite3.Connection.backup`) for server administrators; verified full ZIP backup (JSON + photos) with merge and restore in local Android mode.

### Offline-First PWA, Reminders & Android Sync
- **PWA App Shell & Service Worker (`app/static/sw.js`):** Caches static assets (`mm-static-v8`, network-first for `/`, stale-while-revalidate for assets) while keeping API data exclusively in IndexedDB (`meowmetrics`).
- **Offline Queue & Idempotent Re-Sync (`app/static/sync.js`):** New entries (feedings, meds, incidents, measurements, treatment logs) are queued in IndexedDB `outbox` with a unique `X-Client-Id` (deduplicated against `sync_ops` on the server) and synced automatically on `online`, `visibilitychange`, or every 30 seconds.
- **Offline Analytics Snapshot Cache:** Behavior (`GET /api/analytics/behavior`) and Intolerance (`GET /api/analytics/intolerance`) responses are cached per filter key in IndexedDB (`kv` store) together with `generated_at`. Without server connectivity, cached views render cleanly with an **`Offline-Stand (vom …)`** badge instead of an error screen, uncached filter combinations show a calm notice, and reconnecting automatically refreshes live data.
- **Adaptive Reminders:** Server Web Push (VAPID via `pywebpush`) and native Android `@capacitor/local-notifications` (zero Firebase/Google Play Services) covering adaptive feeding windows, birthdays, vaccination expiry/plans, treatment intervals, red-flag warning alerts, and low-stock inventory alerts.
- **Bidirectional HLC Sync (`/api/sync`, `/api/media/*`):** Link a local Android SQLite database to a MeowMetrics server (*Merge*, *Upload local*, or *Download server*) using field-level Hybrid Logical Clock (HLC) conflict resolution and Wi-Fi-aware immutable photo transfer.

### Personalization & Multi-User Support
- **Household Accounts:** Admin & member accounts (`scrypt` password hashing, `HttpOnly` session cookies for PWA, Bearer tokens + read-only `media_key` for Android), with per-entry audit attribution (`created_by_name`) when multiple users exist.
- **Per-User Feature Toggles:** First-run setup wizard and granular toggles under *More → Features* (including individual switches for every Behavior and Intolerance analytics module) hide unused modules without deleting data. All feature categories are collapsible (default collapsed), and multi-item categories feature a header master switch (*All on* / *Custom*).
- **Themes, Controls & Languages (*More → Appearance & Controls*):** Light/Dark/Auto modes, 9 Material-inspired color presets, full per-token color pickers (including dedicated navigation bar color `--nav`), custom fonts & font size, selectable time-of-day hero pet illustrations, compact floating rounded PWA bottom bar, drag-to-dismiss bottom-sheets, configurable history swipe gestures (*Separate right/left*, *Both actions on left swipe*, or *Off* with 3-dot fallback menu) + confirm & 4.5s Undo-Toast, subtle GPU-composited screen transitions (respecting `prefers-reduced-motion` and `@media print`, with scroll restore for History/Photos and native Android haptics), and instant **German / English** switching (`app/static/i18n.js`).

---

## Navigation Overview

```text
Today      Greeting banner, quick actions, active treatments, low-stock banner, due alerts & daily summary
History    Timeline (filterable) · Analytics (6 Behavior modules, Variety view, Matrix, Radar) · Vet Reports
＋ Add     Feeding (+ rotation impulse, portions, meds) · Purchase booking · Meds · Incident · Health value
Animals    Pet list → Profile & emergency card · Vaccinations · Trend charts · Post-op treatments
More       Catalog (with brand badges) · Inventory · Vet clinics · Reminders · Features · Appearance & Controls · Backup · Account
```

---

## Quick Start

### Option 1: Docker Compose (Recommended)

```bash
git clone https://github.com/GrosserLacher/MeowMetrics.git
cd MeowMetrics
docker compose up --build -d
```

Or use the prebuilt image from GitHub Container Registry:

```yaml
services:
  meowmetrics:
    image: ghcr.io/grosserlacher/meowmetrics:latest
    container_name: meowmetrics
    restart: unless-stopped
    ports:
      - "8090:8000"
    volumes:
      - ./data:/app/data
    environment:
      - TZ=Europe/Berlin
      - CORS_ORIGINS=https://localhost
```

Open **`http://localhost:8090`** in your browser. On first launch, create the initial administrator account, pick your language, add your pets, and configure active features.

> **Note:** For PWA installation, Web Push notifications, camera capture, and connecting the Android app, serve MeowMetrics behind an **HTTPS** reverse proxy (e.g. Caddy, Nginx, or Traefik).

### Option 2: Run Locally with Python

Requires **Python 3.12+** (plus `libpango-1.0-0`, `libpangoft2-1.0-0`, `libharfbuzz-subset0` for WeasyPrint PDF reports):

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

mkdir -p ./data/uploads
DATA_DIR=./data uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Open **`http://localhost:8000`**.

---

## Configuration

| Environment Variable | Default | Description |
|---|---|---|
| `DATA_DIR` | `/app/data` | Directory storing `tracker.db`, uploaded photos (`uploads/`), and VAPID keys (`vapid_private.pem`). |
| `APP_NAME` | `MeowMetrics` | Application title used in browser tabs, PWA manifest, reports, and push notifications. |
| `TZ` | Container default | Server timezone fallback for timestamps, analytics windows, and reminders (e.g. `Europe/Berlin`). |
| `CORS_ORIGINS` | *(empty / disabled)* | Comma-separated allowed origins. Set `CORS_ORIGINS=https://localhost` for the bundled Android app. |
| `PUSH_CONTACT` | `mailto:admin@example.com` | Contact URI included in VAPID Web Push headers. |

---

## Operations: Backup, Updates & Security

- **Persistent Data:** Everything resides in `./data` (`tracker.db` in SQLite WAL mode with automatic startup migrations, plus `uploads/`).
- **Backup & Restore:** Stop the container and copy `./data`, or download a consistent `.db` snapshot as admin under *More → Data & backup* (back up `data/uploads/` separately on the host). Local Android mode creates self-contained verified `.zip` backups including photos.
- **Updates:** Run `docker compose pull && docker compose up -d`; `./data` is preserved across versions.
- **Security:** All data stays on your server or device. Sessions use `HttpOnly` cookies (or Bearer tokens in the Android app) and passwords use `scrypt`. Always terminate TLS in a reverse proxy (with rate limiting on `/api/login`) or access via VPN (WireGuard / Tailscale).

---

## Android App

<p>
  <a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22io.github.grosserlacher.meowmetrics%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FGrosserLacher%2Fmeowmetrics%22%2C%22author%22%3A%22GrosserLacher%22%2C%22name%22%3A%22MeowMetrics%22%7D">
    <img src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png" alt="Get it on Obtainium" height="64" />
  </a>
</p>

The Android wrapper (`mobile/`) bundles `app/static/` into a Capacitor APK (`io.github.grosserlacher.meowmetrics`) with no Google Play Services, no cleartext HTTP traffic, optional camera permission, and user-CA certificate support.

To build locally (Node 22, JDK 21, Android SDK):

```bash
cd mobile
npm ci
npm run sync
cd android && ./gradlew assembleDebug
```

Technical documentation ([full index in `docs/README.md`](docs/README.md)):
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture, SQLite schema/migrations, auth & offline PWA strategy
- [docs/API.md](docs/API.md) — Complete REST API reference across all backend routers
- [docs/ANALYTICS.md](docs/ANALYTICS.md) — Behavior & Acceptance Analytics (Block 2) formulas, normalization & offline cache
- [docs/INVENTORY.md](docs/INVENTORY.md) — Pantry inventory hundredths math, 3-level defaults, purchases & stock alerts
- [docs/APP.md](docs/APP.md) — Android Capacitor shell, HTTPS/CORS setup & build pipeline
- [docs/LOCAL.md](docs/LOCAL.md) — On-device SQLite local mode, ZIP backups & server linking
- [docs/SYNC.md](docs/SYNC.md) — Bidirectional HLC sync protocol, registered tables & conflict resolution
- [docs/REMINDERS.md](docs/REMINDERS.md) — Web Push & local Android reminder engine
- [docs/FDROID.md](docs/FDROID.md) — F-Droid dependency audit, reproducibility & packaging notes
- [docs/TESTING.md](docs/TESTING.md) — Backend `pytest`, frontend JSDOM/parity tests & CI workflows
- [mobile/README.md](mobile/README.md) — Capacitor build, icon generation & release signing instructions

---

## Tech Stack, API & Project Structure

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.12, FastAPI, Pydantic, Uvicorn, SQLite (WAL mode) |
| **Exports & Push** | WeasyPrint (PDF reports), `pywebpush` (VAPID Web Push) |
| **Frontend (PWA)** | Vanilla JavaScript, CSS custom properties, Service Worker (`mm-static-v3`), IndexedDB |
| **Mobile (Android)** | Capacitor, `@capacitor-community/sqlite`, `@capacitor/local-notifications` |

Interactive Swagger UI is available on any running instance at `/docs` (covering `/api/bootstrap`, `/api/analytics/behavior`, `/api/analytics/intolerance`, `/api/cats`, `/api/animals/*`, `/api/feedings`, `/api/vomits`, `/api/findings`, `/api/meds`, `/api/health/*`, `/api/inventory/*`, `/api/export/*`, `/api/push/*`, and `/api/sync`).

```text
MeowMetrics/
├── app/
│   ├── main.py                # FastAPI app, auth/sessions, bootstrap, feedings, vomits, CSV/PDF/DB export
│   ├── analytics.py           # FastAPI router: GET /api/analytics/behavior & /api/analytics/intolerance
│   ├── analytics_behavior.py  # Pure calculation engine for all 6 Behavior & Acceptance Analytics modules
│   ├── analytics_intolerance.py # Pure calculation engine for all 5 Vomiting & Intolerance Analytics modules
│   ├── inventory.py           # Pantry stock management, 3-level defaults, batch purchases, shopping list
│   ├── cats.py                # Extended pet profiles, sorting & photo uploads
│   ├── extras.py              # Species, catalogs, vomit categories, rating levels (2–7), default drink
│   ├── health.py              # Measurements, vaccinations, treatments & care logs
│   ├── meds.py                # Medications/supplements catalog & dosage logs
│   ├── findings.py            # Bristol stool scale & photo observations
│   ├── vets.py                # Vet clinic address book
│   ├── features.py            # Per-user feature toggles & setup wizard state
│   ├── audit.py               # Per-entry creator attribution (created_by / created_by_name)
│   ├── report.py              # Multi-category HTML/PDF vet reports
│   ├── export_all.py          # Full multi-table CSV-ZIP export definitions
│   ├── push.py                # Adaptive Web Push reminder scheduler (meals, birthdays, vaccines, stock)
│   ├── sync.py                # HLC sync engine, triggers & immutable media endpoints
│   └── static/
│       ├── index.html         # PWA shell & asset loading
│       ├── app.js, api.js, state.js, sync.js, i18n.js, icons.js, hero.js, styles.css, sw.js
│       ├── views/             # today.js, history.js, analytics.js, pets.js, inventory.js, sheet.js, more.js, crop.js, common.js
│       └── local/             # On-device SQLite API mirror (localapi.js, schema.js, synccore.js, report.js, reminders.js, zip.js)
├── mobile/                    # Capacitor Android shell & build scripts (build-www.mjs)
├── docs/                      # Technical documentation & screenshots
├── tests/
│   ├── test_analytics_behavior.py    # Unit & HTTP tests for all 6 Block-2 analytics modules, scales, timezones, filters
│   ├── test_analytics_intolerance.py # Unit, HTTP & vet-report tests for all 5 Block-1 vomiting & intolerance modules
│   ├── test_inventory.py      # Inventory decimals, capping, inheritance & notifications tests
│   ├── test_api.py            # Core API, auth, Bearer token & media tests
│   ├── test_sync_*.py         # HLC sync convergence, purge & randomized fuzz tests
│   ├── test_local_schema.py   # Ensures generated local schema/assets stay in sync with backend
│   ├── test_fdroid_meta.py    # F-Droid metadata & dependency checks
│   └── frontend/              # JSDOM & Node suites (smoke, appshell, bundled, analytics-test, local-parity, sync, link)
├── tools/
│   └── gen-local-schema.py    # Generates local SQLite schema, report & reminder assets from backend
├── Dockerfile
└── docker-compose.yml
```

---

## Development & Testing

Install runtime and test dependencies, then run both backend and frontend suites (matching `.github/workflows/test.yml`):

```bash
# Backend tests (analytics, inventory, API, HLC sync, local schema parity, F-Droid metadata)
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest -q

# Frontend, offline cache & local-mode parity tests (Node 22 + JSDOM against live uvicorn)
bash tests/frontend/run.sh

# Regenerate local SQLite schema / report & reminder assets after DB schema or report/push changes
python tools/gen-local-schema.py
```

---

## Contributing & License

Contributions, bug reports, and pull requests are welcome via [GitHub Issues](https://github.com/GrosserLacher/MeowMetrics/issues).

This project is licensed under the [MIT License](LICENSE).

## Disclaimer

MeowMetrics is intended for personal documentation only and does **not** replace professional veterinary diagnosis or advice. If your pet vomits frequently or shows signs of illness, please consult a veterinarian.
