# Automatic Calendar Sync & `.ics` Feed

MeowMetrics provides automatic, duplicate-free calendar synchronization across two zero-cloud modes:

1. **Smartphone-Only (Android / `MMNative`):** Silent direct sync via Android `CalendarContract` into a dedicated local calendar (`MeowMetrics`, `ACCOUNT_TYPE_LOCAL`). Fully F-Droid-compatible (no Google Play Services); `READ_CALENDAR` and `WRITE_CALENDAR` are only requested when the user explicitly enables local sync.
2. **Server Mode (FastAPI / PWA):** Subscribable RFC-5545 `.ics` feed (`GET /calendar/<token>.ics`, no login cookie required) protected by a per-instance secret token in `settings`, with admin-only token rotation and an **offline-generated QR code** (pure JS → inline SVG, zero external QR APIs) supporting `https://` (default) and `webcal://`.

## Included vs. Excluded Records

### Included (All Past & Future Entries + Yearly Birthdays)
| Source | Summary Format (`<PET> - <EVENT> - <INFO>`) | Timing |
|---|---|---|
| `vaccinations` (`planned_date`, not yet given) | `<Pet> - Vaccination planned - <Vaccine>` (DE: `Impfung geplant`) | All-day (`VALUE=DATE`) |
| `vaccinations` (`valid_until`, `no_expiry = 0`) | `<Pet> - Vaccination due - <Vaccine>` (DE: `Impfung fällig`) | All-day; deduplicated per `(cat_id, lower(vaccine_name))` keeping only the latest `valid_until` |
| `cats.birthday` | `<Pet> - Birthday (<Year>)` (DE: `Geburtstag (<Year>)`) | Yearly all-day (`RRULE:FREQ=YEARLY`; leap-day `02-29` uses `BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1`) |
| `context_events` (`sync_to_calendar = 1`, e.g. planned `vet_visit`) | `<Pet> - <Type> - <Title>` (household: `Household - ...`, avoids duplicate prefix) | All-day when `is_all_day = 1` (legacy `00:00`/`12:00` treated as all-day); otherwise timed with `duration_minutes` (default 60 min) in UTC (`Z`) |

### Strictly Excluded
- `treatments` & `treatment_logs` (dosage/check reminders, not calendar events)
- `meds` & `med_logs`, `health_values`, `feedings`, `vomits`, `findings`
- Read-only `include_health=true` overlays
- Pre-reminder alerts (no duplicate 30/7/0-day or 14/3/0-day entries)

## Planned Vet Visits (`vet_visit`)

- **Pet → Vet (`pVet`):** Dedicated *Vet* tab (next to Profile, Vaccinations, Values, Treatments) holding the pet's vet clinic / attending doctor and *Vet Visits* with a *Planned Vet Visit* button prefilled with `event_type='vet_visit'`, `animal_id=<cat_id>`, `sync_to_calendar=1`.
- **Quick Actions Menu (`menuTiles`):** *Planned Vet Visit* tile shown whenever at least one pet exists (`CATS.length`), independent of the Treatments feature toggle, with mandatory pet chips at the top of the sheet.
- **Additive `context_events` columns:** `is_all_day INTEGER DEFAULT 0`, `sync_to_calendar INTEGER DEFAULT 0` (defaults to `1` for `vet_visit`), `duration_minutes INTEGER` (optional, default 60 min for timed events).

## Privacy & Exclusivity (Duplicate Protection)

- **Notes privacy:** `notes` are omitted from `DESCRIPTION` by default (`include_notes = false`). Users/admins can opt in explicitly under *More → Reminders*.
- **Exclusivity guard:** Linked/bundled apps expose an explicit mode selector (*Off* / *Local on this device* / *Server feed (.ics)*). When the server `.ics` feed is active, local Android sync is never enabled silently in parallel and warns against duplicates.
- **Disabling local Android sync:** Prompts the user whether to keep or delete the dedicated `MeowMetrics` local calendar.
- **Deletions:** Past events are never auto-deleted; only entries explicitly deleted in MeowMetrics are removed from the local `MeowMetrics` calendar on the next sync.

## Shared Logic & Parity

- Backend projection & RFC-5545 renderer: `app/calendar_sync.py`
- Pure-JS parity projection: `app/static/local/calendar-events.js` (`window.MMCalendarEvents`)
- Android sync controller: `app/static/local/calendar.js` (`window.CalendarSync`, hooked into `state.js` and `linkui.js` with the same sync guard as `notify.js`)
- Android native bridge: `CalendarSyncHelper.java` + `MMNative.calendar*` in `MainActivity.java`
- Offline QR generator: `app/static/qr.js` (`window.MMQR`)
- Tests: `tests/test_calendar_ics.py`, `tests/frontend/calendar-parity.js`

## Self-Hosted Nextcloud Setup (Local CA / Homelab)

For subscribing to the `.ics` feed from a self-hosted Nextcloud instance on a local/LAN domain (DNS rewrite, importing a local CA / self-signed certificate via `occ security:certificates:import`, and enabling `allow_local_remote_servers`), see [NEXTCLOUD_CALENDAR.md](NEXTCLOUD_CALENDAR.md).
