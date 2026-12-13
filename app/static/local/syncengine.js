/* local/syncengine.js – Abgleich mit einem MeowMetrics-Server (aus dem lokalen Modus).
 Benutzt den Sync-Kern (collect/apply) und /api/sync, /api/media/*. */
 (function (root) {
     class SyncError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
     const MEDIA = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,120}$/, BATCH = 100;

     function create(o) {
         const { db, core, files } = o;
         let running = false;
         const meta = {
             get: async (k) => { const r = await db.get('SELECT value FROM local_meta WHERE key = ?', [k]); return r ? r.value : null; },
  set: (k, v) => db.run('INSERT OR REPLACE INTO local_meta (key, value) VALUES (?, ?)', [k, String(v)]),
  del: (k) => db.run('DELETE FROM local_meta WHERE key = ?', [k]),
         };

         async function req(link, method, path, json, raw) {
             const headers = {};
             if (link.token) headers.Authorization = 'Bearer ' + link.token;
             let body;
             if (raw) { body = raw; headers['Content-Type'] = 'application/octet-stream'; }
             else if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
             const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
             const timer = ctl ? setTimeout(() => ctl.abort(), 90000) : null;
             let r;
             try { r = await o.fetch(link.server + path, { method, headers, body, signal: ctl ? ctl.signal : undefined }); }
             catch (e) { throw new SyncError('offline', 'Server nicht erreichbar. Prüfe Adresse und Internet; auf dem Server muss CORS_ORIGINS=https://localhost gesetzt sein.'); }
             finally { if (timer) clearTimeout(timer); }
             if (r.status === 401 && link.token) throw new SyncError('auth', 'Anmeldung am Server abgelaufen. Verbindung trennen und neu verbinden.');
             return r;
         }
         async function json(link, method, path, body) {
             const r = await req(link, method, path, body);
             let j = null; try { j = await r.json(); } catch (_) {}
             if (!r.ok) throw new SyncError('server', (j && typeof j.detail === 'string' && j.detail) || 'Serverfehler ' + r.status);
             return j;
         }

         /* ---------- Fotos ---------- */
         async function names() {
             const s = new Set(), add = (p) => { if (typeof p === 'string' && p.startsWith('/uploads/')) { const n = p.split('/').pop(); if (MEDIA.test(n)) s.add(n); } };
             for (const r of await db.all('SELECT images FROM findings')) { try { JSON.parse(r.images || '[]').forEach(add); } catch (_) {} }
             for (const r of await db.all('SELECT image_path FROM vomits')) add(r.image_path);
             for (const r of await db.all('SELECT photo FROM cats')) add(r.photo);
             return [...s];
         }
         const has = (n) => (files.has ? files.has(n) : files.read(n).then(() => true, () => false));
         const hard = (e) => { if (e && (e.code === 'auth' || e.code === 'offline')) throw e; };

         async function photos(link) {
             const res = { up: 0, down: 0, failed: 0, more: false };
             if (!files) return res;
             const local = [], absent = [];
             for (const n of await names()) ((await has(n)) ? local : absent).push(n);
             const missing = [];
             for (let i = 0; i < local.length; i += 500) missing.push(...(await json(link, 'POST', '/api/media/missing', { names: local.slice(i, i + 500) })).missing);
             for (const n of missing.slice(0, BATCH)) {
                 try { const r = await req(link, 'PUT', '/api/media/' + encodeURIComponent(n), undefined, await files.read(n)); if (r.ok) res.up++; else res.failed++; }
                 catch (e) { hard(e); res.failed++; }
             }
             for (const n of absent.slice(0, BATCH)) {
                 try {
                     const r = await req(link, 'GET', '/api/media/' + encodeURIComponent(n));
                     if (r.status === 200) { await files.put(n, new Uint8Array(await r.arrayBuffer())); res.down++; } else if (r.status !== 404) res.failed++;
                 } catch (e) { hard(e); res.failed++; }
             }
             res.more = missing.length > BATCH || absent.length > BATCH;
             return res;
         }

         /* ---------- Abgleich ---------- */
         async function syncNow(opts) {
             opts = opts || {};
             const link = o.getLink();
             if (!link) throw new SyncError('none', 'Nicht mit einem Server verbunden');
             if (running) return { skipped: true };
             running = true;
             try {
                 const srvNode = (await json(link, 'GET', '/api/sync/status')).node, me = await core.node();
                 if ((await meta.get('sync_server')) !== link.server) {   // anderer Server als beim letzten Abgleich: von vorn
                     await meta.set('sync_server', link.server); await meta.set('sync_sent', 0); await meta.set('sync_cursor', 0);
                 }
                 let sent = +(await meta.get('sync_sent') || 0), cursor = +(await meta.get('sync_cursor') || 0), pushed = 0, pulled = 0;
                 for (let round = 0; round < 200; round++) {
                     const out = await core.collect(srvNode, sent, 200);
                     const res = await json(link, 'POST', '/api/sync', { node: me, cursor, changes: out.changes, limit: 200 });
                     const st = await core.apply(srvNode, res.changes);
                     sent = out.cursor; cursor = res.cursor; pushed += out.changes.length; pulled += st.applied;
                     await meta.set('sync_sent', sent); await meta.set('sync_cursor', cursor);
                     if (!out.has_more && !res.has_more) break;
                 }
                 const ph = opts.photos === false ? { up: 0, down: 0, failed: 0, more: false } : await photos(link);
                 await meta.set('sync_last', Date.now());
                 const lastPurge = +(await meta.get('purge_last') || 0);
                 if (Date.now() - lastPurge > 864e5) {   // höchstens einmal am Tag, nur nach erfolgreichem Abgleich
                     try { await core.purge(90, sent); await meta.set('purge_last', Date.now()); } catch (_) {}
                 }
                 return { pushed, pulled, photosUp: ph.up, photosDown: ph.down, photosFailed: ph.failed, photosMore: ph.more };
             } finally { running = false; }
         }

         async function wipeLocal() {
             const before = await names();
             await db.tx(async (t) => {
                 await t.run('UPDATE sync_ctx SET active = 1');
                 for (const s of o.registry) await t.run(s.name === 'settings' ? "DELETE FROM settings WHERE key = 'default_drink'" : `DELETE FROM ${s.name}`);
                 for (const x of ['sync_log', 'sync_tomb', 'sync_pending']) await t.run(`DELETE FROM ${x}`);
                 await t.run('UPDATE sync_ctx SET active = 0');
             });
             if (files) for (const n of before) { try { await files.remove(n); } catch (_) {} }
         }

         /* mode: merge | upload | download */
         async function connect(server, user, pass, mode, opts) {
             const r = await req({ server }, 'POST', '/api/login', { username: user, password: pass, token: true });
             let j = null; try { j = await r.json(); } catch (_) {}
             if (!r.ok) throw new SyncError('auth', (j && typeof j.detail === 'string' && j.detail) || 'Anmeldung fehlgeschlagen');
             if (!j || !j.token) throw new SyncError('server', 'Das ist kein MeowMetrics-Server');
             const link = { server, token: j.token, auto: true, wifiOnly: true };
             const st = await json(link, 'GET', '/api/sync/status');
             if (mode === 'download') await wipeLocal();
             await meta.set('sync_server', server); await meta.set('sync_sent', 0);
             await meta.set('sync_cursor', mode === 'upload' ? st.cursor : 0);   // upload: bisherige Serverdaten nicht laden
             o.setLink(link);
             return syncNow({ photos: !opts || opts.photos !== false });
         }

         async function disconnect() {
             const link = o.getLink();
             if (link) { try { await req(link, 'POST', '/api/logout'); } catch (_) {} }
             for (const k of ['sync_sent', 'sync_cursor', 'sync_server', 'sync_last', 'purge_last']) await meta.del(k);
             o.setLink(null);
         }
         async function info() { return { last: +(await meta.get('sync_last') || 0), link: o.getLink() }; }

         return { connect, syncNow, disconnect, info, linked: () => !!o.getLink() };
     }

     const api = { create, SyncError };
     if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SyncEngine = api;
 })(typeof window !== 'undefined' ? window : globalThis);
