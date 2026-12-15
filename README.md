<div align="center">
  <img src="app/static/favicon.svg" alt="MeowMetrics Logo" width="80" height="80" />
  <h1>MeowMetrics</h1>
  <p><strong>Self-hosted &amp; local-first feeding, health, and care diary for cats and dogs.</strong></p>
  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-c8563a.svg" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/backend-FastAPI%20%2B%20SQLite-3f8f5f.svg" alt="FastAPI + SQLite" />
    <img src="https://img.shields.io/badge/clients-PWA%20%2B%20Android%20(Capacitor)-5a7fb8.svg" alt="PWA + Android" />
    <img src="https://img.shields.io/badge/languages-English%20%7C%20Deutsch-85746a.svg" alt="English and German" />
  </p>
</div>

---

**MeowMetrics** helps multi-pet households keep track of daily meals, food preferences, intolerances, medications, vaccinations, health measurements, and post-op care — without cloud lock-in or third-party tracking.

Run it as a lightweight **self-hosted Docker web app / PWA**, or install the **Android app** (built with Capacitor, zero Google Play Services) either connected to your server or completely **local-only on-device** with optional bidirectional sync.

<div align="center">
  <img src="docs/screenshots/today-dashboard.png" alt="MeowMetrics Today Dashboard" width="760" />
  <br />
  <sub><em>Today dashboard (desktop web layout): greeting banner with time-of-day pet art, one-tap quick actions, active post-op care banner, and daily per-pet summary.</em></sub>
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
        <sub><strong>Quick Feeding Sheet</strong><br />Log food, snacks, or drinks for multiple pets with customizable emoji ratings and paired medications.</sub>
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
  <sub><em>Per-pet favourites, variety rankings, multi-pet acceptance matrix, automatic intolerance radar (filtering out hairballs &amp; bile), and smart meal rotation suggestions.</em></sub>
</div>

### Health Trends & Vet-Ready PDF Reports

<div align="center">
  <table>
    <tr>
      <td align="center" width="50%">
        <img src="docs/screenshots/pet-trends.png" alt="Pet Health Measurements and Weight Trend Curve" width="420" /><br />
        <sub><strong>Measurements &amp; Trend Charts</strong><br />Track weight, height, or custom metrics with monthly trend calculations, min/max stats, and change alerts.</sub>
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

### Feeding & Nutrition
- **Food, Snacks & Drinks:** Separate catalogs of manufacturers and varieties with multi-pet batch logging (pets fed in the same round are grouped into one editable batch).
- **Customizable Rating Scale:** Rate acceptance per pet on a flexible 2–7 level scale with custom labels and emojis (default: *Devoured*, *Okay*, *Refused*).
- **One-Tap Shortcuts:** *"Feed as last time"* and a configurable *Default drink* button on the Today screen.
- **Medications & Supplements:** Log tablets, pastes, powders, and supplements either paired with a meal or standalone with fixed units and preset dosages.
- **Non-Destructive Master Data:** Renaming pets, manufacturers, or varieties updates historical records; deleting them only hides them from active selection while preserving past logs.

### Analytics & 12-Hour Intolerance Radar
- **Acceptance Matrix & Rankings:** Instantly see who loves or refuses each variety across all pets in your household.
- **Smart Rotation Suggestions:** Recommends well-rated, well-tolerated foods that haven't been served recently.
- **Automatic 12-Hour Intolerance Radar:** Food-related vomiting incidents automatically correlate with meals served in the preceding 12 hours (across all pets if the pet is marked *Unknown*), while non-food causes are excluded:

| Vomiting Category | Included in Food Intolerance Analysis? |
|---|:---:|
| Undigested food | Yes |
| Other / unclear | Yes |
| Bile / foam / grass | No |
| Hairball | No |

