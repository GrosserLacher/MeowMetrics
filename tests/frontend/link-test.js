// Server-Verbindung aus dem lokalen Modus: JS-Gerät (node:sqlite) gegen den Python-Server, mit Fotos.
const { createDB } = require('../../app/static/local/db.js');
const LocalAPI = require('../../app/static/local/localapi.js');
const SyncCore = require('../../app/static/local/synccore.js');
const SyncEngine = require('../../app/static/local/syncengine.js');
const nodeDriver = require('./node-driver.js');
global.window = global;
require('../../app/static/local/schema.js');
const BASE = process.env.SERVER || 'http://127.0.0.1:8123';
let fails = 0, n = 0, cookie = '';
const ok = (c, m) => { n++; if (!c) { fails++; console.log(' FEHL ' + m); } };
const PNG = (t) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...Buffer.from(t)]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lname = (p) => p.split('/').pop();

async function http(method, url, json, form) {
    const headers = { Cookie: cookie };
    let body;
    if (form) { body = new FormData(); for (const [k, v] of Object.entries(form)) body.append(k, v); }
    else { headers['Content-Type'] = 'application/json'; if (json !== undefined) body = JSON.stringify(json); }
    const r = await fetch(BASE + url, { method, headers, body });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    let b = null; try { b = await r.json(); } catch (_) {}
    return { status: r.status, body: b };
}
async function dev() {
    const store = new Map(), db = createDB(nodeDriver());
    const files = { put: async (n, b) => { store.set(n, b); }, remove: async (n) => { store.delete(n); }, read: async (n) => { if (!store.has(n)) throw new Error('fehlt'); return store.get(n); }, has: async (n) => store.has(n) };
    const api = LocalAPI.create(db, window.LOCAL_SCHEMA, files);
    await api.init();
    const core = SyncCore.create(db, window.LOCAL_SYNC);
    let link = null;
    const engine = SyncEngine.create({ db, core, files, registry: window.LOCAL_SYNC.registry, getLink: () => link, setLink: (l) => { link = l; }, fetch: (u, i) => fetch(u, i) });
    return { api, db, store, engine, getLink: () => link, call: (m, u, j, f) => api.request(m, u, { json: j, form: f }) };
}
const srvNames = async () => (await http('GET', '/api/animals')).body.map((a) => a.name).sort().join();
const locNames = async (d) => (await d.call('GET', '/api/animals')).map((a) => a.name).sort().join();
const vomitForm = (cat, note, tag) => ({ cat_name: cat, timestamp: '2026-11-01T09:00', notes: note, image: new File([PNG(tag)], tag + '.png') });
const srvPhoto = async (path) => { const r = await fetch(BASE + path, { headers: { Cookie: cookie } }); return { status: r.status, bytes: Buffer.from(await r.arrayBuffer()) }; };

