# REST API Reference

Interactive OpenAPI / Swagger documentation is also served by every running instance at `/docs`.

## Authentication & Conventions

- **Auth required:** All `/api/*` and `/uploads/*` routes require authentication except `GET /api/auth/status`, `POST /api/login`, and `POST /api/setup-admin`.
- **Credentials:** `cft_session` `HttpOnly` cookie (Browser/PWA) or `Authorization: Bearer <token>` header (Android app). Photo endpoints (`GET /uploads/*`, `GET /api/media/*`) additionally accept `?k=<media_key>`.
- **Idempotency:** `POST`, `PUT`, and `DELETE` calls under `/api/*` accept `X-Client-Id` (8–80 chars); duplicate submissions replay the cached 2xx response with `X-Replayed: 1`.
- **Timestamps:** Entry timestamps are stored as local wall-time ISO strings (`YYYY-MM-DDTHH:MM`, optional seconds).

---

## Auth, Users & Preferences (`app/main.py`, `app/features.py`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/auth/status` | Returns `{needs_setup, user}` and refreshes cookie expiration. |
| `POST` | `/api/setup-admin` | Creates the first administrator account (`{username, password, token?}`). Returns `403` once a user exists. |
| `POST` | `/api/login` | Authenticates user (`{username, password, token?}`). Returns `token` when `token: true`. |
| `POST` | `/api/logout` | Invalidates current session token and clears cookie. |
| `GET` | `/api/auth/media-key` | Returns (creating if needed) the current user's read-only photo `media_key`. |
| `GET` | `/api/users` | *(Admin)* Lists all users (`id`, `username`, `is_admin`). |
| `POST` | `/api/users` | *(Admin)* Creates a new user (min. 8-character password). |
| `PUT` | `/api/users/{uid}` | *(Admin)* Updates username, password (revokes other sessions + `media_key`), or admin role. |
| `DELETE` | `/api/users/{uid}` | *(Admin)* Deletes another user plus their sessions, push subs, and feature flags. |
| `PUT` | `/api/me/password` | Changes own password (`{current, new}`) and signs out other devices. |
| `GET` / `PUT` | `/api/prefs` | Reads/writes per-user UI preferences JSON (theme, colors, fonts, language, `hd`, `autoAll`, `photoAv`, `repeatSkip`). |
| `GET` / `PUT` | `/api/features` | Reads/writes per-user feature toggles (including granular Block-1 & Block-2 analytics flags `an_intol_*`, `an_ranking`, `an_heatmap`, `an_fatigue`, `an_brands`, `an_rotation`, `an_matrix`, `an_radar`) and onboarding `setup_done` flag. |
| `GET` / `PUT` | `/api/settings` | Reads/writes household settings (`language`, `rating_1..3`, `setup_completed`, `inventory_enabled_*`). |
| `POST` | `/api/setup` | Legacy initial setup endpoint (`{language, cats[]}`). |

## Bootstrap (`app/main.py`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/bootstrap` | Returns complete initial app state in one request: `animals`, `food`/`snack`/`drink` catalogs, `feedings` (limit 5000), `vomits` (limit 2000), `vomit_types`, `rating_levels`, `default_drink`, `meds`, `med_logs`, `findings`, `features`, `health_overview`, `health_values`, `profiles`, `vaccinations`, `treatments`, `vets`, `vaccine_types`, `inventory`. |

## Animals & Profiles (`app/main.py`, `app/extras.py`, `app/cats.py`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/cats` | Lists active animals (`id`, `name`, `species`) ordered by `sort, id`. |
| `POST` | `/api/cats` | Creates an animal by name. |
| `PUT` | `/api/cats/{cat_id}` | Renames an animal and cascades `cat_name` updates across `feedings`, `vomits`, `med_logs`, and `findings`. |
| `DELETE` | `/api/cats/{cat_id}` | Removes animal from active selection (historical records keep `cat_name`). |
| `GET` / `POST` | `/api/animals` | Lists animals (with `sort`) or creates an animal with `species` (`cat`/`dog`) and optional `birthday`. |
| `PUT` | `/api/animals/order` | Updates display order (`{ids[]}`). |
| `PUT` | `/api/animals/{aid}` | Updates animal `species`. |
| `GET` | `/api/animals/profiles` | Returns all animals with full profile fields, emergency medical info, `vet_clinic_id`, and `photo`. |
| `PUT` | `/api/animals/{aid}/profile` | Partial update of profile fields (only sent keys are modified). |
| `PUT` | `/api/animals/{aid}/sort` | Moves animal to 1-based `position`, renumbering remaining animals contiguously. |
| `POST` / `DELETE` | `/api/animals/{aid}/photo` | Uploads (multipart `image`, max 8 MB, JPG/PNG/WebP/GIF) or removes pet photo. |

