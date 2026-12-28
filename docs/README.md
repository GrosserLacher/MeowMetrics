# MeowMetrics Technical Documentation

Complete technical documentation for MeowMetrics (v0.8.0).

## Core Platform & API
- [ARCHITECTURE.md](ARCHITECTURE.md) — System topology, backend modules, SQLite schema & migration order, auth/idempotency middleware, frontend SPA architecture, PWA Service Worker & IndexedDB offline strategy, Docker deployment.
- [API.md](API.md) — Complete REST API reference covering auth, bootstrap, pets, catalogs, feedings, vomits, analytics, inventory, medications, findings, health, vets, exports, push, and sync.
- [TESTING.md](TESTING.md) — Backend `pytest` suites, Node/JSDOM frontend & parity suites, local schema generator, and GitHub Actions CI workflows.

## Domain Modules
- [ANALYTICS.md](ANALYTICS.md) — Vomiting & Intolerance Analytics (Block 1) and Behavior & Acceptance Analytics (Block 2): ingredient triggers, latency buckets, fasting detector, relative risk + Wilson bound, 7/30/90-day rolling trends, rating normalization (2–7 levels), collapsible UI, IndexedDB offline snapshot cache, info popups, vet report integration, and local-mode behavior.
- [INVENTORY.md](INVENTORY.md) — Pantry Inventory Management: integer hundredths arithmetic, hard zero floor, 3-level default portion inheritance, atomic feeding updates, batch purchases, dynamic shopping list, and alert trigger matrix.
- [REMINDERS.md](REMINDERS.md) — Adaptive feeding, birthday, vaccination, treatment, and low-stock reminders across server Web Push (`pywebpush`) and Android local notifications.
- [CALENDAR.md](CALENDAR.md) — Automatic Calendar Sync (Android local `CalendarContract` + Server `.ics` feed with token rotation and offline QR code), planned vet visits, privacy & duplicate protection.
- [NEXTCLOUD_CALENDAR.md](NEXTCLOUD_CALENDAR.md) — Self-hosted Nextcloud `.ics` subscription guide (local DNS, local CA / self-signed TLS certificate import, SSRF `allow_local_remote_servers`, cron & troubleshooting).

## Android App, Local Mode & Sync
- [APP.md](APP.md) — Capacitor 7 Android shell, HTTPS/CORS setup, fast offline startup, `build-www.mjs` pipeline, and native bridges.
- [LOCAL.md](LOCAL.md) — Standalone on-device SQLite mode (`localapi.js`), generated schema/assets, checksum-verified ZIP backup/merge/restore, and server linking.
- [SYNC.md](SYNC.md) — Bidirectional Hybrid Logical Clock (HLC) sync protocol, 19 registered tables, conflict resolution rules, immutable media sync, and 90-day tombstone purge.
- [FDROID.md](FDROID.md) — F-Droid dependency/binary audit, reproducibility checklist, `fdroid rewritemeta` recipe reference, and submission steps.