(async () => {
    await http('POST', '/api/setup-admin', { username: 'admin', password: 'geheim1234' });
    await http('POST', '/api/animals', { name: 'Srv', species: 'cat' });
    await http('POST', '/api/vomits', undefined, vomitForm('Srv', 'sv', 'srv'));

    // Fehlerfälle
    const X = await dev();
    let code = ''; try { await X.engine.connect(BASE, 'admin', 'falsch', 'merge', { photos: false }); } catch (e) { code = e.code; }
    ok(code === 'auth' && !X.getLink(), `falsches Passwort wird abgelehnt (${code})`);
    code = ''; try { await X.engine.connect('http://127.0.0.1:1', 'admin', 'x', 'merge', {}); } catch (e) { code = e.code; }
    ok(code === 'offline' && !X.getLink(), `nicht erreichbarer Server (${code})`);
    ok((await locNames(X)) === '', 'fehlgeschlagene Verbindung ändert nichts');

    // Zusammenführen
    const A = await dev();
    await A.call('POST', '/api/animals', { name: 'Loc', species: 'cat' });
    await A.call('POST', '/api/vomits', undefined, vomitForm('Loc', 'lv', 'loc'));
    const r = await A.engine.connect(BASE, 'admin', 'geheim1234', 'merge', { photos: true });
    ok(!!A.getLink() && r.pushed > 0 && r.pulled > 0, `Verbinden (zusammenführen) meldet Daten in beide Richtungen (${JSON.stringify(r)})`);
    ok((await srvNames()) === 'Loc,Srv' && (await locNames(A)) === 'Loc,Srv', 'beide Seiten haben beide Tiere');
    const sLv = (await http('GET', '/api/vomits')).body.find((v) => v.notes === 'lv');
    const up = sLv && await srvPhoto(sLv.image_path);
    ok(up && up.status === 200 && up.bytes.equals(Buffer.from(PNG('loc'))), 'lokales Foto liegt auf dem Server');
    const lSv = (await A.call('GET', '/api/vomits')).find((v) => v.notes === 'sv');
    ok(lSv && A.store.has(lname(lSv.image_path)) && Buffer.from(A.store.get(lname(lSv.image_path))).equals(Buffer.from(PNG('srv'))), 'Server-Foto liegt lokal');
    const r2 = await A.engine.syncNow({ photos: true });
    ok(r2.pushed === 0 && r2.pulled === 0 && r2.photosUp === 0 && r2.photosDown === 0, `zweiter Abgleich ist leer (${JSON.stringify(r2)})`);

    const srvId = (await http('GET', '/api/animals')).body.find((a) => a.name === 'Srv').id;
    await sleep(5);
    await http('PUT', `/api/animals/${srvId}/profile`, { breed: 'vomServer' });
    await A.engine.syncNow({ photos: false });
    ok((await A.call('GET', '/api/animals/profiles')).find((p) => p.name === 'Srv').breed === 'vomServer', 'Serveränderung kommt lokal an');
    const locId = (await A.call('GET', '/api/animals')).find((a) => a.name === 'Loc').id;
    await sleep(5);
    await A.call('PUT', `/api/animals/${locId}/profile`, { breed: 'vomGeraet' });
    await A.engine.syncNow({ photos: false });
    ok((await http('GET', '/api/animals/profiles')).body.find((p) => p.name === 'Loc').breed === 'vomGeraet', 'lokale Änderung kommt am Server an');

    // Serverdaten herunterladen (lokale Daten werden ersetzt)
    const C = await dev();
    await C.call('POST', '/api/animals', { name: 'Weg', species: 'cat' });
    await C.call('POST', '/api/vomits', undefined, vomitForm('Weg', 'wv', 'weg'));
    const wegFile = lname((await C.call('GET', '/api/vomits'))[0].image_path);
    await C.engine.connect(BASE, 'admin', 'geheim1234', 'download', { photos: true });
    ok((await locNames(C)) === 'Loc,Srv' && (await srvNames()) === 'Loc,Srv', 'Download: Serverstand lokal, lokales Tier ersetzt, Server unverändert');
    ok(!C.store.has(wegFile) && C.store.size === 2, `Download: Foto des ersetzten Eintrags entfernt, Server-Fotos geladen (${C.store.size})`);

    // Lokale Daten hochladen (Serverdaten nicht laden, spätere schon)
    await http('POST', '/api/animals', { name: 'Extra', species: 'cat' });
    const D = await dev();
    await D.call('POST', '/api/animals', { name: 'Up', species: 'cat' });
    await D.engine.connect(BASE, 'admin', 'geheim1234', 'upload', { photos: false });
    ok((await srvNames()).split(',').includes('Up') && (await locNames(D)) === 'Up', 'Upload: Server bekommt lokale Daten, lokal kommt nichts vom Altbestand');
    await http('POST', '/api/animals', { name: 'Next', species: 'cat' });
    await D.engine.syncNow({ photos: false });
    ok((await locNames(D)) === 'Next,Up', 'Upload: spätere Serveränderung kommt an');
    await D.engine.disconnect();
    const cur = await D.db.get("SELECT value FROM local_meta WHERE key = 'sync_cursor'");
    ok(!D.getLink() && !cur && (await locNames(D)) === 'Next,Up', 'Trennen entfernt die Verbindung, Daten bleiben');
    let none = ''; try { await D.engine.syncNow({}); } catch (e) { none = e.code; }
    ok(none === 'none', 'Abgleich ohne Verbindung wird abgelehnt');

    // Fotos erst später
    const E = await dev();
    await E.call('POST', '/api/animals', { name: 'Foto', species: 'cat' });
    await E.call('POST', '/api/vomits', undefined, vomitForm('Foto', 'ev', 'ev'));
    await E.engine.connect(BASE, 'admin', 'geheim1234', 'merge', { photos: false });
    const eName = lname((await E.call('GET', '/api/vomits')).find((v) => v.notes === 'ev').image_path);
    ok((await srvPhoto('/api/media/' + eName)).status === 404, 'ohne Fotoabgleich liegt das Foto noch nicht auf dem Server');
    const re = await E.engine.syncNow({ photos: true });
    ok(re.photosUp === 1 && (await srvPhoto('/api/media/' + eName)).status === 200, `Fotoabgleich lädt nach (${JSON.stringify(re)})`);

    console.log(fails ? `\n${fails} von ${n} Prüfungen FEHLGESCHLAGEN` : `\nalles ok (${n} Prüfungen)`);
    process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
