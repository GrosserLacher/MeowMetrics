/* local/reminders.js – Berechnung der Erinnerungen (Port von app/push.py). Reine Funktionen ohne Zugriff auf Datenbank, Uhr oder Gerät.
   Texte und Konstanten kommen aus reminders-assets.js (GENERIERT aus push.py).

   Eingabe "data" (Form wie /api/bootstrap):
     profiles[]      {id, name, species, birthday}
     feedings[]      {batch_id, id, kind, timestamp}
     vaccinations[]  {id, cat_id, vaccine_name, date_given, valid_until, planned_date}
     treatments[]    {id, cat_id, cat_name, title, start_timestamp, interval_hours, is_active, logs[{timestamp}]}
   "nowLocal":  Ortszeit als Text 'YYYY-MM-DDTHH:MM[:SS]' (ohne Zeitzone), "nowEpoch": Unix-Sekunden (nur für Behandlungen).
   "state" (optional): bereits gesendete Erinnerungen
     sentSlots[]  'YYYY-MM-DD|<minuten>'      Futter-Erinnerungen
     vacSent[]    '<id>|<stufe>'              Impfungen (geplante Impfungen: Stufe + 1000, wie in push.py)
     treatSent{}  {<id>: {ref, sentAt}}       Behandlungen (sentAt in Unix-Sekunden)
   "features": {push, food, vaccination, treatment}, fehlende Schlüssel gelten als aktiv (wie features.py). */
