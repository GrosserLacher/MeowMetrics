/* local/synccore.js – Sync-Kern: Übertragung von collect/apply_changes aus app/sync.py.
 Die Tabellenregistrierung kommt aus window.LOCAL_SYNC* (erzeugt aus REGISTRY). Alles läuft über db.tx. */
(function (root) {
    const ZERO_HLC = '0000000000000-0000-0', MAX_FUTURE_MS = 5 * 60 * 1000;
    const HLC_RE = /^\d{13}-\d{4}-[A-Za-z0-9_-]{1,40}$/;
    class Pending extends Error {}
    const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const fmt = (ms, c, node) => String(ms).padStart(13, '0') + '-' + String(c).padStart(4, '0') + '-' + node;
    const parts = (h) => { const a = h.split('-'); return [parseInt(a[0], 10), parseInt(a[1], 10)]; };

    function create(db, cfg) {
        const SPEC = {}, ORDER = {};
        cfg.registry.forEach((s, i) => { SPEC[s.name] = s; ORDER[s.name] = i; });
        const NAME_UNIQUE = new Set(cfg.nameUnique);
        const meta = new Map();

        async function info(t, table) {   // Spalten und NOT-NULL-Spalten je Tabelle (gemerkt)
            if (!meta.has(table)) {
                const rows = await t.all(`PRAGMA table_info(${table})`);
                meta.set(table, rows.length ? { cols: rows.map((r) => r.name), notnull: new Set(rows.filter((r) => Number(r.notnull)).map((r) => r.name)) } : null);
            }
            return meta.get(table);
        }
        async function wireCols(t, spec) {
            const mi = await info(t, spec.name), cols = spec.cols.filter((c) => mi.cols.includes(c));
            if (spec.catname && mi.cols.includes('cat_uid')) cols.push('cat_uid');
            return cols;
        }

        /* ---------- Hybrid Logical Clock ---------- */
        async function tick(t) {
            const r = await t.get('SELECT last_ms, counter, node FROM sync_clock'), now = Date.now();
            let last, counter;
            if (now > r.last_ms) { last = now; counter = 0; } else { last = r.last_ms; counter = r.counter + 1; }
            await t.run('UPDATE sync_clock SET last_ms = ?, counter = ?', [last, counter]);
            return fmt(last, counter, r.node);
        }
        async function observe(t, h) {
            const [ms, c] = parts(h), r = await t.get('SELECT last_ms, counter FROM sync_clock');
            if (ms > r.last_ms) await t.run('UPDATE sync_clock SET last_ms = ?, counter = ?', [ms, c]);
            else if (ms === r.last_ms && c > r.counter) await t.run('UPDATE sync_clock SET counter = ?', [c]);
        }
        async function sane(t, h) {
            if (typeof h !== 'string' || !HLC_RE.test(h)) return null;
            return parts(h)[0] > Date.now() + MAX_FUTURE_MS ? tick(t) : h;
        }

        /* ---------- Änderungen erzeugen ---------- */
        async function uidOf(t, table, id) {
            if (id === null || id === undefined || !(await info(t, table))) return null;
            const r = await t.get(`SELECT uid FROM ${table} WHERE id = ?`, [id]);
            return r ? r.uid : null;
        }
        async function state(t, spec, uid) {
            const r = await t.get(`SELECT * FROM ${spec.name} WHERE uid = ?`, [uid]);
            if (r) {
                let fts = {};
                try { fts = JSON.parse(r.fts || '{}') || {}; } catch (_) {}
                const f = {};
                for (const c of await wireCols(t, spec)) {
                    let v = r[c] === undefined ? null : r[c];
                    if (own(spec.refs, c)) v = await uidOf(t, spec.refs[c], v);
                    f[c] = [v, fts[c] || ZERO_HLC];
                }
                return { tbl: spec.name, uid, f };
            }
            const tomb = await t.get('SELECT hlc FROM sync_tomb WHERE tbl = ? AND uid = ?', [spec.name, uid]);
            return tomb ? { tbl: spec.name, uid, d: tomb.hlc } : null;
        }
        const head = async (t) => Number((await t.get('SELECT COALESCE(MAX(seq), 0) AS m FROM sync_log')).m);

        async function collectIn(t, node, cursor, limit) {
            limit = Math.max(1, Math.min(limit | 0 || 500, 2000));
            const rows = cursor <= 0
            ? await t.all('SELECT seq, tbl, uid FROM sync_log WHERE seq > ? ORDER BY seq LIMIT ?', [0, limit])
            : await t.all('SELECT seq, tbl, uid FROM sync_log WHERE seq > ? AND node != ? ORDER BY seq LIMIT ?', [cursor, node, limit]);
            if (!rows.length) { const h = await head(t); return { cursor: cursor > 0 ? Math.max(cursor, h) : h, changes: [], has_more: false }; }
            let newCursor = Number(rows[rows.length - 1].seq);
            const seen = new Set(), items = [];
            for (const r of rows) {
                const key = r.tbl + '\u0000' + r.uid;
                if (seen.has(key) || !own(SPEC, r.tbl)) continue;
                seen.add(key);
                const st = await state(t, SPEC[r.tbl], r.uid);
                if (st) items.push(st);
            }
            items.sort((a, b) => ORDER[a.tbl] - ORDER[b.tbl]);
            const hasMore = rows.length === limit;
            if (!hasMore) newCursor = await head(t);
            return { cursor: newCursor, changes: items, has_more: hasMore };
        }

        /* ---------- Änderungen anwenden ---------- */
        async function resolveRef(t, table, uid) {
            if (uid === null || uid === undefined) return null;
            const r = await t.get(`SELECT id FROM ${table} WHERE uid = ?`, [uid]);
            if (r) return r.id;
            if (await t.get('SELECT 1 AS x FROM sync_tomb WHERE tbl = ? AND uid = ?', [table, uid])) return null;   // Ziel gelöscht: Verweis leeren
            throw new Pending(table + ':' + uid);
        }
        const log = (t, tbl, uid, node) => t.run('INSERT INTO sync_log (tbl, uid, node) VALUES (?, ?, ?)', [tbl, uid, node]);

        async function uniqueName(t, spec, values, rid) {
            const base = values.name;
            for (let n = 1, name = base; ; n++, name = `${base} (${n + 1})`) {
                let q = `SELECT 1 AS x FROM ${spec.name} WHERE name = ?`;
                const p = [name];
                if ('kind' in values && spec.name === 'manufacturers') { q += ' AND kind = ?'; p.push(values.kind); }
                if (spec.name === 'foods') { q += ' AND manufacturer_id IS ?'; p.push(values.manufacturer_id === undefined ? null : values.manufacturer_id); }
                if (rid !== null) { q += ' AND rowid != ?'; p.push(rid); }
                if (!(await t.get(q, p))) return name;
            }
        }

        async function afterWrite(t, spec, rid, changed) {   // Kopien (Namen) in anderen Tabellen nachziehen
            const tb = spec.name, row = await t.get(`SELECT * FROM ${tb} WHERE rowid = ?`, [rid]);
            if (!row) return;
            if (tb === 'cats' && changed.has('name')) {
                for (const x of ['feedings', 'vomits', 'findings']) await t.run(`UPDATE ${x} SET cat_name = ? WHERE cat_uid = ?`, [row.name, row.uid]);
                await t.run('UPDATE med_logs SET cat_name = ? WHERE cat_id = ?', [row.name, row.id]);
            }
            if (spec.catname && (changed.has('cat_uid') || changed.has('cat_name'))) {
                await t.run(`UPDATE ${tb} SET cat_name = (SELECT name FROM cats WHERE uid = ${tb}.cat_uid) WHERE rowid = ? AND cat_uid IN (SELECT uid FROM cats)`, [rid]);
            }
            if (tb === 'med_logs' && changed.has('cat_id')) {
                await t.run('UPDATE med_logs SET cat_name = (SELECT name FROM cats WHERE id = med_logs.cat_id) WHERE rowid = ? AND cat_id IN (SELECT id FROM cats)', [rid]);
            }
            if (tb === 'manufacturers' && changed.has('name')) await t.run('UPDATE feedings SET manufacturer_name = ? WHERE manufacturer_id = ?', [row.name, row.id]);
            if (tb === 'foods' && changed.has('name')) await t.run('UPDATE feedings SET food_name = ? WHERE food_id = ?', [row.name, row.id]);
            if (tb === 'meds' && changed.has('name')) await t.run('UPDATE med_logs SET med_name = ? WHERE med_id = ?', [row.name, row.id]);
        }
        const ftsOf = (r) => { try { const f = JSON.parse(r.fts || '{}'); return f && typeof f === 'object' ? f : {}; } catch (_) { return {}; } };

        async function applyOne(t, node, ch) {
            const tbl = ch.tbl, uid = ch.uid;
            if (typeof tbl !== 'string' || !own(SPEC, tbl) || typeof uid !== 'string' || !uid || uid.length > 80) return 'ignored';
            const spec = SPEC[tbl], mi = await info(t, tbl);
            if (!mi) return 'ignored';
            const row = await t.get(`SELECT rowid AS rid, * FROM ${tbl} WHERE uid = ?`, [uid]);
            const tomb = await t.get('SELECT hlc FROM sync_tomb WHERE tbl = ? AND uid = ?', [tbl, uid]), tombH = tomb ? tomb.hlc : null;

            if ('d' in ch) {   // Löschen
                const d = await sane(t, ch.d);
                if (d === null) return 'ignored';
                await observe(t, d);
                if (row) {
                    let newest = ZERO_HLC;
                    for (const h of Object.values(ftsOf(row))) if (typeof h === 'string' && h > newest) newest = h;
                    if (d <= newest) return 'ignored';   // eine spätere Bearbeitung gewinnt
                    await t.run(`DELETE FROM ${tbl} WHERE rowid = ?`, [row.rid]);
                } else if (tombH !== null && tombH >= d) return 'ignored';
                await t.run('INSERT OR REPLACE INTO sync_tomb (tbl, uid, hlc) VALUES (?, ?, ?)', [tbl, uid, d]);
                await log(t, tbl, uid, node);
                return 'applied';
            }

            const allowed = new Set(await wireCols(t, spec)), incoming = {};
            const f = ch.f && typeof ch.f === 'object' && !Array.isArray(ch.f) ? ch.f : {};
            for (const [col, pair] of Object.entries(f)) {
                if (!allowed.has(col) || !Array.isArray(pair) || pair.length !== 2) continue;
                const h = await sane(t, pair[1]);
                if (h === null) continue;
                incoming[col] = [pair[0], h];
            }
            const cols = Object.keys(incoming);
            if (!cols.length) return 'ignored';
            for (const c of cols) await observe(t, incoming[c][1]);
            if (!row && tombH !== null && !cols.some((c) => incoming[c][1] > tombH)) return 'ignored';

            const values = {};
            for (const c of cols) {
                let v = incoming[c][0];
                if (own(spec.refs, c)) { v = await resolveRef(t, spec.refs[c], v); if (v === null && mi.notnull.has(c)) v = 0; }
                values[c] = v === undefined ? null : v;
            }

            if (row) {
                const fts = ftsOf(row), take = {};
                for (const c of cols) if (incoming[c][1] > (fts[c] || '')) take[c] = values[c];
                if (!Object.keys(take).length) return 'ignored';
                for (const c of Object.keys(take)) fts[c] = incoming[c][1];
                if ('name' in take && NAME_UNIQUE.has(tbl)) take.name = await uniqueName(t, spec, { ...row, ...take }, row.rid);
                const k = Object.keys(take);
                await t.run(`UPDATE ${tbl} SET ${k.map((c) => c + ' = ?').join(', ')}, fts = ? WHERE rowid = ?`, [...k.map((c) => take[c]), JSON.stringify(fts), row.rid]);
                await afterWrite(t, spec, row.rid, new Set(k));
                await log(t, tbl, uid, node);
                return 'applied';
            }

            const fts = {};
            for (const c of cols) fts[c] = incoming[c][1];
            if ('name' in values && NAME_UNIQUE.has(tbl)) values.name = await uniqueName(t, spec, values, null);
            let r;
            try {
                r = await t.run(`INSERT INTO ${tbl} (${[...cols, 'uid', 'fts'].join(', ')}) VALUES (${[...cols, 'uid', 'fts'].map(() => '?').join(', ')})`,
                                [...cols.map((c) => values[c]), uid, JSON.stringify(fts)]);
            } catch (e) {
                if (e && e.code === 'NOTNULL') throw new Pending(`${tbl}:${uid}:unvollständig`);
                throw e;
            }
            await t.run('DELETE FROM sync_tomb WHERE tbl = ? AND uid = ?', [tbl, uid]);
            await afterWrite(t, spec, r.lastId, new Set(cols));
            await log(t, tbl, uid, node);
            return 'applied';
        }

        async function applyIn(t, node, changes) {
            const stats = { applied: 0, ignored: 0, pending: 0 };
            await t.run('UPDATE sync_ctx SET active = 1');
            let queue = [];
            for (const r of await t.all('SELECT payload FROM sync_pending')) { try { queue.push(JSON.parse(r.payload)); } catch (_) {} }
            await t.run('DELETE FROM sync_pending');
            queue.push(...changes.filter((c) => c && typeof c === 'object' && !Array.isArray(c)));
            queue.sort((a, b) => (own(ORDER, a.tbl) ? ORDER[a.tbl] : 99) - (own(ORDER, b.tbl) ? ORDER[b.tbl] : 99));
            for (;;) {
                const left = [];
                let progress = false;
                for (const ch of queue) {
                    try {
                        const res = await applyOne(t, node, ch);
                        stats[res === 'applied' ? 'applied' : 'ignored']++;
                        progress = progress || res === 'applied';
                    } catch (e) { if (e instanceof Pending) left.push(ch); else throw e; }
                }
                queue = left;
                if (!queue.length || !progress) break;
            }
            for (const ch of queue) {
                await t.run('INSERT OR REPLACE INTO sync_pending (tbl, uid, payload, created) VALUES (?, ?, ?, ?)', [ch.tbl || '', ch.uid || '', JSON.stringify(ch), Date.now() / 1000]);
            }
            stats.pending = queue.length;
            await t.run('UPDATE sync_ctx SET active = 0');
            return stats;
        }

        async function purgeIn(t, days, maxSeq) {   // nur Tombstones, deren Protokolleinträge schon gesendet wurden (seq <= maxSeq)
            const cutoff = Date.now() - days * 864e5;
            const rows = await t.all('SELECT tbl, uid FROM sync_tomb WHERE CAST(substr(hlc, 1, 13) AS INTEGER) < ? AND NOT EXISTS ' +
            '(SELECT 1 FROM sync_log l WHERE l.tbl = sync_tomb.tbl AND l.uid = sync_tomb.uid AND l.seq > ?)', [cutoff, maxSeq]);
            for (const r of rows) {
                await t.run('DELETE FROM sync_log WHERE tbl = ? AND uid = ?', [r.tbl, r.uid]);
                await t.run('DELETE FROM sync_tomb WHERE tbl = ? AND uid = ?', [r.tbl, r.uid]);
            }
            const p = await t.run('DELETE FROM sync_pending WHERE created < ?', [Date.now() / 1000 - days * 86400]);
            return { tombstones: rows.length, pending: p.changes };
        }

        return {
            purge: (days, maxSeq) => db.tx((t) => purgeIn(t, days, maxSeq)),
            collect: (node, cursor, limit) => db.tx((t) => collectIn(t, node, cursor, limit)),
 apply: (node, changes) => db.tx((t) => applyIn(t, node, changes)),
 node: async () => (await db.get('SELECT node FROM sync_clock')).node,
        };
    }

    const api = { create, ZERO_HLC };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SyncCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
