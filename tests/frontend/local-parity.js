// Paritätstest: derselbe Ablauf gegen den Python-Server (HTTP) und die lokale Variante (node:sqlite).
const { createDB } = require('../../app/static/local/db.js');
const LocalAPI = require('../../app/static/local/localapi.js');
const nodeDriver = require('./node-driver.js');
global.window = global;
require('../../app/static/local/schema.js');

const BASE = process.env.SERVER || 'http://127.0.0.1:8123';
let cookie = '', fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log(' FEHL ' + m); } };

// Felder, die nie übereinstimmen können (zufällige Kennungen, Zeitstempel der Sync-Metadaten)
const DROP = new Set(['uid', 'fts', 'cat_uid', 'batch_id', 'created_by_name']);
const norm = (v) => {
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
  if (form) { body = new FormData(); for (const [k, v] of Object.entries(form)) body.append(k, v); }
  else { headers['Content-Type'] = 'application/json'; if (json !== undefined) body = JSON.stringify(json); }
  const r = await fetch(BASE + url, { method, headers, body });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  let b = null; try { b = await r.json(); } catch (_) {}
  return { status: r.status, body: b };
}

(async () => {
  let r = await server('POST', '/api/setup-admin', { username: 'admin', password: 'geheim1234' });
  if (r.status !== 200) await server('POST', '/api/login', { username: 'admin', password: 'geheim1234' });

  const local = LocalAPI.create(createDB(nodeDriver()), window.LOCAL_SCHEMA);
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
    allergies: 'Huhn', conditions: 'x', permanent_meds: 'y', attending_doctor: 'Dr. M', birthday: '2019-03-04' });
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

  console.log(fails ? `\n${fails} von ${n} Prüfungen FEHLGESCHLAGEN` : `\nalles ok (${n} Prüfungen)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
