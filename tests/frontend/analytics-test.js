// Frontend- & Offline-Test für Verhaltens- & Akzeptanz-Analytics (Block 2) + Spuck- & Unverträglichkeits-Analytics (Block 1)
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
  const f1 = await api('POST', '/api/foods', { manufacturer_id: m.id, name: 'Lachs & Huhn' });
  const f2 = await api('POST', '/api/foods', { manufacturer_id: m.id, name: 'Känguru pur' });

  const isoAt = ms => new Date(ms).toISOString().slice(0, 16);
  const nowMs = Date.now();
  const tFeed1 = nowMs - 2 * 864e5;
  await api('POST', '/api/feedings', { cat_ratings: { Mia: 3, Leo: 3 }, manufacturer_id: m.id, food_id: f1.id, timestamp: isoAt(tFeed1), kind: 'food' });
  await api('POST', '/api/feedings', { cat_ratings: { Mia: 3, Leo: 1 }, manufacturer_id: m.id, food_id: f2.id, timestamp: isoAt(nowMs - 20 * 864e5), kind: 'food' });
  const postForm = async (u, fields) => {
    const fd = new FormData();
    Object.entries(fields).forEach(([k, v]) => fd.append(k, String(v)));
    const r = await fetch(BASE + u, { method: 'POST', headers: { Cookie: cookie }, body: fd });
    if (!r.ok) throw new Error(`POST ${u} -> ${r.status}`);
    return r.json();
  };
  // Futterrelevantes Spucken 2h nach Lachs & Huhn + Galle/Schaum 11h nach Lachs & Huhn + Haarballen
  await postForm('/api/vomits', { cat_name: 'Mia', vomit_type: 'food', timestamp: isoAt(tFeed1 + 2 * 36e5), notes: 'Test' });
  await postForm('/api/vomits', { cat_name: 'Mia', vomit_type: 'bile_grass', timestamp: isoAt(tFeed1 + 11 * 36e5), notes: 'Nüchtern' });
  await postForm('/api/vomits', { cat_name: 'Mia', vomit_type: 'hairball', timestamp: isoAt(tFeed1 + 30 * 6e4), notes: 'Haarballen' });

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

  const w = dom.window, $ = s => w.document.querySelector(s), $$ = s => [...w.document.querySelectorAll(s)], ev = s => w.eval(s);
  await wait(1200);

  // Mock IDB kv store in JSDOM so offline caching is verified end-to-end
  w.eval(`
    const _kv = new Map();
    IDB.get = async k => _kv.get(k);
    IDB.set = async (k, v) => { _kv.set(k, v); };
    anReadIdb = async key => IDB.get('an:' + key);
    anWriteIdb = (key, data) => { IDB.set('an:' + key, { data, cachedAt: Date.now() }); };
  `);

  // 1. Auswertung öffnen -> alle Block-1-, Block-2- sowie Matrix/Radar-Karten sind da und standardmäßig minimiert
  w.eval('S.tab="hist";S.hist="stats";S.an.kind="food";S.an.days="30";render()');
  await wait(900);
  const html = $('#app').innerHTML;
  ok(html.includes('Spuck-Trend (Frühwarnsystem)'), 'Block 1: Spuck-Trend gerendert');
  ok(html.includes('Relative Spuck-Rate (Normalisiertes Risiko)'), 'Block 1: Relative Spuck-Rate gerendert');
  ok(html.includes('Zutaten- &amp; Protein-Trigger'), 'Block 1: Zutaten- & Protein-Trigger gerendert');
  ok(html.includes('Latenz-Verteilung (Fütterung → Spucken)'), 'Block 1: Latenz-Verteilung gerendert');
  ok(html.includes('Nüchtern-Erbrechen-Detektor (Galle &amp; Schaum)'), 'Block 1: Nüchtern-Erbrechen-Detektor gerendert');
  ok(html.includes('keine medizinische Diagnose'), 'Block 1: Disclaimer sichtbar');
  ok(html.includes('Sorten-Ranking &amp; Harmonie'), 'Block 2: Ranking & Harmonie gerendert');
  ok(html.includes('Tageszeit- &amp; Wochentags-Heatmap'), 'Block 2: Heatmap gerendert');
  ok(html.includes('Ermüdungseffekt / Abwechslung'), 'Block 2: Ermüdungseffekt gerendert');
  ok(html.includes('Hersteller- &amp; Marken-Benchmark'), 'Block 2: Marken-Benchmark gerendert');
  ok(html.includes('Rotations-Compliance &amp; Abwechslung'), 'Block 2: Rotation gerendert');
  ok(html.includes('Unverträglichkeits-Radar'), 'Bestehendes Unverträglichkeits-Radar bleibt getrennt erhalten');

  const collBtns = $$('[data-a="ancoll"]');
  ok(collBtns.length >= 12, `Alle Analytics-Karten haben Minimier-Toggle (${collBtns.length})`);
  ok(collBtns.every(b => b.getAttribute('aria-expanded') === 'false'), 'Default-Zustand aller Karten ist minimiert (aria-expanded=false)');
  ok($$('.an-coll-body').length === 0, 'Minimierte Karten rendern zunächst keinen Body');

  // 2. Einzelne Block-1-Karten aufklappen und Inhalte prüfen
  $('[data-a="ancoll"][data-k="intol_ingredients"]').click();
  await wait(50);
  ok($('[data-a="ancoll"][data-k="intol_ingredients"]').getAttribute('aria-expanded') === 'true', 'Klick auf Zutaten-Trigger klappt Karte auf');
  const ingBody = $('#an-body-intol_ingredients');
  ok(!!ingBody && ingBody.textContent.includes('Huhn') && ingBody.textContent.includes('Lachs') && ingBody.textContent.includes('Geringe Fallzahl'), 'Zutaten-Trigger zeigt Huhn, Lachs und Geringe-Fallzahl-Hinweis');

  $('[data-a="ancoll"][data-k="intol_risk"]').click();
  await wait(50);
  const riskBody = $('#an-body-intol_risk');
  ok(!!riskBody && riskBody.textContent.includes('Lachs & Huhn') && riskBody.textContent.includes('Spucken von') && riskBody.textContent.includes('je 10 Fütterungen'), 'Relative Spuck-Rate zeigt \"x× Spucken von y Fütt.\" und Rate je 10 Fütterungen');
  $('[data-a="anriskv"][data-v="brand"]').click();
  await wait(50);
  ok($('#an-body-intol_risk').textContent.includes('TestMarke'), 'Relative Spuck-Rate wechselt sauber auf Marken-Ansicht');

  $('[data-a="ancoll"][data-k="intol_latency"]').click();
  await wait(50);
  const latBody = $('#an-body-intol_latency');
  ok(!!latBody && latBody.textContent.includes('1–4 h') && latBody.textContent.includes('Median'), 'Latenz-Verteilung zeigt Buckets und Median');

  $('[data-a="ancoll"][data-k="intol_fasting"]').click();
  await wait(50);
  const fastBody = $('#an-body-intol_fasting');
  ok(!!fastBody && fastBody.textContent.includes('11 h Pause'), 'Nüchtern-Erbrechen-Detektor erkennt 11h-Pause');

  // 3. Schalter für nicht-futterrelevante Spuck-Typen
  const inrInput = $('input[data-b="an.incNonRel"]');
  ok(!!inrInput && !inrInput.checked, 'Schalter für nicht-futterrelevante Spuck-Typen existiert (Default aus)');
  inrInput.checked = true;
  inrInput.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(500);
  ok(ev('S.an.incNonRel') === true, 'Schalter aktiviert include_non_relevant im State');
  ok($('#an-body-intol_latency').textContent.includes('0–1 h'), 'Mit include_non_relevant fließt Haarballen (0,5h) in Latenz-Verteilung ein');
  inrInput.checked = false;
  inrInput.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(300);

  // 4. Info-Icons (Block 1 & Block 2) öffnen aussagekräftige Erklärungs-Popups
  for (const k of ['intol_trend', 'intol_risk', 'intol_ingredients', 'intol_latency', 'intol_fasting', 'ranking']) {
    $(`[data-a="aninfo"][data-k="${k}"]`).click();
    await wait(20);
    const dlgOk = !$('#dlg').hidden && $('#dlg').textContent.length > 40;
    ok(dlgOk, `i-Icon für ${k} öffnet aussagekräftiges Info-Popup`);
    $('[data-a="dno"]').click();
    await wait(20);
  }
  ok($('#dlg').hidden, 'Info-Popup schließt sauber');

  // 5. Block-2-Karten aufklappen: Harmonie-Sortierung & Heatmap-Klick
  $('[data-a="ancoll"][data-k="ranking"]').click();
  await wait(30);
  $('[data-a="ansort"][data-v="harmony"]').click();
  await wait(30);
  ok($('#app').innerHTML.includes('So berechnet sich der Harmonie-Score'), 'Harmonie-Sortierung zeigt Erklärungs-Hinweis');

  $('[data-a="ancoll"][data-k="heatmap"]').click();
  await wait(30);
  const cell = $('.hm-cell:not(.hm-empty)');
  ok(!!cell, 'Mindestens eine befüllte Heatmap-Zelle vorhanden');
  if (cell) {
    cell.click();
    await wait(30);
    ok(!!$('.an-hm-det'), 'Heatmap-Detailanzeige bei Klick sichtbar');
  }

  // Alle zuklappen
  $('[data-a="ancollall"]').click();
  await wait(30);
  ok($$('.an-coll-body').length === 0, 'Alle zuklappen schließt alle Karten wieder');

  // 6. Offline-Modus rendert gecachten Stand (Behavior + Intolerance) mit Offline-Badge
  forceOffline = true;
  w.eval('Object.keys(AN.mem).forEach(k => delete AN.mem[k]); Object.keys(AN_INT.mem).forEach(k => delete AN_INT.mem[k]); render();');
  await wait(350);
  ok($('#app').innerHTML.includes('Offline-Stand'), 'Offline-Modus zeigt gecachten Stand mit Offline-Stand-Badge');
  ok($('#app').innerHTML.includes('Zutaten- &amp; Protein-Trigger'), 'Gecachte Block-1-Analytics bleiben offline sichtbar');

  // 7. Ungecachte Filterkombi offline zeigt ruhigen Hinweis ohne Absturz
  w.eval('S.an.days="365";render();');
  await wait(300);
  ok($('#app').innerHTML.includes('liegt noch kein Offline-Stand vor'), 'Ungecachter Filter offline zeigt Hinweis ohne Absturz');

  // 8. Reconnect lädt frisch vom Server und entfernt Offline-Badge
  forceOffline = false;
  w.eval('S.an.days="30"; anReconnect();');
  await wait(700);
  ok(!$('#app').innerHTML.includes('Offline-Stand'), 'Nach Reconnect wird Live-Stand geladen und Offline-Badge entfernt');

  // 9. Füttern-Sheet Rotations-Impuls (Känguru pur ist 20 Tage überfällig)
  w.eval('S.sh=feedInit("food");render()');
  await wait(500);
  const rotBtn = $('#sheet [data-a="frottog"]');
  ok(!!rotBtn, 'Füttern-Sheet zeigt einklappbaren Rotations-Impuls für überfällige Sorte');
  if (rotBtn) {
    rotBtn.click();
    await wait(50);
    const pick = $('#sheet [data-a="frotpick"]');
    ok(!!pick && pick.textContent.includes('Känguru pur'), 'Rotations-Impuls listet überfällige Sorte Känguru pur');
    if (pick) {
      pick.click();
      await wait(50);
      ok(ev('S.sh.food') === f2.id, 'Klick auf Rotations-Impuls wählt Sorte direkt im Füttern-Sheet');
    }
  }
  w.eval('A.shclose();render()');

  // 10. Mehr -> Funktionen & Ersteinrichtungs-Wizard: minimierbar (Default minimiert) + "Alles an" / "Individuell"-Schieberegler
  w.eval('S.tab="more";S.more="features";S.ftOpen={};render()');
  await wait(80);
  const ftColl = $$('[data-a="ftcoll"]');
  ok(ftColl.length >= 8, `Mehr -> Funktionen rendert alle Kategorien minimierbar (${ftColl.length})`);
  ok(ftColl.every(b => b.getAttribute('aria-expanded') === 'false'), 'Funktionen-Kategorien starten standardmäßig minimiert');
  ok($$('.an-coll-body').length === 0, 'Minimierte Funktionen-Kategorien rendern zunächst keinen Body');
  const intolGrpCard = $('#ftcoll-card-g3');
  ok(!!intolGrpCard && intolGrpCard.textContent.includes('Spuck-') && intolGrpCard.textContent.includes('Alles an'), 'Kategorie Spuck- & Unverträglichkeits-Analytics hat "Alles an"-Schieberegler');
  const pushGrpCard = $('#ftcoll-card-g6');
  ok(!!pushGrpCard && !pushGrpCard.querySelector('.ft-all-sw'), 'Einzelpunkt-Kategorie Erinnerungen hat keinen überflüssigen Alles-an-Schalter');

  // Kategorie aufklappen, 1 Punkt abwählen -> Master-Schalter aus + Text "Individuell"
  $('[data-a="ftcoll"][data-k="g3"]').click();
  await wait(30);
  const fastToggle = $('#ftcoll-body-g3 input[data-k="an_intol_fasting"]');
  ok(!!fastToggle && fastToggle.checked, 'Einzelschalter Nüchtern-Erbrechen-Detektor in Funktionen sichtbar');
  fastToggle.checked = false;
  fastToggle.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(50);
  const masterIntol = $('#ftcoll-card-g3 input[data-e="ftgrp"]');
  const masterLbl = $('#ftcoll-card-g3 .ft-all-lbl');
  ok(!!masterIntol && !masterIntol.checked && masterLbl && masterLbl.textContent === 'Individuell', 'Nach Individualauswahl ist Master-Schieberegler aus und Text lautet "Individuell"');

  // Ausgeschaltete Einzel-Analytics verschwindet unter Auswertung -> Auswertung
  w.eval('S.tab="hist";S.hist="stats";render()');
  await wait(60);
  ok(!$('#app').innerHTML.includes('Nüchtern-Erbrechen-Detektor (Galle &amp; Schaum)') && $('#app').innerHTML.includes('Zutaten- &amp; Protein-Trigger'), 'Deaktivierte Analytics-Karte wird in Auswertung ausgeblendet');

  // Zurück zu Funktionen: Master-Schalter wieder an -> alle Punkte an & Text wieder "Alles an"
  w.eval('S.tab="more";S.more="features";render()');
  await wait(40);
  const masterOn = $('#ftcoll-card-g3 input[data-e="ftgrp"]');
  masterOn.checked = true;
  masterOn.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(40);
  ok($('#ftcoll-card-g3 input[data-e="ftgrp"]').checked && $('#ftcoll-card-g3 .ft-all-lbl').textContent === 'Alles an', 'Master-Schieberegler auf An aktiviert alle Punkte und zeigt wieder "Alles an"');

  // Ersteinrichtungs-Wizard: Kategorien standardmäßig minimiert + "Alles an" / "Individuell"
  w.eval('S.wzOpen={};WZ=Object.fromEntries(FKEYS.map(k=>[k,true]));WZ_INV={inventory_enabled_food:true,inventory_enabled_snacks:false};renderWizard()');
  await wait(50);
  const wzColl = $$('#wz [data-a="wzcoll"]');
  ok(wzColl.length >= 8 && wzColl.every(b => b.getAttribute('aria-expanded') === 'false'), 'Wizard-Kategorien sind standardmäßig minimiert');
  ok($('#wzcoll-card-inv .ft-all-lbl').textContent === 'Individuell' && !$('#wzcoll-card-inv input[data-e="wzinvall"]').checked, 'Wizard-Bestandsverwaltung zeigt bei 1/2 korrekt "Individuell" (Schalter aus)');
  $('[data-a="wzcoll"][data-k="g0"]').click();
  await wait(30);
  const wzFood = $('#wzcoll-body-g0 input[data-k="snack"]');
  wzFood.checked = false;
  wzFood.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(30);
  ok(!$('#wzcoll-card-g0 input[data-e="wzgrp"]').checked && $('#wzcoll-card-g0 .ft-all-lbl').textContent === 'Individuell', 'Wizard wechselt bei Individualauswahl auf "Individuell"');
  w.eval('WZ=null;WZ_INV=null;renderWizard()');

  // 10b. Berichtsexport: Auswahl der einzelnen Spuck-Auswertungen
  w.eval('S.tab="hist";S.hist="report";render()');
  await wait(40);
  const rpanChips = $$('[data-a="rpan"]');
  ok(rpanChips.length === 5 && rpanChips.every(c => c.classList.contains('on')), 'Berichtsexport zeigt alle 5 wählbaren Spuck-Auswertungen (Standard an)');
  $('[data-a="rpan"][data-v="fasting"]').click();
  await wait(20);
  ok(!$('[data-a="rpan"][data-v="fasting"]').classList.contains('on'), 'Einzelne Spuck-Auswertung im Berichtsexport abwählbar');

  // 11. Lokalmodus zeigt Server-Hinweis + GitHub-Link
  w.eval('BACKEND.local={request:async()=>{}};S.tab="hist";S.hist="stats";render()');
  await wait(100);
  ok($('#app').innerHTML.includes('nur mit einer Server-Verbindung') && $('#app').innerHTML.includes('https://github.com/GrosserLacher/MeowMetrics'), 'Lokalmodus zeigt Server-Hinweis mit GitHub-Link');

  ok(errors.length === 0, 'Keine Laufzeitfehler in JSDOM' + (errors.length ? ': ' + errors.join(' | ') : ''));
  dom.window.close();
  process.exit(fails ? 1 : 0);
})();
