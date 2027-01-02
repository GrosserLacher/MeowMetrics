/* views/inventory.js – Dedizierte Inventar-Ansicht: Hersteller-gruppierter Bestand, gruppierte Einkaufsliste, globale & Hersteller-Standardmenge */
const invStatusInfo=it=>it.status=='empty'?['Leer','bad']:it.status=='low'?['Mindestbestand','ok']:['OK','good'];
const invMovLabel=t=>({purchase:'Einkauf',feeding:'Fütterung',feeding_revert:'Rückbuchung',manual_adjustment:'Korrektur'}[t]||t);
const invSrcLabel=src=>src=='food'?'Eigene':src=='manufacturer'?'Hersteller':'Global';

function invGlobalDefBlock(kind,title){
  const savedH=Math.round(invGlobalDef(kind)*100);
  const val=(S.invGDef&&S.invGDef[kind]!=null)?S.invGDef[kind]:fmtDec(invGlobalDef(kind));
  return`<div class="sect" style="margin-bottom:12px">
    <div class="lbl">${esc(title)}</div>
    <div class="chips">${INV_QUICK.map(v=>chip('invgdefq',String(v),savedH===Math.round(v*100),fmtDec(v)+' Stk.',`data-k="${kind}"`)).join('')}</div>
    <div class="inl"><input type="text" inputmode="decimal" data-b="invGDef.${kind}" value="${esc(val)}" placeholder="z. B. 0,5 oder 1"><span class="unit">Stk.</span><button type="button" class="btn sm primary" data-a="invgdefsave" data-k="${kind}">Speichern</button></div>
  </div>`;
}

function invGlobalDefaultCard(){
  let inner=`<p class="muted" style="margin-top:0">Gilt für alle Hersteller und Sorten der jeweiligen Kategorie ohne eigene Standardmenge.</p>`;
  if(invOn('food'))inner+=invGlobalDefBlock('food','Standardmenge Futter (pro Tier & Fütterung)');
  if(invOn('snack'))inner+=invGlobalDefBlock('snack','Standardmenge Snacks (pro Tier & Fütterung)');
  return card('Übergeordnete Standardmenge je Fütterung',inner);
}

function invSettingsCard(open=false){
  const st=INV.settings||{};
  const items=[
    ['inventory_enabled_food','Bestandsverwaltung für Futter','Bestand, automatische Abbuchung und Einkaufsliste für Futter'],
    ['inventory_enabled_snacks','Bestandsverwaltung für Snacks','Bestand, automatische Abbuchung und Einkaufsliste für Snacks']
  ];
  const body=`<p class="muted">Aktiviere die Bestandsverwaltung unabhängig für Futter und Snacks. Beim Deaktivieren bleiben alle gespeicherten Bestände, Mindestbestände und Standardmengen in der Datenbank erhalten.</p>`+
    items.map(([k,l,d])=>swc(`data-e="invtog" data-k="${k}"`,l,!!st[k],d)).join('');
  if(typeof ftGroupCard=='function'){
    return ftGroupCard({
      id:'inv',title:'Bestandsverwaltung (Haushalt)',icon:'box',items,isOnFn:([k])=>!!st[k],
      bodyHtml:body,open,collAction:'ftcoll',masterAttr:'data-e="invtogall"'
    });
  }
  return card('Bestandsverwaltung (Haushalt)',body);
}

function vInventory(){
  const sl=INV.shopping_list||[],any=invAny(),hasFinder=(ft('scanner')||ft('nutrition')||ft('recipes_price'))&&typeof vShoppingFinder=='function';
  if(!any&&!hasFinder){
    return card('Bestandsverwaltung ist deaktiviert',
      `<p class="muted">Aktiviere die Bestandsverwaltung für Futter und/oder Snacks unter <b>Mehr → Funktionen</b>, um Bestände zu verwalten, Einkäufe zu verbuchen und Erinnerungen bei niedrigem Vorrat zu erhalten.</p>`+
      `<button type="button" class="btn primary block" data-a="mopen" data-v="features">${ico('toggle',18)} Zu Mehr → Funktionen</button>`);
  }
  const tabs=[
    ...(any?[['stock','Bestand','box'],['shopping','Einkaufsliste'+(sl.length?' ('+sl.length+')':''),'cart']]:[]),
    ...(hasFinder?[['finder','Einkaufs-Finder','star']]:[])
  ];
  if(!tabs.some(x=>x[0]==S.invTab))S.invTab=tabs[0][0];
  let o=any?`<div class="row nowrap" style="margin-bottom:12px"><button class="btn primary grow" data-a="m_purchase">${ico('cart',18)} Einkauf verbuchen</button></div>`:'';
  if(tabs.length>1)o+=seg(tabs,S.invTab,'invtab');
  const body=S.invTab=='finder'?vShoppingFinder():S.invTab=='shopping'?vShoppingList():invGlobalDefaultCard()+vStockList();
  return o+`<div class="subview">${body}</div>`;
}