### Pet Health, Incidents & Post-Op Care
- **Rich Pet Profiles (Cats & Dogs):** Species, breed, indoor/outdoor lifestyle, birthday & automatic age, sex/neutering status, markings, microchip details (number, date, implant site), and custom avatar colors or cropped photos.
- **Locked Emergency Medical Card:** Allergies, chronic conditions, and permanent medication protected against accidental edits.
- **Vet Clinic Address Book:** Central clinic directory linked per pet with one-tap call, email, navigation, and direct report sharing.
- **Incident Documentation:** Track vomiting (category + photo), stool consistency (**Bristol Stool Scale 1–7** with blood/mucus/worm flags), and observations (skin, wounds, ears, other) with up to 4 full-screen photos per entry.
- **Health Measurements & Trends:** Built-in weight/height/temperature fields plus custom metrics, interactive SVG trend curves, monthly slope, normal-range bands, and automatic weight-change ($\ge 5\%$) or temperature alerts.
- **Vaccination Pass:** Track core (*Basic immunisation*, *Rabies*), custom, non-expiring, and planned vaccinations with visual status badges (*valid*, *expires soon*, *expired*, *planned*).
- **Treatments & Post-Op Care Mode:** Dedicated care phases with configurable check-in intervals (2–168 hours), live countdown banners, structured care logs (*Medication*, *Wound check*, *Food intake*, *General condition*), and archiving.

### Reports, Export & Open Data
- **Vet-Ready PDF & Print Reports:** Pick categories, pets, date range (default 30 days), and split vs. chronological layout. Download as PDF (via WeasyPrint), print directly, or send to the assigned vet clinic via Web Share / email.
- **Spreadsheet-Ready CSVs:** Export feedings as semicolon-separated CSV with UTF-8 BOM (opens directly in Excel) including 12h intolerance flags, or download every table at once as a **CSV-ZIP bundle** (`/api/export/all.zip`).

### Smart Reminders
- **Adaptive Feeding Reminders:** Automatically learns typical daily feeding windows from the last 30 days and alerts you only if a meal hasn't been logged.
- **Health & Milestone Alerts:** Birthday advance notices (14 days ahead + on the day at 09:00 local time), vaccination expiry reminders (30 / 7 / 0 days), planned vaccination reminders, and 24/7 treatment interval alerts.
- **Zero Cloud Dependencies:** Uses standard Web Push (VAPID) on the server and native `@capacitor/local-notifications` on Android — no Firebase or Google Play Services.

### Offline-First, Android App & Sync
- **Installable PWA:** Service Worker caching + IndexedDB offline mutation queue with unique entry IDs and automatic background sync when connectivity returns.
- **Native Android App (Capacitor):** Bundled UI that starts instantaneously offline, supports custom self-signed CA certificates, and runs in either **Server Mode** or **Local-Only Mode** (on-device SQLite).
- **Bidirectional HLC Sync:** Link a local Android database to a MeowMetrics server at any time (*Merge*, *Upload local*, or *Download server*) using field-level Hybrid Logical Clock (HLC) conflict resolution and Wi-Fi-aware photo sync.

### Personalization & Multi-User Support
- **Household Accounts:** Admin & member accounts with per-entry audit attribution (*who logged what* in history, reports, and exports once multiple users exist).
- **Per-User Feature Toggles:** First-run setup wizard and granular toggles to hide unused modules, navigation tiles, and reminders without ever deleting underlying data.
- **Custom Themes & Languages:** Light/Dark/Auto modes, 9 Material-inspired color presets, full per-token color pickers, customizable heading/body fonts & font size, selectable time-of-day hero pet illustrations, and instant **English / German** switching.

---

## Navigation Overview

The adaptive bottom bar provides four main destinations and a central quick-action trigger:

```text
Today      Greeting banner, one-tap shortcuts, active treatments, due reminders & daily pet summary
History    Filterable timeline (pet, category, author) · Analytics & intolerance radar · Vet reports
＋ Add     Multi-pet feeding (+ paired meds) · Standalone meds · Incidents (vomit/stool/finding) · Health values
Animals    Pet cards → Profile & emergency card · Vaccinations · Trend charts · Post-op treatments
More       Catalogs · Vet clinics · Reminders · Feature toggles · Appearance · Data & backup · Account
```

