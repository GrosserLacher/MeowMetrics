# Bidirectional Sync Protocol (HLC)

Technical reference for `app/sync.py` (server) and `app/static/local/synccore.js` + `syncengine.js` (Android client).

## Startup Migration (`migrate_sync`)

`migrate_sync()` runs **last** in `app/main.py` after every domain migration and is idempotent:

1. Creates sync metadata tables: `sync_clock`, `sync_ctx`, `sync_log`, `sync_tomb`, and `sync_pending`.
2. Adds `uid TEXT` and `fts TEXT` (JSON map `field -> HLC`) to every table in `REGISTRY` (plus `cat_uid TEXT` on `feedings`, `vomits`, and `findings`).
3. Backfills `uid`s and baseline zero timestamps (`0000000000000-0000-0`) for existing rows so every real edit wins over initial seed state.
4. Drops and recreates 3 SQLite triggers (`INSERT`, `UPDATE`, `DELETE`) per registered table to capture all writes automatically — including normal PWA requests.

Existing integer primary keys remain untouched, preserving backward compatibility with all REST endpoints.

## Synchronized Tables (`REGISTRY`, Dependency Order)

Targets appear before tables that reference them:

1. `vet_clinics` (`name`, `address`, `phone`, `email`)
2. `cats` (`name`, `species`, `sort`, `birthday`, `breed`, `gender_fixed`, `color`, `chip_number`, `chip_date`, `chip_location`, `markings`, `allergies`, `conditions`, `permanent_meds`, `attending_doctor`, `lifestyle`, `photo`, `vet_clinic_id`)
3. `manufacturers` (`name`, `kind`, `default_amount_h`)
4. `foods` (`manufacturer_id`, `name`, `stock_h`, `min_stock_h`, `default_amount_h`, `inventory_updated_at`)
5. `meds` (`name`, `dose`, `unit`, `hidden`, `sort`)
6. `vomit_types` (`key`, `label`, `emoji`, `relevant`, `hidden`, `sort`)
7. `rating_levels` (`score`, `label`, `emoji`)
8. `health_fields` (`name`, `unit`, `builtin`, `hidden`, `sort`)
9. `vaccine_types` (`name`, `builtin`, `hidden`, `sort`)
10. `settings` (filtered to keys: `default_drink`, `inventory_enabled_food`, `inventory_enabled_snacks`, `inventory_default_amount_h`, `inventory_default_amount_food_h`, `inventory_default_amount_snacks_h`)
11. `feedings` (`batch_id`, `cat_name`, `cat_uid`, `manufacturer_id`, `food_id`, `manufacturer_name`, `food_name`, `rating`, `notes`, `timestamp`, `kind`, `created_by_name`, `portion_per_pet_h`, `inventory_requested_h`, `inventory_deducted_h`, `inventory_tracked`)
12. `vomits` (`cat_name`, `cat_uid`, `vomit_type`, `timestamp`, `notes`, `image_path`, `created_by_name`)
13. `findings` (`cat_name`, `cat_uid`, `kind`, `bristol`, `details`, `location`, `timestamp`, `notes`, `images`, `created_by_name`)
14. `med_logs` (`batch_id`, `cat_id`, `cat_name`, `med_id`, `med_name`, `dose`, `with_food`, `timestamp`, `notes`, `created_by_name`)
15. `health_values` (`cat_id`, `field_id`, `value`, `ts`, `note`, `created_by_name`)
16. `vaccinations` (`cat_id`, `vaccine_name`, `date_given`, `valid_until`, `no_expiry`, `planned_date`, `created_by_name`)
17. `treatments` (`cat_id`, `title`, `start_timestamp`, `end_timestamp`, `interval_hours`, `notes`, `is_active`, `created_by_name`)
18. `treatment_logs` (`treatment_id`, `timestamp`, `log_type`, `value_comment`, `created_by_name`)
19. `inventory_movements` (`food_id`, `manufacturer_name`, `food_name`, `kind`, `movement_type`, `delta_requested_h`, `delta_actual_h`, `stock_before_h`, `stock_after_h`, `feeding_batch_id`, `note`, `created_at`, `created_by_name`)

**Not synchronized (server-local):** `users`, `sessions`, `sync_ops`, `user_features`, `push_subs`, `push_treat`, `push_vac_sent`, `push_sent`.

## Deterministic Seed Identifiers

Built-in defaults use deterministic `uid`s so independent installations converge without duplicates:
- `vt:<key>` (vomit categories), `rl:<score>` (rating levels)
- `hf:<name>` (built-in health fields), `vac:<name>` (built-in vaccine types)
- `man:drink:Standard`, `man:seed:<name>`, and `food:<manufacturer-uid>:<name>` (default drink and seed food catalog)
- `set:<key>` (synchronized settings)

If a deterministic `uid` already exists, triggers fall back to generating a random `uid`.

## Wire Protocol

- `GET /api/sync/status` — Returns the server's `node` ID and current highest `cursor`.
- `POST /api/sync` — Payload `{node, cursor, changes[], limit}`:
  - Upsert item: `{tbl, uid, f: {field: [value, hlc]}}`
  - Delete tombstone: `{tbl, uid, d: hlc}`
  - Foreign-key columns (`refs`) are translated from local integer IDs to target `uid`s on send and resolved back on apply.
  - Timestamps more than 5 minutes in the future (`MAX_FUTURE_MS`) are clamped/re-stamped by the server.
  - Response: `{cursor, changes[], has_more, applied, ignored, pending}`. A node's own changes are excluded from the pull feed (`cursor = 0` pulls full state). Re-sending a batch is idempotent.
- **Immutable media endpoints:**
  - `POST /api/media/missing` (`{names[]}`) -> `{missing[]}`
  - `PUT /api/media/{name}` — Uploads raw validated image bytes (JPG, PNG, WebP, GIF, max 12 MB).
  - `GET /api/media/{name}` — Downloads image (supports Cookie, Bearer token, or `?k=<media_key>`).

## Conflict Resolution & Pending Queue

- **Field-level Last-Write-Wins (HLC):** HLC format is `<13-digit-epoch-ms>-<4-digit-counter>-<node-id>`. For each field independently, lexicographically greater HLC wins.
- **Delete vs. Edit:** A delete tombstone beats older field timestamps; a newer field edit resurrects the row with its full payload.
- **Unique Name Collisions:** For `cats`, `manufacturers`, and `foods`, concurrent creation of identical names is resolved deterministically by suffixing ` (2)` so neither record is silently lost.
- **Unresolved References:** If an incoming record references a parent `uid` not yet present locally, it is parked in `sync_pending` and retried automatically on subsequent sync runs.

## Tombstone Retention & Purge

Tombstones older than **90 days** are purged along with their `sync_log` entries:
- Server: runs on startup and at most once per day during sync.
- Client: runs after a successful sync, purging only tombstones already acknowledged by the server.
- *Trade-off:* A device remaining offline for > 90 days can re-introduce a record whose tombstone has already been purged.

## Tests

Verified by `tests/test_sync_core.py`, `tests/test_sync_purge.py`, `tests/test_sync_random.py` (3-node randomized convergence fuzzing), `tests/frontend/sync-test.js`, `tests/frontend/link-test.js`, `tests/frontend/merge-test.js`, and `tests/frontend/purge-test.js`.
