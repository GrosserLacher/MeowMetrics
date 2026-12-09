/* local/localapi.js – lokale Variante der Server-API (Übertragung der Python-Module).
   Schritt 2.3a: init(), Router und alle Lese-Aufrufe für /api/bootstrap. Schreibende Aufrufe folgen. */
(function (root) {
  class HttpError extends Error {
    constructor(status, detail) { super(detail); this.status = status; this.detail = detail; }
  }
  const isNode = typeof module !== 'undefined' && module.exports;
  const LR = () => (isNode ? require('./report.js') : root.LocalReport);
  const LZ = () => (isNode ? require('./zip.js') : root.LocalZip);
  const LC = () => (isNode ? require('./synccore.js') : root.SyncCore);
  const LS = () => root.LOCAL_SYNC;
  const ZERO = '0000000000000-0000-0';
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

  /* ---------- Prüfen (wie Pydantic und clean_birthday im Server) ---------- */
  const SPECIES = ['cat', 'dog'];
  const KINDS = ['food', 'snack', 'drink'];
  const GENDERS = ['', 'female', 'female_spayed', 'male', 'male_neutered'];
  const LIFESTYLES = ['', 'indoor', 'occasional', 'outdoor'];
  const PROFILE_ORDER = ['species', 'birthday', 'breed', 'gender_fixed', 'lifestyle', 'color', 'chip_number',
    'chip_date', 'chip_location', 'markings', 'allergies', 'conditions', 'permanent_meds', 'attending_doctor', 'vet_clinic_id'];
  const LIMITS = { breed: 80, color: 80, chip_number: 40, chip_location: 80, markings: 300, allergies: 2000,
    conditions: 2000, permanent_meds: 2000, attending_doctor: 120 };

  const bad422 = () => new HttpError(422, 'Ungültige Eingabe');
  const isInt = (v) => (typeof v === 'number' && Number.isInteger(v)) || (typeof v === 'string' && /^\s*-?\d+\s*$/.test(v));
  const body = (j) => { if (!j || typeof j !== 'object' || Array.isArray(j)) throw bad422(); return j; };
  const reqStr = (j, k) => { if (typeof j[k] !== 'string') throw bad422(); return j[k]; };
  const defStr = (j, k, d) => { if (j[k] === undefined) return d; if (typeof j[k] !== 'string') throw bad422(); return j[k]; };
  const optStr = (j, k) => { if (j[k] === undefined || j[k] === null) return null; if (typeof j[k] !== 'string') throw bad422(); return j[k]; };
  const reqInt = (j, k) => { if (!isInt(j[k])) throw bad422(); return parseInt(j[k], 10); };
  const cut = (s, n) => Array.from(s).slice(0, n).join('');   // Python schneidet nach Zeichen, nicht nach UTF-16-Einheiten

  function parseDay(s) {   // YYYY-MM-DD als lokales Datum, null wenn es das Datum nicht gibt (wie strptime)
    const [y, m, d] = s.split('-').map(Number);
    if (y < 1) return null;
    const x = new Date(2000, 0, 1);
    x.setFullYear(y, m - 1, d);
    x.setHours(0, 0, 0, 0);
    return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d ? x : null;
  }
  function cleanBirthday(raw) {
    const b = (raw == null ? '' : String(raw)).trim() || null;
    if (b) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b)) throw new HttpError(400, 'Datum ungültig');
      const d = parseDay(b);
      if (!d) throw new HttpError(400, 'Datum ungültig');
      if (d > new Date()) throw new HttpError(400, 'Geburtstag liegt in der Zukunft');
    }
    return b;
  }

  /* ---------- Fütterungen und Spucken ---------- */
  const pad2 = (n) => String(n).padStart(2, '0');
  const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
  const maxScore = async (q) => ((await q.get('SELECT MAX(score) AS m FROM rating_levels')) || {}).m || 3;

  function feedBody(j) {
    j = body(j);
    const cr = j.cat_ratings;
    if (!cr || typeof cr !== 'object' || Array.isArray(cr)) throw bad422();
    const ratings = {};
    for (const [k, v] of Object.entries(cr)) { if (!isInt(v)) throw bad422(); ratings[k] = parseInt(v, 10); }
    const kind = optStr(j, 'kind');
    return { ratings, mid: reqInt(j, 'manufacturer_id'), fid: reqInt(j, 'food_id'),
      notes: j.notes === undefined ? '' : optStr(j, 'notes'), ts: optStr(j, 'timestamp'),
      kind: KINDS.includes(kind) ? kind : 'food' };
  }

  async function writeFeedings(t, batch, p, ratings, creator) {
    const man = await t.get('SELECT name FROM manufacturers WHERE id = ?', [p.mid]);
    const food = await t.get('SELECT name FROM foods WHERE id = ?', [p.fid]);
    if (!man || !food) throw new HttpError(400, 'Hersteller oder Sorte ungültig');
    const top = await maxScore(t);
    if (Object.values(ratings).some((r) => r < 1 || r > top)) throw new HttpError(400, `Bewertung muss zwischen 1 und ${top} liegen`);
    const ts = p.ts || nowLocal(), ids = [];
    for (const [cat, rating] of Object.entries(ratings)) {
      const r = await t.run('INSERT INTO feedings (batch_id, cat_name, manufacturer_id, food_id, manufacturer_name, food_name, rating, ' +
        'notes, timestamp, kind, created_by, created_by_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        [batch, cat, p.mid, p.fid, man.name, food.name, rating, p.notes, ts, p.kind, creator.id, creator.username]);
      ids.push(r.lastId);
    }
    return ids;
  }

  function formOf(f) {   // FormData (App) oder einfaches Objekt (Tests); wiederholte Felder werden zur Liste
    const o = {};
    if (!f) return o;
    if (typeof FormData !== 'undefined' && f instanceof FormData) {
      for (const [k, v] of f.entries()) { if (k in o) o[k] = [].concat(o[k], v); else o[k] = v; }
    } else Object.assign(o, f);
    return o;
  }

  /* Wie FastAPI: ein leerer Text in einem Formularfeld gilt als nicht gesendet */
  const fstr = (o, k) => (typeof o[k] === 'string' && o[k] !== '') ? o[k] : undefined;

  /* ---------- Präparate, Einstellungen, Kategorien ---------- */
  const defBool = (j, k, d) => { if (j[k] === undefined) return d; if (typeof j[k] !== 'boolean') throw bad422(); return j[k]; };
  const hex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, '0')).join('');
  const BUILTIN_VOMIT = ['food', 'bile_grass', 'hairball', 'other'];
  const setMeta = (q, k, v) => q.run('INSERT OR REPLACE INTO local_meta (key, value) VALUES (?, ?)', [k, v]);

  function isoOk(s) {   // wie datetime.fromisoformat für die üblichen Formen
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (!m || !parseDay(`${m[1]}-${m[2]}-${m[3]}`)) return false;
    return +(m[4] || 0) < 24 && +(m[5] || 0) < 60;
  }

  async function ensureDefaultDrink(t) {   // wie _ensure_default_drink
    const row = await t.get("SELECT value FROM settings WHERE key = 'default_drink'");
    const name = row ? row.value : 'Wasser';
    if (await t.get("SELECT 1 AS x FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id WHERE m.kind = 'drink' AND f.name = ?", [name])) return;
    const m = await t.get("SELECT id FROM manufacturers WHERE name = 'Standard' AND kind = 'drink'");
    const mid = m ? m.id : (await t.run("INSERT INTO manufacturers (name, kind) VALUES ('Standard', 'drink')")).lastId;
    await t.run('INSERT OR IGNORE INTO foods (manufacturer_id, name) VALUES (?, ?)', [mid, name]);
  }

  /* ---------- Gesundheit, Impfpass, Behandlungen, Praxen ---------- */
  const optInt = (j, k) => { if (j[k] === undefined || j[k] === null) return null; if (!isInt(j[k])) throw bad422(); return parseInt(j[k], 10); };
  const optBool = (j, k) => { if (j[k] === undefined || j[k] === null) return null; if (typeof j[k] !== 'boolean') throw bad422(); return j[k]; };
  const reqNum = (j, k) => {
    const v = j[k];
    if (typeof v === 'number' && isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '' && isFinite(+v)) return +v;
    throw bad422();
  };
  const patch = async (t, table, upd, id) => {
    const c = Object.keys(upd);
    if (c.length) await t.run(`UPDATE ${table} SET ${c.map((x) => x + ' = ?').join(', ')} WHERE id = ?`, [...Object.values(upd), id]);
  };
  function isoDate(raw, label) {   // wie _iso_date
    const v = (raw == null ? '' : String(raw)).trim();
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || !parseDay(v)) throw new HttpError(400, `${label}: Datum ungültig`);
    return v;
  }
  function cleanTs(raw, label) {   // wie _clean_ts in health.py
    const v = cut((raw == null ? '' : String(raw)).trim(), 16);
    if (!isoOk(v)) throw new HttpError(400, `${label} ungültig`);
    return v;
  }
  function cleanInterval(v) {
    if (v === null || v === undefined) return null;
    if (v < 1 || v > 168) throw new HttpError(400, 'Intervall muss zwischen 1 und 168 Stunden liegen');
    return v;
  }
  const titleTaken = async (q, cat, title, ex) =>
  !!(await q.get('SELECT 1 AS x FROM treatments WHERE cat_id = ? AND lower(title) = lower(?) AND id != ?', [cat, title, ex]));
  const TITLE_TAKEN = 'Für dieses Tier gibt es bereits eine Behandlung mit dieser Bezeichnung';

  function vetClean(json) {
    const j = body(json);
    const name = reqStr(j, 'name').trim(), address = defStr(j, 'address', ''), phone = defStr(j, 'phone', ''), email = defStr(j, 'email', '').trim();
    if (!name) throw new HttpError(400, 'Name der Praxis darf nicht leer sein');
    if (email && (!email.includes('@') || email.includes(' ') || Array.from(email).length > 120)) throw new HttpError(400, 'E-Mail-Adresse ungültig');
    return { name: cut(name, 120), address: cut(address.trim(), 300), phone: cut(phone.trim(), 40), email };
  }

  /* ---------- Kot/Befunde und Fotos ---------- */
  const FIND_KINDS = ['stool', 'skin', 'wound', 'ear', 'other'];
  const FLAGS = ['blood', 'mucus', 'worms'];
  const IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif'];
  const MAX_FINDING = 12 * 1024 * 1024, MAX_PET = 8 * 1024 * 1024;
  const NOT_IMAGE = 'Nur Fotos im Format JPG, PNG, WebP oder GIF erlaubt';
  let fileSeq = 0;
  const stamp = () => {   // JJJJMMTT_HHMMSS_ffffff, eindeutig auch innerhalb einer Millisekunde
    const d = new Date();
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}_` +
    String(d.getMilliseconds() * 1000 + (fileSeq++ % 1000)).padStart(6, '0');
  };
  const isFile = (v) => !!v && typeof v === 'object' && typeof v.arrayBuffer === 'function';
  const fileList = (v) => (Array.isArray(v) ? v : (v === undefined || v === null) ? [] : [v]).filter((x) => isFile(x) && x.name);
  const bytesOf = async (f) => new Uint8Array(await f.arrayBuffer());

  function extFromBytes(b) {   // wie _ext_from_bytes
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return '.jpg';
    if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return '.png';
    const s = (a, z) => String.fromCharCode(...b.slice(a, z));
    if (s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP') return '.webp';
    if (s(0, 6) === 'GIF87a' || s(0, 6) === 'GIF89a') return '.gif';
    return null;
  }
  function imgExt(name) {   // wie os.path.splitext(...)[1].lower(), unbekannt -> .jpg
    const rest = String(name).split('/').pop().replace(/^\.+/, '');
    const dot = rest.lastIndexOf('.');
    const e = dot >= 0 ? rest.slice(dot).toLowerCase() : '';
    return IMG_EXT.includes(e) ? e : '.jpg';
  }
  const cleanDetails = (raw) => {
    const set = new Set((raw || '').split(',').map((x) => x.trim()));
    return FLAGS.filter((x) => set.has(x)).join(',');
  };
  function findTs(raw) {   // wie _clean_ts in findings.py (leer -> jetzt)
    const v = cut((raw || '').trim(), 16) || nowLocal();
    if (!isoOk(v)) throw new HttpError(400, 'Zeitpunkt ungültig');
    return v;
  }
  const jsonList = (a) => '[' + a.map((s) => JSON.stringify(s)).join(', ') + ']';   // wie json.dumps in Python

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
  function create(db, schema, files) {
    const routes = [];
    const add = (method, re, fn) => routes.push([method, re, fn]);
    const num = (v, d) => (v === undefined || v === '' || isNaN(+v) ? d : +v);
    const putFile = async (name, bytes) => {
      if (!files) throw new HttpError(501, 'Kein Dateispeicher');
      await files.put(name, bytes);
      return '/uploads/' + name;
    };
    const dropFiles = async (paths) => {
      if (!files) return;
      for (const p of paths) { if (!p) continue; try { await files.remove(String(p).split('/').pop()); } catch (_) {} }
    };
    /* ----- Export (CSV, Bericht), Sicherung, Wiederherstellung ----- */
    const enc = (s) => new TextEncoder().encode(s);
    const MEDIA_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,120}$/, IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
    const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.heic': 'image/heic', '.heif': 'image/heif' };
    const toB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };

    async function referencedFiles(q) {
      const s = new Set(), add = (p) => { if (p && typeof p === 'string' && p.startsWith('/uploads/')) s.add(p.split('/').pop()); };
      for (const r of await q.all('SELECT images FROM findings')) { try { JSON.parse(r.images || '[]').forEach(add); } catch (_) {} }
      for (const r of await q.all('SELECT image_path FROM vomits')) add(r.image_path);
      for (const r of await q.all('SELECT photo FROM cats')) add(r.photo);
      return s;
    }

    async function embedImages(html) {   // Fotos als data:-Adressen einbetten (höchstens 40 MB), damit die Datei allein lesbar ist
      if (!files || !files.read) return html;
      const re = /(['"])(\/uploads\/[A-Za-z0-9][A-Za-z0-9_.-]*)\1/g;
      const paths = [...new Set([...html.matchAll(re)].map((m) => m[2]))];
      let budget = 40 * 1024 * 1024;
      const map = {};
      for (const p of paths) {
        try {
          const b = await files.read(p.split('/').pop());
          if (b.length > budget) continue;
          budget -= b.length;
          const dot = p.lastIndexOf('.');
          map[p] = 'data:' + (MIME[dot >= 0 ? p.slice(dot).toLowerCase() : ''] || 'image/jpeg') + ';base64,' + toB64(b);
        } catch (_) {}
      }
      return html.replace(re, (m, qt, p) => (map[p] ? qt + map[p] + qt : m));
    }

    function readBackup(bytes) {   // prüft die ZIP vollständig, bevor etwas geändert wird
      let entries;
      try { entries = LZ().read(bytes); } catch (e) { throw new HttpError(400, 'Keine gültige Sicherung: ' + e.message); }
      const meta = entries.find((e) => e.name === 'meowmetrics.json');
      if (!meta) throw new HttpError(400, 'Keine MeowMetrics-Sicherung');
      let dump;
      try { dump = JSON.parse(new TextDecoder().decode(meta.data)); } catch (_) { throw new HttpError(400, 'Sicherung beschädigt'); }
      if (!dump || dump.format !== 'meowmetrics-local-backup') throw new HttpError(400, 'Keine MeowMetrics-Sicherung');
      if (dump.version !== 1) throw new HttpError(400, 'Diese Sicherung stammt aus einer neueren Version');
      const tbl = dump.tables;
      if (!tbl || typeof tbl !== 'object' || !tbl.cats) throw new HttpError(400, 'Sicherung unvollständig');
      for (const [n, d] of Object.entries(tbl)) {
        if (!IDENT.test(n) || !d || !Array.isArray(d.c) || !d.c.every((c) => IDENT.test(c)) || !Array.isArray(d.r) || !d.r.every((r) => Array.isArray(r) && r.length === d.c.length)) throw new HttpError(400, 'Sicherung beschädigt (' + n + ')');
      }
      const photos = entries.filter((e) => e.name.startsWith('uploads/')).map((e) => ({ name: e.name.slice(8), data: e.data }));
      if (photos.some((p) => !MEDIA_NAME.test(p.name))) throw new HttpError(400, 'Sicherung enthält ungültige Dateinamen');
      return { tbl, photos };
    }

    function changesFromBackup(tbl) {   // Zeilen und Tombstones der Sicherung als Sync-Änderungen
      const reg = LS().registry, idUid = {}, hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
      for (const s of reg) {
        const d = tbl[s.name];
        if (!d) continue;
        const ii = d.c.indexOf('id'), iu = d.c.indexOf('uid'), m = {};
        if (ii >= 0 && iu >= 0) for (const r of d.r) if (r[iu]) m[r[ii]] = r[iu];
        idUid[s.name] = m;
      }
      const out = [];
      for (const s of reg) {
        const d = tbl[s.name];
        if (!d) continue;
        const iu = d.c.indexOf('uid'), ifts = d.c.indexOf('fts');
        if (iu < 0) continue;
        const cols = s.cols.concat(s.catname ? ['cat_uid'] : []).filter((c) => d.c.includes(c));
        for (const r of d.r) {
          const uid = r[iu];
          if (!uid) continue;
          let fts = {};
          try { fts = JSON.parse(r[ifts] || '{}') || {}; } catch (_) {}
          const f = {};
          for (const c of cols) {
            let v = r[d.c.indexOf(c)];
            if (hasOwn(s.refs, c)) v = v == null ? null : ((idUid[s.refs[c]] || {})[v] ?? null);
            f[c] = [v === undefined ? null : v, fts[c] || ZERO];
          }
          out.push({ tbl: s.name, uid, f });
        }
      }
      const tb = tbl.sync_tomb;
      if (tb) {
        const a = tb.c.indexOf('tbl'), b = tb.c.indexOf('uid'), h = tb.c.indexOf('hlc');
        if (a >= 0 && b >= 0 && h >= 0) for (const r of tb.r) if (r[a] && r[b] && r[h]) out.push({ tbl: r[a], uid: r[b], d: r[h] });
      }
      return out;
    }

    async function merge(bytes) {
      if (!files) throw new HttpError(501, 'Kein Dateispeicher');
      const { tbl, photos } = readBackup(bytes);
      const changes = changesFromBackup(tbl);
      const old = await referencedFiles(db), added = [];
      try {
        for (const p of photos) { await files.put(p.name, p.data); if (!old.has(p.name)) added.push('/uploads/' + p.name); }
        const core = LC().create(db, LS());
        const stats = await core.apply(await core.node(), changes);   // eigene Knoten-ID: Änderungen gehen später an den Server
        const keep = await referencedFiles(db);
        await dropFiles(added.filter((p) => !keep.has(p.split('/').pop())));   // Fotos von nicht übernommenen Zeilen
        return { status: 'ok', ...stats, photos: photos.length };
      } catch (e) { await dropFiles(added); throw e; }
    }

    async function backup() {
      if (!files || !files.read) throw new HttpError(501, 'Kein Dateispeicher');
      const { dump, names } = await db.tx(async (t) => {
        const tables = {};
        for (const n of (await t.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY rowid")).map((r) => r.name)) {
          const cols = (await t.all('SELECT name FROM pragma_table_info(?)', [n])).map((r) => r.name);
          const rows = await t.all(`SELECT * FROM ${n}`);
          tables[n] = { c: cols, r: rows.map((r) => cols.map((c) => (r[c] === undefined ? null : r[c]))) };
        }
        return { dump: { format: 'meowmetrics-local-backup', version: 1, created: new Date().toISOString(), tables }, names: await referencedFiles(t) };
      });
      const entries = [];
      const missing = [];
      for (const n of names) { try { entries.push({ name: 'uploads/' + n, data: await files.read(n) }); } catch (_) { missing.push(n); } }
      dump.missing = missing;
      entries.unshift({ name: 'meowmetrics.json', data: enc(JSON.stringify(dump)) });
      return LZ().create(entries);
    }

    async function restore(bytes) {
      if (!files) throw new HttpError(501, 'Kein Dateispeicher');
      const { tbl, photos } = readBackup(bytes);
      const old = await referencedFiles(db), added = [];
      let count = 0;
      try {
        for (const p of photos) { await files.put(p.name, p.data); if (!old.has(p.name)) added.push('/uploads/' + p.name); }
        await db.tx(async (t) => {
          const local = new Set((await t.all("SELECT name FROM sqlite_master WHERE type = 'table'")).map((r) => r.name));
          await t.run('UPDATE sync_ctx SET active = 1');   // Trigger ruhen, das Protokoll kommt aus der Sicherung
          for (const [name, d] of Object.entries(tbl)) {
            if (!local.has(name) || name === 'sync_ctx' || name.startsWith('sqlite_')) continue;
            const have = (await t.all('SELECT name FROM pragma_table_info(?)', [name])).map((r) => r.name);
            const idx = d.c.map((c, i) => (have.includes(c) ? i : -1)).filter((i) => i >= 0), cols = idx.map((i) => d.c[i]);
            await t.run(`DELETE FROM ${name}`);
            if (cols.length) for (const row of d.r) await t.run(`INSERT INTO ${name} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, idx.map((i) => row[i]));
            count++;
          }
          if (tbl.sync_clock) await t.run('UPDATE sync_clock SET node = ?', ['loc-' + hex(4)]);   // neue Knoten-ID für dieses Gerät
          await t.run('UPDATE sync_ctx SET active = 0');
        });
      } catch (e) { await dropFiles(added); throw e; }
      const keep = await referencedFiles(db);
      await dropFiles([...old].filter((n) => !keep.has(n)).map((n) => '/uploads/' + n));
      return { status: 'ok', tables: count, photos: photos.length };
    }

    const fileRoutes = [];
    const addFile = (re, fn) => fileRoutes.push([re, fn]);
    addFile(/^\/api\/export\/csv$/, async ({ query }) => ({ bytes: enc(await db.tx((t) => LR().csv(t, query))), type: 'text/csv; charset=utf-8' }));
    addFile(/^\/api\/export\/report$/, async ({ query }) => {
      let html = await db.tx((t) => LR().build(t, query));
      if (query.embed === '1') html = await embedImages(html);
      return { bytes: enc(html), type: 'text/html; charset=utf-8' };
    });
    addFile(/^\/api\/export\/db$/, async () => ({ bytes: await backup(), type: 'application/zip' }));
    addFile(/^\/api\/export\/all\.zip$/, async () => ({ bytes: LZ().create(await db.tx((t) => LR().exportAll(t))), type: 'application/zip' }));
    async function file(url) {
      const [path, qs] = url.split('?');
      const query = Object.fromEntries(new URLSearchParams(qs || ''));
      for (const [re, fn] of fileRoutes) if (re.test(path)) return fn({ query });
      throw new HttpError(404, 'Nicht gefunden: ' + path);
    }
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

    /* ----- Tiere ----- */
    add('GET', /^\/api\/cats$/, () => db.all('SELECT id, name, species FROM cats ORDER BY sort, id'));

    add('POST', /^\/api\/animals$/, async ({ json }) => {
      const j = body(json);
      const name = reqStr(j, 'name').trim(), species = defStr(j, 'species', 'cat'), bd = optStr(j, 'birthday');
      if (!name || !SPECIES.includes(species)) throw new HttpError(400, 'Name oder Tierart ungueltig');
      const birthday = cleanBirthday(bd);
      try {
        const r = await db.run('INSERT INTO cats (name, species, sort, birthday) VALUES (?, ?, (SELECT COALESCE(MAX(sort), 0) + 1 FROM cats), ?)',
          [name, species, birthday]);
        return { id: r.lastId, name, species, birthday };
      } catch (e) {
        if (e.code === 'UNIQUE') throw new HttpError(400, 'Ein Tier mit diesem Namen existiert bereits');
        throw e;
      }
    });

    add('PUT', /^\/api\/animals\/(\d+)$/, async ({ json, match }) => {
      const species = reqStr(body(json), 'species');
      if (!SPECIES.includes(species)) throw new HttpError(400, "species muss 'cat' oder 'dog' sein");
      await db.run('UPDATE cats SET species = ? WHERE id = ?', [species, +match[1]]);   // wie am Server: kein 404
      return { status: 'ok' };
    });

    add('PUT', /^\/api\/animals\/(\d+)\/profile$/, async ({ json, match }) => {
      const aid = +match[1], j = body(json), sent = {};
      for (const k of PROFILE_ORDER) {   // Reihenfolge der Felder im Pydantic-Modell
        if (j[k] === undefined) continue;
        const v = j[k];
        if (k === 'vet_clinic_id') { if (v !== null && typeof v !== 'string' && !(typeof v === 'number' && Number.isInteger(v))) throw bad422(); }
        else if (v !== null && typeof v !== 'string') throw bad422();
        sent[k] = v;
      }
      const upd = {};
      for (const [k, raw] of Object.entries(sent)) {
        let val = raw === null ? '' : String(raw).trim();
        if (k === 'vet_clinic_id') {
          if (val) {
            if (!/^\d+$/.test(val)) throw new HttpError(400, 'Praxis ungültig');
            if (!(await db.get('SELECT 1 AS x FROM vet_clinics WHERE id = ?', [+val]))) throw new HttpError(400, 'Praxis nicht gefunden');
          }
          upd[k] = val ? +val : null;
          continue;
        }
        if (k === 'species') { if (!SPECIES.includes(val)) throw new HttpError(400, "species muss 'cat' oder 'dog' sein"); }
        else if (k === 'birthday') val = cleanBirthday(val);
        else if (k === 'gender_fixed') { if (!GENDERS.includes(val)) throw new HttpError(400, 'Geschlecht ungültig'); }
        else if (k === 'lifestyle') { if (!LIFESTYLES.includes(val)) throw new HttpError(400, 'Lebensart ungültig'); }
        else if (k === 'chip_date') {
          if (val) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) throw new HttpError(400, 'Datum ungültig');
            const d = parseDay(val);
            if (!d) throw new HttpError(400, 'Datum ungültig');
            if (d > new Date()) throw new HttpError(400, 'Datum liegt in der Zukunft');
          }
        } else val = cut(val, LIMITS[k]);
        upd[k] = val;
      }
      if (!(await db.get('SELECT 1 AS x FROM cats WHERE id = ?', [aid]))) throw new HttpError(404, 'Tier nicht gefunden');
      const cols = Object.keys(upd);
      if (cols.length) await db.run(`UPDATE cats SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE id = ?`, [...Object.values(upd), aid]);
      return { status: 'ok' };
    });

    add('PUT', /^\/api\/animals\/(\d+)\/sort$/, async ({ json, match }) => {
      const aid = +match[1], pos = reqInt(body(json), 'position');
      return db.tx(async (t) => {
        const ids = (await t.all('SELECT id FROM cats ORDER BY sort, id')).map((r) => r.id);
        if (!ids.includes(aid)) throw new HttpError(404, 'Tier nicht gefunden');
        ids.splice(ids.indexOf(aid), 1);
        ids.splice(Math.max(0, Math.min(ids.length, pos - 1)), 0, aid);
        for (let i = 0; i < ids.length; i++) await t.run('UPDATE cats SET sort = ? WHERE id = ?', [i + 1, ids[i]]);
        return { status: 'ok', order: ids };
      });
    });

    add('PUT', /^\/api\/cats\/(\d+)$/, async ({ json, match }) => {
      const id = +match[1], name = reqStr(body(json), 'name').trim();
      if (!name) throw new HttpError(400, 'Name darf nicht leer sein');
      try {
        return await db.tx(async (t) => {
          const row = await t.get('SELECT name FROM cats WHERE id = ?', [id]);
          if (!row) throw new HttpError(404, 'Tier nicht gefunden');
          await t.run('UPDATE cats SET name = ? WHERE id = ?', [name, id]);
          for (const tb of ['feedings', 'vomits', 'med_logs', 'findings']) {
            await t.run(`UPDATE ${tb} SET cat_name = ? WHERE cat_name = ?`, [name, row.name]);
          }
          return { status: 'ok', id, name };
        });
      } catch (e) {
        if (e.code === 'UNIQUE') throw new HttpError(400, 'Ein Tier mit diesem Namen existiert bereits');
        throw e;
      }
    });

    add('DELETE', /^\/api\/cats\/(\d+)$/, async ({ match }) => {
      await db.run('DELETE FROM cats WHERE id = ?', [+match[1]]);   // nur aus der Auswahl, die Historie bleibt
      return { status: 'deleted' };
    });

    /* ----- Katalog: Hersteller und Sorten ----- */
    add('GET', /^\/api\/manufacturers$/, () => db.all('SELECT id, name, kind FROM manufacturers ORDER BY name COLLATE NOCASE'));
    add('GET', /^\/api\/foods$/, () => db.all('SELECT id, manufacturer_id, name FROM foods ORDER BY name COLLATE NOCASE'));

    add('POST', /^\/api\/catalog\/manufacturers$/, async ({ json }) => {
      const j = body(json), name = reqStr(j, 'name').trim(), kind = defStr(j, 'kind', 'food');
      if (!name || !KINDS.includes(kind)) throw new HttpError(400, 'Name oder Art ungueltig');
      try {
        const r = await db.run('INSERT INTO manufacturers (name, kind) VALUES (?, ?)', [name, kind]);
        return { id: r.lastId, name, kind };
      } catch (e) {
        if (e.code !== 'UNIQUE') throw e;   // gleicher Name in derselben Art: vorhandenen zurückgeben
        const row = await db.get('SELECT id FROM manufacturers WHERE name = ? AND kind = ?', [name, kind]);
        return { id: row.id, name, kind };
      }
    });

    add('PUT', /^\/api\/manufacturers\/(\d+)$/, async ({ json, match }) => {
      const id = +match[1], name = reqStr(body(json), 'name').trim();
      if (!name) throw new HttpError(400, 'Name darf nicht leer sein');
      try {
        return await db.tx(async (t) => {
          const row = await t.get('SELECT name FROM manufacturers WHERE id = ?', [id]);
          if (!row) throw new HttpError(404, 'Hersteller nicht gefunden');
          await t.run('UPDATE manufacturers SET name = ? WHERE id = ?', [name, id]);
          await t.run("UPDATE feedings SET manufacturer_name = ? WHERE manufacturer_id = ? OR (manufacturer_name = ? " +
            "AND COALESCE(kind, 'food') = (SELECT COALESCE(kind, 'food') FROM manufacturers WHERE id = ?))", [name, id, row.name, id]);
          return { status: 'ok', id, name };
        });
      } catch (e) {
        if (e.code === 'UNIQUE') throw new HttpError(400, 'Hersteller existiert bereits');
        throw e;
      }
    });

    add('DELETE', /^\/api\/manufacturers\/(\d+)$/, async ({ match }) => {
      const id = +match[1];
      await db.tx(async (t) => {
        await t.run('DELETE FROM foods WHERE manufacturer_id = ?', [id]);
        await t.run('DELETE FROM manufacturers WHERE id = ?', [id]);
      });
      return { status: 'deleted' };
    });

    add('POST', /^\/api\/foods$/, async ({ json }) => {
      const j = body(json), mid = reqInt(j, 'manufacturer_id'), name = reqStr(j, 'name').trim();
      if (!name) throw new HttpError(400, 'Name darf nicht leer sein');
      try {
        const r = await db.run('INSERT INTO foods (manufacturer_id, name) VALUES (?, ?)', [mid, name]);
        return { id: r.lastId, manufacturer_id: mid, name };
      } catch (e) {
        if (e.code !== 'UNIQUE') throw e;
        const row = await db.get('SELECT id FROM foods WHERE manufacturer_id = ? AND name = ?', [mid, name]);
        return { id: row ? row.id : null, manufacturer_id: mid, name };
      }
    });

    add('PUT', /^\/api\/foods\/(\d+)$/, async ({ json, match }) => {
      const id = +match[1], j = body(json), mid = reqInt(j, 'manufacturer_id'), name = reqStr(j, 'name').trim();
      if (!name) throw new HttpError(400, 'Name darf nicht leer sein');
      try {
        return await db.tx(async (t) => {
          const row = await t.get('SELECT name FROM foods WHERE id = ?', [id]);
          if (!row) throw new HttpError(404, 'Sorte nicht gefunden');
          await t.run('UPDATE foods SET name = ?, manufacturer_id = ? WHERE id = ?', [name, mid, id]);
          await t.run('UPDATE feedings SET food_name = ?, manufacturer_id = ? WHERE food_id = ? OR food_name = ?', [name, mid, id, row.name]);
          return { status: 'ok', id, name };
        });
      } catch (e) {
        if (e.code === 'UNIQUE') throw new HttpError(400, 'Diese Sorte existiert bereits');
        throw e;
      }
    });

    add('DELETE', /^\/api\/foods\/(\d+)$/, async ({ match }) => {
      await db.run('DELETE FROM foods WHERE id = ?', [+match[1]]);
      return { status: 'deleted' };
    });

    /* ----- Fütterungen ----- */
    add('POST', /^\/api\/feedings$/, async ({ json }) => {
      const p = feedBody(json);
      if (!Object.keys(p.ratings).length) throw new HttpError(400, 'Mindestens ein Tier auswählen');
      const batch = crypto.randomUUID();
      const ids = await db.tx((t) => writeFeedings(t, batch, p, p.ratings, LOCAL_USER));
      return { status: 'ok', batch_id: batch, created: ids };
    });

    add('PUT', /^\/api\/feedings\/batch\/([^/]+)$/, async ({ json, match }) => {
      const batch = decodeURIComponent(match[1]), p = feedBody(json);
      if (!Object.keys(p.ratings).length) throw new HttpError(400, 'Mindestens ein Tier auswählen');
      return db.tx(async (t) => {
        const man = await t.get('SELECT name FROM manufacturers WHERE id = ?', [p.mid]);
        const food = await t.get('SELECT name FROM foods WHERE id = ?', [p.fid]);
        if (!man || !food) throw new HttpError(400, 'Hersteller oder Sorte ungültig');
        const top = await maxScore(t);
        if (Object.values(p.ratings).some((r) => r < 1 || r > top)) throw new HttpError(400, `Bewertung muss zwischen 1 und ${top} liegen`);
        const old = await t.all('SELECT id, cat_name, created_by, created_by_name FROM feedings WHERE batch_id = ? ORDER BY id', [batch]);
        const existing = {};
        old.forEach((r) => { existing[r.cat_name] = r.id; });
        const ts = p.ts || nowLocal();
        for (const [cat, rating] of Object.entries(p.ratings)) {
          if (cat in existing) {
            await t.run('UPDATE feedings SET manufacturer_id = ?, food_id = ?, manufacturer_name = ?, food_name = ?, rating = ?, ' +
              'notes = ?, timestamp = ?, kind = ? WHERE id = ?', [p.mid, p.fid, man.name, food.name, rating, p.notes, ts, p.kind, existing[cat]]);
          }
        }
        for (const [cat, rid] of Object.entries(existing)) {
          if (!(cat in p.ratings)) await t.run('DELETE FROM feedings WHERE id = ?', [rid]);
        }
        const added = {};
        for (const [cat, r] of Object.entries(p.ratings)) if (!(cat in existing)) added[cat] = r;
        if (Object.keys(added).length) {
          const creator = old.length ? { id: old[0].created_by, username: old[0].created_by_name } : LOCAL_USER;
          await writeFeedings(t, batch, { ...p, ts }, added, creator);
        }
        return { status: 'ok' };
      });
    });

    add('DELETE', /^\/api\/feedings\/batch\/([^/]+)$/, async ({ match }) => {
      await db.run('DELETE FROM feedings WHERE batch_id = ?', [decodeURIComponent(match[1])]);
      return { status: 'deleted' };
    });

    /* ----- Spucken ----- */
    const vomitKeys = async (q) => (await q.all('SELECT key FROM vomit_types WHERE hidden = 0')).map((r) => r.key);

    add('POST', /^\/api\/vomits$/, async ({ form }) => {
      const f = formOf(form), cat = fstr(f, 'cat_name');
      if (cat === undefined) throw bad422();
      const vt = fstr(f, 'vomit_type') || 'food', ts = fstr(f, 'timestamp') || nowLocal(), notes = fstr(f, 'notes') || '';
      const type = (await vomitKeys(db)).includes(vt) ? vt : 'food';
      const up = fileList(f.image)[0];
      let img = null;
      if (up) img = await putFile('vomit_' + stamp() + imgExt(up.name), await bytesOf(up));   // wie am Server: Inhalt wird nicht geprüft
      try {
        const r = await db.run('INSERT INTO vomits (cat_name, vomit_type, timestamp, notes, image_path, created_by, created_by_name) VALUES (?,?,?,?,?,?,?)',
                               [cat, type, ts, notes, img, LOCAL_USER.id, LOCAL_USER.username]);
        return { status: 'ok', id: r.lastId };
      } catch (e) { await dropFiles([img]); throw e; }
    });

    add('PUT', /^\/api\/vomits\/(\d+)$/, async ({ form, match }) => {
      const id = +match[1], f = formOf(form), cat = fstr(f, 'cat_name');
      if (cat === undefined) throw bad422();
      const up = fileList(f.image)[0];
      let removeOld = null, added = null;
      try {
        const out = await db.tx(async (t) => {
          const row = await t.get('SELECT image_path, timestamp, vomit_type FROM vomits WHERE id = ?', [id]);
          if (!row) throw new HttpError(404, 'Eintrag nicht gefunden');
          const vt = fstr(f, 'vomit_type') || 'food';
          const type = ((await vomitKeys(t)).includes(vt) || vt === row.vomit_type) ? vt : 'food';
          let img = row.image_path;
          if (up) {   // neues Foto ersetzt das alte
            img = added = await putFile('vomit_' + stamp() + imgExt(up.name), await bytesOf(up));
            removeOld = row.image_path;
          } else if (fstr(f, 'remove_image') === '1') { removeOld = row.image_path; img = null; }
          await t.run('UPDATE vomits SET cat_name = ?, vomit_type = ?, timestamp = ?, notes = ?, image_path = ? WHERE id = ?',
                      [cat, type, fstr(f, 'timestamp') || row.timestamp, fstr(f, 'notes') || '', img, id]);
          return { status: 'ok' };
        });
        await dropFiles([removeOld]);
        return out;
      } catch (e) { await dropFiles([added]); throw e; }
    });

    add('DELETE', /^\/api\/vomits\/(\d+)$/, async ({ match }) => {
      const id = +match[1];
      const row = await db.get('SELECT image_path FROM vomits WHERE id = ?', [id]);
      if (row) await dropFiles([row.image_path]);
      await db.run('DELETE FROM vomits WHERE id = ?', [id]);
      return { status: 'deleted' };
    });

    /* ----- Kot und Befunde ----- */
    add('POST', /^\/api\/findings$/, async ({ form }) => {
      const f = formOf(form), cat = fstr(f, 'cat_name'), kind = fstr(f, 'kind');
      if (cat === undefined || kind === undefined) throw bad422();
      let bristol = null;
      const bs = fstr(f, 'bristol');
      if (bs !== undefined) { if (!isInt(bs)) throw bad422(); bristol = parseInt(bs, 10); }
      let details = fstr(f, 'details') || '';
      const location = fstr(f, 'location') || '', notes = fstr(f, 'notes') || '', upl = fileList(f.images);
      if (!FIND_KINDS.includes(kind)) throw new HttpError(400, 'Unbekannte Art');
      if (kind === 'stool' && !(bristol && bristol >= 1 && bristol <= 7)) throw new HttpError(400, 'Bitte die Bristol-Stufe (1–7) wählen');
      if (kind !== 'stool') { bristol = null; details = ''; }
      const ts = findTs(fstr(f, 'timestamp'));
      if (upl.length > 4) throw new HttpError(400, 'Höchstens 4 Fotos pro Eintrag');
      const saved = [];
      try {
        const names = new Set((await db.all('SELECT name FROM cats')).map((r) => r.name));
        if (!names.has(cat) && !UNKNOWN.includes(cat)) throw new HttpError(400, 'Unbekanntes Tier');
        for (let i = 0; i < upl.length; i++) {
          const bytes = await bytesOf(upl[i]);
          if (bytes.length > MAX_FINDING) throw new HttpError(413, 'Foto zu groß (max. 12 MB)');
          const ext = extFromBytes(bytes);
          if (!ext) throw new HttpError(400, NOT_IMAGE);
          saved.push(await putFile(`finding_${stamp()}_${i}${ext}`, bytes));
        }
        const r = await db.run('INSERT INTO findings (cat_name, kind, bristol, details, location, timestamp, notes, images, created_by, created_by_name) ' +
        'VALUES (?,?,?,?,?,?,?,?,?,?)', [cat, kind, bristol, cleanDetails(details), cut(location.trim(), 80), ts, cut(notes.trim(), 1000),
                               jsonList(saved), LOCAL_USER.id, LOCAL_USER.username]);
        return { id: r.lastId, images: saved };
      } catch (e) { await dropFiles(saved); throw e; }   // bei Fehler keine verwaisten Dateien
    });

    add('PUT', /^\/api\/findings\/(\d+)$/, async ({ json, match }) => {
      const fid = +match[1], j = body(json), s = {};
      for (const k of ['timestamp', 'notes', 'location', 'details']) if (k in j) s[k] = optStr(j, k);
      if ('bristol' in j) s.bristol = optInt(j, 'bristol');
      return db.tx(async (t) => {
        const row = await t.get('SELECT kind FROM findings WHERE id = ?', [fid]);
        if (!row) throw new HttpError(404, 'Eintrag nicht gefunden');
        const upd = {};
        if ('timestamp' in s) upd.timestamp = findTs(s.timestamp);
        if ('notes' in s) upd.notes = cut((s.notes || '').trim(), 1000);
        if ('location' in s) upd.location = cut((s.location || '').trim(), 80);
        if (row.kind === 'stool') {
          if ('bristol' in s) {
            if (!(s.bristol && s.bristol >= 1 && s.bristol <= 7)) throw new HttpError(400, 'Bristol-Stufe 1–7');
            upd.bristol = s.bristol;
          }
          if ('details' in s) upd.details = cleanDetails(s.details);
        }
        await patch(t, 'findings', upd, fid);
        return { status: 'ok' };
      });
    });

    add('DELETE', /^\/api\/findings\/(\d+)$/, async ({ match }) => {
      const id = +match[1];
      const row = await db.get('SELECT images FROM findings WHERE id = ?', [id]);
      if (row) { let l = []; try { l = JSON.parse(row.images || '[]'); } catch (_) {} await dropFiles(l); }
      await db.run('DELETE FROM findings WHERE id = ?', [id]);
      return { status: 'deleted' };
    });

    /* ----- Tierfoto ----- */
    add('POST', /^\/api\/animals\/(\d+)\/photo$/, async ({ form, match }) => {
      const aid = +match[1], img = formOf(form).image;
      if (!isFile(img)) throw bad422();
      const bytes = await bytesOf(img);
      if (bytes.length > MAX_PET) throw new HttpError(413, 'Foto zu groß (max. 8 MB)');
      const ext = extFromBytes(bytes);
      if (!ext) throw new HttpError(400, NOT_IMAGE);
      const row = await db.get('SELECT photo FROM cats WHERE id = ?', [aid]);
      if (!row) throw new HttpError(404, 'Tier nicht gefunden');
      const path = await putFile(`pet_${aid}_${stamp()}${ext}`, bytes);
      try { await db.run('UPDATE cats SET photo = ? WHERE id = ?', [path, aid]); }
      catch (e) { await dropFiles([path]); throw e; }
      await dropFiles([row.photo]);   // erst das neue Foto speichern, dann das alte entfernen
      return { photo: path };
    });

    add('DELETE', /^\/api\/animals\/(\d+)\/photo$/, async ({ match }) => {
      const aid = +match[1];
      const row = await db.get('SELECT photo FROM cats WHERE id = ?', [aid]);
      if (row) { await dropFiles([row.photo]); await db.run("UPDATE cats SET photo = '' WHERE id = ?", [aid]); }
      return { status: 'deleted' };
    });

    add('DELETE', /^\/api\/vomits\/(\d+)$/, async ({ match }) => {
      await db.run('DELETE FROM vomits WHERE id = ?', [+match[1]]);
      return { status: 'deleted' };
    });

    /* ----- Präparate ----- */
    const medBody = (json) => {
      const j = body(json);
      return { name: reqStr(j, 'name').trim(), dose: cut(defStr(j, 'dose', '').trim(), 60), unit: cut(defStr(j, 'unit', '').trim(), 30) };
    };

    add('POST', /^\/api\/meds$/, async ({ json }) => {
      const p = medBody(json);
      if (!p.name) throw new HttpError(400, 'Name darf nicht leer sein');
      return db.tx(async (t) => {
        if (await t.get('SELECT 1 AS x FROM meds WHERE hidden = 0 AND lower(name) = lower(?)', [p.name])) throw new HttpError(400, 'Dieses Präparat existiert bereits');
        const nxt = (await t.get('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM meds')).n;
        const r = await t.run('INSERT INTO meds (name, dose, unit, sort) VALUES (?, ?, ?, ?)', [p.name, p.dose, p.unit, nxt]);
        return { id: r.lastId, name: p.name, dose: p.dose, unit: p.unit };
      });
    });

    add('PUT', /^\/api\/meds\/(\d+)$/, async ({ json, match }) => {
      const id = +match[1], p = medBody(json);
      if (!p.name) throw new HttpError(400, 'Name darf nicht leer sein');
      return db.tx(async (t) => {
        if (await t.get('SELECT 1 AS x FROM meds WHERE hidden = 0 AND id != ? AND lower(name) = lower(?)', [id, p.name])) throw new HttpError(400, 'Dieses Präparat existiert bereits');
        await t.run('UPDATE meds SET name = ?, dose = ?, unit = ? WHERE id = ?', [p.name, p.dose, p.unit, id]);   // wie am Server: kein 404
        await t.run('UPDATE med_logs SET med_name = ? WHERE med_id = ?', [p.name, id]);
        return { status: 'ok' };
      });
    });

    add('DELETE', /^\/api\/meds\/(\d+)$/, async ({ match }) => {
      await db.run('UPDATE meds SET hidden = 1 WHERE id = ?', [+match[1]]);
      return { status: 'hidden' };
    });

    /* ----- Präparat-Einträge ----- */
    add('POST', /^\/api\/med-logs$/, async ({ json }) => {
      const j = body(json);
      if (!Array.isArray(j.cat_names) || j.cat_names.some((x) => typeof x !== 'string')) throw bad422();
      const medId = reqInt(j, 'med_id'), dose = cut(defStr(j, 'dose', '').trim(), 60), wf = defBool(j, 'with_food', false);
      const tsRaw = optStr(j, 'timestamp'), notes = (optStr(j, 'notes') || '').trim();
      const names = [...new Set(j.cat_names.map((x) => x.trim()))].filter(Boolean);
      if (!names.length) throw new HttpError(400, 'Bitte mindestens ein Tier wählen');
      const ts = cut(tsRaw || nowLocal(), 16);
      if (!isoOk(ts)) throw new HttpError(400, 'Zeitpunkt ungültig');
      return db.tx(async (t) => {
        const med = await t.get('SELECT id, name FROM meds WHERE id = ?', [medId]);
        if (!med) throw new HttpError(400, 'Präparat nicht gefunden');
        const cats = new Map((await t.all('SELECT id, name FROM cats')).map((r) => [r.name, r.id]));
        const missing = names.filter((n) => !cats.has(n));
        if (missing.length) throw new HttpError(400, 'Unbekanntes Tier: ' + missing.join(', '));
        const batch = crypto.randomUUID().replace(/-/g, '');
        for (const n of names) {
          await t.run('INSERT INTO med_logs (batch_id, cat_id, cat_name, med_id, med_name, dose, with_food, timestamp, notes, created_by, created_by_name) ' +
          'VALUES (?,?,?,?,?,?,?,?,?,?,?)', [batch, cats.get(n), n, med.id, med.name, dose, wf ? 1 : 0, ts, notes, LOCAL_USER.id, LOCAL_USER.username]);
        }
        return { batch_id: batch, count: names.length };
      });
    });

    add('PUT', /^\/api\/med-logs\/batch\/([^/]+)$/, async ({ json, match }) => {
      const j = body(json), dose = cut(defStr(j, 'dose', '').trim(), 60), wf = defBool(j, 'with_food', false);
      const ts = cut(reqStr(j, 'timestamp'), 16), notes = (optStr(j, 'notes') || '').trim(), batch = decodeURIComponent(match[1]);
      if (!isoOk(ts)) throw new HttpError(400, 'Zeitpunkt ungültig');
      return db.tx(async (t) => {
        if (!(await t.get('SELECT 1 AS x FROM med_logs WHERE batch_id = ?', [batch]))) throw new HttpError(404, 'Eintrag nicht gefunden');
        await t.run('UPDATE med_logs SET dose = ?, with_food = ?, timestamp = ?, notes = ? WHERE batch_id = ?', [dose, wf ? 1 : 0, ts, notes, batch]);
        return { status: 'ok' };
      });
    });

    add('DELETE', /^\/api\/med-logs\/batch\/([^/]+)$/, async ({ match }) => {
      await db.run('DELETE FROM med_logs WHERE batch_id = ?', [decodeURIComponent(match[1])]);
      return { status: 'deleted' };
    });

    /* ----- Spuck-Kategorien ----- */
    const vtBody = (json) => {
      const j = body(json);
      return { label: reqStr(j, 'label').trim(), emoji: defStr(j, 'emoji', '').trim(), relevant: defBool(j, 'relevant', true) };
    };

    add('POST', /^\/api\/vomit-types$/, async ({ json }) => {
      const p = vtBody(json);
      if (!p.label) throw new HttpError(400, 'Name darf nicht leer sein');
      const key = 'c_' + hex(3);
      await db.tx(async (t) => {
        const pos = (await t.get('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM vomit_types')).n;
        await t.run('INSERT INTO vomit_types (key, label, emoji, relevant, sort) VALUES (?, ?, ?, ?, ?)', [key, p.label, p.emoji, p.relevant ? 1 : 0, pos]);
      });
      return { key };
    });

    add('PUT', /^\/api\/vomit-types\/([^/]+)$/, async ({ json, match }) => {
      const p = vtBody(json);   // wie am Server: leere Bezeichnung und unbekannter Schlüssel werden nicht beanstandet
      await db.run('UPDATE vomit_types SET label = ?, emoji = ?, relevant = ? WHERE key = ?', [p.label, p.emoji, p.relevant ? 1 : 0, decodeURIComponent(match[1])]);
      return { status: 'ok' };
    });

    add('DELETE', /^\/api\/vomit-types\/([^/]+)$/, async ({ match }) => {
      const key = decodeURIComponent(match[1]);
      if (BUILTIN_VOMIT.includes(key)) throw new HttpError(400, 'Standard-Kategorien koennen nicht geloescht werden');
      await db.run('UPDATE vomit_types SET hidden = 1 WHERE key = ?', [key]);
      return { status: 'hidden' };
    });

    /* ----- Bewertungsstufen und Standardgetränk ----- */
    add('PUT', /^\/api\/rating-levels$/, async ({ json }) => {
      if (!Array.isArray(json)) throw bad422();
      const levels = json.map((l) => { const j = body(l); return { score: reqInt(j, 'score'), label: reqStr(j, 'label'), emoji: defStr(j, 'emoji', '') }; });
      const scores = levels.map((l) => l.score).sort((a, b) => a - b);
      if (levels.length < 2 || levels.length > 7 || scores.some((s, i) => s !== i + 1)) throw new HttpError(400, '2 bis 7 Stufen mit den Punkten 1..N erforderlich');
      if (levels.some((l) => !l.label.trim())) throw new HttpError(400, 'Jede Stufe braucht einen Namen');
      return db.tx(async (t) => {
        const used = ((await t.get('SELECT MAX(rating) AS m FROM feedings')) || {}).m || 0;
        if (used > levels.length) throw new HttpError(409, 'Eine entfernte Stufe wird noch in Eintraegen verwendet');
        await t.run('DELETE FROM rating_levels');
        for (const l of levels) await t.run('INSERT INTO rating_levels (score, label, emoji) VALUES (?, ?, ?)', [l.score, l.label.trim(), l.emoji.trim()]);
        for (const l of levels) if (l.score <= 3) await t.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', ['rating_' + l.score, l.label.trim()]);
        return { status: 'ok' };
      });
    });

    add('PUT', /^\/api\/default-drink$/, async ({ json }) => {
      const name = reqStr(body(json), 'name').trim() || 'Wasser';
      await db.tx(async (t) => {
        await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('default_drink', ?)", [name]);
        await ensureDefaultDrink(t);
      });
      return { name };
    });

    /* ----- Funktionen und Einstellungen ----- */
    add('PUT', /^\/api\/features$/, async ({ json }) => {
      const j = body(json);
      let feats = null, sd = null;
      if (j.features !== undefined && j.features !== null) {
        if (typeof j.features !== 'object' || Array.isArray(j.features) || Object.values(j.features).some((v) => typeof v !== 'boolean')) throw bad422();
        feats = j.features;
      }
      if (j.setup_done !== undefined && j.setup_done !== null) { if (typeof j.setup_done !== 'boolean') throw bad422(); sd = j.setup_done; }
      return db.tx(async (t) => {
        if (feats) {
          const unknown = Object.keys(feats).filter((k) => !FEATURE_KEYS.includes(k));
          if (unknown.length) throw new HttpError(400, 'Unbekannte Funktion: ' + unknown.join(', '));
        }
        const cur = (await R.features(t)).features;
        if (feats) Object.assign(cur, feats);
        await setMeta(t, 'features', JSON.stringify(cur));
        if (sd !== null) await setMeta(t, 'features_setup_done', sd ? '1' : '0');
        const out = await R.features(t);
        return { features: out.features, setup_done: out.setup_done };
      });
    });

    add('PUT', /^\/api\/prefs$/, async ({ json }) => {
      const raw = JSON.stringify(body(json));
      if (raw.length > 100000) throw new HttpError(413, 'Einstellungen zu groß');
      await setMeta(db, 'prefs', raw);
      return { status: 'ok' };
    });

    /* ----- Geburtstag und Messfelder ----- */
    add('PUT', /^\/api\/health\/birthday\/(\d+)$/, async ({ json, match }) => {
      const b = cleanBirthday(optStr(body(json), 'birthday'));
      await db.run('UPDATE cats SET birthday = ? WHERE id = ?', [b, +match[1]]);
      return { status: 'ok' };
    });

    const fieldBody = (json) => { const j = body(json); return { name: reqStr(j, 'name').trim(), unit: cut(defStr(j, 'unit', '').trim(), 12) }; };

    add('POST', /^\/api\/health\/fields$/, async ({ json }) => {
      const p = fieldBody(json);
      if (!p.name) throw new HttpError(400, 'Name darf nicht leer sein');
      return db.tx(async (t) => {
        if (await t.get('SELECT 1 AS x FROM health_fields WHERE hidden = 0 AND lower(name) = lower(?)', [p.name])) throw new HttpError(400, 'Dieses Feld existiert bereits');
        const nxt = (await t.get('SELECT COALESCE(MAX(sort), 0) + 1 AS n FROM health_fields')).n;
        const r = await t.run('INSERT INTO health_fields (name, unit, sort) VALUES (?, ?, ?)', [p.name, p.unit, nxt]);
        return { id: r.lastId, name: p.name };
      });
    });

    add('PUT', /^\/api\/health\/fields\/(\d+)$/, async ({ json, match }) => {
      const p = fieldBody(json);
      if (!p.name) throw new HttpError(400, 'Name darf nicht leer sein');
      await db.run('UPDATE health_fields SET name = ?, unit = ? WHERE id = ?', [p.name, p.unit, +match[1]]);   // wie am Server: kein 404
      return { status: 'ok' };
    });

    add('DELETE', /^\/api\/health\/fields\/(\d+)$/, async ({ match }) => {
      const id = +match[1];
      return db.tx(async (t) => {
        const row = await t.get('SELECT builtin FROM health_fields WHERE id = ?', [id]);
        if (row && row.builtin) throw new HttpError(400, 'Standardfelder können nicht gelöscht werden');
        await t.run('UPDATE health_fields SET hidden = 1 WHERE id = ?', [id]);
        return { status: 'hidden' };
      });
    });

    /* ----- Messwerte ----- */
    add('POST', /^\/api\/health\/values$/, async ({ json }) => {
      const j = body(json);
      const cat = reqInt(j, 'cat_id'), field = reqInt(j, 'field_id'), value = reqNum(j, 'value'), ts = optStr(j, 'ts'), note = optStr(j, 'note');
      if (Math.abs(value) > 1e6) throw new HttpError(400, 'Wert ungültig');
      return db.tx(async (t) => {
        if (!(await t.get('SELECT 1 AS x FROM cats WHERE id = ?', [cat])) || !(await t.get('SELECT 1 AS x FROM health_fields WHERE id = ?', [field]))) {
          throw new HttpError(400, 'Tier oder Feld ungültig');
        }
        const r = await t.run('INSERT INTO health_values (cat_id, field_id, value, ts, note, created_by, created_by_name) VALUES (?,?,?,?,?,?,?)',
                              [cat, field, value, ts || nowLocal(), note || '', LOCAL_USER.id, LOCAL_USER.username]);
        return { id: r.lastId };
      });
    });

    add('DELETE', /^\/api\/health\/values\/(\d+)$/, async ({ match }) => {
      await db.run('DELETE FROM health_values WHERE id = ?', [+match[1]]);
      return { status: 'deleted' };
    });

    /* ----- Impfpass ----- */
    add('POST', /^\/api\/health\/vaccinations$/, async ({ json }) => {
      const j = body(json);
      const cat = reqInt(j, 'cat_id'), nameRaw = reqStr(j, 'vaccine_name'), dg = optStr(j, 'date_given'), vu = optStr(j, 'valid_until');
      const noExp = defBool(j, 'no_expiry', false), pd = optStr(j, 'planned_date');
      const name = nameRaw.trim();
      if (!name) throw new HttpError(400, 'Name der Impfung fehlt');
      let given = isoDate(dg, 'Verabreicht'), until = isoDate(vu, 'Gültig bis');
      const planned = isoDate(pd, 'Geplant für');
      if (planned) { given = null; until = null; }
      if (noExp) until = null;
      if (given && until && until < given) throw new HttpError(400, '„Gültig bis“ liegt vor dem Impfdatum');
      return db.tx(async (t) => {
        if (!(await t.get('SELECT 1 AS x FROM cats WHERE id = ?', [cat]))) throw new HttpError(400, 'Tier ungültig');
        const r = await t.run('INSERT INTO vaccinations (cat_id, vaccine_name, date_given, valid_until, no_expiry, planned_date, created_by, created_by_name) VALUES (?,?,?,?,?,?,?,?)',
                              [cat, cut(name, 80), given, until, noExp && !planned ? 1 : 0, planned, LOCAL_USER.id, LOCAL_USER.username]);
        return { id: r.lastId };
      });
    });

    add('PUT', /^\/api\/health\/vaccinations\/(\d+)$/, async ({ json, match }) => {
      const id = +match[1], j = body(json), f = {};
      for (const k of ['vaccine_name', 'date_given', 'valid_until', 'planned_date']) if (k in j) f[k] = optStr(j, k);
      if ('no_expiry' in j) f.no_expiry = optBool(j, 'no_expiry');
      const upd = {};
      if ('vaccine_name' in f) {
        const n = (f.vaccine_name || '').trim();
        if (!n) throw new HttpError(400, 'Name der Impfung fehlt');
        upd.vaccine_name = cut(n, 80);
      }
      for (const [k, l] of [['date_given', 'Verabreicht'], ['valid_until', 'Gültig bis'], ['planned_date', 'Geplant für']]) if (k in f) upd[k] = isoDate(f[k], l);
      if ('no_expiry' in f) { upd.no_expiry = f.no_expiry ? 1 : 0; if (upd.no_expiry) upd.valid_until = null; }
      if (upd.date_given) upd.planned_date = null;
      return db.tx(async (t) => {
        const row = await t.get('SELECT date_given, valid_until FROM vaccinations WHERE id = ?', [id]);
        if (!row) throw new HttpError(404, 'Impfung nicht gefunden');
        const given = 'date_given' in upd ? upd.date_given : row.date_given, until = 'valid_until' in upd ? upd.valid_until : row.valid_until;
        if (given && until && until < given) throw new HttpError(400, '„Gültig bis“ liegt vor dem Impfdatum');
        await patch(t, 'vaccinations', upd, id);
        return { status: 'ok' };
      });
    });

    add('DELETE', /^\/api\/health\/vaccinations\/(\d+)$/, async ({ match }) => {
      await db.run('DELETE FROM vaccinations WHERE id = ?', [+match[1]]);
      return { status: 'deleted' };
    });

    /* ----- Impfarten ----- */
    const vtypeName = (json) => cut(reqStr(body(json), 'name').trim(), 80);

    add('POST', /^\/api\/health\/vaccine-types$/, async ({ json }) => {
      const name = vtypeName(json);
      if (!name) throw new HttpError(400, 'Name darf nicht leer sein');
      return db.tx(async (t) => {
        const row = await t.get('SELECT id FROM vaccine_types WHERE lower(name) = lower(?)', [name]);
        let id;
        if (row) { await t.run('UPDATE vaccine_types SET hidden = 0 WHERE id = ?', [row.id]); id = row.id; }
        else id = (await t.run('INSERT INTO vaccine_types (name, builtin, sort) VALUES (?, 0, 100)', [name])).lastId;
        return { id, name };
      });
    });

    add('PUT', /^\/api\/health\/vaccine-types\/(\d+)$/, async ({ json, match }) => {
      const tid = +match[1], name = vtypeName(json);
      if (!name) throw new HttpError(400, 'Name darf nicht leer sein');
      return db.tx(async (t) => {
        const row = await t.get('SELECT name, builtin FROM vaccine_types WHERE id = ?', [tid]);
        if (!row) throw new HttpError(404, 'Impfart nicht gefunden');
        if (row.builtin) throw new HttpError(400, 'Feste Impfarten können nicht geändert werden');
        if (await t.get('SELECT 1 AS x FROM vaccine_types WHERE lower(name) = lower(?) AND id != ? AND hidden = 0', [name, tid])) throw new HttpError(400, 'Diese Impfart existiert bereits');
        await t.run('UPDATE vaccine_types SET name = ? WHERE id = ?', [name, tid]);
        await t.run('UPDATE vaccinations SET vaccine_name = ? WHERE vaccine_name = ?', [name, row.name]);
        return { status: 'ok' };
      });
    });

    add('DELETE', /^\/api\/health\/vaccine-types\/(\d+)$/, async ({ match }) => {
      const tid = +match[1];
      return db.tx(async (t) => {
        const row = await t.get('SELECT builtin FROM vaccine_types WHERE id = ?', [tid]);
        if (row && row.builtin) throw new HttpError(400, 'Feste Impfarten können nicht gelöscht werden');
        await t.run('UPDATE vaccine_types SET hidden = 1 WHERE id = ?', [tid]);
        return { status: 'hidden' };
      });
    });

    /* ----- Behandlungen ----- */
    add('POST', /^\/api\/health\/treatments$/, async ({ json }) => {
      const j = body(json);
      const cat = optInt(j, 'cat_id'), title = (optStr(j, 'title') || '').trim(), st = optStr(j, 'start_timestamp');
      optStr(j, 'end_timestamp');
      const iv = optInt(j, 'interval_hours'), notes = optStr(j, 'notes');
      optBool(j, 'is_active');
      if (!title || cat === null) throw new HttpError(400, 'Tier und Bezeichnung sind erforderlich');
      const start = st ? cleanTs(st, 'Startzeitpunkt') : nowLocal();
      const interval = cleanInterval(iv);
      return db.tx(async (t) => {
        if (!(await t.get('SELECT 1 AS x FROM cats WHERE id = ?', [cat]))) throw new HttpError(400, 'Tier ungültig');
        if (await titleTaken(t, cat, title, 0)) throw new HttpError(400, TITLE_TAKEN);
        const r = await t.run('INSERT INTO treatments (cat_id, title, start_timestamp, interval_hours, notes, is_active, created_by, created_by_name) VALUES (?,?,?,?,?,1,?,?)',
                              [cat, cut(title, 120), start, interval, cut((notes || '').trim(), 2000), LOCAL_USER.id, LOCAL_USER.username]);
        return { id: r.lastId };
      });
    });

    add('PUT', /^\/api\/health\/treatments\/(\d+)$/, async ({ json, match }) => {
      const id = +match[1], j = body(json), f = {};
      optInt(j, 'cat_id');
      for (const k of ['title', 'start_timestamp', 'end_timestamp', 'notes']) if (k in j) f[k] = optStr(j, k);
      if ('interval_hours' in j) f.interval_hours = optInt(j, 'interval_hours');
      if ('is_active' in j) f.is_active = optBool(j, 'is_active');
      return db.tx(async (t) => {
        const row = await t.get('SELECT * FROM treatments WHERE id = ?', [id]);
        if (!row) throw new HttpError(404, 'Behandlung nicht gefunden');
        const upd = {};
        if ('title' in f) {
          const title = (f.title || '').trim();
          if (!title) throw new HttpError(400, 'Bezeichnung darf nicht leer sein');
          if (await titleTaken(t, row.cat_id, title, id)) throw new HttpError(400, TITLE_TAKEN);
          upd.title = cut(title, 120);
        }
        if ('start_timestamp' in f) upd.start_timestamp = cleanTs(f.start_timestamp, 'Startzeitpunkt');
        if ('interval_hours' in f) upd.interval_hours = cleanInterval(f.interval_hours);
        if ('notes' in f) upd.notes = cut((f.notes || '').trim(), 2000);
        if ('end_timestamp' in f) upd.end_timestamp = f.end_timestamp ? cleanTs(f.end_timestamp, 'Endzeitpunkt') : null;
        if ('is_active' in f) {
          upd.is_active = f.is_active ? 1 : 0;
          if (!f.is_active && !('end_timestamp' in f)) upd.end_timestamp = nowLocal();
          if (f.is_active) upd.end_timestamp = null;
        }
        await patch(t, 'treatments', upd, id);
        return { status: 'ok' };
      });
    });

    add('DELETE', /^\/api\/health\/treatments\/(\d+)$/, async ({ match }) => {
      const id = +match[1];
      await db.tx(async (t) => {
        await t.run('DELETE FROM treatment_logs WHERE treatment_id = ?', [id]);
        await t.run('DELETE FROM treatments WHERE id = ?', [id]);
      });
      return { status: 'deleted' };
    });

    add('POST', /^\/api\/health\/treatments\/(\d+)\/logs$/, async ({ json, match }) => {
      const tid = +match[1], j = body(json);
      const tsRaw = optStr(j, 'timestamp'), kind = reqStr(j, 'log_type').trim(), comment = optStr(j, 'value_comment');
      if (!kind) throw new HttpError(400, 'Art des Eintrags fehlt');
      const ts = tsRaw ? cleanTs(tsRaw, 'Zeitpunkt') : nowLocal();
      return db.tx(async (t) => {
        if (!(await t.get('SELECT 1 AS x FROM treatments WHERE id = ?', [tid]))) throw new HttpError(404, 'Behandlung nicht gefunden');
        const r = await t.run('INSERT INTO treatment_logs (treatment_id, timestamp, log_type, value_comment, created_by, created_by_name) VALUES (?,?,?,?,?,?)',
                              [tid, ts, cut(kind, 40), cut((comment || '').trim(), 1000), LOCAL_USER.id, LOCAL_USER.username]);
        return { id: r.lastId };
      });
    });

    add('DELETE', /^\/api\/health\/treatments\/(\d+)\/logs\/(\d+)$/, async ({ match }) => {
      await db.run('DELETE FROM treatment_logs WHERE id = ? AND treatment_id = ?', [+match[2], +match[1]]);
      return { status: 'deleted' };
    });

    /* ----- Tierarztpraxen ----- */
    add('POST', /^\/api\/vets$/, async ({ json }) => {
      const d = vetClean(json);
      const r = await db.run('INSERT INTO vet_clinics (name, address, phone, email) VALUES (?, ?, ?, ?)', [d.name, d.address, d.phone, d.email]);
      return { id: r.lastId, ...d };
    });

    add('PUT', /^\/api\/vets\/(\d+)$/, async ({ json, match }) => {
      const d = vetClean(json), id = +match[1];
      return db.tx(async (t) => {
        if (!(await t.get('SELECT 1 AS x FROM vet_clinics WHERE id = ?', [id]))) throw new HttpError(404, 'Praxis nicht gefunden');
        await t.run('UPDATE vet_clinics SET name = ?, address = ?, phone = ?, email = ? WHERE id = ?', [d.name, d.address, d.phone, d.email, id]);
        return { status: 'ok' };
      });
    });

    add('DELETE', /^\/api\/vets\/(\d+)$/, async ({ match }) => {
      const id = +match[1];
      await db.tx(async (t) => {
        await t.run('UPDATE cats SET vet_clinic_id = NULL WHERE vet_clinic_id = ?', [id]);
        await t.run('DELETE FROM vet_clinics WHERE id = ?', [id]);
      });
      return { status: 'deleted' };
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
    return { request, file, backup, restore, merge, init: () => init(db, schema), db };
  }

  const api = { create, init, HttpError, R, LOCAL_USER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LocalAPI = api;
})(typeof window !== 'undefined' ? window : globalThis);
