# Android App

The app bundles the frontend itself (from `app/static`, built into `mobile/www`) and therefore launches without a server connection.
Data storage and synchronization run against the server whose address the user enters on first launch.

## Server Setup
Add the following to your server's `docker-compose.yml` and restart the container:

```yaml
    environment:
      - TZ=Europe/Berlin
      - CORS_ORIGINS=https://localhost
```

Without this setting, Android blocks requests from the app (error: "Server unreachable ... CORS_ORIGINS").
The server requires HTTPS (including custom Certificate Authorities installed on the phone).

## How It Works
- **First launch:** Choose between server mode or local mode, enter the server address, and sign in. The app stores the server address and a session token.
- **Every subsequent launch:** The UI loads from the APK and data loads from the local cache (IndexedDB). Synchronization runs invisibly in the background. When offline, the app displays the last cached state and queues new entries locally to be sent once connectivity returns.
- **Photos:** Loaded from the server using a read-only photo key (`media_key`, valid only for photos, invalidated on password change).
- **Files** (PDF reports, CSV exports, database backups) open the native Android share sheet. Direct printing is not yet available in the app.
- **Switch server:** *More → Account & users*.
- **Local mode:** See `docs/LOCAL.md`.

## Building
```bash
cd mobile
npm ci
npm run sync          # builds mobile/www from app/static and copies it into the Android project
```
`mobile/www` is generated during the build and is not checked into git. The workflow `.github/workflows/android.yml` performs the same steps.

## Tests
`bash tests/frontend/run.sh` starts a local server, loads the frontend in jsdom, and verifies both the browser view and the Android app flow (first launch, token login, offline startup from cache, offline entry creation, and sync after reconnect).
