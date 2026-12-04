// Treiber für node:sqlite, gleiche Schnittstelle wie capacitorDriver
const { DatabaseSync } = require('node:sqlite');
module.exports = function nodeDriver(file = ':memory:') {
  const d = new DatabaseSync(file);
  d.exec('PRAGMA foreign_keys = OFF');
  return {
    raw: d,
    async query(sql, p) { return d.prepare(sql).all(...(p || [])).map((r) => ({ ...r })); },
    async run(sql, p) { const r = d.prepare(sql).run(...(p || [])); return { changes: Number(r.changes), lastId: Number(r.lastInsertRowid) }; },
    async exec(sql) { d.exec(sql); },
  };
};