## Catalogs, Rating Scale & Vomit Categories (`app/main.py`, `app/extras.py`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/catalog?kind=food\|snack\|drink` | Returns manufacturers with nested `foods[]` for the given kind. |
| `POST` | `/api/catalog/manufacturers` | Creates a manufacturer for `{name, kind}`. |
| `GET` / `POST` | `/api/manufacturers` | Lists all manufacturers or creates a `food` manufacturer. |
| `PUT` / `DELETE` | `/api/manufacturers/{man_id}` | Renames (cascading to `feedings`) or deletes a manufacturer and its catalog foods. |
| `GET` / `POST` | `/api/foods` | Lists all catalog varieties or adds a variety (`{manufacturer_id, name}`). |
| `PUT` / `DELETE` | `/api/foods/{food_id}` | Renames/moves (cascading to `feedings`) or deletes a catalog variety. |
| `GET` / `PUT` | `/api/default-drink` | Reads/updates the default drink name (ensuring a matching `drink` catalog entry exists). |
| `GET` / `POST` | `/api/vomit-types` | Lists vomit categories (`?include_hidden=true`) or adds a custom category (`{label, emoji, relevant}`). |
| `PUT` / `DELETE` | `/api/vomit-types/{key}` | Edits a vomit category or hides a custom category (built-ins cannot be deleted). |
| `GET` / `PUT` | `/api/rating-levels` | Reads or replaces the rating scale (2–7 contiguous levels `1..N`; returns `409` if removing a score still used in `feedings`). |

## Feedings & Vomits (`app/main.py`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/feedings?limit=1000&kind=...` | Lists feeding rows newest first (optionally filtered by `kind`). |
| `POST` | `/api/feedings` | Logs a multi-pet feeding batch (`{cat_ratings, manufacturer_id, food_id, notes?, timestamp?, kind?, portion_per_pet?, cat_portions?}`) with atomic inventory deduction when tracking is active. |
| `PUT` | `/api/feedings/batch/{batch_id}` | Edits a feeding round in place (preserving row `uid`s for sync) and atomically reconciles stock deductions. |
| `DELETE` | `/api/feedings/batch/{batch_id}` | Deletes a feeding round and reverses any tracked inventory deductions. |
| `GET` | `/api/vomits?limit=200` | Lists vomiting incidents enriched with `recent_feedings` from the preceding 12 hours. |
| `POST` | `/api/vomits` | Logs a vomiting event (`multipart/form-data`: `cat_name`, `vomit_type`, `timestamp?`, `notes?`, optional `volume`: `small`\|`medium`\|`large`, `consistency`: `liquid`\|`foamy`\|`mushy`\|`solid`, `has_hair`, `has_food_pieces`, `has_blood`, `has_foreign_body`, `image?` validated by magic bytes, max 12 MB). |
| `PUT` | `/api/vomits/{vomit_id}` | Updates a vomiting event and its optional metadata (supports replacing or removing the photo via `remove_image=1`). |
| `DELETE` | `/api/vomits/{vomit_id}` | Deletes a vomiting event and safely removes its uploaded photo from disk (path-traversal guarded). |

