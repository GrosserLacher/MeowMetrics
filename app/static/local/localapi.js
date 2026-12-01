/* local/localapi.js – lokale Variante der Server-API (Übertragung der Python-Module).
   Schritt 2.3a: init(), Router und alle Lese-Aufrufe für /api/bootstrap. Schreibende Aufrufe folgen. */
(function (root) {
  class HttpError extends Error {
    constructor(status, detail) { super(detail); this.status = status; this.detail = detail; }
  }
  const FEATURE_KEYS = ['food', 'snack', 'drink', 'meds', 'vomit', 'stool', 'finding', 'medical', 'vaccination',
    'values', 'treatment', 'petinfo', 'stats', 'report', 'push'];
  const UNKNOWN = ['Unbekannt', 'Unknown'];
  const TEXT_FIELDS = ['breed', 'color', 'chip_number', 'chip_location', 'markings', 'allergies', 'conditions',
    'permanent_meds', 'attending_doctor'];
  const PROFILE_COLS = [...TEXT_FIELDS, 'gender_fixed', 'chip_date', 'lifestyle', 'photo'];
  const LOCAL_USER = { id: 1, username: 'lokal', is_admin: true };

  /* ---------- Lesen (q = db oder t einer Transaktion) ---------- */
  const R = {
    animals: (q) => q.all('SELECT id, name, species, sort FROM cats ORDER BY sort, id'),

    async catalog(q, kind) {
      if (!['food', 'snack', 'drink'].includes(kind)) throw new HttpError(400, 'Unbekannte Art');
      const out = [];
      for (const m of await q.all('SELECT id, name FROM manufacturers WHERE kind = ? ORDER BY name COLLATE NOCASE', [kind])) {
        const foods = await q.all('SELECT id, name FROM foods WHERE manufacturer_id = ? ORDER BY name COLLATE NOCASE', [m.id]);
        out.push({ id: m.id, name: m.name, kind, foods });
      }
      return out;
    },

    feedings: (q, limit) => q.all('SELECT * FROM feedings ORDER BY timestamp DESC, id DESC LIMIT ?', [limit]),

    async recentFeedings(q, cat, ts) {   // 12 Stunden vor dem Spucken (wie get_recent_feedings_for_vomit)
      const m = /^(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)/.exec(ts || '');
      if (!m) return [];
      const end = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
      const f = (ms) => new Date(ms).toISOString().slice(0, 16);
      const a = f(end - 12 * 36e5), b = f(end);
      const sel = 'SELECT cat_name, manufacturer_name, food_name, timestamp, kind FROM feedings WHERE ';
      return UNKNOWN.includes(cat)
        ? q.all(sel + 'timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC', [a, b])
        : q.all(sel + 'cat_name = ? AND timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC', [cat, a, b]);
    },

    async vomits(q, limit) {
      const rows = await q.all('SELECT * FROM vomits ORDER BY timestamp DESC LIMIT ?', [limit]);
      for (const r of rows) {
        r.vomit_type = r.vomit_type || 'food';
        r.recent_feedings = await R.recentFeedings(q, r.cat_name, r.timestamp);
      }
      return rows;
    },

    async vomitTypes(q, hidden) {
      const rows = await q.all('SELECT key, label, emoji, relevant, hidden FROM vomit_types' +
        (hidden ? '' : ' WHERE hidden = 0') + ' ORDER BY sort, key');
      return rows.map((r) => ({ ...r, relevant: !!r.relevant, hidden: !!r.hidden }));
    },

    ratingLevels: (q) => q.all('SELECT score, label, emoji FROM rating_levels ORDER BY score DESC'),

    async defaultDrink(q) {
      const r = await q.get("SELECT value FROM settings WHERE key = 'default_drink'");
      return { name: r ? r.value : 'Wasser' };
    },

    meds: (q) => q.all("SELECT id, name, dose, COALESCE(unit, '') AS unit FROM meds WHERE hidden = 0 ORDER BY sort, name COLLATE NOCASE"),

    async medLogs(q, limit) {
      const rows = await q.all('SELECT * FROM med_logs ORDER BY timestamp DESC, id DESC LIMIT ?', [Math.max(1, Math.min(limit, 20000))]);
      return rows.map((r) => ({ ...r, with_food: !!r.with_food }));
    },

    async findings(q, kind, limit) {
      const rows = await q.all('SELECT * FROM findings' + (kind ? ' WHERE kind = ?' : '') +
        ' ORDER BY timestamp DESC, id DESC LIMIT ?', kind ? [kind, limit] : [limit]);
      return rows.map((r) => {
        let images = [];
        try { images = JSON.parse(r.images || '[]'); } catch (_) {}
        return { ...r, images, details: (r.details || '').split(',').filter(Boolean) };
      });
    },

    async features(q) {
      const row = await q.get("SELECT value FROM local_meta WHERE key = 'features'");
      const done = await q.get("SELECT value FROM local_meta WHERE key = 'features_setup_done'");
      let stored = {};
      try { stored = JSON.parse(row ? row.value : '{}'); } catch (_) {}
      const features = {};
      for (const k of FEATURE_KEYS) features[k] = k in stored ? !!stored[k] : true;
      return { features, setup_done: !!(done && done.value === '1'), users: 1 };
    },

    async healthOverview(q) {
      const fields = await q.all('SELECT id, name, unit, builtin FROM health_fields WHERE hidden = 0 ORDER BY sort, id');
      const births = await q.all("SELECT id, birthday FROM cats WHERE birthday IS NOT NULL AND birthday != ''");
      const birthdays = {};
      births.forEach((b) => { birthdays[String(b.id)] = b.birthday; });
      return { fields: fields.map((f) => ({ ...f, builtin: !!f.builtin })), birthdays };
    },

    healthValues: (q, limit) => q.all('SELECT * FROM health_values ORDER BY ts DESC, id DESC LIMIT ?', [limit]),

    async profiles(q) {
      const rows = await q.all('SELECT * FROM cats ORDER BY sort, id');
      return rows.map((r) => {
        const d = { id: r.id, name: r.name, species: r.species || 'cat', sort: r.sort, birthday: r.birthday || '' };
        PROFILE_COLS.forEach((c) => { d[c] = r[c] || ''; });
        d.vet_clinic_id = r.vet_clinic_id === undefined ? null : r.vet_clinic_id;
        return d;
      });
    },

    vaccinations: (q) => q.all("SELECT id, cat_id, vaccine_name, date_given, valid_until, COALESCE(no_expiry, 0) AS no_expiry, planned_date, created_by_name FROM vaccinations ORDER BY COALESCE(valid_until, '9999'), id"),

    async treatments(q) {
      const rows = await q.all('SELECT t.*, c.name AS cat_name FROM treatments t LEFT JOIN cats c ON c.id = t.cat_id ' +
        'ORDER BY t.is_active DESC, t.start_timestamp DESC, t.id DESC');
      const out = [];
      for (const r of rows) {
        const logs = await q.all('SELECT id, treatment_id, timestamp, log_type, value_comment, created_by_name FROM treatment_logs ' +
          'WHERE treatment_id = ? ORDER BY timestamp, id', [r.id]);
        out.push({ ...r, is_active: !!r.is_active, logs });
      }
      return out;
    },

    vets: (q) => q.all('SELECT id, name, address, phone, email FROM vet_clinics ORDER BY name COLLATE NOCASE'),

    async vaccineTypes(q) {
      const rows = await q.all('SELECT id, name, builtin FROM vaccine_types WHERE hidden = 0 ORDER BY builtin DESC, sort, name COLLATE NOCASE');
      return rows.map((r) => ({ ...r, builtin: !!r.builtin }));
    },

    async bootstrap(q) {
      return {
        animals: await R.animals(q),
        food: await R.catalog(q, 'food'), snack: await R.catalog(q, 'snack'), drink: await R.catalog(q, 'drink'),
        feedings: await R.feedings(q, 5000),
        vomits: await R.vomits(q, 2000),
        vomit_types: await R.vomitTypes(q, true),
        rating_levels: await R.ratingLevels(q),
        default_drink: await R.defaultDrink(q),
        meds: await R.meds(q), med_logs: await R.medLogs(q, 5000),
        findings: await R.findings(q, null, 3000),
        features: await R.features(q),
        health_overview: await R.healthOverview(q),
        health_values: await R.healthValues(q, 5000),
        profiles: await R.profiles(q),
        vaccinations: await R.vaccinations(q),
        treatments: await R.treatments(q),
        vets: await R.vets(q),
        vaccine_types: await R.vaccineTypes(q),
      };
    },
  };

  /* ---------- Einrichtung ---------- */
  async function init(db, schema) {
    await db.exec('CREATE TABLE IF NOT EXISTS local_meta (key TEXT PRIMARY KEY, value TEXT)');
    if (await db.get("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'cats'")) return false;
    const rnd = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
    await db.tx(async (t) => {
      for (const sql of schema.ddl) await t.exec(sql);
      await t.run('INSERT INTO sync_ctx (active) VALUES (1)');   // Trigger ruhen, solange die Beispieldaten eingespielt werden
      await t.run('INSERT INTO sync_clock (last_ms, counter, node) VALUES (0, 0, ?)', ['loc-' + rnd]);
      for (const s of schema.seed) {
        const sql = `INSERT INTO ${s.t} (${s.c.join(', ')}) VALUES (${s.c.map(() => '?').join(', ')})`;
        for (const row of s.r) await t.run(sql, row);
      }
      await t.run('UPDATE sync_ctx SET active = 0');
      const node = (await t.get('SELECT node FROM sync_clock')).node;
      for (const s of schema.seed) {   // Beispieldaten ins Protokoll, damit der erste Abgleich sie kennt
        if (s.c.includes('uid')) {
          await t.run(`INSERT INTO sync_log (tbl, uid, node) SELECT ?, uid, ? FROM ${s.t} WHERE uid IS NOT NULL`, [s.t, node]);
        }
      }
      await t.run("INSERT INTO local_meta (key, value) VALUES ('prefs', '{}')");
    });
    return true;
  }

  /* ---------- Router ---------- */
  function create(db, schema) {
    const routes = [];
    const add = (method, re, fn) => routes.push([method, re, fn]);
    const num = (v, d) => (v === undefined || v === '' || isNaN(+v) ? d : +v);

    add('GET', /^\/api\/bootstrap$/, () => db.tx((t) => R.bootstrap(t)));
    add('GET', /^\/api\/animals$/, () => R.animals(db));
    add('GET', /^\/api\/animals\/profiles$/, () => R.profiles(db));
    add('GET', /^\/api\/catalog$/, ({ query }) => R.catalog(db, query.kind || 'food'));
    add('GET', /^\/api\/feedings$/, ({ query }) => R.feedings(db, num(query.limit, 1000)));
    add('GET', /^\/api\/vomits$/, ({ query }) => R.vomits(db, num(query.limit, 200)));
    add('GET', /^\/api\/vomit-types$/, ({ query }) => R.vomitTypes(db, query.include_hidden === 'true'));
    add('GET', /^\/api\/rating-levels$/, () => R.ratingLevels(db));
    add('GET', /^\/api\/default-drink$/, () => R.defaultDrink(db));
    add('GET', /^\/api\/meds$/, () => R.meds(db));
    add('GET', /^\/api\/med-logs$/, ({ query }) => R.medLogs(db, num(query.limit, 2000)));
    add('GET', /^\/api\/findings$/, ({ query }) => R.findings(db, query.kind || null, Math.max(1, Math.min(num(query.limit, 2000), 20000))));
    add('GET', /^\/api\/features$/, () => R.features(db));
    add('GET', /^\/api\/health\/overview$/, () => R.healthOverview(db));
    add('GET', /^\/api\/health\/values$/, ({ query }) => R.healthValues(db, num(query.limit, 5000)));
    add('GET', /^\/api\/health\/vaccinations$/, () => R.vaccinations(db));
    add('GET', /^\/api\/health\/treatments$/, () => R.treatments(db));
    add('GET', /^\/api\/health\/vaccine-types$/, () => R.vaccineTypes(db));
    add('GET', /^\/api\/vets$/, () => R.vets(db));
    add('GET', /^\/api\/auth\/status$/, () => ({ needs_setup: false, user: LOCAL_USER }));
    add('GET', /^\/api\/prefs$/, async () => {
      const r = await db.get("SELECT value FROM local_meta WHERE key = 'prefs'");
      return JSON.parse(r ? r.value : '{}');
    });

    async function request(method, url, o) {
      const [path, qs] = url.split('?');
      const query = Object.fromEntries(new URLSearchParams(qs || ''));
      for (const [m, re, fn] of routes) {
        const hit = m === method && re.exec(path);
        if (hit) return fn({ query, json: o && o.json, form: o && o.form, match: hit });
      }
      throw new HttpError(404, 'Nicht gefunden: ' + method + ' ' + path);
    }
    return { request, init: () => init(db, schema), db };
  }

  const api = { create, init, HttpError, R, LOCAL_USER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LocalAPI = api;
})(typeof window !== 'undefined' ? window : globalThis);
