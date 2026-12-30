// Paritätstest: derselbe Ablauf gegen den Python-Server (HTTP) und die lokale Variante (node:sqlite).
const { createDB } = require('../../app/static/local/db.js');
const LocalAPI = require('../../app/static/local/localapi.js');
const nodeDriver = require('./node-driver.js');
global.window = global;
require('../../app/static/local/schema.js');
require('../../app/static/local/report-assets.js');

const LZ = require('../../app/static/local/zip.js');

const BASE = process.env.SERVER || 'http://127.0.0.1:8123';
let cookie = '', fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log(' FEHL ' + m); } };

// Felder, die nie übereinstimmen können (zufällige Kennungen, Zeitstempel der Sync-Metadaten)
const DROP = new Set(['uid', 'fts', 'cat_uid', 'batch_id', 'created_by_name', 'inventory_updated_at', 'created_at', 'feeding_batch_id']);
const norm = (v) => {
  if (typeof v === 'string') return v.replace(/^(\/uploads\/[a-z]+(?:_\d+)?)_\d{8}_\d{6}(?:_\d{6})?(_\d)?(\.\w+)$/, '$1_*$2$3');
  if (Array.isArray(v)) return v.map(norm);
  if (v && typeof v === 'object') {
    const o = {};
    Object.keys(v).sort().forEach((k) => { if (!DROP.has(k)) o[k] = norm(v[k]); });
    return o;
  }
  return v;
};
const diff = (a, b, path = '') => {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const d = diff(a[k], b[k], path + '/' + k); if (d) return d;
    }
  }
  return `${path}: Server=${JSON.stringify(a)?.slice(0, 120)} lokal=${JSON.stringify(b)?.slice(0, 120)}`;
};

async function server(method, url, json, form) {
  const headers = { Cookie: cookie };
  let body;
  if (form) { body = new FormData(); for (const [k, v] of Object.entries(form)) { if (Array.isArray(v)) v.forEach((x) => body.append(k, x)); else body.append(k, v); } }
  else { headers['Content-Type'] = 'application/json'; if (json !== undefined) body = JSON.stringify(json); }
  const r = await fetch(BASE + url, { method, headers, body });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  let b = null; try { b = await r.json(); } catch (_) {}
  return { status: r.status, body: b };
}

