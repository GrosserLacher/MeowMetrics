const { createDB, DbError } = require('../../app/static/local/db.js');
const nodeDriver = require('./node-driver.js');
let fails = 0; const ok = (c, m) => { console.log((c ? '  OK  ' : ' FEHL ') + m); if (!c) fails++; };
(async () => {
  const db = createDB(nodeDriver());
  await db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, n TEXT UNIQUE NOT NULL)');
  const r = await db.run('INSERT INTO t (n) VALUES (?)', ['a']);
  ok(r.changes === 1 && r.lastId === 1, 'run liefert changes und lastId');
  try { await db.run('INSERT INTO t (n) VALUES (?)', ['a']); ok(false, 'UNIQUE wird erkannt'); }
  catch (e) { ok(e instanceof DbError && e.code === 'UNIQUE', 'UNIQUE wird erkannt'); }
  try { await db.run('INSERT INTO t (n) VALUES (NULL)'); ok(false, 'NOT NULL wird erkannt'); }
  catch (e) { ok(e.code === 'NOTNULL', 'NOT NULL wird erkannt'); }
  class Mein extends Error {}
  try { await db.tx(async (t) => { await t.run('INSERT INTO t (n) VALUES (?)', ['b']); throw new Mein('x'); }); }
  catch (e) { ok(e instanceof Mein, 'eigene Fehler bleiben unverändert'); }
  ok((await db.all('SELECT * FROM t')).length === 1, 'Rollback nach Fehler in tx');
  await db.tx(async (t) => { await t.run('INSERT INTO t (n) VALUES (?)', ['c']); });
  ok((await db.get('SELECT n FROM t WHERE n = ?', ['c'])).n === 'c', 'Commit');
  // Reihenfolge: parallele Aufrufe laufen nacheinander, ohne Verklemmung
  const out = []; await Promise.all([1, 2, 3].map((i) => db.tx(async (t) => { await t.run('INSERT INTO t (n) VALUES (?)', ['p' + i]); out.push(i); })));
  ok(out.join() === '1,2,3', 'Sperre hält die Reihenfolge');
  console.log(fails ? `\n${fails} FEHLER` : '\nalles ok'); process.exit(fails ? 1 : 0);
})();
