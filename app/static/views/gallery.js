/* views/gallery.js – Foto-Vergleichs-Timeline für Spuck- & Kot-Fotos (inkl. Side-by-Side-Vergleich & Fallback) */
const GAL_DAYS = [['14', '14 T.'], ['30', '30 T.'], ['90', '90 T.'], ['365', '365 T.'], ['all', 'Alle']];
const GAL_TYPES = [
  ['default', 'Spucken + Kot'],
  ['vomit', 'Spucken'],
  ['stool', 'Kot'],
  ['all', 'Alle (inkl. Befunde)'],
];
const GAL_VOL_LBL = { small: 'Klein', medium: 'Mittel', large: 'Groß' };
const GAL_CON_LBL = { liquid: 'Flüssig', foamy: 'Schaumig', mushy: 'Breiig', solid: 'Fest' };
const GAL_VFLG_LBL = {
  has_hair: ['Haare', 'neutral'],
  has_food_pieces: ['Futterstücke', 'neutral'],
  has_blood: ['Blut', 'bad'],
  has_foreign_body: ['Fremdkörper', 'bad'],
};

function galCollectItems() {
  const g = S.gal || { cat: 'all', type: 'default', relevant: 'all', days: 'all', cmp: [], cmpOpen: false };
  const cutoff = g.days && g.days !== 'all' ? Date.now() - Number(g.days) * 864e5 : 0;
  const wantVomit = ['default', 'all', 'vomit'].includes(g.type);
  const wantStool = ['default', 'all', 'stool'].includes(g.type) && g.relevant !== '1';
  const wantOther = g.type === 'all' && g.relevant !== '1';
  const items = [];

  if (wantVomit && ft('vomit')) {
    V.forEach(v => {
      if (!v.img) return;
      if (g.cat !== 'all' && v.cat !== g.cat) return;
      if (cutoff && v.ts < cutoff) return;
      const isRel = rel(v);
      if (g.relevant === '1' && !isRel) return;
      const vt = vtl(v.type);
      const chips = [];
      if (v.volume && GAL_VOL_LBL[v.volume]) chips.push([GAL_VOL_LBL[v.volume], 'neutral']);
      if (v.consistency && GAL_CON_LBL[v.consistency]) chips.push([GAL_CON_LBL[v.consistency], 'neutral']);
      Object.entries(GAL_VFLG_LBL).forEach(([k, [lbl, cls]]) => {
        if (v[k]) chips.push([lbl, cls]);
      });
      items.push({
        id: 'v:' + v.id,
        delKind: 'v',
        entryId: v.id,
        source: 'vomit',
        cat: v.cat,
        ts: v.ts,
        src: v.img,
        title: (vt.emoji ? vt.emoji + ' ' : '') + vt.label,
        badge: isRel ? ['futterrelevant', 'bad'] : ['nicht relevant', 'neutral'],
        chips,
        note: v.note || '',
      });
    });
  }

  if ((wantStool && ft('stool')) || (wantOther && ft('finding'))) {
    FD.forEach(f => {
      const isStool = f.kind === 'stool';
      if (isStool && !wantStool) return;
      if (!isStool && !wantOther) return;
      if (!f.imgs || !f.imgs.length) return;
      if (g.cat !== 'all' && f.cat !== g.cat) return;
      if (cutoff && f.ts < cutoff) return;
      const chips = [];
      if (isStool && f.bristol) {
        const b = BR[(f.bristol || 4) - 1];
        chips.push(['Bristol ' + f.bristol + (b ? ' · ' + b[2] : ''), 'r' + brc(f.bristol)]);
      }
      (f.flags || []).forEach(fk => {
        chips.push([FL[fk] || fk, fk === 'blood' ? 'bad' : 'ok']);
      });
      if (!isStool && f.loc) chips.push([f.loc, 'neutral']);
      f.imgs.forEach((u, idx) => {
        items.push({
          id: `f:${f.id}:${idx}`,
          delKind: isStool ? 's' : 'b',
          entryId: f.id,
          source: isStool ? 'stool' : 'finding',
          cat: f.cat,
          ts: f.ts,
          src: u,
          title: isStool ? 'Kot' : ((FK[f.kind] && FK[f.kind][0]) || f.kind),
          badge: isStool ? ['Kot', 'ok'] : ['Befund', 'neutral'],
          chips,
          note: f.note || '',
        });
      });
    });
  }

  items.sort((a, b) => b.ts - a.ts);
  return items;
}

function galImgFallback(img) {
  const wrap = img.closest('.gal-media');
  if (!wrap) return;
  img.style.display = 'none';
  if (!wrap.querySelector('.gal-miss')) {
    const d = document.createElement('div');
    d.className = 'gal-miss';
    d.textContent = 'Foto nicht verfügbar';
    wrap.appendChild(d);
  }
}
window.galImgFallback = galImgFallback;