function groupByManufacturer(items){
  const map=new Map();
  items.forEach(it=>{
    const key=String(it.manufacturer_id);
    if(!map.has(key)){
      const m=invMan(it.manufacturer_id);
      map.set(key,{
        id:it.manufacturer_id,
        name:it.manufacturer_name,
        kind:it.kind,
        explicit_default:m?m.explicit_default_amount_per_pet:it.manufacturer_default_amount,
        effective_default:m?m.default_amount_per_pet:it.manufacturer_effective_default,
        source:m?m.default_amount_source:(it.manufacturer_default_amount!=null?'manufacturer':'global'),
        items:[]
      });
    }
    map.get(key).items.push(it);
  });
  return [...map.values()].sort((a,b)=>a.name.localeCompare(b.name,LOCALE(),{sensitivity:'base'}));
}

function vManDefaultEditor(g){
  const ed=S.invManEdit;
  const curH=parseDecH(ed.def);
  const globStr=fmtDec(invGlobalDef(g.kind));
  return`<div class="inv-man-ed">
    <div class="lbl">Standardmenge für ${esc(g.name)} (leer = Global: ${esc(globStr)} Stk.)</div>
    <div class="chips">${INV_QUICK.map(v=>chip('invmdefq',String(v),curH===Math.round(v*100),fmtDec(v))).join('')}${chip('invmdefclr','',String(ed.def||'').trim()==='','Global ('+globStr+')')}</div>
    <div class="inl">
      <input type="text" inputmode="decimal" data-b="invManEdit.def" value="${esc(ed.def)}" placeholder="leer = Global (${esc(globStr)} Stk.)">
      <span class="unit">Stk.</span>
      <button type="button" class="btn sm primary" data-a="invmsave" ${ed.busy?'disabled':''}>OK</button>
    </div>
  </div>`;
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

  const groups=groupByManufacturer(list);
  o+=groups.map(g=>{
    const collapsed=!!S.invCo['m'+g.id];
    const manEditOpen=S.invManEdit&&String(S.invManEdit.id)==String(g.id);
    const hasEmpty=g.items.some(x=>x.status=='empty'),hasLow=g.items.some(x=>x.status=='low');
    const manDefTxt=g.explicit_default!=null?`${fmtStk(g.explicit_default)} (Hersteller)`:`${fmtStk(g.effective_default)} (Global)`;
    return`<section class="card inv-man">
      <div class="row between nowrap inv-man-head">
        <button type="button" class="row nowrap grow inv-man-tog" data-a="invcoll" data-id="m${g.id}">
          <span class="ib sm">${ico(collapsed?'chev':'back',15)}</span>
          <span class="grow" style="text-align:left">
            <span class="row" style="gap:6px"><b>${esc(g.name)}</b>${pill(KL[g.kind]||g.kind)}${hasEmpty?pill('Leer','bad'):hasLow?pill('Knapp','ok'):''}</span>
            <small class="muted">${g.items.length} ${g.items.length==1?'Sorte':'Sorten'} · Standard: ${esc(manDefTxt)}</small>
          </span>
        </button>
        <button type="button" class="chip sm ${manEditOpen?'on':''}" data-a="invmedit" data-id="${g.id}">Standard</button>
      </div>
      ${manEditOpen?vManDefaultEditor(g):''}
      ${collapsed?'':`<div class="inv-man-body">${g.items.map(it=>{
        const [stLbl,stCls]=invStatusInfo(it),open=S.invEdit&&S.invEdit.id==it.food_id;
        return`<div class="inv-sub-row ${it.status=='empty'?'inv-empty':it.status=='low'?'inv-low':''}">
          <div class="row between top nowrap">
            <div class="grow">
              <div class="row" style="gap:6px"><b>${esc(it.name)}</b>${pill(stLbl,stCls)}</div>
              <div class="inv-meta">
                <span>Bestand: <b>${esc(fmtStk(it.current_stock))}</b></span>
                <span>Min: <b>${it.min_stock!=null?esc(fmtStk(it.min_stock)):'Keine Erinnerung'}</b></span>
                <span>Standard/Tier: <b>${esc(fmtStk(it.default_amount_per_pet))}</b> <small class="muted" style="display:inline">(${esc(invSrcLabel(it.default_amount_source))})</small></span>
              </div>
            </div>
            <button type="button" class="chip sm ${open?'on':''}" data-a="invedit" data-id="${it.food_id}">${open?'Schließen':'Bearbeiten'}</button>
          </div>
          ${open?vInvEditor(it):''}
        </div>`;
      }).join('')}</div>`}
    </section>`;
  }).join('');
  return o;
}

