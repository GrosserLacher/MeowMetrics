/* views/analytics.js – Verhaltens- & Akzeptanz-Analytics (Block 2), Offline-Cache und Erklärungs-Popups */
const AN_REPO = 'https://github.com/GrosserLacher/MeowMetrics';
const AN_DAYS = [['14', '14 T.'], ['30', '30 T.'], ['90', '90 T.'], ['365', '365 T.'], ['all', 'Alle']];
const AN_WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const AN_SLOTS = [['night', 'Nacht', '00–05'], ['morning', 'Morgen', '06–11'], ['afternoon', 'Nachm.', '12–17'], ['evening', 'Abend', '18–23']];

const AN_INFO = {
  ranking: {
    title: 'Sorten-Ranking & Harmonie-Score',
    lines: [
      'Das Ranking vergleicht alle gefütterten Sorten nach Durchschnitts-Bewertung (Ø-Score) oder nach Gruppen-Harmonie-Score.',
      'Der Harmonie-Score (0–100) verhindert, dass ein Futter gut abschneidet, wenn zwei Tiere es lieben, ein Tier es aber komplett verweigert.',
      'Bei Einzel-Mahlzeiten (1 Tier) entspricht der Harmonie-Score dem normierten Ø-Score und wird als „Einzeltier“ markiert.'
    ],
    formula: 'Formel (≥ 2 Tiere, alle Werte auf 0..1 normiert): 55 % Durchschnitt + 30 % niedrigste Einzelbewertung + 15 % Einigkeit (1 − Spreizung) − 35 % Anteil Verweigerungen, skaliert auf 0–100.'
  },
  trend: {
    title: 'Geschmacks-Trend (↑ / → / ↓)',
    lines: [
      'Vergleicht das gewählte Zeitfenster (Standard: 30 Tage) mit dem unmittelbar davorliegenden Zeitraum gleicher Länge.',
      'Erst ab mindestens 3 Bewertungen pro Zeitraum und mindestens 7,5 % Veränderung auf der Skala (entspricht 0,15 Punkten bei 3 Stufen) zeigt der Pfeil nach oben (↑) oder unten (↓).',
      'Sorten ohne Einträge im Vorzeitraum werden als „Neu“ ausgewiesen.'
    ]
  },
  heatmap: {
    title: 'Tageszeit- & Wochentags-Heatmap',
    lines: [
      'Zeigt für alle 7 Wochentage und 4 Tagesblöcke (Nacht 00–05, Morgen 06–11, Nachmittag 12–17, Abend 18–23), wann besser gefressen oder häufiger verweigert wird.',
      'Alle Zeitstempel werden in deiner lokalen Ortszeit ausgewertet.',
      'Gestrichelte Zellen mit Punkt markieren eine geringe Fallzahl (weniger als 3 Einträge). Tippe auf eine Zelle für Details.'
    ]
  },
  fatigue: {
    title: 'Ermüdungseffekt / Abwechslungs-Score',
    lines: [
      'Misst pro Tier und Kategorie, ob direktes Wiederholen derselben Sorte (oder Marke) zu schlechteren Bewertungen führt.',
      'Verglichen wird die erste Gabe nach einer Pause (1×) mit direkten Folgemahlzeiten (2×, 3×, 4+×).',
      'Ein negativer Wert bedeutet: Nach Wiederholungen lässt der Appetit nach – Abwechslung lohnt sich. Für ein belastbares Ergebnis sind mindestens 3 Erst- und 3 Folgemahlzeiten nötig.'
    ]
  },
  brands: {
    title: 'Hersteller- & Marken-Benchmark',
    lines: [
      'Fasst alle Sorten einer Marke im gewählten Zeitraum zusammen.',
      'Die Konstanz (Streuung) zeigt, wie verlässlich eine Marke über ihre Sorten hinweg ankommt: geringe Streuung = konstant gut oder konstant schwach, hohe Streuung = stark sortenabhängig.',
      'Zusätzlich werden Verweigerungsquote und futterrelevante Spuck-Ereignisse binnen 12 Stunden gezählt.'
    ]
  },
  rotation: {
    title: 'Rotations-Compliance & Abwechslungs-Index',
    lines: [
      'Die Katalog-Abdeckung zeigt, welcher Anteil deiner angelegten Sorten im gewählten Zeitraum tatsächlich im Napf gelandet ist.',
      'Der Abwechslungs-Index (0–100) bewertet die Gleichverteilung (basiert auf 1 − HHI): 0 bedeutet immer nur eine einzige Sorte, hohe Werte stehen für eine gleichmäßige Rotation.',
      'Überfällige Sorten sind bereits getestete Sorten, die mindestens 14 Tage nicht mehr gefüttert wurden – sortiert nach Verträglichkeit und guter Bewertung.'
    ]
  },
  matrix: {
    title: 'Akzeptanz-Matrix',
    lines: [
      'Zeigt die durchschnittliche Bewertung jeder Sorte je Tier nebeneinander.',
      'Ein „!“ markiert, dass bei diesem Tier binnen 12 Stunden nach der Sorte futterrelevantes Spucken eingetragen wurde.'
    ]
  },
  radar: {
    title: 'Unverträglichkeits-Radar',
    lines: [
      'Zählt alle Sorten, die in den 12 Stunden vor einem futterrelevanten Spuck-Ereignis im Napf lagen.',
      'Als nicht futterrelevant markierte Kategorien (z. B. Haarballen oder Galle/Gras) werden herausgefiltert.'
    ]
  },
  fooddetail: {
    title: 'Sorten-Detailansicht',
    lines: [
      'Zeigt für eine ausgewählte Sorte die Bewertung jedes einzelnen Tieres sowie 12-Stunden-Spuck-Treffer.',
      'Wenn eine Server-Verbindung besteht, werden zusätzlich Harmonie-Score und Geschmacks-Trend dieser Sorte eingeblendet.'
    ]
  }
};

