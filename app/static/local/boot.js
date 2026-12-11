/* local/boot.js – Start des lokalen Modus (Gerät: Capacitor-SQLite + Filesystem) und Selbsttest.
 Tests (jsdom) setzen window.LOCAL_ENV = { driver, fil*es, newDriver } und umgehen so die Plugins. */
(function (root) {
    const DB = 'meowmetrics', TESTDB = 'mm_selftest';
    const env = () => root.LOCAL_ENV || null;
    const plugins = () => (root.Capacitor && root.Capacitor.Plugins) || {};
    const rnd = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');

    function b64(bytes) {
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s);
    }
    /* Fotos liegen unter <App-Daten>/uploads/<name>, in der Datenbank steht wie am Server /uploads/<name> */
    function capFiles(FS) {
        const dir = 'DATA', top = 'uploads', path = (n) => top + '/' + n;
        return {
            async prepare() { try { await FS.mkdir({ path: top, directory: dir, recursive: true }); } catch (_) {} },
 async put(n, bytes) { await FS.writeFile({ path: path(n), data: b64(bytes), directory: dir, recursive: true }); },
 async remove(n) { await FS.deleteFile({ path: path(n), directory: dir }); },
 async has(n) { try { await FS.stat({ path: path(n), directory: dir }); return true; } catch (_) { return false; } },
 async read(n) { const r = await FS.readFile({ path: path(n), directory: dir }); return Uint8Array.from(atob(r.data), (c) => c.charCodeAt(0)); },
 async baseUri() { return (await FS.getUri({ path: top, directory: dir })).uri; },
        };
    }

    let current = null;
    async function start() {
        if (current) return current;
        const { createDB, capacitorDriver } = root.LocalDB, e = env();
        let driver, files, urlFor;
        if (e) {
            driver = e.driver; files = e.files;
            urlFor = e.urlFor || ((p) => 'local-file:' + p.split('/').pop());
        } else {
            const P = plugins();
            if (!P.CapacitorSQLite || !P.Filesystem) throw new Error('SQLite- oder Dateisystem-Plugin fehlt');
            driver = capacitorDriver(P.CapacitorSQLite, DB);
            await driver.open();
            files = capFiles(P.Filesystem);
            await files.prepare();
            const base = await files.baseUri();
            urlFor = (p) => root.Capacitor.convertFileSrc(base + '/' + p.split('/').pop());
        }
        await driver.exec('PRAGMA foreign_keys = OFF');   // wie der Server: Verweise werden nicht erzwungen
        const api = root.LocalAPI.create(createDB(driver), root.LOCAL_SCHEMA, files);
        await api.init();
        BACKEND.useLocal(api, urlFor);
        if (root.SyncCore && root.SyncEngine) {
            const core = root.SyncCore.create(api.db, root.LOCAL_SYNC);
            root.LocalSync = root.SyncEngine.create({ db: api.db, core, files, registry: root.LOCAL_SYNC.registry,
                getLink: () => BACKEND.cfg.link || null, setLink: (l) => BACKEND.setCfg({ link: l }), fetch: (u, i) => root.fetch(u, i) });
        }
        current = api;
        return api;
    }

    /* Selbsttest: eigene Test-Datenbank, die echten Daten werden nicht berührt */
    async function selftest() {
        const { createDB, capacitorDriver } = root.LocalDB, LocalAPI = root.LocalAPI, e = env(), out = [];
        const step = async (name, fn) => {
            try { const d = await fn(); out.push({ name, ok: true, detail: d === undefined ? '' : String(d) }); return true; }
            catch (err) { out.push({ name, ok: false, detail: (err && err.message) || String(err) }); return false; }
        };
        const must = (c, m) => { if (!c) throw new Error(m); };
        const P = plugins();
        let plugin = null, files, drv;
        if (!e) {
            if (!(await step('Plugins vorhanden', async () => {
                must(P.CapacitorSQLite, 'CapacitorSQLite fehlt'); must(P.Filesystem, 'Filesystem fehlt');
                plugin = P.CapacitorSQLite; return 'ok';
            }))) return out;
            files = capFiles(P.Filesystem);
            drv = capacitorDriver(plugin, TESTDB);
        } else { files = e.files; drv = e.newDriver(); }
        try {
            if (!(await step('Verbindung öffnen', async () => { if (drv.open) await drv.open(); return 'ok'; }))) return out;
            const db = createDB(drv);
            await step('SQLite-Version', async () => (await db.get('SELECT sqlite_version() AS v')).v);
            await step('JSON-Funktionen und printf', async () => {
                const r = await db.get("SELECT json_set(json_object('a', 1), '$.b', 2) AS j, json_extract('{\"x\":5}', '$.x') AS x, printf('%013d-%04d-%s', 5, 2, 'n') AS p");
                must(JSON.parse(r.j).b === 2 && Number(r.x) === 5, 'json: ' + r.j + ' / ' + r.x);
                must(r.p === '0000000000005-0002-n', 'printf: ' + r.p);
            });
            await step('Fremdschlüssel aus', async () => {
                await drv.exec('PRAGMA foreign_keys = OFF');
                const r = await db.all('PRAGMA foreign_keys');
                must(Number(Object.values(r[0] || { x: 1 })[0]) === 0, 'foreign_keys = ' + JSON.stringify(r));
            });
            const api = LocalAPI.create(db, root.LOCAL_SCHEMA, files);
            const nTrig = root.LOCAL_SCHEMA.ddl.filter((s) => /^\s*CREATE TRIGGER/i.test(s)).length;
            const ready = await step('Schema und Trigger anlegen', async () => {
                await api.init();
                const n = (await db.get("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'trigger'")).n;
                must(n === nTrig, `Trigger ${n} von ${nTrig}`);
                return `${n} Trigger`;
            });
            const tag = rnd(3);
            if (ready) {
                await step('Trigger über run(): uid, fts, Protokoll, lastId', async () => {
                    const n0 = (await db.get('SELECT COUNT(*) AS n FROM sync_log')).n;
                    const r = await db.run("INSERT INTO cats (name, species, sort) VALUES (?, 'cat', 1)", ['T' + tag]);
                    const row = await db.get('SELECT id, uid, fts FROM cats WHERE name = ?', ['T' + tag]);
                    must(row.uid && row.uid.length >= 8, 'uid fehlt');
                    must(JSON.parse(row.fts).name, 'fts leer');
                    must(Number(r.lastId) === row.id, `lastId ${r.lastId} statt ${row.id}`);
                    must((await db.get('SELECT COUNT(*) AS n FROM sync_log')).n === n0 + 1, 'Protokoll nach INSERT');
                    await db.run("UPDATE cats SET breed = 'x' WHERE id = ?", [row.id]);
                    must((await db.get('SELECT COUNT(*) AS n FROM sync_log')).n === n0 + 2, 'Protokoll nach UPDATE');
                    await db.run('DELETE FROM cats WHERE id = ?', [row.id]);
                    must(!!(await db.get("SELECT 1 AS x FROM sync_tomb WHERE tbl = 'cats' AND uid = ?", [row.uid])), 'Tombstone nach DELETE');
                });
                await step('Transaktion mit Rollback und Commit', async () => {
                    const cnt = async () => (await db.get('SELECT COUNT(*) AS n FROM cats')).n;
                    const n0 = await cnt();
                    try { await db.tx(async (t) => { await t.run("INSERT INTO cats (name, species, sort) VALUES (?, 'cat', 1)", ['R' + tag]); throw new Error('stop'); }); }
                    catch (x) { must(x.message === 'stop', 'falscher Fehler: ' + x.message); }
                    must((await cnt()) === n0, 'Rollback wirkungslos');
                    await db.tx(async (t) => { await t.run("INSERT INTO cats (name, species, sort) VALUES (?, 'cat', 1)", ['C' + tag]); });
                    must((await cnt()) === n0 + 1, 'Commit fehlt');
                    return drv.nativeTx ? 'über Plugin-Transaktionen' : 'BEGIN IMMEDIATE';
                });
                await step('INSERT OR REPLACE behält die uid (settings)', async () => {
                    await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('default_drink', 'Milch')");
                    const r = await db.get("SELECT uid FROM settings WHERE key = 'default_drink'");
                    must(r && r.uid === 'set:default_drink', 'uid: ' + (r && r.uid));
                    must(!(await db.get("SELECT 1 AS x FROM sync_tomb WHERE tbl = 'settings' AND uid = 'set:default_drink'")), 'Tombstone entstanden');
                });
                await step('Verweise werden nicht erzwungen', async () => {
                    await db.run("INSERT INTO foods (manufacturer_id, name) VALUES (99999, 'X' || ?)", [tag]);
                });
            }
            await step('Datei schreiben, lesen, löschen', async () => {
                const name = 'selftest_' + tag + '.jpg', data = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
                await files.put(name, data);
                let note = 'geschrieben';
                if (files.read) {
                    const back = await files.read(name);
                    must(back.length === data.length && data.every((b, i) => back[i] === b), 'Inhalt verschieden');
                    note = 'gelesen';
                }
                await files.remove(name);
                if (files.read) {
                    let gone = false;
                    try { await files.read(name); } catch (_) { gone = true; }
                    must(gone, 'Datei nach dem Löschen noch da');
                }
                return note + ' und gelöscht';
            });
            if (!e) await step('Foto-Adresse', async () => {
                const base = await files.baseUri(), u = root.Capacitor.convertFileSrc(base + '/x.jpg');
                return `${base} → ${u}`;
            });
        } finally {
            if (plugin) {
                try { await plugin.deleteDatabase({ database: TESTDB }); } catch (_) {}
                try { await plugin.closeConnection({ database: TESTDB }); } catch (_) {}
            }
        }
        return out;
    }
    async function selftestText() {
        const r = await selftest(), p = r.filter((x) => x.ok).length;
        return `Datenbank-Test: ${p} von ${r.length} bestanden\n` + r.map((x) => `${x.ok ? '✓' : '✗'} ${x.name}${x.detail ? ' – ' + x.detail : ''}`).join('\n');
    }

    root.LocalBoot = { start, selftest, selftestText };
})(typeof window !== 'undefined' ? window : globalThis);
