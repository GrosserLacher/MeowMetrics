/* local/calendar-events.js – 1:1 Pure-JS-Port von app/calendar_sync.py (collect_calendar_events).
   Kein DB-Zugriff, keine Geräte-APIs, deterministisch testbar in Node & Browser. */
(function (root) {
  'use strict';

  const DEFAULT_TZ = 'Europe/Berlin';
  const PAST_DAYS = null;
  const DEFAULT_DURATION_MINUTES = 60;

  const LABELS_DE = {
    medication: 'Medikament',
    deworming: 'Wurmkur',
    vaccination: 'Impfung',
    food_change: 'Futterwechsel',
    stress: 'Stress-Event',
    environment: 'Umgebung / Alltag',
    travel: 'Reise / Betreuung',
    vet_visit: 'Tierarztbesuch',
    other: 'Sonstiges',
  };
  const LABELS_EN = {
    medication: 'Medication',
    deworming: 'Deworming',
    vaccination: 'Vaccination',
    food_change: 'Food change',
    stress: 'Stress event',
    environment: 'Environment / daily life',
    travel: 'Travel / pet sitting',
    vet_visit: 'Vet visit',
    other: 'Other',
  };

  const p2 = (n) => String(n).padStart(2, '0');

  function parseDateStr(raw) {
    const s = String(raw || '').trim().slice(0, 10);
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d) return null;
    return { y, mo, d, iso: `${m[1]}-${m[2]}-${m[3]}`, ms: dt.getTime() };
  }

  function addDaysIso(iso, days) {
    const p = parseDateStr(iso);
    if (!p) return '';
    const dt = new Date(p.ms + days * 86400000);
    return `${dt.getUTCFullYear()}-${p2(dt.getUTCMonth() + 1)}-${p2(dt.getUTCDate())}`;
  }

  function addMinutesLocal(ts16, minutes) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(ts16);
    if (!m) return '';
    const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) + minutes * 60000;
    const dt = new Date(ms);
    return `${dt.getUTCFullYear()}-${p2(dt.getUTCMonth() + 1)}-${p2(dt.getUTCDate())}T${p2(dt.getUTCHours())}:${p2(dt.getUTCMinutes())}`;
  }

  function eventTitle(prefix, label, title) {
    const t = String(title || '').trim();
    const lbl = String(label || '').trim();
    if (!t) return lbl ? `${prefix} - ${lbl}` : prefix;
    if (lbl) {
      const tl = t.toLowerCase(), ll = lbl.toLowerCase();
      if (tl === ll) return `${prefix} - ${lbl}`;
      if (tl.startsWith(ll) && t.length > lbl.length && (t[lbl.length] === ':' || t[lbl.length] === '-' || t[lbl.length] === ' ')) {
        const rest = t.slice(lbl.length).replace(/^[\s:-]+/, '').trim();
        return rest ? `${prefix} - ${lbl} - ${rest}` : `${prefix} - ${lbl}`;
      }
      return `${prefix} - ${lbl} - ${t}`;
    }
    return `${prefix} - ${t}`;
  }

  function isLegacyAllDay(rawTs, isAllDayVal) {
    if (isAllDayVal !== null && isAllDayVal !== undefined) return !!Number(isAllDayVal);
    const s = String(rawTs || '').trim();
    if (s.length === 10) return true;
    const hhmm = s.slice(11, 16);
    return s.length >= 16 && (hhmm === '00:00' || hhmm === '12:00');
  }

  function collect(data, opts) {
    const o = opts || {};
    const en = o.lang === 'en';
    const includeNotes = !!o.includeNotes;
    const tzName = o.tzName || DEFAULT_TZ;
    const pastDays = o.pastDays != null ? Math.max(0, Number(o.pastDays)) : PAST_DAYS;
    const now = new Date();
    const todayIso = o.today || `${now.getFullYear()}-${p2(now.getMonth() + 1)}-${p2(now.getDate())}`;
    const cutoffIso = pastDays !== null ? addDaysIso(todayIso, -pastDays) : null;
    const labels = en ? LABELS_EN : LABELS_DE;
    const householdLbl = en ? 'Household' : 'Haushalt';

    const cats = new Map();
    const profiles = (data && (data.profiles || data.cats)) || [];
    for (const r of profiles) {
      const id = Number(r.id);
      if (!Number.isFinite(id)) continue;
      cats.set(id, {
        id,
        uid: r.uid ? String(r.uid) : `cat-${id}`,
        name: String(r.name || '').trim() || `Tier ${id}`,
        birthday: String(r.birthday || '').trim(),
      });
    }

    const events = [];

    // 1) Geburtstage
    for (const c of cats.values()) {
      const b = parseDateStr(c.birthday);
      if (!b) continue;
      const rrule = (b.mo === 2 && b.d === 29)
        ? 'FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=28,29;BYSETPOS=-1'
        : 'FREQ=YEARLY';
      events.push({
        key: `bday:${c.uid}`,
        uid: `bday-${c.uid}@meowmetrics.local`,
        kind: 'birthday',
        summary: `${c.name} - ${en ? 'Birthday' : 'Geburtstag'} (${b.y})`,
        description: '',
        all_day: true,
        start: b.iso,
        end: addDaysIso(b.iso, 1),
        rrule,
        timezone: tzName,
      });
    }

    // 2) Impfungen (geplant + spätestes Ablaufdatum je Tier/Impfname)
    const vacs = (data && data.vaccinations) || [];
    const newestValid = new Map();
    for (const v of vacs) {
      const cid = Number(v.cat_id);
      const cat = cats.get(cid);
      if (!cat) continue;
      const vname = String(v.vaccine_name || '').trim();
      if (!vname) continue;
      const vuid = v.uid ? String(v.uid) : `vac-${v.id}`;
      const dateGiven = String(v.date_given || '').trim();
      const plannedRaw = String(v.planned_date || '').trim();
      const validRaw = String(v.valid_until || '').trim();
      const noExpiry = !!v.no_expiry;

      if (plannedRaw && !dateGiven) {
        const p = parseDateStr(plannedRaw);
        if (p && (!cutoffIso || p.iso >= cutoffIso)) {
          events.push({
            key: `vac-plan:${vuid}`,
            uid: `vac-plan-${vuid}@meowmetrics.local`,
            kind: 'vaccination_planned',
            summary: `${cat.name} - ${en ? 'Vaccination planned' : 'Impfung geplant'} - ${vname}`,
            description: '',
            all_day: true,
            start: p.iso,
            end: addDaysIso(p.iso, 1),
            rrule: '',
            timezone: tzName,
          });
        }
      }

      if (validRaw && !noExpiry) {
        const u = parseDateStr(validRaw);
        if (u) {
          const dk = `${cid}|${vname.toLowerCase()}`;
          const prev = newestValid.get(dk);
          const vid = Number(v.id) || 0;
          if (!prev || u.iso > prev.uIso || (u.iso === prev.uIso && vid > prev.id)) {
            newestValid.set(dk, { id: vid, uid: vuid, catName: cat.name, vname, uIso: u.iso });
          }
        }
      }
    }

    for (const item of newestValid.values()) {
      if (cutoffIso && item.uIso < cutoffIso) continue;
      events.push({
        key: `vac-due:${item.uid}`,
        uid: `vac-due-${item.uid}@meowmetrics.local`,
        kind: 'vaccination_due',
        summary: `${item.catName} - ${en ? 'Vaccination due' : 'Impfung fällig'} - ${item.vname}`,
        description: '',
        all_day: true,
        start: item.uIso,
        end: addDaysIso(item.uIso, 1),
        rrule: '',
        timezone: tzName,
      });
    }

    // 3) Explizite context_events mit sync_to_calendar=1 (keine readonly Overlays)
    const evRows = (data && data.context_events) || [];
    for (const r of evRows) {
      if (r.readonly || (r.source && r.source !== 'context_event')) continue;
      const syncFlag = r.sync_to_calendar !== undefined && r.sync_to_calendar !== null
        ? !!r.sync_to_calendar
        : (r.event_type === 'vet_visit');
      if (!syncFlag) continue;
      const tsRaw = String(r.timestamp || '').trim();
      const d = parseDateStr(tsRaw);
      if (!d || (cutoffIso && d.iso < cutoffIso)) continue;

      const aid = r.animal_id == null || r.animal_id === '' ? null : Number(r.animal_id);
      const cat = aid != null ? cats.get(aid) : null;
      const prefix = cat ? cat.name : (r.animal_name || householdLbl);
      const et = String(r.event_type || 'other').trim().toLowerCase();
      const lbl = labels[et] || et;
      const summary = eventTitle(prefix, lbl, r.title || '');
      const euid = r.uid ? String(r.uid) : `ev-${r.id}`;
      const allDay = isLegacyAllDay(tsRaw, r.is_all_day);
      const desc = includeNotes ? String(r.notes || '').trim() : '';

      if (allDay) {
        events.push({
          key: `ev:${euid}`,
          uid: `ev-${euid}@meowmetrics.local`,
          kind: `event:${et}`,
          summary,
          description: desc,
          all_day: true,
          start: d.iso,
          end: addDaysIso(d.iso, 1),
          rrule: '',
          timezone: tzName,
        });
      } else {
        const ts16 = tsRaw.slice(0, 16);
        const dur = r.duration_minutes ? Number(r.duration_minutes) : DEFAULT_DURATION_MINUTES;
        const endTs = addMinutesLocal(ts16, dur);
        if (!endTs) continue;
        events.push({
          key: `ev:${euid}`,
          uid: `ev-${euid}@meowmetrics.local`,
          kind: `event:${et}`,
          summary,
          description: desc,
          all_day: false,
          start: ts16,
          end: endTs,
          rrule: '',
          timezone: tzName,
        });
      }
    }

    events.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)));
    return events;
  }

  const api = { collect, eventTitle, isLegacyAllDay, PAST_DAYS, DEFAULT_DURATION_MINUTES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MMCalendarEvents = api;
})(typeof window !== 'undefined' ? window : globalThis);
