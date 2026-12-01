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
    const d = a.status !== b.status ? `Status Server=${a.status} lokal=${b.status}` : diff(na, nb);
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

  console.log(fails ? `\n${fails} von ${n} Prüfungen FEHLGESCHLAGEN` : `\nalles ok (${n} Prüfungen)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
