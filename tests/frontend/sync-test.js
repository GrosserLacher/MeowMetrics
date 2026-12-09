// Sync-Kern: (A) drei JS-Geräte mit Zufallsschritten, (B) ein JS-Gerät gegen den Python-Server (/api/sync).
const { createDB } = require('../../app/static/local/db.js');
const LocalAPI = require('../../app/static/local/localapi.js');
const SyncCore = require('../../app/static/local/synccore.js');
const nodeDriver = require('./node-driver.js');
global.window = global;
require('../../app/static/local/schema.js');
const BASE = process.env.SERVER || 'http://127.0.0.1:8123';
let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log(' FEHL ' + m); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rng = (seed) => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const pick = (r, a) => a[Math.floor(r() * a.length)];
const int = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));

async function device() {
    const db = createDB(nodeDriver());
    await LocalAPI.create(db, window.LOCAL_SCHEMA, null).init();
    const core = SyncCore.create(db, window.LOCAL_SYNC);
    return { db, core, node: await core.node() };
}
async function ops(r, d, tag, step) {
    const db = d.db, cats = (await db.all('SELECT name FROM cats')).map((x) => x.name), feeds = (await db.all('SELECT id FROM feedings')).map((x) => x.id);
    const k = pick(r, ['cat', 'cat', 'feed', 'feed', 'feed', 'edit', 'rename', 'del_feed', 'del_cat', 'vac', 'treat']);
    const catId = async () => (await db.get('SELECT id FROM cats WHERE name = ?', [pick(r, cats)])).id;
    if (k === 'cat') await db.run("INSERT INTO cats (name, species, sort) VALUES (?, 'cat', 1)", [`${tag}-cat${step}`]);
    else if (k === 'feed' && cats.length) await db.run("INSERT INTO feedings (batch_id, cat_name, manufacturer_name, food_name, rating, notes, timestamp, kind) VALUES (?,?,?,?,?,?,?, 'food')", [tag + step, pick(r, cats), 'M', 'S', int(r, 1, 3), '', '2026-11-01T08:00']);
    else if (k === 'edit' && feeds.length) await db.run('UPDATE feedings SET notes = ?, rating = ? WHERE id = ?', [`${tag}-${step}`, int(r, 1, 3), pick(r, feeds)]);
    else if (k === 'rename' && cats.length) {
        const old = pick(r, cats), nn = `${tag}-r${step}`;
        await db.run('UPDATE cats SET name = ? WHERE name = ?', [nn, old]);
        await db.run('UPDATE feedings SET cat_name = ? WHERE cat_name = ?', [nn, old]);
    } else if (k === 'del_feed' && feeds.length) await db.run('DELETE FROM feedings WHERE id = ?', [pick(r, feeds)]);
    else if (k === 'del_cat' && cats.length && r() < 0.3) await db.run('DELETE FROM cats WHERE name = ?', [pick(r, cats)]);
    else if (k === 'vac' && cats.length) await db.run('INSERT INTO vaccinations (cat_id, vaccine_name) VALUES (?, ?)', [await catId(), `V${tag}${step}`]);
    else if (k === 'treat' && cats.length) await db.run("INSERT INTO treatments (cat_id, title, start_timestamp, is_active) VALUES (?, ?, '2026-11-01T08:00', 1)", [await catId(), `T${tag}${step}`]);
}
class Link {   // a = Client, b = Server (beide JS)
    constructor(a, b) { this.a = a; this.b = b; this.sent = 0; this.cursor = 0; }
    async run() {
        for (;;) { const o = await this.a.core.collect(this.b.node, this.sent, 200); await this.b.core.apply(this.a.node, o.changes); this.sent = o.cursor; if (!o.has_more) break; }
        for (;;) { const o = await this.b.core.collect(this.a.node, this.cursor, 200); await this.a.core.apply(this.b.node, o.changes); this.cursor = o.cursor; if (!o.has_more) break; }
    }
}
const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys) : (v && typeof v === 'object') ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v;
async function dumpWith(fetchPage) {   // Stand aller Zeilen über das Sync-Protokoll (Cursor 0, fremder Knoten)
    const out = {};
    let cur = 0;
    for (;;) {
        const o = await fetchPage(cur);
        for (const c of o.changes) if (c.f) (out[c.tbl] = out[c.tbl] || {})[c.uid] = Object.fromEntries(Object.entries(c.f).map(([k, [v]]) => [k, v]));
        cur = o.cursor;
        if (!o.has_more) break;
    }
    return sortKeys(out);
}
const dumpDev = (d) => dumpWith((cur) => d.core.collect('zz-dump', cur, 2000));
function diff(a, b) {
    const out = [];
    for (const t of new Set([...Object.keys(a), ...Object.keys(b)])) for (const u of new Set([...Object.keys(a[t] || {}), ...Object.keys(b[t] || {})])) {
        const x = JSON.stringify((a[t] || {})[u]), y = JSON.stringify((b[t] || {})[u]);
        if (x !== y) out.push(`${t} ${u.slice(0, 8)}: ${x} != ${y}`);
    }
    return out.slice(0, 6).join('\n');
}