## Context Events & Photo Comparison Gallery (`app/events.py`, `app/gallery.py`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/events` | Lists context events (`context_events`), filterable by `animal_id`, `event_type` (`medication`\|`deworming`\|`vaccination`\|`food_change`\|`stress`\|`vet_visit`\|`other`), `days`/`date_from`/`date_to`, `include_household` (default `true`), `include_health` (default `false`; merges read-only `vaccinations` & `treatments` markers). |
| `POST` | `/api/events` | Creates a context event (`{animal_id?, event_type, title, notes?, timestamp?, is_all_day?, sync_to_calendar?, duration_minutes?}`). `sync_to_calendar` defaults to `true` for `vet_visit`. |
| `PUT` / `DELETE` | `/api/events/{eid}` | Updates or deletes a context event (`400`/`404` on invalid input or missing entry). |
| `GET` | `/calendar/{token}.ics` | Public RFC-5545 `.ics` calendar feed (token-authenticated, no session cookie; `404` when disabled or invalid token). See [CALENDAR.md](CALENDAR.md). |
| `GET` / `PUT` | `/api/calendar/settings` | Reads or updates (admin-only) calendar feed settings (`enabled`, `include_notes`, `timezone`, `lang`). |
| `POST` | `/api/calendar/token/rotate` | Admin-only: rotates the secret `.ics` feed token immediately. |
| `GET` | `/api/gallery` | Chronological photo timeline across `vomits` and `findings`. Query params: `animal` / `animal_id`, `type` (`default` = vomit+stool \| `all` \| `vomit` \| `stool` \| `finding`), `relevant` (`all` \| `1` \| `0`), `days`/`date_from`/`date_to`, `limit`. Reports `exists_on_disk` and structured metadata chips. |

## Analytics (`app/analytics.py`)

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/analytics/behavior` | Computes all 6 Block-2 Behavior & Acceptance Analytics modules. Query params: `kind` (`food`\|`snack`\|`drink`\|`all`, default `food`), `animal_id` (optional int, `404` if unknown), `days` (`1..3650` or `all`), `hide_deleted` (bool, default `false`), `overdue_days` (`1..3650`, default `14`), `tz` (IANA timezone e.g. `Europe/Berlin` or offset minutes `-720..840`). See [ANALYTICS.md](ANALYTICS.md). |
| `GET` | `/api/analytics/intolerance` | Computes all 5 Block-1 Vomiting & Intolerance Analytics modules plus 3-tier `confidence` (`low`/`medium`/`high`) and top-level `data_quality` flags. Query params: `kind` (`food`\|`snack`\|`drink`\|`all`, default `food`), `animal_id` (optional int, `404` if unknown), `cat_name` (optional string, supports historical/deleted pets), `days` (`1..3650` or `all`), `hide_deleted` (bool, default `false`), `include_non_relevant` (bool, default `false`), `include_unknown` (bool, default `false`), `min_samples` (`1..1000`, default `5`), `fasting_threshold_hours` (`1..72`, default `10.0`), `correlation_window_hours` (`1..48`, default `12.0`), `tz` (IANA timezone or offset minutes `-720..840`). See [ANALYTICS.md](ANALYTICS.md). |
| `GET` | `/api/analytics/health-signals` | Computes deterministic Red-Flag alerts, per-pet `hours_since_last_stool` metrics, `data_quality` flags, and overlay `events` (including read-only vaccinations & treatments). Query params: `animal_id?`, `days` (default `30`), `vomit_24h_threshold` (default `3`), `refusal_hours` (default `24`), `stool_hours` (default `48`), `blood_days` (default `7`), `include_health_events` (default `true`), `tz?`. |

## Pantry Inventory (`app/inventory.py`)

| Method | Path | Description |
|---|---|---|
| `GET` / `PUT` | `/api/inventory/settings` | Reads/updates `inventory_enabled_food`, `inventory_enabled_snacks`, `default_amount_food`, `default_amount_snacks`. |
| `GET` | `/api/inventory?kind=all\|food\|snack&status=all\|low\|empty&q=...` | Lists inventory items with resolved 3-level default portions, stock status, and manufacturer defaults. |
| `GET` | `/api/inventory/shopping-list?kind=...` | Returns dynamic shopping list of items where `min_stock` is set and `current_stock <= min_stock`. |
| `GET` | `/api/inventory/alerts/summary` | Returns `{active, total_count, empty_count, low_count}` for Today screen banners. |
| `PATCH` | `/api/inventory/manufacturers/{man_id}` | Sets or clears (`null`) a manufacturer-level default portion. |
| `PATCH` | `/api/inventory/{food_id}` | Sets stock (`stock` target or `stock_delta` adjustment), `min_stock`, or variety-level `default_amount_per_pet` (with optional `note`). |
| `POST` | `/api/inventory/purchases` | Batch-books purchased quantities (`{items: [{food_id, quantity}], note?}`). |
| `GET` | `/api/inventory/{food_id}/movements?limit=50` | Lists stock movement audit log for a variety. |

## Medications, Findings, Health & Vets (`app/meds.py`, `app/findings.py`, `app/health.py`, `app/vets.py`)

| Method | Path | Description |
|---|---|---|
| `GET` / `POST` / `PUT` / `DELETE` | `/api/meds`, `/api/meds/{med_id}` | Manages medications/supplements catalog (`name`, `dose`, `unit`). |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/med-logs`, `/api/med-logs/batch/{batch_id}` | Logs, edits, or deletes paired or standalone medication administrations. |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/findings`, `/api/findings/{fid}` | Manages Bristol stool logs (`kind=stool`) and photo observations (`skin`, `wound`, `ear`, `other`, up to 4 images). |
| `GET` | `/api/health/overview` | Returns active health fields and pet birthdays. |
| `PUT` | `/api/health/birthday/{cat_id}` | Sets or clears pet birthday (`YYYY-MM-DD`). |
| `POST` / `PUT` / `DELETE` | `/api/health/fields`, `/api/health/fields/{field_id}` | Manages custom measurement fields (`name`, `unit`). |
| `GET` / `POST` / `DELETE` | `/api/health/values`, `/api/health/values/{value_id}` | Reads/logs/deletes numeric health measurements. |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/health/vaccinations`, `/api/health/vaccinations/{vac_id}` | Manages administered and planned vaccinations. |
| `POST` / `PUT` / `DELETE` | `/api/health/vaccine-types`, `/api/health/vaccine-types/{tid}` | Manages custom vaccine types (built-ins locked). |
| `GET` / `POST` / `PUT` / `DELETE` | `/api/health/treatments`, `/api/health/treatments/{tid}` | Manages active and archived post-op treatment phases. |
| `POST` / `DELETE` | `/api/health/treatments/{tid}/logs`, `/api/health/treatments/{tid}/logs/{log_id}` | Adds or removes treatment care logs. |
| `POST` / `PUT` / `DELETE` | `/api/vets`, `/api/vets/{vid}` | Creates, updates, or deletes vet clinics in the shared directory (read via `/api/bootstrap`). |

