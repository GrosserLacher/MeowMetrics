/* Paritäts- und Controller-Tests für Kalender-Sync (calendar-events.js, calendar.js, qr.js). */
'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '../..');
const calEvents = require(path.join(rootDir, 'app/static/local/calendar-events.js'));
const qr = require(path.join(rootDir, 'app/static/qr.js'));

// 1) Projektions-Parität: Geburtstage (inkl. Schaltjahr), Impf-Deduplizierung, context_events, 90-Tage-Fenster, Ausschlüsse
const sample = {
  profiles: [
    { id: 1, uid: 'c1', name: 'Simsa', birthday: '2020-02-29' },
    { id: 2, uid: 'c2', name: 'BamBam', birthday: '2022-06-15' },
  ],
  vaccinations: [
    { id: 10, uid: 'v10', cat_id: 1, vaccine_name: 'Tollwut', date_given: '2025-01-01', valid_until: '2026-12-20', no_expiry: 0 },
    { id: 11, uid: 'v11', cat_id: 1, vaccine_name: 'Tollwut', date_given: '2026-01-01', valid_until: '2027-01-15', no_expiry: 0 },
    { id: 12, uid: 'v12', cat_id: 1, vaccine_name: 'Katzenschnupfen', planned_date: '2027-01-05', no_expiry: 0 },
    { id: 13, uid: 'v13', cat_id: 1, vaccine_name: 'Grundimmunisierung', date_given: '2026-01-01', no_expiry: 1 },
  ],
  context_events: [
    { id: 20, uid: 'e20', animal_id: 2, event_type: 'vet_visit', title: 'Zahnkontrolle', notes: 'Privat', timestamp: '2027-01-10T14:30', is_all_day: false, sync_to_calendar: true, duration_minutes: 45 },
    { id: 21, uid: 'e21', animal_id: 2, event_type: 'vet_visit', title: 'Tierarztbesuch', notes: '', timestamp: '2027-01-12T12:00', is_all_day: null, sync_to_calendar: true },
    { id: 22, uid: 'e22', animal_id: null, event_type: 'stress', title: 'Umzug', notes: '', timestamp: '2027-01-13T10:00', is_all_day: false, sync_to_calendar: false },
    { id: 23, uid: 'e23', animal_id: 2, event_type: 'vet_visit', title: 'Alt', notes: '', timestamp: '2026-01-01T10:00', is_all_day: false, sync_to_calendar: true },
    { id: 'vac:11', animal_id: 1, event_type: 'vaccination', title: 'Overlay', timestamp: '2027-01-15T09:00', readonly: true, source: 'vaccination', sync_to_calendar: true },
  ],
  treatments: [{ id: 99, cat_id: 1, title: 'Post-OP', start_timestamp: '2026-12-28T08:00', interval_hours: 8, is_active: true }],
  med_logs: [{ id: 100, cat_id: 1, med_name: 'Metacam', timestamp: '2026-12-28T08:00' }],
};

const evs = calEvents.collect(sample, { today: '2026-12-28', lang: 'de', includeNotes: false, tzName: 'Europe/Berlin' });
const bySummary = Object.fromEntries(evs.map((e) => [e.summary, e]));