function vInvEditor(it){
  const ed=S.invEdit,mov=S.invMov[it.food_id];
  const defH=parseDecH(ed.def);
  const inheritLabel=it.manufacturer_default_amount!=null
    ? `Hersteller (${fmtDec(it.manufacturer_default_amount)} Stk.)`
    : `Global (${fmtDec(invGlobalDef(it.kind))} Stk.)`;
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
      <div class="lbl">Standardmenge für diese Sorte (leer = ${esc(inheritLabel)})</div>
      <div class="chips">${INV_QUICK.map(v=>chip('invdefq',String(v),defH===Math.round(v*100),fmtDec(v))).join('')}${chip('invdefclr','',String(ed.def||'').trim()==='','Standard ('+fmtDec(it.manufacturer_effective_default)+')')}</div>
      <div class="inl"><input type="text" inputmode="decimal" data-b="invEdit.def" value="${esc(ed.def)}" placeholder="leer = ${esc(inheritLabel)}"><span class="unit">Stk.</span></div>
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
  let o=`<div class="infobox" style="margin-top:0;margin-bottom:12px">Reine Erinnerungsliste: Zeigt automatisch alle überwachten Artikel mit Bestand ≤ Mindestbestand, gruppiert nach Hersteller. Einkäufe werden separat über „Einkauf verbuchen“ eingebucht.</div>`;
  if(!sl.length){
    return o+card('',empty('check','Alles gut gefüllt!','Kein überwachter Artikel hat den Mindestbestand erreicht oder unterschritten.',''));
  }
  const groups=groupByManufacturer(sl).sort((a,b)=>{
    const ae=a.items.some(x=>x.current_stock<=0)?0:1,be=b.items.some(x=>x.current_stock<=0)?0:1;
    return ae-be||a.name.localeCompare(b.name,LOCALE(),{sensitivity:'base'});
  });
  o+=groups.map(g=>{
    const itemsSorted=[...g.items].sort((a,b)=>{
      const ae=a.current_stock<=0?0:1,be=b.current_stock<=0?0:1;
      return ae-be||(a.current_stock-b.current_stock)||a.name.localeCompare(b.name,LOCALE(),{sensitivity:'base'});
    });
    return`<section class="card">
      <div class="row between nowrap" style="margin-bottom:6px">
        <div class="row" style="gap:6px"><b>${esc(g.name)}</b>${pill(KL[g.kind]||g.kind)}</div>
        <span class="muted fine" style="margin:0">${itemsSorted.length} ${itemsSorted.length==1?'Artikel':'Artikel'}</span>
      </div>
      <div class="rows">${itemsSorted.map(it=>{
        const emptyIt=it.current_stock<=0;
        return`<div class="li">
          <span class="ti ${emptyIt?'bad':'ok'}">${ico(it.kind=='snack'?'cookie':'bowl',18)}</span>
          <span class="grow"><b>${esc(it.name)}</b></span>
          <span class="inv-sl-right">
            <b>${esc(fmtDec(it.current_stock))} / ${esc(fmtDec(it.min_stock))} Stk.</b>
            ${pill(emptyIt?'Leer':'Knapp',emptyIt?'bad':'ok')}
          </span>
        </div>`;
      }).join('')}</div>
    </section>`;
  }).join('');
  o+=`<button class="btn primary block" style="margin-top:4px" data-a="m_purchase" data-low="1">${ico('cart',18)} Einkauf verbuchen</button>`;
  return o;
}

