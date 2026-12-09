// Sicherung zusammenführen: neuere Daten bleiben, Neues kommt dazu, Löschungen wirken, Fotos kommen mit.
const { createDB } = require('../../app/static/local/db.js');
const LocalAPI = require('../../app/static/local/localapi.js');
const nodeDriver = require('./node-driver.js');
global.window = global;
require('../../app/static/local/schema.js');
let fails = 0; const ok = (c, m) => { console.log((c ? '  OK  ' : ' FEHL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function dev() {
    const store = new Map(), db = createDB(nodeDriver());
    const files = { put: async (n, b) => { store.set(n, b); }, remove: async (n) => { store.delete(n); }, read: async (n) => { if (!store.has(n)) throw new Error('fehlt'); return store.get(n); } };
    const api = LocalAPI.create(db, window.LOCAL_SCHEMA, files);
    await api.init();
    return { api, db, store, call: (m, u, j, f) => api.request(m, u, { json: j, form: f }) };
}
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const state = async (d) => (await d.call('GET', '/api/bootstrap'));
(async () => {
    const A = await dev(), B = await dev();
    const mia = (await A.call('POST', '/api/animals', { name: 'Mia', species: 'cat' })).id;
    await A.call('PUT', `/api/animals/${mia}/profile`, { breed: 'alt' });
    await A.call('POST', '/api/feedings', { cat_ratings: { Mia: 3 }, manufacturer_id: 1, food_id: 1, notes: 'fa', timestamp: '2026-11-01T08:00' });
    await A.call('POST', '/api/vomits', undefined, { cat_name: 'Mia', timestamp: '2026-11-01T09:00', notes: 'va', image: new File([PNG], 'a.png') });
    const bak1 = await A.api.backup();
    await B.call('POST', '/api/animals', { name: 'Rex', species: 'dog' });

    let r = await B.api.merge(bak1), s = await state(B);
    ok(r.status === 'ok' && r.applied > 0 && r.pending === 0, `Zusammenführen meldet ok (${JSON.stringify(r)})`);
    ok(s.animals.map((a) => a.name).sort().join() === 'Mia,Rex', 'Tiere beider Seiten vorhanden');
    ok(s.feedings.some((f) => f.notes === 'fa') && s.vomits.some((v) => v.notes === 'va'), 'Einträge der Sicherung übernommen');
    ok(s.profiles.find((p) => p.name === 'Mia').breed === 'alt', 'Feldwerte übernommen');
    const vp = s.vomits.find((v) => v.notes === 'va').image_path;
    ok(vp && B.store.size === 1 && B.store.has(vp.split('/').pop()), 'Foto übernommen');

    await sleep(5);
    const miaB = s.animals.find((a) => a.name === 'Mia').id;
    await B.call('PUT', `/api/animals/${miaB}/profile`, { breed: 'neu' });
    r = await B.api.merge(bak1); s = await state(B);
    ok(s.profiles.find((p) => p.name === 'Mia').breed === 'neu', 'neuere lokale Änderung bleibt erhalten');
    ok(r.applied === 0 && s.animals.length === 2, `zweites Zusammenführen ändert nichts (applied ${r.applied})`);
    ok((await B.api.merge(await B.api.backup())).applied === 0, 'eigene Sicherung zusammenführen ändert nichts');

    await sleep(5);
    const batch = (await A.call('GET', '/api/feedings')).find((f) => f.notes === 'fa').batch_id;
    await A.call('DELETE', '/api/feedings/batch/' + batch);
    const bak2 = await A.api.backup();
    await B.api.merge(bak2); s = await state(B);
    ok(!s.feedings.some((f) => f.notes === 'fa'), 'Löschung aus der Sicherung wirkt');
    ok(s.profiles.find((p) => p.name === 'Mia').breed === 'neu' && s.animals.length === 2, 'neuere Änderung und Rex bleiben');

    const before = JSON.stringify(await state(B));
    let st = 0; try { await B.api.merge(new Uint8Array([1, 2, 3])); } catch (e) { st = e.status; }
    ok(st === 400 && JSON.stringify(await state(B)) === before, 'ungültige Datei wird abgelehnt, Daten unverändert');
    console.log(fails ? `\n${fails} FEHLER` : '\nalles ok'); process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
