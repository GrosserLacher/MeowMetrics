// Paritätstest: local/reminders.js gegen app/push.py (run_once mit Fake-Versand).
// Das Python-Skript erzeugt ein Szenario und die Referenzausgabe; hier wird dieselbe Berechnung in JS verglichen.
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
global.window = global;
require('../../app/static/local/reminders-assets.js');
const R = require('../../app/static/local/reminders.js');
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log(' FEHL ' + m); } };
const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rem-')), 'expected.json');
const root = path.resolve(__dirname, '../..');
execFileSync(process.env.PYTHON || 'python3', [path.join(root, 'tests/reminders_expected.py'), out], { cwd: root, stdio: ['ignore', 'inherit', 'inherit'] });
const E = JSON.parse(fs.readFileSync(out, 'utf8'));
const key = (a) => JSON.stringify(a);
const sorted = (l) => l.map(key).sort();
const show = (l) => l.slice(0, 4).map((x) => x.join(' | ')).join('\n      ');

// Bausteine
for (const [s, n, i] of E.picks) ok(R.pick(s, Array.from({ length: n }, (_, k) => k)) === i, `pick(${s}, ${n}) = ${i}`);
for (const [x, r] of E.rounds) ok(R.pyRound(x) === r, `pyRound(${x}) = ${r}`);

// 1) Zeitpunkt für Zeitpunkt: was sendet push.py jetzt, was liefert due()?
let nonEmpty = 0;
for (const p of E.probes) {
  const got = R.due(E.data, p.now, { lang: p.lang, features: p.features }).map((m) => [m.title, m.body, m.tag]);
  if (p.expected.length) nonEmpty++;
  const a = sorted(got), b = sorted(p.expected);
  ok(key(a) === key(b), `due @ ${p.now} ${p.lang} ${p.features ? JSON.stringify(p.features) : ''}\n   JS: ${show(got)}\n   PY: ${show(p.expected)}`);
}
console.log(`  ${E.probes.length} Zeitpunkte verglichen, davon ${nonEmpty} mit Nachrichten`);
const kinds = new Set();
for (const p of E.probes) for (const [, , tag] of p.expected) kinds.add(tag.replace(/-\d.*$/, '').replace(/-(pre|day)$/, ''));
ok(['feeding-reminder', 'birthday', 'vaccination', 'vaccination-plan', 'treatment'].every((k) => kinds.has(k)),
  'Szenario deckt alle Arten ab: ' + [...kinds].join(', '));

// 2) Planung gegen den durchgehenden Lauf (mit Sendestand)
const t0 = E.t0, end = new Date(Date.parse(t0 + 'T00:00:00Z') + 40 * 864e5).toISOString().slice(0, 10), feedEnd = new Date(Date.parse(t0 + 'T00:00:00Z') + 2 * 864e5).toISOString().slice(0, 10);
const keep = (day, tag) => day < end && (tag !== 'feeding-reminder' || day <= feedEnd);
const plan = R.plan(E.data, t0 + 'T00:00', { lang: 'de', horizonDays: 40, feedDays: 2 });
const gotSeq = plan.filter((m) => keep(m.at.slice(0, 10), m.tag)).map((m) => [m.at.slice(0, 10), m.title, m.body, m.tag]);
const expSeq = E.sequence.filter((m) => keep(m[0], m[3]));
const a = sorted(gotSeq), b = sorted(expSeq);
ok(key(a) === key(b), `plan() = durchgehender Lauf von push.py (${gotSeq.length} gegen ${expSeq.length} Nachrichten)`);
if (key(a) !== key(b)) {
  const sa = new Set(a), sb = new Set(b);
  console.log('   nur JS:', a.filter((x) => !sb.has(x)).slice(0, 5), '\n   nur PY:', b.filter((x) => !sa.has(x)).slice(0, 5));
}
ok(plan.every((m, i) => i === 0 || plan[i - 1].at <= m.at), 'Planung ist nach Zeit sortiert');
ok(new Set(plan.map((m) => m.key)).size === plan.length, 'Schlüssel der geplanten Benachrichtigungen sind eindeutig');

// 3) Sendestand und Schalter in der Planung
const full = R.plan(E.data, t0 + 'T00:00', { lang: 'de', horizonDays: 40 });
const noVac = R.plan(E.data, t0 + 'T00:00', { lang: 'de', horizonDays: 40, features: { vaccination: false } });
ok(full.some((m) => m.kind === 'vac') && !noVac.some((m) => m.kind === 'vac' || m.kind === 'plan'), 'Schalter vaccination blendet Impf-Erinnerungen aus');
ok(R.plan(E.data, t0 + 'T00:00', { features: { push: false } }).length === 0, 'Schalter push aus: nichts geplant');
const bday = full.filter((m) => m.kind === 'bday').length;
const sentBd = R.plan(E.data, t0 + 'T10:00', { lang: 'de', horizonDays: 40 });
ok(sentBd.some((m) => m.kind === 'bday' && m.immediate), 'Geburtstag im laufenden 09:00-12:00-Fenster: sofort');
ok(!R.plan(E.data, t0 + 'T13:00', { lang: 'de', horizonDays: 0 }).some((m) => m.kind === 'bday'), 'nach 12:00 am selben Tag nicht mehr nachgeholt');
const vacId = E.data.vaccinations.find((v) => v.vaccine_name === 'Leukose').id;
const withSent = R.plan(E.data, t0 + 'T00:00', { lang: 'de', horizonDays: 40, state: { vacSent: [`${vacId}|30`, `${vacId}|7`] } });
ok(full.filter((m) => m.key.startsWith(`vac|${vacId}|`)).length > withSent.filter((m) => m.key.startsWith(`vac|${vacId}|`)).length, 'bereits gesendete Impf-Stufen werden nicht erneut geplant');
const tid = E.data.treatments.find((t) => t.title === 'Wunde').id;
const tNow = R.plan(E.data, t0 + 'T10:30', { lang: 'de', horizonDays: 2, state: { treatSent: { [tid]: { ref: E.data.treatments.find((t) => t.id === tid).start_timestamp, sentAt: Date.parse(t0 + 'T10:00:00Z') / 1000 } } } }).filter((m) => m.key.startsWith(`treat|${tid}|`));
ok(tNow.length && tNow[0].at === new Date(Date.parse(t0 + 'T10:00:00Z') + 864e5).toISOString().slice(0, 16), 'Behandlung: nach gesendeter Erinnerung erst wieder nach einem Intervall');
void bday;

console.log(fails ? `\n${fails} FEHLER (${checks} Prüfungen)` : `\nalles ok (${checks} Prüfungen)`);
process.exit(fails ? 1 : 0);
