# Android App (Capacitor Shell)

The Android wrapper under `mobile/` packages the MeowMetrics web frontend (`app/static`) inside a Capacitor 7 APK (`io.github.grosserlacher.meowmetrics`) so the UI launches offline immediately without requiring Google Play Services or Firebase.

## Server Setup (Server Mode)

Add `CORS_ORIGINS=https://localhost` to `docker-compose.yml` and restart the container:

```yaml
services:
  meowmetrics:
    environment:
      - TZ=Europe/Berlin
      - CORS_ORIGINS=https://localhost
```

Without `CORS_ORIGINS=https://localhost`, Android WebView blocks requests from the bundled app origin (`https://localhost`). The server must be served over **HTTPS**; user-installed Certificate Authorities are trusted via `mobile/android/app/src/main/res/xml/network_security_config.xml`. Cleartext HTTP traffic and Android cloud backups (`allowBackup=false`) are disabled.

## Operating Modes & Startup Flow

1. **First launch (`showMode`):** Choose between **Connect to server** (Server Mode) or **Local on this device** (Local Mode, see [LOCAL.md](LOCAL.md)).
2. **Server Mode authentication:** Enter the HTTPS server address, ping `/api/auth/status`, and sign in via `POST /api/login` with `token: true`. The app persists `server`, `token` (sent as `Authorization: Bearer <token>`), and a read-only `media_key` (fetched from `GET /api/auth/media-key`) in `localStorage["mm_cfg"]`.
3. **Fast offline startup:** On every subsequent launch, the UI loads from the APK and hydrates immediately from IndexedDB (`meowmetrics` -> `me`, `prefs`, `bootstrap`), then reconciles silently in the background via `refreshOnline()` (rate-limited to at most once per minute unless forced).
4. **Offline mutations & analytics cache:** New entries (feedings, meds, incidents, health values, treatment logs) are written to the IndexedDB `outbox` first and flushed asynchronously with `X-Client-Id` idempotency keys. Behavior Analytics responses are cached per filter key in IndexedDB (`an:*`) and render with an `Offline-Stand` badge when offline.
5. **Photos:** Image URLs (`/uploads/*`, `/api/media/*`) append `?k=<media_key>` because `<img>` elements cannot attach `Authorization` headers. The key grants read-only access to photos and is invalidated automatically on password change.
6. **File exports:** Reports (PDF/HTML), CSVs, CSV-ZIP bundles, and database backups write to Capacitor `CACHE` storage via `@capacitor/filesystem` and open the native Android share sheet (`@capacitor/share`).
7. **Navigation & system bars:** Back-button navigation pops dialogs, sheets, detail pages, and tabs via `history.pushState` / `backStep()`. Native dark/light status bar icons sync via `window.MMNative.setBars(isDark)`.
8. **Switching server or mode:** Available under *More → Account & users*.

## Build Pipeline (`mobile/scripts/build-www.mjs`)

```bash
cd mobile
npm ci
npm run sync          # runs build-www.mjs and copies web assets + plugins into mobile/android
```

`build-www.mjs` performs the following transformations when copying `app/static` into `mobile/www` (git-ignored):
- Excludes PWA-only files (`sw.js`, `manifest.json`).
- Injects `window.APP_NAME`, `window.APP_BUNDLED = true`, and `window.APP_VERSION` (read from `mobile/package.json`) into `index.html`.
- Loads Google Fonts asynchronously (`media="print" onload="this.media='all'"`) so offline launches never block first paint.
- Injects all 15 `static/local/*.js` scripts (`schema.js`, `report-assets.js`, `reminders-assets.js`, `reminders.js`, `notify.js`, `calendar-events.js`, `calendar.js`, `zip.js`, `report.js`, `db.js`, `localapi.js`, `synccore.js`, `syncengine.js`, `boot.js`, `linkui.js`) before `app.js`.
- Provides optional local Android `CalendarContract` sync via `MMNative.calendar*` (`CalendarSyncHelper.java`, see [CALENDAR.md](CALENDAR.md)).

## App Icon Generation

```bash
cd mobile
npm ci
npm run icons         # generates launcher, round, and adaptive icons from app/static/favicon.svg
```

## Automated Verification

See [TESTING.md](TESTING.md). `bash tests/frontend/run.sh` exercises both browser and bundled Android flows (`appshell.js`, `bundled.js`, `local-boot.js`, `notify-test.js`, `sync-test.js`, `link-test.js`). Signed release APKs are built automatically by `.github/workflows/android.yml` on `v*.*.*` tags.
