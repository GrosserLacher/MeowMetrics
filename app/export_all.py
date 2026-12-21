"""export_all.py – Gesamtexport: eine CSV pro Bereich in einer ZIP-Datei (ohne Kompression).
Die SQL-Abfragen werden von tools/gen-local-schema.py auch in die lokale App kopiert (report-assets.js),
damit Server und lokaler Modus dieselben Spalten liefern."""
import csv
import io
import os
import sqlite3
import zipfile

DATA_DIR = os.environ.get("DATA_DIR", "/app/data")
DB_PATH = os.path.join(DATA_DIR, "tracker.db")


def _t(file, cols, sql):
    return {"file": file, "cols": cols, "sql": " ".join(sql.split())}


TABLES = [
    _t("animals.csv",
       ["name", "species", "birthday", "breed", "gender", "color", "markings", "lifestyle", "chip_number", "chip_date",
        "chip_location", "allergies", "conditions", "permanent_meds", "attending_doctor", "vet_clinic"],
       """SELECT c.name AS name, COALESCE(c.species,'cat') AS species, c.birthday AS birthday, c.breed AS breed,
          c.gender_fixed AS gender, c.color AS color, c.markings AS markings, c.lifestyle AS lifestyle,
          c.chip_number AS chip_number, c.chip_date AS chip_date, c.chip_location AS chip_location,
          c.allergies AS allergies, c.conditions AS conditions, c.permanent_meds AS permanent_meds,
          c.attending_doctor AS attending_doctor, v.name AS vet_clinic
          FROM cats c LEFT JOIN vet_clinics v ON v.id = c.vet_clinic_id ORDER BY c.sort, c.id"""),
    _t("feedings.csv",
       ["date", "time", "batch_id", "kind", "manufacturer", "variety", "animal", "rating", "rating_label", "notes", "entered_by"],
       """SELECT substr(f.timestamp,1,10) AS date, substr(f.timestamp,12,5) AS time, f.batch_id AS batch_id,
          COALESCE(f.kind,'food') AS kind, f.manufacturer_name AS manufacturer, f.food_name AS variety,
          f.cat_name AS animal, f.rating AS rating, COALESCE(r.label, CAST(f.rating AS TEXT)) AS rating_label,
          f.notes AS notes, f.created_by_name AS entered_by
          FROM feedings f LEFT JOIN rating_levels r ON r.score = f.rating ORDER BY f.timestamp DESC, f.id DESC"""),
    _t("vomiting.csv",
       ["date", "time", "animal", "category", "food_related", "volume", "consistency",
        "has_hair", "has_food_pieces", "has_blood", "has_foreign_body", "notes", "has_photo", "entered_by"],
       """SELECT substr(v.timestamp,1,10) AS date, substr(v.timestamp,12,5) AS time, v.cat_name AS animal,
          COALESCE(t.label, COALESCE(v.vomit_type,'food')) AS category,
          CASE WHEN COALESCE(t.relevant,1) = 1 THEN 1 ELSE 0 END AS food_related,
          v.volume AS volume, v.consistency AS consistency,
          COALESCE(v.has_hair, 0) AS has_hair, COALESCE(v.has_food_pieces, 0) AS has_food_pieces,
          COALESCE(v.has_blood, 0) AS has_blood, COALESCE(v.has_foreign_body, 0) AS has_foreign_body,
          v.notes AS notes,
          CASE WHEN v.image_path IS NULL OR v.image_path = '' THEN 0 ELSE 1 END AS has_photo,
          v.created_by_name AS entered_by
          FROM vomits v LEFT JOIN vomit_types t ON t.key = COALESCE(v.vomit_type,'food')
          ORDER BY v.timestamp DESC, v.id DESC"""),
    _t("stool_findings.csv",
       ["date", "time", "animal", "kind", "bristol", "details", "location", "notes", "photos", "entered_by"],
       """SELECT substr(timestamp,1,10) AS date, substr(timestamp,12,5) AS time, cat_name AS animal, kind AS kind,
          bristol AS bristol, details AS details, location AS location, notes AS notes,
          json_array_length(COALESCE(NULLIF(images,''),'[]')) AS photos, created_by_name AS entered_by
          FROM findings ORDER BY timestamp DESC, id DESC"""),
    _t("medication.csv",
       ["date", "time", "animal", "medication", "dose", "with_food", "notes", "batch_id", "entered_by"],
       """SELECT substr(timestamp,1,10) AS date, substr(timestamp,12,5) AS time, cat_name AS animal,
          med_name AS medication, dose AS dose, with_food AS with_food, notes AS notes, batch_id AS batch_id,
          created_by_name AS entered_by FROM med_logs ORDER BY timestamp DESC, id DESC"""),
    _t("measurements.csv",
       ["date", "time", "animal", "field", "unit", "value", "notes", "entered_by"],
       """SELECT substr(v.ts,1,10) AS date, substr(v.ts,12,5) AS time, COALESCE(c.name,'') AS animal,
          COALESCE(f.name,'') AS field, COALESCE(f.unit,'') AS unit, CAST(v.value AS TEXT) AS value,
          v.note AS notes, v.created_by_name AS entered_by
          FROM health_values v LEFT JOIN cats c ON c.id = v.cat_id LEFT JOIN health_fields f ON f.id = v.field_id
          ORDER BY v.ts DESC, v.id DESC"""),
    _t("vaccinations.csv",
       ["animal", "vaccine", "date_given", "valid_until", "no_expiry", "planned_date", "entered_by"],
       """SELECT COALESCE(c.name,'') AS animal, v.vaccine_name AS vaccine, v.date_given AS date_given,
          v.valid_until AS valid_until, COALESCE(v.no_expiry,0) AS no_expiry, v.planned_date AS planned_date,
          v.created_by_name AS entered_by
          FROM vaccinations v LEFT JOIN cats c ON c.id = v.cat_id
          ORDER BY COALESCE(v.date_given, v.planned_date, ''), v.id"""),
    _t("treatments.csv",
       ["animal", "title", "start_time", "end_time", "interval_hours", "active", "notes", "entered_by"],
       """SELECT COALESCE(c.name,'') AS animal, t.title AS title, t.start_timestamp AS start_time,
          t.end_timestamp AS end_time, t.interval_hours AS interval_hours, t.is_active AS active, t.notes AS notes,
          t.created_by_name AS entered_by
          FROM treatments t LEFT JOIN cats c ON c.id = t.cat_id ORDER BY t.start_timestamp DESC, t.id DESC"""),
    _t("treatment_log.csv",
       ["animal", "treatment", "date", "time", "type", "comment", "entered_by"],
       """SELECT COALESCE(c.name,'') AS animal, t.title AS treatment, substr(l.timestamp,1,10) AS date,
          substr(l.timestamp,12,5) AS time, l.log_type AS type, l.value_comment AS comment,
          l.created_by_name AS entered_by
          FROM treatment_logs l LEFT JOIN treatments t ON t.id = l.treatment_id LEFT JOIN cats c ON c.id = t.cat_id
          ORDER BY l.timestamp DESC, l.id DESC"""),
    _t("context_events.csv",
       ["date", "time", "animal", "event_type", "title", "notes", "entered_by"],
       """SELECT substr(e.timestamp,1,10) AS date, substr(e.timestamp,12,5) AS time,
          COALESCE(c.name, 'Haushalt') AS animal, e.event_type AS event_type, e.title AS title,
          e.notes AS notes, e.created_by_name AS entered_by
          FROM context_events e LEFT JOIN cats c ON c.id = e.animal_id
          ORDER BY e.timestamp DESC, e.id DESC"""),
]


def build_zip() -> bytes:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    buf = io.BytesIO()
    try:
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
            for t in TABLES:
                out = io.StringIO()
                out.write("\ufeff")   # BOM für Excel
                w = csv.writer(out, delimiter=";")
                w.writerow(t["cols"])
                for r in conn.execute(t["sql"]):
                    w.writerow([r[c] for c in t["cols"]])
                z.writestr(t["file"], out.getvalue().encode("utf-8"))
    finally:
        conn.close()
    return buf.getvalue()
