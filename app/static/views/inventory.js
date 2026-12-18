/* views/inventory.js – Dedizierte Inventar-Ansicht: Bestand, Einkaufsliste (rein informativ) & Einstellungen */
const invStatusInfo=it=>it.status=='empty'?['Leer','bad']:it.status=='low'?['Mindestbestand','ok']:['OK','good'];
const invMovLabel=t=>({purchase:'Einkauf',feeding:'Fütterung',feeding_revert:'Rückbuchung',manual_adjustment:'Korrektur'}[t]||t);

function invSettingsCard(){
  const st=INV.settings||{};
  return card('Bestandsverwaltung (Haushalt)',
    `<p class="muted">Aktiviere die Bestandsverwaltung unabhängig für Futter und Snacks. Beim Deaktivieren bleiben alle gespeicherten Bestände, Mindestbestände und Standardmengen in der Datenbank erhalten.</p>`+
    swc('data-e="invtog" data-k="inventory_enabled_food"','Bestandsverwaltung für Futter',!!st.inventory_enabled_food,'Bestand, automatische Abbuchung und Einkaufsliste für Futter')+
    swc('data-e="invtog" data-k="inventory_enabled_snacks"','Bestandsverwaltung für Snacks',!!st.inventory_enabled_snacks,'Bestand, automatische Abbuchung und Einkaufsliste für Snacks'));
}

function vInventory(){
  const sl=INV.shopping_list||[],any=invAny();
  if(!any){
    return card('Bestandsverwaltung ist deaktiviert',
      `<p class="muted">Aktiviere mindestens eine Kategorie (Futter oder Snacks), um Bestände zu verwalten, Einkäufe zu verbuchen und Erinnerungen bei niedrigem Vorrat zu erhalten.</p>`+
      swc('data-e="invtog" data-k="inventory_enabled_food"','Bestandsverwaltung für Futter',false,'Bestand & Abbuchung für Futter aktivieren')+
      swc('data-e="invtog" data-k="inventory_enabled_snacks"','Bestandsverwaltung für Snacks',false,'Bestand & Abbuchung für Snacks aktivieren'));
  }
  const tabs=[
    ['stock','Bestand','box'],
    ['shopping','Einkaufsliste'+(sl.length?' ('+sl.length+')':''),'cart'],
    ['settings','Einstellungen','toggle']
  ];
  if(!tabs.some(x=>x[0]==S.invTab))S.invTab='stock';
  let o=`<div class="row nowrap" style="margin-bottom:12px"><button class="btn primary grow" data-a="m_purchase">${ico('cart',18)} Einkauf verbuchen</button></div>`;
  o+=seg(tabs,S.invTab,'invtab');
  if(S.invTab=='settings')return o+invSettingsCard();
  if(S.invTab=='shopping')return o+vShoppingList();
  return o+vStockList();
}