assert.ok(bySummary['Simsa - Geburtstag (2020)']);
assert.equal(bySummary['Simsa - Geburtstag (2020)'].rrule, 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1');
assert.ok(bySummary['BamBam - Geburtstag (2022)']);
assert.equal(bySummary['BamBam - Geburtstag (2022)'].rrule, 'FREQ=YEARLY');

// Tollwut dedupliziert -> nur 2027-01-15
const rabies = evs.filter((e) => e.summary === 'Simsa - Impfung fällig - Tollwut');
assert.equal(rabies.length, 1);
assert.equal(rabies[0].start, '2027-01-15');
assert.equal(rabies[0].all_day, true);

assert.ok(bySummary['Simsa - Impfung geplant - Katzenschnupfen']);
assert.ok(!evs.some((e) => e.summary.includes('Grundimmunisierung')));
assert.ok(!evs.some((e) => e.summary.includes('Post-OP')));
assert.ok(!evs.some((e) => e.summary.includes('Metacam')));
assert.ok(!evs.some((e) => e.summary.includes('Umzug')));
assert.ok(!evs.some((e) => e.summary.includes('Overlay')));
// Vergangene Termine bleiben erhalten (werden nicht automatisch gelöscht)
assert.ok(bySummary['BamBam - Tierarztbesuch - Alt']);

// Zeit-Termin & Datenschutz
const zahn = bySummary['BamBam - Tierarztbesuch - Zahnkontrolle'];
assert.ok(zahn);
assert.equal(zahn.all_day, false);
assert.equal(zahn.start, '2027-01-10T14:30');
assert.equal(zahn.end, '2027-01-10T15:15');
assert.equal(zahn.description, '');

// Legacy 12:00 ohne is_all_day -> Ganztag, keine Titel-Dopplung
const legacyVet = bySummary['BamBam - Tierarztbesuch'];
assert.ok(legacyVet);
assert.equal(legacyVet.all_day, true);
assert.equal(legacyVet.start, '2027-01-12');
assert.equal(legacyVet.end, '2027-01-13');

// Mit includeNotes: true
const evsNotes = calEvents.collect(sample, { today: '2026-12-28', lang: 'de', includeNotes: true });
assert.equal(evsNotes.find((e) => e.summary === 'BamBam - Tierarztbesuch - Zahnkontrolle').description, 'Privat');

// 2) Offline-QR-Generator
const svgHttps = qr.svg('https://meow.example.org/calendar/abcdef1234567890abcdef1234567890.ics', { size: 200 });
assert.ok(svgHttps.startsWith('<svg ') && svgHttps.includes('</svg>'));
const svgWebcal = qr.svg('webcal://meow.example.org/calendar/abcdef1234567890abcdef1234567890.ics', { size: 200 });
assert.ok(svgWebcal.startsWith('<svg ') && svgWebcal.includes('<path d="M'));

// 3) CalendarSync-Controller: Exklusiv-Logik, Sync-Guard & Deaktivieren
const store = {};
global.localStorage = {
  getItem: (k) => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
};
let syncedPayloads = [];
let disabledCalls = [];
let permGranted = true;
global.BACKEND = { bundled: true, local: true, cfg: { link: null } };
global.LANG = 'de';
global.MMCalendarEvents = calEvents;
global.MMNative = {
  calendarCheckPermission: () => permGranted,
  calendarRequestPermission: () => { global.CalendarSync.onPermissionResult(permGranted); },
  calendarSync: (json) => { syncedPayloads.push(JSON.parse(json)); return JSON.stringify({ inserted: 1, updated: 0, deleted: 0 }); },
  calendarDisable: (del) => { disabledCalls.push(!!del); return JSON.stringify({ ok: true }); },
};

const CS = require(path.join(rootDir, 'app/static/local/calendar.js'));

(async () => {
  // Server-Feed aktiv -> lokaler Sync wird nicht stillschweigend aktiviert
  await CS.dataLoaded({ ...sample, calendar: { enabled: true } }, { fromCache: false });
  const rBlocked = await CS.setMode('local');
  assert.equal(rBlocked.ok, false);
  assert.equal(rBlocked.reason, 'server_feed_active');
  assert.equal(syncedPayloads.length, 0);

  // Expliziter Override aktiviert und synct
  const rOk = await CS.setMode('local', { force: true });
  assert.equal(rOk.ok, true);
  assert.equal(syncedPayloads.length, 1);
  assert.ok(syncedPayloads[0].length >= 5);

  // Deaktivieren mit Kalender löschen
  await CS.setMode('off', { deleteCalendar: true });
  assert.deepEqual(disabledCalls, [true]);
  assert.equal(CS.isLocalOn(), false);

  console.log('calendar-parity.js: OK');
})().catch((e) => { console.error(e); process.exit(1); });
