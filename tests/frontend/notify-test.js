// Test von local/notify.js mit einem simulierten @capacitor/local-notifications-Plugin (keine Geräte nötig).
process.env.TZ = 'Europe/Berlin';
global.window = global;
const store = {};
global.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
// Wie im Browser: const/let auf oberster Ebene sind KEINE Eigenschaften von window/global (Fehler in Version 1 von notify.js)
require('vm').runInThisContext("const BACKEND = { bundled: true, local: null, cfg: {} }; let LANG = 'de';");
if ('BACKEND' in global || 'LANG' in global) throw new Error('Testaufbau: BACKEND/LANG dürfen keine globalen Eigenschaften sein');
let perm = 'prompt', grant = 'granted', calls = { schedule: 0, cancel: 0 }, pending = [];
const plugin = {
  checkPermissions: async () => ({ display: perm }),
  requestPermissions: async () => { perm = grant; return { display: perm }; },
  checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }),
  changeExactNotificationSetting: async () => ({ exact_alarm: 'granted' }),
  createChannel: async () => {},
  addListener: async () => ({ remove() {} }),
  getPending: async () => ({ notifications: pending.map((n) => ({ id: n.id })) }),
  schedule: async ({ notifications }) => { calls.schedule++; for (const n of notifications) { pending = pending.filter((p) => p.id !== n.id); pending.push(n); } },
  cancel: async ({ notifications }) => { calls.cancel++; const ids = new Set(notifications.map((n) => n.id)); pending = pending.filter((p) => !ids.has(p.id)); }
};
global.Capacitor = { Plugins: { LocalNotifications: plugin } };
require('../../app/static/local/reminders-assets.js');
require('../../app/static/local/reminders.js');
const N = require('../../app/static/local/notify.js');

