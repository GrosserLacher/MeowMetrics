/* local/calendar.js – Stiller Direkt-Sync in den lokalen Android-Kalender „MeowMetrics“ über MMNative (CalendarContract).
   Spiegelt das Sync-Guard-Muster aus local/notify.js und verhindert Duplikate bei aktivem Server-.ics-Feed. */
(function (root) {
  'use strict';

  const LS = 'mm_calendar_sync';
  const bk = () => (typeof BACKEND !== 'undefined' ? BACKEND : root.BACKEND) || {};
  const lang = () => (typeof LANG !== 'undefined' ? LANG : root.LANG) || 'de';
  const nativeBridge = () => (root.MMNative && typeof root.MMNative.calendarSync === 'function' ? root.MMNative : null);

  function defaultTz() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin';
    } catch (_) {
      return 'Europe/Berlin';
    }
  }

  function readCfg() {
    let c = {};
    try { c = JSON.parse(root.localStorage.getItem(LS) || '{}'); } catch (_) { c = {}; }
    return {
      mode: c.mode === 'local' || c.mode === 'feed' ? c.mode : 'off',
      includeNotes: !!c.includeNotes,
      tz: c.tz || defaultTz(),
      lastCount: Number(c.lastCount) || 0,
      lastSync: c.lastSync || '',
    };
  }

  function saveCfg(c) {
    try { root.localStorage.setItem(LS, JSON.stringify(c)); } catch (_) { /* ignorieren */ }
  }

  const CS = {
    ui: { perm: false, synced: false, serverFeedActive: false, lastCount: 0, lastSync: '', mode: 'off', error: '' },
    last: null,
    linked: false,
    _q: Promise.resolve(),
    _permResolver: null,

    available() {
      return !!(bk().bundled && nativeBridge());
    },

    cfg: readCfg,

    isLocalOn() {
      return readCfg().mode === 'local';
    },

    _synced() {
      const b = bk();
      if (!b.bundled) return false;
      if (b.local) return b.cfg && b.cfg.link ? this.linked : true;
      return !(this.last && this.last.fromCache);
    },

    dataLoaded(d, o) {
      this.last = { d, fromCache: !!(o && o.fromCache) };
      this.ui.serverFeedActive = !!(d && d.calendar && d.calendar.enabled);
      return this.syncNow();
    },

    markSynced() {
      this.linked = true;
    },

    checkPermission() {
      const nb = nativeBridge();
      if (!nb || typeof nb.calendarCheckPermission !== 'function') return false;
      try {
        const ok = !!nb.calendarCheckPermission();
        this.ui.perm = ok;
        return ok;
      } catch (_) {
        return false;
      }
    },

    requestPermission() {
      const nb = nativeBridge();
      if (!nb || typeof nb.calendarRequestPermission !== 'function') return Promise.resolve(false);
      if (this.checkPermission()) return Promise.resolve(true);
      return new Promise((resolve) => {
        const timer = setTimeout(() => {
          this._permResolver = null;
          resolve(this.checkPermission());
        }, 30000);
        this._permResolver = (granted) => {
          clearTimeout(timer);
          this._permResolver = null;
          this.ui.perm = !!granted;
          resolve(!!granted);
        };
        try {
          nb.calendarRequestPermission();
        } catch (_) {
          clearTimeout(timer);
          this._permResolver = null;
          resolve(false);
        }
      });
    },

    onPermissionResult(granted) {
      this.ui.perm = !!granted;
      if (this._permResolver) this._permResolver(!!granted);
    },

    async setMode(mode, opts) {
      const o = opts || {};
      const c = readCfg();
      if (mode === 'local') {
        if (!this.available()) return { ok: false, reason: 'unavailable' };
        if (this.ui.serverFeedActive && !o.force) {
          return { ok: false, reason: 'server_feed_active' };
        }
        const ok = await this.requestPermission();
        if (!ok) {
          await this.refresh();
          return { ok: false, reason: 'permission_denied' };
        }
        c.mode = 'local';
        saveCfg(c);
        await this.syncNow();
        await this.refresh();
        return { ok: true };
      }
      // Deaktivieren oder Wechsel auf Server-Feed
      const wasLocal = c.mode === 'local';
      c.mode = mode === 'feed' ? 'feed' : 'off';
      if (c.mode !== 'local') c.lastCount = 0;
      saveCfg(c);
      if (wasLocal && this.available() && typeof nativeBridge().calendarDisable === 'function') {
        try { nativeBridge().calendarDisable(!!o.deleteCalendar); } catch (_) { /* ignorieren */ }
      }
      await this.refresh();
      return { ok: true };
    },

    setIncludeNotes(on) {
      const c = readCfg();
      c.includeNotes = !!on;
      saveCfg(c);
      return this.syncNow();
    },

    syncNow() {
      this._q = this._q.then(() => this._run()).catch((e) => {
        this.ui.error = (e && e.message) || String(e || '');
        try { console.warn('calendarSync:', e); } catch (_) { /* ignorieren */ }
      });
      return this._q;
    },

    async _run() {
      const c = readCfg();
      this.ui.mode = c.mode;
      this.ui.synced = this._synced();
      if (c.mode !== 'local' || !this.available() || !this.last) return;
      if (!this.checkPermission()) return;
      if (!this.ui.synced) return;
      const proj = root.MMCalendarEvents;
      if (!proj || typeof proj.collect !== 'function') return;

      const events = proj.collect(this.last.d, {
        lang: lang(),
        includeNotes: c.includeNotes,
        tzName: c.tz || defaultTz(),
      });
      const resRaw = nativeBridge().calendarSync(JSON.stringify(events));
      let res = {};
      try { res = typeof resRaw === 'string' ? JSON.parse(resRaw) : (resRaw || {}); } catch (_) { res = {}; }
      if (res.error) {
        this.ui.error = res.error;
        return;
      }
      this.ui.error = '';
      c.lastCount = events.length;
      c.lastSync = new Date().toISOString().slice(0, 16);
      saveCfg(c);
      this.ui.lastCount = c.lastCount;
      this.ui.lastSync = c.lastSync;
    },

    async refresh() {
      const c = readCfg();
      this.ui.mode = c.mode;
      this.ui.lastCount = c.lastCount;
      this.ui.lastSync = c.lastSync;
      this.ui.synced = this._synced();
      this.ui.perm = this.available() ? this.checkPermission() : false;
      return this.ui;
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = CS;
  root.CalendarSync = CS;
})(typeof window !== 'undefined' ? window : globalThis);