(function (root) {
  'use strict';
  const R = root.LOCAL_REMINDERS;
  if (!R) throw new Error('reminders-assets.js muss vor reminders.js geladen werden');
  const C = R.const;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  /* ---------- Zeit-Helfer (alles "naiv": Ortszeit als UTC-Sekunden gerechnet) ---------- */
  const p2 = (n) => String(n).padStart(2, '0');
  const RX_DT = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/;
  const RX_D = /^(\d{4})-(\d{2})-(\d{2})$/;
  /* Sekunden seit 1970 (naiv) oder null bei ungültigem Text (wie ValueError bei datetime.fromisoformat) */
  function wall(s) {
    const m = RX_DT.exec(String(s || ''));
    if (!m) return null;
    const t = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) / 1000;
    const d = new Date(t * 1000);
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] && d.getUTCHours() === +m[4] ? t : null;
  }
  function parseDate(s) {
    const m = RX_D.exec(String(s || ''));
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? { y: +m[1], m: +m[2], d: +m[3] } : null;
  }
  const dayNum = (o) => Math.round(Date.UTC(o.y, o.m - 1, o.d) / 864e5);
  const fromDayNum = (n) => { const d = new Date(n * 864e5); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; };
  const addDays = (o, n) => fromDayNum(dayNum(o) + n);
  const iso = (o) => `${String(o.y).padStart(4, '0')}-${p2(o.m)}-${p2(o.d)}`;
  const splitLocal = (nowLocal) => {
    const m = RX_DT.exec(nowLocal);
    if (!m) throw new Error('nowLocal ungültig: ' + nowLocal);
    return { date: { y: +m[1], m: +m[2], d: +m[3] }, min: +m[4] * 60 + +m[5] };
  };
  /* Python round(): Halbe Werte gehen zur geraden Zahl */
  function pyRound(x) {
    const f = Math.floor(x), d = x - f;
    return d < 0.5 ? f : d > 0.5 ? f + 1 : (f % 2 === 0 ? f : f + 1);
  }
  /* Python str.format für {name}-Platzhalter */
  const fmt = (s, f) => s.replace(/\{(\w+)\}/g, (_, k) => String(f[k]));
  /* FNV-1a über UTF-8, identisch zu push.pick() */
  const ENC = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  function pick(seed, options) {
    let h = 2166136261;
    const bytes = ENC ? ENC.encode(seed) : Buffer.from(seed, 'utf8');
    for (const b of bytes) h = Math.imul(h ^ b, 16777619) >>> 0;
    return options[h % options.length];
  }
  const feat = (features, k) => !features || features[k] !== false;
  const lg = (tbl, lang) => tbl[tbl[lang] ? lang : 'de'];

  /* ---------- Nachrichten ---------- */
  const APP = () => root.APP_NAME || '';
  function feedingMessage(lang, avg) {
    const [title, body] = lg(R.feed, lang);
    return { title, body: fmt(body, { t: `${p2(Math.floor(avg / 60))}:${p2(avg % 60)}` }), url: '/', tag: 'feeding-reminder', app: APP() };
  }
  const ageWords = (lang, y) => (lang === 'en' ? `${y} year${y === 1 ? '' : 's'}` : `${y} ${y === 1 ? 'Jahr' : 'Jahre'}`);
  function bdayOn(b, year) {   // 29.02. wird in Nicht-Schaltjahren auf den 28.02. gelegt
    const t = new Date(Date.UTC(year, b.m - 1, b.d));
    return t.getUTCMonth() === b.m - 1 ? { y: year, m: b.m, d: b.d } : { y: year, m: 2, d: 28 };
  }
  function birthdayMessage(lang, kind, name, species, years, on, catId) {
    const pool = lg(R.bday, lang)[kind];
    const opts = pool.any.concat(species === 'cat' || species === 'dog' ? (pool[species] || []) : []);
    const [title, body] = pick(`${catId}:${kind}:${on.y}`, opts);
    const f = { name, age: ageWords(lang, years), years, date: lang === 'en' ? `${MONTHS[on.m - 1]} ${p2(on.d)}` : `${p2(on.d)}.${p2(on.m)}.` };
    return { title: fmt(title, f), body: fmt(body, f), url: '/', tag: `birthday-${kind}-${catId}`, app: APP() };
  }
  const dFull = (lang, o) => (lang === 'en' ? iso(o) : `${p2(o.d)}.${p2(o.m)}.${o.y}`);
  function vaccinationMessage(lang, stage, vaccine, name, until, days, catId) {
    const [title, body] = pick(`vac:${catId}:${vaccine}:${stage}:${iso(until)}`, lg(R.vac, lang)[stage]);
    const f = { vaccine, name, date: dFull(lang, until), days: Math.max(days, 0) };
    return { title: fmt(title, f), body: fmt(body, f), url: '/', tag: `vaccination-${catId}-${stage}`, app: APP() };
  }
  function planMessage(lang, stage, vaccine, name, planned, days, catId) {
    const [title, body] = pick(`vacplan:${catId}:${vaccine}:${stage}:${iso(planned)}`, lg(R.plan, lang)[stage]);
    const f = { vaccine, name, date: dFull(lang, planned), days: Math.max(days, 0) };
    return { title: fmt(title, f), body: fmt(body, f), url: '/', tag: `vaccination-plan-${catId}-${stage}`, app: APP() };
  }
  function treatmentMessage(lang, name, title, tid, n) {
    const L = lg(R.treat, lang), [t, b] = L[n % L.length];
    return { title: fmt(t, { name, title }), body: fmt(b, { name, title }), url: '/', tag: `treatment-${tid}`, app: APP() };
  }
  function fmtStock(h, lang) {
    const v = Math.max(0, Math.round(Number(h) || 0)), whole = Math.floor(v / 100), frac = v % 100;
    const sep = lang === 'de' ? ',' : '.';
    if (frac === 0) return String(whole);
    if (frac % 10 === 0) return `${whole}${sep}${frac / 10}`;
    return `${whole}${sep}${String(frac).padStart(2, '0')}`;
  }
  function inventoryMessage(lang, itemName, currentStockH, minStockH, foodId, quoteIdx) {
    const useLang = (R.inventory && R.inventory[lang]) ? lang : 'de';
    const pool = (R.inventory && R.inventory[useLang]) || [['Vorrat knapp! 🐾', '{item_name}: noch {current_stock} Stk. (Minimum: {min_stock}).']];
    const [t, b] = pool[(quoteIdx || 0) % pool.length];
    const f = { item_name: itemName, current_stock: fmtStock(currentStockH, useLang), min_stock: fmtStock(minStockH, useLang) };
    let body = fmt(b, f);
    if ((Number(currentStockH) || 0) <= 0 && R.inventoryEmpty && R.inventoryEmpty[useLang]) {
      body = `${fmt(R.inventoryEmpty[useLang], f)} ${body}`;
    }
    return { title: fmt(t, f), body, url: '/#inventory-shopping', tag: `inventory-low-${foodId || 0}`, app: APP() };
  }

  /* ---------- Fütterungszeiten ---------- */
  const isFood = (f) => (f.kind || 'food') === 'food';
  /* Übliche Fütterungszeiten (Minuten seit Mitternacht), nur Futter */
  function typicalSlots(data, nowLocal, days) {
    days = days || 30;
    const nw = wall(nowLocal), since = new Date((nw - days * 86400) * 1000).toISOString().slice(0, 16);
    const seen = new Set(), pts = [];
    for (const f of data.feedings || []) {
      if (!isFood(f) || !(f.timestamp >= since)) continue;
      const key = (f.batch_id == null || f.batch_id === '' ? f.id : f.batch_id) + '|' + f.timestamp;   // DISTINCT COALESCE(batch_id, id), timestamp
      if (seen.has(key)) continue;
      seen.add(key);
      const m = RX_DT.exec(f.timestamp);
      if (!m || wall(f.timestamp) === null) continue;
      pts.push([`${m[1]}-${m[2]}-${m[3]}`, +m[4] * 60 + +m[5]]);
    }
    if (!pts.length) return [];
    const active = new Set(pts.map((p) => p[0]));
    pts.sort((a, b) => a[1] - b[1]);   // stabil (wie Python)
    const clusters = [];
    let cur = [pts[0]];
    for (const p of pts.slice(1)) {
      if (p[1] - cur[cur.length - 1][1] > 90) { clusters.push(cur); cur = [p]; } else cur.push(p);
    }
    clusters.push(cur);
    const need = Math.max(3, Math.floor(0.4 * active.size + 0.5));
    return clusters.filter((cl) => new Set(cl.map((p) => p[0])).size >= need)
      .map((cl) => pyRound(cl.reduce((a, p) => a + p[1], 0) / cl.length)).sort((a, b) => a - b);
  }
  const hasFoodSince = (data, since) => (data.feedings || []).some((f) => isFood(f) && f.timestamp >= since);
  const sinceFor = (dateIso, avg) => { const s = Math.max(0, avg - 90); return `${dateIso}T${p2(Math.floor(s / 60))}:${p2(s % 60)}`; };

  function dueSlots(data, nowLocal, state) {
    const { date, min } = splitLocal(nowLocal), today = iso(date), sent = new Set((state && state.sentSlots) || []), out = [];
    for (const avg of typicalSlots(data, nowLocal)) {
      const fire = avg + C.delayMin;
      if (fire >= 1440 || !(fire <= min && min < fire + C.windowMin)) continue;
      if (sent.has(`${today}|${avg}`)) continue;
      if (hasFoodSince(data, sinceFor(today, avg))) continue;
      out.push(avg);
    }
    return out;
  }

  /* ---------- Geburtstage, Impfungen, Behandlungen ---------- */
  const inWindow = (min) => min >= C.bdayHour * 60 && min < C.bdayHour * 60 + C.bdayWindow;

  function dueBirthdays(data, nowLocal) {
    const { date, min } = splitLocal(nowLocal);
    if (!inWindow(min)) return [];
    const out = [], target = addDays(date, C.bdayAdvance);
    for (const c of data.profiles || []) {
      const b = parseDate(c.birthday);
      if (!b) continue;
      for (const [kind, on] of [['pre', target], ['day', date]]) {
        const years = on.y - b.y;
        if (years < 1 || iso(bdayOn(b, on.y)) !== iso(on)) continue;
        out.push({ slot: `bd-${kind}:${c.id}`, kind, id: c.id, name: c.name, species: c.species || 'cat', years, on });
      }
    }
    return out;
  }
  const catById = (data) => { const m = new Map(); for (const c of data.profiles || []) m.set(String(c.id), c); return m; };
  const vacSentSet = (state) => new Set((state && state.vacSent) || []);

  function dueVaccinations(data, nowLocal, state) {
    const { date, min } = splitLocal(nowLocal);
    if (!inWindow(min)) return [];
    const cats = catById(data), sent = vacSentSet(state), newest = new Map();
    for (const v of data.vaccinations || []) {
      if (!v.valid_until || !cats.has(String(v.cat_id))) continue;
      const key = v.cat_id + '|' + String(v.vaccine_name).trim().toLowerCase();
      if (!newest.has(key) || v.valid_until > newest.get(key).valid_until) newest.set(key, v);
    }
    const out = [];
    for (const v of newest.values()) {
      const until = parseDate(v.valid_until);
      if (!until) continue;
      const days = dayNum(until) - dayNum(date), reached = C.vacStages.filter((s) => days <= s);
      if (!reached.length || days < -7) continue;
      const stage = Math.min(...reached);
      if (sent.has(`${v.id}|${stage}`)) continue;
      out.push({ id: v.id, cat_id: v.cat_id, vaccine: v.vaccine_name, name: cats.get(String(v.cat_id)).name, until, days, stage, reached });
    }
    return out;
  }

  function duePlanned(data, nowLocal, state) {
    const { date, min } = splitLocal(nowLocal);
    if (!inWindow(min)) return [];
    const cats = catById(data), sent = vacSentSet(state), out = [];
    for (const v of data.vaccinations || []) {
      if (!v.planned_date || (v.date_given != null && v.date_given !== '') || !cats.has(String(v.cat_id))) continue;
      const planned = parseDate(v.planned_date);
      if (!planned) continue;
      const days = dayNum(planned) - dayNum(date), reached = C.planStages.filter((s) => days <= s);
      if (!reached.length || days < -7) continue;
      const stage = Math.min(...reached);
      if (sent.has(`${v.id}|${1000 + stage}`)) continue;
      out.push({ id: v.id, cat_id: v.cat_id, vaccine: v.vaccine_name, name: cats.get(String(v.cat_id)).name, planned, days, stage, reached });
    }
    return out;
  }

  /* Referenz einer Behandlung: letzter Eintrag bzw. Start (Textvergleich wie in push.py) */
  function treatRef(t) {
    const last = (t.logs || []).reduce((m, l) => (l.timestamp > m ? l.timestamp : m), '');
    return last > t.start_timestamp ? last : t.start_timestamp;
  }
  function activeTreatments(data) {
    return (data.treatments || []).filter((t) => t.is_active && t.interval_hours != null && t.cat_name != null && wall(treatRef(t)) !== null);
  }
  function dueTreatments(data, nowLocal, nowEpoch, state) {
    const nw = wall(nowLocal), out = [], ts = (state && state.treatSent) || {};
    for (const t of activeTreatments(data)) {
      const ref = treatRef(t), dueAt = wall(ref) + t.interval_hours * 3600;
      if (nw < dueAt) continue;
      const s = ts[t.id];
      if (s && s.ref === ref && nowEpoch - (s.sentAt || 0) < t.interval_hours * 3600) continue;
      out.push({ id: t.id, title: t.title, name: t.cat_name, ref });
    }
    return out;
  }

  /* ---------- Was würde push.py JETZT an dieses Gerät senden? ---------- */
  function due(data, nowLocal, opts) {
    opts = opts || {};
    const lang = opts.lang || 'de', fx = opts.features, st = opts.state || {};
    if (!feat(fx, 'push')) return [];
    const out = [], nowEpoch = opts.nowEpoch != null ? opts.nowEpoch : wall(nowLocal);
    if (feat(fx, 'food')) for (const avg of dueSlots(data, nowLocal, st)) out.push({ kind: 'feed', key: `feed|${nowLocal.slice(0, 10)}|${avg}`, ...feedingMessage(lang, avg) });
    for (const e of dueBirthdays(data, nowLocal)) out.push({ kind: 'bday', key: `${e.slot}|${e.on.y}`, ...birthdayMessage(lang, e.kind, e.name, e.species, e.years, e.on, e.id) });
    if (feat(fx, 'treatment')) for (const e of dueTreatments(data, nowLocal, nowEpoch, st)) out.push({ kind: 'treat', key: `treat|${e.id}|${e.ref}`, ...treatmentMessage(lang, e.name, e.title, e.id, e.id) });
    if (feat(fx, 'vaccination')) {
      for (const e of dueVaccinations(data, nowLocal, st)) out.push({ kind: 'vac', key: `vac|${e.id}|${e.stage}`, ...vaccinationMessage(lang, e.stage, e.vaccine, e.name, e.until, e.days, e.cat_id) });
      for (const e of duePlanned(data, nowLocal, st)) out.push({ kind: 'plan', key: `plan|${e.id}|${e.stage}`, ...planMessage(lang, e.stage, e.vaccine, e.name, e.planned, e.days, e.cat_id) });
    }
    return out;
  }

  /* ---------- Planung: wann soll welche Benachrichtigung erscheinen? ----------
     Ergebnis: [{at:'YYYY-MM-DDTHH:MM', immediate, ...Nachricht}] aufsteigend nach Zeit. "immediate" = Fenster läuft gerade, sofort zeigen.
     Die datumsbasierten Arten werden mit einer virtuellen Uhr (jeweils 09:00) durch dieselben due*-Funktionen gerechnet und merken sich
     dabei, welche Stufen schon "gesendet" wären (wie push_vac_sent). Futter: nur feedDays Tage voraus (die üblichen Zeiten ändern sich).
     treatDays: Vorausschau für Behandlungs-Intervalle (Standard: horizonDays); kurz halten, sonst verdrängen häufige Intervalle andere Alarme.
     Gilt nur für den übergebenen Datenstand; nach Änderungen neu berechnen. */
  function plan(data, nowLocal, opts) {
    opts = opts || {};
    const lang = opts.lang || 'de', fx = opts.features, horizon = opts.horizonDays != null ? opts.horizonDays : 30, feedDays = opts.feedDays != null ? opts.feedDays : 3;
    if (!feat(fx, 'push')) return [];
    const st = opts.state || {}, { date: d0, min: nowMin } = splitLocal(nowLocal), nw = wall(nowLocal);
    const nowEpoch = opts.nowEpoch != null ? opts.nowEpoch : nw, offset = nowEpoch - nw;
    const out = [], at = (d, m) => `${iso(d)}T${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
    const place = (d, m) => {   // Zeit an Tag d um Minute m; heute: vergangen -> null, laufendes Fenster -> sofort
      if (dayNum(d) > dayNum(d0) || m >= nowMin) return { at: at(d, m), immediate: false };
      return null;
    };
    const vacSent = new Set(st.vacSent || []);
    const stDay = { ...st, vacSent: [] };

    for (let k = 0; k <= horizon; k++) {
      const day = addDays(d0, k);
      // Datumsbasiert: 09:00 virtuell
      const virt = `${iso(day)}T${p2(C.bdayHour)}:00`;
      let when = place(day, C.bdayHour * 60);
      if (k === 0 && !when) when = nowMin < C.bdayHour * 60 + C.bdayWindow ? { at: nowLocal.slice(0, 16), immediate: true } : null;
      if (when) {
        for (const e of dueBirthdays(data, virt)) out.push({ ...when, kind: 'bday', key: `${e.slot}|${e.on.y}`, ...birthdayMessage(lang, e.kind, e.name, e.species, e.years, e.on, e.id) });
        if (feat(fx, 'vaccination')) {
          stDay.vacSent = [...vacSent];
          for (const e of dueVaccinations(data, virt, stDay)) {
            for (const s of e.reached) vacSent.add(`${e.id}|${s}`);
            out.push({ ...when, kind: 'vac', key: `vac|${e.id}|${e.stage}`, ...vaccinationMessage(lang, e.stage, e.vaccine, e.name, e.until, e.days, e.cat_id) });
          }
          stDay.vacSent = [...vacSent];
          for (const e of duePlanned(data, virt, stDay)) {
            for (const s of e.reached) vacSent.add(`${e.id}|${1000 + s}`);
            out.push({ ...when, kind: 'plan', key: `plan|${e.id}|${e.stage}`, ...planMessage(lang, e.stage, e.vaccine, e.name, e.planned, e.days, e.cat_id) });
          }
        }
      }
    }

    // Futter
    if (feat(fx, 'food')) {
      const slots = typicalSlots(data, nowLocal), sent = new Set(st.sentSlots || []);
      for (let k = 0; k <= feedDays; k++) {
        const day = addDays(d0, k);
        for (const avg of slots) {
          const fire = avg + C.delayMin;
          if (fire >= 1440) continue;
          let when;
          if (k === 0) {
            if (sent.has(`${iso(day)}|${avg}`) || hasFoodSince(data, sinceFor(iso(day), avg))) continue;
            when = nowMin < fire ? { at: at(day, fire), immediate: false } : nowMin < fire + C.windowMin ? { at: nowLocal.slice(0, 16), immediate: true } : null;
          } else when = { at: at(day, fire), immediate: false };
          if (when) out.push({ ...when, kind: 'feed', key: `feed|${iso(day)}|${avg}`, ...feedingMessage(lang, avg) });
        }
      }
    }

    // Behandlungen: erste Fälligkeit, danach alle interval_hours bis ein neuer Eintrag die Referenz ändert
    if (feat(fx, 'treatment')) {
      const ts = st.treatSent || {}, end = nw + (opts.treatDays != null ? opts.treatDays : horizon) * 86400;
      for (const t of activeTreatments(data)) {
        const ref = treatRef(t), iv = t.interval_hours * 3600, s = ts[t.id];
        let first = wall(ref) + iv;
        if (s && s.ref === ref) first = Math.max(first, (s.sentAt || 0) - offset + iv);
        let immediate = false;
        if (first < nw) { first = nw; immediate = true; }
        for (let tt = first, i = 0; tt <= end && i < 200; tt += iv, i++) {
          const iso16 = new Date(tt * 1000).toISOString().slice(0, 16);
          out.push({ at: iso16, immediate: immediate && i === 0, kind: 'treat', key: `treat|${t.id}|${ref}|${iso16}`, ...treatmentMessage(lang, t.cat_name, t.title, t.id, t.id) });
        }
      }
    }
    return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.key < b.key ? -1 : 1));
  }

  const api = { pick, pyRound, wall, typicalSlots, dueSlots, dueBirthdays, dueVaccinations, duePlanned, dueTreatments, due, plan,
    feedingMessage, birthdayMessage, vaccinationMessage, planMessage, treatmentMessage, inventoryMessage };
  root.MMReminders = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