function vStockList(){
  const fl=S.invFl,items=INV.items||[];
  const kindOpts=[['all','Alle']];
  if(invOn('food'))kindOpts.push(['food','Futter']);
  if(invOn('snack'))kindOpts.push(['snack','Snacks']);
  if(!kindOpts.some(x=>x[0]==fl.kind))fl.kind='all';
  const q=(fl.q||'').trim().toLowerCase();
  const list=items.filter(it=>{
    if(fl.kind!='all'&&it.kind!=fl.kind)return false;
    if(fl.status=='low'&&it.status=='ok')return false;
    if(fl.status=='ok'&&it.status!='ok')return false;
    if(q&&!(it.item_name||'').toLowerCase().includes(q))return false;
    return true;
  });

  let o=`<div class="filters">`;
  if(kindOpts.length>2)o+=`<div class="chips scroll">${kindOpts.map(([k,l])=>chip('invfk',k,fl.kind==k,l)).join('')}</div>`;
  o+=`<div class="chips scroll">${[['all','Alle'],['low','Niedrig / Leer'],['ok','OK']].map(([k,l])=>chip('invfs',k,fl.status==k,l)).join('')}</div>`;
  o+=`<div class="inl" style="margin-top:0;margin-bottom:10px"><input type="text" id="invq" data-b="invFl.q" value="${esc(fl.q||'')}" placeholder="Hersteller oder Sorte suchen …">${fl.q?`<button type="button" class="ib" data-a="invqclr" aria-label="Suche leeren">${ico('x',16)}</button>`:''}</div>`;
  o+=`</div>`;

  if(!items.length)return o+empty('box','Noch keine Artikel','Lege zuerst Hersteller und Sorten im Katalog an.',`<button class="btn ghost" data-a="mopen" data-v="catalog">Zum Katalog</button>`);
  if(!list.length)return o+empty('filter','Keine Treffer','Für diese Filter wurden keine Artikel gefunden.','');

  o+=list.map(it=>{
    const [stLbl,stCls]=invStatusInfo(it),open=S.invEdit&&S.invEdit.id==it.food_id;
    return`<section class="card inv-item ${it.status=='empty'?'inv-empty':it.status=='low'?'inv-low':''}">
      <div class="row between top nowrap">
        <div class="grow">
          <div class="row" style="gap:6px"><b>${esc(it.name)}</b>${pill(KL[it.kind]||it.kind)}${pill(stLbl,stCls)}</div>
          <div class="muted">${esc(it.manufacturer_name)}</div>
          <div class="inv-meta">
            <span>Bestand: <b>${esc(fmtStk(it.current_stock))}</b></span>
            <span>Mindestbestand: <b>${it.min_stock!=null?esc(fmtStk(it.min_stock)):'Keine Erinnerung'}</b></span>
            <span>Standard/Tier: <b>${esc(fmtStk(it.default_amount_per_pet))}</b></span>
          </div>
        </div>
        <button type="button" class="chip sm ${open?'on':''}" data-a="invedit" data-id="${it.food_id}">${open?'Schließen':'Bearbeiten'}</button>
      </div>
      ${open?vInvEditor(it):''}
    </section>`;
  }).join('');
  return o;
}