const AN = { mem: {}, inflight: {} };

const anClientTz = () => {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (z) return z;
  } catch (_) {}
  return String(-new Date().getTimezoneOffset());
};

function anKey(opts) {
  const k = opts.kind || 'food';
  const aid = opts.animalId != null ? String(opts.animalId) : 'all';
  const d = opts.days || 'all';
  const hd = opts.hideDeleted ? '1' : '0';
  return `${k}|${aid}|${d}|${hd}`;
}

function anCurrentOpts() {
  const c = S.an.cat && S.an.cat !== 'all' ? catByName(S.an.cat) : null;
  return {
    kind: S.an.kind || 'food',
    animalId: c ? c.id : null,
    days: S.an.days || '30',
    hideDeleted: !!HD,
  };
}

async function anReadIdb(key) {
  if (!HAVE_IDB) return null;
  try { return await IDB.get('an:' + key); } catch (_) { return null; }
}

function anWriteIdb(key, data) {
  if (!HAVE_IDB || BACKEND.local) return;
  IDB.set('an:' + key, { data, cachedAt: Date.now() }).catch(() => {});
}

async function anFetch(opts, force) {
  if (BACKEND.local || !ME) return null;
  const key = anKey(opts);
  const existing = AN.mem[key];
  if (!force && existing && !existing.stale && !existing.loading) return existing;
  if (AN.inflight[key]) return AN.inflight[key];

  AN.mem[key] = { ...(existing || {}), loading: true };
  const q = new URLSearchParams({
    kind: opts.kind || 'food',
    days: opts.days || 'all',
    hide_deleted: opts.hideDeleted ? 'true' : 'false',
    tz: anClientTz(),
  });
  if (opts.animalId != null) q.set('animal_id', String(opts.animalId));

  const p = (async () => {
    try {
      const data = await API('GET', '/api/analytics/behavior?' + q.toString());
      const entry = { data, offline: false, cachedAt: Date.now(), stale: false, loading: false, missingCache: false };
      AN.mem[key] = entry;
      anWriteIdb(key, data);
      return entry;
    } catch (e) {
      if (e && e.offline) {
        const hit = await anReadIdb(key);
        if (hit && hit.data) {
          const entry = { data: hit.data, offline: true, cachedAt: hit.cachedAt || Date.now(), stale: false, loading: false, missingCache: false };
          AN.mem[key] = entry;
          return entry;
        }
        const entry = { data: null, offline: true, cachedAt: 0, stale: false, loading: false, missingCache: true };
        AN.mem[key] = entry;
        return entry;
      }
      const entry = { ...(existing || {}), loading: false, stale: false, error: (e && e.message) || 'Fehler' };
      AN.mem[key] = entry;
      return entry;
    } finally {
      delete AN.inflight[key];
      if (ME) {
        if (S.sh && S.sh.t === 'feed') {
          const rb = $('#feed-rot-box');
          if (rb && typeof feedRotationInner === 'function') rb.innerHTML = feedRotationInner(S.sh);
        } else if ((S.tab === 'hist' && S.hist === 'stats') || (S.tab === 'more' && S.more === 'catalog')) {
          render();
        }
      }
    }
  })();
  AN.inflight[key] = p;
  return p;
}

function anGet(opts) {
  if (BACKEND.local) return { localOnly: true };
  const key = anKey(opts);
  const entry = AN.mem[key];
  if (!entry || (entry.stale && !entry.loading)) {
    anFetch(opts, false);
  }
  return AN.mem[key] || { loading: true };
}

function anInvalidate(isOnline) {
  Object.values(AN.mem).forEach(x => { if (x) x.stale = true; });
  if (BACKEND.local || !ME) return;
  if (isOnline && S.tab === 'hist' && S.hist === 'stats') {
    anFetch(anCurrentOpts(), true);
  }
}

function anReconnect() {
  Object.values(AN.mem).forEach(x => { if (x) x.stale = true; });
  if (BACKEND.local || !ME) return;
  if (S.tab === 'hist' && S.hist === 'stats') {
    anFetch(anCurrentOpts(), true);
  }
}

function anBrandMap(kind) {
  if (BACKEND.local || !ME) return {};
  const entry = anGet({ kind, animalId: null, days: 'all', hideDeleted: !!HD });
  const list = (entry && entry.data && entry.data.brands) || [];
  const out = {};
  list.forEach(b => { out[b.manufacturer_name] = b; });
  return out;
}

function anOverdueForFeed(kind) {
  if (BACKEND.local || !ME || !['food', 'snack', 'drink'].includes(kind)) return [];
  const entry = anGet({ kind, animalId: null, days: 'all', hideDeleted: !!HD });
  const list = (entry && entry.data && entry.data.rotation && entry.data.rotation.overdue_foods) || [];
  return list.filter(x => x.in_catalog && x.manufacturer_id && x.food_id && x.vomit_hits === 0).slice(0, 3);
}

