/* local/db.js – Datenbank-Adapter für den lokalen Modus.
   Ein Treiber (Capacitor-SQLite auf dem Gerät, node:sqlite in den Tests) liefert nur: query, run, exec.
   Der Adapter ergänzt Reihenfolge-Sperre, Transaktionen und einheitliche Fehlercodes.
   Wichtig: Innerhalb von tx(fn) nur das übergebene Objekt t benutzen, nie db.* (das würde sich selbst sperren). */
(function (root) {
  class DbError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }
  const codeOf = (msg) => /UNIQUE constraint failed/i.test(msg) ? 'UNIQUE'
    : /NOT NULL constraint failed/i.test(msg) ? 'NOTNULL'
    : /FOREIGN KEY constraint failed/i.test(msg) ? 'FOREIGN' : 'DB';
  const wrap = (e) => (e instanceof DbError) ? e : new DbError(codeOf(String(e && e.message || e)), String(e && e.message || e));

  function ops(driver) {   // Operationen ohne Sperre (für t innerhalb einer Transaktion)
    const guard = async (f) => { try { return await f(); } catch (e) { throw wrap(e); } };
    return {
      all: (sql, p) => guard(() => driver.query(sql, p || [])),
      get: (sql, p) => guard(async () => (await driver.query(sql, p || []))[0] || null),
      run: (sql, p) => guard(() => driver.run(sql, p || [])),   // -> {changes, lastId}
      exec: (sql) => guard(() => driver.exec(sql)),
    };
  }

  function createDB(driver) {
    let chain = Promise.resolve();
    const lock = (fn) => { const r = chain.then(fn, fn); chain = r.then(() => {}, () => {}); return r; };
    const base = ops(driver);
    const db = {
      all: (s, p) => lock(() => base.all(s, p)),
      get: (s, p) => lock(() => base.get(s, p)),
      run: (s, p) => lock(() => base.run(s, p)),
      exec: (s) => lock(() => base.exec(s)),
      /* Transaktion: alles oder nichts. fn bekommt t mit all/get/run/exec. */
      tx: (fn) => lock(async () => {
        await base.exec('BEGIN IMMEDIATE');
        try {
          const out = await fn(base);
          await base.exec('COMMIT');
          return out;
        } catch (e) {
          try { await base.exec('ROLLBACK'); } catch (_) {}
          throw e;   // Fehler unverändert weiterreichen (HttpError bleibt HttpError)
        }
      }),
    };
    return db;
  }

  /* Gerät: @capacitor-community/sqlite. Einzelne Anweisungen laufen über run() (der Plugin-Parser von execute()
     zerlegt Trigger-Rümpfe an Semikolons). Für CREATE gibt es den Rückfall auf execute(). Noch nicht auf dem Gerät erprobt:
     das zeigt der Selbsttest in boot.js. */
  function capacitorDriver(plugin, database) {
    const isDdl = (s) => /^\s*(CREATE|PRAGMA)\b/i.test(s);
    const txKind = (s) => { const m = /^\s*(BEGIN|COMMIT|ROLLBACK)\b/i.exec(s); return m && m[1].toUpperCase(); };
    let nativeTx = false;   // true, wenn BEGIN über execute() nicht ging und die Plugin-Transaktionen genutzt werden
    return {
      get nativeTx() { return nativeTx; },
      async open() {
        try { await plugin.createConnection({ database, version: 1, encrypted: false, mode: 'no-encryption', readonly: false }); }
        catch (e) { if (!/already exists/i.test(String(e && e.message))) throw e; }
        await plugin.open({ database, readonly: false });
      },
      async query(sql, params) {
        const r = await plugin.query({ database, statement: sql, values: params || [], readonly: false });
        return (r.values || []).filter((x) => x && !x.ios_columns);
      },
      async run(sql, params) {
        const r = await plugin.run({ database, statement: sql, values: params || [], transaction: false, readonly: false });
        const c = r.changes || {};
        return { changes: c.changes || 0, lastId: c.lastId };
      },
      async exec(sql) {
        const k = txKind(sql);
        if (k) {
          if (!nativeTx) {
            try { await plugin.execute({ database, statements: sql, transaction: false }); return; }
            catch (e) { if (k !== 'BEGIN') throw e; nativeTx = true; }
          }
          if (k === 'BEGIN') await plugin.beginTransaction({ database });
          else if (k === 'COMMIT') await plugin.commitTransaction({ database });
          else await plugin.rollbackTransaction({ database });
          return;
        }
        try { await plugin.run({ database, statement: sql, values: [], transaction: false, readonly: false }); }
        catch (e) {
          if (!isDdl(sql)) throw e;
          await plugin.execute({ database, statements: sql, transaction: false });
        }
      },
    };
  }

  const api = { createDB, capacitorDriver, DbError };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LocalDB = api;
})(typeof window !== 'undefined' ? window : globalThis);
