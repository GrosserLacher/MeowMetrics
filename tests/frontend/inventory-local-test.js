// Lokale Bestandsverwaltungs-Tests (localapi.js + reminders.js + notify.js) ohne Server.
const { createDB } = require('../../app/static/local/db.js');
const LocalAPI = require('../../app/static/local/localapi.js');
const nodeDriver = require('./node-driver.js');

global.window = global;
global.localStorage = (() => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
})();
global.BACKEND = { bundled: true, local: true, cfg: {} };
global.LANG = 'de';
const scheduled = [];
global.Capacitor = {
  Plugins: {
    LocalNotifications: {
      createChannel: async () => {},
      checkPermissions: async () => ({ display: 'granted' }),
      requestPermissions: async () => ({ display: 'granted' }),
      getPending: async () => ({ notifications: scheduled }),
      schedule: async ({ notifications }) => { scheduled.push(...notifications); },
      cancel: async () => {},
      addListener: () => {},
    },
  },
};

require('../../app/static/local/schema.js');
require('../../app/static/local/report-assets.js');
require('../../app/static/local/reminders-assets.js');
require('../../app/static/local/reminders.js');
const Notify = require('../../app/static/local/notify.js');

let fails = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log(' FEHL ' + m); } else console.log('  OK  ' + m); };

