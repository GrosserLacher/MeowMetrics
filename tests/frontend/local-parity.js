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

  const noFeatures = (o) => { if (o) delete o.features; };   // Funktions-Schalter sind bewusst nicht identisch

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

  const state = (name) => step(name, 'GET', '/api/bootstrap', undefined, noFeatures);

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

  console.log(fails ? `\n${fails} von ${n} Prüfungen FEHLGESCHLAGEN` : `\nalles ok (${n} Prüfungen)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