(async () => {
    // ---- A: drei JS-Geräte ----
    for (let seed = 0; seed < 8; seed++) {
        const r = rng(seed + 1), s = await device(), d1 = await device(), d2 = await device();
        const l1 = new Link(d1, s), l2 = new Link(d2, s), pickDev = () => pick(r, [['a', d1], ['b', d2], ['s', s]]);
        for (let step = 0; step < 60; step++) {
            const [tag, d] = pickDev();
            await ops(r, d, tag, step);
            if (r() < 0.25) { await sleep(2); await pick(r, [l1, l2]).run(); }
        }
        for (let i = 0; i < 5; i++) { await l1.run(); await l2.run(); }
        const [ds, da, db] = [await dumpDev(s), await dumpDev(d1), await dumpDev(d2)];
        ok(JSON.stringify(ds) === JSON.stringify(da), `A seed ${seed}: Gerät 1 = Server ${diff(ds, da)}`);
        ok(JSON.stringify(ds) === JSON.stringify(db), `A seed ${seed}: Gerät 2 = Server ${diff(ds, db)}`);
    }

    // ---- B: JS-Gerät gegen den Python-Server ----
    let cookie = '';
    const http = async (method, url, json) => {
        const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: json === undefined ? undefined : JSON.stringify(json) });
        const sc = res.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
        let b = null; try { b = await res.json(); } catch (_) {}
        return { status: res.status, body: b };
    };
    let li = await http('POST', '/api/setup-admin', { username: 'admin', password: 'geheim1234' });
    if (li.status !== 200) await http('POST', '/api/login', { username: 'admin', password: 'geheim1234' });
    const srvNode = (await http('GET', '/api/sync/status')).body.node;
    for (let seed = 0; seed < 4; seed++) {
        const r = rng(100 + seed), d = await device(), st = { sent: 0, cursor: 0 };
        const sync = async () => {
            for (;;) {
                const o = await d.core.collect(srvNode, st.sent, 200);
                const res = await http('POST', '/api/sync', { node: d.node, cursor: st.cursor, changes: o.changes, limit: 200 });
                if (res.status !== 200) throw new Error('sync ' + res.status + ' ' + JSON.stringify(res.body));
                await d.core.apply(srvNode, res.body.changes);
                st.sent = o.cursor; st.cursor = res.body.cursor;
                if (!o.has_more && !res.body.has_more) break;
            }
        };
        const serverOp = async (step) => {
            const cats = (await http('GET', '/api/cats')).body, feeds = (await http('GET', '/api/feedings')).body;
            const k = pick(r, ['cat', 'feed', 'feed', 'rename', 'del_feed', 'del_cat']);
            if (k === 'cat') await http('POST', '/api/animals', { name: `s${seed}-cat${step}`, species: 'cat' });
            else if (k === 'feed' && cats.length) await http('POST', '/api/feedings', { cat_ratings: { [pick(r, cats).name]: int(r, 1, 3) }, manufacturer_id: 1, food_id: 1, notes: `sf${step}`, timestamp: '2026-11-02T08:00' });
            else if (k === 'rename' && cats.length) await http('PUT', '/api/cats/' + pick(r, cats).id, { name: `s${seed}-r${step}` });
            else if (k === 'del_feed' && feeds.length) await http('DELETE', '/api/feedings/batch/' + pick(r, feeds).batch_id);
            else if (k === 'del_cat' && cats.length && r() < 0.3) await http('DELETE', '/api/cats/' + pick(r, cats).id);
        };
            for (let step = 0; step < 40; step++) {
                if (r() < 0.5) await ops(r, d, 'j' + seed, step); else await serverOp(step);
                if (r() < 0.25) { await sleep(3); await sync(); }
            }
            await sleep(3);
            for (let i = 0; i < 4; i++) await sync();
            const mine = await dumpDev(d);
        const theirs = await dumpWith(async (cur) => (await http('POST', '/api/sync', { node: 'zzdump01', cursor: cur, changes: [], limit: 2000 })).body);
        const same = JSON.stringify(mine) === JSON.stringify(theirs);
        ok(same, `B seed ${seed}: JS-Gerät = Python-Server\n${same ? '' : diff(mine, theirs)}`);
    }
    console.log(fails ? `\n${fails} von ${n} Prüfungen FEHLGESCHLAGEN` : `\nalles ok (${n} Prüfungen)`);
    process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