let fails = 0, checks = 0;
const ok = (c, m) => { checks++; console.log((c ? '  OK  ' : ' FEHL ') + m); if (!c) fails++; };
const p2 = (n) => String(n).padStart(2, '0');
const day = (off) => { const d = new Date(2026, 10, 20 + off); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
const at = (ms) => new Date(ms);
const T = (h, m = 0) => new Date(2026, 10, 20, h, m).getTime();
/* "Zeit vergeht": Alarme, deren Zeit erreicht ist, werden gezeigt und verschwinden aus der Planung */
const advance = (ms) => { N._now = () => ms; pending = pending.filter((n) => n.schedule.at.getTime() > ms); };

function bootstrap(extraFeedings = [], extraVac = []) {
  const feedings = [];
  for (let o = -20; o < 0; o++) for (const [i, hm] of ['08:00', '19:00'].entries()) feedings.push({ id: 100 + o * 3 + i, batch_id: 'b' + o + i, kind: 'food', timestamp: `${day(o)}T${hm}` });
  return {
    profiles: [{ id: 1, name: 'Mia', species: 'cat', birthday: '2021-11-21' }, { id: 2, name: 'Bello', species: 'dog', birthday: '2022-11-20' }],
    feedings: feedings.concat(extraFeedings),
    vaccinations: [{ id: 7, cat_id: 1, vaccine_name: 'Tollwut', date_given: '2025-11-18', valid_until: day(25), planned_date: null }].concat(extraVac),
    treatments: [{ id: 3, cat_id: 1, cat_name: 'Mia', title: 'Zahn-OP', start_timestamp: `${day(-1)}T21:00`, interval_hours: 8, is_active: true, logs: [] }],
    features: { features: {}, setup_done: true }
  };
}
const kinds = () => pending.map((n) => n.extra.kind);
const withKind = (k) => pending.filter((n) => n.extra.kind === k);

(async () => {
  N._now = () => T(8);
  ok(N.available(), 'Plugin erkannt, App-Modus');
  // 1) Aus: nichts passiert
  await N.dataLoaded(bootstrap(), { fromCache: false });
  ok(calls.schedule === 0 && pending.length === 0, 'Schalter aus: nichts geplant');

  // 2) Berechtigung abgelehnt
  grant = 'denied';
  ok((await N.setOn(true)) === false && !N.isOn(), 'Berechtigung abgelehnt: Schalter bleibt aus');
  grant = 'granted';

  // 3) Einschalten + abgeglichene Daten
  ok((await N.setOn(true)) === true && N.isOn(), 'Berechtigung erteilt: Schalter an');
  await N.dataLoaded(bootstrap(), { fromCache: false });
  const ids = pending.map((n) => n.id);
  ok(pending.length > 0 && new Set(ids).size === ids.length, `Alarme geplant (${pending.length}), Kennungen eindeutig`);
  ok(['feed', 'bday', 'vac', 'treat'].every((k) => kinds().includes(k)), 'alle Arten vertreten: ' + [...new Set(kinds())].join(', '));
  ok(pending.every((n) => n.schedule.at instanceof Date && n.schedule.at.getTime() > T(8) && n.schedule.allowWhileIdle && n.channelId === 'reminders'), 'Alle Alarme liegen in der Zukunft, allowWhileIdle, Kanal gesetzt');
  const vac = withKind('vac')[0];
  ok(vac && vac.schedule.at.getTime() === T(9), 'Impf-Erinnerung um 09:00 Ortszeit');
  ok(withKind('feed').some((n) => n.schedule.at.getTime() === T(10)), 'Futter-Erinnerung 2 h nach 08:00');
  const tr0 = withKind('treat').sort((a, b) => a.schedule.at - b.schedule.at)[0];
  ok(tr0 && tr0.schedule.at.getTime() === T(8) + 3000, 'überfällige Behandlung: sofort (in 3 s)');
  const before = pending.length, sc = calls.schedule;

  // 4) Erneutes Berechnen ändert nichts (kein Doppelplanen)
  await N.dataLoaded(bootstrap(), { fromCache: false });
  ok(pending.length === before && calls.schedule === sc, 'erneutes Berechnen: nichts doppelt, nichts neu geplant');

  // 5) Zwischenspeicher-Stand (vor Abgleich): ungültige Alarme weg, keine neuen
  const feedAt10 = withKind('feed').find((n) => n.schedule.at.getTime() === T(10));
  await N.dataLoaded(bootstrap([{ id: 900, batch_id: 'x', kind: 'food', timestamp: `${day(0)}T08:05` }], [{ id: 8, cat_id: 1, vaccine_name: 'Neu', valid_until: day(3) }]), { fromCache: true });
  ok(!pending.some((n) => n.id === feedAt10.id), 'Futter bereits eingetragen: Alarm entfernt (auch vor dem Abgleich)');
  ok(withKind('vac').some((n) => n.extra.key === 'vac|7|30') && withKind('vac').length === 3 && withKind('bday').length >= 1, 'andere gültige Alarme bleiben stehen (Impfstufen 30/7/0, Geburtstag)');
  ok(!pending.some((n) => n.body.includes('Neu')), 'vor dem Abgleich: keine neuen Alarme (neue Impfung)');
  const sc2 = calls.schedule;
  await N.dataLoaded(bootstrap([{ id: 900, batch_id: 'x', kind: 'food', timestamp: `${day(0)}T08:05` }], [{ id: 8, cat_id: 1, vaccine_name: 'Neu', valid_until: day(3) }]), { fromCache: false });
  ok(calls.schedule > sc2 && pending.some((n) => n.body.includes('Neu')), 'nach dem Abgleich: neue Impfung wird geplant');

  // 6) Zeit vergeht: gezeigte Alarme kommen nicht erneut (09:00–12:00-Fenster)
  advance(T(9, 30));
  await N.dataLoaded(bootstrap([{ id: 900, batch_id: 'x', kind: 'food', timestamp: `${day(0)}T08:05` }], [{ id: 8, cat_id: 1, vaccine_name: 'Neu', valid_until: day(3) }]), { fromCache: false });
  ok(!pending.some((n) => n.extra.key === 'vac|7|30') && pending.some((n) => n.extra.key === 'vac|7|7'), 'gezeigte Stufe 30 kommt nicht erneut, spätere Stufen bleiben geplant');
  ok(Object.keys(N.cfg().done).some((k) => k.startsWith('vac|7|30')), 'gezeigte Erinnerung ist als erledigt vermerkt');
  ok(Object.keys(N.cfg().done).includes('bd-day:2|2026') && !pending.some((n) => n.extra.key === 'bd-day:2|2026'), 'Geburtstag von heute (09:00 gezeigt) kommt im Fenster nicht erneut');
  ok(pending.some((n) => n.extra.key === 'bd-day:1|2026' && n.schedule.at.getTime() === T(33)), 'Geburtstag von morgen bleibt für morgen 09:00');

  // 7) Fenster läuft gerade, nichts gezeigt: sofort
  advance(T(10, 0));
  pending = []; const saved = JSON.parse(store.mm_notify); saved.sched = {}; saved.done = {}; store.mm_notify = JSON.stringify(saved);
  await N.dataLoaded(bootstrap(), { fromCache: false });
  const vi = withKind('vac').find((n) => n.extra.key.startsWith('vac|7|'));
  ok(vi && vi.schedule.at.getTime() === T(10) + 3000, 'im laufenden Fenster (09:00–12:00) wird sofort erinnert');

  // 8) Lokaler Modus mit Server-Verbindung: erst nach Abgleich planen
  N.linked = false; BACKEND.local = {}; BACKEND.cfg = { link: { server: 'https://x' } };
  advance(T(8));
  pending = []; saved.sched = {}; saved.done = {}; store.mm_notify = JSON.stringify(saved);
  await N.dataLoaded(bootstrap(), { fromCache: false });
  ok(pending.length === 0, 'verbundener lokaler Modus: vor dem Abgleich nichts geplant');
  N.markSynced(); await N.replan();
  ok(pending.length > 0, 'nach erfolgreichem Abgleich: geplant');
  BACKEND.cfg = {};
  ok(N._synced() === true, 'lokal ohne Verbindung: immer abgeglichen');
  BACKEND.local = null;

  // 9) Schalter "Push-Erinnerungen" in den Funktionen
  const b = bootstrap(); b.features.features = { push: false };
  await N.dataLoaded(b, { fromCache: false });
  ok(pending.length === 0, 'Funktion Erinnerungen aus: alle Alarme entfernt');

  // 10) Test-Benachrichtigung und Ausschalten
  pending = [];
  ok((await N.test('vac')) && pending.length === 1 && pending[0].id === 1999999992 && pending[0].extra.kind === 'test', 'Testbenachrichtigung wird in 2 s geplant');
  await N.dataLoaded(bootstrap(), { fromCache: false });
  ok(pending.length > 0, 'Plan nach Test wieder da');
  await N.setOn(false);
  ok(pending.length === 0 && !N.isOn(), 'Ausschalten entfernt alle Alarme');
  const n2 = calls.schedule;
  await N.dataLoaded(bootstrap(), { fromCache: false });
  ok(calls.schedule === n2 && pending.length === 0, 'ausgeschaltet: kein Planen');
  ok(at(0) && N._idOf('feed|2026-11-20|480') === N._idOf('feed|2026-11-20|480'), 'Kennung ist stabil');

  console.log(fails ? `\n${fails} FEHLER (${checks} Prüfungen)` : `\nalles ok (${checks} Prüfungen)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