(async () => {
  let r = await server('POST', '/api/setup-admin', { username: 'admin', password: 'geheim1234' });
  if (r.status !== 200) await server('POST', '/api/login', { username: 'admin', password: 'geheim1234' });

  const store = new Map();   // Dateispeicher der lokalen Variante (im Test im Speicher)
  const files = { put: async (n, b) => { store.set(n, b); }, remove: async (n) => { store.delete(n); }, read: async (n) => { if (!store.has(n)) throw new Error('fehlt'); return store.get(n); } };
  const local = LocalAPI.create(createDB(nodeDriver()), window.LOCAL_SCHEMA, files);
  ok(await local.init() === true, 'init legt die Datenbank an');
  ok(await local.init() === false, 'zweites init ändert nichts');

  const localCall = async (method, url, json, form) => {
    try { return { status: 200, body: await local.request(method, url, { json, form }) }; }
    catch (e) { if (e instanceof LocalAPI.HttpError) return { status: e.status, body: { detail: e.detail } }; throw e; }
  };
  const cmp = (name, a, b, tweak) => {
    const na = norm(a.body), nb = norm(b.body);
    if (tweak) { tweak(na); tweak(nb); }
    const d = a.status !== b.status ? `Status Server=${a.status} lokal=${b.status}` : (a.status === 422 ? null : diff(na, nb));
    ok(!d, `${name}${d ? ' → ' + d : ''}`);
  };
  const step = async (name, method, url, json, tweak) => cmp(name, await server(method, url, json), await localCall(method, url, json), tweak);
  const stepM = async (name, method, url, form) => cmp(name, await server(method, url, undefined, form), await localCall(method, url, undefined, form));
  // Runde über die Notiz finden (die Kennungen sind je Seite zufällig)
  const stepB = async (name, method, note, json) => {
    const find = (rows) => { const r = rows.find((x) => x.notes === note); return r ? r.batch_id : 'unbekannt'; };
    const bs = find((await server('GET', '/api/feedings')).body), bl = find((await localCall('GET', '/api/feedings')).body);
    cmp(name, await server(method, '/api/feedings/batch/' + bs, json), await localCall(method, '/api/feedings/batch/' + bl, json));
  };
  // Ab Hier
  const stepBM = async (name, method, note, json) => {   // Medikamenten-Runde über die Notiz finden
    const find = (rows) => { const r = rows.find((x) => x.notes === note); return r ? r.batch_id : 'unbekannt'; };
    const bs = find((await server('GET', '/api/med-logs')).body), bl = find((await localCall('GET', '/api/med-logs')).body);
    cmp(name, await server(method, '/api/med-logs/batch/' + bs, json), await localCall(method, '/api/med-logs/batch/' + bl, json));
  };
  const vtKey = async (label) => {   // Schlüssel einer eigenen Kategorie über die Bezeichnung finden
    const f = (rows) => { const r = rows.find((x) => x.label === label); return r ? r.key : 'unbekannt'; };
    return [f((await server('GET', '/api/vomit-types?include_hidden=true')).body), f((await localCall('GET', '/api/vomit-types?include_hidden=true')).body)];
  };
  const stepVT = async (name, method, label, json) => {
    const [ks, kl] = await vtKey(label);
    cmp(name, await server(method, '/api/vomit-types/' + ks, json), await localCall(method, '/api/vomit-types/' + kl, json));
  };
  const stepVomitType = async (name, label, form) => {   // Spuck-Ereignis anlegen mit eigener Kategorie
    const [ks, kl] = await vtKey(label);
    cmp(name, await server('POST', '/api/vomits', undefined, { ...form, vomit_type: ks }), await localCall('POST', '/api/vomits', undefined, { ...form, vomit_type: kl }));
  };
  const stepVE = async (name, note, label, form) => {   // Spuck-Ereignis über die Notiz finden und bearbeiten
    const idOf = (rows) => { const r = rows.find((x) => x.notes === note); return r ? r.id : 0; };
    const is = idOf((await server('GET', '/api/vomits')).body), il = idOf((await localCall('GET', '/api/vomits')).body);
    const [ks, kl] = await vtKey(label);
    cmp(name, await server('PUT', '/api/vomits/' + is, undefined, { ...form, vomit_type: ks }), await localCall('PUT', '/api/vomits/' + il, undefined, { ...form, vomit_type: kl }));
  };
  const noKey = (o) => { if (o) delete o.key; };
  // Ende

  const noFeatures = (o) => { if (o) delete o.features; };   // Funktions-Schalter sind bewusst nicht identisch

  const canon = (o) => {
    if (!o) return;
    noFeatures(o);
    const fix = (arr) => { const m = {}; arr.forEach((t) => { if (/^c_/.test(t.key)) { m[t.key] = 'c_' + t.label; t.key = m[t.key]; } }); return m; };
    if (Array.isArray(o)) { fix(o); return; }
    if (o.vomit_types) { const m = fix(o.vomit_types); (o.vomits || []).forEach((v) => { if (m[v.vomit_type]) v.vomit_type = m[v.vomit_type]; }); }
  };

  // Dateien: jede referenzierte Datei existiert (Inhalt gleich), entfernte sind weg, lokal bleibt nichts liegen
  const seenS = new Set(), seenL = new Set();
  const refs = (b) => {
    const out = [];
    (b.findings || []).forEach((f) => out.push(...f.images));
    (b.vomits || []).forEach((v) => { if (v.image_path) out.push(v.image_path); });
    (b.profiles || []).forEach((p) => { if (p.photo) out.push(p.photo); });
    return out;
  };
  const getS = (p) => fetch(BASE + p, { headers: { Cookie: cookie } });
  const lname = (p) => p.split('/').pop();
  const filesOk = async (name) => {
    const rs = refs((await server('GET', '/api/bootstrap')).body), rl = refs((await localCall('GET', '/api/bootstrap')).body), probs = [];
    if (rs.length !== rl.length) probs.push(`Verweise Server=${rs.length} lokal=${rl.length}`);
    for (let i = 0; i < rs.length; i++) {
      const r = await getS(rs[i]);
      if (r.status !== 200) { probs.push('Server fehlt ' + rs[i]); continue; }
      seenS.add(rs[i]);
      if (i < rl.length) {
        const lb = store.get(lname(rl[i]));
        if (!lb) probs.push('lokal fehlt ' + rl[i]);
        else if (!Buffer.from(await r.arrayBuffer()).equals(Buffer.from(lb))) probs.push('Inhalt verschieden ' + rs[i]);
      }
    }
    rl.forEach((p) => seenL.add(p));
    for (const p of seenS) if (!rs.includes(p) && (await getS(p)).status !== 404) probs.push('Server Waise ' + p);
    for (const p of seenL) if (!rl.includes(p) && store.has(lname(p))) probs.push('lokal Waise ' + p);
    if (store.size !== rl.length) probs.push(`lokal Speicher=${store.size} Verweise=${rl.length}`);
    ok(!probs.length, `${name}${probs.length ? ' → ' + probs.join('; ') : ''}`);
  };
  const idBy = (rows, note) => { const r = rows.find((x) => x.notes === note); return r ? r.id : 0; };
  const stepVN = async (name, method, note, form) => {   // Spuck-Ereignis über die Notiz finden
    const is = idBy((await server('GET', '/api/vomits')).body, note), il = idBy((await localCall('GET', '/api/vomits')).body, note);
    cmp(name, await server(method, '/api/vomits/' + is, undefined, form), await localCall(method, '/api/vomits/' + il, undefined, form));
  };
  const stepFN = async (name, method, note, json) => {   // Befund über die Notiz finden
    const is = idBy((await server('GET', '/api/findings')).body, note), il = idBy((await localCall('GET', '/api/findings')).body, note);
    cmp(name, await server(method, '/api/findings/' + is, json), await localCall(method, '/api/findings/' + il, json));
  };

  // ---- Lesen ----
  await step('bootstrap', 'GET', '/api/bootstrap', undefined, noFeatures);
  await step('animals', 'GET', '/api/animals');
  await step('profiles', 'GET', '/api/animals/profiles');
  for (const k of ['food', 'snack', 'drink']) await step('catalog ' + k, 'GET', '/api/catalog?kind=' + k);
  await step('catalog ungültig', 'GET', '/api/catalog?kind=x');
  await step('rating-levels', 'GET', '/api/rating-levels');
  await step('vomit-types', 'GET', '/api/vomit-types?include_hidden=true');
  await step('default-drink', 'GET', '/api/default-drink');
  await step('health overview', 'GET', '/api/health/overview');
  await step('vaccine-types', 'GET', '/api/health/vaccine-types');

  const closeFix = (l) => l.forEach((t) => { if (t.end_timestamp && t.end_timestamp >= '2024') t.end_timestamp = 'jetzt'; });
  const canon2 = (o) => { canon(o); if (!o) return; if (Array.isArray(o)) closeFix(o); else if (o.treatments) closeFix(o.treatments); };
  const state = (name) => step(name, 'GET', '/api/bootstrap', undefined, canon2);

  // ---- Tiere ----
  await step('Tier Mia', 'POST', '/api/animals', { name: 'Mia', species: 'cat', birthday: '2020-05-01' });
  await step('Tier Rex', 'POST', '/api/animals', { name: 'Rex', species: 'dog' });
  await step('Tier Nala (getrimmt)', 'POST', '/api/animals', { name: '  Nala  ', birthday: null });
  await step('Tier ohne Name', 'POST', '/api/animals', {});
  await step('Tier leerer Name', 'POST', '/api/animals', { name: '   ' });
  await step('Tier falsche Art', 'POST', '/api/animals', { name: 'X', species: 'bird' });
  await step('Tier Datum Müll', 'POST', '/api/animals', { name: 'X', birthday: 'abc' });
  await step('Tier Datum Zukunft', 'POST', '/api/animals', { name: 'X', birthday: '2999-01-01' });
  await step('Tier Datum 30. Feb', 'POST', '/api/animals', { name: 'X', birthday: '2021-02-30' });
  await step('Tier Datum ohne Nullen', 'POST', '/api/animals', { name: 'X', birthday: '2020-1-5' });
  await step('Tier doppelt', 'POST', '/api/animals', { name: 'Mia' });
  await state('Zustand nach Tieren anlegen');

  await step('Art ändern', 'PUT', '/api/animals/3', { species: 'dog' });
  await step('Art zurück', 'PUT', '/api/animals/3', { species: 'cat' });
  await step('Art ungültig', 'PUT', '/api/animals/3', { species: 'x' });
  await step('Art unbekannte ID', 'PUT', '/api/animals/999', { species: 'cat' });
  await step('Art ohne Feld', 'PUT', '/api/animals/3', {});

  await step('Profil voll', 'PUT', '/api/animals/1/profile', { breed: '  Siam  ', color: 'grau', gender_fixed: 'female_spayed',
    lifestyle: 'indoor', chip_number: '123', chip_date: '2021-01-01', chip_location: 'Nacken', markings: 'weiße Pfote',
    allergies: 'Huhn', conditions: 'x', permanent_meds: 'y', attending_doctor: 'Dr. M', birthday: '2019-03-04', hero_art: 'cat_tabby' });
  await step('Profil Header-Tier ungültig', 'PUT', '/api/animals/1/profile', { hero_art: 'unicorn' });
  await step('Profil Header-Tier none', 'PUT', '/api/animals/1/profile', { hero_art: 'none' });
  await step('Profil Emojis kürzen', 'PUT', '/api/animals/1/profile', { breed: '🐱'.repeat(100) });
  await step('Profil null und leer', 'PUT', '/api/animals/1/profile', { breed: null, color: '', birthday: '' });
  await step('Profil Art Hund', 'PUT', '/api/animals/2/profile', { species: 'dog' });
  await step('Profil leer', 'PUT', '/api/animals/1/profile', {});
  await step('Profil Geschlecht ungültig', 'PUT', '/api/animals/1/profile', { gender_fixed: 'x' });
  await step('Profil Lebensart ungültig', 'PUT', '/api/animals/1/profile', { lifestyle: 'y' });
  await step('Profil zwei Fehler (Reihenfolge)', 'PUT', '/api/animals/1/profile', { lifestyle: 'y', gender_fixed: 'x' });
  await step('Profil Art ungültig', 'PUT', '/api/animals/1/profile', { species: 'bird', birthday: 'x' });
  await step('Profil Chipdatum Zukunft', 'PUT', '/api/animals/1/profile', { chip_date: '2999-01-01' });
  await step('Profil Chipdatum Müll', 'PUT', '/api/animals/1/profile', { chip_date: '01.01.2021' });
  await step('Profil Geburtstag Zukunft', 'PUT', '/api/animals/1/profile', { birthday: '2999-01-01' });
  await step('Profil falscher Typ', 'PUT', '/api/animals/1/profile', { breed: 5 });
  await step('Profil Praxis Müll', 'PUT', '/api/animals/1/profile', { vet_clinic_id: 'abc' });
  await step('Profil Praxis unbekannt', 'PUT', '/api/animals/1/profile', { vet_clinic_id: 5 });
  await step('Profil Praxis leeren', 'PUT', '/api/animals/1/profile', { vet_clinic_id: '' });
  await step('Profil unbekanntes Tier', 'PUT', '/api/animals/999/profile', { breed: 'x' });
  await step('Profil Fehler vor 404', 'PUT', '/api/animals/999/profile', { gender_fixed: 'x' });
  await state('Zustand nach Profil');

  await step('Sortierung Rex nach vorn', 'PUT', '/api/animals/2/sort', { position: 1 });
  await step('Sortierung ans Ende', 'PUT', '/api/animals/2/sort', { position: 99 });
  await step('Sortierung 0', 'PUT', '/api/animals/3/sort', { position: 0 });
  await step('Sortierung negativ', 'PUT', '/api/animals/1/sort', { position: -5 });
  await step('Sortierung unbekannt', 'PUT', '/api/animals/999/sort', { position: 1 });
  await step('Sortierung ohne Position', 'PUT', '/api/animals/1/sort', {});

  await step('Umbenennen', 'PUT', '/api/cats/3', { name: '  Nalaa ' });
  await step('Umbenennen leer', 'PUT', '/api/cats/3', { name: ' ' });
  await step('Umbenennen unbekannt', 'PUT', '/api/cats/999', { name: 'Q' });
  await step('Umbenennen doppelt', 'PUT', '/api/cats/3', { name: 'Mia' });
  await step('Umbenennen ohne Name', 'PUT', '/api/cats/3', {});
  await step('Tiere (alt) lesen', 'GET', '/api/cats');
  await step('Tier löschen', 'DELETE', '/api/cats/2');
  await step('Tier löschen unbekannt', 'DELETE', '/api/cats/999');
  await state('Zustand nach Tieren');

  // ---- Katalog ----
  await step('Hersteller Testfutter', 'POST', '/api/catalog/manufacturers', { name: 'Testfutter', kind: 'food' });
  await step('Hersteller doppelt', 'POST', '/api/catalog/manufacturers', { name: 'Testfutter', kind: 'food' });
  await step('Hersteller gleicher Name, andere Art', 'POST', '/api/catalog/manufacturers', { name: 'Testfutter', kind: 'snack' });
  await step('Hersteller Getränk (getrimmt)', 'POST', '/api/catalog/manufacturers', { name: '  Getränkehaus ', kind: 'drink' });
  await step('Hersteller ohne Art', 'POST', '/api/catalog/manufacturers', { name: 'Ohneart' });
  await step('Hersteller Beispieldaten doppelt', 'POST', '/api/catalog/manufacturers', { name: "MAC's" });
  await step('Hersteller falsche Art', 'POST', '/api/catalog/manufacturers', { name: 'X', kind: 'x' });
  await step('Hersteller leer', 'POST', '/api/catalog/manufacturers', { name: '' });
  await step('Hersteller ohne Name', 'POST', '/api/catalog/manufacturers', {});

  await step('Sorte Huhn', 'POST', '/api/foods', { manufacturer_id: 6, name: 'Huhn' });
  await step('Sorte doppelt', 'POST', '/api/foods', { manufacturer_id: 6, name: 'Huhn' });
  await step('Sorte Rind (getrimmt)', 'POST', '/api/foods', { manufacturer_id: 6, name: '  Rind ' });
  await step('Sorte bei anderem Hersteller', 'POST', '/api/foods', { manufacturer_id: 7, name: 'Huhn' });
  await step('Sorte leer', 'POST', '/api/foods', { manufacturer_id: 6, name: '' });
  await step('Sorte ohne Hersteller', 'POST', '/api/foods', { name: 'X' });
  await step('Sorte umbenennen doppelt', 'PUT', '/api/foods/15', { manufacturer_id: 6, name: 'Huhn' });
  await step('Sorte umbenennen', 'PUT', '/api/foods/14', { manufacturer_id: 6, name: 'Ente' });
  await step('Sorte verschieben', 'PUT', '/api/foods/14', { manufacturer_id: 9, name: 'Ente' });
  await step('Sorte umbenennen leer', 'PUT', '/api/foods/14', { manufacturer_id: 9, name: ' ' });
  await step('Sorte umbenennen unbekannt', 'PUT', '/api/foods/999', { manufacturer_id: 6, name: 'Q' });

  await step('Hersteller umbenennen', 'PUT', '/api/manufacturers/6', { name: 'Testfutter2' });
  await step('Hersteller umbenennen, andere Art', 'PUT', '/api/manufacturers/7', { name: 'Testfutter2' });
  await step('Hersteller umbenennen doppelt', 'PUT', '/api/manufacturers/6', { name: "MAC's" });
  await step('Hersteller umbenennen leer', 'PUT', '/api/manufacturers/6', { name: '' });
  await step('Hersteller umbenennen unbekannt', 'PUT', '/api/manufacturers/999', { name: 'Q' });
  await step('Hersteller umbenennen ohne Name', 'PUT', '/api/manufacturers/6', {});
  for (const k of ['food', 'snack', 'drink']) await step('Katalog ' + k, 'GET', '/api/catalog?kind=' + k);
  await step('Hersteller lesen', 'GET', '/api/manufacturers');
  await step('Sorten lesen', 'GET', '/api/foods');

  await step('Sorte löschen', 'DELETE', '/api/foods/16');
  await step('Sorte löschen unbekannt', 'DELETE', '/api/foods/999');
  await step('Hersteller löschen (mit Sorten)', 'DELETE', '/api/manufacturers/6');
  await step('Hersteller löschen unbekannt', 'DELETE', '/api/manufacturers/999');
  await state('Endzustand');

  // ---- Fütterungen ----
  const F = (o) => ({ manufacturer_id: 1, food_id: 1, timestamp: '2026-11-01T08:00', kind: 'food', ...o });
  await step('Fütterung A', 'POST', '/api/feedings', F({ cat_ratings: { Mia: 3, Nalaa: 2 }, notes: 'A' }));
  await step('Fütterung B (Snack)', 'POST', '/api/feedings', F({ cat_ratings: { Mia: 1 }, notes: 'B', kind: 'snack', timestamp: '2026-11-01T10:00' }));
  await step('Fütterung C (Art ungültig)', 'POST', '/api/feedings', F({ cat_ratings: { Nalaa: 3 }, notes: 'C', kind: 'x', timestamp: '2026-11-01T12:00' }));
  await step('Fütterung D (Notiz null, unbekanntes Tier)', 'POST', '/api/feedings', F({ cat_ratings: { Phantom: 2 }, notes: null, timestamp: '2026-11-01T13:00' }));
  await step('Fütterung ohne Tiere', 'POST', '/api/feedings', F({ cat_ratings: {} }));
  await step('Fütterung Bewertung 4', 'POST', '/api/feedings', F({ cat_ratings: { Mia: 4 } }));
  await step('Fütterung Bewertung 0', 'POST', '/api/feedings', F({ cat_ratings: { Mia: 0 } }));
  await step('Fütterung Hersteller unbekannt', 'POST', '/api/feedings', F({ cat_ratings: { Mia: 3 }, manufacturer_id: 999 }));
  await step('Fütterung Sorte unbekannt', 'POST', '/api/feedings', F({ cat_ratings: { Mia: 3 }, food_id: 999 }));
  await step('Fütterung ohne Hersteller', 'POST', '/api/feedings', { cat_ratings: { Mia: 3 }, food_id: 1 });
  await step('Fütterung Bewertung Text', 'POST', '/api/feedings', F({ cat_ratings: { Mia: 'x' } }));
  await step('Fütterung falscher Typ', 'POST', '/api/feedings', F({ cat_ratings: [1] }));
  await step('Fütterungen lesen', 'GET', '/api/feedings');
  await state('Zustand nach Fütterungen');

  await stepB('Runde A bearbeiten (Tier raus, neues rein)', 'PUT', 'A', F({ cat_ratings: { Mia: 1, Luna: 2 }, notes: 'A2', kind: 'snack', timestamp: '2026-11-01T08:30' }));
  await state('Zustand nach Bearbeiten');
  await stepB('Runde bearbeiten ohne Tiere', 'PUT', 'A2', F({ cat_ratings: {} }));
  await stepB('Runde bearbeiten Bewertung 9', 'PUT', 'A2', F({ cat_ratings: { Mia: 9 } }));
  await stepB('Runde bearbeiten Hersteller ungültig', 'PUT', 'A2', F({ cat_ratings: { Mia: 1 }, manufacturer_id: 999 }));
  await step('Unbekannte Runde bearbeiten', 'PUT', '/api/feedings/batch/gibtsnicht', F({ cat_ratings: { Mia: 2 }, notes: 'E' }));
  await stepB('Runde löschen', 'DELETE', 'B');
  await step('Unbekannte Runde löschen', 'DELETE', '/api/feedings/batch/gibtsnicht');
  await state('Zustand nach Löschen');

  // ---- Spucken (ohne Foto) ----
  await stepM('Spucken Mia', 'POST', '/api/vomits', { cat_name: 'Mia', vomit_type: 'food', timestamp: '2026-11-01T09:00', notes: 'v1' });
  await stepM('Spucken Galle', 'POST', '/api/vomits', { cat_name: 'Nalaa', vomit_type: 'bile_grass', timestamp: '2026-11-01T20:00', notes: 'v2' });
  await stepM('Spucken Unbekannt', 'POST', '/api/vomits', { cat_name: 'Unbekannt', vomit_type: 'other', timestamp: '2026-11-01T11:00', notes: 'v3' });
  await stepM('Spucken Art ungültig', 'POST', '/api/vomits', { cat_name: 'Mia', vomit_type: 'zzz', timestamp: '2026-11-01T14:00' });
  await stepM('Spucken unbekanntes Tier', 'POST', '/api/vomits', { cat_name: 'Geist', timestamp: '2026-11-02T08:00' });
  await stepM('Spucken ohne Tier', 'POST', '/api/vomits', { timestamp: '2026-11-01T14:00' });
  await stepM('Spucken leeres Tier', 'POST', '/api/vomits', { cat_name: '', timestamp: '2026-11-01T14:00' });
  await step('Spucken lesen', 'GET', '/api/vomits');
  await state('Zustand nach Spucken');
  await stepM('Spucken bearbeiten', 'PUT', '/api/vomits/1', { cat_name: 'Nalaa', vomit_type: 'hairball', timestamp: '2026-11-01T09:30', notes: 'neu' });
  await stepM('Spucken bearbeiten ohne Zeit und Notiz', 'PUT', '/api/vomits/3', { cat_name: 'Mia', vomit_type: 'food' });
  await stepM('Spucken bearbeiten Foto entfernen', 'PUT', '/api/vomits/3', { cat_name: 'Mia', remove_image: '1' });
  await stepM('Spucken bearbeiten unbekannt', 'PUT', '/api/vomits/999', { cat_name: 'Mia' });
  await stepM('Spucken bearbeiten ohne Tier', 'PUT', '/api/vomits/1', { notes: 'x' });
  await step('Spucken löschen', 'DELETE', '/api/vomits/2');
  await step('Spucken löschen unbekannt', 'DELETE', '/api/vomits/999');
  await state('Endzustand 2');

  // ---- Präparate ----
  await step('Präparat 1', 'POST', '/api/meds', { name: 'Tablette A', dose: '1', unit: 'Tablette' });
  await step('Präparat 2 (getrimmt)', 'POST', '/api/meds', { name: ' Paste ', dose: ' 2 ', unit: 'ml' });
  await step('Präparat 3 (Kürzen)', 'POST', '/api/meds', { name: 'Lang', dose: 'x'.repeat(70), unit: 'u'.repeat(40) });
  await step('Präparat doppelt (Groß/Klein)', 'POST', '/api/meds', { name: 'tablette a' });
  await step('Präparat leer', 'POST', '/api/meds', { name: '  ' });
  await step('Präparat ohne Name', 'POST', '/api/meds', {});
  await step('Präparat Dosis falscher Typ', 'POST', '/api/meds', { name: 'Q', dose: 5 });
  await step('Präparate lesen', 'GET', '/api/meds');

  await step('Gabe 1', 'POST', '/api/med-logs', { cat_names: ['Mia', 'Nalaa', ' Mia '], med_id: 1, dose: '1 Tablette', with_food: true, timestamp: '2026-11-01T08:00', notes: 'M1' });
  await step('Gabe 2', 'POST', '/api/med-logs', { cat_names: ['Mia'], med_id: 2, dose: ' 2 ml ', timestamp: '2026-11-01T18:00', notes: ' M2 ' });
  await step('Gabe nur Datum', 'POST', '/api/med-logs', { cat_names: ['Nalaa'], med_id: 1, timestamp: '2026-11-03', notes: null });
  await step('Gabe unbekanntes Tier', 'POST', '/api/med-logs', { cat_names: ['Mia', 'Geist', 'Phantom'], med_id: 1, timestamp: '2026-11-01T08:00' });
  await step('Gabe ohne Tiere', 'POST', '/api/med-logs', { cat_names: [], med_id: 1, timestamp: '2026-11-01T08:00' });
  await step('Gabe nur Leerzeichen', 'POST', '/api/med-logs', { cat_names: ['  '], med_id: 1 });
  await step('Gabe Zeit ungültig', 'POST', '/api/med-logs', { cat_names: ['Mia'], med_id: 1, timestamp: 'xyz' });
  await step('Gabe Zeit 13. Monat', 'POST', '/api/med-logs', { cat_names: ['Mia'], med_id: 1, timestamp: '2026-13-45T99:99' });
  await step('Gabe Fehlerreihenfolge (Zeit vor Präparat)', 'POST', '/api/med-logs', { cat_names: ['Mia'], med_id: 999, timestamp: 'xyz' });
  await step('Gabe Fehlerreihenfolge (Tiere vor Zeit)', 'POST', '/api/med-logs', { cat_names: [], med_id: 999, timestamp: 'xyz' });
  await step('Gabe Präparat unbekannt', 'POST', '/api/med-logs', { cat_names: ['Mia'], med_id: 999, timestamp: '2026-11-01T08:00' });
  await step('Gabe ohne Präparat', 'POST', '/api/med-logs', { cat_names: ['Mia'] });
  await step('Gabe falscher Typ', 'POST', '/api/med-logs', { cat_names: 'Mia', med_id: 1 });
  await step('Gabe with_food Text', 'POST', '/api/med-logs', { cat_names: ['Mia'], med_id: 1, with_food: 'x' });
  await step('Gaben lesen', 'GET', '/api/med-logs');
  await state('Zustand nach Präparaten');

  await step('Präparat umbenennen', 'PUT', '/api/meds/1', { name: 'Tablette B', dose: '2', unit: 'Stück' });
  await step('Präparat umbenennen doppelt', 'PUT', '/api/meds/1', { name: 'Paste' });
  await step('Präparat umbenennen leer', 'PUT', '/api/meds/1', { name: '' });
  await step('Präparat umbenennen unbekannt', 'PUT', '/api/meds/999', { name: 'Gibtsnicht' });
  await step('Präparat umbenennen ohne Name', 'PUT', '/api/meds/1', {});
  await stepBM('Gabe bearbeiten', 'PUT', 'M1', { dose: ' 3 Stück ', with_food: false, timestamp: '2026-11-01T09:00', notes: 'M1b' });
  await stepBM('Gabe bearbeiten Zeit ungültig', 'PUT', 'M1b', { dose: '1', timestamp: 'xyz' });
  await stepBM('Gabe bearbeiten ohne Zeit', 'PUT', 'M1b', { dose: '1' });
  await step('Unbekannte Gabe bearbeiten', 'PUT', '/api/med-logs/batch/gibtsnicht', { dose: '1', timestamp: '2026-11-01T09:00' });
  await step('Unbekannte Gabe, Zeit ungültig', 'PUT', '/api/med-logs/batch/gibtsnicht', { dose: '1', timestamp: 'xyz' });
  await stepBM('Gabe löschen', 'DELETE', 'M2');
  await step('Unbekannte Gabe löschen', 'DELETE', '/api/med-logs/batch/gibtsnicht');
  await step('Präparat ausblenden', 'DELETE', '/api/meds/3');
  await step('Präparat ausblenden unbekannt', 'DELETE', '/api/meds/999');
  await step('Präparat nach Ausblenden wieder anlegen', 'POST', '/api/meds', { name: 'Lang' });
  await step('Präparate lesen 2', 'GET', '/api/meds');
  await state('Zustand nach Präparat-Änderungen');

  // ---- Spuck-Kategorien ----
  await step('Kategorie Zecken', 'POST', '/api/vomit-types', { label: ' Zecken ', emoji: ' 🐛 ', relevant: false }, noKey);
  await step('Kategorie Gras2 (Standardwerte)', 'POST', '/api/vomit-types', { label: 'Gras2' }, noKey);
  await step('Kategorie leer', 'POST', '/api/vomit-types', { label: '  ' });
  await step('Kategorie ohne Bezeichnung', 'POST', '/api/vomit-types', {});
  await step('Kategorie relevant Text', 'POST', '/api/vomit-types', { label: 'Q', relevant: 'x' });
  await step('Kategorien lesen', 'GET', '/api/vomit-types?include_hidden=true', undefined, canon);
  await stepVT('Kategorie bearbeiten', 'PUT', 'Zecken', { label: '  Zecken2  ', emoji: '', relevant: true });
  await step('Standard-Kategorie bearbeiten', 'PUT', '/api/vomit-types/hairball', { label: 'Haarballen!', emoji: '🧶', relevant: true });
  await step('Standard-Kategorie zurück', 'PUT', '/api/vomit-types/hairball', { label: 'Haarballen', emoji: '🧶', relevant: false });
  await step('Kategorie unbekannt bearbeiten', 'PUT', '/api/vomit-types/c_nope', { label: 'Q' });
  await step('Kategorie bearbeiten ohne Bezeichnung', 'PUT', '/api/vomit-types/hairball', {});
  await step('Standard-Kategorie löschen', 'DELETE', '/api/vomit-types/food');
  await step('Standard-Kategorie löschen (other)', 'DELETE', '/api/vomit-types/other');
  await state('Zustand nach Kategorien');
  await stepVomitType('Spucken mit eigener Kategorie', 'Zecken2', { cat_name: 'Mia', timestamp: '2026-11-03T09:00', notes: 'v5' });
  await stepVomitType('Spucken 2 mit eigener Kategorie', 'Gras2', { cat_name: 'Mia', timestamp: '2026-11-03T10:00', notes: 'v6' });
  await stepVT('Kategorie Zecken2 ausblenden', 'DELETE', 'Zecken2');
  await step('Kategorie unbekannt ausblenden', 'DELETE', '/api/vomit-types/c_nope');
  await stepVomitType('Spucken mit ausgeblendeter Kategorie (wird food)', 'Zecken2', { cat_name: 'Mia', timestamp: '2026-11-03T11:00', notes: 'v7' });
  await stepVE('Spucken behält ausgeblendete Kategorie', 'v5', 'Zecken2', { cat_name: 'Mia', notes: 'v5' });
  await stepVE('Spucken auf andere eigene Kategorie', 'v6', 'Gras2', { cat_name: 'Nalaa', timestamp: '2026-11-03T10:30', notes: 'v6' });
  await step('Spucken lesen 2', 'GET', '/api/vomits', undefined, (o) => { if (Array.isArray(o)) o.forEach((v) => { if (/^c_/.test(v.vomit_type)) v.vomit_type = 'c_*'; }); });
  await state('Zustand nach eigenen Kategorien');

  // ---- Bewertungsstufen ----
  const L = (n) => Array.from({ length: n }, (_, i) => ({ score: n - i, label: ' Stufe' + (n - i) + ' ', emoji: i === 0 ? ' 🎉 ' : '' }));
  await step('Stufen 4', 'PUT', '/api/rating-levels', L(4));
  await step('Fütterung mit 4', 'POST', '/api/feedings', F({ cat_ratings: { Mia: 4 }, notes: 'R4', timestamp: '2026-11-04T08:00' }));
  await step('Stufen 3 (4 noch benutzt)', 'PUT', '/api/rating-levels', L(3));
  await stepB('Runde R4 löschen', 'DELETE', 'R4');
  await step('Stufen 3', 'PUT', '/api/rating-levels', L(3));
  await step('Stufen 2 (3 noch benutzt)', 'PUT', '/api/rating-levels', L(2));
  await step('Stufen 1', 'PUT', '/api/rating-levels', L(1));
  await step('Stufen 8', 'PUT', '/api/rating-levels', L(8));
  await step('Stufen 1,2,4', 'PUT', '/api/rating-levels', [{ score: 1, label: 'a' }, { score: 2, label: 'b' }, { score: 4, label: 'c' }]);
  await step('Stufen doppelt', 'PUT', '/api/rating-levels', [{ score: 1, label: 'a' }, { score: 1, label: 'b' }, { score: 2, label: 'c' }]);
  await step('Stufe ohne Namen', 'PUT', '/api/rating-levels', [{ score: 1, label: 'a' }, { score: 2, label: '  ' }]);
  await step('Stufen kein Array', 'PUT', '/api/rating-levels', { score: 1 });
  await step('Stufe ohne Punkte', 'PUT', '/api/rating-levels', [{ label: 'a' }, { score: 2, label: 'b' }]);
  await step('Stufen lesen', 'GET', '/api/rating-levels');
  await state('Zustand nach Stufen');

  // ---- Standardgetränk ----
  await step('Standardgetränk neu', 'PUT', '/api/default-drink', { name: ' Katzenmilch ' });
  await step('Standardgetränk vorhanden (anderer Hersteller)', 'PUT', '/api/default-drink', { name: 'Ente' });
  await step('Standardgetränk leer → Wasser', 'PUT', '/api/default-drink', { name: '   ' });
  await step('Standardgetränk ohne Name', 'PUT', '/api/default-drink', {});
  await step('Standardgetränk lesen', 'GET', '/api/default-drink');
  for (const k of ['drink']) await step('Katalog ' + k + ' 2', 'GET', '/api/catalog?kind=' + k);
  await state('Zustand nach Standardgetränk');

  // ---- Funktionen und Einstellungen ----
  await step('Funktionen lesen', 'GET', '/api/features');
  await step('Funktionen ausschalten', 'PUT', '/api/features', { features: { stool: false, push: false } });
  await step('Funktionen setup_done', 'PUT', '/api/features', { setup_done: true });
  await step('Funktionen leer', 'PUT', '/api/features', {});
  await step('Funktionen unbekannt', 'PUT', '/api/features', { features: { xyz: true, abc: false } });
  await step('Funktionen Text statt Bool', 'PUT', '/api/features', { features: { stool: 'x' } });
  await step('Funktionen kein Objekt', 'PUT', '/api/features', { features: [1] });
  await step('Funktionen an und setup_done aus', 'PUT', '/api/features', { features: { stool: true }, setup_done: false });
  await step('Funktionen lesen 2', 'GET', '/api/features');
  await step('Einstellungen lesen', 'GET', '/api/prefs');
  await step('Einstellungen speichern', 'PUT', '/api/prefs', { a: 1, ui: { x: 'ü', cc: { 1: '#fff' } }, hd: 1 });
  await step('Einstellungen lesen 2', 'GET', '/api/prefs');
  await step('Einstellungen kein Objekt', 'PUT', '/api/prefs', [1]);
  await step('Einstellungen zu groß', 'PUT', '/api/prefs', { a: 'x'.repeat(100001) });
  await step('Einstellungen lesen 3 (unverändert)', 'GET', '/api/prefs');
  await step('Einstellungen leeren', 'PUT', '/api/prefs', {});
  await state('Endzustand 3');

  // ---- Geburtstag ----
  await step('Geburtstag setzen', 'PUT', '/api/health/birthday/1', { birthday: '2019-03-04' });
  await step('Geburtstag leer', 'PUT', '/api/health/birthday/1', { birthday: '' });
  await step('Geburtstag Müll', 'PUT', '/api/health/birthday/1', { birthday: 'abc' });
  await step('Geburtstag Zukunft', 'PUT', '/api/health/birthday/1', { birthday: '2999-01-01' });
  await step('Geburtstag null', 'PUT', '/api/health/birthday/1', { birthday: null });
  await step('Geburtstag ohne Feld', 'PUT', '/api/health/birthday/3', {});
  await step('Geburtstag unbekanntes Tier', 'PUT', '/api/health/birthday/999', { birthday: '2020-01-01' });
  await step('Geburtstag Mia wieder setzen', 'PUT', '/api/health/birthday/1', { birthday: '2018-02-03' });

  // ---- Messfelder ----
  await step('Feld Puls', 'POST', '/api/health/fields', { name: ' Puls ', unit: '  bpm  ' });
  await step('Feld doppelt (Groß/Klein)', 'POST', '/api/health/fields', { name: 'puls' });
  await step('Feld leer', 'POST', '/api/health/fields', { name: '' });
  await step('Feld ohne Name', 'POST', '/api/health/fields', {});
  await step('Feld Einheit kürzen', 'POST', '/api/health/fields', { name: 'Lang', unit: 'x'.repeat(20) });
  await step('Feld Einheit falscher Typ', 'POST', '/api/health/fields', { name: 'Q', unit: 5 });
  await step('Feld umbenennen', 'PUT', '/api/health/fields/3', { name: 'Puls2', unit: '1/min' });
  await step('Feld umbenennen leer', 'PUT', '/api/health/fields/3', { name: ' ' });
  await step('Feld umbenennen unbekannt', 'PUT', '/api/health/fields/999', { name: 'Gibtsnicht' });
  await step('Standardfeld löschen', 'DELETE', '/api/health/fields/1');
  await step('Feld ausblenden', 'DELETE', '/api/health/fields/4');
  await step('Feld ausblenden unbekannt', 'DELETE', '/api/health/fields/999');
  await step('Feld nach Ausblenden wieder anlegen', 'POST', '/api/health/fields', { name: 'Lang' });
  await step('Messfelder lesen', 'GET', '/api/health/overview');

  // ---- Messwerte ----
  await step('Wert 1', 'POST', '/api/health/values', { cat_id: 1, field_id: 2, value: 4.2, ts: '2026-10-01T08:00', note: 'a' });
  await step('Wert 2 (Text als Zahl)', 'POST', '/api/health/values', { cat_id: 1, field_id: 2, value: '4.3', ts: '2026-10-08T08:00', note: null });
  await step('Wert 3 (negativ)', 'POST', '/api/health/values', { cat_id: 3, field_id: 3, value: -5, ts: '2026-10-09T08:00' });
  await step('Wert zu groß', 'POST', '/api/health/values', { cat_id: 1, field_id: 2, value: 1000001, ts: '2026-10-01T08:00' });
  await step('Wert Grenze 1e6', 'POST', '/api/health/values', { cat_id: 1, field_id: 2, value: 1000000, ts: '2026-10-02T08:00' });
  await step('Wert zu groß vor Tierprüfung', 'POST', '/api/health/values', { cat_id: 999, field_id: 999, value: 1e9 });
  await step('Wert Text', 'POST', '/api/health/values', { cat_id: 1, field_id: 2, value: 'abc' });
  await step('Wert fehlt', 'POST', '/api/health/values', { cat_id: 1, field_id: 2 });
  await step('Wert gelöschtes Tier', 'POST', '/api/health/values', { cat_id: 2, field_id: 2, value: 1 });
  await step('Wert unbekanntes Feld', 'POST', '/api/health/values', { cat_id: 1, field_id: 999, value: 1 });
  await step('Werte lesen', 'GET', '/api/health/values');
  await step('Wert löschen', 'DELETE', '/api/health/values/1');
  await step('Wert löschen unbekannt', 'DELETE', '/api/health/values/999');
  await state('Zustand nach Messwerten');

  // ---- Impfpass ----
  await step('Impfung Tollwut', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: ' Tollwut ', date_given: '2026-01-01', valid_until: '2027-01-01' });
  await step('Impfung ohne Ablauf', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: 'Grundimmunisierung', date_given: '2026-01-01', valid_until: '2030-01-01', no_expiry: true });
  await step('Impfung geplant', 'POST', '/api/health/vaccinations', { cat_id: 3, vaccine_name: 'Leukose', planned_date: '2027-05-01', date_given: '2026-01-01', valid_until: '2027-01-01', no_expiry: true });
  await step('Impfung Name kürzen', 'POST', '/api/health/vaccinations', { cat_id: 3, vaccine_name: 'N'.repeat(100), date_given: '  ' });
  await step('Impfung Ablauf vor Datum', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: 'X', date_given: '2026-05-01', valid_until: '2026-04-01' });
  await step('Impfung leerer Name', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: '  ' });
  await step('Impfung Datum Müll', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: 'X', date_given: 'x', valid_until: 'y' });
  await step('Impfung Ablauf Müll', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: 'X', valid_until: 'y' });
  await step('Impfung Plan Müll', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: 'X', planned_date: '2026-02-30' });
  await step('Impfung Name vor Datum', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: '', date_given: 'x' });
  await step('Impfung Datum vor Tier', 'POST', '/api/health/vaccinations', { cat_id: 999, vaccine_name: 'X', date_given: 'x' });
  await step('Impfung Ablauf vor Tier', 'POST', '/api/health/vaccinations', { cat_id: 999, vaccine_name: 'X', date_given: '2026-05-01', valid_until: '2026-04-01' });
  await step('Impfung gelöschtes Tier', 'POST', '/api/health/vaccinations', { cat_id: 2, vaccine_name: 'X' });
  await step('Impfung ohne Tier', 'POST', '/api/health/vaccinations', { vaccine_name: 'X' });
  await step('Impfung no_expiry Text', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: 'X', no_expiry: 'x' });
  await step('Impfung no_expiry null', 'POST', '/api/health/vaccinations', { cat_id: 1, vaccine_name: 'X', no_expiry: null });
  await step('Impfung bearbeiten Ablauf', 'PUT', '/api/health/vaccinations/1', { valid_until: '2028-01-01' });
  await step('Impfung bearbeiten Name', 'PUT', '/api/health/vaccinations/1', { vaccine_name: ' Neu ' });
  await step('Impfung bearbeiten leerer Name', 'PUT', '/api/health/vaccinations/1', { vaccine_name: '' });
  await step('Impfung bearbeiten Datum nach Ablauf', 'PUT', '/api/health/vaccinations/1', { date_given: '2030-01-01' });
  await step('Impfung bearbeiten no_expiry an', 'PUT', '/api/health/vaccinations/1', { no_expiry: true });
  await step('Impfung bearbeiten no_expiry aus', 'PUT', '/api/health/vaccinations/1', { no_expiry: false });
  await step('Impfung bearbeiten no_expiry null', 'PUT', '/api/health/vaccinations/1', { no_expiry: null });
  await step('Impfung bearbeiten Plan setzen', 'PUT', '/api/health/vaccinations/1', { planned_date: '2027-06-01' });
  await step('Impfung bearbeiten Datum null', 'PUT', '/api/health/vaccinations/1', { date_given: null });
  await step('Impfung geplant → gegeben', 'PUT', '/api/health/vaccinations/3', { date_given: '2026-06-01', valid_until: '2027-06-01' });
  await step('Impfung bearbeiten Datum Müll', 'PUT', '/api/health/vaccinations/3', { date_given: 'x' });
  await step('Impfung bearbeiten leer', 'PUT', '/api/health/vaccinations/3', {});
  await step('Impfung bearbeiten unbekannt', 'PUT', '/api/health/vaccinations/999', {});
  await step('Impfung bearbeiten unbekannt + Müll', 'PUT', '/api/health/vaccinations/999', { date_given: 'x' });
  await step('Impfung bearbeiten unbekannt + Ablauf', 'PUT', '/api/health/vaccinations/999', { vaccine_name: 'Q' });
  await step('Impfungen lesen', 'GET', '/api/health/vaccinations');
  await step('Impfung löschen', 'DELETE', '/api/health/vaccinations/2');
  await step('Impfung löschen unbekannt', 'DELETE', '/api/health/vaccinations/999');

  // ---- Impfarten ----
  await step('Impfart Leukose', 'POST', '/api/health/vaccine-types', { name: ' Leukose ' });
  await step('Impfart doppelt (blendet ein)', 'POST', '/api/health/vaccine-types', { name: 'leukose' });
  await step('Impfart leer', 'POST', '/api/health/vaccine-types', { name: '  ' });
  await step('Impfart ohne Name', 'POST', '/api/health/vaccine-types', {});
  await step('Impfart lang', 'POST', '/api/health/vaccine-types', { name: 'I'.repeat(100) });
  await step('Impfart ausblenden', 'DELETE', '/api/health/vaccine-types/3');
  await step('Feste Impfart ausblenden', 'DELETE', '/api/health/vaccine-types/1');
  await step('Impfart ausblenden unbekannt', 'DELETE', '/api/health/vaccine-types/999');
  await step('Impfart wieder anlegen', 'POST', '/api/health/vaccine-types', { name: 'Leukose' });
  await step('Impfart umbenennen', 'PUT', '/api/health/vaccine-types/3', { name: 'Leukose2' });
  await step('Impfart umbenennen auf sich selbst', 'PUT', '/api/health/vaccine-types/3', { name: 'Leukose2' });
  await step('Impfart umbenennen doppelt', 'PUT', '/api/health/vaccine-types/3', { name: 'tollwut' });
  await step('Feste Impfart umbenennen', 'PUT', '/api/health/vaccine-types/1', { name: 'Q' });
  await step('Impfart umbenennen unbekannt', 'PUT', '/api/health/vaccine-types/999', { name: 'Q' });
  await step('Impfart umbenennen leer', 'PUT', '/api/health/vaccine-types/999', { name: ' ' });
  await step('Impfarten lesen', 'GET', '/api/health/vaccine-types');
  await state('Zustand nach Impfpass');

  // ---- Behandlungen ----
  await step('Behandlung 1', 'POST', '/api/health/treatments', { cat_id: 1, title: ' Zahn OP ', start_timestamp: '2020-01-01T08:00', interval_hours: 4, notes: ' n ' });
  await step('Behandlung 2 (anderes Tier, gleicher Titel)', 'POST', '/api/health/treatments', { cat_id: 3, title: 'zahn op', start_timestamp: '2020-01-02T09:00' });
  await step('Behandlung 3', 'POST', '/api/health/treatments', { cat_id: 1, title: 'Kontrolle', start_timestamp: '2020-01-03T09:00', interval_hours: 168 });
  await step('Behandlung Titel doppelt', 'POST', '/api/health/treatments', { cat_id: 1, title: 'ZAHN op', start_timestamp: '2020-01-01T08:00' });
  await step('Behandlung ohne Titel', 'POST', '/api/health/treatments', { cat_id: 1, start_timestamp: '2020-01-01T08:00' });
  await step('Behandlung ohne Tier', 'POST', '/api/health/treatments', { title: 'x', start_timestamp: '2020-01-01T08:00' });
  await step('Behandlung Start Müll', 'POST', '/api/health/treatments', { cat_id: 1, title: 'x', start_timestamp: 'xyz' });
  await step('Behandlung Start nur Leerzeichen', 'POST', '/api/health/treatments', { cat_id: 1, title: 'x', start_timestamp: '   ' });
  await step('Behandlung Intervall 0', 'POST', '/api/health/treatments', { cat_id: 1, title: 'x', start_timestamp: '2020-01-01T08:00', interval_hours: 0 });
  await step('Behandlung Intervall 169', 'POST', '/api/health/treatments', { cat_id: 1, title: 'x', start_timestamp: '2020-01-01T08:00', interval_hours: 169 });
  await step('Behandlung Intervall Kommazahl', 'POST', '/api/health/treatments', { cat_id: 1, title: 'x', start_timestamp: '2020-01-01T08:00', interval_hours: 4.5 });
  await step('Behandlung Start vor Tier', 'POST', '/api/health/treatments', { cat_id: 2, title: 'x', start_timestamp: 'xyz' });
  await step('Behandlung Intervall vor Tier', 'POST', '/api/health/treatments', { cat_id: 2, title: 'x', start_timestamp: '2020-01-01T08:00', interval_hours: 0 });
  await step('Behandlung gelöschtes Tier', 'POST', '/api/health/treatments', { cat_id: 2, title: 'x', start_timestamp: '2020-01-01T08:00' });
  await step('Behandlung Titel kürzen', 'POST', '/api/health/treatments', { cat_id: 3, title: 'T'.repeat(130), start_timestamp: '2020-01-04T09:00', notes: 'z'.repeat(2100) });
  await step('Behandlung bearbeiten', 'PUT', '/api/health/treatments/1', { title: ' Zahn ', interval_hours: 6, notes: 'neu' });
  await step('Behandlung bearbeiten Titel leer', 'PUT', '/api/health/treatments/1', { title: '' });
  await step('Behandlung bearbeiten Titel doppelt', 'PUT', '/api/health/treatments/1', { title: 'kontrolle' });
  await step('Behandlung bearbeiten Titel auf sich selbst', 'PUT', '/api/health/treatments/1', { title: 'ZAHN' });
  await step('Behandlung bearbeiten Start Müll', 'PUT', '/api/health/treatments/1', { start_timestamp: 'x' });
  await step('Behandlung bearbeiten Start null', 'PUT', '/api/health/treatments/1', { start_timestamp: null });
  await step('Behandlung bearbeiten Start neu', 'PUT', '/api/health/treatments/1', { start_timestamp: '2020-01-01T07:30' });
  await step('Behandlung bearbeiten Intervall 200', 'PUT', '/api/health/treatments/1', { interval_hours: 200 });
  await step('Behandlung bearbeiten Intervall null', 'PUT', '/api/health/treatments/1', { interval_hours: null });
  await step('Behandlung bearbeiten Ende', 'PUT', '/api/health/treatments/1', { end_timestamp: '2020-02-01T10:00' });
  await step('Behandlung bearbeiten Ende Müll', 'PUT', '/api/health/treatments/1', { end_timestamp: 'x' });
  await step('Behandlung bearbeiten Ende leer', 'PUT', '/api/health/treatments/1', { end_timestamp: '' });
  await step('Behandlung abschließen (Ende jetzt)', 'PUT', '/api/health/treatments/1', { is_active: false });
  await step('Behandlung abschließen mit Ende', 'PUT', '/api/health/treatments/3', { is_active: false, end_timestamp: '2020-03-01T10:00' });
  await step('Behandlung aktivieren', 'PUT', '/api/health/treatments/3', { is_active: true, end_timestamp: '2020-05-01T10:00' });
  await step('Behandlung bearbeiten leer', 'PUT', '/api/health/treatments/1', {});
  await step('Behandlung unbekannt', 'PUT', '/api/health/treatments/999', {});
  await step('Behandlung unbekannt + leerer Titel', 'PUT', '/api/health/treatments/999', { title: '' });
  await step('Behandlung Intervall Typ', 'PUT', '/api/health/treatments/1', { interval_hours: 'x' });
  await step('Behandlungen lesen', 'GET', '/api/health/treatments', undefined, canon2);

  await step('Eintrag 1', 'POST', '/api/health/treatments/1/logs', { log_type: ' Medikament ', timestamp: '2020-01-01T12:00', value_comment: ' x ' });
  await step('Eintrag 2', 'POST', '/api/health/treatments/1/logs', { log_type: 'Wundkontrolle', timestamp: '2020-01-01T16:00' });
  await step('Eintrag 3 (Kürzen, Kommentar null)', 'POST', '/api/health/treatments/3/logs', { log_type: 'L'.repeat(50), timestamp: '2020-01-04T10:00', value_comment: null });
  await step('Eintrag ohne Art', 'POST', '/api/health/treatments/1/logs', { log_type: ' ', timestamp: 'x' });
  await step('Eintrag Zeit Müll', 'POST', '/api/health/treatments/1/logs', { log_type: 'a', timestamp: 'x' });
  await step('Eintrag ohne log_type', 'POST', '/api/health/treatments/1/logs', { timestamp: '2020-01-01T12:00' });
  await step('Eintrag unbekannte Behandlung', 'POST', '/api/health/treatments/999/logs', { log_type: 'a', timestamp: '2020-01-01T12:00' });
  await step('Eintrag Zeit vor Behandlung', 'POST', '/api/health/treatments/999/logs', { log_type: 'a', timestamp: 'x' });
  await step('Eintrag löschen', 'DELETE', '/api/health/treatments/1/logs/1');
  await step('Eintrag löschen falsche Behandlung', 'DELETE', '/api/health/treatments/3/logs/2');
  await step('Eintrag löschen unbekannt', 'DELETE', '/api/health/treatments/1/logs/999');
  await step('Behandlung löschen', 'DELETE', '/api/health/treatments/2');
  await step('Behandlung löschen unbekannt', 'DELETE', '/api/health/treatments/999');
  await state('Zustand nach Behandlungen');

  // ---- Praxen ----
  await step('Praxis 1', 'POST', '/api/vets', { name: ' Dr. Meier ', address: ' Str 1 ', phone: ' 123 ', email: ' a@b.de ' });
  await step('Praxis 2 (nur Name)', 'POST', '/api/vets', { name: 'Zwei' });
  await step('Praxis Kürzen', 'POST', '/api/vets', { name: 'n'.repeat(130), address: 'a'.repeat(310), phone: 'p'.repeat(50) });
  await step('Praxis leer', 'POST', '/api/vets', { name: '' });
  await step('Praxis ohne Name', 'POST', '/api/vets', {});
  await step('Praxis E-Mail ohne @', 'POST', '/api/vets', { name: 'Q', email: 'abc' });
  await step('Praxis E-Mail mit Leerzeichen', 'POST', '/api/vets', { name: 'Q', email: 'a b@c.de' });
  await step('Praxis E-Mail zu lang', 'POST', '/api/vets', { name: 'Q', email: 'a'.repeat(120) + '@b.de' });
  await step('Praxis bearbeiten', 'PUT', '/api/vets/1', { name: 'Dr. Meier2', address: '', phone: '', email: '' });
  await step('Praxis bearbeiten leer', 'PUT', '/api/vets/1', { name: ' ' });
  await step('Praxis bearbeiten E-Mail', 'PUT', '/api/vets/1', { name: 'Q', email: 'x' });
  await step('Praxis bearbeiten unbekannt', 'PUT', '/api/vets/999', { name: 'Q' });
  await step('Praxis bearbeiten unbekannt + leer', 'PUT', '/api/vets/999', { name: '' });
  await step('Praxis lesen', 'GET', '/api/vets');
  await step('Praxis dem Tier zuordnen', 'PUT', '/api/animals/1/profile', { vet_clinic_id: 1 });
  await state('Zustand mit Praxis');
  await step('Praxis löschen (Zuordnung fällt weg)', 'DELETE', '/api/vets/1');
  await step('Praxis löschen unbekannt', 'DELETE', '/api/vets/999');
  await state('Endzustand 4');

  // ---- Kot und Befunde (mit Fotos) ----
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('png-daten')]);
  const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('jpg-daten')]);
  const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([1, 2, 3, 4]), Buffer.from('WEBPdaten')]);
  const GIF = Buffer.from('GIF89adaten');
  const TXT = Buffer.from('das ist kein bild');
  const BIG = (n) => Buffer.concat([JPG, Buffer.alloc(n - JPG.length)]);
  const mk = (b, name) => new File([b], name, { type: 'application/octet-stream' });
  const FM = (o) => {
    const r = { cat_name: 'Mia', kind: 'other', timestamp: '2026-11-05T08:00', ...o };
    Object.keys(r).forEach((k) => { if (r[k] === undefined) delete r[k]; });
    return r;
  };
  await filesOk('Dateien am Anfang');
  await stepM('Kot mit 2 Fotos (Endung egal)', 'POST', '/api/findings', FM({ kind: 'stool', bristol: '4', details: ' mucus, blood ,xx', location: ' hinten ', notes: ' f1 ', images: [mk(PNG, 'a.png'), mk(JPG, 'b.dat')] }));
  await stepM('Ohr mit Foto (Bristol wird ignoriert)', 'POST', '/api/findings', FM({ kind: 'ear', bristol: '3', details: 'blood', location: ' linkes Ohr ', notes: 'f2', images: mk(WEBP, 'c.webp') }));
  await stepM('Wunde ohne Foto, Unbekannt', 'POST', '/api/findings', FM({ kind: 'wound', cat_name: 'Unbekannt', notes: 'f3' }));
  await stepM('Sonstiges, Unknown', 'POST', '/api/findings', FM({ kind: 'other', cat_name: 'Unknown', notes: 'f4' }));
  await stepM('Kot mit GIF', 'POST', '/api/findings', FM({ kind: 'stool', cat_name: 'Nalaa', bristol: '7', notes: 'f5', images: mk(GIF, 'd.gif') }));
  await stepM('Haut mit 4 Fotos', 'POST', '/api/findings', FM({ kind: 'skin', notes: 'f6', images: [mk(PNG, '1.png'), mk(JPG, '2.jpg'), mk(WEBP, '3.webp'), mk(GIF, '4.gif')] }));
  await filesOk('Dateien nach Befunden');
  await stepM('Befund 5 Fotos (vor Tierprüfung)', 'POST', '/api/findings', FM({ cat_name: 'Geist', images: [PNG, PNG, PNG, PNG, PNG].map((b, i) => mk(b, i + '.png')) }));
  await stepM('Befund unbekanntes Tier mit Foto', 'POST', '/api/findings', FM({ cat_name: 'Geist', images: mk(PNG, 'x.png') }));
  await stepM('Befund zweites Foto kein Bild (erstes wird entfernt)', 'POST', '/api/findings', FM({ notes: 'f7', images: [mk(PNG, 'ok.png'), mk(TXT, 'x.png')] }));
  await stepM('Befund Foto zu groß (12 MB + 1)', 'POST', '/api/findings', FM({ notes: 'f8', images: mk(BIG(12 * 1024 * 1024 + 1), 'big.jpg') }));
  await stepM('Befund Art ungültig', 'POST', '/api/findings', FM({ kind: 'x' }));
  await stepM('Befund ohne Art', 'POST', '/api/findings', FM({ kind: undefined }));
  await stepM('Befund ohne Tier', 'POST', '/api/findings', FM({ cat_name: undefined }));
  await stepM('Kot ohne Bristol', 'POST', '/api/findings', FM({ kind: 'stool' }));
  await stepM('Kot Bristol 0', 'POST', '/api/findings', FM({ kind: 'stool', bristol: '0' }));
  await stepM('Kot Bristol 8', 'POST', '/api/findings', FM({ kind: 'stool', bristol: '8' }));
  await stepM('Kot Bristol Text', 'POST', '/api/findings', FM({ kind: 'stool', bristol: 'x' }));
  await stepM('Befund Bristol Text (nicht Kot)', 'POST', '/api/findings', FM({ bristol: 'x' }));
  await stepM('Befund Zeit ungültig', 'POST', '/api/findings', FM({ timestamp: 'xyz' }));
  await stepM('Befund Art vor Zeit', 'POST', '/api/findings', FM({ kind: 'x', timestamp: 'xyz' }));
  await stepM('Befund Zeit vor Fotoanzahl', 'POST', '/api/findings', FM({ timestamp: 'xyz', images: [PNG, PNG, PNG, PNG, PNG].map((b, i) => mk(b, i + '.png')) }));
  await stepM('Befund Notiz und Ort kürzen', 'POST', '/api/findings', FM({ notes: 'n'.repeat(1100), location: 'l'.repeat(100) }));
  await step('Befunde lesen', 'GET', '/api/findings');
  await filesOk('Dateien nach Fehlerfällen');
  await state('Zustand nach Befunden');

  await stepFN('Kot bearbeiten', 'PUT', 'f1', { bristol: 2, details: ' worms ', notes: ' n2 ', location: ' x ', timestamp: '2026-11-05T09:00' });
  await stepFN('Kot Bristol 0', 'PUT', 'n2', { bristol: 0 });
  await stepFN('Kot Bristol null', 'PUT', 'n2', { bristol: null });
  await stepFN('Kot Bristol 8', 'PUT', 'n2', { bristol: 8 });
  await stepFN('Kot Bristol Text', 'PUT', 'n2', { bristol: 'x' });
  await stepFN('Kot Bristol Kommazahl', 'PUT', 'n2', { bristol: 4.5 });
  await stepFN('Kot Zeit vor Bristol', 'PUT', 'n2', { timestamp: 'x', bristol: 0 });
  await stepFN('Kot Zeit ungültig', 'PUT', 'n2', { timestamp: 'x' });
  await stepFN('Kot Details leeren', 'PUT', 'n2', { details: null, notes: null });
  await stepFN('Ohr bearbeiten (Bristol und Details ignoriert)', 'PUT', 'f2', { bristol: 99, details: 'blood', notes: 'f2b' });
  await stepFN('Befund leer bearbeiten', 'PUT', 'f2b', {});
  await step('Befund unbekannt bearbeiten', 'PUT', '/api/findings/999', { notes: 'q' });
  await step('Befund unbekannt, Zeit ungültig', 'PUT', '/api/findings/999', { timestamp: 'x' });
  await step('Befund Typfehler', 'PUT', '/api/findings/1', { notes: 5 });
  await state('Zustand nach Befund-Änderungen');
  await stepFN('Befund mit Fotos löschen', 'DELETE', 'f6');
  await stepFN('Befund ohne Fotos löschen', 'DELETE', 'f3');
  await step('Befund löschen unbekannt', 'DELETE', '/api/findings/999');
  await filesOk('Dateien nach Löschen');

  // ---- Spucken mit Foto ----
  const VF = (o) => ({ cat_name: 'Mia', timestamp: '2026-11-06T08:00', ...o });
  await stepM('Spucken mit Foto', 'POST', '/api/vomits', VF({ notes: 'p1', image: mk(PNG, 'v.png') }));
  await stepM('Spucken Endung unbekannt (.jpg)', 'POST', '/api/vomits', VF({ notes: 'p2', image: mk(JPG, 'x.xyz') }));
  await stepM('Spucken Endung groß (.heic)', 'POST', '/api/vomits', VF({ notes: 'p3', image: mk(WEBP, 'Y.HEIC') }));
  await stepM('Spucken Foto wird nicht geprüft', 'POST', '/api/vomits', VF({ notes: 'p4', image: mk(TXT, 'z.txt') }));
  await stepM('Spucken ohne Dateiendung', 'POST', '/api/vomits', VF({ notes: 'p5', image: mk(PNG, 'foto') }));
  await filesOk('Dateien nach Spucken mit Foto');
  await stepVN('Spucken Foto ersetzen', 'PUT', 'p1', { cat_name: 'Mia', notes: 'p1', image: mk(JPG, 'neu.jpeg') });
  await stepVN('Spucken ohne Foto behält es', 'PUT', 'p2', { cat_name: 'Mia', notes: 'p2' });
  await stepVN('Spucken Foto entfernen', 'PUT', 'p3', { cat_name: 'Mia', notes: 'p3', remove_image: '1' });
  await stepVN('Spucken Foto gewinnt gegen Entfernen', 'PUT', 'p4', { cat_name: 'Mia', notes: 'p4', remove_image: '1', image: mk(PNG, 'w.png') });
  await filesOk('Dateien nach Foto-Änderungen');
  await stepVN('Spucken mit Foto löschen', 'DELETE', 'p5');
  await filesOk('Dateien nach Spucken löschen');

  // ---- Tierfoto ----
  await stepM('Tierfoto', 'POST', '/api/animals/1/photo', { image: mk(PNG, 'p.png') });
  await filesOk('Dateien nach Tierfoto');
  await stepM('Tierfoto ersetzen', 'POST', '/api/animals/1/photo', { image: mk(JPG, 'q.jpg') });
  await filesOk('Dateien nach Ersetzen (altes weg)');
  await stepM('Tierfoto kein Bild', 'POST', '/api/animals/1/photo', { image: mk(TXT, 'q.jpg') });
  await stepM('Tierfoto zu groß (8 MB + 1)', 'POST', '/api/animals/1/photo', { image: mk(BIG(8 * 1024 * 1024 + 1), 'big.jpg') });
  await stepM('Tierfoto ohne Bild', 'POST', '/api/animals/1/photo', {});
  await stepM('Tierfoto unbekanntes Tier', 'POST', '/api/animals/999/photo', { image: mk(PNG, 'p.png') });
  await stepM('Tierfoto unbekanntes Tier, kein Bild', 'POST', '/api/animals/999/photo', { image: mk(TXT, 'p.png') });
  await stepM('Tierfoto unbekanntes Tier, zu groß', 'POST', '/api/animals/999/photo', { image: mk(BIG(8 * 1024 * 1024 + 1), 'p.jpg') });
  await filesOk('Dateien nach Tierfoto-Fehlern');
  await state('Zustand mit Tierfoto');
  await step('Tierfoto löschen', 'DELETE', '/api/animals/1/photo');
  await step('Tierfoto nochmal löschen', 'DELETE', '/api/animals/1/photo');
  await step('Tierfoto unbekanntes Tier löschen', 'DELETE', '/api/animals/999/photo');
  await filesOk('Dateien am Ende');
  await state('Endzustand 5');

  // ---- Bericht (HTML) und CSV ----
  const nzH = (h) => h.replace(/<title>[^<]*<\/title>/, '<title>*</title>')
  .replace(/(Erstellt am|Created on) \d{2,4}[-.]\d{2}[-.]\d{2,4} \d{2}:\d{2}/, '$1 *')
  .replace(/\/uploads\/[a-z]+_\d{8}_\d{6}(?:_\d{6})?(?:_\d)?\.\w+/g, '/uploads/*');
  const stepH = async (name, q) => {
    const url = '/api/export/report?' + q + '&autoprint=0';
    const rs = await fetch(BASE + url, { headers: { Cookie: cookie } });
    if (rs.status !== 200) { ok(false, `${name} → Server ${rs.status}`); return; }
    const hs = nzH(await rs.text());
    let hl;
    try { hl = nzH(new TextDecoder().decode((await local.file(url)).bytes)); } catch (e) { ok(false, `${name} → ${e.stack}`); return; }
    let i = 0; while (i < hs.length && hs[i] === hl[i]) i++;
    ok(hs === hl, `${name}${hs === hl ? '' : ` → ab Zeichen ${i}: Server=${JSON.stringify(hs.slice(Math.max(0, i - 40), i + 90))} lokal=${JSON.stringify(hl.slice(Math.max(0, i - 40), i + 90))}`}`);
  };
  const W = 'date_from=2019-01-01&date_to=2030-12-31';
  await stepH('Bericht alles (de)', W);
  await stepH('Bericht alles (en)', W + '&lang=en');
  await stepH('Bericht gemischt (de)', W + '&mode=mixed');
  await stepH('Bericht gemischt (en)', W + '&mode=mixed&lang=en');
  await stepH('Bericht Futter und Spucken', W + '&kinds=food,vomit');
  await stepH('Bericht nur Messwerte', W + '&kinds=health');
  await stepH('Bericht nur Graphen', W + '&kinds=hgraph');
  await stepH('Bericht Impfpass und Behandlungen', W + '&kinds=vacc,treat');
  await stepH('Bericht Kot, Befunde, Präparate', W + '&kinds=stool,finding,meds');
  await stepH('Bericht Snacks und Getränke', W + '&kinds=snack,drink');
  await stepH('Bericht unbekannte Art', W + '&kinds=xyz');
  await stepH('Bericht Tiere 1 und 3', W + '&animals=1,3');
  await stepH('Bericht ohne Tiere', W + '&animals=');
  await stepH('Bericht Tier 1 und Unbekannt', W + '&animals=1&unknown=1');
  await stepH('Bericht nur Unbekannt (Spucken, Kot)', W + '&animals=&unknown=1&kinds=vomit,stool');
  await stepH('Bericht Farben', W + '&cc=1-ff0000,3-00ff00');
  await stepH('Bericht Datum vertauscht', 'date_from=2030-12-31&date_to=2019-01-01');
  await stepH('Bericht ungültige Daten (Rückfall auf Tage)', 'days=400&date_from=xx&date_to=yy');
  await stepH('Bericht Tage', 'days=400');
  await stepH('Bericht schmaler Zeitraum', 'date_from=2026-11-01&date_to=2026-11-02');
  await stepH('Bericht 2020 (Behandlungen)', 'date_from=2020-01-01&date_to=2020-12-31');

  const stepCsv = async (name, qs) => {
    const url = '/api/export/csv' + qs;
    const rs = await fetch(BASE + url, { headers: { Cookie: cookie } });
    const nz = (s) => s.split('\r\n').map((l) => { const f = l.split(';'); if (f.length >= 12) { f[2] = '*'; f[11] = '*'; } return f.join(';'); }).join('\r\n');
    const a = nz(await rs.text()), b = nz(new TextDecoder().decode((await local.file(url)).bytes));
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    ok(a === b, `${name}${a === b ? '' : ` → ab Zeichen ${i}: Server=${JSON.stringify(a.slice(Math.max(0, i - 30), i + 80))} lokal=${JSON.stringify(b.slice(Math.max(0, i - 30), i + 80))}`}`);
  };
  await stepCsv('CSV alles', '');
  await stepCsv('CSV englisch', '?lang=en');
  await stepCsv('CSV Snacks', '?kind=snack');
  await stepCsv('CSV unbekannte Art', '?kind=x');

  const em = new TextDecoder().decode((await local.file('/api/export/report?' + W + '&embed=1&autoprint=0')).bytes);
  ok(em.includes("src='data:image/") && !/(?:src|href)='\/uploads\//.test(em), 'Bericht mit eingebetteten Fotos');

  // ---- Sicherung und Wiederherstellung ----
  const dumpAll = async (db) => {
    const out = {};
    for (const r of await db.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")) {
      out[r.name] = await db.all(`SELECT * FROM ${r.name} ORDER BY rowid`);
      if (r.name === 'sync_clock') out[r.name] = out[r.name].map((x) => ({ ...x, node: '*' }));
    }
    return JSON.stringify(out);
  };
  const zip = (await local.file('/api/export/db')).bytes;
  const db2 = createDB(nodeDriver()), store2 = new Map();
  const files2 = { put: async (n, b) => { store2.set(n, b); }, remove: async (n) => { store2.delete(n); }, read: async (n) => { if (!store2.has(n)) throw new Error('fehlt'); return store2.get(n); } };
  const local2 = LocalAPI.create(db2, window.LOCAL_SCHEMA, files2);
  await local2.init();
  const res = await local2.restore(zip);
  ok(res.status === 'ok' && res.photos === store.size, `Wiederherstellung meldet ok (${res.tables} Tabellen, ${res.photos} Fotos)`);
  ok(await dumpAll(local.db) === await dumpAll(db2), 'alle Tabellen nach der Wiederherstellung identisch');
  ok(store.size === store2.size && [...store].every(([n, b]) => store2.has(n) && Buffer.from(b).equals(Buffer.from(store2.get(n)))), 'alle Fotos identisch');
  const nodeA = (await local.db.get('SELECT node FROM sync_clock')).node, nodeB = (await db2.get('SELECT node FROM sync_clock')).node;
  ok(nodeA !== nodeB && /^loc-/.test(nodeB), 'wiederhergestelltes Gerät bekommt eine neue Knoten-ID');
  const before = await dumpAll(db2);
  const badZip = zip.slice(); badZip[50] ^= 0xff;
  for (const [name, data] of [['beschädigte Datei', badZip], ['kein ZIP', new Uint8Array([1, 2, 3])]]) {
    let st = 0; try { await local2.restore(data); } catch (e) { st = e.status; }
    ok(st === 400 && await dumpAll(db2) === before, `Wiederherstellung lehnt ab (${name}), Daten unverändert`);
  }
  await local2.db.run("UPDATE cats SET breed = 'nachher' WHERE id = 1");
  await local2.restore(zip);
  ok(await dumpAll(local.db) === await dumpAll(db2), 'zweite Wiederherstellung überschreibt Änderungen');

  // ---- Gesamtexport (CSV-ZIP) und Bericht ohne Fotos ----
  const rz = await fetch(BASE + '/api/export/all.zip', { headers: { Cookie: cookie } });
  const zs = LZ.read(new Uint8Array(await rz.arrayBuffer())), zl = LZ.read((await local.file('/api/export/all.zip')).bytes);
  const nzCsv = (s) => {
    const lines = s.split('\r\n'), head = lines[0].split(';'), skip = ['batch_id', 'entered_by'].map((h) => head.indexOf(h)).filter((i) => i >= 0);
    return lines.map((l, k) => { const f = l.split(';'); if (k > 0 && f.length === head.length) skip.forEach((i) => { f[i] = '*'; }); return f.join(';'); }).join('\r\n');
  };
  ok(zs.map((e) => e.name).join() === zl.map((e) => e.name).join() && zs.length === 10, `Gesamtexport: gleiche Dateien (${zs.map((e) => e.name).join(', ')})`);
  for (const e of zs) {
    const o = zl.find((x) => x.name === e.name);
    const a = nzCsv(new TextDecoder().decode(e.data)), b = o ? nzCsv(new TextDecoder().decode(o.data)) : '(fehlt)';
    let i = 0; while (i < a.length && a[i] === b[i]) i++;
    ok(a === b, `Gesamtexport ${e.name}${a === b ? '' : ` → ab Zeichen ${i}: Server=${JSON.stringify(a.slice(Math.max(0, i - 30), i + 80))} lokal=${JSON.stringify(b.slice(Math.max(0, i - 30), i + 80))}`}`);
  }
  const nonEmpty = zs.filter((e) => e.data.length > 200).length;
  ok(nonEmpty >= 7, `Gesamtexport enthält Daten (${nonEmpty} von 10 Dateien gefüllt)`);
  const np = new TextDecoder().decode((await local.file('/api/export/report?' + W + '&photos=0&autoprint=0')).bytes);
  ok(!np.includes('/uploads/') && !np.includes('data:image/'), 'Bericht mit photos=0 enthält keine Fotos');

  // ---- Bestandsverwaltung (Inventar, Einkauf, Einkaufsliste, Fütterung mit Abbuchung/Kappung) ----
  const stripAlertQuote = (o) => {
    const clean = (a) => { if (a && typeof a === 'object') { delete a.quote_idx; delete a.title; delete a.body; } };
    if (!o) return;
    if (o.alert) clean(o.alert);
    if (o.inventory) { clean(o.inventory.alert); (o.inventory.alerts || []).forEach(clean); }
  };
  await step('Inventar-Settings Standard', 'GET', '/api/inventory/settings');
  await step('Inventar Futter aktivieren + getrennte globale Standards', 'PUT', '/api/inventory/settings', {
    inventory_enabled_food: true, inventory_enabled_snacks: false, default_amount_food: 0.5, default_amount_snacks: 0.25,
  });
  const invCat = (await localCall('GET', '/api/catalog?kind=food')).body;
  const invMan = invCat[0], invFood = invMan.foods[0];
  await step('Inventar Hersteller-Standard setzen', 'PATCH', `/api/inventory/manufacturers/${invMan.id}`, { default_amount_per_pet: 0.75 });
  await step('Inventar konfigurieren', 'PATCH', `/api/inventory/${invFood.id}`, { min_stock: 4, default_amount_per_pet: null, target_stock: 5 });
  await step('Inventar Einkauf verbuchen', 'POST', '/api/inventory/purchases', { items: [{ food_id: invFood.id, quantity: 2.5 }], note: 'Parität' });
  await step('Inventar Liste', 'GET', '/api/inventory');
  await step('Inventar Fütterung individuelle Tiermengen', 'POST', '/api/feedings', {
    cat_ratings: { Mia: 3, Leo: 3 }, cat_portions: { Mia: 1.5, Leo: null }, manufacturer_id: invMan.id, food_id: invFood.id,
    kind: 'food', notes: 'inv-paritaet-1', timestamp: '2026-12-10T08:00',
  }, stripAlertQuote);
  await step('Inventar gekappte Fütterung', 'POST', '/api/feedings', {
    cat_ratings: { Mia: 3, Leo: 3 }, manufacturer_id: invMan.id, food_id: invFood.id,
    kind: 'food', portion_per_pet: 5, notes: 'inv-paritaet-cap', timestamp: '2026-12-10T12:00',
  }, stripAlertQuote);
  await step('Inventar Einkaufsliste', 'GET', '/api/inventory/shopping-list');
  await step('Inventar Alerts Summary', 'GET', '/api/inventory/alerts/summary');
  await stepB('Inventar gekappte Fütterung löschen', 'DELETE', 'inv-paritaet-cap');
  await step('Inventar nach Löschung', 'GET', '/api/inventory');
  await step('Inventar Bewegungsverlauf', 'GET', `/api/inventory/${invFood.id}/movements`);

  console.log(fails ? `\n${fails} von ${n} Prüfungen FEHLGESCHLAGEN` : `\nalles ok (${n} Prüfungen)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
