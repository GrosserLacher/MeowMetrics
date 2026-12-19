# Reminders & Push Notifications

MeowMetrics delivers zero-cloud reminders via two parallel channels sharing the same scheduling logic and message catalog:
1. **Server Web Push (`app/push.py`):** Standard VAPID Web Push (`pywebpush`) to subscribed browsers/PWAs.
2. **Android Local Notifications (`app/static/local/reminders.js` + `notify.js`):** Native `@capacitor/local-notifications` computed directly on-device with no Firebase or Google Play Services.

## Reminder Types

| Type | Trigger Logic |
|---|---|
| **Adaptive Feeding** | Analyzes `food` feedings over the last 30 days (snacks and drinks excluded). Clusters timestamps within 90 minutes into typical meal slots (must occur on `≥ 3` days and `≥ 40%` of active days). Reminds ~120 minutes after a slot if no `food` entry was logged since 90 minutes before the slot (window: 90 minutes). |
| **Birthdays** | Fires at `09:00` device local time 14 days ahead (`pre`) and on the birthday itself (`day`), with species-aware rotating messages (`any`, `cat`, `dog`). Catch-up window until `12:00` if the server/app was unreachable. |
| **Vaccinations** | Expiry reminders at `09:00` local time at 30, 7, and 0 days before `valid_until` (suppressed if a newer vaccination exists for the same pet and vaccine name). Planned vaccinations remind at 14, 3, and 0 days before `planned_date`. |
| **Treatments (Post-Op)** | Checks every active treatment with `interval_hours` (2–168 h). Fires 24/7 (no quiet hours) once `interval_hours` have elapsed since the latest log entry (or `start_timestamp`). |
| **Inventory (Low / Empty Stock)** | Triggered immediately when stock transitions downward across or below `min_stock` or hits `0` (see transition matrix in [INVENTORY.md](INVENTORY.md)). Deep-links directly to `/#inventory-shopping`, deduplicated per `food_id` via tag `inventory-low-<food_id>` with rotating quotes. |

## Shared Logic & Asset Generation

Message templates and constants live exclusively in `app/push.py`. Running `python tools/gen-local-schema.py` exports them into `app/static/local/reminders-assets.js` (`tests/test_local_schema.py` verifies currency with `--check`).

`app/static/local/reminders.js` exposes `window.MMReminders` as pure functions (no DB, no clock, no device APIs):

| Function | Purpose |
|---|---|
| `due(data, nowLocal, {lang, features, state, nowEpoch})` | Computes alerts that `push.run_once` would send at `nowLocal` (used for Python/JS parity testing). |
| `plan(data, nowLocal, {lang, features, state, horizonDays, feedDays})` | Plans future alarm timestamps: `[{at, immediate, kind, key, title, body, tag}]`. |
| `typicalSlots`, `dueSlots`, `dueBirthdays`, `dueVaccinations`, `duePlanned`, `dueTreatments` | 1:1 pure-JS ports of the corresponding functions in `app/push.py`. |

### Intentional Differences Between Server & Local Engine
- **Deterministic quote selection:** Both `push.py` and `reminders.js` use FNV-1a hashing so Python and JS pick identical message variants for the same pet/year/event.
- **Feeding lookahead:** Local alarms schedule only `feedDays` (default 3) days ahead because typical feeding times shift and future meals cannot be predicted ahead of time.

## Android Scheduling Rules (`app/static/local/notify.js`)

- **Recalculation triggers:** After every `load()` (startup, data edits, sync), after a linked local-mode sync (`Notify.markSynced()`), and on manual refresh under *More → Reminders*.
- **Sync guard for new alarms:**
  - *Server mode:* schedules new alarms only when `bootstrap` came live from the server (`fromCache === false`).
  - *Standalone local mode:* always schedules.
  - *Linked local mode:* schedules new alarms only after a successful sync in the current session.
  - Before sync completes, still-valid pending alarms remain scheduled while obsolete alarms (e.g., an already-logged feeding) are canceled.
- **Deduplication:** `localStorage["mm_notify"]` stores scheduled (`sched`) and delivered (`done`, retained 60 days) keys so catch-up window notifications (`09:00–12:00`) never repeat on repeated app opens.
- **Horizons & cap:** 30 days for birthdays/vaccinations, 3 days for feedings, 2 days for treatment intervals; capped at 150 pending alarms.
- **Permissions & channel:** Requests `POST_NOTIFICATIONS` (Android 13+) when toggled on; declares `SCHEDULE_EXACT_ALARM` (with a system-settings shortcut when denied) and `RECEIVE_BOOT_COMPLETED` (restores alarms after reboot). Uses drawable `ic_stat_meowmetrics.xml` on channel `reminders`.

## Testing

- **Python/JS parity:** `node tests/frontend/reminders-parity.js` (invokes `tests/reminders_expected.py`) checks ~600 timestamps (`de`/`en`, feature toggles, leap days, window edges) and a 40-day rolling simulation against `push.run_once`.
- **Android plugin logic:** `node tests/frontend/notify-test.js` (29 assertions with mocked Capacitor plugin).
- **Inventory stock alerts:** Covered in `tests/test_inventory.py` and `tests/frontend/inventory-local-test.js`.
- **Manual test endpoints:** `POST /api/push/test?kind=birthday|vaccination|treatment|inventory` (empty `kind` tests feeding).