## Exports, Push & Sync (`app/main.py`, `app/report.py`, `app/push.py`, `app/sync.py`)

- **1-Page Vet Summary (`GET /api/export/vet-summary`, `GET /api/export/vet-summary.pdf`):** A4 portrait 1-page-per-pet briefing (`animal_id?`, `days=30|90`, `lang?`, `cc?`, `autoprint=1|0`). Omits embedded photos (shows photo count only) and includes confidence badges, weight delta, active meds/vaccines, Top-3 suspects, red-flags, and context events.

| Method | Path | Description |
|---|---|---|
| `GET` | `/api/export/report` | Renders printable HTML vet report (`kinds`, `animals`, `unknown`, `days` or `date_from`/`date_to`, `mode=split\|mixed`, `lang`, `cc`, `autoprint`, `photos`, `analyses=trend,latency,fasting,ingredients,risk`). When `vomit` is selected, includes the chosen per-pet Vomiting & Intolerance Analysis modules with concise 1–2 line explanations. |
| `GET` | `/api/export/report.pdf` | Renders the vet report directly to PDF via WeasyPrint. |
| `GET` | `/api/export/pdf` | Legacy single-kind acceptance matrix + 30-day printable HTML report. |
| `GET` | `/api/export/csv` | Downloads semicolon-separated UTF-8 BOM CSV of feedings with 12h vomiting flags. |
| `GET` | `/api/export/all.zip` | Downloads multi-table CSV-ZIP archive of all user data. |
| `GET` | `/api/export/db` | *(Admin)* Downloads consistent online SQLite `.db` backup. |
| `GET` | `/api/push/status`, `/api/push/preview` | Checks Web Push availability / VAPID public key and previews detected feeding slots. |
| `POST` | `/api/push/subscribe`, `/api/push/unsubscribe`, `/api/push/test` | Manages Web Push subscriptions and sends test alerts (`?kind=birthday\|vaccination\|treatment\|inventory`). |
| `GET` / `POST` | `/api/sync/status`, `/api/sync` | Bidirectional HLC sync endpoints (see [SYNC.md](SYNC.md)). |
| `POST` / `PUT` / `GET` | `/api/media/missing`, `/api/media/{name}` | Immutable photo sync endpoints (see [SYNC.md](SYNC.md)). |