function vGallery() {
  const g = S.gal || (S.gal = { cat: 'all', type: 'default', relevant: 'all', days: 'all', cmp: [], cmpOpen: false });
  const items = galCollectItems();
  const byId = Object.fromEntries(items.map(x => [x.id, x]));
  g.cmp = (g.cmp || []).filter(id => !!byId[id]).slice(0, 2);

  let o = `<div class="row between nowrap" style="margin:2px 2px 10px">
    <h2 style="margin:0;font-size:17px">Foto-Vergleichs-Timeline</h2>
    ${typeof anInfoBtn === 'function' ? anInfoBtn('gallery', 'Foto-Vergleichs-Timeline') : ''}
  </div>
  <div class="filters">
    <div class="chips scroll">${chip('galc', 'all', g.cat === 'all', 'Alle Tiere')}${CATS.map(c => achip(c.name, g.cat === c.name, 'galc')).join('')}${chip('galc', 'Unbekannt', g.cat === 'Unbekannt', 'Unbekannt')}</div>
    <div class="chips scroll">${GAL_TYPES.map(([k, l]) => chip('galt', k, g.type === k, l)).join('')}</div>
    <div class="chips scroll">${GAL_DAYS.map(([k, l]) => chip('gald', k, g.days === k, l)).join('')}${chip('galrel', g.relevant === '1' ? 'all' : '1', g.relevant === '1', 'Nur futterrelevant')}</div>
  </div>`;

  if (g.cmp.length > 0) {
    o += `<div class="card flat gal-cmp-bar">
      <div class="row between nowrap">
        <span><b>Vergleich:</b> ${g.cmp.length} / 2 Fotos gewählt</span>
        <div class="row nowrap" style="gap:6px">
          ${g.cmp.length === 2 ? `<button type="button" class="btn sm primary" data-a="galcmpopen">Nebeneinander vergleichen</button>` : ''}
          <button type="button" class="btn sm ghost" data-a="galcmpclr">Auswahl leeren</button>
        </div>
      </div>
    </div>`;
  }

  if (g.cmpOpen && g.cmp.length === 2) {
    const a = byId[g.cmp[0]], b = byId[g.cmp[1]];
    if (a && b) {
      const side = it => `<div class="gal-side">
        <div class="gal-media"><img src="${esc(it.src)}" alt="Vergleichsfoto" data-a="zoom" data-src="${esc(it.src)}" onerror="galImgFallback(this)"></div>
        <div class="gal-side-meta">
          <b>${esc(it.cat)} · ${esc(it.title)}</b>
          <div class="muted fine">${fmt(it.ts)}</div>
          ${it.chips.length ? `<div class="chips">${it.chips.map(([t, c]) => pill(esc(t), c)).join('')}</div>` : ''}
          ${it.note ? `<p class="muted fine">${esc(it.note)}</p>` : ''}
        </div>
      </div>`;
      o += `<section class="card gal-cmp-box">
        <div class="row between nowrap" style="margin-bottom:10px">
          <h2>Side-by-Side-Vergleich</h2>
          <button type="button" class="btn sm ghost" data-a="galcmpclose">Schließen</button>
        </div>
        <div class="gal-cmp-grid">${side(a)}${side(b)}</div>
      </section>`;
    }
  }

  if (!items.length) {
    o += empty('image', 'Noch keine Fotos', 'Sobald du Spuck- oder Kot-Einträge mit Foto speicherst, erscheinen sie hier chronologisch für den Tierarzttermin.', '');
    return o;
  }

  o += `<div class="gal-grid">${items.map(it => {
    const picked = g.cmp.includes(it.id);
    return `<article class="card gal-card${picked ? ' is-picked' : ''}">
      <div class="gal-media">
        <img src="${esc(it.src)}" loading="lazy" alt="Foto" data-a="zoom" data-src="${esc(it.src)}" onerror="galImgFallback(this)">
      </div>
      <div class="gal-body">
        <div class="row between top nowrap">
          <div><b>${esc(it.cat)}</b><div class="muted fine">${fmt(it.ts)}</div></div>
          ${pill(esc(it.badge[0]), it.badge[1])}
        </div>
        <div class="gal-title">${esc(it.title)}</div>
        ${it.chips.length ? `<div class="chips">${it.chips.map(([t, c]) => pill(esc(t), c)).join('')}</div>` : ''}
        ${it.note ? `<p class="muted fine gal-note">${esc(it.note)}</p>` : ''}
        <div class="row between nowrap gal-foot">
          <button type="button" class="chip sm${picked ? ' on' : ''}" data-a="galcmp" data-id="${esc(it.id)}">${picked ? '✓ Ausgewählt' : 'Vergleichen'}</button>
          <button type="button" class="ib dng" data-a="del" data-k="${it.delKind}" data-id="${esc(it.entryId)}" aria-label="Eintrag löschen">${ico('trash', 15)}</button>
        </div>
      </div>
    </article>`;
  }).join('')}</div>`;
  return o;
}

A.galc = d => { S.gal.cat = d.v; if (typeof resetScrollPos === 'function') resetScrollPos('hist:gallery'); };
A.galt = d => { S.gal.type = d.v; if (typeof resetScrollPos === 'function') resetScrollPos('hist:gallery'); };
A.gald = d => { S.gal.days = d.v; if (typeof resetScrollPos === 'function') resetScrollPos('hist:gallery'); };
A.galrel = d => { S.gal.relevant = d.v; if (typeof resetScrollPos === 'function') resetScrollPos('hist:gallery'); };
A.galcmp = d => {
  const list = S.gal.cmp || (S.gal.cmp = []);
  const idx = list.indexOf(d.id);
  if (idx >= 0) {
    list.splice(idx, 1);
    if (list.length < 2) S.gal.cmpOpen = false;
  } else {
    if (list.length >= 2) list.shift();
    list.push(d.id);
    if (list.length === 2) S.gal.cmpOpen = true;
  }
};
A.galcmpopen = () => { S.gal.cmpOpen = true; };
A.galcmpclose = () => { S.gal.cmpOpen = false; };
A.galcmpclr = () => { S.gal.cmp = []; S.gal.cmpOpen = false; };
