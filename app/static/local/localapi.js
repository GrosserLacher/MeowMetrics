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
  const FEATURE_KEYS = ['food', 'snack', 'drink', 'meds', 'dry_food_always', 'nutrition', 'scanner', 'recipes_price',
    'vomit', 'stool', 'finding', 'medical', 'vaccination',
    'values', 'treatment', 'events', 'gallery', 'petinfo', 'sitter', 'stats', 'an_matrix', 'an_radar', 'report',
    'an_intol_trend', 'an_intol_risk', 'an_intol_ingredients', 'an_intol_latency', 'an_intol_fasting',
    'an_quality', 'an_redflags', 'an_events',
    'an_ranking', 'an_heatmap', 'an_fatigue', 'an_brands', 'an_rotation', 'push'];
  const DEFAULT_OFF_FEATURES = new Set(['dry_food_always']);
  const UNKNOWN = ['Unbekannt', 'Unknown'];
  const TEXT_FIELDS = ['breed', 'color', 'chip_number', 'chip_location', 'markings', 'allergies', 'conditions',
    'permanent_meds', 'attending_doctor', 'sitter_notes', 'sitter_feeding', 'sitter_meds'];
  const PROFILE_COLS = [...TEXT_FIELDS, 'gender_fixed', 'chip_date', 'lifestyle', 'photo', 'hero_art', 'activity_level'];
  const ACTIVITY_LEVELS = ['', 'kitten', 'indoor_neutered', 'adult_intact', 'active_outdoor', 'senior', 'weight_loss'];
  const CONSISTENCIES = ['', 'pate', 'jelly', 'gravy', 'chunks', 'fillet', 'dry', 'other'];
  const SITTER_DEF_TASKS = [
    { key: 'feed_am', label: 'Fütterung morgens', kind: 'feed', time_hint: '08:00' },
    { key: 'water', label: 'Wasser frisch wechseln', kind: 'water', time_hint: '' },
    { key: 'litter', label: 'Katzenklo reinigen', kind: 'litter', time_hint: '' },
    { key: 'feed_pm', label: 'Fütterung abends', kind: 'feed', time_hint: '18:00' },
  ];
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
        r.volume = r.volume || null;
        r.consistency = r.consistency || null;
        r.has_hair = !!r.has_hair;
        r.has_food_pieces = !!r.has_food_pieces;
        r.has_blood = !!r.has_blood;
        r.has_foreign_body = !!r.has_foreign_body;
        r.recent_feedings = await R.recentFeedings(q, r.cat_name, r.timestamp);
      }
      return rows;
    },

    async contextEvents(q, limit = 2000) {
      const cats = await q.all('SELECT id, name FROM cats');
      const cmap = Object.fromEntries(cats.map((c) => [c.id, c.name]));
      const rows = await q.all('SELECT * FROM context_events ORDER BY timestamp DESC, id DESC LIMIT ?', [Math.max(1, Math.min(limit, 10000))]);
      return rows.map((r) => ({
        id: r.id,
        uid: r.uid || null,
        animal_id: r.animal_id == null ? null : r.animal_id,
        animal_name: r.animal_id == null ? null : (cmap[r.animal_id] || null),
        is_household: r.animal_id == null,
        event_type: r.event_type,
        title: r.title,
        notes: r.notes || '',
        timestamp: r.timestamp,
        created_at: r.created_at,
        is_all_day: !!r.is_all_day,
        sync_to_calendar: !!r.sync_to_calendar,
        duration_minutes: r.duration_minutes == null ? null : Number(r.duration_minutes),
        created_by_name: r.created_by_name || null,
        source: 'context_event',
        readonly: false,
      }));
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
      for (const k of FEATURE_KEYS) features[k] = k in stored ? !!stored[k] : !DEFAULT_OFF_FEATURES.has(k);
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
        d.target_weight_kg = r.target_weight_kg === undefined ? null : r.target_weight_kg;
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

    vets: (q) => q.all('SELECT id, name, address, phone, email, COALESCE(is_emergency, 0) AS is_emergency FROM vet_clinics ORDER BY name COLLATE NOCASE'),

    calcFoodNutr(d) {
      let nfe_pct = null, dry_matter_pct = null, nfe_dm_pct = null, atwater_kcal_100g = null;
      if ([d.protein_pct, d.fat_pct, d.fiber_pct, d.ash_pct, d.moisture_pct].every((v) => v !== null && v !== undefined)) {
        const p = +d.protein_pct, f = +d.fat_pct, fb = +d.fiber_pct, a = +d.ash_pct, m = +d.moisture_pct;
        nfe_pct = Math.round(Math.max(0, 100 - p - f - fb - a - m) * 100) / 100;
        dry_matter_pct = Math.round(Math.max(0, 100 - m) * 100) / 100;
        if (dry_matter_pct > 0) nfe_dm_pct = Math.round((nfe_pct / dry_matter_pct) * 1000) / 10;
        atwater_kcal_100g = Math.round((p * 3.5 + f * 8.5 + nfe_pct * 3.5) * 10) / 10;
      }
      let effective_kcal_100g = null, kcal_source = 'none';
      if (d.kcal_per_100g != null && +d.kcal_per_100g > 0) {
        effective_kcal_100g = Math.round(+d.kcal_per_100g * 10) / 10; kcal_source = 'label';
      } else if (atwater_kcal_100g != null && atwater_kcal_100g > 0) {
        effective_kcal_100g = atwater_kcal_100g; kcal_source = 'atwater';
      }
      let price_per_100g = null, price_per_kg = null;
      if (d.price_eur != null && +d.price_eur >= 0 && d.pack_size_g != null && +d.pack_size_g > 0) {
        price_per_100g = Math.round((+d.price_eur / +d.pack_size_g) * 100000) / 1000;
        price_per_kg = Math.round((+d.price_eur / +d.pack_size_g) * 100000) / 100;
      }
      return { nfe_pct, dry_matter_pct, nfe_dm_pct, atwater_kcal_100g, effective_kcal_100g, kcal_source, price_per_100g, price_per_kg };
    },

    mapFoodDetail(r) {
      const d = {
        food_id: r.id, manufacturer_id: r.manufacturer_id, manufacturer_name: r.manufacturer_name || '',
        kind: r.kind || 'food', name: r.name, barcode: r.barcode || '', consistency: r.consistency || '',
        pack_size_g: r.pack_size_g ?? null, kcal_per_100g: r.kcal_per_100g ?? null,
        protein_pct: r.protein_pct ?? null, fat_pct: r.fat_pct ?? null, fiber_pct: r.fiber_pct ?? null,
        ash_pct: r.ash_pct ?? null, moisture_pct: r.moisture_pct ?? null, price_eur: r.price_eur ?? null,
      };
      d.calc = R.calcFoodNutr(d);
      return d;
    },

    async foodDetails(q) {
      const rows = await q.all(
        `SELECT f.id, f.manufacturer_id, m.name AS manufacturer_name, COALESCE(m.kind, 'food') AS kind,
                f.name, f.barcode, f.consistency, f.pack_size_g, f.kcal_per_100g,
                f.protein_pct, f.fat_pct, f.fiber_pct, f.ash_pct, f.moisture_pct, f.price_eur
         FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id
         ORDER BY m.name COLLATE NOCASE, f.name COLLATE NOCASE`
      );
      return rows.map((r) => R.mapFoodDetail(r));
    },

    foodRecipes: (q) => q.all('SELECT id, food_id, changed_date, note, created_at, created_by_name FROM food_recipes ORDER BY changed_date DESC, id DESC'),

    async sitterProfile(q) {
      const r = await q.get('SELECT * FROM sitter_profile WHERE id = 1');
      if (!r) return { owner_name: '', owner_phone: '', backup_name: '', backup_phone: '', backup_note: '',
        emergency_clinic_name: '', emergency_clinic_phone: '', emergency_clinic_address: '',
        loc_food: '', loc_water: '', loc_litter: '', litter_interval: '', loc_carrier: '', loc_trash: '', house_notes: '',
        default_tasks: SITTER_DEF_TASKS, auto_delete_days: 30, sync_to_diary: false, push_on_activity: true };
      let tasks = SITTER_DEF_TASKS;
      try { const t = JSON.parse(r.default_tasks || '[]'); if (Array.isArray(t) && t.length) tasks = t; } catch (_) {}
      const out = { ...r, default_tasks: tasks, sync_to_diary: !!r.sync_to_diary, push_on_activity: r.push_on_activity !== 0, auto_delete_days: Number(r.auto_delete_days ?? 30) };
      delete out.id; delete out.uid; delete out.fts;
      return out;
    },

    async vaccineTypes(q) {
      const rows = await q.all('SELECT id, name, builtin FROM vaccine_types WHERE hidden = 0 ORDER BY builtin DESC, sort, name COLLATE NOCASE');
      return rows.map((r) => ({ ...r, builtin: !!r.builtin }));
    },

    async inventorySettings(q) {
      const rows = await q.all("SELECT key, value FROM settings WHERE key IN ('inventory_enabled_food', 'inventory_enabled_snacks', 'inventory_default_amount_h', 'inventory_default_amount_food_h', 'inventory_default_amount_snacks_h')");
      const m = {};
      rows.forEach((r) => { m[r.key] = r.value; });
      const leg = parsePosInt(m.inventory_default_amount_h, DEFAULT_AMT_H);
      const foodH = parsePosInt(m.inventory_default_amount_food_h, leg);
      const snacksH = parsePosInt(m.inventory_default_amount_snacks_h, leg);
      return {
        inventory_enabled_food: parseBoolSetting(m.inventory_enabled_food || '0'),
        inventory_enabled_snacks: parseBoolSetting(m.inventory_enabled_snacks || '0'),
        default_amount_food: fromH(foodH),
        default_amount_snacks: fromH(snacksH),
        default_amount_per_pet: fromH(foodH),
      };
    },

    async inventoryManufacturers(q, { kind = null, includeInactive = false } = {}) {
      const st = await R.inventorySettings(q);
      const globalDefs = await getGlobalDefsH(q);
      const active = activeInvKinds(st);
      if (!includeInactive && !active.length) return [];
      let allowed = includeInactive ? ['food', 'snack'] : active;
      if (kind === 'food' || kind === 'snack') allowed = allowed.filter((k) => k === kind);
      if (!allowed.length) return [];
      const ph = allowed.map(() => '?').join(',');
      const rows = await q.all(
        `SELECT id, name, COALESCE(kind, 'food') AS kind, default_amount_h FROM manufacturers ` +
        `WHERE COALESCE(kind, 'food') IN (${ph}) ORDER BY name COLLATE NOCASE`,
        allowed
      );
      return rows.map((r) => serializeInvMan(r, globalDefs));
    },

    async inventoryList(q, { kind = null, status = null, includeInactive = false } = {}) {
      const st = await R.inventorySettings(q);
      const globalDefs = await getGlobalDefsH(q);
      const active = activeInvKinds(st);
      if (!includeInactive && !active.length) return { settings: st, items: [] };
      let allowed = includeInactive ? ['food', 'snack'] : active;
      if (kind === 'food' || kind === 'snack') allowed = allowed.filter((k) => k === kind);
      if (!allowed.length) return { settings: st, items: [] };
      const ph = allowed.map(() => '?').join(',');
      const rows = await q.all(
        `SELECT f.id, f.manufacturer_id, f.name, m.name AS manufacturer_name, COALESCE(m.kind, 'food') AS kind, ` +
        `COALESCE(f.stock_h, 0) AS stock_h, f.min_stock_h, f.default_amount_h, m.default_amount_h AS man_default_amount_h, f.inventory_updated_at ` +
        `FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id WHERE COALESCE(m.kind, 'food') IN (${ph}) ` +
        `ORDER BY m.name COLLATE NOCASE, f.name COLLATE NOCASE`,
        allowed
      );
      let items = rows.map((r) => serializeInvItem(r, st, globalDefs));
      if (status === 'low') items = items.filter((x) => x.status === 'low' || x.status === 'empty');
      else if (status === 'empty') items = items.filter((x) => x.status === 'empty');
      else if (status === 'ok') items = items.filter((x) => x.status === 'ok');
      return { settings: st, items };
    },

    async shoppingList(q) {
      const st = await R.inventorySettings(q);
      const globalDefs = await getGlobalDefsH(q);
      const active = activeInvKinds(st);
      if (!active.length) return { settings: st, items: [] };
      const ph = active.map(() => '?').join(',');
      const rows = await q.all(
        `SELECT f.id, f.manufacturer_id, f.name, m.name AS manufacturer_name, COALESCE(m.kind, 'food') AS kind, ` +
        `COALESCE(f.stock_h, 0) AS stock_h, f.min_stock_h, f.default_amount_h, m.default_amount_h AS man_default_amount_h, f.inventory_updated_at ` +
        `FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id ` +
        `WHERE COALESCE(m.kind, 'food') IN (${ph}) AND f.min_stock_h IS NOT NULL AND COALESCE(f.stock_h, 0) <= f.min_stock_h ` +
        `ORDER BY CASE WHEN COALESCE(f.stock_h, 0) <= 0 THEN 0 ELSE 1 END, COALESCE(f.stock_h, 0) ASC, ` +
        `(f.min_stock_h - COALESCE(f.stock_h, 0)) DESC, m.name COLLATE NOCASE, f.name COLLATE NOCASE`,
        active
      );
      return { settings: st, items: rows.map((r) => serializeInvItem(r, st, globalDefs)) };
    },

    async inventoryBootstrap(q) {
      const { settings, items } = await R.inventoryList(q, { includeInactive: false });
      const manufacturers = await R.inventoryManufacturers(q, { includeInactive: false });
      const { items: sl } = await R.shoppingList(q);
      const emptyCount = sl.filter((x) => x.current_stock <= 0).length;
      return {
        settings,
        manufacturers,
        items,
        shopping_list: sl,
        summary: {
          active: sl.length > 0,
          total_count: sl.length,
          empty_count: emptyCount,
          low_count: sl.length - emptyCount,
        },
      };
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
        inventory: await R.inventoryBootstrap(q),
        context_events: await R.contextEvents(q, 2000),
        calendar: {
          enabled: false,
          has_token: false,
          feed_path: '',
          include_notes: false,
          timezone: 'Europe/Berlin',
          lang: 'de',
          is_admin: true,
        },
        food_details: await R.foodDetails(q),
        food_recipes: await R.foodRecipes(q),
        sitter: { profile: await R.sitterProfile(q), passes: [] },
      };
    },
  };

  /* ---------- Prüfen (wie Pydantic und clean_birthday im Server) ---------- */
  const SPECIES = ['cat', 'dog'];
  const KINDS = ['food', 'snack', 'drink'];
  const GENDERS = ['', 'female', 'female_spayed', 'male', 'male_neutered'];
  const LIFESTYLES = ['', 'indoor', 'occasional', 'outdoor'];
  const HERO_ARTS = ['', 'none', 'cat_cream', 'cat_black', 'cat_tabby', 'cat_orange', 'cat_gray_white', 'cat_snow_lynx',
    'cat_spotted_brown', 'dog_golden', 'dog_bw', 'dog_choco', 'dog_gw'];
  const PROFILE_ORDER = ['species', 'birthday', 'breed', 'gender_fixed', 'lifestyle', 'color', 'chip_number',
    'chip_date', 'chip_location', 'markings', 'allergies', 'conditions', 'permanent_meds', 'attending_doctor',
    'vet_clinic_id', 'hero_art', 'target_weight_kg', 'activity_level', 'sitter_notes', 'sitter_feeding', 'sitter_meds'];
  const LIMITS = { breed: 80, color: 80, chip_number: 40, chip_location: 80, markings: 300, allergies: 2000,
    conditions: 2000, permanent_meds: 2000, attending_doctor: 120, sitter_notes: 2000, sitter_feeding: 1000, sitter_meds: 1000 };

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

  /* ---------- Bestandsverwaltung (Hundertstel-Ganzzahl-Arithmetik) ---------- */
  const INV_KINDS = ['food', 'snack'];
  const DEFAULT_AMT_H = 100;
  const parseBoolSetting = (v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(String(v || '').trim().toLowerCase()));
  const activeInvKinds = (st) => {
    const out = [];
    if (st.inventory_enabled_food) out.push('food');
    if (st.inventory_enabled_snacks) out.push('snack');
    return out;
  };
  const fromH = (h) => (h === null || h === undefined ? null : Math.round(Number(h)) / 100);
  function parseDecH(raw, { allowZero = false, signed = false, fieldName = 'Menge' } = {}) {
    if (raw === null || raw === undefined || typeof raw === 'boolean') throw new HttpError(400, fieldName + ' ungültig');
    const s = String(raw).trim().replace(',', '.');
    if (!s || !/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s)) throw new HttpError(400, fieldName + ' ungültig');
    const neg = s[0] === '-';
    const u = s.replace(/^[+-]/, '');
    const [wRaw, fRaw = ''] = u.split('.');
    const w = parseInt(wRaw || '0', 10);
    const f3 = (fRaw + '000').slice(0, 3);
    const f2 = parseInt(f3.slice(0, 2), 10);
    const roundUp = parseInt(f3[2], 10) >= 5 ? 1 : 0;
    let h = w * 100 + f2 + roundUp;
    if (neg) h = -h;
    if (!Number.isSafeInteger(h)) throw new HttpError(400, fieldName + ' ungültig');
    if (!signed) {
      if (allowZero) { if (h < 0) throw new HttpError(400, fieldName + ' darf nicht negativ sein'); }
      else if (h <= 0) throw new HttpError(400, fieldName + ' muss größer als 0 sein');
    }
    return h;
  }
  function fmtQtyH(h, lang = 'de') {
    const neg = h < 0, v = Math.abs(Math.round(h)), w = Math.floor(v / 100), f = v % 100, sep = lang === 'de' ? ',' : '.';
    const s = f === 0 ? String(w) : (f % 10 === 0 ? `${w}${sep}${f / 10}` : `${w}${sep}${String(f).padStart(2, '0')}`);
    return neg ? '-' + s : s;
  }
  function distributeWeightedH(actualH, weights) {
    const n = weights.length;
    if (!n) return [];
    const totalReq = weights.reduce((a, w) => a + Math.max(0, w | 0), 0);
    if (actualH <= 0 || totalReq <= 0) return Array(n).fill(0);
    if (actualH >= totalReq) return weights.map((w) => Math.max(0, w | 0));
    const out = weights.map((w) => Math.floor((actualH * Math.max(0, w | 0)) / totalReq));
    let rem = actualH - out.reduce((a, x) => a + x, 0);
    for (let i = 0; i < n && rem > 0; i++) {
      if (out[i] < weights[i]) { out[i] += 1; rem -= 1; }
    }
    return out;
  }
  function resolveDefH(foodDefH, manDefH, globalDefH) {
    if (foodDefH !== null && foodDefH !== undefined && Number(foodDefH) > 0) return [Number(foodDefH), 'food'];
    if (manDefH !== null && manDefH !== undefined && Number(manDefH) > 0) return [Number(manDefH), 'manufacturer'];
    const g = globalDefH !== null && globalDefH !== undefined && Number(globalDefH) > 0 ? Number(globalDefH) : DEFAULT_AMT_H;
    return [g, 'global'];
  }
  const parsePosInt = (v, fb = DEFAULT_AMT_H) => { const n = parseInt(v, 10); return n > 0 ? n : fb; };
  async function getGlobalDefsH(q) {
    const rows = await q.all("SELECT key, value FROM settings WHERE key IN ('inventory_default_amount_h', 'inventory_default_amount_food_h', 'inventory_default_amount_snacks_h')");
    const m = {};
    rows.forEach((r) => { m[r.key] = r.value; });
    const leg = parsePosInt(m.inventory_default_amount_h, DEFAULT_AMT_H);
    return { food: parsePosInt(m.inventory_default_amount_food_h, leg), snack: parsePosInt(m.inventory_default_amount_snacks_h, leg) };
  }
  async function getGlobalDefH(q, kind = 'food') {
    const g = await getGlobalDefsH(q);
    return kind === 'snack' ? g.snack : g.food;
  }
  function shouldNotifyLowStock(oldH, newH, minH, enabled) {
    if (!enabled || minH === null || minH === undefined) return false;
    return (oldH > minH && newH === minH) || (newH < minH && newH < oldH);
  }
  function invStatus(stockH, minH) {
    if (stockH <= 0) return 'empty';
    if (minH !== null && minH !== undefined && stockH <= minH) return 'low';
    return 'ok';
  }
  function serializeInvMan(row, globalDefs) {
    const kind = row.kind || 'food';
    const gH = kind === 'snack' ? globalDefs.snack : globalDefs.food;
    const manDefH = row.default_amount_h !== null && row.default_amount_h !== undefined && Number(row.default_amount_h) > 0 ? Number(row.default_amount_h) : null;
    const [effH, src] = resolveDefH(null, manDefH, gH);
    return {
      id: row.id,
      name: row.name,
      kind,
      explicit_default_amount_per_pet: fromH(manDefH),
      default_amount_per_pet: fromH(effH),
      default_amount_source: src,
    };
  }
  function serializeInvItem(row, st, globalDefs) {
    const kind = row.kind || 'food';
    const gH = kind === 'snack' ? globalDefs.snack : globalDefs.food;
    const stockH = Math.max(0, Number(row.stock_h) || 0);
    const minH = row.min_stock_h === null || row.min_stock_h === undefined ? null : Math.max(0, Number(row.min_stock_h));
    const foodDefH = row.default_amount_h !== null && row.default_amount_h !== undefined && Number(row.default_amount_h) > 0 ? Number(row.default_amount_h) : null;
    const manDefH = row.man_default_amount_h !== null && row.man_default_amount_h !== undefined && Number(row.man_default_amount_h) > 0 ? Number(row.man_default_amount_h) : null;
    const [effH, src] = resolveDefH(foodDefH, manDefH, gH);
    const [manEffH] = resolveDefH(null, manDefH, gH);
    const active = (kind === 'food' && st.inventory_enabled_food) || (kind === 'snack' && st.inventory_enabled_snacks);
    const belowMin = minH !== null && stockH <= minH;
    const deficitH = belowMin ? Math.max(0, minH - stockH) : 0;
    const itemName = row.manufacturer_name ? `${row.manufacturer_name} – ${row.name}` : row.name;
    return {
      id: row.id,
      food_id: row.id,
      manufacturer_id: row.manufacturer_id,
      manufacturer_name: row.manufacturer_name,
      name: row.name,
      item_name: itemName,
      kind,
      current_stock: fromH(stockH),
      min_stock: fromH(minH),
      default_amount_per_pet: fromH(effH),
      explicit_default_amount_per_pet: fromH(foodDefH),
      default_amount_source: src,
      manufacturer_default_amount: fromH(manDefH),
      manufacturer_effective_default: fromH(manEffH),
      status: invStatus(stockH, minH),
      is_below_min: belowMin,
      deficit: fromH(deficitH),
      active,
      inventory_updated_at: row.inventory_updated_at || null,
    };
  }
  const nowLocalSec = () => {
    const d = new Date();
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  };
  async function fetchInvFood(q, foodId) {
    return q.get(
      `SELECT f.id, f.manufacturer_id, f.name, COALESCE(m.name, '') AS manufacturer_name, COALESCE(m.kind, 'food') AS kind, ` +
      `COALESCE(f.stock_h, 0) AS stock_h, f.min_stock_h, f.default_amount_h, m.default_amount_h AS man_default_amount_h, f.inventory_updated_at ` +
      `FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id WHERE f.id = ?`,
      [foodId]
    );
  }
  function resolveCatPortionsH(catNames, { defaultH, portionPerPet, catPortions, fallbackPerCat = null }) {
    const out = {};
    const uniformH = portionPerPet !== null && portionPerPet !== undefined
      ? parseDecH(portionPerPet, { allowZero: false, fieldName: 'Menge pro Tier' }) : null;
    for (const name of catNames) {
      if (catPortions !== null && catPortions !== undefined && name in catPortions && catPortions[name] !== null && String(catPortions[name]).trim() !== '') {
        out[name] = parseDecH(catPortions[name], { allowZero: false, fieldName: `Menge für ${name}` });
      } else if (uniformH !== null) {
        out[name] = uniformH;
      } else if (catPortions !== null && catPortions !== undefined) {
        out[name] = defaultH;
      } else if (fallbackPerCat && fallbackPerCat[name] > 0) {
        out[name] = fallbackPerCat[name];
      } else {
        out[name] = defaultH;
      }
    }
    return out;
  }
  function formatFeedNote(catNames, rowPortionsH, prefix = '') {
    const vals = catNames.map((n) => rowPortionsH[n]);
    const uniq = new Set(vals);
    const body = uniq.size === 1 ? `${vals.length} × ${fmtQtyH(vals[0])} Stk.`
      : catNames.map((n) => `${n}: ${fmtQtyH(rowPortionsH[n])}`).join(', ') + ' Stk.';
    return prefix + body;
  }
  async function isInvCatEnabled(q, kind) {
    if (!INV_KINDS.includes(kind)) return false;
    const st = await R.inventorySettings(q);
    return kind === 'food' ? st.inventory_enabled_food : st.inventory_enabled_snacks;
  }
  async function logInvMovement(t, m) {
    await t.run(
      'INSERT INTO inventory_movements (food_id, manufacturer_name, food_name, kind, movement_type, delta_requested_h, delta_actual_h, ' +
      'stock_before_h, stock_after_h, feeding_batch_id, note, created_at, created_by, created_by_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [m.food_id, m.manufacturer_name || '', m.food_name || '', m.kind || 'food', m.movement_type,
       m.delta_requested_h | 0, m.delta_actual_h | 0, m.stock_before_h | 0, m.stock_after_h | 0,
       m.feeding_batch_id || null, String(m.note || '').slice(0, 300), nowLocalSec(), LOCAL_USER.id, LOCAL_USER.username]
    );
  }
  async function buildInvAlerts(db, events) {
    if (!events || !events.length) return [];
    const out = [];
    const Rem = root.MMReminders;
    const poolLen = (root.LOCAL_REMINDERS && root.LOCAL_REMINDERS.inventory && root.LOCAL_REMINDERS.inventory.de.length) || 8;
    for (const ev of events) {
      let lastIdx = null;
      try {
        const row = await db.get("SELECT value FROM settings WHERE key = 'inventory_last_quote_idx'");
        if (row && row.value !== undefined) lastIdx = parseInt(row.value, 10);
      } catch (_) {}
      const choices = [];
      for (let i = 0; i < poolLen; i++) if (poolLen <= 1 || i !== lastIdx) choices.push(i);
      const qIdx = choices[Math.floor(Math.random() * choices.length)] || 0;
      try { await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_last_quote_idx', ?)", [String(qIdx)]); } catch (_) {}
      const msg = Rem && Rem.inventoryMessage
        ? Rem.inventoryMessage('de', ev.item_name, ev.new_stock_h, ev.min_stock_h, ev.food_id, qIdx)
        : { title: 'Vorrat knapp! 🐾', body: `${ev.item_name}: noch ${fmtQtyH(ev.new_stock_h)} Stk. (Minimum: ${fmtQtyH(ev.min_stock_h)}).`, tag: `inventory-low-${ev.food_id}` };
      const alert = {
        triggered: true,
        sent: 0,
        errors: [],
        quote_idx: qIdx,
        food_id: ev.food_id,
        kind: ev.kind,
        item_name: ev.item_name,
        current_stock: fromH(ev.new_stock_h),
        min_stock: fromH(ev.min_stock_h),
        title: msg.title,
        body: msg.body,
        tag: msg.tag,
      };
      out.push(alert);
      if (typeof root.Notify !== 'undefined' && root.Notify && typeof root.Notify.sendInventoryAlert === 'function') {
        root.Notify.sendInventoryAlert(alert).catch(() => {});
      }
    }
    return out;
  }
  const formatFeedInv = (info, alerts) => {
    const rp = info.row_portions_h || {};
    const cp = {};
    for (const [k, v] of Object.entries(rp)) cp[k] = fromH(v);
    return {
      tracked: !!info.tracked,
      portion_per_pet: fromH(info.portion_per_pet_h),
      cat_portions: cp,
      requested_qty: fromH(info.requested_h || 0),
      actual_deducted: fromH(info.actual_deducted_h || 0),
      old_stock: fromH(info.old_stock_h),
      new_stock: fromH(info.new_stock_h),
      capped: !!info.capped,
      alert: alerts[0] || null,
      alerts,
    };
  };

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
    let portion = null;
    if (j.portion_per_pet !== undefined && j.portion_per_pet !== null) {
      if (typeof j.portion_per_pet !== 'number' && typeof j.portion_per_pet !== 'string') throw bad422();
      portion = j.portion_per_pet;
    }
    let catPortions = null;
    if (j.cat_portions !== undefined && j.cat_portions !== null) {
      if (typeof j.cat_portions !== 'object' || Array.isArray(j.cat_portions)) throw bad422();
      catPortions = {};
      for (const [k, v] of Object.entries(j.cat_portions)) {
        if (v !== null && v !== undefined && typeof v !== 'number' && typeof v !== 'string') throw bad422();
        catPortions[k] = v === undefined ? null : v;
      }
    }
    return { ratings, mid: reqInt(j, 'manufacturer_id'), fid: reqInt(j, 'food_id'),
      notes: j.notes === undefined ? '' : optStr(j, 'notes'), ts: optStr(j, 'timestamp'),
      kind: KINDS.includes(kind) ? kind : 'food', portion_per_pet: portion, cat_portions: catPortions };
  }

  async function writeFeedings(t, batch, p, ratings, creator, invInfo) {
    const man = await t.get('SELECT name FROM manufacturers WHERE id = ?', [p.mid]);
    const food = await t.get('SELECT name FROM foods WHERE id = ?', [p.fid]);
    if (!man || !food) throw new HttpError(400, 'Hersteller oder Sorte ungültig');
    const top = await maxScore(t);
    if (Object.values(ratings).some((r) => r < 1 || r > top)) throw new HttpError(400, `Bewertung muss zwischen 1 und ${top} liegen`);
    const ts = p.ts || nowLocal(), ids = [];
    const tracked = invInfo && invInfo.tracked ? 1 : 0;
    const rowPortions = (tracked && invInfo.row_portions_h) || {};
    const rowDeds = (tracked && invInfo.row_deductions_h) || {};
    for (const [cat, rating] of Object.entries(ratings)) {
      const portionH = tracked && rowPortions[cat] != null ? rowPortions[cat] : null;
      const reqPerRowH = tracked && portionH != null ? portionH : 0;
      const dedH = tracked && rowDeds[cat] != null ? rowDeds[cat] : 0;
      const r = await t.run('INSERT INTO feedings (batch_id, cat_name, manufacturer_id, food_id, manufacturer_name, food_name, rating, ' +
        'notes, timestamp, kind, created_by, created_by_name, portion_per_pet_h, inventory_requested_h, inventory_deducted_h, inventory_tracked) ' +
        'VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        [batch, cat, p.mid, p.fid, man.name, food.name, rating, p.notes, ts, p.kind, creator.id, creator.username,
         portionH, reqPerRowH, dedH, tracked]);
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
    return { name: cut(name, 120), address: cut(address.trim(), 300), phone: cut(phone.trim(), 40), email, is_emergency: j.is_emergency ? 1 : 0 };
  }

  /* ---------- Kot/Befunde und Fotos ---------- */
  const FIND_KINDS = ['stool', 'skin', 'wound', 'ear', 'other'];
  const FLAGS = ['blood', 'mucus', 'worms', 'straining'];
  const VOMIT_VOLUMES = ['small', 'medium', 'large'];
  const VOMIT_CONSISTENCIES = ['liquid', 'foamy', 'mushy', 'solid'];
  const EVENT_TYPES = ['medication', 'deworming', 'vaccination', 'food_change', 'stress', 'environment', 'travel', 'vet_visit', 'other'];
  const cleanVomitEnum = (raw, allowed, label) => {
    const v = String(raw == null ? '' : raw).trim().toLowerCase();
    if (!v) return null;
    if (!allowed.includes(v)) throw new HttpError(400, `Ungültiger Wert für ${label}`);
    return v;
  };
  const parseVomitFlag = (raw) => (['1', 'true', 'yes', 'on'].includes(String(raw == null ? '' : raw).trim().toLowerCase()) ? 1 : 0);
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

  async function ensureFoodsDefaultNullable(db) {
    const info = await db.all('PRAGMA table_info(foods)');
    const col = info.find((r) => r.name === 'default_amount_h');
    if (!col || !Number(col.notnull)) return false;
    const indexes = (await db.all("SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'foods' AND sql IS NOT NULL")).map((r) => r.sql);
    const triggers = (await db.all("SELECT sql FROM sqlite_master WHERE type = 'trigger' AND tbl_name = 'foods' AND sql IS NOT NULL")).map((r) => r.sql);
    const hasSyncCtx = !!(await db.get("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'sync_ctx'"));
    const colNames = info.map((r) => r.name);
    const colDefs = info.map((r) => {
      if (r.name === 'id' && Number(r.pk) === 1) return 'id INTEGER PRIMARY KEY AUTOINCREMENT';
      if (r.name === 'default_amount_h') return 'default_amount_h INTEGER';
      const parts = [`"${r.name}"`];
      if (r.type) parts.push(r.type);
      if (Number(r.notnull)) parts.push('NOT NULL');
      if (r.dflt_value !== null && r.dflt_value !== undefined) parts.push(`DEFAULT ${r.dflt_value}`);
      return parts.join(' ');
    });
    colDefs.push('FOREIGN KEY (manufacturer_id) REFERENCES manufacturers (id) ON DELETE CASCADE');
    colDefs.push('UNIQUE(manufacturer_id, name)');
    const colsCsv = colNames.map((n) => `"${n}"`).join(', ');
    await db.tx(async (t) => {
      if (hasSyncCtx) await t.run('UPDATE sync_ctx SET active = 1');
      await t.exec('DROP TABLE IF EXISTS foods__mig');
      await t.exec(`CREATE TABLE foods__mig (${colDefs.join(', ')})`);
      await t.run(`INSERT INTO foods__mig (${colsCsv}) SELECT ${colsCsv} FROM foods`);
      await t.exec('DROP TABLE foods');
      await t.exec('ALTER TABLE foods__mig RENAME TO foods');
      for (const sql of indexes) await t.exec(sql);
      for (const sql of triggers) await t.exec(sql);
      if (hasSyncCtx) await t.run('UPDATE sync_ctx SET active = 0');
    });
    return true;
  }

  async function ensureContextEventCalendarCols(db) {
    const info = await db.all('PRAGMA table_info(context_events)');
    if (!info.length) return false;
    const cols = new Set(info.map((r) => r.name));
    let changed = false;
    if (!cols.has('is_all_day')) {
      await db.exec('ALTER TABLE context_events ADD COLUMN is_all_day INTEGER DEFAULT 0');
      await db.run("UPDATE context_events SET is_all_day = 1 WHERE substr(timestamp, 12, 5) IN ('00:00', '12:00')");
      changed = true;
    }
    if (!cols.has('sync_to_calendar')) {
      await db.exec('ALTER TABLE context_events ADD COLUMN sync_to_calendar INTEGER DEFAULT 0');
      await db.run("UPDATE context_events SET sync_to_calendar = 1 WHERE event_type = 'vet_visit'");
      changed = true;
    }
    if (!cols.has('duration_minutes')) {
      await db.exec('ALTER TABLE context_events ADD COLUMN duration_minutes INTEGER');
      changed = true;
    }
    return changed;
  }

  async function ensureNutritionAndSitterSchema(db, schema) {
    const addCols = async (tbl, defs) => {
      const info = await db.all(`PRAGMA table_info(${tbl})`);
      if (!info.length) return false;
      const have = new Set(info.map((r) => r.name));
      let ch = false;
      for (const [c, def] of defs) {
        if (!have.has(c)) { await db.exec(`ALTER TABLE ${tbl} ADD COLUMN ${c} ${def}`); ch = true; }
      }
      return ch;
    };
    const cCh = await addCols('cats', [
      ['hero_art', "TEXT DEFAULT ''"], ['target_weight_kg', 'REAL'], ['activity_level', "TEXT DEFAULT ''"],
      ['sitter_notes', "TEXT DEFAULT ''"], ['sitter_feeding', "TEXT DEFAULT ''"], ['sitter_meds', "TEXT DEFAULT ''"],
    ]);
    const vCh = await addCols('vet_clinics', [['is_emergency', 'INTEGER DEFAULT 0']]);
    const fCh = await addCols('foods', [
      ['barcode', "TEXT DEFAULT ''"], ['consistency', "TEXT DEFAULT ''"], ['pack_size_g', 'REAL'],
      ['kcal_per_100g', 'REAL'], ['protein_pct', 'REAL'], ['fat_pct', 'REAL'], ['fiber_pct', 'REAL'],
      ['ash_pct', 'REAL'], ['moisture_pct', 'REAL'], ['price_eur', 'REAL'],
    ]);
    if (fCh) await db.exec('CREATE INDEX IF NOT EXISTS ix_foods_barcode ON foods(barcode)');
    let tCh = false;
    if (!(await db.get("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'food_recipes'")) && schema && Array.isArray(schema.ddl)) {
      for (const sql of schema.ddl) if (/food_recipes/.test(sql)) await db.exec(sql);
      tCh = true;
    }
    if (!(await db.get("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'sitter_profile'")) && schema && Array.isArray(schema.ddl)) {
      for (const sql of schema.ddl) if (/sitter_profile/.test(sql)) await db.exec(sql);
      await db.run('INSERT OR IGNORE INTO sitter_profile (id, default_tasks) VALUES (1, ?)', [JSON.stringify(SITTER_DEF_TASKS)]);
      tCh = true;
    }
    if (schema && Array.isArray(schema.ddl)) {
      const refresh = [];
      if (cCh) refresh.push('sync_cats_ai', 'sync_cats_au');
      if (vCh) refresh.push('sync_vet_clinics_ai', 'sync_vet_clinics_au');
      if (fCh) refresh.push('sync_foods_ai', 'sync_foods_au');
      for (const name of refresh) {
        const sql = schema.ddl.find((s) => s.startsWith(`CREATE TRIGGER ${name} `));
        if (sql) { await db.exec(`DROP TRIGGER IF EXISTS ${name}`); await db.exec(sql); }
      }
    }
    return cCh || vCh || fCh || tCh;
  }

  /* ---------- Einrichtung ---------- */
  async function init(db, schema) {
    await db.exec('CREATE TABLE IF NOT EXISTS local_meta (key TEXT PRIMARY KEY, value TEXT)');
    if (await db.get("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'cats'")) {
      await ensureFoodsDefaultNullable(db);
      await ensureContextEventCalendarCols(db);
      await ensureNutritionAndSitterSchema(db, schema);
      return false;
    }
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
        else if (k === 'target_weight_kg') { if (v !== null && typeof v !== 'string' && typeof v !== 'number') throw bad422(); }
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
        if (k === 'target_weight_kg') {
          if (!val) { upd[k] = null; continue; }
          const tw = Number(val.replace(',', '.'));
          if (!Number.isFinite(tw)) throw new HttpError(400, 'Zielgewicht ungültig');
          if (tw <= 0 || tw > 150) throw new HttpError(400, 'Zielgewicht muss zwischen 0 und 150 kg liegen');
          upd[k] = Math.round(tw * 1000) / 1000;
          continue;
        }
        if (k === 'species') { if (!SPECIES.includes(val)) throw new HttpError(400, "species muss 'cat' oder 'dog' sein"); }
        else if (k === 'birthday') val = cleanBirthday(val);
        else if (k === 'gender_fixed') { if (!GENDERS.includes(val)) throw new HttpError(400, 'Geschlecht ungültig'); }
        else if (k === 'lifestyle') { if (!LIFESTYLES.includes(val)) throw new HttpError(400, 'Lebensart ungültig'); }
        else if (k === 'hero_art') { if (!HERO_ARTS.includes(val)) throw new HttpError(400, 'Header-Tier ungültig'); }
        else if (k === 'activity_level') { if (!ACTIVITY_LEVELS.includes(val)) throw new HttpError(400, 'Aktivitätslevel ungültig'); }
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
      const catNames = Object.keys(p.ratings);
      if (!catNames.length) throw new HttpError(400, 'Mindestens ein Tier auswählen');
      const batch = crypto.randomUUID();
      let events = [], invInfo = null;
      const ids = await db.tx(async (t) => {
        const man = await t.get('SELECT name FROM manufacturers WHERE id = ?', [p.mid]);
        const food = await t.get('SELECT name FROM foods WHERE id = ?', [p.fid]);
        if (!man || !food) throw new HttpError(400, 'Hersteller oder Sorte ungültig');
        const top = await maxScore(t);
        if (Object.values(p.ratings).some((r) => r < 1 || r > top)) throw new HttpError(400, `Bewertung muss zwischen 1 und ${top} liegen`);

        invInfo = { tracked: false, portion_per_pet_h: null, row_portions_h: {}, requested_h: 0, actual_deducted_h: 0, row_deductions_h: {}, old_stock_h: null, new_stock_h: null, capped: false };
        if (INV_KINDS.includes(p.kind) && await isInvCatEnabled(t, p.kind)) {
          const fRow = await fetchInvFood(t, p.fid);
          if (fRow) {
            const globalDefH = await getGlobalDefH(t, fRow.kind);
            const [effDefH] = resolveDefH(fRow.default_amount_h, fRow.man_default_amount_h, globalDefH);
            const rowPortionsH = resolveCatPortionsH(catNames, { defaultH: effDefH, portionPerPet: p.portion_per_pet, catPortions: p.cat_portions });
            const weights = catNames.map((n) => rowPortionsH[n]);
            const requestedH = weights.reduce((a, x) => a + x, 0);
            const oldStockH = Math.max(0, Number(fRow.stock_h) || 0);
            const newStockH = Math.max(0, oldStockH - requestedH);
            const actualDedH = oldStockH - newStockH;
            const dedList = distributeWeightedH(actualDedH, weights);
            const rowDeds = {};
            catNames.forEach((n, i) => { rowDeds[n] = dedList[i]; });
            const uniq = new Set(weights);
            const uniformH = uniq.size === 1 ? weights[0] : null;
            await t.run('UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?', [newStockH, nowLocalSec(), p.fid]);
            await logInvMovement(t, {
              food_id: p.fid, manufacturer_name: fRow.manufacturer_name, food_name: fRow.name, kind: fRow.kind,
              movement_type: 'feeding', delta_requested_h: -requestedH, delta_actual_h: -actualDedH,
              stock_before_h: oldStockH, stock_after_h: newStockH, feeding_batch_id: batch,
              note: formatFeedNote(catNames, rowPortionsH),
            });
            if (shouldNotifyLowStock(oldStockH, newStockH, fRow.min_stock_h, true)) {
              events.push({
                food_id: p.fid, item_name: fRow.manufacturer_name ? `${fRow.manufacturer_name} – ${fRow.name}` : fRow.name,
                kind: fRow.kind, old_stock_h: oldStockH, new_stock_h: newStockH, min_stock_h: Number(fRow.min_stock_h),
              });
            }
            invInfo = {
              tracked: true, portion_per_pet_h: uniformH, row_portions_h: rowPortionsH, requested_h: requestedH, actual_deducted_h: actualDedH,
              row_deductions_h: rowDeds, old_stock_h: oldStockH, new_stock_h: newStockH,
              capped: actualDedH < requestedH,
            };
          }
        }
        return writeFeedings(t, batch, p, p.ratings, LOCAL_USER, invInfo);
      });
      const alerts = await buildInvAlerts(db, events);
      const res = { status: 'ok', batch_id: batch, created: ids };
      if (invInfo && invInfo.tracked) res.inventory = formatFeedInv(invInfo, alerts);
      return res;
    });

    add('PUT', /^\/api\/feedings\/batch\/([^/]+)$/, async ({ json, match }) => {
      const batch = decodeURIComponent(match[1]), p = feedBody(json);
      const catNames = Object.keys(p.ratings);
      if (!catNames.length) throw new HttpError(400, 'Mindestens ein Tier auswählen');
      let events = [], invInfo = null;
      await db.tx(async (t) => {
        const man = await t.get('SELECT name FROM manufacturers WHERE id = ?', [p.mid]);
        const food = await t.get('SELECT name FROM foods WHERE id = ?', [p.fid]);
        if (!man || !food) throw new HttpError(400, 'Hersteller oder Sorte ungültig');
        const top = await maxScore(t);
        if (Object.values(p.ratings).some((r) => r < 1 || r > top)) throw new HttpError(400, `Bewertung muss zwischen 1 und ${top} liegen`);
        const old = await t.all('SELECT id, cat_name, food_id, kind, portion_per_pet_h, inventory_deducted_h, inventory_tracked, created_by, created_by_name FROM feedings WHERE batch_id = ? ORDER BY id', [batch]);
        const existing = {};
        old.forEach((r) => { existing[r.cat_name] = r.id; });
        const ts = p.ts || nowLocal();

        const oldTracked = old.some((r) => Number(r.inventory_tracked || 0) !== 0);
        const oldActualH = old.reduce((a, r) => a + Math.max(0, Number(r.inventory_deducted_h || 0)), 0);
        const oldFoodId = old.length ? old[0].food_id : null;
        const oldPerCat = {};
        old.forEach((r) => { if (r.portion_per_pet_h !== null && Number(r.portion_per_pet_h) > 0) oldPerCat[r.cat_name] = Number(r.portion_per_pet_h); });

        const preTx = new Map();
        for (const fid of new Set([oldFoodId, p.fid].filter((x) => x != null))) {
          const r = await fetchInvFood(t, fid);
          if (r) preTx.set(fid, { stock_h: Math.max(0, Number(r.stock_h) || 0) });
        }

        if (oldTracked && oldActualH > 0 && oldFoodId != null && preTx.has(oldFoodId)) {
          const oldF = await fetchInvFood(t, oldFoodId);
          if (oldF) {
            const beforeH = Math.max(0, Number(oldF.stock_h) || 0), afterH = beforeH + oldActualH;
            await t.run('UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?', [afterH, nowLocalSec(), oldFoodId]);
            await logInvMovement(t, {
              food_id: oldFoodId, manufacturer_name: oldF.manufacturer_name, food_name: oldF.name, kind: oldF.kind,
              movement_type: 'feeding_revert', delta_requested_h: oldActualH, delta_actual_h: oldActualH,
              stock_before_h: beforeH, stock_after_h: afterH, feeding_batch_id: batch, note: 'Bearbeitung (Rückbuchung)',
            });
          }
        }

        const catEnabled = INV_KINDS.includes(p.kind) && await isInvCatEnabled(t, p.kind);
        const hasExplicit = p.portion_per_pet !== null || p.cat_portions !== null;
        const shouldTrackNew = catEnabled && (oldTracked || hasExplicit);
        invInfo = { tracked: false, portion_per_pet_h: null, row_portions_h: {}, requested_h: 0, actual_deducted_h: 0, row_deductions_h: {}, old_stock_h: null, new_stock_h: null, capped: false };

        if (shouldTrackNew) {
          const newF = await fetchInvFood(t, p.fid);
          if (newF) {
            const globalDefH = await getGlobalDefH(t, newF.kind);
            const [effDefH] = resolveDefH(newF.default_amount_h, newF.man_default_amount_h, globalDefH);
            const rowPortionsH = resolveCatPortionsH(catNames, {
              defaultH: effDefH, portionPerPet: p.portion_per_pet, catPortions: p.cat_portions,
              fallbackPerCat: oldFoodId === p.fid ? oldPerCat : null,
            });
            const weights = catNames.map((n) => rowPortionsH[n]);
            const requestedH = weights.reduce((a, x) => a + x, 0);
            const beforeH = Math.max(0, Number(newF.stock_h) || 0);
            const afterH = Math.max(0, beforeH - requestedH);
            const actualDedH = beforeH - afterH;
            const dedList = distributeWeightedH(actualDedH, weights);
            const rowDeds = {};
            catNames.forEach((n, i) => { rowDeds[n] = dedList[i]; });
            const uniq = new Set(weights);
            const uniformH = uniq.size === 1 ? weights[0] : null;
            await t.run('UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?', [afterH, nowLocalSec(), p.fid]);
            await logInvMovement(t, {
              food_id: p.fid, manufacturer_name: newF.manufacturer_name, food_name: newF.name, kind: newF.kind,
              movement_type: 'feeding', delta_requested_h: -requestedH, delta_actual_h: -actualDedH,
              stock_before_h: beforeH, stock_after_h: afterH, feeding_batch_id: batch,
              note: formatFeedNote(catNames, rowPortionsH, 'Bearbeitung: '),
            });
            invInfo = {
              tracked: true, portion_per_pet_h: uniformH, row_portions_h: rowPortionsH, requested_h: requestedH, actual_deducted_h: actualDedH,
              row_deductions_h: rowDeds, old_stock_h: beforeH, new_stock_h: afterH,
              capped: actualDedH < requestedH,
            };
          }
        }

        for (const [fid, before] of preTx.entries()) {
          const cur = await fetchInvFood(t, fid);
          if (!cur) continue;
          const postH = Math.max(0, Number(cur.stock_h) || 0);
          if (postH < before.stock_h) {
            const en = await isInvCatEnabled(t, cur.kind);
            if (shouldNotifyLowStock(before.stock_h, postH, cur.min_stock_h, en)) {
              events.push({
                food_id: fid, item_name: cur.manufacturer_name ? `${cur.manufacturer_name} – ${cur.name}` : cur.name,
                kind: cur.kind, old_stock_h: before.stock_h, new_stock_h: postH, min_stock_h: Number(cur.min_stock_h),
              });
            }
          }
        }

        const tracked = invInfo.tracked ? 1 : 0;
        const rowPortions = (tracked && invInfo.row_portions_h) || {};
        const rowDeds = (tracked && invInfo.row_deductions_h) || {};
        for (const [cat, rating] of Object.entries(p.ratings)) {
          if (cat in existing) {
            const portionH = tracked && rowPortions[cat] != null ? rowPortions[cat] : null;
            const reqPerRowH = tracked && portionH != null ? portionH : 0;
            const dedH = tracked && rowDeds[cat] != null ? rowDeds[cat] : 0;
            await t.run('UPDATE feedings SET manufacturer_id = ?, food_id = ?, manufacturer_name = ?, food_name = ?, rating = ?, ' +
              'notes = ?, timestamp = ?, kind = ?, portion_per_pet_h = ?, inventory_requested_h = ?, inventory_deducted_h = ?, inventory_tracked = ? WHERE id = ?',
              [p.mid, p.fid, man.name, food.name, rating, p.notes, ts, p.kind, portionH, reqPerRowH, dedH, tracked, existing[cat]]);
          }
        }
        for (const [cat, rid] of Object.entries(existing)) {
          if (!(cat in p.ratings)) await t.run('DELETE FROM feedings WHERE id = ?', [rid]);
        }
        const added = {};
        for (const [cat, r] of Object.entries(p.ratings)) if (!(cat in existing)) added[cat] = r;
        if (Object.keys(added).length) {
          const creator = old.length ? { id: old[0].created_by, username: old[0].created_by_name } : LOCAL_USER;
          await writeFeedings(t, batch, { ...p, ts }, added, creator, invInfo);
        }
      });
      const alerts = await buildInvAlerts(db, events);
      const res = { status: 'ok' };
      if (invInfo && invInfo.tracked) res.inventory = formatFeedInv(invInfo, alerts);
      return res;
    });

    add('DELETE', /^\/api\/feedings\/batch\/([^/]+)$/, async ({ match }) => {
      const batch = decodeURIComponent(match[1]);
      await db.tx(async (t) => {
        const old = await t.all('SELECT id, food_id, inventory_deducted_h, inventory_tracked FROM feedings WHERE batch_id = ? ORDER BY id', [batch]);
        const oldTracked = old.some((r) => Number(r.inventory_tracked || 0) !== 0);
        const oldActualH = old.reduce((a, r) => a + Math.max(0, Number(r.inventory_deducted_h || 0)), 0);
        const oldFoodId = old.length ? old[0].food_id : null;
        if (oldTracked && oldActualH > 0 && oldFoodId != null) {
          const fRow = await fetchInvFood(t, oldFoodId);
          if (fRow) {
            const beforeH = Math.max(0, Number(fRow.stock_h) || 0), afterH = beforeH + oldActualH;
            await t.run('UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?', [afterH, nowLocalSec(), oldFoodId]);
            await logInvMovement(t, {
              food_id: oldFoodId, manufacturer_name: fRow.manufacturer_name, food_name: fRow.name, kind: fRow.kind,
              movement_type: 'feeding_revert', delta_requested_h: oldActualH, delta_actual_h: oldActualH,
              stock_before_h: beforeH, stock_after_h: afterH, feeding_batch_id: batch, note: 'Fütterung gelöscht',
            });
          }
        }
        await t.run('DELETE FROM feedings WHERE batch_id = ?', [batch]);
      });
      return { status: 'deleted' };
    });

    /* ----- Bestandsverwaltung (Inventar, Einkaufsliste, Einkauf verbuchen) ----- */
    add('GET', /^\/api\/settings$/, async () => {
      const rows = await db.all('SELECT key, value FROM settings');
      const out = {};
      rows.forEach((r) => { out[r.key] = r.value; });
      return out;
    });

    add('PUT', /^\/api\/settings$/, async ({ json }) => {
      const j = body(json);
      const allowed = ['language', 'rating_3', 'rating_2', 'rating_1', 'setup_completed', 'inventory_enabled_food', 'inventory_enabled_snacks'];
      await db.tx(async (t) => {
        for (const k of allowed) {
          if (j[k] !== undefined && j[k] !== null) {
            const val = (k === 'inventory_enabled_food' || k === 'inventory_enabled_snacks')
              ? (parseBoolSetting(j[k]) ? '1' : '0')
              : String(j[k]).trim();
            await t.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [k, val]);
          }
        }
      });
      const rows = await db.all('SELECT key, value FROM settings');
      const out = {};
      rows.forEach((r) => { out[r.key] = r.value; });
      return out;
    });

    add('GET', /^\/api\/inventory\/settings$/, () => R.inventorySettings(db));

    add('PUT', /^\/api\/inventory\/settings$/, async ({ json }) => {
      const j = body(json);
      await db.tx(async (t) => {
        if ('inventory_enabled_food' in j && j.inventory_enabled_food !== null) {
          await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_enabled_food', ?)", [parseBoolSetting(j.inventory_enabled_food) ? '1' : '0']);
        }
        if ('inventory_enabled_snacks' in j && j.inventory_enabled_snacks !== null) {
          await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_enabled_snacks', ?)", [parseBoolSetting(j.inventory_enabled_snacks) ? '1' : '0']);
        }
        if ('default_amount_per_pet' in j) {
          if (j.default_amount_per_pet === null) throw new HttpError(400, 'Globale Standardmenge muss größer als 0 sein');
          const h = parseDecH(j.default_amount_per_pet, { allowZero: false, fieldName: 'Globale Standardmenge' });
          await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_h', ?)", [String(h)]);
          if (!('default_amount_food' in j)) await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_food_h', ?)", [String(h)]);
          if (!('default_amount_snacks' in j)) await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_snacks_h', ?)", [String(h)]);
        }
        if ('default_amount_food' in j) {
          if (j.default_amount_food === null) throw new HttpError(400, 'Globale Standardmenge (Futter) muss größer als 0 sein');
          const h = parseDecH(j.default_amount_food, { allowZero: false, fieldName: 'Globale Standardmenge (Futter)' });
          await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_food_h', ?)", [String(h)]);
          await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_h', ?)", [String(h)]);
        }
        if ('default_amount_snacks' in j) {
          if (j.default_amount_snacks === null) throw new HttpError(400, 'Globale Standardmenge (Snacks) muss größer als 0 sein');
          const h = parseDecH(j.default_amount_snacks, { allowZero: false, fieldName: 'Globale Standardmenge (Snacks)' });
          await t.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('inventory_default_amount_snacks_h', ?)", [String(h)]);
        }
      });
      return R.inventorySettings(db);
    });

    add('GET', /^\/api\/inventory$/, async ({ query }) => {
      const { settings, items } = await R.inventoryList(db, {
        kind: query.kind || null, status: query.status || null, includeInactive: query.include_inactive === 'true',
      });
      const manufacturers = await R.inventoryManufacturers(db, {
        kind: query.kind || null, includeInactive: query.include_inactive === 'true',
      });
      const { items: sl } = await R.shoppingList(db);
      const emptyCount = sl.filter((x) => x.current_stock <= 0).length;
      return {
        settings,
        manufacturers,
        items,
        summary: { total: items.length, shopping_count: sl.length, empty_count: emptyCount, low_count: sl.length - emptyCount },
      };
    });

    add('GET', /^\/api\/inventory\/shopping-list$/, async () => (await R.shoppingList(db)).items);

    add('GET', /^\/api\/inventory\/alerts\/summary$/, async () => {
      const { settings, items: sl } = await R.shoppingList(db);
      const emptyCount = sl.filter((x) => x.current_stock <= 0).length;
      return { active: sl.length > 0, total_count: sl.length, empty_count: emptyCount, low_count: sl.length - emptyCount, items: sl, settings };
    });

    const patchInvMan = async ({ json, match }) => {
      const mid = +match[1], j = body(json);
      return db.tx(async (t) => {
        const row = await t.get("SELECT id, name, COALESCE(kind, 'food') AS kind, default_amount_h FROM manufacturers WHERE id = ?", [mid]);
        if (!row) throw new HttpError(404, 'Hersteller nicht gefunden');
        if (!INV_KINDS.includes(row.kind)) throw new HttpError(400, 'Bestandsverwaltung gilt nur für Futter und Snacks');
        if ('default_amount_per_pet' in j) {
          const valH = j.default_amount_per_pet === null ? null : parseDecH(j.default_amount_per_pet, { allowZero: false, fieldName: 'Standardmenge' });
          await t.run('UPDATE manufacturers SET default_amount_h = ? WHERE id = ?', [valH, mid]);
        }
        const upd = await t.get("SELECT id, name, COALESCE(kind, 'food') AS kind, default_amount_h FROM manufacturers WHERE id = ?", [mid]);
        return { status: 'ok', manufacturer: serializeInvMan(upd, await getGlobalDefsH(t)) };
      });
    };
    add('PATCH', /^\/api\/inventory\/manufacturers\/(\d+)$/, patchInvMan);
    add('PUT', /^\/api\/inventory\/manufacturers\/(\d+)$/, patchInvMan);

    const patchInvItem = async ({ json, match }) => {
      const fid = +match[1], j = body(json);
      if ('target_stock' in j && 'delta' in j && j.target_stock !== null && j.delta !== null) {
        throw new HttpError(400, 'Bitte entweder Zielbestand oder Korrektur-Delta angeben, nicht beides');
      }
      let events = [], capped = false, item = null;
      await db.tx(async (t) => {
        const food = await fetchInvFood(t, fid);
        if (!food) throw new HttpError(404, 'Artikel nicht gefunden');
        if (!INV_KINDS.includes(food.kind)) throw new HttpError(400, 'Bestandsverwaltung gilt nur für Futter und Snacks');
        const upd = {};
        let newMinH = food.min_stock_h === undefined ? null : food.min_stock_h;
        if ('min_stock' in j) {
          newMinH = j.min_stock === null ? null : parseDecH(j.min_stock, { allowZero: true, fieldName: 'Mindestbestand' });
          upd.min_stock_h = newMinH;
        }
        if ('default_amount_per_pet' in j) {
          upd.default_amount_h = j.default_amount_per_pet === null ? null : parseDecH(j.default_amount_per_pet, { allowZero: false, fieldName: 'Standardmenge' });
        }
        const oldStockH = Math.max(0, Number(food.stock_h) || 0);
        let newStockH = oldStockH, adjusted = false, deltaReqH = 0;
        if ('target_stock' in j && j.target_stock !== null) {
          newStockH = parseDecH(j.target_stock, { allowZero: true, fieldName: 'Zielbestand' });
          deltaReqH = newStockH - oldStockH;
          adjusted = true;
        } else if ('delta' in j && j.delta !== null) {
          deltaReqH = parseDecH(j.delta, { signed: true, fieldName: 'Korrektur' });
          const rawAfter = oldStockH + deltaReqH;
          newStockH = Math.max(0, rawAfter);
          capped = rawAfter < 0;
          adjusted = true;
        }
        if (adjusted) {
          upd.stock_h = newStockH;
          upd.inventory_updated_at = nowLocalSec();
        } else if (Object.keys(upd).length) {
          upd.inventory_updated_at = nowLocalSec();
        }
        const cols = Object.keys(upd);
        if (cols.length) {
          await t.run(`UPDATE foods SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE id = ?`, [...Object.values(upd), fid]);
        }
        if (adjusted) {
          await logInvMovement(t, {
            food_id: fid, manufacturer_name: food.manufacturer_name, food_name: food.name, kind: food.kind,
            movement_type: 'manual_adjustment', delta_requested_h: deltaReqH, delta_actual_h: newStockH - oldStockH,
            stock_before_h: oldStockH, stock_after_h: newStockH, note: String(j.note || '').trim() || 'Manuelle Korrektur',
          });
          if (newStockH < oldStockH) {
            const en = await isInvCatEnabled(t, food.kind);
            if (shouldNotifyLowStock(oldStockH, newStockH, newMinH, en)) {
              events.push({
                food_id: fid, item_name: food.manufacturer_name ? `${food.manufacturer_name} – ${food.name}` : food.name,
                kind: food.kind, old_stock_h: oldStockH, new_stock_h: newStockH, min_stock_h: Number(newMinH),
              });
            }
          }
        }
        const st = await R.inventorySettings(t);
        item = serializeInvItem(await fetchInvFood(t, fid), st, await getGlobalDefsH(t));
      });
      const alerts = await buildInvAlerts(db, events);
      return { status: 'ok', item, capped, alert: alerts[0] || null };
    };
    add('PATCH', /^\/api\/inventory\/(\d+)$/, patchInvItem);
    add('PUT', /^\/api\/inventory\/(\d+)$/, patchInvItem);

    add('POST', /^\/api\/inventory\/purchases$/, async ({ json }) => {
      const j = body(json);
      if (!Array.isArray(j.items) || !j.items.length) throw new HttpError(400, 'Mindestens einen Artikel für den Einkauf angeben');
      const merged = new Map(), order = [];
      for (const line of j.items) {
        const l = body(line);
        const rawId = l.food_id !== undefined && l.food_id !== null ? l.food_id : l.item_id;
        if (!isInt(rawId) || parseInt(rawId, 10) <= 0) throw new HttpError(400, 'Ungültige Artikel-ID');
        const fid = parseInt(rawId, 10);
        const qtyH = parseDecH(l.quantity, { allowZero: false, fieldName: 'Einkaufsmenge' });
        if (!merged.has(fid)) { merged.set(fid, 0); order.push(fid); }
        merged.set(fid, merged.get(fid) + qtyH);
      }
      const note = String(j.note || '').trim() || 'Einkauf';
      return db.tx(async (t) => {
        const st = await R.inventorySettings(t), globalDefs = await getGlobalDefsH(t), foods = new Map(), now = nowLocalSec();
        for (const fid of order) {
          const row = await fetchInvFood(t, fid);
          if (!row) throw new HttpError(404, `Artikel ${fid} nicht gefunden`);
          if (!INV_KINDS.includes(row.kind)) throw new HttpError(400, 'Einkauf ist nur für Futter und Snacks möglich');
          if (!(await isInvCatEnabled(t, row.kind))) {
            throw new HttpError(400, `Bestandsverwaltung für ${row.kind === 'food' ? 'Futter' : 'Snacks'} ist deaktiviert`);
          }
          foods.set(fid, row);
        }
        const updated = [];
        for (const fid of order) {
          const row = foods.get(fid), qtyH = merged.get(fid);
          const beforeH = Math.max(0, Number(row.stock_h) || 0), afterH = beforeH + qtyH;
          await t.run('UPDATE foods SET stock_h = ?, inventory_updated_at = ? WHERE id = ?', [afterH, now, fid]);
          await logInvMovement(t, {
            food_id: fid, manufacturer_name: row.manufacturer_name, food_name: row.name, kind: row.kind,
            movement_type: 'purchase', delta_requested_h: qtyH, delta_actual_h: qtyH,
            stock_before_h: beforeH, stock_after_h: afterH, note,
          });
          updated.push(serializeInvItem(await fetchInvFood(t, fid), st, globalDefs));
        }
        return { status: 'ok', count: updated.length, updated };
      });
    });

    add('GET', /^\/api\/inventory\/(\d+)\/movements$/, async ({ query, match }) => {
      const fid = +match[1], lim = Math.max(1, Math.min(num(query.limit, 50), 500));
      const rows = await db.all(
        'SELECT id, food_id, manufacturer_name, food_name, kind, movement_type, delta_requested_h, delta_actual_h, ' +
        'stock_before_h, stock_after_h, feeding_batch_id, note, created_at, created_by_name ' +
        'FROM inventory_movements WHERE food_id = ? ORDER BY created_at DESC, id DESC LIMIT ?',
        [fid, lim]
      );
      return rows.map((r) => ({
        id: r.id, food_id: r.food_id, manufacturer_name: r.manufacturer_name, food_name: r.food_name,
        kind: r.kind, movement_type: r.movement_type, delta_requested: fromH(r.delta_requested_h),
        delta_actual: fromH(r.delta_actual_h), stock_before: fromH(r.stock_before_h),
        stock_after: fromH(r.stock_after_h), feeding_batch_id: r.feeding_batch_id, note: r.note || '',
        created_at: r.created_at, created_by_name: r.created_by_name || '',
      }));
    });

    /* ----- Spucken ----- */
    const vomitKeys = async (q) => (await q.all('SELECT key FROM vomit_types WHERE hidden = 0')).map((r) => r.key);

    add('POST', /^\/api\/vomits$/, async ({ form }) => {
      const f = formOf(form), cat = fstr(f, 'cat_name');
      if (cat === undefined) throw bad422();
      const vt = fstr(f, 'vomit_type') || 'food', ts = fstr(f, 'timestamp') || nowLocal(), notes = fstr(f, 'notes') || '';
      const type = (await vomitKeys(db)).includes(vt) ? vt : 'food';
      const vol = cleanVomitEnum(fstr(f, 'volume'), VOMIT_VOLUMES, 'volume');
      const cons = cleanVomitEnum(fstr(f, 'consistency'), VOMIT_CONSISTENCIES, 'consistency');
      const fHair = parseVomitFlag(fstr(f, 'has_hair'));
      const fFood = parseVomitFlag(fstr(f, 'has_food_pieces'));
      const fBlood = parseVomitFlag(fstr(f, 'has_blood'));
      const fForeign = parseVomitFlag(fstr(f, 'has_foreign_body'));
      const up = fileList(f.image)[0];
      let img = null;
      if (up) {
        const bytes = await bytesOf(up);
        if (bytes.length > MAX_FINDING) throw new HttpError(413, 'Foto zu groß (max. 12 MB)');
        const ext = extFromBytes(bytes);
        if (!ext) throw new HttpError(400, 'Nur Fotos im Format JPG, PNG, WebP oder GIF erlaubt');
        img = await putFile('vomit_' + stamp() + ext, bytes);
      }
      try {
        const r = await db.run(
          'INSERT INTO vomits (cat_name, vomit_type, timestamp, notes, image_path, volume, consistency, ' +
          'has_hair, has_food_pieces, has_blood, has_foreign_body, created_by, created_by_name) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
          [cat, type, ts, notes, img, vol, cons, fHair, fFood, fBlood, fForeign, LOCAL_USER.id, LOCAL_USER.username]
        );
        return { status: 'ok', id: r.lastId };
      } catch (e) { await dropFiles([img]); throw e; }
    });

    add('PUT', /^\/api\/vomits\/(\d+)$/, async ({ form, match }) => {
      const id = +match[1], f = formOf(form), cat = fstr(f, 'cat_name');
      if (cat === undefined) throw bad422();
      const hasVol = fstr(f, 'volume') !== undefined, hasCons = fstr(f, 'consistency') !== undefined;
      const vol = hasVol ? cleanVomitEnum(fstr(f, 'volume'), VOMIT_VOLUMES, 'volume') : null;
      const cons = hasCons ? cleanVomitEnum(fstr(f, 'consistency'), VOMIT_CONSISTENCIES, 'consistency') : null;
      const up = fileList(f.image)[0];
      let removeOld = null, added = null;
      try {
        const out = await db.tx(async (t) => {
          const row = await t.get('SELECT * FROM vomits WHERE id = ?', [id]);
          if (!row) throw new HttpError(404, 'Eintrag nicht gefunden');
          const vt = fstr(f, 'vomit_type') || 'food';
          const type = ((await vomitKeys(t)).includes(vt) || vt === row.vomit_type) ? vt : 'food';
          const nVol = hasVol ? vol : row.volume;
          const nCons = hasCons ? cons : row.consistency;
          const fHair = fstr(f, 'has_hair') !== undefined ? parseVomitFlag(fstr(f, 'has_hair')) : (row.has_hair ? 1 : 0);
          const fFood = fstr(f, 'has_food_pieces') !== undefined ? parseVomitFlag(fstr(f, 'has_food_pieces')) : (row.has_food_pieces ? 1 : 0);
          const fBlood = fstr(f, 'has_blood') !== undefined ? parseVomitFlag(fstr(f, 'has_blood')) : (row.has_blood ? 1 : 0);
          const fForeign = fstr(f, 'has_foreign_body') !== undefined ? parseVomitFlag(fstr(f, 'has_foreign_body')) : (row.has_foreign_body ? 1 : 0);
          let img = row.image_path;
          if (up) {   // neues Foto ersetzt das alte
            const bytes = await bytesOf(up);
            if (bytes.length > MAX_FINDING) throw new HttpError(413, 'Foto zu groß (max. 12 MB)');
            const ext = extFromBytes(bytes);
            if (!ext) throw new HttpError(400, 'Nur Fotos im Format JPG, PNG, WebP oder GIF erlaubt');
            img = added = await putFile('vomit_' + stamp() + ext, bytes);
            removeOld = row.image_path;
          } else if (fstr(f, 'remove_image') === '1') { removeOld = row.image_path; img = null; }
          await t.run(
            'UPDATE vomits SET cat_name = ?, vomit_type = ?, timestamp = ?, notes = ?, image_path = ?, ' +
            'volume = ?, consistency = ?, has_hair = ?, has_food_pieces = ?, has_blood = ?, has_foreign_body = ? WHERE id = ?',
            [cat, type, fstr(f, 'timestamp') || row.timestamp, fstr(f, 'notes') || '', img,
             nVol, nCons, fHair, fFood, fBlood, fForeign, id]
          );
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

    /* ----- Kontext-Ereignisse ----- */
    const cleanEvTs = (raw) => {
      const s = cut((raw == null ? '' : String(raw)).trim(), 16) || nowLocal();
      const normalized = s.length === 10 ? s + 'T12:00' : s;
      return { ts: cleanTs(normalized, 'Zeitpunkt'), dateOnly: s.length === 10 };
    };
    const cleanDuration = (raw) => {
      if (raw === null || raw === undefined || raw === '') return null;
      const n = parseInt(raw, 10);
      if (!Number.isFinite(n) || n < 5 || n > 1440) throw new HttpError(400, 'Dauer muss zwischen 5 und 1440 Minuten liegen');
      return n;
    };
    add('GET', /^\/api\/events$/, ({ query }) => R.contextEvents(db, num(query.limit, 2000)));
    add('POST', /^\/api\/events$/, async ({ body }) => {
      if (!body || typeof body !== 'object') throw bad422();
      const et = String(body.event_type || '').trim().toLowerCase();
      if (!EVENT_TYPES.includes(et)) throw new HttpError(400, 'Ungültiger Ereignistyp');
      const title = String(body.title || '').trim();
      if (!title) throw new HttpError(400, 'Titel darf nicht leer sein');
      const aid = body.animal_id == null || body.animal_id === '' ? null : parseInt(body.animal_id, 10);
      if (aid != null) {
        if (!Number.isFinite(aid) || !(await db.get('SELECT 1 FROM cats WHERE id = ?', [aid]))) {
          throw new HttpError(400, 'Tier nicht gefunden');
        }
      }
      const { ts, dateOnly } = cleanEvTs(body.timestamp || nowLocal());
      const createdAt = nowLocal();
      const isAllDay = body.is_all_day != null ? (body.is_all_day ? 1 : 0) : (dateOnly ? 1 : 0);
      const syncToCal = body.sync_to_calendar != null ? (body.sync_to_calendar ? 1 : 0) : (et === 'vet_visit' ? 1 : 0);
      const duration = isAllDay ? null : cleanDuration(body.duration_minutes);
      const r = await db.run(
        'INSERT INTO context_events (animal_id, event_type, title, notes, timestamp, created_at, is_all_day, sync_to_calendar, duration_minutes, created_by, created_by_name) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
        [aid, et, title.slice(0, 120), String(body.notes || '').trim().slice(0, 1000), ts, createdAt, isAllDay, syncToCal, duration, LOCAL_USER.id, LOCAL_USER.username]
      );
      return { id: r.lastId, status: 'ok' };
    });
    add('PUT', /^\/api\/events\/(\d+)$/, async ({ body, match }) => {
      const id = +match[1];
      if (!body || typeof body !== 'object') throw bad422();
      const row = await db.get('SELECT * FROM context_events WHERE id = ?', [id]);
      if (!row) throw new HttpError(404, 'Ereignis nicht gefunden');
      const upd = {};
      if ('animal_id' in body) {
        const aid = body.animal_id == null || body.animal_id === '' ? null : parseInt(body.animal_id, 10);
        if (aid != null && !(await db.get('SELECT 1 FROM cats WHERE id = ?', [aid]))) throw new HttpError(400, 'Tier nicht gefunden');
        upd.animal_id = aid;
      }
      if ('event_type' in body) {
        const et = String(body.event_type || '').trim().toLowerCase();
        if (!EVENT_TYPES.includes(et)) throw new HttpError(400, 'Ungültiger Ereignistyp');
        upd.event_type = et;
      }
      if ('title' in body) {
        const t = String(body.title || '').trim();
        if (!t) throw new HttpError(400, 'Titel darf nicht leer sein');
        upd.title = t.slice(0, 120);
      }
      if ('notes' in body) upd.notes = String(body.notes || '').trim().slice(0, 1000);
      if ('timestamp' in body) {
        const { ts, dateOnly } = cleanEvTs(body.timestamp);
        upd.timestamp = ts;
        if (dateOnly && !('is_all_day' in body)) upd.is_all_day = 1;
      }
      if ('is_all_day' in body) {
        upd.is_all_day = body.is_all_day ? 1 : 0;
        if (upd.is_all_day) upd.duration_minutes = null;
      }
      if ('sync_to_calendar' in body) upd.sync_to_calendar = body.sync_to_calendar ? 1 : 0;
      if ('duration_minutes' in body) {
        const effAllDay = 'is_all_day' in upd ? upd.is_all_day : (row.is_all_day ? 1 : 0);
        upd.duration_minutes = effAllDay ? null : cleanDuration(body.duration_minutes);
      }
      const ks = Object.keys(upd);
      if (ks.length) await db.run(`UPDATE context_events SET ${ks.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...ks.map((k) => upd[k]), id]);
      return { status: 'ok' };
    });
    add('DELETE', /^\/api\/events\/(\d+)$/, async ({ match }) => {
      const r = await db.run('DELETE FROM context_events WHERE id = ?', [+match[1]]);
      if (!r.changes) throw new HttpError(404, 'Ereignis nicht gefunden');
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
      const r = await db.run('INSERT INTO vet_clinics (name, address, phone, email, is_emergency) VALUES (?, ?, ?, ?, ?)', [d.name, d.address, d.phone, d.email, d.is_emergency]);
      return { id: r.lastId, ...d };
    });

    add('PUT', /^\/api\/vets\/(\d+)$/, async ({ json, match }) => {
      const d = vetClean(json), id = +match[1];
      return db.tx(async (t) => {
        if (!(await t.get('SELECT 1 AS x FROM vet_clinics WHERE id = ?', [id]))) throw new HttpError(404, 'Praxis nicht gefunden');
        await t.run('UPDATE vet_clinics SET name = ?, address = ?, phone = ?, email = ?, is_emergency = ? WHERE id = ?', [d.name, d.address, d.phone, d.email, d.is_emergency, id]);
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

    /* ----- Naehrwerte, Barcode, Preis & Rezeptur-Historie ----- */
    const cleanOptNum = (v, lo, hi, lbl) => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(String(v).replace(',', '.'));
      if (!Number.isFinite(n)) throw new HttpError(400, `${lbl} ungültig`);
      if (n < lo || n > hi) throw new HttpError(400, `${lbl} muss zwischen ${lo} und ${hi} liegen`);
      return Math.round(n * 1000) / 1000;
    };
    const readFoodDetail = async (fid) => {
      const row = await db.get(
        `SELECT f.id, f.manufacturer_id, m.name AS manufacturer_name, COALESCE(m.kind, 'food') AS kind,
                f.name, f.barcode, f.consistency, f.pack_size_g, f.kcal_per_100g,
                f.protein_pct, f.fat_pct, f.fiber_pct, f.ash_pct, f.moisture_pct, f.price_eur
         FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id WHERE f.id = ?`, [fid]);
      if (!row) throw new HttpError(404, 'Sorte nicht gefunden');
      const d = R.mapFoodDetail(row);
      d.recipes = await db.all('SELECT id, food_id, changed_date, note, created_at, created_by_name FROM food_recipes WHERE food_id = ? ORDER BY changed_date DESC, id DESC', [fid]);
      return d;
    };
    add('GET', /^\/api\/nutrition\/summary$/, async () => ({ food_details: await R.foodDetails(db), food_recipes: await R.foodRecipes(db) }));
    add('GET', /^\/api\/foods\/(\d+)\/details$/, async ({ match }) => readFoodDetail(+match[1]));
    add('PUT', /^\/api\/foods\/(\d+)\/details$/, async ({ json, match }) => {
      const fid = +match[1], j = body(json), upd = {};
      if ('barcode' in j) {
        const s = String(j.barcode || '').replace(/\s+/g, '');
        if (s && !/^[0-9A-Za-z-]{4,32}$/.test(s)) throw new HttpError(400, 'Barcode/EAN ungültig (4–32 Ziffern/Zeichen)');
        upd.barcode = s;
      }
      if ('consistency' in j) {
        const v = String(j.consistency || '').trim();
        if (!CONSISTENCIES.includes(v)) throw new HttpError(400, 'Konsistenz ungültig');
        upd.consistency = v;
      }
      if ('pack_size_g' in j) upd.pack_size_g = cleanOptNum(j.pack_size_g, 1, 50000, 'Packungsgröße (g)');
      if ('kcal_per_100g' in j) upd.kcal_per_100g = cleanOptNum(j.kcal_per_100g, 1, 1000, 'kcal/100g');
      for (const [k, l] of [['protein_pct', 'Rohprotein'], ['fat_pct', 'Rohfett'], ['fiber_pct', 'Rohfaser'], ['ash_pct', 'Rohasche'], ['moisture_pct', 'Feuchtigkeit']]) {
        if (k in j) upd[k] = cleanOptNum(j[k], 0, 100, l);
      }
      if ('price_eur' in j) upd.price_eur = cleanOptNum(j.price_eur, 0, 10000, 'Preis');
      if (!(await db.get('SELECT 1 AS x FROM foods WHERE id = ?', [fid]))) throw new HttpError(404, 'Sorte nicht gefunden');
      const cols = Object.keys(upd);
      if (cols.length) await db.run(`UPDATE foods SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE id = ?`, [...Object.values(upd), fid]);
      return readFoodDetail(fid);
    });
    add('POST', /^\/api\/foods\/(\d+)\/recipes$/, async ({ json, match }) => {
      const fid = +match[1], j = body(json);
      const day = String(j.changed_date || '').trim(), note = cut(String(j.note || '').trim(), 400);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !parseDay(day)) throw new HttpError(400, 'Datum ungültig (JJJJ-MM-TT)');
      if (!note) throw new HttpError(400, 'Beschreibung darf nicht leer sein');
      if (!(await db.get('SELECT 1 AS x FROM foods WHERE id = ?', [fid]))) throw new HttpError(404, 'Sorte nicht gefunden');
      const ts = new Date().toISOString().slice(0, 19);
      const r = await db.run('INSERT INTO food_recipes (food_id, changed_date, note, created_at, created_by_name) VALUES (?, ?, ?, ?, ?)', [fid, day, note, ts, 'lokal']);
      return { id: r.lastId, food_id: fid, changed_date: day, note, created_at: ts, created_by_name: 'lokal' };
    });
    add('DELETE', /^\/api\/foods\/recipes\/(\d+)$/, async ({ match }) => {
      await db.run('DELETE FROM food_recipes WHERE id = ?', [+match[1]]);
      return { status: 'deleted' };
    });
    add('GET', /^\/api\/foods\/by-barcode\/([^/]+)$/, async ({ match }) => {
      const code = decodeURIComponent(match[1]).replace(/\s+/g, '');
      const rows = await db.all(
        `SELECT f.id, f.manufacturer_id, m.name AS manufacturer_name, COALESCE(m.kind, 'food') AS kind,
                f.name, f.barcode, f.consistency, f.pack_size_g, f.kcal_per_100g,
                f.protein_pct, f.fat_pct, f.fiber_pct, f.ash_pct, f.moisture_pct, f.price_eur
         FROM foods f JOIN manufacturers m ON m.id = f.manufacturer_id WHERE f.barcode = ?`, [code]);
      return { barcode: code, matches: rows.map((r) => R.mapFoodDetail(r)) };
    });

    /* ----- Sitter-Profil (lokal fuer Offline-Notfallblatt & Sync) ----- */
    add('GET', /^\/api\/sitter\/overview$/, async () => ({ profile: await R.sitterProfile(db), passes: [] }));
    add('PUT', /^\/api\/sitter\/profile$/, async ({ json }) => {
      const j = body(json), lim = {
        owner_name: 120, owner_phone: 40, backup_name: 120, backup_phone: 40, backup_note: 240,
        emergency_clinic_name: 140, emergency_clinic_phone: 40, emergency_clinic_address: 300,
        loc_food: 240, loc_water: 240, loc_litter: 240, litter_interval: 120, loc_carrier: 240, loc_trash: 240, house_notes: 2000,
      };
      const upd = {};
      for (const [k, v] of Object.entries(j)) {
        if (k in lim) upd[k] = cut(String(v || '').trim(), lim[k]);
        else if (k === 'default_tasks' && Array.isArray(v)) upd[k] = JSON.stringify(v.slice(0, 20));
        else if (k === 'auto_delete_days') upd[k] = Math.max(0, Math.min(365, parseInt(v, 10) || 0));
        else if (k === 'sync_to_diary' || k === 'push_on_activity') upd[k] = v ? 1 : 0;
      }
      const cols = Object.keys(upd);
      if (cols.length) await db.run(`UPDATE sitter_profile SET ${cols.map((c) => c + ' = ?').join(', ')} WHERE id = 1`, Object.values(upd));
      return R.sitterProfile(db);
    });
    addFile(/^\/api\/export\/sitter-pass$/, async () => {
      const prof = await R.sitterProfile(db);
      const cats = await R.profiles(db);
      const vets = await R.vets(db);
      const escH = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const petsHtml = cats.map((c) => `<div style="border:1px solid #ddd;border-radius:8px;padding:8px;margin-bottom:6px"><b>${escH(c.name)}</b>${c.allergies || c.conditions ? `<div style="color:#a02a22">Notfall: ${escH([c.allergies, c.conditions].filter(Boolean).join(' · '))}</div>` : ''}${c.sitter_feeding ? `<div><b>Fütterung:</b> ${escH(c.sitter_feeding)}</div>` : ''}${c.permanent_meds || c.sitter_meds ? `<div><b>Medikation:</b> ${escH([c.permanent_meds, c.sitter_meds].filter(Boolean).join(' · '))}</div>` : ''}${c.sitter_notes ? `<div><b>Hinweise:</b> ${escH(c.sitter_notes)}</div>` : ''}</div>`).join('');
      const locs = [['Futter', prof.loc_food], ['Wasser', prof.loc_water], ['Katzenklo', [prof.loc_litter, prof.litter_interval].filter(Boolean).join(' · ')], ['Transportbox', prof.loc_carrier], ['Müll/Streu', prof.loc_trash], ['Hinweise', prof.house_notes]].filter((x) => x[1]).map(([k, v]) => `<div><b>${escH(k)}:</b> ${escH(v)}</div>`).join('');
      const vetsHtml = vets.map((v) => `<div><b>${escH(v.name)}${v.is_emergency ? ' (24h)' : ''}:</b> ${escH(v.phone)} ${escH(v.address)}</div>`).join('');
      const html = `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><title>Sitter-Notfallpass</title><style>@page{size:A4;margin:12mm}body{font:13px/1.4 system-ui,sans-serif;color:#222}h1{color:#c8563a;margin:0 0 8px}h2{font-size:14px;margin:12px 0 4px}</style></head><body><h1>Sitter-Notfallpass</h1><h2>Notfallkontakte</h2><div><b>Besitzer:</b> ${escH(prof.owner_name)} ${escH(prof.owner_phone)}</div><div><b>Ersatzkontakt:</b> ${escH(prof.backup_name)} ${escH(prof.backup_phone)} ${escH(prof.backup_note)}</div>${vetsHtml}<h2>Tiere</h2>${petsHtml}<h2>Haushalt &amp; Orte</h2>${locs}</body></html>`;
      return { bytes: enc(html), type: 'text/html; charset=utf-8' };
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
