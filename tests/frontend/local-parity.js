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
const DROP = new Set(['uid', 'fts', 'cat_uid']);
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

async function server(method, url, json) {
  const r = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: json === undefined ? undefined : JSON.stringify(json) });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  let body = null; try { body = await r.json(); } catch (_) {}
  return { status: r.status, body };
}

(async () => {
  let r = await server('POST', '/api/setup-admin', { username: 'admin', password: 'geheim1234' });
  if (r.status !== 200) await server('POST', '/api/login', { username: 'admin', password: 'geheim1234' });

  const local = LocalAPI.create(createDB(nodeDriver()), window.LOCAL_SCHEMA);
  ok(await local.init() === true, 'init legt die Datenbank an');
  ok(await local.init() === false, 'zweites init ändert nichts');

  const localCall = async (method, url, json) => {
    try { return { status: 200, body: await local.request(method, url, { json }) }; }
    catch (e) { if (e instanceof LocalAPI.HttpError) return { status: e.status, body: { detail: e.detail } }; throw e; }
  };
  const step = async (name, method, url, json, tweak) => {
    const a = await server(method, url, json), b = await localCall(method, url, json);
    const na = norm(a.body), nb = norm(b.body);
    if (tweak) { tweak(na); tweak(nb); }
    const d = a.status !== b.status ? `Status Server=${a.status} lokal=${b.status}` : (a.status === 422 ? null : diff(na, nb));
    ok(!d, `${name}${d ? ' → ' + d : ''}`);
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

  console.log(fails ? `\n${fails} von ${n} Prüfungen FEHLGESCHLAGEN` : `\nalles ok (${n} Prüfungen)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
