/* local/notify.js – Erinnerungen als lokale Android-Benachrichtigungen (@capacitor/local-notifications). Nur in der App.
   Berechnung: local/reminders.js (Port von push.py). Hier: Berechtigung, Planung, Abgleich mit bereits geplanten/gezeigten Alarmen.

   Regeln
   - Neue Alarme werden nur geplant, wenn der Datenstand "abgeglichen" ist:
       Servermodus:            die Daten kamen vom Server (nicht aus dem Zwischenspeicher)
       lokal ohne Verbindung:  immer
       lokal mit Verbindung:   erst nach einem erfolgreichen Abgleich in dieser Sitzung (markSynced)
   - Vor dem Abgleich bleiben bereits geplante, noch gültige Alarme stehen; ungültige (z. B. Futter inzwischen eingetragen) werden entfernt.
   - Was schon gezeigt wurde, merkt sich "done" (localStorage), damit ein Alarm im 09:00–12:00-Fenster nicht erneut kommt.
   - Eigene Einstellung pro Gerät: localStorage "mm_notify". */
(function (root) {
  'use strict';
  const LS = 'mm_notify', CH = 'reminders', HORIZON = 30, FEED_DAYS = 3, TREAT_DAYS = 2, CAP = 150, KEEP_DONE_DAYS = 60;
  const plug = () => (root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.LocalNotifications) || null;
  /* BACKEND und LANG sind in der App "const"/"let" auf oberster Ebene und damit KEINE Eigenschaften von window: per Bezeichner lesen */
  const bk = () => (typeof BACKEND !== 'undefined' ? BACKEND : root.BACKEND) || {};
  const lang = () => (typeof LANG !== 'undefined' ? LANG : root.LANG) || 'de';
  const p2 = (n) => String(n).padStart(2, '0');
  const localIso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
  function toDate(at) {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(at);
    return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  }
  function readCfg() {
    let c = {};
    try { c = JSON.parse(root.localStorage.getItem(LS) || '{}'); } catch (e) { c = {}; }
    return { on: !!c.on, sched: c.sched || {}, done: c.done || {} };
  }
  function saveCfg(c) { try { root.localStorage.setItem(LS, JSON.stringify(c)); } catch (e) { /* voll/gesperrt: Planung läuft trotzdem */ } }
  const utf8 = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Array.from(unescape(encodeURIComponent(s)), (c) => c.charCodeAt(0)));
  /* stabile Zahl 1..1.9e9 aus dem Schlüssel (FNV-1a) */
  function idOf(key) {
    let h = 2166136261;
    for (const b of utf8(key)) h = Math.imul(h ^ b, 16777619) >>> 0;
    return (h % 1900000000) + 1;
  }

  const N = {
    _now: () => Date.now(),
    ui: { perm: '', exact: '', planned: 0, next: '', synced: false },
    last: null, linked: false, _q: Promise.resolve(), _listening: false,

    available() { return !!(bk().bundled && plug()); },
    cfg: readCfg,
    isOn() { return readCfg().on; },

    /* Datenstand für die Berechnung: Bootstrap + noch nicht gesendete Fütterungen der Offline-Warteschlange */
    _data(d) {
      const feedings = (d.feedings || []).slice();
      if (typeof B0 !== 'undefined') {
        for (const b of B0) if (b.pending) feedings.push({ id: String(b.id), batch_id: String(b.id), kind: b.kind || 'food', timestamp: localIso(new Date(b.ts)) });
      }
      return { profiles: d.profiles || [], feedings, vaccinations: d.vaccinations || [], treatments: d.treatments || [] };
    },
    _synced() {
      const b = bk();
      if (!b.bundled) return false;
      if (b.local) return b.cfg && b.cfg.link ? this.linked : true;
      return !(this.last && this.last.fromCache);
    },

    /* Aufrufe aus der App */
    dataLoaded(d, o) { this.last = { d, fromCache: !!(o && o.fromCache) }; return this.replan(); },
    markSynced() { this.linked = true; },
    replan() {
      this._q = this._q.then(() => this._run()).catch((e) => { try { console.warn('notify:', e); } catch (_) { /* ignorieren */ } });
      return this._q;
    },

    async _run() {
      const P = plug(), c = readCfg();
      if (!P || !c.on || !this.last || !bk().bundled) return;
      const perm = await P.checkPermissions().catch(() => ({ display: 'denied' }));
      this.ui.perm = perm.display;
      if (perm.display !== 'granted') return;
      const R = root.MMReminders, K = root.LOCAL_REMINDERS.const;
      const nowMs = this._now(), nowLocal = localIso(new Date(nowMs)), nowEpoch = Math.floor(nowMs / 1000), offset = nowEpoch - R.wall(nowLocal);
      const synced = this._synced();
      this.ui.synced = synced;
      const pend = new Map(((await P.getPending()).notifications || []).map((n) => [n.id, n]));

      // 1) Was ist seit dem letzten Mal passiert? Zeit erreicht und nicht mehr geplant = gezeigt; in der Zukunft verschwunden = verloren
      for (const [key, e] of Object.entries(c.sched)) {
        if (pend.has(e.id)) continue;
        if (e.at <= nowLocal) c.done[key] = e.at;
        delete c.sched[key];
      }
      const cutoff = localIso(new Date(nowMs - KEEP_DONE_DAYS * 864e5));
      for (const [k, at] of Object.entries(c.done)) if (at < cutoff) delete c.done[k];

      // 2) Sendestand für den Planer aus "done"
      const state = { sentSlots: [], vacSent: [], treatSent: {} };
      for (const [key, at] of Object.entries(c.done)) {
        const p = key.split('|');
        if (p[0] === 'feed') state.sentSlots.push(`${p[1]}|${p[2]}`);
        else if (p[0] === 'vac') K.vacStages.filter((s) => s >= +p[2]).forEach((s) => state.vacSent.push(`${p[1]}|${s}`));
        else if (p[0] === 'plan') K.planStages.filter((s) => s >= +p[2]).forEach((s) => state.vacSent.push(`${p[1]}|${1000 + s}`));
        else if (p[0] === 'treat') {
          const sentAt = R.wall(at) - offset, cur = state.treatSent[p[1]];
          if (!cur || sentAt > cur.sentAt) state.treatSent[p[1]] = { ref: p[2], sentAt };
        }
      }

      // 3) Plan berechnen
      const d = this.last.d, fx = (d.features && d.features.features) || {};
      const plan = R.plan(this._data(d), nowLocal, { lang: lang(), features: fx, state, nowEpoch, horizonDays: HORIZON, feedDays: FEED_DAYS, treatDays: TREAT_DAYS })
        .filter((it) => !c.done[it.key]).slice(0, CAP);

      // 4) Abgleich mit dem, was schon geplant ist
      const keep = new Set();
      for (const it of plan) {
        const e = c.sched[it.key];
        if (e && pend.has(e.id) && (it.immediate || e.at === it.at)) keep.add(it.key);
      }
      const cancel = [];
      for (const [key, e] of Object.entries(c.sched)) {
        if (keep.has(key)) continue;
        cancel.push(e.id); delete c.sched[key];   // nicht mehr gültig (Daten geändert) oder verschoben
      }
      if (synced) {   // Waisen (z. B. nach gelöschten Einstellungen) nur nach einem Abgleich entfernen
        const known = new Set(Object.values(c.sched).map((e) => e.id));
        for (const id of pend.keys()) if (!known.has(id) && id < 1990000000) cancel.push(id);
      }
      if (cancel.length) await P.cancel({ notifications: [...new Set(cancel)].map((id) => ({ id })) });

      // 5) Neue Alarme (nur nach Abgleich)
      if (synced) {
        const used = new Set([...Object.values(c.sched).map((e) => e.id)]), add = [];
        for (const it of plan) {
          if (keep.has(it.key)) continue;
          let id = idOf(it.key);
          while (used.has(id)) id++;
          used.add(id);
          const at = it.immediate ? new Date(nowMs + 3000) : toDate(it.at);
          if (at.getTime() <= nowMs) continue;
          add.push({ id, title: it.title, body: it.body, channelId: CH, schedule: { at, allowWhileIdle: true }, extra: { kind: it.kind, key: it.key, tag: it.tag } });
          c.sched[it.key] = { id, at: it.immediate ? nowLocal : it.at };
        }
        for (let i = 0; i < add.length; i += 50) await P.schedule({ notifications: add.slice(i, i + 50) });
      }
      saveCfg(c);
      this._summary(c);
    },
    _summary(c) {
      const ats = Object.values(c.sched).map((e) => e.at).sort();
      this.ui.planned = ats.length;
      this.ui.next = ats[0] || '';
    },

    /* Einstellungen */
    async _channel() {
      const P = plug();
      try { await P.createChannel({ id: CH, name: (lang() === 'en' ? 'Reminders' : 'Erinnerungen'), description: 'Futter, Geburtstage, Impfungen, Behandlungen', importance: 4, visibility: 1 }); } catch (e) { /* ältere Android-Versionen */ }
    },
    async _perm(ask) {
      const P = plug();
      let perm = await P.checkPermissions();
      if (perm.display !== 'granted' && ask) perm = await P.requestPermissions();
      this.ui.perm = perm.display;
      return perm.display === 'granted';
    },
    async setOn(on) {
      const P = plug();
      if (!P) return false;
      const c = readCfg();
      if (on) {
        if (!(await this._perm(true))) { await this.refresh(); return false; }
        await this._channel();
        c.on = true; saveCfg(c);
        this._listen();
        await this.replan();
      } else {
        const pend = (await P.getPending()).notifications || [];
        if (pend.length) await P.cancel({ notifications: pend.map((n) => ({ id: n.id })) });
        c.on = false; c.sched = {}; saveCfg(c);
        this._summary(c);
      }
      await this.refresh();
      return true;
    },
    async refresh() {
      const P = plug();
      if (!P) return this.ui;
      try { this.ui.perm = (await P.checkPermissions()).display; } catch (e) { /* ignorieren */ }
      try { this.ui.exact = (await P.checkExactNotificationSetting()).exact_alarm; } catch (e) { this.ui.exact = 'n/a'; }
      this.ui.synced = this._synced();
      this._summary(readCfg());
      return this.ui;
    },
    async openExactSettings() {
      const P = plug();
      try { await P.changeExactNotificationSetting(); } catch (e) { /* ignorieren */ }
      return this.refresh();
    },
    /* Sofortige Bestands-Benachrichtigung (Mindestbestand erreicht / unterschritten) über den bestehenden Kanal */
    async sendInventoryAlert(alert) {
      if (!alert || !alert.triggered) return false;
      const P = plug(), R = root.MMReminders, c = readCfg();
      if (!P || !c.on || !bk().bundled) return false;
      const perm = await P.checkPermissions().catch(() => ({ display: 'denied' }));
      if (perm.display !== 'granted') return false;
      await this._channel();
      const lng = lang();
      const curH = Math.round((Number(alert.current_stock) || 0) * 100);
      const minH = Math.round((Number(alert.min_stock) || 0) * 100);
      const msg = R && R.inventoryMessage
        ? R.inventoryMessage(lng, alert.item_name || '', curH, minH, alert.food_id || 0, alert.quote_idx || 0)
        : { title: alert.title || 'Vorrat knapp!', body: alert.body || '', tag: alert.tag || 'inventory-low' };
      const id = 1995000000 + ((Number(alert.food_id) || 0) % 4000000);
      await P.schedule({
        notifications: [{
          id, title: msg.title, body: msg.body, channelId: CH,
          schedule: { at: new Date(this._now() + 1500), allowWhileIdle: true },
          extra: { kind: 'inventory', food_id: alert.food_id || 0, tag: msg.tag }
        }]
      });
      return true;
    },
    /* Testbenachrichtigung (sofort) */
    async test(kind) {
      const P = plug(), R = root.MMReminders;
      if (!P) return false;
      if (!(await this._perm(true))) return false;
      await this._channel();
      const lng = lang(), first = this.last && (this.last.d.profiles || [])[0], name = first ? first.name : 'Mausi';
      const now = new Date(this._now()), today = { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
      const in30 = new Date(now.getTime() + 30 * 864e5), until = { y: in30.getFullYear(), m: in30.getMonth() + 1, d: in30.getDate() };
      const msg = kind === 'bday' ? R.birthdayMessage(lng, 'day', name, 'cat', 3, today, 0)
        : kind === 'vac' ? R.vaccinationMessage(lng, 30, 'Tollwut', name, until, 30, 0)
          : kind === 'treat' ? R.treatmentMessage(lng, name, lng === 'en' ? 'Aftercare' : 'Nachsorge', 0, 0)
            : kind === 'inv' && R.inventoryMessage ? R.inventoryMessage(lng, "MAC's – Rind & Hühnerherzen", 200, 400, 0, Math.floor(Math.random() * 8))
              : R.feedingMessage(lng, 8 * 60 + 30);
      const id = 1999999990 + Math.max(0, ['feed', 'bday', 'vac', 'treat', 'inv'].indexOf(kind));
      await P.schedule({ notifications: [{ id, title: msg.title, body: msg.body, channelId: CH, schedule: { at: new Date(this._now() + 2000), allowWhileIdle: true }, extra: { kind: 'test' } }] });
      return true;
    },
    /* Tippen auf eine Benachrichtigung: Startseite (bzw. Einkaufsliste bei Bestands-Warnung) */
    _listen() {
      const P = plug();
      if (this._listening || !P) return;
      this._listening = true;
      try {
        P.addListener('localNotificationActionPerformed', (ev) => {
          try {
            const extra = ev && ev.notification && ev.notification.extra;
            if (typeof S !== 'undefined') {
              if (extra && extra.kind === 'inventory') { S.tab = 'more'; S.more = 'inventory'; S.invTab = 'shopping'; S.pet = null; S.sh = null; }
              else { S.tab = 'today'; S.pet = null; S.more = ''; S.sh = null; }
            }
            if (typeof render === 'function') render();
          } catch (e) { /* ignorieren */ }
        });
      } catch (e) { this._listening = false; }
    },
    init() { if (this.available() && readCfg().on) { this._listen(); this._channel(); this.refresh(); } }
  };
  N._idOf = idOf;
  root.Notify = N;
  if (typeof module !== 'undefined' && module.exports) module.exports = N;
  try { N.init(); } catch (e) { /* ohne Plugin nichts zu tun */ }
})(typeof window !== 'undefined' ? window : globalThis);