(async () => {
  const db = createDB(nodeDriver());
  const api = LocalAPI.create(db, window.LOCAL_SCHEMA, null);
  await api.init();
  await Notify.setOn(true);

  for (const name of ['Luna', 'Milo', 'Simba', 'Nala']) {
    await api.request('POST', '/api/animals', { json: { name, species: 'cat' } });
  }
  const man = await api.request('POST', '/api/catalog/manufacturers', { json: { name: 'LokalFutter', kind: 'food' } });
  const f1 = await api.request('POST', '/api/foods', { json: { manufacturer_id: man.id, name: 'Wild' } });
  const manSn = await api.request('POST', '/api/catalog/manufacturers', { json: { name: 'LokalSnack', kind: 'snack' } });
  const sn1 = await api.request('POST', '/api/foods', { json: { manufacturer_id: manSn.id, name: 'Sticks' } });

  // Futter EIN, Snacks AUS
  await api.request('PUT', '/api/inventory/settings', { json: { inventory_enabled_food: true, inventory_enabled_snacks: false } });
  await api.request('PATCH', `/api/inventory/${f1.id}`, { json: { min_stock: 4, default_amount_per_pet: 0.75, target_stock: 5 } });
  await api.request('PATCH', `/api/inventory/${sn1.id}`, { json: { min_stock: 2, target_stock: 2 } });

  const invList = await api.request('GET', '/api/inventory', {});
  ok(invList.items.every((x) => x.kind === 'food'), 'Snacks bei deaktiviertem Toggle ausgeschlossen');

  // Gruppenfütterung 4 Tiere x 0,75 = 3 Stk. (5 -> 2): genau 1 Alert & Android-Benachrichtigung!
  scheduled.length = 0;
  const rGrp = await api.request('POST', '/api/feedings', {
    json: { cat_ratings: { Luna: 3, Milo: 3, Simba: 3, Nala: 3 }, manufacturer_id: man.id, food_id: f1.id, kind: 'food', timestamp: '2026-12-10T08:00' },
  });
  await new Promise((r) => setTimeout(r, 20));
  ok(rGrp.inventory.actual_deducted === 3 && rGrp.inventory.new_stock === 2, '4 Tiere × 0,75 = 3,0 Stk. Abzug (5 -> 2)');
  ok(rGrp.inventory.alerts.length === 1 && scheduled.length === 1, 'Gruppenfütterung feuert genau 1 lokale Benachrichtigung');
  ok(scheduled[0].body.includes('LokalFutter – Wild') && scheduled[0].body.includes('2'), 'Benachrichtigung enthält Artikelname und Bestand');

  // Gekappte Fütterung (Bestand 2, Bedarf 4 -> 0, actual_deducted = 2), danach 0 -> 0 ohne Alarm
  scheduled.length = 0;
  const rCap = await api.request('POST', '/api/feedings', {
    json: { cat_ratings: { Luna: 3, Milo: 3, Simba: 3, Nala: 3 }, manufacturer_id: man.id, food_id: f1.id, kind: 'food', portion_per_pet: 1, timestamp: '2026-12-10T12:00' },
  });
  await new Promise((r) => setTimeout(r, 20));
  ok(rCap.inventory.actual_deducted === 2 && rCap.inventory.new_stock === 0 && rCap.inventory.capped, 'Kappung auf 0 Stk. (actual_deducted = 2)');
  ok(scheduled.length === 1 && scheduled[0].body.includes('offiziell leer'), 'Alarm bei 2 -> 0 inkl. Leer-Hinweis');

  scheduled.length = 0;
  const rZero = await api.request('POST', '/api/feedings', {
    json: { cat_ratings: { Luna: 3 }, manufacturer_id: man.id, food_id: f1.id, kind: 'food', portion_per_pet: 1, timestamp: '2026-12-10T13:00' },
  });
  await new Promise((r) => setTimeout(r, 20));
  ok(rZero.inventory.actual_deducted === 0 && rZero.inventory.alert === null && scheduled.length === 0, '0 -> 0 löst keinen Spam-Alarm aus');

  // Löschen der gekappten Fütterung stellt exakt 2 (nicht 4!) wieder her
  await api.request('DELETE', `/api/feedings/batch/${rCap.batch_id}`, {});
  const afterDel = (await api.request('GET', '/api/inventory', {})).items.find((x) => x.food_id === f1.id);
  ok(afterDel.current_stock === 2, 'Löschen gekappter Fütterung bucht exakt 2 Stk. zurück');

  // Dezimal-Rundungssicherheit: 1,0 - 3 × 0,1 = exakt 0,7
  await api.request('PATCH', `/api/inventory/${f1.id}`, { json: { target_stock: 1 } });
  for (let i = 0; i < 3; i++) {
    await api.request('POST', '/api/feedings', {
      json: { cat_ratings: { Luna: 3 }, manufacturer_id: man.id, food_id: f1.id, kind: 'food', portion_per_pet: 0.1, timestamp: `2026-12-11T0${i + 1}:00` },
    });
  }
  const afterDec = (await api.request('GET', '/api/inventory', {})).items.find((x) => x.food_id === f1.id);
  ok(afterDec.current_stock === 0.7, 'Dreimal 0,1 abziehen ergibt exakt 0,7 ohne Rundungsartefakt');

  // Einkauf verbuchen erhöht Bestand ohne Benachrichtigung & leert Einkaufsliste
  scheduled.length = 0;
  await api.request('POST', '/api/inventory/purchases', { json: { items: [{ food_id: f1.id, quantity: 5.3 }] } });
  const afterBuy = (await api.request('GET', '/api/inventory', {})).items.find((x) => x.food_id === f1.id);
  const sl = await api.request('GET', '/api/inventory/shopping-list', {});
  ok(afterBuy.current_stock === 6 && scheduled.length === 0 && !sl.some((x) => x.food_id === f1.id), 'Einkauf (0,7 + 5,3 = 6,0) entfernt Artikel von Einkaufsliste ohne Alarm');

  // 3-Stufen-Vererbung inkl. getrennter globaler Standards (Futter 0,5 vs. Snacks 0,25)
  await api.request('PUT', '/api/inventory/settings', { json: { inventory_enabled_snacks: true, default_amount_food: 0.5, default_amount_snacks: 0.25 } });
  await api.request('PATCH', `/api/inventory/${f1.id}`, { json: { default_amount_per_pet: null } });
  let cur = (await api.request('GET', '/api/inventory', {})).items.find((x) => x.food_id === f1.id);
  let curSn = (await api.request('GET', '/api/inventory', {})).items.find((x) => x.food_id === sn1.id);
  ok(cur.default_amount_per_pet === 0.5 && cur.default_amount_source === 'global', 'Futter-Sorte ohne Hersteller-/Sortenwert erbt Global Futter (0,5)');
  ok(curSn.default_amount_per_pet === 0.25 && curSn.default_amount_source === 'global', 'Snack-Sorte ohne Hersteller-/Sortenwert erbt Global Snacks (0,25)');
  await api.request('PATCH', `/api/inventory/manufacturers/${man.id}`, { json: { default_amount_per_pet: 0.75 } });
  cur = (await api.request('GET', '/api/inventory', {})).items.find((x) => x.food_id === f1.id);
  ok(cur.default_amount_per_pet === 0.75 && cur.default_amount_source === 'manufacturer', 'Sorte ohne eigenen Wert erbt Hersteller (0,75)');
  await api.request('PATCH', `/api/inventory/${f1.id}`, { json: { default_amount_per_pet: 0.25 } });
  cur = (await api.request('GET', '/api/inventory', {})).items.find((x) => x.food_id === f1.id);
  ok(cur.default_amount_per_pet === 0.25 && cur.default_amount_source === 'food', 'Expliziter Sortenwert (0,25) überschreibt Hersteller');
  await api.request('PUT', `/api/inventory/${f1.id}`, { json: { default_amount_per_pet: null } });
  cur = (await api.request('GET', '/api/inventory', {})).items.find((x) => x.food_id === f1.id);
  ok(cur.default_amount_per_pet === 0.75 && cur.default_amount_source === 'manufacturer', 'PUT auf /api/inventory/{id} setzt Sortenwert sauber auf Hersteller-Standard zurück');
  await api.request('PUT', `/api/inventory/manufacturers/${man.id}`, { json: { default_amount_per_pet: 0.75 } });

  // Individuelle Mengen je Tier: Luna 1,25 + Milo leer (= 0,75) = exakt 2,0 Stk. (6 -> 4)
  const rInd = await api.request('POST', '/api/feedings', {
    json: { cat_ratings: { Luna: 3, Milo: 3 }, cat_portions: { Luna: 1.25, Milo: null }, manufacturer_id: man.id, food_id: f1.id, kind: 'food', timestamp: '2026-12-12T08:00' },
  });
  ok(rInd.inventory.actual_deducted === 2 && rInd.inventory.new_stock === 4 && rInd.inventory.cat_portions.Luna === 1.25 && rInd.inventory.cat_portions.Milo === 0.75,
    'Individuelle Tiermengen (Luna 1,25 + Milo Standard 0,75 = 2,0 Stk.)');

  // Legacy-Migration im lokalen Modus: altes NOT NULL auf foods.default_amount_h wird bei init() entfernt
  const legDb = createDB(nodeDriver());
  await legDb.exec(`
    CREATE TABLE cats (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL);
    CREATE TABLE manufacturers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kind TEXT DEFAULT 'food', default_amount_h INTEGER, UNIQUE (name, kind));
    CREATE TABLE foods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      manufacturer_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      stock_h INTEGER NOT NULL DEFAULT 0,
      min_stock_h INTEGER,
      default_amount_h INTEGER NOT NULL DEFAULT 100,
      inventory_updated_at TEXT,
      FOREIGN KEY (manufacturer_id) REFERENCES manufacturers (id) ON DELETE CASCADE,
      UNIQUE(manufacturer_id, name)
    );
    INSERT INTO manufacturers (id, name, kind, default_amount_h) VALUES (1, 'OldMan', 'food', 50);
    INSERT INTO foods (id, manufacturer_id, name, stock_h, default_amount_h) VALUES (1, 1, 'OldSorte', 200, 100);
  `);
  const legApi = LocalAPI.create(legDb, window.LOCAL_SCHEMA, null);
  await legApi.init();
  await legDb.run('UPDATE foods SET default_amount_h = NULL WHERE id = 1');
  const legRow = await legDb.get('SELECT default_amount_h, stock_h FROM foods WHERE id = 1');
  ok(legRow && legRow.default_amount_h === null && legRow.stock_h === 200, 'Lokale Legacy-Migration erlaubt NULL in foods.default_amount_h');

  console.log(fails ? `\n${fails} von ${n} Prüfungen FEHLGESCHLAGEN` : `\nalles ok (${n} Prüfungen)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error('Abbruch', e); process.exit(2); });
