// Frontend- & Offline-Test für Verhaltens- & Akzeptanz-Analytics (Block 2)
const { JSDOM, VirtualConsole } = require('jsdom');
const mapSignal = o => {
  const { signal, ...rest } = o || {};
  if (signal) {
    const ac = new AbortController();
    signal.addEventListener('abort', () => ac.abort());
    rest.signal = ac.signal;
  }
  return rest;
};
const BASE = 'http://127.0.0.1:8123';
let cookie = '';
const api = async (m, u, b) => {
  const r = await fetch(BASE + u, {
    method: m,
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: b ? JSON.stringify(b) : undefined,
  });
  const sc = r.headers.get('set-cookie');
  if (sc) cookie = sc.split(';')[0];
  return r.json();
};
const wait = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? '  OK  ' : ' FEHL ') + m); if (!c) fails++; };

(async () => {
  await api('POST', '/api/setup-admin', { username: 'admin', password: 'geheim1234' });
  if (!cookie) await api('POST', '/api/login', { username: 'admin', password: 'geheim1234' });
  await api('POST', '/api/animals', { name: 'Mia', species: 'cat' });
  await api('POST', '/api/animals', { name: 'Leo', species: 'cat' });
  await api('PUT', '/api/features', { features: {}, setup_done: true });

  const m = await api('POST', '/api/catalog/manufacturers', { name: 'TestMarke', kind: 'food' });
  const f1 = await api('POST', '/api/foods', { manufacturer_id: m.id, name: 'Huhn' });
  const f2 = await api('POST', '/api/foods', { manufacturer_id: m.id, name: 'Lachs' });

  const dDaysAgo = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 16);
  await api('POST', '/api/feedings', { cat_ratings: { Mia: 3, Leo: 3 }, manufacturer_id: m.id, food_id: f1.id, timestamp: dDaysAgo(2), kind: 'food' });
  await api('POST', '/api/feedings', { cat_ratings: { Mia: 3, Leo: 1 }, manufacturer_id: m.id, food_id: f2.id, timestamp: dDaysAgo(20), kind: 'food' });

  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => errors.push('jsdomError: ' + ((e.detail && e.detail.message) || e.message)));
  vc.on('error', e => errors.push('console.error: ' + e));

  let forceOffline = false;
  const dom = await JSDOM.fromURL(BASE + '/', {
    runScripts: 'dangerously',
    resources: 'usable',
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(w) {
      w.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.scrollTo = () => {};
      Object.defineProperty(w.navigator, 'language', { value: 'de-DE' });
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.fetch = (u, o = {}) => {
        if (forceOffline) return Promise.reject(new TypeError('offline'));
        return fetch(new URL(u, BASE).href, { ...mapSignal(o), headers: { ...(o.headers || {}), Cookie: cookie } });
      };
      w.window.addEventListener('error', e => errors.push('window error: ' + e.message));
    },
  });

  const w = dom.window, $ = s => w.document.querySelector(s), ev = s => w.eval(s);
  await wait(1200);

  // Mock IDB kv store in JSDOM so offline caching is verified end-to-end
  w.eval(`
    const _kv = new Map();
    IDB.get = async k => _kv.get(k);
    IDB.set = async (k, v) => { _kv.set(k, v); };
    HAVE_IDB_BAK = typeof HAVE_IDB;
  `);
  // Override HAVE_IDB check via anReadIdb / anWriteIdb using mocked IDB
  w.eval(`
    anReadIdb = async key => IDB.get('an:' + key);
    anWriteIdb = (key, data) => { IDB.set('an:' + key, { data, cachedAt: Date.now() }); };
  `);

  // 1. Auswertung öffnen -> alle 6 Module gerendert
  w.eval('S.tab="hist";S.hist="stats";S.an.kind="food";S.an.days="30";render()');
  await wait(800);
  const html = $('#app').innerHTML;
  ok(html.includes('Sorten-Ranking &amp; Harmonie'), 'Modul 2.3/2.5 Ranking & Harmonie gerendert');
  ok(html.includes('Tageszeit- &amp; Wochentags-Heatmap'), 'Modul 2.1 Heatmap gerendert');
  ok(html.includes('Ermüdungseffekt / Abwechslung'), 'Modul 2.2 Ermüdungseffekt gerendert');
  ok(html.includes('Hersteller- &amp; Marken-Benchmark'), 'Modul 2.4 Marken-Benchmark gerendert');
  ok(html.includes('Rotations-Compliance &amp; Abwechslung'), 'Modul 2.6 Rotation & Abwechslungs-Index gerendert');

  // 2. Harmonie-Sortierung zeigt Rechenhinweis
  $('[data-a="ansort"][data-v="harmony"]').click();
  await wait(50);
  ok($('#app').innerHTML.includes('So berechnet sich der Harmonie-Score'), 'Harmonie-Sortierung zeigt Erklärungs-Hinweis');

  // 3. Info-Icon öffnet Erklärungs-Popup
  $('[data-a="aninfo"][data-k="ranking"]').click();
  await wait(50);
  ok(!$('#dlg').hidden && $('#dlg').innerHTML.includes('Formel'), 'i-Icon öffnet Info-Popup inkl. Harmonie-Formel');
  $('[data-a="dno"]').click();
  await wait(50);
  ok($('#dlg').hidden, 'Info-Popup schließt sauber');

  // 4. Heatmap-Zelle klickbar
  const cell = $('.hm-cell:not(.hm-empty)');
  ok(!!cell, 'Mindestens eine befüllte Heatmap-Zelle vorhanden');
  if (cell) {
    cell.click();
    await wait(50);
    ok(!!$('.an-hm-det'), 'Heatmap-Detailanzeige bei Klick sichtbar');
  }

  // 5. Offline-Modus rendert gecachten Stand mit Offline-Badge statt Fehlerbildschirm
  forceOffline = true;
  w.eval('Object.keys(AN.mem).forEach(k => delete AN.mem[k]); render();');
  await wait(300);
  ok($('#app').innerHTML.includes('Offline-Stand'), 'Offline-Modus zeigt gecachten Stand mit Offline-Stand-Badge');
  ok($('#app').innerHTML.includes('Tageszeit- &amp; Wochentags-Heatmap'), 'Gecachte Analytics bleiben offline sichtbar');

  // 6. Ungecachte Filterkombi offline zeigt ruhigen Hinweis ohne Absturz
  w.eval('S.an.days="365";render();');
  await wait(300);
  ok($('#app').innerHTML.includes('liegt noch kein Offline-Stand vor'), 'Ungecachter Filter offline zeigt Hinweis ohne Absturz');

  // 7. Reconnect lädt frisch vom Server und entfernt Offline-Badge
  forceOffline = false;
  w.eval('S.an.days="30"; anReconnect();');
  await wait(600);
  ok(!$('#app').innerHTML.includes('Offline-Stand'), 'Nach Reconnect wird Live-Stand geladen und Offline-Badge entfernt');

  // 8. Füttern-Sheet Rotations-Impuls (Lachs ist 20 Tage überfällig)
  w.eval('S.sh=feedInit("food");render()');
  await wait(500);
  const rotBtn = $('#sheet [data-a="frottog"]');
  ok(!!rotBtn, 'Füttern-Sheet zeigt einklappbaren Rotations-Impuls für überfällige Sorte');
  if (rotBtn) {
    rotBtn.click();
    await wait(50);
    const pick = $('#sheet [data-a="frotpick"]');
    ok(!!pick && pick.textContent.includes('Lachs'), 'Rotations-Impuls listet überfällige Sorte Lachs');
    if (pick) {
      pick.click();
      await wait(50);
      ok(ev('S.sh.food') === f2.id, 'Klick auf Rotations-Impuls wählt Sorte direkt im Füttern-Sheet');
    }
  }
  w.eval('A.shclose();render()');

  // 9. Lokalmodus zeigt Server-Hinweis + GitHub-Link
  w.eval('BACKEND.local={request:async()=>{}};S.tab="hist";S.hist="stats";render()');
  await wait(100);
  ok($('#app').innerHTML.includes('nur mit einer Server-Verbindung') && $('#app').innerHTML.includes('https://github.com/GrosserLacher/MeowMetrics'), 'Lokalmodus zeigt Server-Hinweis mit GitHub-Link');

  ok(errors.length === 0, 'Keine Laufzeitfehler in JSDOM' + (errors.length ? ': ' + errors.join(' | ') : ''));
  dom.window.close();
  process.exit(fails ? 1 : 0);
})();
