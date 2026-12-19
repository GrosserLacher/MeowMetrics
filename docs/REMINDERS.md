# Reminders (Local Calculation)

`app/static/local/reminders.js` ports the reminder logic from `app/push.py` as **pure functions** (no database access, no system clock, no device APIs).
Notification texts and constants are maintained exclusively in `app/push.py` and copied into `app/static/local/reminders-assets.js` via `tools/gen-local-schema.py` (run `python tools/gen-local-schema.py` after changing `push.py`; `pytest` checks this with `--check`).

## Interface (`window.MMReminders`)
| Function | Purpose |
|---|---|
| `due(data, nowLocal, {lang, features, state, nowEpoch})` | Determines what `push.run_once` would send to this device right now (used in parity tests). |
| `plan(data, nowLocal, {lang, features, state, horizonDays, feedDays})` | Computes upcoming notification timestamps: `[{at, immediate, kind, key, title, body, tag}]`. |
| `typicalSlots`, `dueSlots`, `dueBirthdays`, `dueVaccinations`, `duePlanned`, `dueTreatments` | Building blocks mapped 1:1 to the corresponding functions in `app/push.py`. |

`data` matches the shape of `/api/bootstrap` (`profiles`, `feedings`, `vaccinations`, `treatments`), `nowLocal` is local wall time as `YYYY-MM-DDTHH:MM`, `features` holds the user's feature toggles (`push`, `food`, `vaccination`, `treatment`; missing = enabled), and `state` tracks already-sent reminders.

## Differences from `push.py`
- Text selection (`push.pick`) uses FNV-1a instead of `random.Random(seed)` so JavaScript deterministically picks the exact same message as Python.
- Feeding reminders are scheduled only `feedDays` (default 3) days ahead: typical feeding times evolve, and a schedule cannot predict meals logged later. Re-plan after every data change.
- Treatments: scheduled for the next due interval and repeated per interval until a new log entry updates the reference timestamp.

## Tests
`node tests/frontend/reminders-parity.js` (requires Python venv; invokes `tests/reminders_expected.py`) compares ~600 timestamps (`de`/`en`, feature toggles, leap day, window boundaries) against `push.run_once` and verifies `plan()` against a 40-day `run_once` simulation while preserving sent state.

## In-App Notifications (Stage 2)
`app/static/local/notify.js` schedules the computed reminders via `@capacitor/local-notifications` (Android app only, zero Google services).

- **When is the schedule recalculated?** After every `load()` (app startup, data changes, sync), after a successful server sync in linked local mode (`Notify.markSynced()`), and on manual refresh.
- **When are NEW alarms scheduled?** Only when data is synced: in server mode when data came directly from the server (not from cache); in standalone local mode always; in linked local mode only after a sync in the current session. Before syncing, still-valid scheduled alarms remain intact while obsolete ones (e.g., an already-logged feeding) are canceled.
- **Deduplication:** `localStorage["mm_notify"]` tracks scheduled (`sched`) and already-delivered (`done`) reminders so a reminder inside the 09:00–12:00 window does not fire repeatedly on every app launch.
- **Scheduling horizon:** 30 days for birthdays/vaccinations, 3 days for feedings, 2 days for treatment intervals, capped at 150 alarms.
- **Permissions:** `POST_NOTIFICATIONS` (Android 13+) is requested when enabling notifications. `SCHEDULE_EXACT_ALARM` is declared in the manifest; without exact-alarm permission, Android may delay notifications (a shortcut button to system settings is shown under *More → Reminders*). After a device reboot, the plugin restores scheduled alarms (`RECEIVE_BOOT_COMPLETED`).
- **Icon / Channel:** `res/drawable/ic_stat_meowmetrics.xml` (paw icon), channel `reminders`.
- **Test:** `node tests/frontend/notify-test.js` (mocked Capacitor plugin). Real on-device OS behavior (exact alarm timing, battery optimization, reboot recovery) is not covered by this unit test.