/* ---------- Aktionen für Inventar ---------- */
A.invtab=d=>{S.invTab=d.v};
A.invfk=d=>{S.invFl.kind=d.v};
A.invfs=d=>{S.invFl.status=d.v};
A.invqclr=()=>{S.invFl.q=''};
A.invcoll=d=>{S.invCo[d.id]=!S.invCo[d.id]};
A.invopen=d=>{if(typeof saveScrollPos=='function')saveScrollPos();S.tab='more';S.more='inventory';if(d&&d.sub)S.invTab=d.sub};
A.invhomeexp=()=>{S.invHomeExp=!S.invHomeExp};
A.invgdefq=T(async d=>{
  const v=Number(d.v),k=d.k=='snack'?'default_amount_snacks':'default_amount_food';
  await API('PUT','/api/inventory/settings',{[k]:v});
  return()=>toast(d.k=='snack'?'Globale Standardmenge (Snacks) gespeichert':'Globale Standardmenge (Futter) gespeichert');
});
A.invgdefsave=T(async d=>{
  const kind=d.k=='snack'?'snack':'food',raw=S.invGDef?S.invGDef[kind]:'';
  const h=parseDecH(raw);
  if(h==null||h<=0){toast('Standardmenge muss größer als 0 sein');return}
  const k=kind=='snack'?'default_amount_snacks':'default_amount_food';
  await API('PUT','/api/inventory/settings',{[k]:h/100});
  return()=>toast(kind=='snack'?'Globale Standardmenge (Snacks) gespeichert':'Globale Standardmenge (Futter) gespeichert');
});
A.invmedit=d=>{
  const id=ID(d.id);
  if(S.invManEdit&&String(S.invManEdit.id)==String(id)){S.invManEdit=null;return}
  const m=invMan(id);
  S.invManEdit={id,def:m&&m.explicit_default_amount_per_pet!=null?fmtDec(m.explicit_default_amount_per_pet):'',busy:false};
};
A.invmdefq=d=>{if(S.invManEdit)S.invManEdit.def=fmtDec(Number(d.v))};
A.invmdefclr=()=>{if(S.invManEdit)S.invManEdit.def=''};
A.invmsave=T(async()=>{
  const ed=S.invManEdit;if(!ed||ed.busy)return;
  let val=null;
  if(String(ed.def||'').trim()!==''){
    const h=parseDecH(ed.def);
    if(h==null||h<=0){toast('Standardmenge muss größer als 0 sein');return}
    val=h/100;
  }
  ed.busy=true;render();
  try{
    await API('PUT','/api/inventory/manufacturers/'+ed.id,{default_amount_per_pet:val});
    S.invManEdit=null;
    return()=>toast(val==null?'Hersteller nutzt wieder den globalen Standard':'Hersteller-Standardmenge gespeichert');
  }finally{if(S.invManEdit&&S.invManEdit.id==ed.id)S.invManEdit.busy=false}
});
A.invedit=d=>{
  const id=ID(d.id);
  if(S.invEdit&&S.invEdit.id==id){S.invEdit=null;return}
  const it=invItem(id);if(!it)return;
  S.invEdit={id,def:it.explicit_default_amount_per_pet!=null?fmtDec(it.explicit_default_amount_per_pet):'',min:it.min_stock!=null?fmtDec(it.min_stock):'',mode:'target',corr:'',note:'',busy:false,showMov:false};
};
A.invdefq=d=>{if(S.invEdit)S.invEdit.def=fmtDec(Number(d.v))};
A.invdefclr=()=>{if(S.invEdit)S.invEdit.def=''};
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
  let defVal=null;
  if(String(ed.def||'').trim()!==''){
    const defH=parseDecH(ed.def);
    if(defH==null||defH<=0){toast('Standardmenge muss größer als 0 sein');return}
    defVal=defH/100;
  }
  let minVal=null;
  if(String(ed.min||'').trim()!==''){
    const minH=parseDecH(ed.min);
    if(minH==null||minH<0){toast('Mindestbestand muss mindestens 0 sein');return}
    minVal=minH/100;
  }
  ed.busy=true;render();
  try{
    await API('PUT','/api/inventory/'+ed.id,{default_amount_per_pet:defVal,min_stock:minVal});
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
    const r=await API('PUT','/api/inventory/'+ed.id,body);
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
  }),
  invtogall:T(async t=>{
    const on=!!t.checked;
    await API('PUT','/api/inventory/settings',{inventory_enabled_food:on,inventory_enabled_snacks:on});
    return()=>toast(on?'Bestandsverwaltung für Futter und Snacks aktiviert':'Bestandsverwaltung deaktiviert (Bestände bleiben erhalten)');
  })
});