function vInvEditor(it){
  const ed=S.invEdit,mov=S.invMov[it.food_id];
  const defH=parseDecH(ed.def);
  const mode=ed.mode||'target';
  const corrH=parseDecH(ed.corr);
  let preview='';
  if(corrH!=null){
    const curH=Math.round((Number(it.current_stock)||0)*100);
    const nextH=mode=='target'?Math.max(0,corrH):Math.max(0,curH+corrH);
    preview=`<div class="infobox" style="margin-top:8px">Vorschau Bestand: <b>${esc(fmtStk(curH/100))} → ${esc(fmtStk(nextH/100))}</b>${mode=='delta'&&curH+corrH<0?' (wird bei 0 gekappt)':''}</div>`;
  }
  return`<div class="inv-ed">
    <div class="sect">
      <div class="lbl">Standardmenge pro Tier &amp; Fütterung (Stk.)</div>
      <div class="chips">${INV_QUICK.map(v=>chip('invdefq',String(v),defH===Math.round(v*100),fmtDec(v))).join('')}</div>
      <div class="inl"><input type="text" inputmode="decimal" data-b="invEdit.def" value="${esc(ed.def)}" placeholder="z. B. 0,5 oder 1"><span class="unit">Stk.</span></div>
    </div>
    <div class="sect">
      <div class="lbl">Mindestbestand (leer = keine Erinnerung)</div>
      <div class="inl"><input type="text" inputmode="decimal" data-b="invEdit.min" value="${esc(ed.min)}" placeholder="leer = keine Überwachung"><span class="unit">Stk.</span>${ed.min!==''?`<button type="button" class="btn sm ghost" data-a="invminclr">Leeren</button>`:''}</div>
    </div>
    <button type="button" class="btn primary sm" data-a="invsavecfg" ${ed.busy?'disabled':''}>${ico('check',16)} Konfiguration speichern</button>

    <div class="inv-sep"></div>
    <div class="sect" style="margin-bottom:10px">
      <div class="lbl">Manuelle Bestandskorrektur (Inventur, Verdorben, Verschenkt)</div>
      ${seg([['target','Zielbestand (>= 0)'],['delta','Korrektur (+/-)']],mode,'invmode')}
      <div class="inl"><input type="text" inputmode="decimal" data-b="invEdit.corr" value="${esc(ed.corr)}" placeholder="${mode=='target'?'Neuer Bestand, z. B. 6':'z. B. -2 oder +3'}"><span class="unit">Stk.</span></div>
      <div class="chips" style="margin-top:8px">${['Inventur','Verdorben','Verschenkt'].map(r=>chip('invnote',r,ed.note==r,r)).join('')}</div>
      <div class="inl"><input type="text" data-b="invEdit.note" value="${esc(ed.note||'')}" placeholder="Notiz / Grund (optional)"></div>
      <div id="inv-corr-prev">${preview}</div>
      <button type="button" class="btn ghost sm" id="inv-corr-btn" style="margin-top:10px" data-a="invsavecorr" ${ed.busy||corrH==null?'disabled':''}>${ico('check',16)} Bestand korrigieren</button>
    </div>

    <div class="inv-sep"></div>
    <div>
      <button type="button" class="btn ghost sm" data-a="invmov" data-id="${it.food_id}">${ico('clock',15)} ${ed.showMov?'Bewegungsverlauf ausblenden':'Bewegungsverlauf anzeigen'}</button>
      ${ed.showMov?(mov==null?'<p class="muted fine">Lade Verlauf …</p>':mov.length?`<div class="rows" style="margin-top:8px">${mov.map(m=>`<div class="li inv-mov">
        <span class="grow"><b>${esc(invMovLabel(m.movement_type))}</b> <span class="muted">(${esc(fmtDec(m.stock_before))} → ${esc(fmtDec(m.stock_after))} Stk.)</span>
        <small class="muted">${esc(fmt(tms(m.created_at)))}${m.note?' · '+esc(m.note):''}${MULTI&&m.created_by_name?' · '+esc(m.created_by_name):''}</small></span>
        ${pill((m.delta_actual>0?'+':'')+fmtDec(m.delta_actual)+' Stk.',m.delta_actual>0?'good':m.delta_actual<0?'bad':'neutral')}
      </div>`).join('')}</div>`:'<p class="muted fine">Noch keine Bestandsbewegungen protokolliert.</p>'):''}
    </div>
  </div>`;
}

function vShoppingList(){
  const sl=INV.shopping_list||[];
  let o=`<div class="infobox" style="margin-top:0;margin-bottom:12px">Reine Erinnerungsliste: Zeigt automatisch alle überwachten Artikel mit Bestand ≤ Mindestbestand. Einkäufe werden separat über „Einkauf verbuchen“ eingebucht.</div>`;
  if(!sl.length){
    return o+card('',empty('check','Alles gut gefüllt!','Kein überwachter Artikel hat den Mindestbestand erreicht oder unterschritten.',''));
  }
  o+=`<div class="rows list">${sl.map(it=>{
    const emptyIt=it.current_stock<=0;
    return`<div class="li">
      <span class="ti ${emptyIt?'bad':'ok'}">${ico(it.kind=='snack'?'cookie':'bowl',18)}</span>
      <span class="grow">
        <b>${esc(it.name)}</b>
        <small class="muted">${esc(it.manufacturer_name)} · ${esc(KL[it.kind]||it.kind)}</small>
      </span>
      <span class="inv-sl-right">
        <b>${esc(fmtDec(it.current_stock))} / ${esc(fmtDec(it.min_stock))} Stk.</b>
        ${pill(emptyIt?'Leer':'Knapp',emptyIt?'bad':'ok')}
      </span>
    </div>`;
  }).join('')}</div>`;
  o+=`<button class="btn primary block" style="margin-top:12px" data-a="m_purchase" data-low="1">${ico('cart',18)} Einkauf verbuchen</button>`;
  return o;
}

