/* GENERIERT von tools/gen-local-schema.py – nicht von Hand ändern.
   Neu erzeugen: python tools/gen-local-schema.py */
window.LOCAL_SCHEMA = {
 "ddl": [
  "CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, uid TEXT, fts TEXT)",
  "CREATE TABLE cats (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, species TEXT DEFAULT 'cat', sort INTEGER DEFAULT 0, birthday TEXT, breed TEXT DEFAULT '', color TEXT DEFAULT '', chip_number TEXT DEFAULT '', chip_location TEXT DEFAULT '', markings TEXT DEFAULT '', allergies TEXT DEFAULT '', conditions TEXT DEFAULT '', permanent_meds TEXT DEFAULT '', attending_doctor TEXT DEFAULT '', sitter_notes TEXT DEFAULT '', sitter_feeding TEXT DEFAULT '', sitter_meds TEXT DEFAULT '', gender_fixed TEXT DEFAULT '', chip_date TEXT DEFAULT '', lifestyle TEXT DEFAULT '', photo TEXT DEFAULT '', hero_art TEXT DEFAULT '', activity_level TEXT DEFAULT '', target_weight_kg REAL, vet_clinic_id INTEGER, uid TEXT, fts TEXT)",
  "CREATE TABLE manufacturers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT DEFAULT 'food', default_amount_h INTEGER, uid TEXT, fts TEXT, UNIQUE (name, kind))",
  "CREATE TABLE foods ( id INTEGER PRIMARY KEY AUTOINCREMENT, manufacturer_id INTEGER NOT NULL, name TEXT NOT NULL, stock_h INTEGER NOT NULL DEFAULT 0, min_stock_h INTEGER, default_amount_h INTEGER, inventory_updated_at TEXT, barcode TEXT DEFAULT '', consistency TEXT DEFAULT '', pack_size_g REAL, kcal_per_100g REAL, protein_pct REAL, fat_pct REAL, fiber_pct REAL, ash_pct REAL, moisture_pct REAL, price_eur REAL, uid TEXT, fts TEXT, FOREIGN KEY (manufacturer_id) REFERENCES manufacturers (id) ON DELETE CASCADE, UNIQUE(manufacturer_id, name) )",
  "CREATE TABLE feedings ( id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id TEXT, cat_name TEXT NOT NULL, manufacturer_id INTEGER, food_id INTEGER, manufacturer_name TEXT NOT NULL, food_name TEXT NOT NULL, rating INTEGER NOT NULL, notes TEXT, timestamp TEXT NOT NULL , kind TEXT DEFAULT 'food', portion_per_pet_h INTEGER, inventory_requested_h INTEGER NOT NULL DEFAULT 0, inventory_deducted_h INTEGER NOT NULL DEFAULT 0, inventory_tracked INTEGER NOT NULL DEFAULT 0, created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT, cat_uid TEXT)",
  "CREATE TABLE vomits ( id INTEGER PRIMARY KEY AUTOINCREMENT, cat_name TEXT NOT NULL, vomit_type TEXT DEFAULT 'food', timestamp TEXT NOT NULL, notes TEXT, image_path TEXT , volume TEXT, consistency TEXT, has_hair INTEGER DEFAULT 0, has_food_pieces INTEGER DEFAULT 0, has_blood INTEGER DEFAULT 0, has_foreign_body INTEGER DEFAULT 0, created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT, cat_uid TEXT)",
  "CREATE TABLE vomit_types ( key TEXT PRIMARY KEY, label TEXT NOT NULL, emoji TEXT DEFAULT '', relevant INTEGER DEFAULT 1, hidden INTEGER DEFAULT 0, sort INTEGER DEFAULT 0 , uid TEXT, fts TEXT)",
  "CREATE TABLE rating_levels ( score INTEGER PRIMARY KEY, label TEXT NOT NULL, emoji TEXT DEFAULT '' , uid TEXT, fts TEXT)",
  "CREATE TABLE health_fields ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, unit TEXT DEFAULT '', builtin INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, sort INTEGER DEFAULT 0, uid TEXT, fts TEXT)",
  "CREATE TABLE health_values ( id INTEGER PRIMARY KEY AUTOINCREMENT, cat_id INTEGER NOT NULL, field_id INTEGER NOT NULL, value REAL NOT NULL, ts TEXT NOT NULL, note TEXT DEFAULT '', created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT)",
  "CREATE TABLE vaccinations ( id INTEGER PRIMARY KEY AUTOINCREMENT, cat_id INTEGER NOT NULL, vaccine_name TEXT NOT NULL, date_given TEXT, valid_until TEXT, no_expiry INTEGER DEFAULT 0, planned_date TEXT, created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT)",
  "CREATE TABLE treatments ( id INTEGER PRIMARY KEY AUTOINCREMENT, cat_id INTEGER NOT NULL, title TEXT NOT NULL, start_timestamp TEXT NOT NULL, end_timestamp TEXT, interval_hours INTEGER, notes TEXT DEFAULT '', is_active INTEGER DEFAULT 1, created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT)",
  "CREATE TABLE treatment_logs ( id INTEGER PRIMARY KEY AUTOINCREMENT, treatment_id INTEGER NOT NULL, timestamp TEXT NOT NULL, log_type TEXT NOT NULL, value_comment TEXT DEFAULT '', created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT)",
  "CREATE TABLE vaccine_types ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, builtin INTEGER DEFAULT 0, hidden INTEGER DEFAULT 0, sort INTEGER DEFAULT 0, uid TEXT, fts TEXT)",
  "CREATE TABLE meds ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, dose TEXT DEFAULT '', hidden INTEGER DEFAULT 0, sort INTEGER DEFAULT 0, unit TEXT, uid TEXT, fts TEXT)",
  "CREATE TABLE med_logs ( id INTEGER PRIMARY KEY AUTOINCREMENT, batch_id TEXT NOT NULL, cat_id INTEGER, cat_name TEXT NOT NULL, med_id INTEGER, med_name TEXT NOT NULL, dose TEXT DEFAULT '', with_food INTEGER DEFAULT 0, timestamp TEXT NOT NULL, notes TEXT DEFAULT '', created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT)",
  "CREATE TABLE findings ( id INTEGER PRIMARY KEY AUTOINCREMENT, cat_name TEXT NOT NULL, kind TEXT NOT NULL, bristol INTEGER, details TEXT DEFAULT '', location TEXT DEFAULT '', timestamp TEXT NOT NULL, notes TEXT DEFAULT '', images TEXT DEFAULT '[]', created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT, cat_uid TEXT)",
  "CREATE TABLE context_events ( id INTEGER PRIMARY KEY AUTOINCREMENT, animal_id INTEGER, event_type TEXT NOT NULL, title TEXT NOT NULL, notes TEXT DEFAULT '', timestamp TEXT NOT NULL, created_at TEXT NOT NULL, is_all_day INTEGER DEFAULT 0, sync_to_calendar INTEGER DEFAULT 0, duration_minutes INTEGER , created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT)",
  "CREATE TABLE vet_clinics ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, address TEXT DEFAULT '', phone TEXT DEFAULT '', email TEXT DEFAULT '', is_emergency INTEGER DEFAULT 0, uid TEXT, fts TEXT)",
  "CREATE TABLE user_features ( user_id INTEGER PRIMARY KEY, features TEXT DEFAULT '{}', setup_done INTEGER DEFAULT 0)",
  "CREATE TABLE inventory_movements ( id INTEGER PRIMARY KEY AUTOINCREMENT, food_id INTEGER, manufacturer_name TEXT NOT NULL DEFAULT '', food_name TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'food', movement_type TEXT NOT NULL, delta_requested_h INTEGER NOT NULL DEFAULT 0, delta_actual_h INTEGER NOT NULL DEFAULT 0, stock_before_h INTEGER NOT NULL DEFAULT 0, stock_after_h INTEGER NOT NULL DEFAULT 0, feeding_batch_id TEXT, note TEXT DEFAULT '', created_at TEXT NOT NULL, created_by INTEGER, created_by_name TEXT , uid TEXT, fts TEXT)",
  "CREATE TABLE food_recipes ( id INTEGER PRIMARY KEY AUTOINCREMENT, food_id INTEGER NOT NULL, changed_date TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by INTEGER, created_by_name TEXT, uid TEXT, fts TEXT, FOREIGN KEY (food_id) REFERENCES foods(id) ON DELETE CASCADE )",
  "CREATE TABLE sitter_profile ( id INTEGER PRIMARY KEY CHECK (id = 1), owner_name TEXT DEFAULT '', owner_phone TEXT DEFAULT '', backup_name TEXT DEFAULT '', backup_phone TEXT DEFAULT '', backup_note TEXT DEFAULT '', emergency_clinic_name TEXT DEFAULT '', emergency_clinic_phone TEXT DEFAULT '', emergency_clinic_address TEXT DEFAULT '', loc_food TEXT DEFAULT '', loc_water TEXT DEFAULT '', loc_litter TEXT DEFAULT '', litter_interval TEXT DEFAULT '', loc_carrier TEXT DEFAULT '', loc_trash TEXT DEFAULT '', house_notes TEXT DEFAULT '', default_tasks TEXT DEFAULT '[]', auto_delete_days INTEGER DEFAULT 30, sync_to_diary INTEGER DEFAULT 0, push_on_activity INTEGER DEFAULT 1 , uid TEXT, fts TEXT)",
  "CREATE TABLE sync_clock (last_ms INTEGER NOT NULL, counter INTEGER NOT NULL, node TEXT NOT NULL)",
  "CREATE TABLE sync_ctx (active INTEGER NOT NULL)",
  "CREATE TABLE sync_log (seq INTEGER PRIMARY KEY AUTOINCREMENT, tbl TEXT NOT NULL, uid TEXT NOT NULL, node TEXT NOT NULL)",
  "CREATE TABLE sync_tomb (tbl TEXT NOT NULL, uid TEXT NOT NULL, hlc TEXT NOT NULL, PRIMARY KEY (tbl, uid))",
  "CREATE TABLE sync_pending (tbl TEXT NOT NULL, uid TEXT NOT NULL, payload TEXT NOT NULL, created REAL, PRIMARY KEY (tbl, uid))",
  "CREATE INDEX ix_feedings_ts ON feedings (timestamp)",
  "CREATE INDEX ix_feedings_cat_ts ON feedings (cat_name, timestamp)",
  "CREATE INDEX ix_feedings_batch ON feedings (batch_id)",
  "CREATE INDEX ix_vomits_ts ON vomits (timestamp)",
  "CREATE INDEX ix_health_values ON health_values (cat_id, field_id, ts)",
  "CREATE INDEX ix_vacc_cat ON vaccinations (cat_id)",
  "CREATE INDEX ix_treat_cat ON treatments (cat_id, is_active)",
  "CREATE INDEX ix_treat_logs ON treatment_logs (treatment_id, timestamp)",
  "CREATE INDEX ix_med_logs_ts ON med_logs (timestamp)",
  "CREATE INDEX ix_med_logs_batch ON med_logs (batch_id)",
  "CREATE INDEX ix_findings_ts ON findings (timestamp)",
  "CREATE INDEX ix_context_events_ts ON context_events (timestamp)",
  "CREATE INDEX ix_context_events_animal ON context_events (animal_id, timestamp)",
  "CREATE INDEX ix_inv_mov_food ON inventory_movements (food_id, created_at DESC)",
  "CREATE INDEX ix_inv_mov_batch ON inventory_movements (feeding_batch_id)",
  "CREATE INDEX ix_foods_barcode ON foods(barcode)",
  "CREATE INDEX ix_food_recipes_food ON food_recipes(food_id, changed_date DESC)",
  "CREATE INDEX ix_sync_log_key ON sync_log (tbl, uid)",
  "CREATE UNIQUE INDEX ux_vet_clinics_uid ON vet_clinics (uid)",
  "CREATE UNIQUE INDEX ux_cats_uid ON cats (uid)",
  "CREATE UNIQUE INDEX ux_manufacturers_uid ON manufacturers (uid)",
  "CREATE UNIQUE INDEX ux_foods_uid ON foods (uid)",
  "CREATE UNIQUE INDEX ux_food_recipes_uid ON food_recipes (uid)",
  "CREATE UNIQUE INDEX ux_sitter_profile_uid ON sitter_profile (uid)",
  "CREATE UNIQUE INDEX ux_meds_uid ON meds (uid)",
  "CREATE UNIQUE INDEX ux_vomit_types_uid ON vomit_types (uid)",
  "CREATE UNIQUE INDEX ux_rating_levels_uid ON rating_levels (uid)",
  "CREATE UNIQUE INDEX ux_health_fields_uid ON health_fields (uid)",
  "CREATE UNIQUE INDEX ux_vaccine_types_uid ON vaccine_types (uid)",
  "CREATE UNIQUE INDEX ux_settings_uid ON settings (uid)",
  "CREATE UNIQUE INDEX ux_feedings_uid ON feedings (uid)",
  "CREATE UNIQUE INDEX ux_vomits_uid ON vomits (uid)",
  "CREATE UNIQUE INDEX ux_findings_uid ON findings (uid)",
  "CREATE UNIQUE INDEX ux_med_logs_uid ON med_logs (uid)",
  "CREATE UNIQUE INDEX ux_health_values_uid ON health_values (uid)",
  "CREATE UNIQUE INDEX ux_vaccinations_uid ON vaccinations (uid)",
  "CREATE UNIQUE INDEX ux_treatments_uid ON treatments (uid)",
  "CREATE UNIQUE INDEX ux_treatment_logs_uid ON treatment_logs (uid)",
  "CREATE UNIQUE INDEX ux_context_events_uid ON context_events (uid)",
  "CREATE UNIQUE INDEX ux_inventory_movements_uid ON inventory_movements (uid)",
  "CREATE TRIGGER sync_vet_clinics_ai AFTER INSERT ON vet_clinics\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vet_clinics SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'address', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'phone', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'email', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'is_emergency', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'vet_clinics' AND uid = (SELECT uid FROM vet_clinics WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'vet_clinics', uid, (SELECT node FROM sync_clock) FROM vet_clinics WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_vet_clinics_au AFTER UPDATE OF name, address, phone, email, is_emergency ON vet_clinics\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.name IS NOT NEW.name OR OLD.address IS NOT NEW.address OR OLD.phone IS NOT NEW.phone OR OLD.email IS NOT NEW.email OR OLD.is_emergency IS NOT NEW.is_emergency) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vet_clinics SET fts = json_set(COALESCE(fts, '{}'), '$.name', CASE WHEN OLD.name IS NOT NEW.name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.name') END, '$.address', CASE WHEN OLD.address IS NOT NEW.address THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.address') END, '$.phone', CASE WHEN OLD.phone IS NOT NEW.phone THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.phone') END, '$.email', CASE WHEN OLD.email IS NOT NEW.email THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.email') END, '$.is_emergency', CASE WHEN OLD.is_emergency IS NOT NEW.is_emergency THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.is_emergency') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vet_clinics', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vet_clinics_ad AFTER DELETE ON vet_clinics\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('vet_clinics', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vet_clinics', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_cats_ai AFTER INSERT ON cats\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE cats SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'species', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sort', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'birthday', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'breed', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'gender_fixed', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'color', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'chip_number', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'chip_date', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'chip_location', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'markings', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'allergies', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'conditions', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'permanent_meds', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'attending_doctor', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'lifestyle', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'photo', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'hero_art', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'target_weight_kg', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'activity_level', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sitter_notes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sitter_feeding', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sitter_meds', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'vet_clinic_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'cats' AND uid = (SELECT uid FROM cats WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'cats', uid, (SELECT node FROM sync_clock) FROM cats WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_cats_au AFTER UPDATE OF name, species, sort, birthday, breed, gender_fixed, color, chip_number, chip_date, chip_location, markings, allergies, conditions, permanent_meds, attending_doctor, lifestyle, photo, hero_art, target_weight_kg, activity_level, sitter_notes, sitter_feeding, sitter_meds, vet_clinic_id ON cats\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.name IS NOT NEW.name OR OLD.species IS NOT NEW.species OR OLD.sort IS NOT NEW.sort OR OLD.birthday IS NOT NEW.birthday OR OLD.breed IS NOT NEW.breed OR OLD.gender_fixed IS NOT NEW.gender_fixed OR OLD.color IS NOT NEW.color OR OLD.chip_number IS NOT NEW.chip_number OR OLD.chip_date IS NOT NEW.chip_date OR OLD.chip_location IS NOT NEW.chip_location OR OLD.markings IS NOT NEW.markings OR OLD.allergies IS NOT NEW.allergies OR OLD.conditions IS NOT NEW.conditions OR OLD.permanent_meds IS NOT NEW.permanent_meds OR OLD.attending_doctor IS NOT NEW.attending_doctor OR OLD.lifestyle IS NOT NEW.lifestyle OR OLD.photo IS NOT NEW.photo OR OLD.hero_art IS NOT NEW.hero_art OR OLD.target_weight_kg IS NOT NEW.target_weight_kg OR OLD.activity_level IS NOT NEW.activity_level OR OLD.sitter_notes IS NOT NEW.sitter_notes OR OLD.sitter_feeding IS NOT NEW.sitter_feeding OR OLD.sitter_meds IS NOT NEW.sitter_meds OR OLD.vet_clinic_id IS NOT NEW.vet_clinic_id) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE cats SET fts = json_set(COALESCE(fts, '{}'), '$.name', CASE WHEN OLD.name IS NOT NEW.name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.name') END, '$.species', CASE WHEN OLD.species IS NOT NEW.species THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.species') END, '$.sort', CASE WHEN OLD.sort IS NOT NEW.sort THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sort') END, '$.birthday', CASE WHEN OLD.birthday IS NOT NEW.birthday THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.birthday') END, '$.breed', CASE WHEN OLD.breed IS NOT NEW.breed THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.breed') END, '$.gender_fixed', CASE WHEN OLD.gender_fixed IS NOT NEW.gender_fixed THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.gender_fixed') END, '$.color', CASE WHEN OLD.color IS NOT NEW.color THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.color') END, '$.chip_number', CASE WHEN OLD.chip_number IS NOT NEW.chip_number THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.chip_number') END, '$.chip_date', CASE WHEN OLD.chip_date IS NOT NEW.chip_date THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.chip_date') END, '$.chip_location', CASE WHEN OLD.chip_location IS NOT NEW.chip_location THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.chip_location') END, '$.markings', CASE WHEN OLD.markings IS NOT NEW.markings THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.markings') END, '$.allergies', CASE WHEN OLD.allergies IS NOT NEW.allergies THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.allergies') END, '$.conditions', CASE WHEN OLD.conditions IS NOT NEW.conditions THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.conditions') END, '$.permanent_meds', CASE WHEN OLD.permanent_meds IS NOT NEW.permanent_meds THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.permanent_meds') END, '$.attending_doctor', CASE WHEN OLD.attending_doctor IS NOT NEW.attending_doctor THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.attending_doctor') END, '$.lifestyle', CASE WHEN OLD.lifestyle IS NOT NEW.lifestyle THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.lifestyle') END, '$.photo', CASE WHEN OLD.photo IS NOT NEW.photo THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.photo') END, '$.hero_art', CASE WHEN OLD.hero_art IS NOT NEW.hero_art THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.hero_art') END, '$.target_weight_kg', CASE WHEN OLD.target_weight_kg IS NOT NEW.target_weight_kg THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.target_weight_kg') END, '$.activity_level', CASE WHEN OLD.activity_level IS NOT NEW.activity_level THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.activity_level') END, '$.sitter_notes', CASE WHEN OLD.sitter_notes IS NOT NEW.sitter_notes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sitter_notes') END, '$.sitter_feeding', CASE WHEN OLD.sitter_feeding IS NOT NEW.sitter_feeding THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sitter_feeding') END, '$.sitter_meds', CASE WHEN OLD.sitter_meds IS NOT NEW.sitter_meds THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sitter_meds') END, '$.vet_clinic_id', CASE WHEN OLD.vet_clinic_id IS NOT NEW.vet_clinic_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.vet_clinic_id') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('cats', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_cats_ad AFTER DELETE ON cats\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('cats', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('cats', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_manufacturers_ai AFTER INSERT ON manufacturers\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE manufacturers SET uid = COALESCE(NULLIF(uid, ''), (SELECT x FROM (SELECT CASE WHEN NEW.name = 'Standard' AND NEW.kind = 'drink' THEN 'man:drink:Standard' WHEN NEW.kind = 'food' AND NEW.name IN ('MAC''s', 'Mjamjam', 'Catz Finefood', 'Animonda Carny') THEN 'man:seed:' || NEW.name END AS x) WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM manufacturers WHERE uid = x)), lower(hex(randomblob(16)))),\n                         fts = json_object('name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'kind', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'default_amount_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'manufacturers' AND uid = (SELECT uid FROM manufacturers WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'manufacturers', uid, (SELECT node FROM sync_clock) FROM manufacturers WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_manufacturers_au AFTER UPDATE OF name, kind, default_amount_h ON manufacturers\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.name IS NOT NEW.name OR OLD.kind IS NOT NEW.kind OR OLD.default_amount_h IS NOT NEW.default_amount_h) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE manufacturers SET fts = json_set(COALESCE(fts, '{}'), '$.name', CASE WHEN OLD.name IS NOT NEW.name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.name') END, '$.kind', CASE WHEN OLD.kind IS NOT NEW.kind THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.kind') END, '$.default_amount_h', CASE WHEN OLD.default_amount_h IS NOT NEW.default_amount_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.default_amount_h') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('manufacturers', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_manufacturers_ad AFTER DELETE ON manufacturers\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('manufacturers', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('manufacturers', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_foods_ai AFTER INSERT ON foods\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE foods SET uid = COALESCE(NULLIF(uid, ''), (SELECT x FROM (SELECT CASE WHEN (SELECT uid FROM manufacturers WHERE id = NEW.manufacturer_id) LIKE 'man:%' THEN 'food:' || (SELECT uid FROM manufacturers WHERE id = NEW.manufacturer_id) || ':' || NEW.name END AS x) WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM foods WHERE uid = x)), lower(hex(randomblob(16)))),\n                         fts = json_object('manufacturer_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'stock_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'min_stock_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'default_amount_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'inventory_updated_at', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'barcode', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'consistency', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'pack_size_g', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'kcal_per_100g', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'protein_pct', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'fat_pct', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'fiber_pct', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'ash_pct', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'moisture_pct', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'price_eur', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'foods' AND uid = (SELECT uid FROM foods WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'foods', uid, (SELECT node FROM sync_clock) FROM foods WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_foods_au AFTER UPDATE OF manufacturer_id, name, stock_h, min_stock_h, default_amount_h, inventory_updated_at, barcode, consistency, pack_size_g, kcal_per_100g, protein_pct, fat_pct, fiber_pct, ash_pct, moisture_pct, price_eur ON foods\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.manufacturer_id IS NOT NEW.manufacturer_id OR OLD.name IS NOT NEW.name OR OLD.stock_h IS NOT NEW.stock_h OR OLD.min_stock_h IS NOT NEW.min_stock_h OR OLD.default_amount_h IS NOT NEW.default_amount_h OR OLD.inventory_updated_at IS NOT NEW.inventory_updated_at OR OLD.barcode IS NOT NEW.barcode OR OLD.consistency IS NOT NEW.consistency OR OLD.pack_size_g IS NOT NEW.pack_size_g OR OLD.kcal_per_100g IS NOT NEW.kcal_per_100g OR OLD.protein_pct IS NOT NEW.protein_pct OR OLD.fat_pct IS NOT NEW.fat_pct OR OLD.fiber_pct IS NOT NEW.fiber_pct OR OLD.ash_pct IS NOT NEW.ash_pct OR OLD.moisture_pct IS NOT NEW.moisture_pct OR OLD.price_eur IS NOT NEW.price_eur) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE foods SET fts = json_set(COALESCE(fts, '{}'), '$.manufacturer_id', CASE WHEN OLD.manufacturer_id IS NOT NEW.manufacturer_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.manufacturer_id') END, '$.name', CASE WHEN OLD.name IS NOT NEW.name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.name') END, '$.stock_h', CASE WHEN OLD.stock_h IS NOT NEW.stock_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.stock_h') END, '$.min_stock_h', CASE WHEN OLD.min_stock_h IS NOT NEW.min_stock_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.min_stock_h') END, '$.default_amount_h', CASE WHEN OLD.default_amount_h IS NOT NEW.default_amount_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.default_amount_h') END, '$.inventory_updated_at', CASE WHEN OLD.inventory_updated_at IS NOT NEW.inventory_updated_at THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.inventory_updated_at') END, '$.barcode', CASE WHEN OLD.barcode IS NOT NEW.barcode THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.barcode') END, '$.consistency', CASE WHEN OLD.consistency IS NOT NEW.consistency THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.consistency') END, '$.pack_size_g', CASE WHEN OLD.pack_size_g IS NOT NEW.pack_size_g THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.pack_size_g') END, '$.kcal_per_100g', CASE WHEN OLD.kcal_per_100g IS NOT NEW.kcal_per_100g THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.kcal_per_100g') END, '$.protein_pct', CASE WHEN OLD.protein_pct IS NOT NEW.protein_pct THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.protein_pct') END, '$.fat_pct', CASE WHEN OLD.fat_pct IS NOT NEW.fat_pct THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.fat_pct') END, '$.fiber_pct', CASE WHEN OLD.fiber_pct IS NOT NEW.fiber_pct THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.fiber_pct') END, '$.ash_pct', CASE WHEN OLD.ash_pct IS NOT NEW.ash_pct THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.ash_pct') END, '$.moisture_pct', CASE WHEN OLD.moisture_pct IS NOT NEW.moisture_pct THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.moisture_pct') END, '$.price_eur', CASE WHEN OLD.price_eur IS NOT NEW.price_eur THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.price_eur') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('foods', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_foods_ad AFTER DELETE ON foods\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('foods', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('foods', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_food_recipes_ai AFTER INSERT ON food_recipes\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE food_recipes SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('food_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'changed_date', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'note', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_at', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'food_recipes' AND uid = (SELECT uid FROM food_recipes WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'food_recipes', uid, (SELECT node FROM sync_clock) FROM food_recipes WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_food_recipes_au AFTER UPDATE OF food_id, changed_date, note, created_at, created_by_name ON food_recipes\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.food_id IS NOT NEW.food_id OR OLD.changed_date IS NOT NEW.changed_date OR OLD.note IS NOT NEW.note OR OLD.created_at IS NOT NEW.created_at OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE food_recipes SET fts = json_set(COALESCE(fts, '{}'), '$.food_id', CASE WHEN OLD.food_id IS NOT NEW.food_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.food_id') END, '$.changed_date', CASE WHEN OLD.changed_date IS NOT NEW.changed_date THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.changed_date') END, '$.note', CASE WHEN OLD.note IS NOT NEW.note THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.note') END, '$.created_at', CASE WHEN OLD.created_at IS NOT NEW.created_at THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_at') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('food_recipes', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_food_recipes_ad AFTER DELETE ON food_recipes\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('food_recipes', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('food_recipes', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_sitter_profile_ai AFTER INSERT ON sitter_profile\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE sitter_profile SET uid = COALESCE(NULLIF(uid, ''), (SELECT x FROM (SELECT 'sitter:profile' AS x) WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM sitter_profile WHERE uid = x)), lower(hex(randomblob(16)))),\n                         fts = json_object('owner_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'owner_phone', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'backup_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'backup_phone', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'backup_note', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'emergency_clinic_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'emergency_clinic_phone', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'emergency_clinic_address', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'loc_food', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'loc_water', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'loc_litter', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'litter_interval', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'loc_carrier', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'loc_trash', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'house_notes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'default_tasks', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'auto_delete_days', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sync_to_diary', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'push_on_activity', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'sitter_profile' AND uid = (SELECT uid FROM sitter_profile WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'sitter_profile', uid, (SELECT node FROM sync_clock) FROM sitter_profile WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_sitter_profile_au AFTER UPDATE OF owner_name, owner_phone, backup_name, backup_phone, backup_note, emergency_clinic_name, emergency_clinic_phone, emergency_clinic_address, loc_food, loc_water, loc_litter, litter_interval, loc_carrier, loc_trash, house_notes, default_tasks, auto_delete_days, sync_to_diary, push_on_activity ON sitter_profile\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.owner_name IS NOT NEW.owner_name OR OLD.owner_phone IS NOT NEW.owner_phone OR OLD.backup_name IS NOT NEW.backup_name OR OLD.backup_phone IS NOT NEW.backup_phone OR OLD.backup_note IS NOT NEW.backup_note OR OLD.emergency_clinic_name IS NOT NEW.emergency_clinic_name OR OLD.emergency_clinic_phone IS NOT NEW.emergency_clinic_phone OR OLD.emergency_clinic_address IS NOT NEW.emergency_clinic_address OR OLD.loc_food IS NOT NEW.loc_food OR OLD.loc_water IS NOT NEW.loc_water OR OLD.loc_litter IS NOT NEW.loc_litter OR OLD.litter_interval IS NOT NEW.litter_interval OR OLD.loc_carrier IS NOT NEW.loc_carrier OR OLD.loc_trash IS NOT NEW.loc_trash OR OLD.house_notes IS NOT NEW.house_notes OR OLD.default_tasks IS NOT NEW.default_tasks OR OLD.auto_delete_days IS NOT NEW.auto_delete_days OR OLD.sync_to_diary IS NOT NEW.sync_to_diary OR OLD.push_on_activity IS NOT NEW.push_on_activity) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE sitter_profile SET fts = json_set(COALESCE(fts, '{}'), '$.owner_name', CASE WHEN OLD.owner_name IS NOT NEW.owner_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.owner_name') END, '$.owner_phone', CASE WHEN OLD.owner_phone IS NOT NEW.owner_phone THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.owner_phone') END, '$.backup_name', CASE WHEN OLD.backup_name IS NOT NEW.backup_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.backup_name') END, '$.backup_phone', CASE WHEN OLD.backup_phone IS NOT NEW.backup_phone THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.backup_phone') END, '$.backup_note', CASE WHEN OLD.backup_note IS NOT NEW.backup_note THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.backup_note') END, '$.emergency_clinic_name', CASE WHEN OLD.emergency_clinic_name IS NOT NEW.emergency_clinic_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.emergency_clinic_name') END, '$.emergency_clinic_phone', CASE WHEN OLD.emergency_clinic_phone IS NOT NEW.emergency_clinic_phone THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.emergency_clinic_phone') END, '$.emergency_clinic_address', CASE WHEN OLD.emergency_clinic_address IS NOT NEW.emergency_clinic_address THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.emergency_clinic_address') END, '$.loc_food', CASE WHEN OLD.loc_food IS NOT NEW.loc_food THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.loc_food') END, '$.loc_water', CASE WHEN OLD.loc_water IS NOT NEW.loc_water THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.loc_water') END, '$.loc_litter', CASE WHEN OLD.loc_litter IS NOT NEW.loc_litter THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.loc_litter') END, '$.litter_interval', CASE WHEN OLD.litter_interval IS NOT NEW.litter_interval THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.litter_interval') END, '$.loc_carrier', CASE WHEN OLD.loc_carrier IS NOT NEW.loc_carrier THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.loc_carrier') END, '$.loc_trash', CASE WHEN OLD.loc_trash IS NOT NEW.loc_trash THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.loc_trash') END, '$.house_notes', CASE WHEN OLD.house_notes IS NOT NEW.house_notes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.house_notes') END, '$.default_tasks', CASE WHEN OLD.default_tasks IS NOT NEW.default_tasks THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.default_tasks') END, '$.auto_delete_days', CASE WHEN OLD.auto_delete_days IS NOT NEW.auto_delete_days THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.auto_delete_days') END, '$.sync_to_diary', CASE WHEN OLD.sync_to_diary IS NOT NEW.sync_to_diary THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sync_to_diary') END, '$.push_on_activity', CASE WHEN OLD.push_on_activity IS NOT NEW.push_on_activity THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.push_on_activity') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('sitter_profile', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_sitter_profile_ad AFTER DELETE ON sitter_profile\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('sitter_profile', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('sitter_profile', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_meds_ai AFTER INSERT ON meds\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE meds SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'dose', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'unit', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'hidden', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sort', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'meds' AND uid = (SELECT uid FROM meds WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'meds', uid, (SELECT node FROM sync_clock) FROM meds WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_meds_au AFTER UPDATE OF name, dose, unit, hidden, sort ON meds\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.name IS NOT NEW.name OR OLD.dose IS NOT NEW.dose OR OLD.unit IS NOT NEW.unit OR OLD.hidden IS NOT NEW.hidden OR OLD.sort IS NOT NEW.sort) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE meds SET fts = json_set(COALESCE(fts, '{}'), '$.name', CASE WHEN OLD.name IS NOT NEW.name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.name') END, '$.dose', CASE WHEN OLD.dose IS NOT NEW.dose THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.dose') END, '$.unit', CASE WHEN OLD.unit IS NOT NEW.unit THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.unit') END, '$.hidden', CASE WHEN OLD.hidden IS NOT NEW.hidden THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.hidden') END, '$.sort', CASE WHEN OLD.sort IS NOT NEW.sort THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sort') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('meds', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_meds_ad AFTER DELETE ON meds\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('meds', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('meds', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vomit_types_ai AFTER INSERT ON vomit_types\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vomit_types SET uid = COALESCE(NULLIF(uid, ''), (SELECT x FROM (SELECT 'vt:' || NEW.key AS x) WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vomit_types WHERE uid = x)), lower(hex(randomblob(16)))),\n                         fts = json_object('key', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'label', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'emoji', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'relevant', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'hidden', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sort', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'vomit_types' AND uid = (SELECT uid FROM vomit_types WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'vomit_types', uid, (SELECT node FROM sync_clock) FROM vomit_types WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_vomit_types_au AFTER UPDATE OF key, label, emoji, relevant, hidden, sort ON vomit_types\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.key IS NOT NEW.key OR OLD.label IS NOT NEW.label OR OLD.emoji IS NOT NEW.emoji OR OLD.relevant IS NOT NEW.relevant OR OLD.hidden IS NOT NEW.hidden OR OLD.sort IS NOT NEW.sort) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vomit_types SET fts = json_set(COALESCE(fts, '{}'), '$.key', CASE WHEN OLD.key IS NOT NEW.key THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.key') END, '$.label', CASE WHEN OLD.label IS NOT NEW.label THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.label') END, '$.emoji', CASE WHEN OLD.emoji IS NOT NEW.emoji THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.emoji') END, '$.relevant', CASE WHEN OLD.relevant IS NOT NEW.relevant THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.relevant') END, '$.hidden', CASE WHEN OLD.hidden IS NOT NEW.hidden THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.hidden') END, '$.sort', CASE WHEN OLD.sort IS NOT NEW.sort THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sort') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vomit_types', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vomit_types_ad AFTER DELETE ON vomit_types\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('vomit_types', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vomit_types', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_rating_levels_ai AFTER INSERT ON rating_levels\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE rating_levels SET uid = COALESCE(NULLIF(uid, ''), (SELECT x FROM (SELECT 'rl:' || NEW.score AS x) WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM rating_levels WHERE uid = x)), lower(hex(randomblob(16)))),\n                         fts = json_object('score', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'label', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'emoji', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'rating_levels' AND uid = (SELECT uid FROM rating_levels WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'rating_levels', uid, (SELECT node FROM sync_clock) FROM rating_levels WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_rating_levels_au AFTER UPDATE OF score, label, emoji ON rating_levels\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.score IS NOT NEW.score OR OLD.label IS NOT NEW.label OR OLD.emoji IS NOT NEW.emoji) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE rating_levels SET fts = json_set(COALESCE(fts, '{}'), '$.score', CASE WHEN OLD.score IS NOT NEW.score THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.score') END, '$.label', CASE WHEN OLD.label IS NOT NEW.label THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.label') END, '$.emoji', CASE WHEN OLD.emoji IS NOT NEW.emoji THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.emoji') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('rating_levels', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_rating_levels_ad AFTER DELETE ON rating_levels\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('rating_levels', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('rating_levels', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_health_fields_ai AFTER INSERT ON health_fields\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE health_fields SET uid = COALESCE(NULLIF(uid, ''), (SELECT x FROM (SELECT CASE WHEN NEW.builtin = 1 THEN 'hf:' || NEW.name END AS x) WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM health_fields WHERE uid = x)), lower(hex(randomblob(16)))),\n                         fts = json_object('name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'unit', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'builtin', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'hidden', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sort', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'health_fields' AND uid = (SELECT uid FROM health_fields WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'health_fields', uid, (SELECT node FROM sync_clock) FROM health_fields WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_health_fields_au AFTER UPDATE OF name, unit, builtin, hidden, sort ON health_fields\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.name IS NOT NEW.name OR OLD.unit IS NOT NEW.unit OR OLD.builtin IS NOT NEW.builtin OR OLD.hidden IS NOT NEW.hidden OR OLD.sort IS NOT NEW.sort) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE health_fields SET fts = json_set(COALESCE(fts, '{}'), '$.name', CASE WHEN OLD.name IS NOT NEW.name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.name') END, '$.unit', CASE WHEN OLD.unit IS NOT NEW.unit THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.unit') END, '$.builtin', CASE WHEN OLD.builtin IS NOT NEW.builtin THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.builtin') END, '$.hidden', CASE WHEN OLD.hidden IS NOT NEW.hidden THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.hidden') END, '$.sort', CASE WHEN OLD.sort IS NOT NEW.sort THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sort') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('health_fields', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_health_fields_ad AFTER DELETE ON health_fields\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('health_fields', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('health_fields', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vaccine_types_ai AFTER INSERT ON vaccine_types\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vaccine_types SET uid = COALESCE(NULLIF(uid, ''), (SELECT x FROM (SELECT CASE WHEN NEW.builtin = 1 THEN 'vac:' || NEW.name END AS x) WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM vaccine_types WHERE uid = x)), lower(hex(randomblob(16)))),\n                         fts = json_object('name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'builtin', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'hidden', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sort', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'vaccine_types' AND uid = (SELECT uid FROM vaccine_types WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'vaccine_types', uid, (SELECT node FROM sync_clock) FROM vaccine_types WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_vaccine_types_au AFTER UPDATE OF name, builtin, hidden, sort ON vaccine_types\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.name IS NOT NEW.name OR OLD.builtin IS NOT NEW.builtin OR OLD.hidden IS NOT NEW.hidden OR OLD.sort IS NOT NEW.sort) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vaccine_types SET fts = json_set(COALESCE(fts, '{}'), '$.name', CASE WHEN OLD.name IS NOT NEW.name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.name') END, '$.builtin', CASE WHEN OLD.builtin IS NOT NEW.builtin THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.builtin') END, '$.hidden', CASE WHEN OLD.hidden IS NOT NEW.hidden THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.hidden') END, '$.sort', CASE WHEN OLD.sort IS NOT NEW.sort THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sort') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vaccine_types', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vaccine_types_ad AFTER DELETE ON vaccine_types\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('vaccine_types', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vaccine_types', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_settings_ai AFTER INSERT ON settings\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (NEW.key IN ('default_drink', 'inventory_enabled_food', 'inventory_enabled_snacks', 'inventory_default_amount_h', 'inventory_default_amount_food_h', 'inventory_default_amount_snacks_h'))\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE settings SET uid = COALESCE(NULLIF(uid, ''), (SELECT x FROM (SELECT 'set:' || NEW.key AS x) WHERE x IS NOT NULL AND NOT EXISTS (SELECT 1 FROM settings WHERE uid = x)), lower(hex(randomblob(16)))),\n                         fts = json_object('key', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'value', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'settings' AND uid = (SELECT uid FROM settings WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'settings', uid, (SELECT node FROM sync_clock) FROM settings WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_settings_au AFTER UPDATE OF key, value ON settings\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (NEW.key IN ('default_drink', 'inventory_enabled_food', 'inventory_enabled_snacks', 'inventory_default_amount_h', 'inventory_default_amount_food_h', 'inventory_default_amount_snacks_h')) AND (OLD.key IS NOT NEW.key OR OLD.value IS NOT NEW.value) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE settings SET fts = json_set(COALESCE(fts, '{}'), '$.key', CASE WHEN OLD.key IS NOT NEW.key THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.key') END, '$.value', CASE WHEN OLD.value IS NOT NEW.value THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.value') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('settings', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_settings_ad AFTER DELETE ON settings\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.key IN ('default_drink', 'inventory_enabled_food', 'inventory_enabled_snacks', 'inventory_default_amount_h', 'inventory_default_amount_food_h', 'inventory_default_amount_snacks_h')) AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('settings', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('settings', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_feedings_ai AFTER INSERT ON feedings\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE feedings SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('batch_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'cat_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'manufacturer_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'food_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'manufacturer_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'food_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'rating', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'notes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'timestamp', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'kind', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'portion_per_pet_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'inventory_requested_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'inventory_deducted_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'inventory_tracked', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'cat_uid', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock)), cat_uid = (SELECT uid FROM cats WHERE name = NEW.cat_name)\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'feedings' AND uid = (SELECT uid FROM feedings WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'feedings', uid, (SELECT node FROM sync_clock) FROM feedings WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_feedings_au AFTER UPDATE OF batch_id, cat_name, manufacturer_id, food_id, manufacturer_name, food_name, rating, notes, timestamp, kind, created_by_name, portion_per_pet_h, inventory_requested_h, inventory_deducted_h, inventory_tracked ON feedings\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.batch_id IS NOT NEW.batch_id OR OLD.cat_name IS NOT NEW.cat_name OR OLD.manufacturer_id IS NOT NEW.manufacturer_id OR OLD.food_id IS NOT NEW.food_id OR OLD.manufacturer_name IS NOT NEW.manufacturer_name OR OLD.food_name IS NOT NEW.food_name OR OLD.rating IS NOT NEW.rating OR OLD.notes IS NOT NEW.notes OR OLD.timestamp IS NOT NEW.timestamp OR OLD.kind IS NOT NEW.kind OR OLD.created_by_name IS NOT NEW.created_by_name OR OLD.portion_per_pet_h IS NOT NEW.portion_per_pet_h OR OLD.inventory_requested_h IS NOT NEW.inventory_requested_h OR OLD.inventory_deducted_h IS NOT NEW.inventory_deducted_h OR OLD.inventory_tracked IS NOT NEW.inventory_tracked) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE feedings SET fts = json_set(COALESCE(fts, '{}'), '$.batch_id', CASE WHEN OLD.batch_id IS NOT NEW.batch_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.batch_id') END, '$.cat_name', CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_name') END, '$.manufacturer_id', CASE WHEN OLD.manufacturer_id IS NOT NEW.manufacturer_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.manufacturer_id') END, '$.food_id', CASE WHEN OLD.food_id IS NOT NEW.food_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.food_id') END, '$.manufacturer_name', CASE WHEN OLD.manufacturer_name IS NOT NEW.manufacturer_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.manufacturer_name') END, '$.food_name', CASE WHEN OLD.food_name IS NOT NEW.food_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.food_name') END, '$.rating', CASE WHEN OLD.rating IS NOT NEW.rating THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.rating') END, '$.notes', CASE WHEN OLD.notes IS NOT NEW.notes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.notes') END, '$.timestamp', CASE WHEN OLD.timestamp IS NOT NEW.timestamp THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.timestamp') END, '$.kind', CASE WHEN OLD.kind IS NOT NEW.kind THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.kind') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END, '$.portion_per_pet_h', CASE WHEN OLD.portion_per_pet_h IS NOT NEW.portion_per_pet_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.portion_per_pet_h') END, '$.inventory_requested_h', CASE WHEN OLD.inventory_requested_h IS NOT NEW.inventory_requested_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.inventory_requested_h') END, '$.inventory_deducted_h', CASE WHEN OLD.inventory_deducted_h IS NOT NEW.inventory_deducted_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.inventory_deducted_h') END, '$.inventory_tracked', CASE WHEN OLD.inventory_tracked IS NOT NEW.inventory_tracked THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.inventory_tracked') END, '$.cat_uid', CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_uid') END), cat_uid = CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT uid FROM cats WHERE name = NEW.cat_name) ELSE cat_uid END\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('feedings', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_feedings_ad AFTER DELETE ON feedings\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('feedings', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('feedings', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vomits_ai AFTER INSERT ON vomits\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vomits SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('cat_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'vomit_type', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'timestamp', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'notes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'image_path', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'volume', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'consistency', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'has_hair', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'has_food_pieces', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'has_blood', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'has_foreign_body', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'cat_uid', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock)), cat_uid = (SELECT uid FROM cats WHERE name = NEW.cat_name)\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'vomits' AND uid = (SELECT uid FROM vomits WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'vomits', uid, (SELECT node FROM sync_clock) FROM vomits WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_vomits_au AFTER UPDATE OF cat_name, vomit_type, timestamp, notes, image_path, volume, consistency, has_hair, has_food_pieces, has_blood, has_foreign_body, created_by_name ON vomits\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.cat_name IS NOT NEW.cat_name OR OLD.vomit_type IS NOT NEW.vomit_type OR OLD.timestamp IS NOT NEW.timestamp OR OLD.notes IS NOT NEW.notes OR OLD.image_path IS NOT NEW.image_path OR OLD.volume IS NOT NEW.volume OR OLD.consistency IS NOT NEW.consistency OR OLD.has_hair IS NOT NEW.has_hair OR OLD.has_food_pieces IS NOT NEW.has_food_pieces OR OLD.has_blood IS NOT NEW.has_blood OR OLD.has_foreign_body IS NOT NEW.has_foreign_body OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vomits SET fts = json_set(COALESCE(fts, '{}'), '$.cat_name', CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_name') END, '$.vomit_type', CASE WHEN OLD.vomit_type IS NOT NEW.vomit_type THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.vomit_type') END, '$.timestamp', CASE WHEN OLD.timestamp IS NOT NEW.timestamp THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.timestamp') END, '$.notes', CASE WHEN OLD.notes IS NOT NEW.notes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.notes') END, '$.image_path', CASE WHEN OLD.image_path IS NOT NEW.image_path THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.image_path') END, '$.volume', CASE WHEN OLD.volume IS NOT NEW.volume THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.volume') END, '$.consistency', CASE WHEN OLD.consistency IS NOT NEW.consistency THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.consistency') END, '$.has_hair', CASE WHEN OLD.has_hair IS NOT NEW.has_hair THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.has_hair') END, '$.has_food_pieces', CASE WHEN OLD.has_food_pieces IS NOT NEW.has_food_pieces THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.has_food_pieces') END, '$.has_blood', CASE WHEN OLD.has_blood IS NOT NEW.has_blood THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.has_blood') END, '$.has_foreign_body', CASE WHEN OLD.has_foreign_body IS NOT NEW.has_foreign_body THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.has_foreign_body') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END, '$.cat_uid', CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_uid') END), cat_uid = CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT uid FROM cats WHERE name = NEW.cat_name) ELSE cat_uid END\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vomits', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vomits_ad AFTER DELETE ON vomits\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('vomits', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vomits', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_findings_ai AFTER INSERT ON findings\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE findings SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('cat_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'kind', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'bristol', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'details', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'location', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'timestamp', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'notes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'images', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'cat_uid', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock)), cat_uid = (SELECT uid FROM cats WHERE name = NEW.cat_name)\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'findings' AND uid = (SELECT uid FROM findings WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'findings', uid, (SELECT node FROM sync_clock) FROM findings WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_findings_au AFTER UPDATE OF cat_name, kind, bristol, details, location, timestamp, notes, images, created_by_name ON findings\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.cat_name IS NOT NEW.cat_name OR OLD.kind IS NOT NEW.kind OR OLD.bristol IS NOT NEW.bristol OR OLD.details IS NOT NEW.details OR OLD.location IS NOT NEW.location OR OLD.timestamp IS NOT NEW.timestamp OR OLD.notes IS NOT NEW.notes OR OLD.images IS NOT NEW.images OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE findings SET fts = json_set(COALESCE(fts, '{}'), '$.cat_name', CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_name') END, '$.kind', CASE WHEN OLD.kind IS NOT NEW.kind THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.kind') END, '$.bristol', CASE WHEN OLD.bristol IS NOT NEW.bristol THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.bristol') END, '$.details', CASE WHEN OLD.details IS NOT NEW.details THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.details') END, '$.location', CASE WHEN OLD.location IS NOT NEW.location THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.location') END, '$.timestamp', CASE WHEN OLD.timestamp IS NOT NEW.timestamp THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.timestamp') END, '$.notes', CASE WHEN OLD.notes IS NOT NEW.notes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.notes') END, '$.images', CASE WHEN OLD.images IS NOT NEW.images THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.images') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END, '$.cat_uid', CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_uid') END), cat_uid = CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT uid FROM cats WHERE name = NEW.cat_name) ELSE cat_uid END\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('findings', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_findings_ad AFTER DELETE ON findings\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('findings', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('findings', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_med_logs_ai AFTER INSERT ON med_logs\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE med_logs SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('batch_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'cat_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'cat_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'med_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'med_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'dose', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'with_food', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'timestamp', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'notes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'med_logs' AND uid = (SELECT uid FROM med_logs WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'med_logs', uid, (SELECT node FROM sync_clock) FROM med_logs WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_med_logs_au AFTER UPDATE OF batch_id, cat_id, cat_name, med_id, med_name, dose, with_food, timestamp, notes, created_by_name ON med_logs\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.batch_id IS NOT NEW.batch_id OR OLD.cat_id IS NOT NEW.cat_id OR OLD.cat_name IS NOT NEW.cat_name OR OLD.med_id IS NOT NEW.med_id OR OLD.med_name IS NOT NEW.med_name OR OLD.dose IS NOT NEW.dose OR OLD.with_food IS NOT NEW.with_food OR OLD.timestamp IS NOT NEW.timestamp OR OLD.notes IS NOT NEW.notes OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE med_logs SET fts = json_set(COALESCE(fts, '{}'), '$.batch_id', CASE WHEN OLD.batch_id IS NOT NEW.batch_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.batch_id') END, '$.cat_id', CASE WHEN OLD.cat_id IS NOT NEW.cat_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_id') END, '$.cat_name', CASE WHEN OLD.cat_name IS NOT NEW.cat_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_name') END, '$.med_id', CASE WHEN OLD.med_id IS NOT NEW.med_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.med_id') END, '$.med_name', CASE WHEN OLD.med_name IS NOT NEW.med_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.med_name') END, '$.dose', CASE WHEN OLD.dose IS NOT NEW.dose THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.dose') END, '$.with_food', CASE WHEN OLD.with_food IS NOT NEW.with_food THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.with_food') END, '$.timestamp', CASE WHEN OLD.timestamp IS NOT NEW.timestamp THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.timestamp') END, '$.notes', CASE WHEN OLD.notes IS NOT NEW.notes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.notes') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('med_logs', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_med_logs_ad AFTER DELETE ON med_logs\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('med_logs', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('med_logs', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_health_values_ai AFTER INSERT ON health_values\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE health_values SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('cat_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'field_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'value', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'ts', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'note', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'health_values' AND uid = (SELECT uid FROM health_values WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'health_values', uid, (SELECT node FROM sync_clock) FROM health_values WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_health_values_au AFTER UPDATE OF cat_id, field_id, value, ts, note, created_by_name ON health_values\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.cat_id IS NOT NEW.cat_id OR OLD.field_id IS NOT NEW.field_id OR OLD.value IS NOT NEW.value OR OLD.ts IS NOT NEW.ts OR OLD.note IS NOT NEW.note OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE health_values SET fts = json_set(COALESCE(fts, '{}'), '$.cat_id', CASE WHEN OLD.cat_id IS NOT NEW.cat_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_id') END, '$.field_id', CASE WHEN OLD.field_id IS NOT NEW.field_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.field_id') END, '$.value', CASE WHEN OLD.value IS NOT NEW.value THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.value') END, '$.ts', CASE WHEN OLD.ts IS NOT NEW.ts THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.ts') END, '$.note', CASE WHEN OLD.note IS NOT NEW.note THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.note') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('health_values', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_health_values_ad AFTER DELETE ON health_values\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('health_values', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('health_values', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vaccinations_ai AFTER INSERT ON vaccinations\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vaccinations SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('cat_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'vaccine_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'date_given', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'valid_until', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'no_expiry', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'planned_date', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'vaccinations' AND uid = (SELECT uid FROM vaccinations WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'vaccinations', uid, (SELECT node FROM sync_clock) FROM vaccinations WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_vaccinations_au AFTER UPDATE OF cat_id, vaccine_name, date_given, valid_until, no_expiry, planned_date, created_by_name ON vaccinations\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.cat_id IS NOT NEW.cat_id OR OLD.vaccine_name IS NOT NEW.vaccine_name OR OLD.date_given IS NOT NEW.date_given OR OLD.valid_until IS NOT NEW.valid_until OR OLD.no_expiry IS NOT NEW.no_expiry OR OLD.planned_date IS NOT NEW.planned_date OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE vaccinations SET fts = json_set(COALESCE(fts, '{}'), '$.cat_id', CASE WHEN OLD.cat_id IS NOT NEW.cat_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_id') END, '$.vaccine_name', CASE WHEN OLD.vaccine_name IS NOT NEW.vaccine_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.vaccine_name') END, '$.date_given', CASE WHEN OLD.date_given IS NOT NEW.date_given THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.date_given') END, '$.valid_until', CASE WHEN OLD.valid_until IS NOT NEW.valid_until THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.valid_until') END, '$.no_expiry', CASE WHEN OLD.no_expiry IS NOT NEW.no_expiry THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.no_expiry') END, '$.planned_date', CASE WHEN OLD.planned_date IS NOT NEW.planned_date THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.planned_date') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vaccinations', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_vaccinations_ad AFTER DELETE ON vaccinations\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('vaccinations', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('vaccinations', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_treatments_ai AFTER INSERT ON treatments\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE treatments SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('cat_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'title', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'start_timestamp', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'end_timestamp', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'interval_hours', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'notes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'is_active', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'treatments' AND uid = (SELECT uid FROM treatments WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'treatments', uid, (SELECT node FROM sync_clock) FROM treatments WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_treatments_au AFTER UPDATE OF cat_id, title, start_timestamp, end_timestamp, interval_hours, notes, is_active, created_by_name ON treatments\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.cat_id IS NOT NEW.cat_id OR OLD.title IS NOT NEW.title OR OLD.start_timestamp IS NOT NEW.start_timestamp OR OLD.end_timestamp IS NOT NEW.end_timestamp OR OLD.interval_hours IS NOT NEW.interval_hours OR OLD.notes IS NOT NEW.notes OR OLD.is_active IS NOT NEW.is_active OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE treatments SET fts = json_set(COALESCE(fts, '{}'), '$.cat_id', CASE WHEN OLD.cat_id IS NOT NEW.cat_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.cat_id') END, '$.title', CASE WHEN OLD.title IS NOT NEW.title THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.title') END, '$.start_timestamp', CASE WHEN OLD.start_timestamp IS NOT NEW.start_timestamp THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.start_timestamp') END, '$.end_timestamp', CASE WHEN OLD.end_timestamp IS NOT NEW.end_timestamp THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.end_timestamp') END, '$.interval_hours', CASE WHEN OLD.interval_hours IS NOT NEW.interval_hours THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.interval_hours') END, '$.notes', CASE WHEN OLD.notes IS NOT NEW.notes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.notes') END, '$.is_active', CASE WHEN OLD.is_active IS NOT NEW.is_active THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.is_active') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('treatments', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_treatments_ad AFTER DELETE ON treatments\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('treatments', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('treatments', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_treatment_logs_ai AFTER INSERT ON treatment_logs\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE treatment_logs SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('treatment_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'timestamp', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'log_type', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'value_comment', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'treatment_logs' AND uid = (SELECT uid FROM treatment_logs WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'treatment_logs', uid, (SELECT node FROM sync_clock) FROM treatment_logs WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_treatment_logs_au AFTER UPDATE OF treatment_id, timestamp, log_type, value_comment, created_by_name ON treatment_logs\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.treatment_id IS NOT NEW.treatment_id OR OLD.timestamp IS NOT NEW.timestamp OR OLD.log_type IS NOT NEW.log_type OR OLD.value_comment IS NOT NEW.value_comment OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE treatment_logs SET fts = json_set(COALESCE(fts, '{}'), '$.treatment_id', CASE WHEN OLD.treatment_id IS NOT NEW.treatment_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.treatment_id') END, '$.timestamp', CASE WHEN OLD.timestamp IS NOT NEW.timestamp THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.timestamp') END, '$.log_type', CASE WHEN OLD.log_type IS NOT NEW.log_type THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.log_type') END, '$.value_comment', CASE WHEN OLD.value_comment IS NOT NEW.value_comment THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.value_comment') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('treatment_logs', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_treatment_logs_ad AFTER DELETE ON treatment_logs\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('treatment_logs', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('treatment_logs', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_context_events_ai AFTER INSERT ON context_events\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE context_events SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('animal_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'event_type', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'title', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'notes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'timestamp', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_at', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'is_all_day', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'sync_to_calendar', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'duration_minutes', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'context_events' AND uid = (SELECT uid FROM context_events WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'context_events', uid, (SELECT node FROM sync_clock) FROM context_events WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_context_events_au AFTER UPDATE OF animal_id, event_type, title, notes, timestamp, created_at, is_all_day, sync_to_calendar, duration_minutes, created_by_name ON context_events\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.animal_id IS NOT NEW.animal_id OR OLD.event_type IS NOT NEW.event_type OR OLD.title IS NOT NEW.title OR OLD.notes IS NOT NEW.notes OR OLD.timestamp IS NOT NEW.timestamp OR OLD.created_at IS NOT NEW.created_at OR OLD.is_all_day IS NOT NEW.is_all_day OR OLD.sync_to_calendar IS NOT NEW.sync_to_calendar OR OLD.duration_minutes IS NOT NEW.duration_minutes OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE context_events SET fts = json_set(COALESCE(fts, '{}'), '$.animal_id', CASE WHEN OLD.animal_id IS NOT NEW.animal_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.animal_id') END, '$.event_type', CASE WHEN OLD.event_type IS NOT NEW.event_type THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.event_type') END, '$.title', CASE WHEN OLD.title IS NOT NEW.title THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.title') END, '$.notes', CASE WHEN OLD.notes IS NOT NEW.notes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.notes') END, '$.timestamp', CASE WHEN OLD.timestamp IS NOT NEW.timestamp THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.timestamp') END, '$.created_at', CASE WHEN OLD.created_at IS NOT NEW.created_at THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_at') END, '$.is_all_day', CASE WHEN OLD.is_all_day IS NOT NEW.is_all_day THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.is_all_day') END, '$.sync_to_calendar', CASE WHEN OLD.sync_to_calendar IS NOT NEW.sync_to_calendar THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.sync_to_calendar') END, '$.duration_minutes', CASE WHEN OLD.duration_minutes IS NOT NEW.duration_minutes THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.duration_minutes') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('context_events', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_context_events_ad AFTER DELETE ON context_events\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('context_events', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('context_events', OLD.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_inventory_movements_ai AFTER INSERT ON inventory_movements\n        WHEN (SELECT active FROM sync_ctx) = 0\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE inventory_movements SET uid = COALESCE(NULLIF(uid, ''), NULL, lower(hex(randomblob(16)))),\n                         fts = json_object('food_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'manufacturer_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'food_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'kind', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'movement_type', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'delta_requested_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'delta_actual_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'stock_before_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'stock_after_h', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'feeding_batch_id', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'note', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_at', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock), 'created_by_name', (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock))\n            WHERE rowid = NEW.rowid;\n          DELETE FROM sync_tomb WHERE tbl = 'inventory_movements' AND uid = (SELECT uid FROM inventory_movements WHERE rowid = NEW.rowid);\n          INSERT INTO sync_log (tbl, uid, node) SELECT 'inventory_movements', uid, (SELECT node FROM sync_clock) FROM inventory_movements WHERE rowid = NEW.rowid;\n        END",
  "CREATE TRIGGER sync_inventory_movements_au AFTER UPDATE OF food_id, manufacturer_name, food_name, kind, movement_type, delta_requested_h, delta_actual_h, stock_before_h, stock_after_h, feeding_batch_id, note, created_at, created_by_name ON inventory_movements\n        WHEN (SELECT active FROM sync_ctx) = 0 AND (OLD.food_id IS NOT NEW.food_id OR OLD.manufacturer_name IS NOT NEW.manufacturer_name OR OLD.food_name IS NOT NEW.food_name OR OLD.kind IS NOT NEW.kind OR OLD.movement_type IS NOT NEW.movement_type OR OLD.delta_requested_h IS NOT NEW.delta_requested_h OR OLD.delta_actual_h IS NOT NEW.delta_actual_h OR OLD.stock_before_h IS NOT NEW.stock_before_h OR OLD.stock_after_h IS NOT NEW.stock_after_h OR OLD.feeding_batch_id IS NOT NEW.feeding_batch_id OR OLD.note IS NOT NEW.note OR OLD.created_at IS NOT NEW.created_at OR OLD.created_by_name IS NOT NEW.created_by_name) AND NEW.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          UPDATE inventory_movements SET fts = json_set(COALESCE(fts, '{}'), '$.food_id', CASE WHEN OLD.food_id IS NOT NEW.food_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.food_id') END, '$.manufacturer_name', CASE WHEN OLD.manufacturer_name IS NOT NEW.manufacturer_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.manufacturer_name') END, '$.food_name', CASE WHEN OLD.food_name IS NOT NEW.food_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.food_name') END, '$.kind', CASE WHEN OLD.kind IS NOT NEW.kind THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.kind') END, '$.movement_type', CASE WHEN OLD.movement_type IS NOT NEW.movement_type THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.movement_type') END, '$.delta_requested_h', CASE WHEN OLD.delta_requested_h IS NOT NEW.delta_requested_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.delta_requested_h') END, '$.delta_actual_h', CASE WHEN OLD.delta_actual_h IS NOT NEW.delta_actual_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.delta_actual_h') END, '$.stock_before_h', CASE WHEN OLD.stock_before_h IS NOT NEW.stock_before_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.stock_before_h') END, '$.stock_after_h', CASE WHEN OLD.stock_after_h IS NOT NEW.stock_after_h THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.stock_after_h') END, '$.feeding_batch_id', CASE WHEN OLD.feeding_batch_id IS NOT NEW.feeding_batch_id THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.feeding_batch_id') END, '$.note', CASE WHEN OLD.note IS NOT NEW.note THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.note') END, '$.created_at', CASE WHEN OLD.created_at IS NOT NEW.created_at THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_at') END, '$.created_by_name', CASE WHEN OLD.created_by_name IS NOT NEW.created_by_name THEN (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock) ELSE json_extract(COALESCE(fts, '{}'), '$.created_by_name') END)\n            WHERE rowid = NEW.rowid;\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('inventory_movements', NEW.uid, (SELECT node FROM sync_clock));\n        END",
  "CREATE TRIGGER sync_inventory_movements_ad AFTER DELETE ON inventory_movements\n        WHEN (SELECT active FROM sync_ctx) = 0 AND OLD.uid IS NOT NULL\n        BEGIN\n          UPDATE sync_clock SET counter = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN 0 ELSE counter + 1 END, last_ms = CASE WHEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) > last_ms THEN CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER) ELSE last_ms END;\n          INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES ('inventory_movements', OLD.uid, (SELECT printf('%013d-%04d-%s', last_ms, counter, node) FROM sync_clock));\n          INSERT INTO sync_log (tbl, uid, node) VALUES ('inventory_movements', OLD.uid, (SELECT node FROM sync_clock));\n        END"
 ],
 "seed": [
  {
   "t": "settings",
   "c": [
    "key",
    "value",
    "uid",
    "fts"
   ],
   "r": [
    [
     "language",
     "de",
     null,
     null
    ],
    [
     "rating_3",
     "Weggeatmet",
     null,
     null
    ],
    [
     "rating_2",
     "Okay",
     null,
     null
    ],
    [
     "rating_1",
     "Verweigert",
     null,
     null
    ],
    [
     "setup_completed",
     "0",
     null,
     null
    ],
    [
     "default_drink",
     "Wasser",
     "set:default_drink",
     "{\"key\": \"0000000000000-0000-0\", \"value\": \"0000000000000-0000-0\"}"
    ],
    [
     "features_migrated",
     "1",
     null,
     null
    ],
    [
     "inventory_enabled_food",
     "0",
     "set:inventory_enabled_food",
     "{\"key\": \"0000000000000-0000-0\", \"value\": \"0000000000000-0000-0\"}"
    ],
    [
     "inventory_enabled_snacks",
     "0",
     "set:inventory_enabled_snacks",
     "{\"key\": \"0000000000000-0000-0\", \"value\": \"0000000000000-0000-0\"}"
    ],
    [
     "inventory_default_amount_h",
     "100",
     "set:inventory_default_amount_h",
     "{\"key\": \"0000000000000-0000-0\", \"value\": \"0000000000000-0000-0\"}"
    ],
    [
     "inventory_default_amount_food_h",
     "100",
     "set:inventory_default_amount_food_h",
     "{\"key\": \"0000000000000-0000-0\", \"value\": \"0000000000000-0000-0\"}"
    ],
    [
     "inventory_default_amount_snacks_h",
     "100",
     "set:inventory_default_amount_snacks_h",
     "{\"key\": \"0000000000000-0000-0\", \"value\": \"0000000000000-0000-0\"}"
    ]
   ]
  },
  {
   "t": "manufacturers",
   "c": [
    "id",
    "name",
    "kind",
    "default_amount_h",
    "uid",
    "fts"
   ],
   "r": [
    [
     1,
     "MAC's",
     "food",
     null,
     "man:seed:MAC's",
     "{\"name\": \"0000000000000-0000-0\", \"kind\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\"}"
    ],
    [
     2,
     "Mjamjam",
     "food",
     null,
     "man:seed:Mjamjam",
     "{\"name\": \"0000000000000-0000-0\", \"kind\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\"}"
    ],
    [
     3,
     "Catz Finefood",
     "food",
     null,
     "man:seed:Catz Finefood",
     "{\"name\": \"0000000000000-0000-0\", \"kind\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\"}"
    ],
    [
     4,
     "Animonda Carny",
     "food",
     null,
     "man:seed:Animonda Carny",
     "{\"name\": \"0000000000000-0000-0\", \"kind\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\"}"
    ],
    [
     5,
     "Standard",
     "drink",
     null,
     "man:drink:Standard",
     "{\"name\": \"0000000000000-0000-0\", \"kind\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\"}"
    ]
   ]
  },
  {
   "t": "foods",
   "c": [
    "id",
    "manufacturer_id",
    "name",
    "stock_h",
    "min_stock_h",
    "default_amount_h",
    "inventory_updated_at",
    "barcode",
    "consistency",
    "pack_size_g",
    "kcal_per_100g",
    "protein_pct",
    "fat_pct",
    "fiber_pct",
    "ash_pct",
    "moisture_pct",
    "price_eur",
    "uid",
    "fts"
   ],
   "r": [
    [
     1,
     1,
     "Rind & Hühnerherzen",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:MAC's:Rind & Hühnerherzen",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     2,
     1,
     "Ente, Pute & Huhn",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:MAC's:Ente, Pute & Huhn",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     3,
     1,
     "Lachs & Huhn",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:MAC's:Lachs & Huhn",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     4,
     2,
     "Saftiges Huhn an Möhrchen",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Mjamjam:Saftiges Huhn an Möhrchen",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     5,
     2,
     "Känguru pur",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Mjamjam:Känguru pur",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     6,
     2,
     "Insekt & Huhn",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Mjamjam:Insekt & Huhn",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     7,
     3,
     "Geflügel",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Catz Finefood:Geflügel",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     8,
     3,
     "Wild & Rotbarsch",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Catz Finefood:Wild & Rotbarsch",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     9,
     3,
     "Lamm & Kaninchen",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Catz Finefood:Lamm & Kaninchen",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     10,
     4,
     "Rind pur",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Animonda Carny:Rind pur",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     11,
     4,
     "Rind + Huhn",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Animonda Carny:Rind + Huhn",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     12,
     4,
     "Multifleisch-Cocktail",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:seed:Animonda Carny:Multifleisch-Cocktail",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ],
    [
     13,
     5,
     "Wasser",
     0,
     null,
     null,
     null,
     "",
     "",
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     null,
     "food:man:drink:Standard:Wasser",
     "{\"manufacturer_id\": \"0000000000000-0000-0\", \"name\": \"0000000000000-0000-0\", \"stock_h\": \"0000000000000-0000-0\", \"min_stock_h\": \"0000000000000-0000-0\", \"default_amount_h\": \"0000000000000-0000-0\", \"inventory_updated_at\": \"0000000000000-0000-0\", \"barcode\": \"0000000000000-0000-0\", \"consistency\": \"0000000000000-0000-0\", \"pack_size_g\": \"0000000000000-0000-0\", \"kcal_per_100g\": \"0000000000000-0000-0\", \"protein_pct\": \"0000000000000-0000-0\", \"fat_pct\": \"0000000000000-0000-0\", \"fiber_pct\": \"0000000000000-0000-0\", \"ash_pct\": \"0000000000000-0000-0\", \"moisture_pct\": \"0000000000000-0000-0\", \"price_eur\": \"0000000000000-0000-0\"}"
    ]
   ]
  },
  {
   "t": "vomit_types",
   "c": [
    "key",
    "label",
    "emoji",
    "relevant",
    "hidden",
    "sort",
    "uid",
    "fts"
   ],
   "r": [
    [
     "food",
     "Unverdautes Futter",
     "🍖",
     1,
     0,
     0,
     "vt:food",
     "{\"key\": \"0000000000000-0000-0\", \"label\": \"0000000000000-0000-0\", \"emoji\": \"0000000000000-0000-0\", \"relevant\": \"0000000000000-0000-0\", \"hidden\": \"0000000000000-0000-0\", \"sort\": \"0000000000000-0000-0\"}"
    ],
    [
     "bile_grass",
     "Galle / Schaum / Gras",
     "🌿",
     0,
     0,
     1,
     "vt:bile_grass",
     "{\"key\": \"0000000000000-0000-0\", \"label\": \"0000000000000-0000-0\", \"emoji\": \"0000000000000-0000-0\", \"relevant\": \"0000000000000-0000-0\", \"hidden\": \"0000000000000-0000-0\", \"sort\": \"0000000000000-0000-0\"}"
    ],
    [
     "hairball",
     "Haarballen",
     "🧶",
     0,
     0,
     2,
     "vt:hairball",
     "{\"key\": \"0000000000000-0000-0\", \"label\": \"0000000000000-0000-0\", \"emoji\": \"0000000000000-0000-0\", \"relevant\": \"0000000000000-0000-0\", \"hidden\": \"0000000000000-0000-0\", \"sort\": \"0000000000000-0000-0\"}"
    ],
    [
     "other",
     "Sonstiges / Unklar",
     "❓",
     1,
     0,
     3,
     "vt:other",
     "{\"key\": \"0000000000000-0000-0\", \"label\": \"0000000000000-0000-0\", \"emoji\": \"0000000000000-0000-0\", \"relevant\": \"0000000000000-0000-0\", \"hidden\": \"0000000000000-0000-0\", \"sort\": \"0000000000000-0000-0\"}"
    ]
   ]
  },
  {
   "t": "rating_levels",
   "c": [
    "score",
    "label",
    "emoji",
    "uid",
    "fts"
   ],
   "r": [
    [
     1,
     "Verweigert",
     "🙁",
     "rl:1",
     "{\"score\": \"0000000000000-0000-0\", \"label\": \"0000000000000-0000-0\", \"emoji\": \"0000000000000-0000-0\"}"
    ],
    [
     2,
     "Okay",
     "🙂",
     "rl:2",
     "{\"score\": \"0000000000000-0000-0\", \"label\": \"0000000000000-0000-0\", \"emoji\": \"0000000000000-0000-0\"}"
    ],
    [
     3,
     "Weggeatmet",
     "😋",
     "rl:3",
     "{\"score\": \"0000000000000-0000-0\", \"label\": \"0000000000000-0000-0\", \"emoji\": \"0000000000000-0000-0\"}"
    ]
   ]
  },
  {
   "t": "health_fields",
   "c": [
    "id",
    "name",
    "unit",
    "builtin",
    "hidden",
    "sort",
    "uid",
    "fts"
   ],
   "r": [
    [
     1,
     "Größe",
     "cm",
     1,
     0,
     1,
     "hf:Größe",
     "{\"name\": \"0000000000000-0000-0\", \"unit\": \"0000000000000-0000-0\", \"builtin\": \"0000000000000-0000-0\", \"hidden\": \"0000000000000-0000-0\", \"sort\": \"0000000000000-0000-0\"}"
    ],
    [
     2,
     "Gewicht",
     "kg",
     1,
     0,
     2,
     "hf:Gewicht",
     "{\"name\": \"0000000000000-0000-0\", \"unit\": \"0000000000000-0000-0\", \"builtin\": \"0000000000000-0000-0\", \"hidden\": \"0000000000000-0000-0\", \"sort\": \"0000000000000-0000-0\"}"
    ]
   ]
  },
  {
   "t": "vaccine_types",
   "c": [
    "id",
    "name",
    "builtin",
    "hidden",
    "sort",
    "uid",
    "fts"
   ],
   "r": [
    [
     1,
     "Grundimmunisierung",
     1,
     0,
     1,
     "vac:Grundimmunisierung",
     "{\"name\": \"0000000000000-0000-0\", \"builtin\": \"0000000000000-0000-0\", \"hidden\": \"0000000000000-0000-0\", \"sort\": \"0000000000000-0000-0\"}"
    ],
    [
     2,
     "Tollwut",
     1,
     0,
     2,
     "vac:Tollwut",
     "{\"name\": \"0000000000000-0000-0\", \"builtin\": \"0000000000000-0000-0\", \"hidden\": \"0000000000000-0000-0\", \"sort\": \"0000000000000-0000-0\"}"
    ]
   ]
  },
  {
   "t": "sitter_profile",
   "c": [
    "id",
    "owner_name",
    "owner_phone",
    "backup_name",
    "backup_phone",
    "backup_note",
    "emergency_clinic_name",
    "emergency_clinic_phone",
    "emergency_clinic_address",
    "loc_food",
    "loc_water",
    "loc_litter",
    "litter_interval",
    "loc_carrier",
    "loc_trash",
    "house_notes",
    "default_tasks",
    "auto_delete_days",
    "sync_to_diary",
    "push_on_activity",
    "uid",
    "fts"
   ],
   "r": [
    [
     1,
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "",
     "[{\"key\": \"feed_am\", \"label\": \"Fütterung morgens\", \"kind\": \"feed\", \"time_hint\": \"08:00\"}, {\"key\": \"water\", \"label\": \"Wasser frisch wechseln\", \"kind\": \"water\", \"time_hint\": \"\"}, {\"key\": \"litter\", \"label\": \"Katzenklo reinigen\", \"kind\": \"litter\", \"time_hint\": \"\"}, {\"key\": \"feed_pm\", \"label\": \"Fütterung abends\", \"kind\": \"feed\", \"time_hint\": \"18:00\"}]",
     30,
     0,
     1,
     "sitter:profile",
     "{\"owner_name\": \"0000000000000-0000-0\", \"owner_phone\": \"0000000000000-0000-0\", \"backup_name\": \"0000000000000-0000-0\", \"backup_phone\": \"0000000000000-0000-0\", \"backup_note\": \"0000000000000-0000-0\", \"emergency_clinic_name\": \"0000000000000-0000-0\", \"emergency_clinic_phone\": \"0000000000000-0000-0\", \"emergency_clinic_address\": \"0000000000000-0000-0\", \"loc_food\": \"0000000000000-0000-0\", \"loc_water\": \"0000000000000-0000-0\", \"loc_litter\": \"0000000000000-0000-0\", \"litter_interval\": \"0000000000000-0000-0\", \"loc_carrier\": \"0000000000000-0000-0\", \"loc_trash\": \"0000000000000-0000-0\", \"house_notes\": \"0000000000000-0000-0\", \"default_tasks\": \"0000000000000-0000-0\", \"auto_delete_days\": \"0000000000000-0000-0\", \"sync_to_diary\": \"0000000000000-0000-0\", \"push_on_activity\": \"0000000000000-0000-0\"}"
    ]
   ]
  }
 ]
};
window.LOCAL_SYNC = {
 "registry": [
  {
   "name": "vet_clinics",
   "cols": [
    "name",
    "address",
    "phone",
    "email",
    "is_emergency"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "cats",
   "cols": [
    "name",
    "species",
    "sort",
    "birthday",
    "breed",
    "gender_fixed",
    "color",
    "chip_number",
    "chip_date",
    "chip_location",
    "markings",
    "allergies",
    "conditions",
    "permanent_meds",
    "attending_doctor",
    "lifestyle",
    "photo",
    "hero_art",
    "target_weight_kg",
    "activity_level",
    "sitter_notes",
    "sitter_feeding",
    "sitter_meds",
    "vet_clinic_id"
   ],
   "refs": {
    "vet_clinic_id": "vet_clinics"
   },
   "catname": false
  },
  {
   "name": "manufacturers",
   "cols": [
    "name",
    "kind",
    "default_amount_h"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "foods",
   "cols": [
    "manufacturer_id",
    "name",
    "stock_h",
    "min_stock_h",
    "default_amount_h",
    "inventory_updated_at",
    "barcode",
    "consistency",
    "pack_size_g",
    "kcal_per_100g",
    "protein_pct",
    "fat_pct",
    "fiber_pct",
    "ash_pct",
    "moisture_pct",
    "price_eur"
   ],
   "refs": {
    "manufacturer_id": "manufacturers"
   },
   "catname": false
  },
  {
   "name": "food_recipes",
   "cols": [
    "food_id",
    "changed_date",
    "note",
    "created_at",
    "created_by_name"
   ],
   "refs": {
    "food_id": "foods"
   },
   "catname": false
  },
  {
   "name": "sitter_profile",
   "cols": [
    "owner_name",
    "owner_phone",
    "backup_name",
    "backup_phone",
    "backup_note",
    "emergency_clinic_name",
    "emergency_clinic_phone",
    "emergency_clinic_address",
    "loc_food",
    "loc_water",
    "loc_litter",
    "litter_interval",
    "loc_carrier",
    "loc_trash",
    "house_notes",
    "default_tasks",
    "auto_delete_days",
    "sync_to_diary",
    "push_on_activity"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "meds",
   "cols": [
    "name",
    "dose",
    "unit",
    "hidden",
    "sort"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "vomit_types",
   "cols": [
    "key",
    "label",
    "emoji",
    "relevant",
    "hidden",
    "sort"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "rating_levels",
   "cols": [
    "score",
    "label",
    "emoji"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "health_fields",
   "cols": [
    "name",
    "unit",
    "builtin",
    "hidden",
    "sort"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "vaccine_types",
   "cols": [
    "name",
    "builtin",
    "hidden",
    "sort"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "settings",
   "cols": [
    "key",
    "value"
   ],
   "refs": {},
   "catname": false
  },
  {
   "name": "feedings",
   "cols": [
    "batch_id",
    "cat_name",
    "manufacturer_id",
    "food_id",
    "manufacturer_name",
    "food_name",
    "rating",
    "notes",
    "timestamp",
    "kind",
    "created_by_name",
    "portion_per_pet_h",
    "inventory_requested_h",
    "inventory_deducted_h",
    "inventory_tracked"
   ],
   "refs": {
    "manufacturer_id": "manufacturers",
    "food_id": "foods"
   },
   "catname": true
  },
  {
   "name": "vomits",
   "cols": [
    "cat_name",
    "vomit_type",
    "timestamp",
    "notes",
    "image_path",
    "volume",
    "consistency",
    "has_hair",
    "has_food_pieces",
    "has_blood",
    "has_foreign_body",
    "created_by_name"
   ],
   "refs": {},
   "catname": true
  },
  {
   "name": "findings",
   "cols": [
    "cat_name",
    "kind",
    "bristol",
    "details",
    "location",
    "timestamp",
    "notes",
    "images",
    "created_by_name"
   ],
   "refs": {},
   "catname": true
  },
  {
   "name": "med_logs",
   "cols": [
    "batch_id",
    "cat_id",
    "cat_name",
    "med_id",
    "med_name",
    "dose",
    "with_food",
    "timestamp",
    "notes",
    "created_by_name"
   ],
   "refs": {
    "cat_id": "cats",
    "med_id": "meds"
   },
   "catname": false
  },
  {
   "name": "health_values",
   "cols": [
    "cat_id",
    "field_id",
    "value",
    "ts",
    "note",
    "created_by_name"
   ],
   "refs": {
    "cat_id": "cats",
    "field_id": "health_fields"
   },
   "catname": false
  },
  {
   "name": "vaccinations",
   "cols": [
    "cat_id",
    "vaccine_name",
    "date_given",
    "valid_until",
    "no_expiry",
    "planned_date",
    "created_by_name"
   ],
   "refs": {
    "cat_id": "cats"
   },
   "catname": false
  },
  {
   "name": "treatments",
   "cols": [
    "cat_id",
    "title",
    "start_timestamp",
    "end_timestamp",
    "interval_hours",
    "notes",
    "is_active",
    "created_by_name"
   ],
   "refs": {
    "cat_id": "cats"
   },
   "catname": false
  },
  {
   "name": "treatment_logs",
   "cols": [
    "treatment_id",
    "timestamp",
    "log_type",
    "value_comment",
    "created_by_name"
   ],
   "refs": {
    "treatment_id": "treatments"
   },
   "catname": false
  },
  {
   "name": "context_events",
   "cols": [
    "animal_id",
    "event_type",
    "title",
    "notes",
    "timestamp",
    "created_at",
    "is_all_day",
    "sync_to_calendar",
    "duration_minutes",
    "created_by_name"
   ],
   "refs": {
    "animal_id": "cats"
   },
   "catname": false
  },
  {
   "name": "inventory_movements",
   "cols": [
    "food_id",
    "manufacturer_name",
    "food_name",
    "kind",
    "movement_type",
    "delta_requested_h",
    "delta_actual_h",
    "stock_before_h",
    "stock_after_h",
    "feeding_batch_id",
    "note",
    "created_at",
    "created_by_name"
   ],
   "refs": {
    "food_id": "foods"
   },
   "catname": false
  }
 ],
 "nameUnique": [
  "cats",
  "foods",
  "manufacturers"
 ]
};
