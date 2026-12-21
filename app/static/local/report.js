/* local/report.js – Bericht (HTML) und CSV im lokalen Modus. Übertragung von report.py und export_csv (main.py).
 CSS und Texte kommen aus report-assets.js (erzeugt au*s* report.py). */
(function (root) {
    const ALL_KINDS = ['food', 'snack', 'drink', 'meds', 'vomit', 'stool', 'finding', 'health', 'hgraph', 'vacc', 'treat'];
    const KIND_KEYS = ['food', 'snack', 'drink'];
    const COLORS = ['#f4b183', '#a8d5ba', '#b9a8e8', '#f2a7c3', '#9fcbe8', '#e8d08a'];
    const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');
    const pad = (n, w = 2) => String(n).padStart(w, '0');

    /* Zahlen formatieren wie Python (f"{x:.Nf}": exakte Hälften auf gerade Ziffer) */
    function fixed(x, nd) {
        const neg = x < 0 || Object.is(x, -0), s = Math.abs(x).toFixed(30), dot = s.indexOf('.');
        const ip = s.slice(0, dot), fp = s.slice(dot + 1), rest = fp.slice(nd);
        let n = BigInt(ip + fp.slice(0, nd));
        if (rest[0] > '5' || (rest[0] === '5' && /[1-9]/.test(rest.slice(1)))) n += 1n;
        else if (rest[0] === '5' && n % 2n === 1n) n += 1n;
        let str = n.toString().padStart(nd + 1, '0');
        if (nd) str = str.slice(0, -nd) + '.' + str.slice(-nd);
        return (neg ? '-' : '') + str;
    }
    const f1 = (x) => fixed(x, 1);
    function num(x, lang) {
        let s = fixed(x, 2).replace(/0+$/, '').replace(/\.$/, '');
        if (s === '' || s === '-0') s = '0';
        return lang === 'de' ? s.replace('.', ',') : s;
    }

    /* Datum und Zeit (naiv, ohne Zeitzone) */
    const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?)?$/;
    function mk(y, mo, d, H, M) {
        const dt = new Date(Date.UTC(2000, 0, 1));
        dt.setUTCFullYear(y, mo - 1, d);
        if (y < 1 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || H > 23 || M > 59) return null;
        return { y, mo, d, H, M, ms: dt.getTime() + (H * 3600 + M * 60) * 1000 };
    }
    function parseIso(s) { const m = ISO.exec(String(s == null ? '' : s)); return m ? mk(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0)) : null; }
    function strictDate(s) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s == null ? '' : s));
        const p = m && mk(+m[1], +m[2], +m[3], 0, 0);
        return p ? { ...p, iso: `${m[1]}-${m[2]}-${m[3]}` } : null;
    }
    const fmtStr = (p, f) => f.replace(/%([dmYHM])/g, (_, c) => ({ d: pad(p.d), m: pad(p.mo), Y: pad(p.y, 4), H: pad(p.H), M: pad(p.M) }[c]));
    const fmtDt = (s, t) => { const p = parseIso(s); return p ? fmtStr(p, t.dfmt) : (s || ''); };
    const fmtDate = (s, t) => { const p = strictDate(s); return p ? fmtStr(p, t.dshort) : '–'; };
    const isoMin = (ms) => { const d = new Date(ms); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
    const localMs = (p) => new Date(p.y, p.mo - 1, p.d, p.H, p.M).getTime();   // wie datetime.timestamp() für naive Zeiten

    function age(b, today, t) {
        let y = today.y - b.y, m = today.mo - b.mo;
        if (today.d < b.d) m -= 1;
        if (m < 0) { y -= 1; m += 12; }
        if (y < 0) return '';
        const w = (n, pair) => `${n} ${n === 1 ? pair[0] : pair[1]}`;
        if (y > 0) return w(y, t.years) + (m ? ', ' + w(m, t.months) : '');
        if (m > 0) return w(m, t.months);
        return w(Math.max(0, Math.round((today.ms - b.ms) / 864e5)), t.day_words);
    }

    function niceTicks(lo, hi, n = 4) {
        if (hi === lo) { lo -= 1; hi += 1; }
        const raw = (hi - lo) / n, mag = Math.pow(10, Math.floor(Math.log10(raw)));
        const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
        let v = Math.floor(lo / step + 1e-9) * step;
        const out = [];
        for (let i = 0; i < 30; i++) { out.push(+v.toFixed(6)); if (v >= hi - 1e-9) break; v += step; }
        return out;
    }

    function chart(pts, lang, band) {
        if (pts.length < 2) return '';
        const W = 360, H = 170, L = 40, R = 12, T = 12, B = 24;
        let t0 = pts[0][0] / 1000, t1 = pts[pts.length - 1][0] / 1000;
        if (t0 === t1) { t0 -= 43200; t1 += 43200; }
        const ys = pts.map((p) => p[1]);
        let lo = Math.min(...ys), hi = Math.max(...ys);
        if (band) { lo = Math.min(lo, band[0] - 0.2); hi = Math.max(hi, band[1] + 0.2); }
        const ticks = niceTicks(lo, hi), y0 = ticks[0], y1 = ticks[ticks.length - 1];
        const sx = (t) => L + (t - t0) / (t1 - t0) * (W - L - R), sy = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
        const longRange = (t1 - t0) > 3e7;
        const lab = (t) => {
            const d = new Date(t * 1000), mo = pad(d.getMonth() + 1), da = pad(d.getDate());
            return longRange ? mo + '/' + pad(d.getFullYear() % 100) : (lang === 'de' ? da + '.' + mo + '.' : mo + '-' + da);
        };
        const line = pts.map((p) => `${f1(sx(p[0] / 1000))},${f1(sy(p[1]))}`).join(' ');
        const last = pts[pts.length - 1], lx = sx(last[0] / 1000), ly = sy(last[1]);
        const out = [`<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">`];
        if (band) out.push(`<rect x="${L}" y="${f1(sy(band[1]))}" width="${W - L - R}" height="${f1(sy(band[0]) - sy(band[1]))}" fill="rgba(63,143,95,.14)"/>`);
        for (const v of ticks) {
            out.push(`<line x1="${L}" x2="${W - R}" y1="${f1(sy(v))}" y2="${f1(sy(v))}" stroke="#eddfd2" stroke-width="1"/>` +
            `<text x="${L - 5}" y="${f1(sy(v) + 3.5)}" text-anchor="end" font-size="10" fill="#85746a">${num(v, lang)}</text>`);
        }
        for (let i = 0; i < 4; i++) {
            const t = t0 + (t1 - t0) * i / 3, anchor = i === 0 ? 'start' : (i === 3 ? 'end' : 'middle');
            out.push(`<text x="${f1(sx(t))}" y="${H - 7}" text-anchor="${anchor}" font-size="10" fill="#85746a">${lab(t)}</text>`);
        }
        out.push(`<polygon points="${f1(sx(t0))},${f1(sy(y0))} ${line} ${f1(lx)},${f1(sy(y0))}" fill="#c8563a" opacity=".10"/>`);
        out.push(`<polyline fill="none" stroke="#c8563a" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="${line}"/>`);
        if (pts.length <= 45) pts.forEach((p) => out.push(`<circle cx="${f1(sx(p[0] / 1000))}" cy="${f1(sy(p[1]))}" r="2.8" fill="#fff" stroke="#c8563a" stroke-width="1.8"/>`));
        out.push(`<circle cx="${f1(lx)}" cy="${f1(ly)}" r="4.5" fill="#c8563a"/>` +
        `<text x="${f1(Math.min(lx, W - R - 3))}" y="${f1(ly - 8)}" text-anchor="end" font-size="11" font-weight="700" fill="#2d2420">${num(last[1], lang)}</text></svg>`);
        return out.join('');
    }
    const band = (name, unit, species) => (/temp/i.test(name) || unit === '°C') ? (species === 'dog' ? [37.5, 39.2] : [38.0, 39.2]) : null;
    const textColor = (hex) => { const n = parseInt(hex.slice(1), 16), lum = (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; return lum > 0.6 ? '#1d1a17' : '#fff'; };
    function avatar(letter, color, dog) {
        const ears = dog ? "<ellipse cx='8' cy='27' rx='5.5' ry='11' transform='rotate(12 8 27)'/><ellipse cx='44' cy='27' rx='5.5' ry='11' transform='rotate(-12 44 27)'/>"
        : "<polygon points='8,22 10,4 25,12'/><polygon points='44,22 42,4 27,12'/>";
        return `<svg class='av' viewBox='0 0 52 52' xmlns='http://www.w3.org/2000/svg' aria-hidden='true'><g fill='${color}'>${ears}` +
        `<circle cx='26' cy='29' r='21'/></g><text x='26' y='36' text-anchor='middle' font-size='22' font-weight='700' ` +
        `font-family='Inter,Helvetica,Arial,sans-serif' fill='${textColor(color)}'>${esc(letter)}</text></svg>`;
    }

    async function vomitLabel(q, key, lang) {
        const en = root.LOCAL_REPORT.enVomit;
        if (lang === 'en' && has(en, key)) return en[key];
        const r = await q.get('SELECT label FROM vomit_types WHERE key = ?', [key || 'food']);
        return r ? r.label : (key || '');
    }
    const ph = (arr) => arr.map(() => '?').join(',');

    async function build(q, P) {
        const AS = root.LOCAL_REPORT, TXT = AS.txt;
        const mixed = P.mode === 'mixed';
        const smap = {};
        for (const r of await q.all('SELECT key, value FROM settings')) smap[r.key] = r.value;
        const lang = has(TXT, P.lang) ? P.lang : (has(TXT, smap.language) ? smap.language : 'de');
        const t = { ...TXT[lang], ...AS.extra[lang] };
        const sel0 = new Set((P.kinds === undefined ? ALL_KINDS.join(',') : P.kinds).split(',').map((x) => x.trim()));
        let sel = ALL_KINDS.filter((k) => sel0.has(k));
        const AN_KEYS = ['trend', 'latency', 'fasting', 'ingredients', 'risk'];
        const anSel = new Set(P.analyses === undefined ? AN_KEYS : String(P.analyses).split(',').map((x) => x.trim()).filter((x) => AN_KEYS.includes(x)));
        if (!sel.length) sel = [...ALL_KINDS];
        const foodKinds = KIND_KEYS.filter((k) => sel.includes(k));
        const autoprint = P.autoprint === undefined ? 1 : +P.autoprint;

        // Zeitraum
        const nw = new Date(), wall = Date.UTC(nw.getFullYear(), nw.getMonth(), nw.getDate(), nw.getHours(), nw.getMinutes());
        const ymd = (ms) => { const d = new Date(ms); return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
        let d0, d1, start, end;
        const a0 = P.date_from && P.date_to ? strictDate(P.date_from) : null, a1 = P.date_from && P.date_to ? strictDate(P.date_to) : null;
        if (a0 && a1) {
            d0 = a0.iso; d1 = a1.iso;
            if (d0 > d1) [d0, d1] = [d1, d0];
            start = d0 + 'T00:00'; end = d1 + 'T23:59';
        } else {
            let days = P.days === undefined || isNaN(+P.days) ? 30 : Math.trunc(+P.days);
            days = Math.max(1, Math.min(3650, days));
            const st = wall - days * 864e5;
            d0 = ymd(st); d1 = ymd(wall);
            start = isoMin(st); end = d1 + 'T23:59';
        }
        const today = strictDate(ymd(wall));
        const nDays = Math.round((strictDate(d1).ms - strictDate(d0).ms) / 864e5) + 1;

        // Tiere
        const rows = await q.all('SELECT id, name, species, birthday, vet_clinic_id, attending_doctor, allergies, conditions, permanent_meds, lifestyle FROM cats ORDER BY sort, id');
        const clinics = new Map((await q.all('SELECT * FROM vet_clinics')).map((r) => [r.id, r]));
        const custom = new Map();
        for (const part of (P.cc || '').split(',')) { const m = /^(\d+)-([0-9a-fA-F]{6})$/.exec(part.trim()); if (m) custom.set(+m[1], '#' + m[2].toLowerCase()); }
        const ids = P.animals === undefined ? null : new Set(P.animals.split(',').map((x) => x.trim()).filter((x) => /^\d+$/.test(x)).map(Number));
        const pets = [];
        rows.forEach((r, i) => { if (ids === null || ids.has(r.id)) pets.push({ ...r, color: custom.get(r.id) || COLORS[i % 6] }); });
        const showUnknown = !!(+P.unknown) && (sel.includes('vomit') || sel.includes('stool'));
        const petNames = new Set(pets.map((p) => p.name));
        const isUnk = (n) => n === 'Unbekannt' || n === 'Unknown';

        // Daten
        const levels = new Map((await q.all('SELECT score, label, emoji FROM rating_levels')).map((r) => [r.score, [r.label, r.emoji || '']]));
        const top = ((await q.get('SELECT MAX(score) AS m FROM rating_levels')) || {}).m || 3;
        const feeds = new Map();
        if (foodKinds.length && pets.length) {
            for (const f of await q.all(`SELECT * FROM feedings WHERE COALESCE(kind,'food') IN (${ph(foodKinds)}) AND timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC, id DESC`, [...foodKinds, start, end])) {
                if (petNames.has(f.cat_name)) { const k = f.cat_name + '\u0000' + (f.kind || 'food'); if (!feeds.has(k)) feeds.set(k, []); feeds.get(k).push(f); }
            }
        }
        const medsBy = new Map();
        if (sel.includes('meds') && pets.length) {
            for (const m of await q.all('SELECT * FROM med_logs WHERE timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC, id DESC', [start, end])) {
                if (petNames.has(m.cat_name)) { if (!medsBy.has(m.cat_name)) medsBy.set(m.cat_name, []); medsBy.get(m.cat_name).push(m); }
            }
        }
        const stoolBy = new Map(), findBy = new Map();
        const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
        if ((sel.includes('stool') || sel.includes('finding')) && (pets.length || showUnknown)) {
            for (const f of await q.all('SELECT * FROM findings WHERE timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC, id DESC', [start, end])) {
                const key = isUnk(f.cat_name) ? '?' : f.cat_name;
                if (key !== '?' && !petNames.has(key)) continue;
                if (key === '?' && !showUnknown) continue;
                if (f.kind === 'stool' && sel.includes('stool')) push(stoolBy, key, f);
                else if (f.kind !== 'stool' && sel.includes('finding')) push(findBy, key, f);
            }
        }
        const vaccBy = new Map();
        if (sel.includes('vacc') && pets.length) {
            for (const v of await q.all(`SELECT * FROM vaccinations WHERE cat_id IN (${ph(pets)}) ORDER BY COALESCE(valid_until, '9999'), id`, pets.map((p) => p.id))) push(vaccBy, v.cat_id, v);
        }
        const treatBy = new Map();
        if (sel.includes('treat') && pets.length) {
            for (const tr of await q.all(`SELECT * FROM treatments WHERE cat_id IN (${ph(pets)}) AND start_timestamp <= ? AND (end_timestamp IS NULL OR end_timestamp >= ?) ORDER BY start_timestamp`, [...pets.map((p) => p.id), end, start])) {
                const logs = await q.all('SELECT timestamp, log_type, value_comment, created_by_name FROM treatment_logs WHERE treatment_id = ? ORDER BY timestamp, id', [tr.id]);
                push(treatBy, tr.cat_id, [tr, logs]);
            }
        }
        const vtypes = new Map((await q.all('SELECT key, emoji, relevant FROM vomit_types')).map((r) => [r.key, [r.emoji || '', !!r.relevant]]));
        const vt = (k) => vtypes.get(k) || ['', true];
        const vomits = new Map();
        if (sel.includes('vomit')) {
            for (const v of await q.all('SELECT * FROM vomits WHERE timestamp >= ? AND timestamp <= ? ORDER BY timestamp DESC', [start, end])) {
                if (petNames.has(v.cat_name) || (showUnknown && isUnk(v.cat_name))) push(vomits, isUnk(v.cat_name) ? '?' : v.cat_name, v);
            }
        }
        const mealsBefore = async (cat, ts) => {
            const p = parseIso(ts);
            if (!p) return [];
            const a = isoMin(p.ms - 12 * 36e5), b = isoMin(p.ms);
            const base = "SELECT timestamp, manufacturer_name, food_name FROM feedings WHERE COALESCE(kind,'food') IN ('food','snack') AND timestamp >= ? AND timestamp <= ? ";
            return cat === '?' ? q.all(base + 'ORDER BY timestamp DESC', [a, b]) : q.all(base + 'AND cat_name = ? ORDER BY timestamp DESC', [a, b, cat]);
        };
        let fields = [];
        const hvals = new Map(), hlast = new Map();
        if ((sel.includes('health') || sel.includes('hgraph')) && pets.length) {
            fields = await q.all('SELECT id, name, unit FROM health_fields WHERE hidden = 0 ORDER BY sort, id');
            for (const v of await q.all(`SELECT * FROM health_values WHERE cat_id IN (${ph(pets)}) AND ts >= ? AND ts <= ? ORDER BY ts`, [...pets.map((p) => p.id), start, end])) push(hvals, v.cat_id + ':' + v.field_id, v);
            for (const p of pets) for (const f of fields) {
                if (!hvals.has(p.id + ':' + f.id)) {
                    const r = await q.get('SELECT value, ts FROM health_values WHERE cat_id = ? AND field_id = ? ORDER BY ts DESC LIMIT 1', [p.id, f.id]);
                    if (r) hlast.set(p.id + ':' + f.id, r);
                }
            }
        }
        const vlabels = {}, meals = new Map();
        for (const lst of vomits.values()) for (const v of lst) { const k = v.vomit_type || 'food'; if (!(k in vlabels)) vlabels[k] = await vomitLabel(q, k, lang); }
        for (const [key, lst] of vomits) for (const v of lst) if (vt(v.vomit_type || 'food')[1]) meals.set(v.id, await mealsBefore(key, v.timestamp));

        // Spuck- & Unverträglichkeits-Analytics je Tier (analog zu app/report.py + app/analytics_intolerance.py)
        const intolByPet = new Map();
        if (sel.includes('vomit') && pets.length && AS.intolerance && anSel.size) {
            const IC = AS.intolerance;
            const normText = (s) => String(s || '').trim().toLowerCase()
                .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
                .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
            const ingDefs = IC.ingredients.map(([k, de, en, ps]) => [k, de, en, ps.map((p) => new RegExp(p))]);
            const extractTokens = (fn) => {
                const nt = normText(fn);
                if (!nt) return [];
                const out = [];
                for (const [k, de, en, rxs] of ingDefs) {
                    if (rxs.some((rx) => rx.test(nt))) out.push({ token: k, label: de, label_en: en });
                }
                return out.sort((a, b) => (a.token < b.token ? -1 : a.token > b.token ? 1 : 0));
            };
            const pyRound = (x, nd) => Number(fixed(x, nd));
            const wilsonLo = (succ, tr) => {
                if (tr <= 0 || succ <= 0) return 0.0;
                const p = Math.min(1, Math.max(0, succ / tr)), n = tr, z = 1.96, z2 = z * z;
                const denom = 1 + z2 / n, center = p + z2 / (2 * n), margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * n)) / n);
                return pyRound(Math.max(0, (center - margin) / denom) * 100, 1);
            };
            const relKeys = new Set((await q.all('SELECT key FROM vomit_types WHERE relevant = 1')).map((r) => r.key));
            if (!relKeys.size) { relKeys.add('food'); relKeys.add('other'); }
            const allF = (await q.all("SELECT id, cat_name, manufacturer_name, food_name, timestamp, COALESCE(kind,'food') AS kind FROM feedings ORDER BY timestamp ASC, id ASC"))
                .map((r) => ({ ...r, p: parseIso(r.timestamp), kind: (r.kind || 'food').toLowerCase() })).filter((r) => r.p);
            const allV = (await q.all("SELECT id, cat_name, COALESCE(vomit_type,'food') AS vomit_type, timestamp FROM vomits ORDER BY timestamp ASC, id ASC"))
                .map((r) => ({ ...r, p: parseIso(r.timestamp), relevant: relKeys.has(r.vomit_type || 'food') })).filter((r) => r.p);
            const winFromMs = parseIso(start).ms, winToMs = parseIso(end).ms;
            const anchorYmd = ymd(wall) < d1 ? ymd(wall) : d1;
            const anchorMs = parseIso(anchorYmd + 'T23:59').ms;
            const corrMs = IC.corrHours * 36e5, minS = IC.minSamples, fastH = IC.fastingHours;

            for (const pet of pets) {
                const pname = pet.name;
                const pAllF = allF.filter((f) => f.cat_name === pname);
                const pCorrF = pAllF.filter((f) => f.kind !== 'drink');
                const pMeals = pAllF.filter((f) => f.kind === 'food');
                const pAllV = allV.filter((v) => v.cat_name === pname);
                const winF = pCorrF.filter((f) => f.p.ms >= winFromMs && f.p.ms <= winToMs);
                const winVAll = pAllV.filter((v) => v.p.ms >= winFromMs && v.p.ms <= winToMs);
                const winVRel = winVAll.filter((v) => v.relevant);
                const lookF = pCorrF.filter((f) => f.p.ms >= winFromMs - corrMs && f.p.ms <= winToMs + 36e5);

                // Rolling 7 / 30 / 90 Tage (nur nicht-unbekannte relevante Ereignisse des Tieres)
                const relDts = pAllV.filter((v) => !isUnk(v.cat_name) && v.relevant && v.p.ms <= anchorMs).map((v) => v.p.ms);
                const allDts = pAllV.filter((v) => !isUnk(v.cat_name) && v.p.ms <= anchorMs).map((v) => v.p.ms);
                const c7 = relDts.filter((ms) => ms >= anchorMs - 7 * 864e5).length;
                const c30 = relDts.filter((ms) => ms >= anchorMs - 30 * 864e5).length;
                const c90 = relDts.filter((ms) => ms >= anchorMs - 90 * 864e5).length;
                const r7 = c90 > 0 ? pyRound(c7 / (c90 * 7 / 90), 2) : null;
                const r30 = c90 > 0 ? pyRound(c30 / (c90 * 30 / 90), 2) : null;
                const hasHist = pAllF.length > 0 || allDts.length > 0;
                let st = 'insufficient_data', ratio = null;
                if (c90 === 0) st = hasHist ? 'normal' : 'insufficient_data';
                else if (c90 >= 2) {
                    const use7 = c7 >= 2 && (r7 || 0) >= (r30 || 0);
                    ratio = use7 ? r7 : r30;
                    if ((c7 >= 2 && (r7 || 0) >= 2.0) || (c30 >= 3 && (r30 || 0) >= 2.0)) st = 'spike';
                    else if ((c7 >= 2 && (r7 || 0) >= 1.4) || (c30 >= 2 && (r30 || 0) >= 1.4)) st = 'elevated';
                    else st = 'normal';
                }
                if (winVAll.length === 0 && c90 === 0) continue;

                // Korrelation 0..12h
                const v2f = new Map();
                for (const v of winVRel) {
                    const priors = [];
                    for (const f of lookF) {
                        const ds = (v.p.ms - f.p.ms) / 36e5;
                        if (ds >= 0 && ds <= IC.corrHours) priors.push([ds, f]);
                    }
                    if (priors.length) { priors.sort((a, b) => a[0] - b[0]); v2f.set(v.id, priors); }
                }

                // Latenz
                const bCounts = Object.fromEntries(IC.latencyBuckets.map((b) => [b[0], 0]));
                const deltas = [];
                for (const v of winVRel) {
                    const pr = v2f.get(v.id);
                    if (!pr) continue;
                    const dh = pr[0][0];
                    deltas.push(dh);
                    for (let idx = 0; idx < IC.latencyBuckets.length; idx++) {
                        const [bk, , , lo, hi] = IC.latencyBuckets[idx];
                        if (idx === 0 ? (dh >= lo && dh <= hi) : (dh > lo && dh <= hi)) { bCounts[bk]++; break; }
                    }
                }
                deltas.sort((a, b) => a - b);
                const medH = deltas.length ? pyRound(deltas.length % 2 ? deltas[(deltas.length - 1) >> 1] : (deltas[deltas.length / 2 - 1] + deltas[deltas.length / 2]) / 2, 2) : null;
                const latBuckets = IC.latencyBuckets.map(([bk, bl]) => ({ label: bl, count: bCounts[bk], share_pct: deltas.length ? pyRound(bCounts[bk] / deltas.length * 100, 1) : 0.0 }));

                // Nüchtern-Erbrechen (bile_grass)
                const bileV = winVAll.filter((v) => v.vomit_type === 'bile_grass');
                let fastCnt = 0, noPrior = 0;
                for (const v of bileV) {
                    let lastMs = null;
                    for (const f of pMeals) { if (f.p.ms > v.p.ms) break; lastMs = f.p.ms; }
                    if (lastMs === null) { noPrior++; continue; }
                    if ((v.p.ms - lastMs) / 36e5 >= fastH) fastCnt++;
                }
                const evalBile = bileV.length - noPrior;
                const fastShare = bileV.length ? pyRound(fastCnt / bileV.length * 100, 1) : null;
                const fastEvalShare = evalBile ? pyRound(fastCnt / evalBile * 100, 1) : null;
                const fastAlert = fastCnt >= 2 && (fastEvalShare || 0) >= 40.0;

                // Zutaten-Trigger
                const tokMeta = new Map(), tokF = new Map(), tokV = new Map();
                for (const f of winF) for (const ti of extractTokens(f.food_name)) { tokMeta.set(ti.token, ti); tokF.set(ti.token, (tokF.get(ti.token) || 0) + 1); }
                for (const v of winVRel) {
                    const pr = v2f.get(v.id);
                    if (!pr) continue;
                    const seen = new Set();
                    for (const [, f] of pr) for (const ti of extractTokens(f.food_name)) { if (!tokMeta.has(ti.token)) tokMeta.set(ti.token, ti); seen.add(ti.token); }
                    for (const tk of seen) tokV.set(tk, (tokV.get(tk) || 0) + 1);
                }
                const ings = [...tokMeta.entries()].map(([tk, meta]) => {
                    const fc = tokF.get(tk) || 0, vc = tokV.get(tk) || 0;
                    return { token: tk, label: meta.label, label_en: meta.label_en, feeding_count: fc, vomit_count: vc, vomit_rate_pct: fc ? pyRound(vc / fc * 100, 1) : null, low_sample: fc < minS };
                }).filter((x) => x.vomit_count > 0).sort((a, b) =>
                    (a.low_sample ? 1 : 0) - (b.low_sample ? 1 : 0)
                    || ((b.vomit_rate_pct ?? -1) - (a.vomit_rate_pct ?? -1))
                    || (b.vomit_count - a.vomit_count) || (b.feeding_count - a.feeding_count)
                    || (a.token < b.token ? -1 : a.token > b.token ? 1 : 0)
                ).slice(0, 5);

                // Relative Risiko-Rate je Sorte
                const fF = new Map(), fV = new Map(), fKeys = new Set();
                for (const f of winF) { const k = `${f.manufacturer_name}\u0000${f.food_name}\u0000${f.kind}`; fKeys.add(k); fF.set(k, (fF.get(k) || 0) + 1); }
                for (const v of winVRel) {
                    const pr = v2f.get(v.id);
                    if (!pr) continue;
                    const seen = new Set();
                    for (const [, f] of pr) { const k = `${f.manufacturer_name}\u0000${f.food_name}\u0000${f.kind}`; fKeys.add(k); seen.add(k); }
                    for (const k of seen) fV.set(k, (fV.get(k) || 0) + 1);
                }
                const risks = [...fKeys].map((k) => {
                    const [mname, fname] = k.split('\u0000');
                    const fc = fF.get(k) || 0, vc = fV.get(k) || 0;
                    return {
                        manufacturer_name: mname, food_name: fname, feeding_count: fc, vomit_count: vc,
                        rate_per_10_feedings: fc ? pyRound(vc / fc * 10, 2) : null,
                        rate_pct: fc ? pyRound(vc / fc * 100, 1) : null,
                        wilson_lower_pct: fc ? wilsonLo(vc, fc) : 0.0,
                        low_sample: fc < minS,
                    };
                }).filter((x) => x.vomit_count > 0).sort((a, b) =>
                    (a.low_sample ? 1 : 0) - (b.low_sample ? 1 : 0)
                    || ((b.rate_pct ?? -1) - (a.rate_pct ?? -1))
                    || (b.wilson_lower_pct - a.wilson_lower_pct)
                    || (b.vomit_count - a.vomit_count) || (b.feeding_count - a.feeding_count)
                    || (a.manufacturer_name.toLowerCase() < b.manufacturer_name.toLowerCase() ? -1 : a.manufacturer_name.toLowerCase() > b.manufacturer_name.toLowerCase() ? 1 : 0)
                    || (a.food_name.toLowerCase() < b.food_name.toLowerCase() ? -1 : a.food_name.toLowerCase() > b.food_name.toLowerCase() ? 1 : 0)
                ).slice(0, 5);

                intolByPet.set(pname, {
                    tr: { status: st, ratio, count_7d: c7, count_30d: c30, count_90d: c90 },
                    lat: { matched_count: deltas.length, median_hours: medH, buckets: latBuckets },
                    fast: { total_bile_events: bileV.length, fasting_count: fastCnt, no_prior_feeding_count: noPrior, fasting_share_pct: fastShare, alert: fastAlert },
                    ings, risks,
                });
            }
        }

        // Darstellung
        const byc = () => '';
        const cls = (ratio) => ratio >= 0.83 ? 'good' : (ratio >= 0.6 ? 'ok' : 'bad');
        const ent = (n) => t.entries[n === 1 ? 0 : 1];
        const ratingPill = (r) => { const [lab, em] = levels.get(r) || [String(r), '']; return `<span class='pill ${cls(r / top)}'>${esc((em + ' ' + lab).trim())} (${r})</span>`; };

        const foodSection = (name, kind) => {
            const lst = feeds.get(name + '\u0000' + kind) || [];
            const h = `<h3>${esc(t.kinds[kind])}</h3>`;
            if (!lst.length) return h + `<p class='muted'>${t.none_entries}</p>`;
            const avg = lst.reduce((s, f) => s + f.rating, 0) / lst.length;
            let out = h + `<div class='sum'><span class='pill neutral'>${lst.length} ${ent(lst.length)}</span><span class='pill ${cls(avg / top)}'>Ø ${num(avg, lang)} / ${top}</span></div>` +
            `<table><thead><tr><th style='width:112px'>${t.time}</th><th>${t.item}</th><th style='width:150px'>${t.rating}</th><th style='width:28%'>${t.note}</th></tr></thead><tbody>`;
            for (const f of lst) out += `<tr><td class='nw'>${fmtDt(f.timestamp, t)}${byc(f)}</td><td><strong>${esc(f.manufacturer_name)}</strong> – ${esc(f.food_name)}</td><td>${ratingPill(f.rating)}</td><td>${esc(f.notes || '–')}</td></tr>`;
            return out + '</tbody></table>';
        };
        const thumbs = (f) => {
            if (P.photos === '0') return '';   // lokale App: Berichte ohne Fotos
            let paths = [];
            try { paths = JSON.parse(f.images || '[]').filter((x) => String(x).startsWith('/uploads/')); } catch (_) {}
            return paths.length ? "<div class='thumbs'>" + paths.map((x) => `<a href='${esc(x)}' target='_blank'><img src='${esc(x)}' alt=''></a>`).join('') + '</div>' : '';
        };
        const bristol = (n) => `<span class='pill ${n === 3 || n === 4 ? 'good' : (n === 2 || n === 5 ? 'ok' : 'bad')}'>${t.bristol} ${n} · ${esc(t.bristol_l[n - 1])}</span>`;
        const flags = (f) => (f.details || '').split(',').filter((x) => has(t.flags, x)).map((x) => ` <span class='pill bad'>${esc(t.flags[x])}</span>`).join('');
        const stoolSection = (key) => {
            const lst = stoolBy.get(key) || [];
            const h = `<h3>${esc(t.kinds.stool)}</h3>`;
            if (!lst.length) return h + `<p class='muted'>${t.none_entries}</p>`;
            let out = h + `<div class='sum'><span class='pill neutral'>${lst.length} ${ent(lst.length)}</span></div><table><thead><tr><th style='width:112px'>${t.time}</th><th>${t.bristol}</th><th style='width:30%'>${t.note}</th><th style='width:28%'>${t.photos}</th></tr></thead><tbody>`;
            for (const f of lst) out += `<tr><td class='nw'>${fmtDt(f.timestamp, t)}${byc(f)}</td><td>${bristol(f.bristol || 4)}${flags(f)}</td><td>${esc(f.notes || '–')}</td><td>${thumbs(f) || '–'}</td></tr>`;
            return out + '</tbody></table>';
        };
        const fkind = (k) => has(t.fkind, k) ? t.fkind[k] : k;
        const findingSection = (key) => {
            const lst = findBy.get(key) || [];
            const h = `<h3>${esc(t.kinds.finding)}</h3>`;
            if (!lst.length) return h + `<p class='muted'>${t.none_entries}</p>`;
            let out = h + `<div class='sum'><span class='pill neutral'>${lst.length} ${ent(lst.length)}</span></div><table><thead><tr><th style='width:112px'>${t.time}</th><th style='width:26%'>${t.category}</th><th>${t.note}</th><th style='width:28%'>${t.photos}</th></tr></thead><tbody>`;
            for (const f of lst) {
                const loc = f.location ? `<div class='muted'>${t.location}: ${esc(f.location)}</div>` : '';
                out += `<tr><td class='nw'>${fmtDt(f.timestamp, t)}${byc(f)}</td><td><span class='pill k-finding'>${esc(fkind(f.kind))}</span>${loc}</td><td>${esc(f.notes || '–')}</td><td>${thumbs(f) || '–'}</td></tr>`;
            }
            return out + '</tbody></table>';
        };
        const vaccSection = (p) => {
            const lst = vaccBy.get(p.id) || [];
            const h = `<h3>${esc(t.kinds.vacc)}</h3>`;
            if (!lst.length) return h + `<p class='muted'>${t.v_none}</p>`;
            let out = h + `<table><thead><tr><th>${t.v_vaccine}</th><th style='width:20%'>${t.v_given}</th><th style='width:20%'>${t.v_until}</th><th style='width:26%'>${t.v_status}</th></tr></thead><tbody>`;
            for (const v of lst) {
                let st = "<span class='muted'>–</span>";
                if (v.planned_date && !v.date_given) st = `<span class='pill ok'>${t.v_planned}</span> <span class='muted'>${fmtDate(v.planned_date, t)}</span>`;
                else if (v.no_expiry) st = `<span class='pill good'>${t.v_noexp}</span>`;
                else if (v.valid_until) {
                    const u = strictDate(v.valid_until);
                    if (u) {
                        const left = Math.round((u.ms - today.ms) / 864e5);
                        if (left < 0) st = `<span class='pill bad'>${t.v_expired}</span> <span class='muted'>${t.v_days_ago.replace('{n}', -left)}</span>`;
                        else if (left <= 30) st = `<span class='pill ok'>${t.v_soon}</span> <span class='muted'>${t.v_days_left.replace('{n}', left)}</span>`;
                        else st = `<span class='pill good'>${t.v_valid}</span>`;
                    }
                }
                out += `<tr><td><strong>${esc(v.vaccine_name)}</strong>${byc(v)}</td><td>${fmtDate(v.date_given, t)}</td><td>${fmtDate(v.valid_until, t)}</td><td>${st}</td></tr>`;
            }
            return out + '</tbody></table>';
        };
        const treatSection = (p) => {
            const lst = treatBy.get(p.id) || [];
            const h = `<h3>${esc(t.kinds.treat)}</h3>`;
            if (!lst.length) return h + `<p class='muted'>${t.none_entries}</p>`;
            let out = h;
            for (const [tr, logs] of lst) {
                const active = !!tr.is_active;
                const status = `<span class='pill ${active ? 'bad' : 'neutral'}'>${active ? t.t_active : t.t_done}</span>`;
                const iv = tr.interval_hours ? t.t_every.replace('{n}', tr.interval_hours) : t.t_none_interval;
                let meta = `${t.t_start}: ${fmtDt(tr.start_timestamp, t)}`;
                if (tr.end_timestamp) meta += ` · ${t.t_end}: ${fmtDt(tr.end_timestamp, t)}`;
                meta += ` · ${t.t_interval}: ${iv} · ${logs.length} ${t.t_logs}`;
                const note = tr.notes ? `<div class='tnote'><strong>${t.t_notes}:</strong> ${esc(tr.notes)}</div>` : '';
                const rws = logs.map((l) => `<tr><td class='nw'>${fmtDt(l.timestamp, t)}${byc(l)}</td><td><span class='pill k-treat'>${esc(l.log_type)}</span></td><td>${esc(l.value_comment || '–')}</td></tr>`).join('');
                const table = logs.length ? `<table><thead><tr><th style='width:112px'>${t.time}</th><th style='width:150px'>${t.t_type}</th><th>${t.t_desc}</th></tr></thead><tbody>${rws}</tbody></table>` : `<p class='muted' style='margin:0'>${t.t_nologs}</p>`;
                out += `<div class='tcard'><h4>${esc(tr.title)} ${status}</h4><div class='tmeta'>${meta}</div>${note}${table}</div>`;
            }
            return out;
        };
        const medSection = (name) => {
            const lst = medsBy.get(name) || [];
            const h = `<h3>${esc(t.kinds.meds)}</h3>`;
            if (!lst.length) return h + `<p class='muted'>${t.none_entries}</p>`;
            let out = h + `<div class='sum'><span class='pill neutral'>${lst.length} ${ent(lst.length)}</span></div><table><thead><tr><th style='width:112px'>${t.time}</th><th>${t.med}</th><th style='width:26%'>${t.dose}</th><th style='width:24%'>${t.note}</th></tr></thead><tbody>`;
            for (const m of lst) {
                const wf = m.with_food ? ` <span class='pill k-food'>${t.with_food}</span>` : '';
                out += `<tr><td class='nw'>${fmtDt(m.timestamp, t)}${byc(m)}</td><td><strong>${esc(m.med_name)}</strong></td><td>${esc(m.dose || '–')}${wf}</td><td>${esc(m.notes || '–')}</td></tr>`;
            }
            return out + '</tbody></table>';
        };
        const mealLine = (m) => `${esc(m.timestamp.slice(11, 16))} ${esc(m.manufacturer_name)} – ${esc(m.food_name)}`;
        const vomitSection = (key) => {
            const lst = vomits.get(key) || [];
            const h = `<h3>${esc(t.kinds.vomit)}</h3>`;
            if (!lst.length) return h + `<p class='muted'>${t.none_entries}</p>`;
            const nRel = lst.filter((v) => vt(v.vomit_type || 'food')[1]).length;
            let out = h + `<div class='sum'><span class='pill neutral'>${lst.length} ${ent(lst.length)}</span><span class='pill ${nRel ? 'bad' : 'neutral'}'>${nRel}× ${t.relevant}</span></div>` +
            `<table><thead><tr><th style='width:112px'>${t.time}</th><th style='width:170px'>${t.category}</th><th>${t.before}</th><th style='width:24%'>${t.note}</th></tr></thead><tbody>`;
            for (const v of lst) {
                const k = v.vomit_type || 'food', [em, rel] = vt(k);
                const lab = esc((em + ' ' + (vlabels[k] ?? k)).trim());
                const badge = rel ? `<span class='pill bad'>${lab}</span>` : `<span class='pill neutral'>${lab}</span>`;
                let before;
                if (rel) { const ms = meals.get(v.id) || []; before = ms.length ? ms.map(mealLine).join('<br>') : `<span class='muted'>${t.none_before}</span>`; }
                else before = "<span class='muted'>–</span>";
                out += `<tr><td class='nw'>${fmtDt(v.timestamp, t)}${byc(v)}</td><td>${badge}</td><td>${before}</td><td>${esc(v.notes || '–')}</td></tr>`;
            }
            return out + '</tbody></table>';
        };
        const graphsOn = sel.includes('hgraph'), valuesOn = sel.includes('health');
        const healthSection = (p, tables) => {
            const h = `<h3>${esc(t.health_title)}</h3>`;
            if (!fields.length) return h + `<p class='muted'>${t.no_values}</p>`;
            let cards = '';
            const order = [...fields].sort((a, b) => (hvals.has(p.id + ':' + a.id) ? 0 : 1) - (hvals.has(p.id + ':' + b.id) ? 0 : 1));
            for (const f of order) {
                const vs = hvals.get(p.id + ':' + f.id) || [];
                const unit = f.unit ? ` ${esc(f.unit)}` : '';
                const title = `<h4>${esc(f.name)}${f.unit ? ' <span class=muted>(' + esc(f.unit) + ')</span>' : ''}</h4>`;
                if (!vs.length) {
                    const lk = hlast.get(p.id + ':' + f.id);
                    const extra = lk ? `<div class='stats'><span>${t.last_known}: <strong>${num(lk.value, lang)}${unit}</strong> (${fmtDt(lk.ts, t)})</span></div>` : '';
                    cards += `<div class='fcard'>${title}<p class='muted' style='margin:2px 0'>${t.no_values}</p>${extra}</div>`;
                    continue;
                }
                const nums = vs.map((v) => v.value), series = vs.map((v) => [localMs(parseIso(v.ts)), v.value]);
                const delta = nums[nums.length - 1] - nums[0], sgn = delta > 0 ? '+' : '';
                let stats = `<span>${t.count}: ${nums.length}</span><span>${t.min}: ${num(Math.min(...nums), lang)}</span><span>${t.max}: ${num(Math.max(...nums), lang)}</span>`;
                if (nums.length > 1) {
                    const pct = nums[0] ? ` (${sgn}${num(delta / nums[0] * 100, lang)} %)` : '';
                    stats += `<span>${t.change}: ${sgn}${num(delta, lang)}${unit}${pct}</span>`;
                }
                const trs = [...vs].reverse().map((v) => `<tr><td class='nw'>${fmtDt(v.ts, t)}${byc(v)}</td><td class='nw'><strong>${num(v.value, lang)}</strong>${unit}</td><td>${esc(v.note || '')}</td></tr>`).join('');
                cards += `<div class='fcard'>${title}<div><span class='big'>${num(nums[nums.length - 1], lang)}</span>${unit} <span class='muted'>· ${fmtDt(vs[vs.length - 1].ts, t)}</span></div><div class='stats'>${stats}</div>${graphsOn ? chart(series, lang, band(f.name, f.unit || '', p.species)) : ''}` +
                (tables && valuesOn ? `<table><thead><tr><th>${t.time}</th><th>${t.value}</th><th>${t.note}</th></tr></thead><tbody>${trs}</tbody></table>` : '') + '</div>';
            }
            return h + `<div class='fields'>${cards}</div>`;
        };
        const timelineSection = (p) => {
            const name = p.name, rws = [], counts = {};
            const add = (k, ts, detail, note, row) => { rws.push([ts, k, detail, note, row]); counts[k] = (counts[k] || 0) + 1; };
            for (const k of foodKinds) for (const f of feeds.get(name + '\u0000' + k) || []) add(k, f.timestamp, `<strong>${esc(f.manufacturer_name)}</strong> – ${esc(f.food_name)} ${ratingPill(f.rating)}`, f.notes, f);
            for (const f of stoolBy.get(name) || []) add('stool', f.timestamp, `${bristol(f.bristol || 4)}${flags(f)}${thumbs(f)}`, f.notes, f);
            for (const f of findBy.get(name) || []) add('finding', f.timestamp, `<strong>${esc(fkind(f.kind))}</strong>${f.location ? ' · ' + esc(f.location) : ''}${thumbs(f)}`, f.notes, f);
            for (const m of medsBy.get(name) || []) add('meds', m.timestamp, `<strong>${esc(m.med_name)}</strong>${m.dose ? ' · ' + esc(m.dose) : ''}${m.with_food ? ` <span class='pill k-food'>${t.with_food}</span>` : ''}`, m.notes, m);
            for (const v of vomits.get(name) || []) {
                const k = v.vomit_type || 'food', [em, rel] = vt(k);
                let det = `<span class='pill ${rel ? 'bad' : 'neutral'}'>${esc((em + ' ' + (vlabels[k] ?? k)).trim())}</span>`;
                if (rel) { const ms = meals.get(v.id) || []; det += "<div class='muted' style='margin-top:3px'>" + t.before + ': ' + (ms.length ? ms.map(mealLine).join('; ') : t.none_before) + '</div>'; }
                add('vomit', v.timestamp, det, v.notes, v);
            }
            if (sel.includes('health')) {
                const fname = new Map(fields.map((f) => [f.id, f]));
                for (const [key, vs] of hvals) {
                    const [pid, fid] = key.split(':').map(Number);
                    if (pid === p.id && fname.has(fid)) { const f = fname.get(fid); for (const v of vs) add('health', v.ts, `<strong>${esc(f.name)}</strong>: ${num(v.value, lang)}${f.unit ? ' ' + esc(f.unit) : ''}`, v.note, v); }
                }
            }
            const h = `<h3>${t.timeline}</h3>`;
            if (!rws.length) return h + `<p class='muted'>${t.none_entries}</p>`;
            rws.sort((a, b) => a[0] < b[0] ? 1 : (a[0] > b[0] ? -1 : 0));
            const summ = ALL_KINDS.filter((k) => k in counts).map((k) => `<span class='pill k-${k}'>${counts[k]}× ${esc(t.kinds[k])}</span>`).join('');
            let out = h + `<div class='sum'>${summ}</div><table><thead><tr><th style='width:112px'>${t.time}</th><th style='width:110px'>${t.category}</th><th>${t.details}</th><th style='width:24%'>${t.note}</th></tr></thead><tbody>`;
            for (const [ts, k, det, note, row] of rws) out += `<tr><td class='nw'>${fmtDt(ts, t)}${row ? byc(row) : ''}</td><td><span class='pill k-${k}'>${esc(t.kinds[k])}</span></td><td>${det}</td><td>${esc(note || '–')}</td></tr>`;
            return out + '</tbody></table>';
        };
        const intoleranceSection = (name) => {
            const res = intolByPet.get(name);
            if (!res) return '';
            const { tr: trPet, lat, fast, ings, risks } = res;
            const hp = (k) => `<div class='intol-help'>${esc(t['intol_h_' + k])}</div>`;
            const blocksH = [];
            if (trPet && anSel.has('trend')) {
                const st = trPet.status;
                const stCls = st === 'spike' ? 'bad' : (st === 'elevated' ? 'ok' : (st === 'normal' ? 'good' : 'neutral'));
                const stLbl = ({ spike: t.intol_spike, elevated: t.intol_elevated, normal: t.intol_normal })[st] || t.intol_insuff;
                const ratioPart = (st === 'spike' || st === 'elevated') && trPet.ratio != null ? ` · ↑ ${num(trPet.ratio, lang)}× ${t.intol_more}` : '';
                blocksH.push(`<div class='intol-blk'><strong>${esc(t.intol_trend)}</strong>${hp('trend')}<span class='pill ${stCls}'>${esc(stLbl)}</span> <span>${t.intol_d7}: ${trPet.count_7d} · ${t.intol_d30}: ${trPet.count_30d} · ${t.intol_d90}: ${trPet.count_90d}${esc(ratioPart)}</span></div>`);
            }
            if (lat.matched_count > 0 && anSel.has('latency')) {
                const bTxt = lat.buckets.map((b) => `${esc(b.label)}: ${b.count} (${num(b.share_pct, lang)} %)`).join(' · ');
                const medTxt = lat.median_hours != null ? ` · ${t.intol_median}: ${num(lat.median_hours, lang)} h` : '';
                blocksH.push(`<div class='intol-blk'><strong>${esc(t.intol_latency)}</strong>${hp('latency')}<span>${bTxt}${medTxt}</span></div>`);
            }
            if (fast.total_bile_events > 0 && anSel.has('fasting')) {
                const fCls = fast.alert ? 'bad' : 'neutral';
                const shTxt = fast.fasting_share_pct != null ? ` (${num(fast.fasting_share_pct, lang)} %)` : '';
                const npTxt = fast.no_prior_feeding_count ? ` · ${fast.no_prior_feeding_count}× ${t.intol_no_prior}` : '';
                blocksH.push(`<div class='intol-blk'><strong>${esc(t.intol_fasting)}</strong>${hp('fasting')}<span class='pill ${fCls}'>${fast.fasting_count}/${fast.total_bile_events} ${esc(t.intol_fasting_hit)}${shTxt}</span>${esc(npTxt)}</div>`);
            }
            let tablesH = '';
            if (ings.length && anSel.has('ingredients')) {
                const rowsI = ings.map((x) => `<tr><td><strong>${esc(lang === 'en' ? x.label_en : x.label)}</strong>${x.low_sample ? ' <span class=muted>(' + esc(t.intol_low) + ')</span>' : ''}</td><td class='nw'>${x.vomit_count}/${x.feeding_count}</td><td class='nw'>${x.vomit_rate_pct != null ? num(x.vomit_rate_pct, lang) + ' %' : '–'}</td></tr>`).join('');
                tablesH += `<div class='intol-blk'><strong>${esc(t.intol_ing)}</strong>${hp('ing')}<table><thead><tr><th>${esc(t.category)}</th><th style='width:90px'>${esc(t.count)}</th><th style='width:90px'>${esc(t.intol_rate)}</th></tr></thead><tbody>${rowsI}</tbody></table></div>`;
            }
            if (risks.length && anSel.has('risk')) {
                const rowsR = risks.map((x) => `<tr><td><strong>${esc(x.manufacturer_name)}</strong> – ${esc(x.food_name)}${x.low_sample ? ' <span class=muted>(' + esc(t.intol_low) + ')</span>' : ''}</td><td class='nw'>${x.vomit_count}/${x.feeding_count}</td><td class='nw'>${x.rate_per_10_feedings != null ? num(x.rate_per_10_feedings, lang) + ' ' + esc(t.intol_per10) + ' (' + num(x.rate_pct, lang) + ' %)' : '–'}</td></tr>`).join('');
                tablesH += `<div class='intol-blk'><strong>${esc(t.intol_risk)}</strong>${hp('risk')}<table><thead><tr><th>${esc(t.item)}</th><th style='width:90px'>${esc(t.count)}</th><th style='width:160px'>${esc(t.intol_rate)}</th></tr></thead><tbody>${rowsR}</tbody></table></div>`;
            }
            if (!blocksH.length && !tablesH) return '';
            const gridH = blocksH.length ? `<div class='intol-grid'>${blocksH.join('')}</div>` : '';
            return `<div class='intol'><h4>${esc(t.intol_title)}</h4>${gridH}${tablesH}<p class='intol-disc'>${esc(t.intol_disc)}</p></div>`;
        };
        const petBlock = (p) => {
            const dog = p.species === 'dog';
            const sub = [t.species[dog ? 'dog' : 'cat']];
            if (!dog && has(t.lifestyle, p.lifestyle)) sub.push(t.lifestyle[p.lifestyle]);
            const vet = [p.attending_doctor || '', (clinics.get(p.vet_clinic_id) || {}).name || ''].filter(Boolean).join(' · ');
            if (p.birthday) {
                const b = strictDate(p.birthday);
                if (b) { const a = age(b, today, t); sub.push(`${t.born} ${fmtStr(b, t.dshort)}`); if (a) sub.push(`${t.age}: <strong>${a}</strong>`); }
            } else sub.push(t.no_birthday);
            if (vet) sub.push(`${t.vet}: ${esc(vet)}`);
            const tl = mixed && !!(foodKinds.length || ['meds', 'vomit', 'stool', 'finding'].some((k) => sel.includes(k)));
            let body = (sel.includes('health') || sel.includes('hgraph')) ? healthSection(p, !tl) : '';
            if (sel.includes('vacc')) body += vaccSection(p);
            if (sel.includes('treat')) body += treatSection(p);
            if (sel.includes('finding') && !tl) body += findingSection(p.name);
            if (tl) {
                if (sel.includes('vomit')) body += intoleranceSection(p.name);
                body += timelineSection(p);
            } else {
                body += foodKinds.map((k) => foodSection(p.name, k)).join('');
                if (sel.includes('meds')) body += medSection(p.name);
                if (sel.includes('vomit')) {
                    body += intoleranceSection(p.name);
                    body += vomitSection(p.name);
                }
                if (sel.includes('stool')) body += stoolSection(p.name);
            }
            const emRows = ['allergies', 'conditions', 'permanent_meds'].filter((k) => (p[k] || '').trim()).map((k) => `<div class='ek'><strong>${esc(t[k])}:</strong> ${esc(p[k])}</div>`).join('');
            const emerg = emRows ? `<div class='emerg'><h3>${esc(t.emerg)}</h3>${emRows}</div>` : '';
            return `<section class='pet'><div class='pethead'>${avatar((Array.from(p.name)[0] || '').toUpperCase(), p.color, dog)}<div><h2>${esc(p.name)}</h2><div class='sub'>${sub.join(' · ')}</div></div></div>${emerg}${body}</section>`;
        };

        let blocks = pets.map(petBlock).join('');
        if (showUnknown) blocks += `<section class='pet'><div class='pethead'>${avatar('?', '#d9c7b8', false)}<div><h2>${t.unknown}</h2><div class='sub'>${t.unknown_note}</div></div></div>${sel.includes('vomit') ? vomitSection('?') : ''}${sel.includes('stool') ? stoolSection('?') : ''}</section>`;
        if (!blocks) blocks = `<p class='muted'>${t.none_entries}</p>`;

        const kpis = [[t.animals, pets.length, '']];
        for (const k of foodKinds) { let n = 0; for (const [key, v] of feeds) if (key.split('\u0000')[1] === k) n += v.length; kpis.push([t.kinds[k], n, ent(n)]); }
        const sumMap = (m) => [...m].filter(([k]) => k !== '?').reduce((s, [, v]) => s + v.length, 0);
        if (sel.includes('stool')) { const n = sumMap(stoolBy); kpis.push([t.kinds.stool, n, ent(n)]); }
        if (sel.includes('finding')) { const n = sumMap(findBy); kpis.push([t.kinds.finding, n, ent(n)]); }
        if (sel.includes('treat')) kpis.push([t.kinds.treat, [...treatBy.values()].reduce((s, v) => s + v.length, 0), '']);
        if (sel.includes('meds')) { const n = [...medsBy.values()].reduce((s, v) => s + v.length, 0); kpis.push([t.kinds.meds, n, ent(n)]); }
        if (sel.includes('vomit')) {
            const allv = [...vomits].filter(([k]) => k !== '?').flatMap(([, v]) => v);
            kpis.push([t.kinds.vomit, allv.length, `${allv.filter((v) => vt(v.vomit_type || 'food')[1]).length}× ${t.relevant}`]);
        }
        const kpiHtml = kpis.map(([l, v, s]) => `<div class='kpi'><div class='label'>${esc(String(l))}</div><div class='val'>${v}${s ? ' <small>' + esc(s) + '</small>' : ''}</div></div>`).join('');

        const name = esc(root.APP_NAME || 'MeowMetrics');
        const chips = sel.map((k) => `<span class='chip'>${esc(t.kinds[k])}</span>`).join('') + pets.map((p) => `<span class='chip'>${esc(p.name)}</span>`).join('');
        const scale = [...levels].sort((a, b) => b[0] - a[0]).map(([s, [l]]) => `${s} = ${esc(l)}`).join(', ');
        const period = `${fmtStr(strictDate(d0), t.dshort)} – ${fmtStr(strictDate(d1), t.dshort)} (${nDays} ${t.days})`;
        const created = fmtStr({ y: nw.getFullYear(), mo: nw.getMonth() + 1, d: nw.getDate(), H: nw.getHours(), M: nw.getMinutes() }, t.dfmt);
        const scaleHtml = foodKinds.length && scale ? ` · ${t.scale}: ${scale}` : '';
        return `<!DOCTYPE html><html lang="${lang}"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name} – ${t.title} (${created})</title>${AS.fontLink}<style>${AS.css}</style></head><body>
<div class="no-print"><div><strong>🐾 ${name}</strong><span class="hint">${t.hint}</span></div>
<div style="display:flex;gap:8px"><button class="btn" onclick="window.print()">${t.print_btn}</button>
<button class="btn gh" onclick="window.close()">${t.close}</button></div></div>
<div class="wrap">
<header class="hero"><div><h1>${name} – ${t.title}</h1>
<div class="meta">${t.period}: ${period} · ${t.created} ${created}${scaleHtml}</div>
<div class="chips">${chips}</div></div>${AS.heroCat}</header>
<div class="kpi-grid">${kpiHtml}</div>
${blocks}
<p class="foot">${t.footer}</p></div>
${autoprint ? "<script>window.addEventListener('load',()=>{setTimeout(()=>window.print(),600)});</script>" : ''}</body></html>`;
    }

    async function csv(q, P) {
        const AS = root.LOCAL_REPORT;
        const smap = {};
        for (const r of await q.all('SELECT key, value FROM settings')) smap[r.key] = r.value;
        const lang = (P.lang === 'de' || P.lang === 'en') ? P.lang : (smap.language || 'de');
        const rl = new Map((await q.all('SELECT score, label FROM rating_levels')).map((r) => [r.score, r.label]));
        const fe = KIND_KEYS.includes(P.kind)
        ? await q.all('SELECT * FROM feedings WHERE kind = ? ORDER BY timestamp DESC, id DESC', [P.kind])
        : await q.all('SELECT * FROM feedings ORDER BY timestamp DESC, id DESC');
        const vo = await q.all('SELECT * FROM vomits ORDER BY timestamp DESC');
        const rel = new Set((await q.all('SELECT key FROM vomit_types WHERE relevant = 1')).map((r) => r.key));
        const fv = [];
        for (const v of vo) { const k = v.vomit_type || 'food', p = rel.has(k) ? parseIso(v.timestamp) : null; if (p) fv.push({ cat: v.cat_name, ms: p.ms, k, ts: v.timestamp }); }
        const cell = (v) => { const s = v == null ? '' : String(v); return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
        const en = lang === 'en';
        const lines = [en ? ['Date', 'Time', 'Batch_ID', 'Type', 'Brand', 'Variety', 'Animal', 'Rating_Score', 'Rating_Label', 'Notes', 'Food_Vomit_Within_12h', 'Entered_by']
        : ['Datum', 'Uhrzeit', 'Batch_ID', 'Art', 'Hersteller', 'Sorte', 'Tier', 'Bewertung_Score', 'Bewertung_Text', 'Notiz', 'Futter_Erbrochen_12h', 'Eingetragen_von']];
        const names = en ? AS.kindEn : AS.kindDe;
        for (const f of fe) {
            const ts = f.timestamp || '';
            let hit = en ? 'No' : 'Nein';
            const p = parseIso(ts);
            if (p) {
                for (const v of fv) {
                    const h = (v.ms - p.ms) / 36e5;
                    if ((v.cat === f.cat_name || isUnk(v.cat)) && h >= 0 && h <= 12) { hit = `${en ? 'Yes' : 'Ja'} (${v.ts.slice(11, 16)} - ${await vomitLabel(q, v.k, lang)})`; break; }
                }
            }
            lines.push([ts.slice(0, 10), ts.length >= 16 ? ts.slice(11, 16) : '', f.batch_id || '', names[f.kind || 'food'] || '', f.manufacturer_name, f.food_name, f.cat_name,
                       f.rating, rl.has(f.rating) ? rl.get(f.rating) : String(f.rating), f.notes || '', hit, f.created_by_name || '']);
        }
        return '\ufeff' + lines.map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n';
        function isUnk(n) { return n === 'Unbekannt' || n === 'Unknown'; }
    }

    const cellOf = (v) => { const s = v == null ? '' : String(v); return /[;"\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    async function exportAll(q) {   // eine CSV je Bereich; SQL und Spalten stammen aus app/export_all.py
        const out = [];
        for (const d of root.LOCAL_REPORT.exportAll) {
            const rows = await q.all(d.sql);
            const lines = [d.cols, ...rows.map((r) => d.cols.map((c) => r[c]))];
            out.push({ name: d.file, data: new TextEncoder().encode('\ufeff' + lines.map((l) => l.map(cellOf).join(';')).join('\r\n') + '\r\n') });
        }
        return out;
    }

    const api = { build, csv, exportAll, fixed, num };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LocalReport = api;
})(typeof window !== 'undefined' ? window : globalThis);