---

## Quick Start

### Option 1: Docker Compose (Recommended)

Clone the repository and start MeowMetrics with Docker Compose:

```bash
git clone https://github.com/GrosserLacher/meowmetrics.git
cd meowmetrics
docker compose up -d
```

Or use the prebuilt container image from GitHub Container Registry:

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

Open `http://localhost:8090` in your browser. On first visit, you will be prompted to create the initial administrator account, pick your language, add your pets, and choose which features to enable.

> **Note:** For PWA home-screen installation, Web Push notifications, direct camera capture, and connecting the Android app, serve MeowMetrics behind an **HTTPS** reverse proxy (e.g. Caddy, Nginx, or Traefik).

### Option 2: Run Locally with Python

Requires **Python 3.12+** (and system libraries `libpango`, `libharfbuzz` if you want server-side PDF rendering via WeasyPrint):

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

mkdir -p ./data/uploads
DATA_DIR=./data uvicorn app.main:app --host 0.0.0.0 --port 8000
```

---

## Configuration

| Environment Variable | Default | Description |
|---|---|---|
| `DATA_DIR` | `/app/data` | Directory storing `tracker.db`, uploaded photos (`uploads/`), and VAPID keys (`vapid_private.pem`). |
| `APP_NAME` | `MeowMetrics` | Custom application title used in browser tabs, PWA manifest, reports, and push notifications. |
| `TZ` | Container default | Timezone for container timestamps and reminders (e.g. `Europe/Berlin`, `America/New_York`). |
| `CORS_ORIGINS` | *(empty / disabled)* | Comma-separated allowed origins. Set `CORS_ORIGINS=https://localhost` to allow the bundled Android app to connect. |
| `PUSH_CONTACT` | `mailto:admin@example.com` | Contact URI included in VAPID Web Push headers. |

---

## Operations: Backup, Updates & Security

### Data & Backup
All persistent server data lives in `./data`:
- `data/tracker.db` — SQLite database (WAL mode; schema migrations run automatically on startup)
- `data/uploads/` — Uploaded pet, incident, and finding photos

**Full backup & restore (Server):**
```bash
# Create a consistent snapshot
docker compose stop
cp -r ./data ./data-backup-$(date +%F)
docker compose start
```
Administrators can also download a consistent copy of `tracker.db` directly in the app under *More → Data & backup* (note that `data/uploads/` must be backed up separately on the host). In **Android local mode**, verified ZIP backups containing both database and photos can be created, merged, or restored directly on-device.

### Updating
```bash
docker compose pull
docker compose up -d
```
Your data in `./data` is preserved across updates.

### Security & Privacy
- **Local Data Sovereignty:** All records, SQLite databases, and photos remain exclusively on your self-hosted server or personal Android device.
- **Authentication:** Sessions use `HttpOnly` cookies and passwords are hashed with `scrypt`.
- **Network Exposure:** Do **not** expose MeowMetrics directly to the public internet over plain HTTP. Always place it behind a TLS-terminating reverse proxy (ideally with rate limiting on `/api/login`) or access it via VPN (e.g. WireGuard / Tailscale).

---

## Android App

<p>
  <a href="https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22io.github.grosserlacher.meowmetrics%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FGrosserLacher%2Fmeowmetrics%22%2C%22author%22%3A%22GrosserLacher%22%2C%22name%22%3A%22MeowMetrics%22%7D">
    <img src="https://raw.githubusercontent.com/ImranR98/Obtainium/main/assets/graphics/badge_obtainium.png" alt="Get it on Obtainium" height="64" />
  </a>
  <!-- Uncomment once published on F-Droid:
  <a href="https://f-droid.org/packages/io.github.grosserlacher.meowmetrics/">
    <img src="https://f-droid.org/badge/get-it-on.png" alt="Get it on F-Droid" height="64" />
  </a>
  -->
</p>

The Android wrapper (`mobile/`) packages the frontend inside a Capacitor APK so it launches offline immediately:

- **Application ID:** `io.github.grosserlacher.meowmetrics`
- **Privacy-first:** No Google Play Services, no cleartext HTTP traffic, optional camera permission, and support for user-installed CA certificates (`network_security_config.xml`).
- **Two modes:** Connect to your self-hosted HTTPS server (`CORS_ORIGINS=https://localhost` required) or run completely **local on-device** with SQLite and optional server linking later.

Signed release APKs are built automatically via GitHub Actions on version tags (`v*.*.*`). To build locally (requires Node 22, JDK 21, and Android SDK):

```bash
cd mobile
npm ci
npm run sync
cd android && ./gradlew assembleDebug
```

Further technical documentation (in German):
- [docs/APP.md](docs/APP.md) — Android app architecture & server setup
- [docs/LOCAL.md](docs/LOCAL.md) — On-device SQLite local mode, ZIP backups & server linking
- [docs/SYNC.md](docs/SYNC.md) — Bidirectional HLC sync protocol & conflict resolution
- [docs/REMINDERS.md](docs/REMINDERS.md) — Local reminder engine & Android notifications
- [mobile/README.md](mobile/README.md) — Capacitor build & release signing instructions

---

## Tech Stack, API & Project Structure

| Layer | Technologies |
|---|---|
| **Backend** | Python 3.12, FastAPI, Pydantic, Uvicorn, SQLite (WAL mode) |
| **Exports & Push** | WeasyPrint (PDF reports), `pywebpush` (VAPID Web Push) |
| **Frontend (PWA)** | Vanilla JavaScript, CSS custom properties, Service Worker, IndexedDB |
| **Mobile (Android)** | Capacitor, `@capacitor-community/sqlite`, `@capacitor/local-notifications` |

Interactive REST API documentation (Swagger UI) is available on any running instance at `http://<host>:8090/docs` (covering `/api/bootstrap`, `/api/cats`, `/api/feedings`, `/api/vomits`, `/api/findings`, `/api/meds`, `/api/health/*`, `/api/export/*`, `/api/push/*`, and `/api/sync/*`).

```text
MeowMetrics/
├── app/
│   ├── main.py              # FastAPI app, auth/sessions, bootstrap, feedings, vomits, exports
│   ├── cats.py              # Extended pet profiles & photo uploads
│   ├── extras.py            # Species, catalogs, vomit categories, rating levels
│   ├── health.py            # Measurements, vaccinations, treatments & care logs
│   ├── meds.py              # Medications/supplements catalog & dosage logs
│   ├── findings.py          # Bristol stool scale & photo observations
│   ├── vets.py              # Vet clinic address book
│   ├── features.py          # Per-user feature toggles
│   ├── report.py            # HTML/PDF vet reports & full CSV-ZIP export
│   ├── push.py              # Adaptive Web Push reminder scheduler
│   ├── sync.py              # HLC sync engine & immutable media endpoints
│   └── static/              # PWA frontend (views, i18n, themes, local SQLite engine)
├── mobile/                  # Capacitor Android shell & icon generator
├── docs/                    # Technical documentation & README screenshots
├── tests/                   # Backend pytest suite + jsdom/Node frontend parity tests
├── tools/                   # Local schema & reminder asset generator
├── Dockerfile
└── docker-compose.yml
```

---

## Development & Testing

Install both runtime and development dependencies, then run the backend and frontend test suites:

```bash
# Backend tests (API, HLC sync convergence, tombstone purge, local schema parity)
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest -q

# Frontend & local-mode parity tests (jsdom + Node against live Python server)
bash tests/frontend/run.sh

# Regenerate local SQLite schema / report & reminder assets after backend changes
python tools/gen-local-schema.py
```

---

## Contributing & License

Contributions, bug reports, and pull requests are welcome via [GitHub Issues](https://github.com/GrosserLacher/meowmetrics/issues).

This project is licensed under the [MIT License](LICENSE).

## Disclaimer

MeowMetrics is intended for personal documentation only and does **not** replace professional veterinary diagnosis or advice. If your pet vomits frequently or shows signs of illness, please consult a veterinarian.