/* ---------- Aktionen für Inventar ---------- */
A.invtab=d=>{S.invTab=d.v};
A.invfk=d=>{S.invFl.kind=d.v};
A.invfs=d=>{S.invFl.status=d.v};
A.invqclr=()=>{S.invFl.q=''};
A.invopen=d=>{S.tab='more';S.more='inventory';if(d&&d.sub)S.invTab=d.sub;window.scrollTo(0,0)};
A.invhomeexp=()=>{S.invHomeExp=!S.invHomeExp};
A.invedit=d=>{
  const id=ID(d.id);
  if(S.invEdit&&S.invEdit.id==id){S.invEdit=null;return}
  const it=invItem(id);if(!it)return;
  S.invEdit={id,def:fmtDec(it.default_amount_per_pet),min:it.min_stock!=null?fmtDec(it.min_stock):'',mode:'target',corr:'',note:'',busy:false,showMov:false};
};
A.invdefq=d=>{if(S.invEdit)S.invEdit.def=fmtDec(Number(d.v))};
A.invminclr=()=>{if(S.invEdit)S.invEdit.min=''};
A.invmode=d=>{if(S.invEdit){S.invEdit.mode=d.v;S.invEdit.corr=''}};
A.invnote=d=>{if(S.invEdit)S.invEdit.note=d.v};
A.invmov=async d=>{
  const id=ID(d.id);if(!S.invEdit||S.invEdit.id!=id)return false;
  S.invEdit.showMov=!S.invEdit.showMov;
  if(S.invEdit.showMov){
    render();
    try{S.invMov[id]=await API('GET','/api/inventory/'+id+'/movements')}catch(e){S.invMov[id]=[]}
  }
  render();return false;
};
A.invsavecfg=T(async()=>{
  const ed=S.invEdit;if(!ed||ed.busy)return;
  const defH=parseDecH(ed.def);
  if(defH==null||defH<=0){toast('Standardmenge muss größer als 0 sein');return}
  let minVal=null;
  if(String(ed.min||'').trim()!==''){
    const minH=parseDecH(ed.min);
    if(minH==null||minH<0){toast('Mindestbestand muss mindestens 0 sein');return}
    minVal=minH/100;
  }
  ed.busy=true;render();
  try{
    await API('PATCH','/api/inventory/'+ed.id,{default_amount_per_pet:defH/100,min_stock:minVal});
    return()=>{if(S.invEdit&&S.invEdit.id==ed.id)S.invEdit.busy=false;toast('Konfiguration gespeichert')};
  }finally{if(S.invEdit&&S.invEdit.id==ed.id)S.invEdit.busy=false}
});
A.invsavecorr=T(async()=>{
  const ed=S.invEdit;if(!ed||ed.busy)return;
  const corrH=parseDecH(ed.corr);
  if(corrH==null){toast('Bitte eine gültige Zahl eingeben');return}
  const body={note:ed.note||''};
  if(ed.mode=='delta')body.delta=corrH/100;
  else{if(corrH<0){toast('Zielbestand darf nicht negativ sein');return}body.target_stock=corrH/100}
  ed.busy=true;render();
  try{
    const r=await API('PATCH','/api/inventory/'+ed.id,body);
    ed.corr='';ed.note='';
    if(ed.showMov){try{S.invMov[ed.id]=await API('GET','/api/inventory/'+ed.id+'/movements')}catch(_){}}
    return()=>{
      if(S.invEdit&&S.invEdit.id==ed.id)S.invEdit.busy=false;
      toast(r&&r.capped?'Bestand korrigiert und bei 0 Stk. gekappt':'Bestand aktualisiert');
    };
  }finally{if(S.invEdit&&S.invEdit.id==ed.id)S.invEdit.busy=false}
});
Object.assign(E,{
  invtog:T(async t=>{
    const k=t.dataset.k,on=!!t.checked;
    await API('PUT','/api/inventory/settings',{[k]:on});
    return()=>toast(on?'Bestandsverwaltung aktiviert':'Bestandsverwaltung deaktiviert (Bestände bleiben erhalten)');
  })
});
