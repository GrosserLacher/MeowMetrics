# Sync Foundation (Server)

Quick reference for `app/sync.py`.

## Startup Migration
`migrate_sync()` runs after all other migrations and is idempotent:

1. Creates `sync_clock`, `sync_ctx`, `sync_log`, `sync_tomb`, and `sync_pending`.
2. Adds `uid` and `fts` columns to every synchronized table (plus `cat_uid` on `feedings`, `vomits`, and `findings`).
3. Assigns `uid`s and baseline timestamps to existing rows and records them in the sync log without deleting or rewriting existing data.
4. Recreates triggers (3 per table) so every write — including writes from the PWA — is captured automatically.

Existing integer primary keys remain unchanged, allowing older container images to continue running against a migrated database.

## Deterministic Seed Identifiers
Seed data and built-in defaults receive deterministic `uid`s so they do not duplicate across synced devices:
`vt:<key>` (vomiting categories), `rl:<score>` (rating levels), `hf:<name>` and `vac:<name>` (built-in health fields and vaccine types), `man:drink:Standard`, `man:seed:<name>`, and `food:<manufacturer-uid>:<name>` (default manufacturers and default drink), and `set:default_drink`. If a deterministic `uid` is already taken, a random `uid` is generated instead.

## Protocol
`POST /api/sync` with `{node, cursor, changes, limit}`. Each change is either `{tbl, uid, f: {field: [value, HLC]}}` (upsert) or `{tbl, uid, d: HLC}` (delete tombstone).
Foreign-key references (such as `cat_id`) are transmitted as target `uid`s. The response returns changes from other nodes since `cursor` (`cursor = 0` performs a full pull), the new `cursor`, `has_more`, and `applied` / `ignored` / `pending` counts.
A node's own changes are never echoed back, and re-sending the same batch is idempotent.

Photos: `POST /api/media/missing`, `PUT /api/media/{name}` (immutable), and `GET /api/media/{name}`.

## App Authentication
`POST /api/login` with `{"username", "password", "token": true}` returns a session `token` in addition to setting the cookie. Subsequent requests authenticate via `Authorization: Bearer <token>`.
Set `CORS_ORIGINS=https://localhost` (comma-separated) to enable CORS for the bundled Android app (disabled by default).

## Conflict Resolution Rules
Per field, the newer Hybrid Logical Clock (HLC) timestamp wins. A delete wins over older edits, while a newer edit resurrects a deleted row with its full state. Name collisions (pets, manufacturers, varieties) remain visible by appending `Name (2)`. If a referenced target does not exist yet, the change is deferred in `sync_pending` and retried during the next sync pass.

## Cleanup / Tombstone Purge
Tombstones older than 90 days are purged together with their log entries (on the server at startup and at most once per day during sync; in the local Android app after a successful sync, and only for tombstones already pushed). A device that stays offline for more than 90 days may therefore reintroduce an already-purged record when it reconnects.

## Tests
```bash
pip install -r requirements.txt -r requirements-dev.txt
python -m pytest -q
```
The test suite verifies idempotent migrations, SQLite triggers, conflict resolution rules, 3-node randomized convergence fuzzing, tombstone purging, and HTTP sync/media endpoints.
