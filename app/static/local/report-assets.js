/* GENERIERT von tools/gen-local-schema.py aus app/report.py und app/export_all.py – nicht von Hand ändern.
   Neu erzeugen: python tools/gen-local-schema.py */
window.LOCAL_REPORT = {
 "css": "\n:root{--bg:#fbf5ee;--card:#fffdfa;--ink:#2d2420;--mut:#85746a;--line:#eddfd2;--acc:#c8563a;--onacc:#fff;--accs:#fbe6dd;\n--good:#3f8f5f;--goods:#e1f1e3;--ok:#5a7fb8;--oks:#e5edf8;--bad:#c2453b;--bads:#fbe3df;--hg1:#f9dcc7;--hg2:#f6cfd3}\n@page{size:A4 portrait;margin:12mm}\n*{box-sizing:border-box}\nhtml{-webkit-print-color-adjust:exact;print-color-adjust:exact}\nbody{font:500 12px/1.45 Inter,system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif;color:var(--ink);background:var(--bg);margin:0;padding:18px;-webkit-font-smoothing:antialiased}\n.wrap{max-width:900px;margin:0 auto}\nh1,h2,h3{font-family:Fraunces,Georgia,serif;font-weight:600;margin:0;color:var(--ink)}\n.no-print{background:var(--card);border:1px solid var(--line);color:var(--ink);padding:10px 14px;border-radius:16px;margin:0 auto 16px;max-width:900px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}\n.no-print .hint{color:var(--mut);margin-left:8px}\n.btn{background:var(--acc);color:var(--onacc);border:0;padding:9px 14px;border-radius:12px;font:600 12px Inter,system-ui,sans-serif;cursor:pointer}\n.btn.gh{background:var(--accs);color:var(--acc)}\n.hero{position:relative;overflow:hidden;min-height:112px;padding:20px 140px 18px 22px;border-radius:22px;background:linear-gradient(135deg,var(--hg1),var(--hg2));border:1px solid var(--line);margin-bottom:16px}\n.hero h1{font-size:24px;line-height:1.15}\n.hero .meta{color:var(--ink);opacity:.75;margin-top:6px;font-size:12px}\n.hero .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}\n.hero .cat{position:absolute;right:20px;bottom:-2px;width:96px;height:72px}\n.chip{display:inline-block;padding:3px 10px;border-radius:999px;background:rgba(255,253,250,.75);border:1px solid var(--line);font-weight:600;font-size:11px}\nh2{font-size:16px;margin:20px 0 10px}\n.meta{color:var(--mut);font-size:11.5px;margin-bottom:12px}\n.kpi-grid{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:16px}\n.kpi{flex:1 1 120px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 13px}\n.kpi .label{font-size:11px;color:var(--mut)}\n.kpi .val{font:600 21px/1.2 Fraunces,Georgia,serif;margin-top:2px}\n.kpi .val small{font:500 11px Inter,sans-serif;color:var(--mut)}\ntable{width:100%;border-collapse:separate;border-spacing:0;margin:0 0 14px;font-size:11px;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}\nth,td{padding:7px 9px;text-align:left;vertical-align:top;border-top:1px solid var(--line)}\nthead th{border-top:0;background:var(--accs);color:var(--acc);font-weight:600}\ntr{break-inside:avoid}\n.muted{color:var(--mut)}\n.pill{display:inline-block;padding:2px 9px;border-radius:8px;font-weight:600;font-size:10.5px;white-space:nowrap}\n.pill.good{background:var(--goods);color:var(--good)}.pill.ok{background:var(--oks);color:var(--ok)}\n.pill.bad{background:var(--bads);color:var(--bad)}.pill.neutral{background:#f3ebe2;color:var(--mut)}\n@media print{body{background:#fff;padding:0}.no-print{display:none!important}}\n\nh3{font-size:14px;margin:16px 0 8px;break-after:avoid}\n.pet{margin-bottom:22px}\n.pet+.pet{break-before:page;padding-top:4px}\n.pethead{display:flex;align-items:center;gap:14px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:12px 16px;margin-bottom:6px;break-after:avoid}\n.pethead h2{margin:0;font-size:20px}\n.pethead .sub{color:var(--mut);margin-top:2px}\n.av{flex:none;width:46px;height:46px;display:block}\n.sum{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 8px}\n.nw{white-space:nowrap}\n.fields{display:grid;grid-template-columns:1fr 1fr;gap:10px;align-items:start}\n.fcard{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:11px 13px;break-inside:avoid}\n.fcard h4{margin:0 0 4px;font:600 13px Fraunces,Georgia,serif}\n.fcard .big{font:600 22px Fraunces,Georgia,serif}\n.fcard .stats{display:flex;flex-wrap:wrap;gap:4px 12px;color:var(--mut);font-size:10.5px;margin-top:2px}\n.spark{display:block;width:100%;height:auto;margin:6px 0}\n.fcard table{margin:6px 0 0;font-size:10.5px;border-radius:8px}\n.fcard th,.fcard td{padding:4px 7px}\n.foot{color:var(--mut);font-size:10.5px;text-align:center;margin:18px 0 0}\n@media (max-width:640px){.fields{grid-template-columns:1fr}.hero{padding-right:22px}.hero .cat{display:none}}\n@media print{.fields{grid-template-columns:1fr 1fr}.hero .cat{display:block}}\n\n.emerg{border:2px solid var(--bad);background:var(--bads);border-radius:14px;padding:10px 14px;margin:0 0 12px;break-inside:avoid}\n.emerg h3{margin:0 0 6px;font-size:13px;color:var(--bad)}.ek{font-size:11.5px;white-space:pre-wrap;margin-top:2px}\n",
 "fontLink": "<link href=\"https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600;700&display=swap\" rel=\"stylesheet\"><link rel=\"icon\" type=\"image/svg+xml\" href=\"/static/favicon.svg?v=2\"><link rel=\"shortcut icon\" href=\"/favicon.ico\">",
 "heroCat": "<svg class='cat' viewBox='0 0 120 90' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'><path d='M20 90V46C20 34 24 24 30 18L28 4L46 14C54 12 66 12 74 14L92 4L90 18C96 24 100 34 100 46V90Z' fill='#fff1e4'/><path d='M33 14l1 6-5 3zM87 14l-1 6 5 3z' fill='#f3b9a6'/><path d='M38 52q5-7 11 0M71 52q5-7 11 0' fill='none' stroke='#5a3a2e' stroke-width='3' stroke-linecap='round'/><path d='M55 61h10l-5 6z' fill='#d9674a'/><path d='M60 67q-3 5-9 3M60 67q3 5 9 3' fill='none' stroke='#5a3a2e' stroke-width='2.4' stroke-linecap='round'/><path d='M22 58l-14-3M22 64l-14 3M98 58l14-3M98 64l14 3' stroke='#5a3a2e' stroke-width='1.8' stroke-linecap='round'/><circle cx='34' cy='62' r='6' fill='#f7b8a8' opacity='.6'/><circle cx='86' cy='62' r='6' fill='#f7b8a8' opacity='.6'/></svg>",
 "txt": {
  "de": {
   "title": "Bericht",
   "created": "Erstellt am",
   "period": "Zeitraum",
   "animals": "Tiere",
   "kinds": {
    "food": "Futter",
    "snack": "Snacks",
    "drink": "Getränke",
    "meds": "Präparate",
    "vomit": "Spucken",
    "stool": "Kot",
    "finding": "Auffälligkeiten",
    "health": "Messwerte",
    "hgraph": "Gesundheitsgraphen",
    "vacc": "Impfstatus",
    "treat": "Behandlungen"
   },
   "vet": "Tierarzt",
   "health_title": "Gesundheit",
   "v_vaccine": "Impfung",
   "v_given": "Gegeben",
   "v_until": "Gültig bis",
   "v_status": "Status",
   "v_valid": "gültig",
   "v_soon": "läuft bald ab",
   "v_expired": "abgelaufen",
   "v_none": "Keine Impfungen eingetragen.",
   "v_days_left": "noch {n} Tage",
   "v_days_ago": "seit {n} Tagen",
   "fkind": {
    "skin": "Haut",
    "wound": "Wunde",
    "ear": "Ohren",
    "other": "Sonstiges"
   },
   "flags": {
    "blood": "Blut",
    "mucus": "Schleim",
    "worms": "Würmer"
   },
   "bristol_l": [
    "Harte, einzelne Klümpchen",
    "Klumpige Wurst",
    "Wurst mit Rissen",
    "Glatte, weiche Wurst",
    "Weiche Klümpchen",
    "Breiig",
    "Flüssig"
   ],
   "bristol": "Bristol",
   "location": "Stelle",
   "photos": "Fotos",
   "detail": "Details",
   "t_active": "aktiv",
   "t_done": "abgeschlossen",
   "t_start": "Start",
   "t_end": "Ende",
   "t_interval": "Intervall",
   "t_every": "alle {n} Std.",
   "t_none_interval": "kein festes Intervall",
   "t_notes": "Anweisungen",
   "t_type": "Art",
   "t_desc": "Beschreibung",
   "t_nologs": "Keine Log-Einträge.",
   "t_logs": "Einträge",
   "med": "Präparat",
   "dose": "Dosis",
   "with_food": "mit Fütterung",
   "species": {
    "cat": "Katze",
    "dog": "Hund"
   },
   "born": "geboren am",
   "age": "Alter am Exporttag",
   "no_birthday": "Geburtstag nicht eingetragen",
   "unknown": "Unbekannt",
   "unknown_note": "Spuck-Ereignisse ohne Tierzuordnung",
   "time": "Zeitpunkt",
   "item": "Hersteller & Sorte",
   "rating": "Bewertung",
   "note": "Notiz",
   "category": "Kategorie",
   "before": "Davor gefüttert (12 h, ohne Getränke)",
   "none_before": "keine Mahlzeit gefunden",
   "none_entries": "Keine Einträge im Zeitraum.",
   "no_values": "Keine Werte im Zeitraum.",
   "last_known": "Zuletzt gemessen",
   "value": "Wert",
   "last": "Zuletzt",
   "change": "Veränderung",
   "min": "Min",
   "max": "Max",
   "count": "Messungen",
   "entries": [
    "Eintrag",
    "Einträge"
   ],
   "scale": "Bewertungsskala",
   "print_btn": "🖨️ Als PDF speichern / Drucken",
   "close": "Schließen",
   "hint": "Wähle im Druckdialog „Als PDF speichern“.",
   "days": "Tage",
   "years": [
    "Jahr",
    "Jahre"
   ],
   "months": [
    "Monat",
    "Monate"
   ],
   "day_words": [
    "Tag",
    "Tage"
   ],
   "footer": "Dient der Dokumentation und ersetzt keine tierärztliche Beratung.",
   "relevant": "futterrelevant",
   "timeline": "Zeitverlauf",
   "details": "Details",
   "total": "gesamt",
   "dfmt": "%d.%m.%Y %H:%M",
   "dshort": "%d.%m.%Y"
  },
  "en": {
   "title": "Report",
   "created": "Created on",
   "period": "Period",
   "animals": "Animals",
   "kinds": {
    "food": "Food",
    "snack": "Snacks",
    "drink": "Drinks",
    "meds": "Medication",
    "vomit": "Vomiting",
    "stool": "Stool",
    "finding": "Observations",
    "health": "Measurements",
    "hgraph": "Health charts",
    "vacc": "Vaccinations",
    "treat": "Treatments"
   },
   "vet": "Vet",
   "health_title": "Health",
   "v_vaccine": "Vaccine",
   "v_given": "Given",
   "v_until": "Valid until",
   "v_status": "Status",
   "v_valid": "valid",
   "v_soon": "expires soon",
   "v_expired": "expired",
   "v_none": "No vaccinations recorded.",
   "v_days_left": "{n} days left",
   "v_days_ago": "{n} days ago",
   "fkind": {
    "skin": "Skin",
    "wound": "Wound",
    "ear": "Ears",
    "other": "Other"
   },
   "flags": {
    "blood": "Blood",
    "mucus": "Mucus",
    "worms": "Worms"
   },
   "bristol_l": [
    "Hard lumps",
    "Lumpy sausage",
    "Sausage with cracks",
    "Smooth, soft sausage",
    "Soft blobs",
    "Mushy",
    "Liquid"
   ],
   "bristol": "Bristol",
   "location": "Location",
   "photos": "Photos",
   "detail": "Details",
   "t_active": "active",
   "t_done": "completed",
   "t_start": "Start",
   "t_end": "End",
   "t_interval": "Interval",
   "t_every": "every {n} h",
   "t_none_interval": "no fixed interval",
   "t_notes": "Instructions",
   "t_type": "Type",
   "t_desc": "Description",
   "t_nologs": "No log entries.",
   "t_logs": "entries",
   "med": "Medication",
   "dose": "Dose",
   "with_food": "with feeding",
   "species": {
    "cat": "Cat",
    "dog": "Dog"
   },
   "born": "born on",
   "age": "Age on export day",
   "no_birthday": "Birthday not set",
   "unknown": "Unknown",
   "unknown_note": "Vomiting incidents without an assigned animal",
   "time": "Time",
   "item": "Brand & variety",
   "rating": "Rating",
   "note": "Notes",
   "category": "Category",
   "before": "Fed before (12 h, excl. drinks)",
   "none_before": "no meal found",
   "none_entries": "No entries in this period.",
   "no_values": "No values in this period.",
   "last_known": "Last measured",
   "value": "Value",
   "last": "Latest",
   "change": "Change",
   "min": "Min",
   "max": "Max",
   "count": "Measurements",
   "entries": [
    "entry",
    "entries"
   ],
   "scale": "Rating scale",
   "print_btn": "🖨️ Save as PDF / Print",
   "close": "Close",
   "hint": "Choose “Save as PDF” in the print dialog.",
   "days": "days",
   "years": [
    "year",
    "years"
   ],
   "months": [
    "month",
    "months"
   ],
   "day_words": [
    "day",
    "days"
   ],
   "footer": "For documentation only; does not replace veterinary advice.",
   "relevant": "food-related",
   "timeline": "Timeline",
   "details": "Details",
   "total": "total",
   "dfmt": "%Y-%m-%d %H:%M",
   "dshort": "%Y-%m-%d"
  }
 },
 "extra": {
  "de": {
   "lifestyle": {
    "indoor": "Hauskatze",
    "occasional": "Hauskatze (gelegentlich Freigang)",
    "outdoor": "Freigänger"
   },
   "emerg": "Notfall-Info",
   "allergies": "Allergien / Unverträglichkeiten",
   "conditions": "Chronische Diagnosen / Vorerkrankungen",
   "permanent_meds": "Dauerhafte Medikation & Hinweise",
   "v_planned": "geplant",
   "v_noexp": "kein Ablauf"
  },
  "en": {
   "lifestyle": {
    "indoor": "Indoor cat",
    "occasional": "Mostly indoor (occasional outdoor)",
    "outdoor": "Outdoor cat"
   },
   "emerg": "Emergency info",
   "allergies": "Allergies / intolerances",
   "conditions": "Chronic diagnoses / pre-existing conditions",
   "permanent_meds": "Permanent medication & notes",
   "v_planned": "planned",
   "v_noexp": "no expiry"
  }
 },
 "enVomit": {
  "food": "Undigested Food",
  "bile_grass": "Bile / Foam / Grass",
  "hairball": "Hairball",
  "other": "Other / Unclear"
 },
 "kindDe": {
  "food": "Futter",
  "snack": "Snack",
  "drink": "Getränk"
 },
 "kindEn": {
  "food": "Food",
  "snack": "Snack",
  "drink": "Drink"
 },
 "exportAll": [
  {
   "file": "animals.csv",
   "cols": [
    "name",
    "species",
    "birthday",
    "breed",
    "gender",
    "color",
    "markings",
    "lifestyle",
    "chip_number",
    "chip_date",
    "chip_location",
    "allergies",
    "conditions",
    "permanent_meds",
    "attending_doctor",
    "vet_clinic"
   ],
   "sql": "SELECT c.name AS name, COALESCE(c.species,'cat') AS species, c.birthday AS birthday, c.breed AS breed, c.gender_fixed AS gender, c.color AS color, c.markings AS markings, c.lifestyle AS lifestyle, c.chip_number AS chip_number, c.chip_date AS chip_date, c.chip_location AS chip_location, c.allergies AS allergies, c.conditions AS conditions, c.permanent_meds AS permanent_meds, c.attending_doctor AS attending_doctor, v.name AS vet_clinic FROM cats c LEFT JOIN vet_clinics v ON v.id = c.vet_clinic_id ORDER BY c.sort, c.id"
  },
  {
   "file": "feedings.csv",
   "cols": [
    "date",
    "time",
    "batch_id",
    "kind",
    "manufacturer",
    "variety",
    "animal",
    "rating",
    "rating_label",
    "notes",
    "entered_by"
   ],
   "sql": "SELECT substr(f.timestamp,1,10) AS date, substr(f.timestamp,12,5) AS time, f.batch_id AS batch_id, COALESCE(f.kind,'food') AS kind, f.manufacturer_name AS manufacturer, f.food_name AS variety, f.cat_name AS animal, f.rating AS rating, COALESCE(r.label, CAST(f.rating AS TEXT)) AS rating_label, f.notes AS notes, f.created_by_name AS entered_by FROM feedings f LEFT JOIN rating_levels r ON r.score = f.rating ORDER BY f.timestamp DESC, f.id DESC"
  },
  {
   "file": "vomiting.csv",
   "cols": [
    "date",
    "time",
    "animal",
    "category",
    "food_related",
    "notes",
    "has_photo",
    "entered_by"
   ],
   "sql": "SELECT substr(v.timestamp,1,10) AS date, substr(v.timestamp,12,5) AS time, v.cat_name AS animal, COALESCE(t.label, COALESCE(v.vomit_type,'food')) AS category, CASE WHEN COALESCE(t.relevant,1) = 1 THEN 1 ELSE 0 END AS food_related, v.notes AS notes, CASE WHEN v.image_path IS NULL OR v.image_path = '' THEN 0 ELSE 1 END AS has_photo, v.created_by_name AS entered_by FROM vomits v LEFT JOIN vomit_types t ON t.key = COALESCE(v.vomit_type,'food') ORDER BY v.timestamp DESC, v.id DESC"
  },
  {
   "file": "stool_findings.csv",
   "cols": [
    "date",
    "time",
    "animal",
    "kind",
    "bristol",
    "details",
    "location",
    "notes",
    "photos",
    "entered_by"
   ],
   "sql": "SELECT substr(timestamp,1,10) AS date, substr(timestamp,12,5) AS time, cat_name AS animal, kind AS kind, bristol AS bristol, details AS details, location AS location, notes AS notes, json_array_length(COALESCE(NULLIF(images,''),'[]')) AS photos, created_by_name AS entered_by FROM findings ORDER BY timestamp DESC, id DESC"
  },
  {
   "file": "medication.csv",
   "cols": [
    "date",
    "time",
    "animal",
    "medication",
    "dose",
    "with_food",
    "notes",
    "batch_id",
    "entered_by"
   ],
   "sql": "SELECT substr(timestamp,1,10) AS date, substr(timestamp,12,5) AS time, cat_name AS animal, med_name AS medication, dose AS dose, with_food AS with_food, notes AS notes, batch_id AS batch_id, created_by_name AS entered_by FROM med_logs ORDER BY timestamp DESC, id DESC"
  },
  {
   "file": "measurements.csv",
   "cols": [
    "date",
    "time",
    "animal",
    "field",
    "unit",
    "value",
    "notes",
    "entered_by"
   ],
   "sql": "SELECT substr(v.ts,1,10) AS date, substr(v.ts,12,5) AS time, COALESCE(c.name,'') AS animal, COALESCE(f.name,'') AS field, COALESCE(f.unit,'') AS unit, CAST(v.value AS TEXT) AS value, v.note AS notes, v.created_by_name AS entered_by FROM health_values v LEFT JOIN cats c ON c.id = v.cat_id LEFT JOIN health_fields f ON f.id = v.field_id ORDER BY v.ts DESC, v.id DESC"
  },
  {
   "file": "vaccinations.csv",
   "cols": [
    "animal",
    "vaccine",
    "date_given",
    "valid_until",
    "no_expiry",
    "planned_date",
    "entered_by"
   ],
   "sql": "SELECT COALESCE(c.name,'') AS animal, v.vaccine_name AS vaccine, v.date_given AS date_given, v.valid_until AS valid_until, COALESCE(v.no_expiry,0) AS no_expiry, v.planned_date AS planned_date, v.created_by_name AS entered_by FROM vaccinations v LEFT JOIN cats c ON c.id = v.cat_id ORDER BY COALESCE(v.date_given, v.planned_date, ''), v.id"
  },
  {
   "file": "treatments.csv",
   "cols": [
    "animal",
    "title",
    "start_time",
    "end_time",
    "interval_hours",
    "active",
    "notes",
    "entered_by"
   ],
   "sql": "SELECT COALESCE(c.name,'') AS animal, t.title AS title, t.start_timestamp AS start_time, t.end_timestamp AS end_time, t.interval_hours AS interval_hours, t.is_active AS active, t.notes AS notes, t.created_by_name AS entered_by FROM treatments t LEFT JOIN cats c ON c.id = t.cat_id ORDER BY t.start_timestamp DESC, t.id DESC"
  },
  {
   "file": "treatment_log.csv",
   "cols": [
    "animal",
    "treatment",
    "date",
    "time",
    "type",
    "comment",
    "entered_by"
   ],
   "sql": "SELECT COALESCE(c.name,'') AS animal, t.title AS treatment, substr(l.timestamp,1,10) AS date, substr(l.timestamp,12,5) AS time, l.log_type AS type, l.value_comment AS comment, l.created_by_name AS entered_by FROM treatment_logs l LEFT JOIN treatments t ON t.id = l.treatment_id LEFT JOIN cats c ON c.id = t.cat_id ORDER BY l.timestamp DESC, l.id DESC"
  }
 ]
};