/* ---------- UI-Bausteine ---------- */
const anInfoBtn = (key, title) => `<button type="button" class="ib info-btn" data-a="aninfo" data-k="${key}" aria-label="Erklärung: ${esc(title)}" title="Erklärung anzeigen">${ico('info', 16)}</button>`;
const cardInfo = (title, infoKey, body, cls = '', id = '') =>
  `<section class="card ${cls}"${id ? ` id="${id}"` : ''}><div class="row between nowrap an-head"><h2>${title}</h2>${anInfoBtn(infoKey, title)}</div>${body}</section>`;

const anPct = v => v == null ? '–' : Math.round(v * 100) + ' %';
const anCls = norm => norm == null ? 'neutral' : norm >= 0.72 ? 'good' : norm >= 0.42 ? 'ok' : 'bad';
const anFmtStamp = iso => {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(LOCALE(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

function anTrendPill(tr) {
  if (!tr) return '';
  if (tr.direction === 'new') return pill('Neu', 'ok');
  if (tr.insufficient_data || !tr.symbol) return pill('Trend: wenig Daten', 'neutral');
  const sign = tr.delta_score > 0 ? '+' : '';
  const c = tr.direction === 'up' ? 'good' : tr.direction === 'down' ? 'bad' : 'neutral';
  const deltaTxt = tr.delta_score != null && tr.direction !== 'stable' ? ` ${sign}${tr.delta_score.toFixed(2)}` : '';
  return pill(`${tr.symbol}${deltaTxt}`, c);
}

function anLocalOnlyCard() {
  return card('Verhaltens-Analytics',
    `<p class="muted">Die erweiterten Verhaltens- und Akzeptanz-Auswertungen (Heatmap, Ermüdungseffekt, Harmonie-Score, Marken-Benchmark, Geschmacks-Trend und Rotations-Index) stehen nur mit einer Server-Verbindung zur Verfügung.</p>
    <p class="muted fine" style="margin-top:6px">Verbinde die App mit einem MeowMetrics-Server oder nutze die Web-App (PWA), um alle 6 Module inklusive Offline-Zwischenspeicher zu verwenden.</p>
    <div style="margin-top:12px"><a class="btn sm primary" href="${AN_REPO}" target="_blank" rel="noopener">MeowMetrics auf GitHub öffnen</a></div>`);
}

function anOfflineBanner(entry) {
  if (!entry || !entry.offline) return '';
  if (entry.data) {
    const stamp = anFmtStamp(entry.data.generated_at || entry.cachedAt);
    return `<div class="an-offline-badge" role="status">${ico('clock', 15)}<span><b>Offline-Stand</b> (vom ${esc(stamp)})</span></div>`;
  }
  return `<div class="infobox an-offline-miss" role="status">Keine Server-Verbindung – für diese Filterkombination liegt noch kein Offline-Stand vor. Sobald du wieder online bist, wird die Auswertung automatisch geladen.</div>`;
}

/* ---------- Bestehende Basis-Helfer (auch für Lokalmodus & Matrix/Radar) ---------- */
const avgOf = a => a.reduce((x, y) => x + y, 0) / a.length;

function anFilterBatches() {
  const kind = S.an.kind || 'food';
  const days = S.an.days || 'all';
  const cutoff = days !== 'all' ? Date.now() - Number(days) * 864e5 : 0;
  return B.filter(b => (kind === 'all' || b.kind === kind) && (!cutoff || b.ts >= cutoff));
}

function rankLocal() {
  const cs = S.an.cat === 'all' ? CATS.map(c => c.name) : [S.an.cat];
  const m = {};
  anFilterBatches().forEach(b => cs.forEach(c => {
    if (!(c in b.cats)) return;
    const key = b.man + ' – ' + b.food;
    const x = m[key] = m[key] || { n: 0, s: 0, h: 0, food: b.food, man: b.man };
    x.n++;
    x.s += b.cats[c];
    if (V.some(v => rel(v) && (v.cat === c || v.cat === 'Unbekannt') && v.ts >= b.ts && v.ts - b.ts <= 12 * H)) x.h++;
  }));
  return Object.entries(m).map(([k, x]) => ({ k, ...x, avg: x.s / x.n })).sort((a, b) => b.avg - a.avg);
}

function statsFoodCatalog(kind) {
  const alpha = (a, b) => String(a || '').localeCompare(String(b || ''), LOCALE(), { sensitivity: 'base' });
  const map = new Map();
  const ensure = (mName, fName) => {
    if (!mName) return;
    let m = map.get(mName);
    if (!m) { m = { name: mName, foods: new Map(), fedTotal: 0 }; map.set(mName, m); }
    if (fName && !m.foods.has(fName)) m.foods.set(fName, { name: fName, count: 0 });
  };
  const kinds = kind === 'all' ? ['food', 'snack', 'drink'].filter(ft) : [kind];
  kinds.forEach(k => (CAT[k] || []).forEach(m => { ensure(m.name); (m.foods || []).forEach(f => ensure(m.name, f.name)); }));
  B.filter(b => kind === 'all' || b.kind === kind).forEach(b => {
    ensure(b.man, b.food);
    const m = map.get(b.man);
    if (m && b.food && m.foods.has(b.food)) { m.foods.get(b.food).count++; m.fedTotal++; }
  });
  return [...map.values()]
    .map(m => ({ name: m.name, fedTotal: m.fedTotal, foods: [...m.foods.values()].sort((a, b) => alpha(a.name, b.name)) }))
    .filter(m => m.foods.length)
    .sort((a, b) => alpha(a.name, b.name));
}

/* ---------- 6 Block-2-Module rendern ---------- */
function vAnRanking(d) {
  const sort = S.an.sort === 'harmony' ? 'harmony' : 'avg';
  const maxS = d.scale ? d.scale.max_score : NR();
  const list = [...(d.food_ranking || [])].sort((a, b) =>
    sort === 'harmony'
      ? (b.harmony_score - a.harmony_score || b.avg_norm - a.avg_norm || b.feeding_count - a.feeding_count)
      : (b.avg_norm - a.avg_norm || b.harmony_score - a.harmony_score || b.feeding_count - a.feeding_count)
  );

  let body = `<div class="an-sort-row">${seg([['avg', 'Ø-Score', 'star'], ['harmony', 'Harmonie-Score', 'paw']], sort, 'ansort')}</div>`;
  if (sort === 'harmony') {
    body += `<div class="infobox an-hint"><b>So berechnet sich der Harmonie-Score (0–100):</b> 55 % Durchschnitt + 30 % schlechteste Einzelbewertung + 15 % Einigkeit − 35 % Verweigerungs-Abzug (bei Einzel-Mahlzeiten = normierter Ø-Score).</div>`;
  }
  if (!list.length) {
    body += '<p class="muted">Keine Fütterungen im gewählten Zeitraum.</p>';
  } else {
    body += list.map((x, i) => {
      const val = sort === 'harmony' ? x.harmony_score : (x.avg_norm * 100);
      const c = sort === 'harmony' ? anCls(x.harmony_score / 100) : anCls(x.avg_norm);
      const harmBadge = x.single_pet
        ? pill(`Harmonie ${Math.round(x.harmony_score)} · Einzeltier`, 'neutral')
        : pill(`Harmonie ${Math.round(x.harmony_score)}/100`, anCls(x.harmony_score / 100));
      const kindTag = d.filters && d.filters.kind === 'all' ? ` · ${KL[x.kind] || x.kind}` : '';
      return `<div class="rk an-rk">
        <div class="row between top">
          <div class="grow"><b>${i + 1}. ${esc(x.food_name)}</b><div class="muted fine" style="margin:2px 0 0">${esc(x.manufacturer_name)}${esc(kindTag)}</div></div>
          <div class="row an-pills">${pill(`Ø ${x.avg_score.toFixed(1)}/${maxS}`, anCls(x.avg_norm))}${anTrendPill(x.trend)}</div>
        </div>
        <div class="bar"><i style="width:${Math.max(4, Math.min(100, val)).toFixed(1)}%;background:var(--${c})"></i></div>
        <div class="row between an-meta">
          <span class="muted">${x.feeding_count}× bewertet${x.refusal_count ? ` · ${anPct(x.refusal_rate)} Verweig.` : ''}${ft('vomit') && x.vomit_hits ? ` · <span class="neg">${x.vomit_hits}× Spucken (12 h)</span>` : ''}</span>
          ${harmBadge}
        </div>
      </div>`;
    }).join('');
  }
  return cardInfo('Sorten-Ranking & Harmonie', 'ranking', body);
}

function vAnHeatmap(d) {
  const hm = d.heatmap;
  if (!hm || !hm.total_count) {
    return cardInfo('Tageszeit- & Wochentags-Heatmap', 'heatmap', '<p class="muted">Noch keine Fütterungen mit gültigem Zeitstempel im Zeitraum.</p>');
  }
  const byKey = {};
  (hm.cells || []).forEach(c => { byKey[`${c.weekday}|${c.slot}`] = c; });
  const sel = S.an.hmCell;

  let grid = `<div class="hm-grid" role="grid" aria-label="Tageszeit- und Wochentags-Heatmap">
    <div class="hm-hd"></div>${AN_SLOTS.map(([, lbl, hrs]) => `<div class="hm-hd"><b>${lbl}</b><small>${hrs}</small></div>`).join('')}`;
  AN_WD.forEach((wdLbl, wdIdx) => {
    grid += `<div class="hm-wd">${wdLbl}</div>`;
    AN_SLOTS.forEach(([sid, slbl]) => {
      const cell = byKey[`${wdIdx}|${sid}`] || { count: 0 };
      const key = `${wdIdx}|${sid}`;
      const cls = cell.count === 0 ? 'hm-empty' : `hm-${anCls(cell.avg_norm)}${cell.low_sample ? ' hm-low' : ''}`;
      const active = sel === key ? ' on' : '';
      const label = cell.count === 0
        ? `${wdLbl} ${slbl}: keine Einträge`
        : `${wdLbl} ${slbl}: Ø ${cell.avg_score.toFixed(1)}, ${cell.count} Einträge, Verweigerung ${anPct(cell.refusal_rate)}`;
      grid += `<button type="button" class="hm-cell ${cls}${active}" data-a="hmcell" data-v="${key}" aria-label="${esc(label)}">
        <b>${cell.count ? cell.avg_score.toFixed(1) : '–'}</b>
        <small>${cell.count ? cell.count + '×' + (cell.low_sample ? ' ·' : '') : ''}</small>
      </button>`;
    });
  });
  grid += '</div>';

  let detail = '';
  if (sel && byKey[sel]) {
    const c = byKey[sel];
    const [wIdx, sid] = sel.split('|');
    const slotInfo = AN_SLOTS.find(x => x[0] === sid) || ['', sid, ''];
    if (c.count === 0) {
      detail = `<div class="infobox an-hm-det"><b>${AN_WD[+wIdx]}, ${slotInfo[1]} (${slotInfo[2]} Uhr):</b> Keine Einträge.</div>`;
    } else {
      detail = `<div class="infobox an-hm-det"><b>${AN_WD[+wIdx]}, ${slotInfo[1]} (${slotInfo[2]} Uhr):</b> ${c.count} Einträge · Ø ${c.avg_score.toFixed(2)} (${anPct(c.avg_norm)}) · Verweigerung ${anPct(c.refusal_rate)}${c.low_sample ? ' · <i>Geringe Fallzahl (&lt; 3)</i>' : ''}</div>`;
    }
  } else {
    detail = '<p class="muted fine">Tippe auf eine Zelle für Details. Gestrichelte Zellen mit „·“ haben weniger als 3 Einträge.</p>';
  }
  return cardInfo('Tageszeit- & Wochentags-Heatmap', 'heatmap', grid + detail);
}

function vAnFatigue(d) {
  const f = d.fatigue;
  if (!f || !f.sample_size) {
    return cardInfo('Ermüdungseffekt / Abwechslung', 'fatigue', '<p class="muted">Noch keine Fütterungen im Zeitraum.</p>');
  }
  const maxS = d.scale ? d.scale.max_score : NR();
  let body = '';
  if (f.insufficient_data) {
    body += `<div class="infobox">Noch zu wenig direkte Wiederholungen für eine belastbare Auswertung (${f.repeat_sample_size} Folgemahlzeiten von ${f.sample_size} gesamt; mind. ${f.min_sample} Erst- und ${f.min_sample} Folgemahlzeiten nötig).</div>`;
  } else {
    const dn = f.fatigue_delta_norm || 0;
    const ds = f.fatigue_delta || 0;
    const sign = ds > 0 ? '+' : '';
    const verdict = dn <= -0.05 ? ['Abwechslung lohnt sich', 'bad'] : dn >= 0.05 ? ['Wiederholung kommt gut an', 'good'] : ['Kaum Ermüdungseffekt', 'ok'];
    body += `<div class="row between an-fat-head">
      <div><b class="big">${sign}${ds.toFixed(2)} Punkte</b><div class="muted fine" style="margin:2px 0 0">Wiederholung (2+×) vs. frisch (1×) · ${f.sample_size} Einträge</div></div>
      ${pill(verdict[0], verdict[1])}
    </div>`;
  }

  if (f.by_streak && f.by_streak.length) {
    body += `<div class="an-streaks">${f.by_streak.map(s => {
      const c = anCls(s.avg_norm);
      return `<div class="rk">
        <div class="row between"><span><b>${esc(s.streak)}× in Folge</b> <span class="muted">(${s.count}×${s.low_sample ? ', wenig Daten' : ''})</span></span>${pill(`Ø ${s.avg_score.toFixed(2)}/${maxS}`, c)}</div>
        <div class="bar"><i style="width:${Math.max(4, s.avg_norm * 100).toFixed(1)}%;background:var(--${c})"></i></div>
      </div>`;
    }).join('')}</div>`;
  }
  if (f.by_brand && !f.by_brand.insufficient_data && f.by_brand.fatigue_delta != null) {
    const bs = f.by_brand.fatigue_delta;
    body += `<p class="muted fine">Marken-Wiederholung: ${bs > 0 ? '+' : ''}${bs.toFixed(2)} Punkte (${f.by_brand.repeat_sample_size} Folgemahlzeiten derselben Marke).</p>`;
  }
  return cardInfo('Ermüdungseffekt / Abwechslung', 'fatigue', body);
}

function vAnBrands(d) {
  const list = d.brands || [];
  const maxS = d.scale ? d.scale.max_score : NR();
  const consLabel = { high: ['sehr konstant', 'good'], medium: ['mittel', 'ok'], low: ['schwankend', 'bad'], insufficient: ['wenig Daten', 'neutral'] };
  const body = !list.length
    ? '<p class="muted">Noch keine Marken-Daten im gewählten Zeitraum.</p>'
    : list.map(b => {
      const [clbl, ccls] = consLabel[b.consistency] || consLabel.insufficient;
      return `<div class="rk an-brand">
        <div class="row between top">
          <div class="grow"><b>${esc(b.manufacturer_name)}</b><div class="muted fine" style="margin:2px 0 0">${b.food_count} ${b.food_count === 1 ? 'Sorte' : 'Sorten'} · ${b.feeding_count}× bewertet</div></div>
          <div class="row an-pills">${pill(`Ø ${b.avg_score.toFixed(1)}/${maxS}`, anCls(b.avg_norm))}${pill(clbl, ccls)}</div>
        </div>
        <div class="bar"><i style="width:${Math.max(4, b.avg_norm * 100).toFixed(1)}%;background:var(--${anCls(b.avg_norm)})"></i></div>
        <div class="muted fine" style="margin-top:4px">Streuung ±${b.std_dev_score.toFixed(2)} · Verweigerung ${anPct(b.refusal_rate)}${ft('vomit') && b.vomit_hits ? ` · <span class="neg">${b.vomit_hits}× Spucken (12 h)</span>` : ''}</div>
      </div>`;
    }).join('');
  return cardInfo('Hersteller- & Marken-Benchmark', 'brands', body, '', 'an-brands');
}

function vAnRotation(d) {
  const rot = d.rotation;
  if (!rot) return '';
  const maxS = d.scale ? d.scale.max_score : NR();
  const vi = rot.variety_index;
  const cov = rot.coverage_ratio != null ? `${rot.catalog_foods_used}/${rot.total_catalog_foods}` : '–';
  const covPct = rot.coverage_ratio != null ? anPct(rot.coverage_ratio) : '–';

  let body = `<div class="kpis an-kpis">
    <div class="card flat"><b>${vi != null ? Math.round(vi) : '–'}</b><span class="muted">Abwechslungs-Index</span></div>
    <div class="card flat"><b>${esc(cov)}</b><span class="muted">Katalog (${esc(covPct)})</span></div>
    <div class="card flat"><b>${rot.unique_foods_used}</b><span class="muted">Genutzte Sorten</span></div>
  </div>`;

  const ov = (rot.overdue_foods || []).slice(0, 8);
  if (ov.length) {
    body += `<div class="lbl" style="margin-top:12px">Überfällige Sorten (≥ ${rot.overdue_days} Tage nicht gefüttert)</div>
      <div class="rows">${ov.map(x => `<div class="li">
        <span class="grow">
          <b>${esc(x.food_name)}</b> <span class="muted">· ${esc(x.manufacturer_name)}</span>
          <small class="muted">vor ${x.days_since_last_fed} Tagen · zuletzt ${x.last_rating.toFixed(1)}/${maxS}${ft('vomit') && x.vomit_hits ? ` · <span class="neg">${x.vomit_hits}× Spucken</span>` : ''}</small>
        </span>
        ${pill(`Ø ${x.avg_score.toFixed(1)}`, anCls(x.avg_norm))}
      </div>`).join('')}</div>`;
  } else {
    body += `<p class="muted fine">Aktuell keine überfälligen Sorten (Schwelle: ${rot.overdue_days} Tage).</p>`;
  }
  return cardInfo('Rotations-Compliance & Abwechslung', 'rotation', body);
}

/* ---------- Sorten-Detailansicht (Modus "Futter") ---------- */
function vStatsFood(behaviorEntry) {
  const kind = S.an.kind;
  const ms = statsFoodCatalog(kind);
  const lblMan = 'Hersteller';
  const lblFood = kind === 'snack' ? 'Snack' : kind === 'drink' ? 'Getränk' : 'Sorte';
  if (!ms.length) return card('', empty('bowl', 'Noch keine Sorten', 'Lege im Katalog zuerst Hersteller und Sorten an.', ''));

  let m = ms.find(x => x.name === S.an.man);
  if (!m) { m = ms.find(x => x.fedTotal > 0) || ms[0]; S.an.man = m.name; }
  let f = m.foods.find(x => x.name === S.an.food);
  if (!f) { f = m.foods.find(x => x.count > 0) || m.foods[0]; S.an.food = f.name; }

  let o = card('Auswahl',
    field(lblMan, `<select data-b="an.man" data-ch="anman">${ms.map(x => `<option value="${esc(x.name)}" ${x.name === m.name ? 'selected' : ''}>${esc(x.name)}${x.fedTotal ? ` (${x.fedTotal}×)` : ''}</option>`).join('')}</select>`) +
    field(lblFood, `<select data-b="an.food" data-ch="anfood">${m.foods.map(x => `<option value="${esc(x.name)}" ${x.name === f.name ? 'selected' : ''}>${esc(x.name)}${x.count ? ` (${x.count}×)` : ''}</option>`).join('')}</select>`));

  const batches = anFilterBatches().filter(b => b.man === m.name && b.food === f.name);
  const histNames = new Set();
  batches.forEach(b => Object.keys(b.cats).forEach(n => histNames.add(n)));
  const petNames = [...new Set([...CATS.map(c => c.name), ...(HD ? [] : [...histNames])])];

  const vomitHitsByCat = {};
  let totalVomitHits = 0;
  if (ft('vomit')) {
    V.filter(rel).forEach(v => {
      const matched = lk(v).some(b => (kind === 'all' || b.kind === kind) && b.man === m.name && b.food === f.name);
      if (!matched) return;
      totalVomitHits++;
      if (v.cat === 'Unbekannt') {
        petNames.forEach(n => { if (batches.some(b => n in b.cats && b.ts <= v.ts && v.ts - b.ts <= 12 * H)) vomitHitsByCat[n] = (vomitHitsByCat[n] || 0) + 1; });
      } else {
        vomitHitsByCat[v.cat] = (vomitHitsByCat[v.cat] || 0) + 1;
      }
    });
  }

  const allRatings = [];
  const perPet = petNames.map(name => {
    const vals = [];
    batches.forEach(b => { if (name in b.cats) { vals.push(b.cats[name]); allRatings.push(b.cats[name]); } });
    const avg = vals.length ? avgOf(vals) : null;
    return { name, cat: catByName(name), n: vals.length, avg, vomit: vomitHitsByCat[name] || 0 };
  }).sort((a, b) => {
    if (a.n && !b.n) return -1;
    if (!a.n && b.n) return 1;
    if (a.n && b.n && b.avg !== a.avg) return b.avg - a.avg;
    return a.name.localeCompare(b.name, LOCALE(), { sensitivity: 'base' });
  });

  const overallAvg = allRatings.length ? avgOf(allRatings) : null;
  const triedCount = perPet.filter(x => x.n > 0).length;
  const bRank = ((behaviorEntry && behaviorEntry.data && behaviorEntry.data.food_ranking) || [])
    .find(x => x.manufacturer_name === m.name && x.food_name === f.name);

  o += `<div class="kpis">
    <div class="card"><b>${overallAvg != null ? overallAvg.toFixed(1) : '–'}</b><span class="muted">Ø von ${NR()}</span></div>
    <div class="card"><b>${batches.length}</b><span class="muted">Fütterungen</span></div>
    <div class="card"><b>${triedCount}/${perPet.length}</b><span class="muted">Tiere</span></div>
    ${bRank ? `<div class="card"><b>${Math.round(bRank.harmony_score)}</b><span class="muted">Harmonie</span></div>` : ''}
    ${ft('vomit') ? `<div class="card"><b>${totalVomitHits}</b><span class="muted">Spucken (12 h)</span></div>` : ''}
  </div>`;

  const trendLine = bRank ? `<div class="row between" style="margin-bottom:10px"><span class="muted">Geschmacks-Trend</span>${anTrendPill(bRank.trend)}</div>` : '';
  const body = trendLine + (perPet.length ? perPet.map(x => {
    if (!x.n) {
      return `<div class="rk"><div class="row between nowrap"><span class="row nowrap">${av(x.cat || { name: x.name })}<b>${esc(x.name)}</b></span>${pill('Noch nicht gefüttert', 'neutral')}</div></div>`;
    }
    const c = x.avg >= NR() * 0.83 ? 'good' : x.avg >= NR() * 0.6 ? 'ok' : 'bad';
    const rInfo = rl(Math.round(x.avg));
    return `<div class="rk">
      <div class="row between nowrap"><span class="row nowrap">${av(x.cat || { name: x.name })}<b>${esc(x.name)}</b></span>${pill((rInfo.emoji ? rInfo.emoji + ' ' : '') + 'Ø ' + x.avg.toFixed(1) + ' · ' + esc(rInfo.label), c)}</div>
      <div class="bar"><i style="width:${(x.avg / NR() * 100).toFixed(1)}%;background:var(--${c})"></i></div>
      <span class="muted">${x.n}× gefüttert${ft('vomit') && x.vomit ? ` · <span class="neg">${x.vomit}× Spucken binnen 12 h</span>` : ''}</span>
    </div>`;
  }).join('') : '<p class="muted">Noch keine Tiere angelegt.</p>');

  o += cardInfo(`Akzeptanz: ${esc(m.name)} – ${esc(f.name)}`, 'fooddetail', body);
  return o;
}

/* ---------- Bestehende Matrix & Radar ---------- */
function vAnMatrixAndRadar() {
  let o = '';
  const filteredB = anFilterBatches();
  const mx = {}, pair = new Set(), cs = CATS.map(c => c.name);
  filteredB.forEach(b => Object.entries(b.cats).forEach(([c, r]) => { const m = mx[b.food] = mx[b.food] || {}; (m[c] = m[c] || []).push(r); }));
  V.filter(rel).forEach(v => lk(v).forEach(b => {
    if (S.an.kind !== 'all' && b.kind !== S.an.kind) return;
    Object.keys(b.cats).forEach(c => { if (v.cat === c || v.cat === 'Unbekannt') pair.add(b.food + '|' + c); });
  }));
  const rows = Object.entries(mx).sort((x, y) => avgOf(Object.values(y[1]).flat()) - avgOf(Object.values(x[1]).flat()));
  o += cardInfo('Akzeptanz-Matrix (Wer frisst was?)', 'matrix',
    `<p class="muted">Durchschnittliche Bewertung pro Tier. Markiert = futterrelevantes Spucken binnen 12 h.</p>${rows.length ? `<div class="scrollx"><table class="tbl"><thead><tr><th>Sorte</th>${cs.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(([k, m]) => `<tr><td><b>${esc(k)}</b></td>${cs.map(c => m[c] ? `<td>${pill('Ø ' + avgOf(m[c]).toFixed(1) + ' (' + m[c].length + '×)' + (pair.has(k + '|' + c) ? ' !' : ''), 'r' + rc(Math.round(avgOf(m[c]))))}</td>` : '<td class="muted">–</td>').join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Noch keine Daten.</p>'}`);

  if (ft('vomit')) {
    const tc = {};
    const days = S.an.days || 'all';
    const cutoff = days !== 'all' ? Date.now() - Number(days) * 864e5 : 0;
    V.filter(v => rel(v) && (!cutoff || v.ts >= cutoff) && (S.an.cat === 'all' || v.cat === S.an.cat || v.cat === 'Unbekannt')).forEach(v =>
      new Set(lk(v).filter(b => (S.an.kind === 'all' || b.kind === S.an.kind) && (S.an.cat === 'all' || S.an.cat in b.cats)).map(b => b.food)).forEach(f => { tc[f] = (tc[f] || 0) + 1; })
    );
    const tr = Object.entries(tc).sort((x, y) => y[1] - x[1]);
    o += cardInfo('Unverträglichkeits-Radar', 'radar',
      `<p class="muted">Was lag in den 12 h vor futterrelevantem Spucken im Napf? Haarballen und Galle/Gras werden herausgefiltert.</p>${tr.length ? tr.map(([k, n]) => `<div class="warnbox row between"><span>${esc(k)}</span><b>${n}× vor Spucken gefüttert</b></div>`).join('') : '<p class="muted">Bisher wurde keine Sorte vor futterrelevantem Spucken gefunden.</p>'}`);
  }
  return o;
}

/* ---------- Hauptansicht Auswertung ---------- */
function vStats() {
  const baseKs = ['food', 'snack', 'drink'].filter(ft);
  const ks = baseKs.length > 1 ? [...baseKs, 'all'] : baseKs;
  if (ks.length && !ks.includes(S.an.kind)) S.an.kind = ks[0];
  const mode = S.an.mode === 'food' ? 'food' : 'pet';
  const KN = { food: 'Futter', snack: 'Snacks', drink: 'Getränke', all: 'Alle' };

  let o = seg([['pet', 'Auswertung', 'chart'], ['food', 'Sorte', 'bowl']], mode, 'anm');
  o += `<div class="filters an-filters">
    <div class="chips scroll">${ks.map(k => chip('ank', k, S.an.kind === k, KN[k])).join('')}</div>
    <div class="chips scroll">${AN_DAYS.map(([v, l]) => chip('andays', v, (S.an.days || '30') === v, l)).join('')}</div>
    ${mode === 'pet' ? `<div class="chips scroll">${chip('anc', 'all', S.an.cat === 'all', 'Alle Tiere')}${CATS.map(c => achip(c.name, S.an.cat === c.name, 'anc')).join('')}</div>` : ''}
    ${HD ? '<p class="muted fine" style="margin:2px 0 0">Gelöschte Tiere sind ausgeblendet (einstellbar im Verlauf).</p>' : ''}
  </div>`;

  const entry = anGet(anCurrentOpts());
  if (entry && entry.localOnly) {
    o += anLocalOnlyCard();
  } else {
    o += anOfflineBanner(entry);
  }

  if (mode === 'food') return o + vStatsFood(entry);

  if (entry && entry.data) {
    const d = entry.data;
    const sum = d.summary || {};
    const maxS = d.scale ? d.scale.max_score : NR();
    const overallTrend = d.trends && d.trends.overall;
    const trendVal = overallTrend && overallTrend.symbol
      ? `${overallTrend.symbol}${overallTrend.delta_score != null && overallTrend.direction !== 'stable' ? ' ' + (overallTrend.delta_score > 0 ? '+' : '') + overallTrend.delta_score.toFixed(1) : ''}`
      : (overallTrend && overallTrend.direction === 'new' ? 'Neu' : '–');

    o += `<div class="kpis an-kpis-main">
      <div class="card"><b>${sum.feeding_count || 0}</b><span class="muted">Bewertungen</span></div>
      <div class="card"><b>${sum.avg_score != null ? sum.avg_score.toFixed(1) : '–'}</b><span class="muted">Ø von ${maxS}</span></div>
      <div class="card"><b>${d.harmony && d.harmony.overall_score != null ? Math.round(d.harmony.overall_score) : '–'}</b><span class="muted">Harmonie</span></div>
      <div class="card"><div class="row between nowrap" style="justify-content:center;gap:4px"><b>${esc(trendVal)}</b>${anInfoBtn('trend', 'Geschmacks-Trend')}</div><span class="muted">Trend (${d.trends ? d.trends.window_days : 30} T.)</span></div>
    </div>`;

    o += vAnRanking(d);
    o += vAnHeatmap(d);
    o += vAnFatigue(d);
    o += vAnBrands(d);
    o += vAnRotation(d);
  } else if (entry && entry.loading && !entry.localOnly) {
    o += card('Verhaltens-Analytics', '<p class="muted">Auswertung wird geladen …</p>');
  } else {
    // Basis-Auswertung (Lokalmodus oder offline ohne gecachten Behavior-Stand)
    const Q = rankLocal(), n = Q.reduce((a, x) => a + x.n, 0), avg = n ? Q.reduce((a, x) => a + x.s, 0) / n : 0;
    o += `<div class="kpis"><div class="card"><b>${n}</b><span class="muted">Mahlzeiten</span></div><div class="card"><b>${avg.toFixed(1)}</b><span class="muted">Ø von ${NR()}</span></div>${ft('vomit') ? `<div class="card"><b>${V.filter(rel).length}/${V.length}</b><span class="muted">Futter-Spucken</span></div>` : ''}</div>`;
    o += card('Ranking der Sorten', Q.map((x, i) => {
      const c = x.avg >= NR() * 0.83 ? 'good' : x.avg >= NR() * 0.6 ? 'ok' : 'bad';
      return `<div class="rk"><div class="row between"><b>${i + 1}. ${esc(x.k)}</b>${pill('Ø ' + x.avg.toFixed(1), c)}</div><div class="bar"><i style="width:${x.avg / NR() * 100}%;background:var(--${c})"></i></div><span class="muted">${x.n}× gefüttert${x.h ? ` · <span class="neg">${x.h}× Spucken binnen 12 h</span>` : ''}</span></div>`;
    }).join('') || '<p class="muted">Keine Daten.</p>');
  }

  o += vAnMatrixAndRadar();
  return o;
}

/* ---------- Aktionen ---------- */
A.anm = d => { S.an.mode = d.v; };
A.ank = d => { S.an.kind = d.v; S.an.man = ''; S.an.food = ''; S.an.hmCell = null; };
A.anc = d => { S.an.cat = d.v; S.an.hmCell = null; };
A.andays = d => { S.an.days = d.v; S.an.hmCell = null; };
A.ansort = d => { S.an.sort = d.v; };
A.anman = v => { S.an.man = v; S.an.food = ''; };
A.anfood = () => {};
A.hmcell = d => { S.an.hmCell = S.an.hmCell === d.v ? null : d.v; };
A.aninfo = d => {
  const info = AN_INFO[d.k];
  if (!info) return false;
  showInfo(info.title, info.lines, info.formula || '');
  return false;
};
A.anbrands = d => {
  S.tab = 'hist';
  S.hist = 'stats';
  S.an.mode = 'pet';
  if (d && d.kind) S.an.kind = d.kind;
  S.more = '';
  setTimeout(() => {
    const el = $('#an-brands');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 120);
};
