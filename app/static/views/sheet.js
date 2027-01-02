/* views/sheet.js – Eintragen-Sheet: Füttern (+Präparate), Präparat separat, Vorfall, Messwert, Behandlungs-Log und Bearbeiten */
const SH={};let shT=null;
const BR=[[1,'Harte, einzelne Klümpchen','Verstopfung'],[2,'Klumpige Wurst','leichte Verstopfung'],[3,'Wurst mit Rissen','normal'],[4,'Glatte, weiche Wurst','ideal'],[5,'Weiche Klümpchen','eher zu weich'],[6,'Breiig, ohne feste Form','leichter Durchfall'],[7,'Flüssig, ohne feste Stücke','Durchfall']];
const brc=n=>n==3||n==4?3:n==2||n==5?2:1;
const FK={skin:['Haut','eye'],wound:['Wunde','alert'],ear:['Ohren','eye'],other:['Sonstiges','edit']},FL={blood:'Blut',mucus:'Schleim',worms:'Würmer',straining:'Pressen'};
const VM_VOL=[['small','Klein'],['medium','Mittel'],['large','Groß']];
const VM_CON=[['liquid','Flüssig'],['foamy','Schaumig'],['mushy','Breiig'],['solid','Fest']];
const VM_FLG=[['has_hair','Haare'],['has_food_pieces','Futterstücke'],['has_blood','Blut'],['has_foreign_body','Fremdkörper']];
const STOOL_QUICK=[[4,'Normal','Bristol 4'],[5,'Weich','Bristol 5'],[7,'Flüssig','Bristol 7'],[1,'Hart','Bristol 1']];
const EV_TYPES=[['food_change','Futterwechsel'],['stress','Stress-Event'],['environment','Umgebung / Alltag'],['travel','Reise / Betreuung'],['other','Sonstiges'],['deworming','Wurmkur'],['medication','Medikament'],['vaccination','Impfung'],['vet_visit','Tierarztbesuch']];
const EV_PICK_TYPES=[['food_change','Futterwechsel'],['stress','Stress-Event'],['environment','Umgebung / Alltag'],['travel','Reise / Betreuung'],['other','Sonstiges']];
const evTypeLabel=k=>(EV_TYPES.find(x=>x[0]==k)||[k,k])[1];
const incTypes=()=>[['vomit','Spucken','drop'],['stool','Kot','stool'],['finding','Auffälligkeiten','eye']].filter(x=>ft(x[0]));
const sect=(t,b)=>`<div class="sect"><div class="lbl">${t}</div>${b}</div>`;

/* ---------- Öffnen ---------- */
const menuTiles=()=>{const t=[];
  if(ft('food')||ft('snack')||ft('drink'))t.push({k:'feed',i:'bowl',t:'Füttern',d:'Futter, Snack, Getränk',p:1});
  if(incOn())t.push({k:'inc',i:'drop',t:'Vorfall',d:'Spucken, Kot, Befund',p:1});
  if(ft('meds'))t.push({k:'meds',i:'pill',t:'Präparat',d:'Medikament, Paste',p:1});
  if(ft('values'))t.push({k:'meas',i:'ruler',t:'Messwert',d:'Gewicht, Temperatur',p:1});
  if(ft('scanner'))t.push({k:'scan',i:'barcode',t:'Barcode scannen (Experimentell)',d:'Supermarkt-Check, Nährwerte & Schnellanlage'});
  if(ft('events'))t.push({k:'event',i:'clock',t:'Kontext-Ereignis',d:'Futterwechsel, Stress-Event, Umgebung, Reise, Sonstiges'});
  if(CATS.length)t.push({k:'vetvisit',i:'steth',t:'Geplanter TA-Besuch',d:'Tierarzttermin planen (mit Kalender-Sync)'});
  if(ft('treatment')&&activeTR().length)t.push({k:'tlog',i:'pulse',t:'Behandlungs-Eintrag',d:'Log-Eintrag zur laufenden Behandlung'});
  if(ft('treatment')&&CATS.length)t.push({k:'tstart',i:'steth',t:'Behandlung starten',d:'Neue Behandlung oder Post-OP-Phase'});
  if(invAny())t.push({k:'purchase',i:'cart',t:'Einkauf verbuchen',d:'Gekaufte Päckchen (Stk.) dem Lagerbestand hinzufügen'});
  return t};
const feedFoodStock=fid=>{const it=invItem(fid);return it?Math.round((Number(it.current_stock)||0)*100):0};
const feedAlpha=(a,b)=>String(a||'').localeCompare(String(b||''),LOCALE(),{sensitivity:'base'});
function sortedFeedCatalog(kind){
  const raw=CAT[kind]||[];
  if(!invOn(kind))return raw.map(m=>({...m,hasStock:false,foods:[...(m.foods||[])].sort((a,b)=>feedAlpha(a.name,b.name))})).sort((a,b)=>feedAlpha(a.name,b.name));
  return raw.map(m=>{
    const foods=[...(m.foods||[])].map(f=>({...f,stockH:feedFoodStock(f.id)})).sort((a,b)=>{
      const as=a.stockH>0?0:1,bs=b.stockH>0?0:1;
      return as-bs||feedAlpha(a.name,b.name);
    });
    return{...m,hasStock:foods.some(f=>f.stockH>0),foods};
  }).sort((a,b)=>{
    const as=a.hasStock?0:1,bs=b.hasStock?0:1;
    return as-bs||feedAlpha(a.name,b.name);
  });
}
const feedInit=kind=>{const ks=['food','snack','drink'].filter(ft);kind=kind||ks[0]||'food';const ms=sortedFeedCatalog(kind);let m=ms[0],f=m&&m.foods[0];
  if(kind=='drink'){const x=ms.find(q=>q.foods.some(z=>z.name==DD));if(x){m=x;f=x.foods.find(z=>z.name==DD)}}
  return{t:'feed',kind,sel:selAll(),man:m?m.id:'',food:f?f.id:'',catPortions:{},ts:nowIso(),note:'',dm:false,ms:{},rotOpen:false,saving:false}};
const purchaseInit=onlyLow=>({t:'purchase',q:'',kind:'all',onlyLow:!!onlyLow,qty:{},co:{},note:'',saving:false});
const medsInit=()=>({t:'meds',sel:selAll()&&Object.fromEntries(Object.keys(selAll()).map(k=>[k,1])),med:MEDS[0]?MEDS[0].id:'',dose:MEDS[0]?MEDS[0].dose:'',wf:false,ts:nowIso(),note:''});
const incInit=(ty0)=>{const ty=ty0||(incTypes()[0]&&incTypes()[0][0])||'vomit';return{t:'inc',ty,cat:CATS[0]?CATS[0].name:'Unbekannt',vtype:'food',vol:'',con:'',vflags:{},bristol:null,flags:{},fkind:'skin',loc:'',note:'',ts:nowIso(),files:[],pv:[]}};
const eventInit=(ev,preset)=>{
  if(ev){
    const ts=toLocal(ev.ts);
    return{t:'event',edit:ev.id,vetMode:false,aid:ev.animal_id==null?'':String(ev.animal_id),et:ev.event_type||'other',title:ev.title||'',ts,day:ts.slice(0,10),allDay:!!ev.is_all_day,syncCal:!!ev.sync_to_calendar,dur:ev.duration_minutes?String(ev.duration_minutes):'60',note:ev.note||''};
  }
  const p=preset||{};
  const ts=p.ts||nowIso();
  const et=p.et||'food_change';
  const aid=p.aid!==undefined?String(p.aid):(CATS.length==1?String(CATS[0].id):'');
  return{t:'event',vetMode:!!p.vetMode,aid,et,title:p.title||'',ts,day:ts.slice(0,10),allDay:!!p.is_all_day,syncCal:p.sync_to_calendar!==undefined?!!p.sync_to_calendar:(et=='vet_visit'),dur:p.duration_minutes?String(p.duration_minutes):'60',note:p.note||''};
};
const measInit=()=>({t:'meas',cat:CATS[0]?CATS[0].name:'',f:HF.fields[0]?HF.fields[0].id:'',val:'',ts:nowIso(),note:''});
const tlogInit=(tid,type)=>{const a=activeTR();return{t:'tlog',tid:tid||(a[0]&&a[0].id),type:type||'Allgemeinbefinden',comment:'',ts:nowIso()}};
A.addmenu=()=>{if(typeof haptic=='function')haptic('action');const tl=menuTiles();if(!tl.length){toast('Keine Eintragsart aktiv – unter Mehr → Funktionen einschalten');return}
  if(tl.length==1)return A['m_'+tl[0].k]();S.sh={t:'menu'}};
A.m_feed=()=>{S.sh=feedInit()};
A.m_purchase=d=>{if(!invAny()){toast('Bestandsverwaltung zuerst in den Einstellungen aktivieren');return false}S.sh=purchaseInit(d&&d.low=='1')};
A.m_meds=()=>{S.sh=medsInit()};A.m_inc=d=>{S.sh=incInit(d&&d.ty)};A.m_stoolquick=()=>{S.sh=incInit('stool')};A.m_event=()=>{S.sh=eventInit()};A.m_vetvisit=d=>{const aid=d&&d.c?String(d.c):(CATS.length==1?String(CATS[0].id):'');S.sh=eventInit(null,{vetMode:true,aid,et:'vet_visit',sync_to_calendar:true,is_all_day:false})};A.m_meas=()=>{S.sh=measInit()};
A.m_pinfo=()=>{S.sh={t:'pinfo',cat:CATS[0].name,sec:'profile'}};
A.m_tstart=()=>{S.sh={t:'tstart',cat:CATS.length==1?CATS[0].name:'',title:'',start:nowIso(),int:'4',cint:'',notes:''}};
A.m_tlog=d=>{S.sh=tlogInit(d&&d.tid?ID(d.tid):null,d&&d.type)};
A.shclose=()=>{if(typeof stopBarcodeCam=='function')stopBarcodeCam();if(S.sh&&S.sh.pv)S.sh.pv.forEach(u=>URL.revokeObjectURL(u));S.sh=null};
let shCloseT=null,shPrevFocus=null;
function restoreSheetFocus(){const f=shPrevFocus;shPrevFocus=null;if(f&&typeof f.focus=='function'&&document.contains(f))try{f.focus({preventScroll:true})}catch(_){}}
function bindSheetDrag(el){
  const panel=el.querySelector('.panel'),bd=el.querySelector('.backdrop'),body=el.querySelector('.body');
  if(!panel)return;
  if(body){body.addEventListener('focusin',e=>{if(e.target&&/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))setTimeout(()=>{try{e.target.scrollIntoView({block:'center',behavior:'smooth'})}catch(_){}},220)})}
  let sy=0,sx=0,dy=0,t0=0,drag=false,locked='';
  const onStart=e=>{
    if(!e.touches||e.touches.length!==1)return;
    const inHandle=!!e.target.closest('.sheet-handle,.head');
    if(!inHandle&&(!body||body.scrollTop>0))return;
    sy=e.touches[0].clientY;sx=e.touches[0].clientX;dy=0;t0=Date.now();drag=true;locked='';
  };
  const onMove=e=>{
    if(!drag||!e.touches||e.touches.length!==1)return;
    const cdy=e.touches[0].clientY-sy,cdx=e.touches[0].clientX-sx;
    if(!locked){
      if(Math.abs(cdy)<8&&Math.abs(cdx)<8)return;
      if(cdy>0&&Math.abs(cdy)>Math.abs(cdx))locked='y';
      else{drag=false;return}
    }
    if(locked==='y'){
      dy=Math.max(0,cdy);
      e.preventDefault();
      panel.style.transition='none';
      panel.style.transform=`translate3d(0,${dy}px,0)`;
      if(bd){bd.style.transition='none';bd.style.opacity=String(Math.max(0.08,1-dy/340))}
    }
  };
  const onEnd=()=>{
    if(!drag)return;
    drag=false;
    if(locked!=='y')return;
    const vel=dy/Math.max(1,Date.now()-t0);
    if(dy>=96||vel>0.55){
      if(typeof haptic=='function')haptic('selection');
      panel.style.transition='transform 160ms cubic-bezier(.4,0,1,1)';
      panel.style.transform='translate3d(0,100%,0)';
      if(bd){bd.style.transition='opacity 160ms ease';bd.style.opacity='0'}
      A.shclose();render();
    }else{
      panel.style.transition='transform 200ms cubic-bezier(.22,1,.36,1)';
      panel.style.transform='translate3d(0,0,0)';
      if(bd){bd.style.transition='opacity 200ms ease';bd.style.opacity=''}
      setTimeout(()=>{panel.style.transition='';panel.style.transform='';if(bd)bd.style.transition=''},210);
    }
  };
  panel.addEventListener('touchstart',onStart,{passive:true});
  panel.addEventListener('touchmove',onMove,{passive:false});
  panel.addEventListener('touchend',onEnd,{passive:true});
  panel.addEventListener('touchcancel',onEnd,{passive:true});
}
function renderSheet(){const el=$('#sheet'),s=S.sh;
  if(!s){
    if(shCloseT)return;
    if(el.classList.contains('on')&&!isReducedMotion()&&el.offsetHeight>0){
      el.classList.add('closing');
      shCloseT=setTimeout(()=>{shCloseT=null;el.className='';el.innerHTML='';document.documentElement.classList.remove('lock');document.body.classList.remove('lock');shT=null;restoreSheetFocus()},175);
      return;
    }
    el.className='';el.innerHTML='';document.documentElement.classList.remove('lock');document.body.classList.remove('lock');shT=null;restoreSheetFocus();return}
  if(shCloseT){clearTimeout(shCloseT);shCloseT=null;el.classList.remove('closing')}
  const old=el.querySelector('.body'),st=old&&shT==s.t?old.scrollTop:0,fresh=!(el.className=='on'&&shT==s.t),[title,body,foot]=SH[s.t](s);
  if(fresh&&!shPrevFocus&&document.activeElement&&!el.contains(document.activeElement))shPrevFocus=document.activeElement;
  el.className='on';document.documentElement.classList.add('lock');document.body.classList.add('lock');
  el.innerHTML=`<div class="backdrop${fresh?' fresh':''}" data-a="shclose"></div><div class="panel${fresh?' fresh':''}" role="dialog" aria-modal="true" aria-labelledby="sh-title"><div class="sheet-handle" aria-hidden="true"><span></span></div><div class="head"><h3 id="sh-title">${title}</h3>${iconBtn('shclose','x','Schließen')}</div><div class="body">${body}</div>${foot?`<div class="foot">${foot}</div>`:''}</div>`;
  const nb=el.querySelector('.body');if(nb)nb.scrollTop=st;shT=s.t;bindSheetDrag(el)}

/* ---------- Menü ---------- */
SH.menu=()=>{
  const all=menuTiles(),pri=all.filter(t=>t.p),sec=all.filter(t=>!t.p);
  const gHtml=pri.length?`<div class="tiles-grid">${pri.map(t=>`<button class="tile tile-pri" data-a="m_${t.k}"><span class="ti">${ico(t.i,22)}</span><b>${t.t}</b><small>${t.d}</small></button>`).join('')}</div>`:'';
  const sHtml=sec.length?`${pri.length?'<div class="lbl mt-s">Weitere Aktionen</div>':''}<div class="tiles tiles-sec">${sec.map(t=>`<button class="tile tile-sm" data-a="m_${t.k}"><span class="ti">${ico(t.i,20)}</span><b>${t.t}</b><small>${t.d}</small></button>`).join('')}</div>`:'';
  return['Was möchtest du tun?',gHtml+sHtml,''];
};

/* ---------- Füttern ---------- */
const feedShowQty=s=>invOn(s.kind)&&s.food&&s.food!='new'&&(!s.edit||s.oldTracked||s.trackNow);
function feedEffectiveDefH(s){
  const it=invItem(s.food);
  return Math.round((Number(it?it.default_amount_per_pet:invGlobalDef(s.kind))||1)*100);
}
function feedCatPortionsCheck(s){
  const names=Object.keys(s.sel||{}),defH=feedEffectiveDefH(s),cp=s.catPortions||{};
  let totalH=0,valid=true;
  const per={};
  for(const n of names){
    const raw=cp[n]==null?'':String(cp[n]).trim();
    if(raw===''){per[n]=defH;totalH+=defH}
    else{const h=parseDecH(raw);if(h==null||h<=0){valid=false;per[n]=null}else{per[n]=h;totalH+=h}}
  }
  return{valid,totalH,defH,per,names};
}
const rateBlock=(s,t='Wie hat’s geschmeckt?')=>{
  const names=Object.keys(s.sel||{});
  if(!names.length)return'';
  const showQty=feedShowQty(s),defStr=showQty?fmtDec(feedEffectiveDefH(s)/100):'';
  const cp=s.catPortions||{};
  return sect(t,names.map(n=>`<div class="rate"><div class="rate-head"><b>${esc(n)}</b>${showQty?`<label class="pet-qty" title="Menge für ${esc(n)} (leer = Standard ${esc(defStr)} Stk.)"><input type="text" inputmode="decimal" data-catqty="${esc(n)}" value="${esc(cp[n]==null?'':cp[n])}" placeholder="${esc(defStr)}"><span>Stk.</span></label>`:''}</div><div class="rts">${RL.map(r=>`<button type="button" class="rt r${rc(r.score)} ${s.sel[n]==r.score?'on':''}" data-a="frate" data-c="${esc(n)}" data-v="${r.score}">${r.emoji?`<span class="em">${esc(r.emoji)}</span>`:''}<span>${esc(r.label)}</span></button>`).join('')}</div></div>`).join('')+(showQty?`<div id="feed-inv-prev">${feedInvPreviewHtml(s)}</div>`:''));
};
const groupBtns=a=>{if(CATS.length<2)return'';const ca=CATS.filter(c=>c.sp!='dog'),dg=CATS.filter(c=>c.sp=='dog'),b=(k,l)=>`<button type="button" class="chip sm" data-a="${a}" data-v="${k}">${l}</button>`;
  return`<div class="row" style="margin-top:8px">${b('all','Alle ('+CATS.length+')')}${ca.length&&dg.length?(ca.length>1?b('cat','Alle Katzen'):'')+(dg.length>1?b('dog','Alle Hunde'):''):''}</div>`};
function feedInvPreviewHtml(s){
  if(!feedShowQty(s))return'';
  const it=invItem(s.food);
  if(!it)return'';
  const chk=feedCatPortionsCheck(s);
  if(!chk.names.length)return'';
  if(!chk.valid)return`<div class="warnbox">Bitte je Tier eine gültige Zahl größer als 0 eingeben (oder leer lassen für Standard).</div>`;
  const reqH=chk.totalH;
  let availH=Math.round((Number(it.current_stock)||0)*100);
  if(s.edit&&s.oldTracked&&String(s.oldFid)==String(s.food))availH+=Math.round((Number(s.oldDeducted)||0)*100);
  const newH=Math.max(0,availH-reqH),capped=reqH>availH;
  const vals=chk.names.map(n=>chk.per[n]),uniq=new Set(vals);
  const expr=uniq.size==1
    ? `${chk.names.length} ${chk.names.length==1?'Tier':'Tiere'} × ${fmtDec(vals[0]/100)} Stk. = <b>${fmtDec(reqH/100)} Stk.</b>`
    : `${chk.names.map(n=>`${esc(n)} ${fmtDec(chk.per[n]/100)}`).join(' + ')} = <b>${fmtDec(reqH/100)} Stk.</b>`;
  const srcHint=`Standard: ${fmtDec(chk.defH/100)} Stk. (${invSrcLabel(it.default_amount_source)}) · Leer = Standard`;
  const line=`${expr} Abzug (Bestand: ${fmtDec(availH/100)} → <b>${fmtDec(newH/100)} Stk.</b>)<br><small class="muted">${esc(srcHint)}</small>`;
  return capped
    ? `<div class="warnbox">${line}<br><small>Bestand reicht nicht aus und wird auf 0 Stk. gekappt – Fütterung kann trotzdem gespeichert werden.</small></div>`
    : `<div class="infobox">${line}</div>`;
}
function feedUntrackedNote(s){
  if(!invOn(s.kind)||!s.food||s.food=='new')return'';
  if(s.edit&&!s.oldTracked&&!s.trackNow){
    return sect('Bestand',`<p class="muted fine" style="margin-top:0">Diese ältere Fütterung wurde ohne Bestandsverwaltung gespeichert.</p><button type="button" class="chip sm" data-a="ftracknow">Jetzt vom Bestand abbuchen</button>`);
  }
  return'';
}
function renderManOptions(ms,curId,useInv){
  const opt=x=>`<option value="${x.id}" ${x.id==curId?'selected':''}>${esc(x.name)}</option>`;
  if(!useInv)return ms.map(opt).join('');
  const withS=ms.filter(x=>x.hasStock),noS=ms.filter(x=>!x.hasStock);
  if(withS.length&&noS.length){
    return`<optgroup label="Auf Lager">${withS.map(opt).join('')}</optgroup><optgroup label="Ohne Bestand">${noS.map(opt).join('')}</optgroup>`;
  }
  return ms.map(opt).join('');
}
function renderFoodOptions(fs,curId,useInv){
  const opt=x=>`<option value="${x.id}" ${x.id==curId?'selected':''}>${esc(x.name)}${useInv?` (${fmtDec((x.stockH||0)/100)} Stk.)`:''}</option>`;
  if(!useInv)return fs.map(opt).join('');
  const withS=fs.filter(x=>x.stockH>0),noS=fs.filter(x=>!(x.stockH>0));
  if(withS.length&&noS.length){
    return`<optgroup label="Auf Lager">${withS.map(opt).join('')}</optgroup><optgroup label="Ohne Bestand">${noS.map(opt).join('')}</optgroup>`;
  }
  return fs.map(opt).join('');
}
const medPicker=s=>{
  const chips=MEDS.map(m=>chip('fmed',m.id,m.id in s.ms,esc(m.name))).join('');
  const rows=Object.keys(s.ms).map(id=>{const m=MEDS.find(x=>x.id==id);return m?`<div class="medrow"><b>${esc(m.name)}</b><div class="inl"><input type="text" inputmode="decimal" data-b="sh.ms.${id}" value="${esc(s.ms[id])}" placeholder="Menge"><span class="unit">${esc(m.unit)}</span></div></div>`:''}).join('');
  return`<div class="row">${chips}${chip('nmedtog','',s.nmed,ico('plus',14)+' Neu','data-x')}</div>${s.nmed?newMedForm():''}${rows}${MEDS.length||s.nmed?'':'<p class="muted">Noch kein Präparat angelegt.</p>'}`};
const newMedForm=()=>`<div class="inl wrap">${inp('sh.nmn',{ph:'Name des Präparats'})}${inp('sh.nmd',{ph:'Menge, z. B. 1 oder 20'})}<input type="text" list="ulist" data-b="sh.nmu" value="${esc(S.sh.nmu||'')}" placeholder="Einheit, z. B. Tablette, mg">${unitList()}<button type="button" class="btn sm primary" data-a="newmed">OK</button></div>`;
function feedRotationInner(s){
  if(s.edit||typeof anOverdueForFeed!='function')return'';
  const ov=anOverdueForFeed(s.kind);
  if(!ov.length)return'';
  const open=!!s.rotOpen,useInv=invOn(s.kind);
  return`<div class="rot-box"><button type="button" class="rot-tog" data-a="frottog" aria-expanded="${open?'true':'false'}"><span class="row nowrap" style="gap:6px">${ico('repeat',15)}<b>Rotations-Impuls</b>${pill(ov.length+' überfällig','ok')}</span>${ico(open?'back':'chev',16)}</button>
  ${open?`<div class="rot-list"><p class="muted fine" style="margin:0 0 2px">Gut bewertete, verträgliche Sorten, die länger nicht im Napf waren – ein Tipp wählt sie direkt aus:</p>${ov.map(x=>{const it=useInv?invItem(x.food_id):null;const stTxt=it?` · ${fmtStk(it.current_stock)}`:'';return`<button type="button" class="rot-pick" data-a="frotpick" data-m="${x.manufacturer_id}" data-f="${x.food_id}"><span><b>${esc(x.food_name)}</b><small class="muted">${esc(x.manufacturer_name)} · vor ${x.days_since_last_fed} Tagen${esc(stTxt)}</small></span>${pill('Ø '+x.avg_score.toFixed(1),'good')}</button>`}).join('')}</div>`:''}</div>`;
}
const feedRotationBox=s=>s.edit?'':`<div id="feed-rot-box">${feedRotationInner(s)}</div>`;
SH.feed=s=>{
  const ks=['food','snack','drink'].filter(ft),KN={food:'Futter',snack:'Snacks',drink:'Getränke'},useInv=invOn(s.kind),ms=sortedFeedCatalog(s.kind),m=ms.find(x=>x.id==s.man),fs=m?m.foods:[];
  const names=[...new Set([...CATS.map(c=>c.name),...Object.keys(s.sel)])];
  let b='';
  if(!s.edit&&ks.length>1)b+=seg(ks.map(k=>[k,KN[k],k=='food'?'bowl':k=='snack'?'cookie':'glass']),s.kind,'fkind');
  if(!CATS.length)return[s.edit?'Fütterung bearbeiten':'Füttern',empty('paw','Noch kein Tier','Lege zuerst ein Tier an.',`<button class="btn primary" data-a="newpet">Tier anlegen</button>`),''];
  b+=sect('Wer hat gefressen?',`<div class="chips">${names.map(n=>achip(n,n in s.sel,'fcat')).join('')}</div>${groupBtns('fgrp')}`);
  b+=feedRotationBox(s);
  b+=sect(s.kind=='snack'?'Welcher Snack?':s.kind=='drink'?'Welches Getränk?':'Welches Futter?',
    `<select data-b="sh.man" data-ch="fman">${renderManOptions(ms,s.man,useInv)}<option value="new" ${s.man=='new'?'selected':''}>+ Neuen Hersteller anlegen …</option></select>`+
    (s.man=='new'||!ms.length?`<div class="inl">${inp('sh.nn',{ph:'Name des Herstellers'})}<button type="button" class="btn sm primary" data-a="fnewman">OK</button></div>`:'')+
    (m?`<div style="height:8px"></div><select data-b="sh.food" data-ch="ffood">${renderFoodOptions(fs,s.food,useInv)}<option value="new" ${s.food=='new'?'selected':''}>+ Neue Sorte anlegen …</option></select>`:'')+
    (m&&(s.food=='new'||!fs.length)?`<div class="inl">${inp('sh.nfn',{ph:'Name der Sorte'})}<button type="button" class="btn sm primary" data-a="fnewfood">OK</button></div>`:''));
  b+=feedUntrackedNote(s);
  b+=rateBlock(s);
  if(!s.edit&&ft('meds'))b+=sect('Präparat',sw('sh.dm','Präparat zusammen mit dieser Fütterung gegeben',true)+(s.dm?medPicker(s):'<p class="muted">Gabe ohne Fütterung erfasst du über Eintragen → Präparat.</p>'));
  b+=sect('Zeitpunkt & Notiz',`<input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}"><div style="height:8px"></div>${inp('sh.note',{ph:'Notiz (optional), z. B. nur halbe Portion'})}`);
  const portOk=!feedShowQty(s)||feedCatPortionsCheck(s).valid;
  const ok=!s.saving&&Object.keys(s.sel).length&&s.food&&s.food!='new'&&s.man!='new'&&portOk;
  return[s.edit?'Fütterung bearbeiten':'Füttern',b,`<button class="btn primary block" id="fsave-btn" data-a="fsave" ${ok?'':'disabled'}>${ico('check',18)} ${s.edit?'Änderungen speichern':'Fütterung speichern'}</button>`]};
A.fkind=d=>{S.sh=feedInit(d.v)};
A.fcat=d=>{const s=S.sh;d.v in s.sel?delete s.sel[d.v]:s.sel[d.v]=NR()};
A.fgrp=d=>{CATS.filter(c=>d.v=='all'||(d.v=='dog')==(c.sp=='dog')).forEach(c=>{S.sh.sel[c.name]=S.sh.sel[c.name]||NR()})};
A.frate=d=>{S.sh.sel[d.c]=+d.v};
A.ftracknow=()=>{if(S.sh){S.sh.trackNow=true;S.sh.catPortions={}}};
A.fman=v=>{const s=S.sh,m=sortedFeedCatalog(s.kind).find(x=>x.id==v);s.food=m&&m.foods[0]?m.foods[0].id:'';if(!s.edit)s.catPortions={}};
A.ffood=()=>{if(S.sh&&!S.sh.edit)S.sh.catPortions={}};
A.frottog=()=>{if(S.sh)S.sh.rotOpen=!S.sh.rotOpen};
A.frotpick=d=>{if(!S.sh)return;S.sh.man=ID(d.m);S.sh.food=ID(d.f);S.sh.catPortions={};S.sh.rotOpen=false};
A.fnewman=T(async()=>{const s=S.sh,n=(s.nn||'').trim();if(!n)return;const r=await API('POST','/api/catalog/manufacturers',{name:n,kind:s.kind});return()=>{s.man=r.id;s.food='';s.nn=''}});
A.fnewfood=T(async()=>{const s=S.sh,n=(s.nfn||'').trim();if(!n||!s.man)return;const r=await API('POST','/api/foods',{manufacturer_id:ID(s.man),name:n});return()=>{s.food=r.id;s.nfn=''}});
A.fmed=d=>{const s=S.sh;if(d.v in s.ms)delete s.ms[d.v];else{const m=MEDS.find(x=>x.id==d.v);s.ms[d.v]=m?m.dose:''}};
A.nmedtog=()=>{S.sh.nmed=!S.sh.nmed};
A.newmed=T(async()=>{const s=S.sh,n=(s.nmn||'').trim();if(!n)return;const r=await API('POST','/api/meds',{name:n,dose:s.nmd||'',unit:s.nmu||''});return()=>{if(s.t=='feed')s.ms[r.id]=s.nmd||'';else{s.med=r.id;s.dose=s.nmd||''}s.nmed=false;s.nmn='';s.nmd='';s.nmu=''}});
const feedPend=(kind,mid,fid,cats,note,ts)=>{const m=(CAT[kind]||[]).find(x=>x.id==mid),f=m&&m.foods.find(x=>x.id==fid);return{t:'feed',kind,mid,fid,man:m?m.name:'',food:f?f.name:'',cats:{...cats},note,ts}};
function buildCatPortionsPayload(s){
  const names=Object.keys(s.sel||{}),cp=s.catPortions||{},out={};
  for(const n of names){
    const raw=cp[n]==null?'':String(cp[n]).trim();
    if(raw===''){out[n]=null}
    else{const h=parseDecH(raw);if(h==null||h<=0)return null;out[n]=h/100}
  }
  return out;
}
A.fsave=T(async()=>{const s=S.sh;if(!s||s.saving)return;const names=Object.keys(s.sel);if(!names.length||!s.food)return;const ts=s.ts||nowIso();
  const body={cat_ratings:s.sel,manufacturer_id:ID(s.man),food_id:ID(s.food),notes:s.note,timestamp:ts,kind:s.kind};
  if(feedShowQty(s)){const cp=buildCatPortionsPayload(s);if(!cp){toast('Menge je Tier muss größer als 0 sein (oder leer für Standard)');return}body.cat_portions=cp}
  s.saving=true;render();
  let res=null;
  try{
    if(s.edit)res=await API('PUT','/api/feedings/batch/'+encodeURIComponent(s.edit),body);
    else res=await mut('POST','/api/feedings',body,null,feedPend(s.kind,ID(s.man),ID(s.food),s.sel,s.note,ts));
    if(!s.edit&&s.dm&&ft('meds'))for(const [id,dose] of Object.entries(s.ms)){const mm=MEDS.find(x=>x.id==id),ds=doseStr(mm,dose);await mut('POST','/api/med-logs',{cat_names:names,med_id:+id,dose:ds,with_food:true,timestamp:ts,notes:''},null,{t:'med',med:mm?mm.name:'',dose:ds,wf:true,cats:names,note:'',ts})}
    const n=Object.keys(s.ms).length,all=Object.values(s.sel).every(r=>r==NR()),capped=!!(res&&res.inventory&&res.inventory.capped);
    S.sh=null;
    return()=>{
      if(capped)toast('Fütterung gespeichert. Bestand war nicht ausreichend und wurde auf 0 Stk. gesetzt.');
      else toast(s.edit?'Fütterung aktualisiert':okMsg(s.dm&&n?'Fütterung mit Präparat gespeichert':all?'Alle haben’s geliebt':'Fütterung gespeichert'));
    };
  }catch(e){s.saving=false;throw e}});

/* ---------- Einkauf verbuchen (Batch-Buchung) ---------- */
function purchaseSelected(s){
  const out=[];
  for(const [fid,raw] of Object.entries(s.qty||{})){
    const h=parseDecH(raw);
    if(h!=null&&h>0)out.push({food_id:ID(fid),qtyH:h,quantity:h/100});
  }
  return out;
}
function purchaseFootHtml(s){
  const sel=purchaseSelected(s),totalH=sel.reduce((a,x)=>a+x.qtyH,0);
  return`<button class="btn primary block" id="psave-btn" data-a="psave" ${s.saving||!sel.length?'disabled':''}>${ico('check',18)} Einkauf verbuchen${sel.length?` (${sel.length} Artikel, ${fmtDec(totalH/100)} Stk.)`:''}</button>`;
}
SH.purchase=s=>{
  const items=INV.items||[];
  const kindOpts=[['all','Alle']];
  if(invOn('food'))kindOpts.push(['food','Futter']);
  if(invOn('snack'))kindOpts.push(['snack','Snacks']);
  if(!kindOpts.some(x=>x[0]==s.kind))s.kind='all';
  const q=(s.q||'').trim().toLowerCase();
  const list=items.filter(it=>{
    if(s.kind!='all'&&it.kind!=s.kind)return false;
    if(s.onlyLow&&!it.is_below_min)return false;
    if(q&&!(it.item_name||'').toLowerCase().includes(q))return false;
    return true;
  });

  // Rein alphabetisch nach Hersteller und innerhalb jedes Herstellers alphabetisch nach Sorte gruppieren
  const gMap=new Map();
  list.forEach(it=>{
    const key=String(it.manufacturer_id);
    if(!gMap.has(key))gMap.set(key,{id:it.manufacturer_id,name:it.manufacturer_name,kind:it.kind,items:[]});
    gMap.get(key).items.push(it);
  });
  const groups=[...gMap.values()]
    .sort((a,b)=>feedAlpha(a.name,b.name))
    .map(g=>({...g,items:g.items.sort((a,b)=>feedAlpha(a.name,b.name))}));

  let b=`<p class="muted" style="margin-top:0">Buche gekaufte Futter- und Snack-Päckchen (Stk.) in einem Schritt ein.</p>`;
  b+=`<div class="inl" style="margin-top:0;margin-bottom:8px"><input type="text" id="pq" data-b="sh.q" value="${esc(s.q||'')}" placeholder="Hersteller oder Sorte suchen …">${s.q?`<button type="button" class="ib" data-a="pqclr" aria-label="Suche leeren">${ico('x',16)}</button>`:''}</div>`;
  b+=`<div class="chips" style="margin-bottom:10px">${kindOpts.length>2?kindOpts.map(([k,l])=>chip('pkind',k,s.kind==k,l)).join(''):''}${chip('plow','',s.onlyLow,'Nur unter Mindestbestand')}</div>`;

  if(!items.length)b+=empty('box','Keine Artikel','Lege zuerst Hersteller und Sorten im Katalog an.','');
  else if(!groups.length)b+=empty('filter','Keine Treffer','Keine Artikel für diesen Filter gefunden.','');
  else b+=`<div class="purch-groups">${groups.map(g=>{
    const collapsed=!!(s.co&&s.co['m'+g.id]);
    const pickedH=g.items.reduce((acc,it)=>{const h=parseDecH(s.qty[it.food_id]);return acc+(h!=null&&h>0?h:0)},0);
    return`<div class="purch-man">
    <button type="button" class="row between nowrap inv-man-tog purch-man-head" style="width:100%;margin-bottom:${collapsed?0:10}px" data-a="pcoll" data-id="m${g.id}">
      <span class="row nowrap grow" style="gap:8px">
        <span class="ib sm">${ico(collapsed?'chev':'back',15)}</span>
        <span class="row" style="gap:6px"><b>${esc(g.name)}</b>${pill(KL[g.kind]||g.kind)}${pickedH>0?pill('+'+fmtDec(pickedH/100)+' Stk.','good'):''}</span>
      </span>
      <span class="muted fine" style="margin:0;flex:none">${g.items.length} ${g.items.length==1?'Sorte':'Sorten'}</span>
    </button>
    ${collapsed?'':`<div class="purch-list">${g.items.map(it=>{
      const raw=s.qty[it.food_id]||'',qH=parseDecH(raw),curH=Math.round((Number(it.current_stock)||0)*100);
      const has=qH!=null&&qH>0,nextH=has?curH+qH:curH;
      return`<div class="purch-row ${it.is_below_min?'low':''} ${has?'picked':''}">
        <div class="row between nowrap" style="margin-bottom:6px">
          <div class="grow">
            <b>${esc(it.name)}</b>
            <small class="muted">Bestand: <b>${esc(fmtStk(it.current_stock))}</b>${it.min_stock!=null?` · Min: ${esc(fmtStk(it.min_stock))}`:''}</small>
          </div>
          ${it.is_below_min?pill(it.current_stock<=0?'Leer':'Knapp',it.current_stock<=0?'bad':'ok'):''}
        </div>
        <div class="inl" style="margin-top:0">
          <input type="text" inputmode="decimal" data-b="sh.qty.${it.food_id}" data-pid="${it.food_id}" value="${esc(raw)}" placeholder="0">
          <span class="unit">Stk.</span>
          ${[1,2,5,10].map(n=>`<button type="button" class="chip sm" data-a="padd" data-id="${it.food_id}" data-n="${n}">+${n}</button>`).join('')}
          ${has?`<button type="button" class="ib dng" data-a="pclr" data-id="${it.food_id}" aria-label="Entfernen">${ico('x',14)}</button>`:''}
        </div>
        <div class="purch-prev" id="purch-prev-${it.food_id}">${has?`<small>Vorschau: <b>${esc(fmtStk(curH/100))} → ${esc(fmtStk(nextH/100))}</b></small>`:''}</div>
      </div>`;
    }).join('')}</div>`}
  </div>`;
  }).join('')}</div>`;
  b+=`<div style="margin-top:10px">${inp('sh.note',{ph:'Notiz zum Einkauf (optional), z. B. Fressnapf'})}</div>`;
  return['Einkauf verbuchen',b,`<div id="purch-foot">${purchaseFootHtml(s)}</div>`]};
A.pkind=d=>{if(S.sh)S.sh.kind=d.v};
A.plow=()=>{if(S.sh)S.sh.onlyLow=!S.sh.onlyLow};
A.pqclr=()=>{if(S.sh)S.sh.q=''};
A.pcoll=d=>{if(S.sh){S.sh.co=S.sh.co||{};S.sh.co[d.id]=!S.sh.co[d.id]}};
A.padd=d=>{const s=S.sh;if(!s)return;const cur=parseDecH(s.qty[d.id])||0,add=Math.round(Number(d.n)*100);s.qty[d.id]=fmtDec((cur+add)/100)};
A.pclr=d=>{if(S.sh)delete S.sh.qty[d.id]};
A.psave=T(async()=>{const s=S.sh;if(!s||s.saving)return;const sel=purchaseSelected(s);if(!sel.length){toast('Bitte mindestens eine Menge größer als 0 eingeben');return}
  s.saving=true;render();
  try{
    const r=await API('POST','/api/inventory/purchases',{items:sel.map(x=>({food_id:x.food_id,quantity:x.quantity})),note:s.note||''});
    S.sh=null;
    return()=>toast(`Einkauf verbucht (${r.count} Artikel aktualisiert)`);
  }catch(e){s.saving=false;throw e}});

/* ---------- Präparat separat ---------- */
SH.meds=s=>{
  if(!CATS.length)return['Präparat',empty('paw','Noch kein Tier','',`<button class="btn primary" data-a="newpet">Tier anlegen</button>`),''];
  const b=sect('Wer bekommt es?',`<div class="chips">${CATS.map(c=>achip(c.name,c.name in s.sel,'mcat')).join('')}</div>${CATS.length>1?`<div class="row" style="margin-top:8px"><button type="button" class="chip sm" data-a="mall">Alle (${CATS.length})</button></div>`:''}`)+
   sect('Welches Präparat?',(MEDS.length?`<select data-b="sh.med" data-ch="medsel">${MEDS.map(x=>`<option value="${x.id}" ${x.id==s.med?'selected':''}>${esc(x.name)}</option>`).join('')}</select><div style="height:8px"></div>`:'<p class="muted">Noch kein Präparat angelegt.</p>')+
     `<div class="row">${chip('nmedtog','',s.nmed,ico('plus',14)+' Neues Präparat')}</div>${s.nmed?newMedForm():''}`+
     `<div style="height:8px"></div><div class="inl"><input type="text" inputmode="decimal" data-b="sh.dose" value="${esc(s.dose)}" placeholder="Menge"><span class="unit">${esc((MEDS.find(x=>x.id==s.med)||{}).unit||'')}</span></div>`+sw('sh.wf','Zusammen mit einer Fütterung gegeben'))+
   sect('Zeitpunkt & Anmerkung',`<input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}"><div style="height:8px"></div>${inp('sh.note',{ph:'Anmerkung (optional), z. B. in Leckerli versteckt'})}`);
  return['Präparat geben',b,`<button class="btn primary block" data-a="msave" ${Object.keys(s.sel).length&&s.med?'':'disabled'}>${ico('check',18)} Präparat speichern</button>`]};
A.mcat=d=>{const s=S.sh;d.v in s.sel?delete s.sel[d.v]:s.sel[d.v]=1};
A.mall=()=>{CATS.forEach(c=>{S.sh.sel[c.name]=1})};
A.medsel=v=>{const m=MEDS.find(x=>x.id==v);if(m)S.sh.dose=m.dose};
A.msave=T(async()=>{const s=S.sh,names=Object.keys(s.sel),m=MEDS.find(x=>x.id==s.med);if(!names.length||!m)return;
  const ds=doseStr(m,s.dose),ts=s.ts||nowIso();await mut('POST','/api/med-logs',{cat_names:names,med_id:m.id,dose:ds,with_food:!!s.wf,notes:s.note,timestamp:ts},null,{t:'med',med:m.name,dose:ds,wf:!!s.wf,cats:names,note:s.note,ts});S.sh=null;
  return()=>toast(okMsg(m.name+' für '+names.join(', ')+' eingetragen'))});

/* ---------- Vorfall ---------- */
const photoPick=(show,multi)=>show?`<div class="row nowrap photobtns"><label class="photo">${ico('camera',20)}<span>Foto aufnehmen</span><input type="file" id="xcam" accept="image/*" capture="environment"></label><label class="photo">${ico('image',20)}<span>Aus Galerie wählen</span><input type="file" id="ximg" accept="image/*" ${multi?'multiple':''}></label></div>`:'';
const photoBox=s=>`${s.pv.length?`<div class="thumbs">${s.pv.map((u,i)=>`<div class="th"><img src="${u}" alt="Vorschau" data-a="zoom" data-src="${u}"><button type="button" class="x" data-a="xrm" data-i="${i}" aria-label="Entfernen">${ico('x',12)}</button></div>`).join('')}</div>`:''}${photoPick(s.ty=='vomit'?!s.files.length:s.files.length<4,s.ty!='vomit')}`;
SH.inc=s=>{
  const ts=incTypes();let b='';
  if(!CATS.length)return['Vorfall',empty('paw','Noch kein Tier','',`<button class="btn primary" data-a="newpet">Tier anlegen</button>`),''];
  if(ts.length>1)b+=seg(ts,s.ty,'ity');
  b+=sect('Welches Tier?',`<div class="chips">${CATS.map(c=>achip(c.name,s.cat==c.name,'icat')).join('')}${chip('icat','Unbekannt',s.cat=='Unbekannt','Unbekannt')}</div>`);
  const shInfo=(k,t)=>typeof anInfoBtn=='function'?anInfoBtn(k,t):'';
  if(s.ty=='vomit')b+=`<div class="sect"><div class="row between nowrap" style="margin-bottom:6px"><div class="lbl" style="margin:0">Was wurde erbrochen?</div>${shInfo('vomit_type','Was wurde erbrochen?')}</div><div class="grid2">${VT.filter(t=>!t.hidden).map(t=>`<button type="button" class="opt ${s.vtype==t.key?'on':''}" data-a="vtype" data-v="${t.key}"><b>${t.emoji?esc(t.emoji)+' ':''}${esc(t.label)}</b><small>${t.relevant?'futterrelevant':'nicht futterrelevant'}</small></button>`).join('')}</div></div>`+
    `<div class="sect"><div class="row between nowrap" style="margin-bottom:6px"><div class="lbl" style="margin:0">Details (optional, schnell per Chip)</div>${shInfo('vomit_meta','Optionale Spuck-Metadaten')}</div>`+
    `<div class="lbl" style="margin-top:0">Menge</div><div class="chips">${VM_VOL.map(([k,l])=>chip('vvol',k,s.vol==k,l)).join('')}</div>`+
    `<div class="lbl" style="margin-top:8px">Konsistenz</div><div class="chips">${VM_CON.map(([k,l])=>chip('vcon',k,s.con==k,l)).join('')}</div>`+
    `<div class="lbl" style="margin-top:8px">Merkmale</div><div class="chips">${VM_FLG.map(([k,l])=>chip('vflg',k,!!(s.vflags&&s.vflags[k]),l)).join('')}</div></div>`;
  if(s.ty=='stool')b+=`<div class="sect"><div class="row between nowrap" style="margin-bottom:6px"><div class="lbl" style="margin:0">1-Tap-Schnellerfassung</div>${shInfo('stool_quick','1-Tap Kot-Log')}</div><div class="chips">${STOOL_QUICK.map(([br,l,sub])=>`<button type="button" class="chip ${s.bristol==br?'on':''}" data-a="sqsave" data-v="${br}" title="${esc(sub)}">${esc(l)} (${br})</button>`).join('')}</div><p class="muted fine">Ein Tipp speichert sofort mit aktueller Uhrzeit – oder wähle unten Bristol 1–7, Auffälligkeiten &amp; Fotos.</p></div>`+
    `<div class="sect"><div class="row between nowrap" style="margin-bottom:6px"><div class="lbl" style="margin:0">Bristol-Stuhlform</div>${shInfo('bristol','Bristol-Stuhlform')}</div><div class="grid2">${BR.map(x=>`<button type="button" class="opt ${s.bristol==x[0]?'on':''}" data-a="xb" data-v="${x[0]}"><b>${x[0]} · ${x[1]}</b><small>${x[2]}</small></button>`).join('')}</div><div class="lbl mt-s">Auffälligkeiten (optional)</div><div class="chips">${Object.entries(FL).map(([k,l])=>chip('xflag',k,s.flags[k],l)).join('')}</div></div>`;
  if(s.ty=='finding')b+=sect('Was ist aufgefallen?',`<div class="grid2">${Object.entries(FK).map(([k,[l,i]])=>`<button type="button" class="opt ${s.fkind==k?'on':''}" data-a="xkind" data-v="${k}"><b>${l}</b></button>`).join('')}</div><div style="height:8px"></div>${inp('sh.loc',{ph:'Stelle (optional), z. B. linkes Ohr'})}`);
  b+=sect(s.ty=='vomit'?'Foto':'Fotos (bis zu 4)',photoBox(s));
  b+=sect('Zeitpunkt & Notiz',`<input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}"><div style="height:8px"></div>${inp('sh.note',{ph:'Notiz (optional)'})}`);
  const ok=s.cat&&(s.ty!='stool'||s.bristol);
  return['Vorfall erfassen',b,`<button class="btn primary block" data-a="isave" ${ok?'':'disabled'}>${ico('check',18)} ${s.ty=='vomit'?'Spuck-Ereignis speichern':s.ty=='stool'?'Kot speichern':'Auffälligkeit speichern'}</button>`+(s.ty=='stool'?'<p class="muted fine">Die Bristol-Skala dient nur der Orientierung. Bei anhaltenden Auffälligkeiten oder Blut bitte tierärztlich abklären.</p>':'')]};
A.ity=d=>{const s=S.sh;s.ty=d.v;s.pv.forEach(u=>URL.revokeObjectURL(u));s.files=[];s.pv=[]};
A.icat=d=>{S.sh.cat=d.v};A.vtype=d=>{S.sh.vtype=d.v};A.vvol=d=>{S.sh.vol=S.sh.vol==d.v?'':d.v};A.vcon=d=>{S.sh.con=S.sh.con==d.v?'':d.v};A.vflg=d=>{S.sh.vflags=S.sh.vflags||{};S.sh.vflags[d.v]=!S.sh.vflags[d.v]};A.xb=d=>{S.sh.bristol=+d.v};A.xflag=d=>{S.sh.flags[d.v]=!S.sh.flags[d.v]};A.xkind=d=>{S.sh.fkind=d.v};
A.sqsave=T(async d=>{const s=S.sh;if(!s||!s.cat)return;const br=+d.v,ts=s.ts||nowIso();
  const E2=[['cat_name',s.cat],['kind','stool'],['bristol',br],['details',''],['timestamp',ts],['notes',s.note||'']];
  await mut('POST','/api/findings',undefined,E2,{t:'find',cat:s.cat,kind:'stool',bristol:br,flags:[],loc:'',note:s.note||'',ts});
  S.sh=null;return()=>toast(okMsg('Kot (Bristol '+br+') dokumentiert'))});
A.xrm=d=>{const s=S.sh;URL.revokeObjectURL(s.pv[d.i]);s.files.splice(d.i,1);s.pv.splice(d.i,1)};
A.isave=T(async()=>{const s=S.sh,ts=s.ts||nowIso(),E2=[['cat_name',s.cat],['timestamp',ts],['notes',s.note||'']];
  if(s.ty=='vomit'){E2.push(['vomit_type',s.vtype]);
    if(s.vol)E2.push(['volume',s.vol]);
    if(s.con)E2.push(['consistency',s.con]);
    VM_FLG.forEach(([k])=>{if(s.vflags&&s.vflags[k])E2.push([k,'1'])});
    if(s.files[0])E2.push(['image',s.files[0]]);
    const r=await mut('POST','/api/vomits',undefined,E2,{t:'vomit',cat:s.cat,type:s.vtype,note:s.note,ts});S.sh=null;
    return()=>{if(r.queued){toast(okMsg('Gespeichert'));return}const v=V0.find(x=>x.id==r.id);if(v)S.sh={t:'res',v}}}
  const fl=Object.keys(s.flags).filter(k=>s.flags[k]),kind=s.ty=='stool'?'stool':s.fkind;
  E2.push(['kind',kind]);if(s.ty=='stool'){E2.push(['bristol',s.bristol]);E2.push(['details',fl.join(',')])}else E2.push(['location',s.loc||'']);
  s.files.forEach(f=>E2.push(['images',f]));
  await mut('POST','/api/findings',undefined,E2,{t:'find',cat:s.cat,kind,bristol:s.bristol,flags:fl,loc:s.loc,note:s.note,ts});const st=s.ty=='stool';S.sh=null;
  return()=>toast(okMsg(st?'Kot dokumentiert':'Auffälligkeit dokumentiert'))});
SH.res=s=>{const v=s.v,l=rel(v)?lk(v):[];
  return['Zuordnung',`<div class="card flat">${!rel(v)?'<p>Nicht futterrelevant – keine Mahlzeiten zugeordnet.</p>':l.length?`<p><b>Gefüttert in den 12 h davor:</b></p><ul class="plain">${l.map(b=>`<li>${hm(b.ts)} ${esc(b.man)} – ${esc(b.food)}</li>`).join('')}</ul>`:'<p>Keine Mahlzeit in den 12 h davor gefunden.</p>'}</div>`,`<button class="btn primary block" data-a="shclose">Fertig</button>`]};

/* ---------- Messwert ---------- */
SH.meas=s=>{const f=HF.fields.find(x=>x.id==s.f);
  if(!CATS.length)return['Messwert',empty('paw','Noch kein Tier','',`<button class="btn primary" data-a="newpet">Tier anlegen</button>`),''];
  return['Messwert',sect('Welches Tier?',`<div class="chips">${CATS.map(c=>achip(c.name,s.cat==c.name,'mecat')).join('')}</div>`)+
   sect('Was wurde gemessen?',sel('sh.f',HF.fields.map(x=>[x.id,x.name+(x.unit?' ('+x.unit+')':'')])))+
   sect('Wert',`<div class="inl"><input type="text" inputmode="decimal" data-b="sh.val" value="${esc(s.val)}" placeholder="Wert">${f&&f.unit?`<span class="unit">${esc(f.unit)}</span>`:''}</div><div style="height:8px"></div><input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}"><div style="height:8px"></div>${inp('sh.note',{ph:'Notiz (optional)'})}`),
   `<button class="btn primary block" data-a="measave" ${s.cat&&s.f?'':'disabled'}>${ico('check',18)} Wert speichern</button>`]};
A.mecat=d=>{S.sh.cat=d.v};
A.measave=T(async()=>{const s=S.sh,v=String(s.val).replace(',','.').trim(),c=catByName(s.cat);if(v===''||isNaN(+v)){toast('Bitte einen Wert eingeben');return}
  const ts=s.ts||nowIso(),fl=HF.fields.find(x=>x.id==s.f);await mut('POST','/api/health/values',{cat_id:c.id,field_id:ID(s.f),value:+v,ts,note:s.note||''},null,{t:'val',cat_id:c.id,field_id:ID(s.f),value:+v,ts,note:s.note||'',label:fl?fl.name:''});S.sh=null;return()=>toast(okMsg('Wert gespeichert'))});

/* ---------- Behandlungs-Log ---------- */
SH.tlog=s=>{const a=activeTR(),lt=LOGT.find(x=>x[0]==s.type);
  if(!a.length)return['Behandlung',empty('pulse','Keine laufende Behandlung','Starte eine Behandlung in der Tier-Akte.',''),''];
  return['Behandlungs-Eintrag',sect('Behandlung',sel('sh.tid',a.map(t=>[t.id,t.title+' ('+t.cat_name+')'])))+
   sect('Art',`<div class="chips">${LOGT.map(([k,i])=>chip('tltype',k,s.type==k,ico(i,14)+' '+k)).join('')}</div>`)+
   sect('Beschreibung & Zeit',`${inp('sh.comment',{ph:lt?lt[2]:''})}<div style="height:8px"></div><input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}">`)+
   `<div class="infobox"><b>Behandlung beenden?</b><br>Tippe auf der Startseite („Heute“) in der Karte der Behandlung auf den grünen Knopf „Behandlung abschließen“ – oder in der Tier-Akte unter Behandlungen. Die Behandlung wird dann archiviert und die Erinnerungen enden.</div>`,
   `<button class="btn primary block" data-a="tlsave">${ico('check',18)} Eintrag speichern</button>`]};
A.tltype=d=>{S.sh.type=d.v};
A.tlsave=T(async()=>{const s=S.sh;const ts=s.ts||nowIso();await mut('POST','/api/health/treatments/'+s.tid+'/logs',{log_type:s.type,value_comment:s.comment,timestamp:ts},null,{t:'tlog',tid:ID(s.tid),type:s.type,comment:s.comment,ts});S.sh=null;return()=>toast(okMsg('Eintrag gespeichert'))});

/* ---------- Bearbeiten (Verlauf) ---------- */
SH.emed=s=>['Präparat bearbeiten',`<p class="muted"><b>${esc(s.med)}</b> – ${esc(s.cats.join(', '))}</p>`+sect('Dosis',inp('sh.dose',{ph:'z. B. 1 Tablette'})+sw('sh.wf','Zusammen mit der Fütterung gegeben'))+sect('Zeitpunkt & Anmerkung',`<input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}"><div style="height:8px"></div>${inp('sh.note',{ph:'Anmerkung (optional)'})}`),`<button class="btn primary block" data-a="emsave">${ico('check',18)} Änderungen speichern</button>`];
A.emsave=T(async()=>{const s=S.sh;await API('PUT','/api/med-logs/batch/'+encodeURIComponent(s.id),{dose:s.dose,with_food:!!s.wf,timestamp:s.ts,notes:s.note});S.sh=null;return()=>toast('Präparat aktualisiert')});
SH.evomit=s=>{const names=[...new Set([...CATS.map(c=>c.name),...(s.cat&&s.cat!='Unbekannt'?[s.cat]:[])])];
  return['Spuck-Ereignis bearbeiten',sect('Welches Tier?',`<div class="chips">${names.map(n=>achip(n,s.cat==n,'icat')).join('')}${chip('icat','Unbekannt',s.cat=='Unbekannt','Unbekannt')}</div>`)+sect('Art',`<div class="grid2">${VT.filter(t=>!t.hidden||t.key==s.vtype).map(t=>`<button type="button" class="opt ${s.vtype==t.key?'on':''}" data-a="vtype" data-v="${t.key}"><b>${t.emoji?esc(t.emoji)+' ':''}${esc(t.label)}</b><small>${t.relevant?'futterrelevant':'nicht futterrelevant'}</small></button>`).join('')}</div>`)+
   sect('Details (optional)',`<div class="lbl" style="margin-top:0">Menge</div><div class="chips">${VM_VOL.map(([k,l])=>chip('vvol',k,s.vol==k,l)).join('')}</div>`+
   `<div class="lbl" style="margin-top:8px">Konsistenz</div><div class="chips">${VM_CON.map(([k,l])=>chip('vcon',k,s.con==k,l)).join('')}</div>`+
   `<div class="lbl" style="margin-top:8px">Merkmale</div><div class="chips">${VM_FLG.map(([k,l])=>chip('vflg',k,!!(s.vflags&&s.vflags[k]),l)).join('')}</div>`)+
   sect('Zeitpunkt & Notiz',`<input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}"><div style="height:8px"></div>${inp('sh.note',{ph:'Notiz (optional)'})}`)+
   sect('Foto',(s.img&&!s.rm?`<img class="thumb" src="${esc(s.img)}" alt="" data-a="zoom" data-src="${esc(s.img)}">`:'')+(s.files.length?`<p class="muted">Neues Foto: ${esc(s.files[0].name)}</p>`:'')+photoPick(true,false)+(s.img&&!s.rm&&!s.files.length?'<button type="button" class="btn sm ghost" data-a="vdrm" style="margin-top:8px">Foto entfernen</button>':'')),
   `<button class="btn primary block" data-a="evsave">${ico('check',18)} Änderungen speichern</button>`]};
A.vdrm=()=>{S.sh.rm=true};
A.evsave=T(async()=>{const s=S.sh,fd=new FormData();fd.append('cat_name',s.cat);fd.append('vomit_type',s.vtype);fd.append('timestamp',s.ts);fd.append('notes',s.note);
  fd.append('volume',s.vol||'');fd.append('consistency',s.con||'');
  VM_FLG.forEach(([k])=>fd.append(k,(s.vflags&&s.vflags[k])?'1':'0'));
  if(s.rm)fd.append('remove_image','1');if(s.files[0])fd.append('image',s.files[0]);
  await API('PUT','/api/vomits/'+s.id,undefined,fd);S.sh=null;return()=>toast('Spuck-Ereignis aktualisiert')});
SH.event=s=>{
  const vet=!!s.vetMode;
  const ok=!!(s.title||'').trim()&&(!vet||!!s.aid);
  const shInfo=typeof anInfoBtn=='function'?anInfoBtn('events','Event-Overlays im Zeitstrahl'):'';
  const petChips=vet
    ? sect('Welches Tier?',`<div class="chips">${CATS.map(c=>achip(c.name,String(s.aid)==String(c.id),'evaid',String(c.id))).join('')}</div>`)
    : sect('Betroffenes Tier',`<div class="chips">${chip('evaid','',!s.aid,'Alle Tiere')}${CATS.map(c=>achip(c.name,!s.aid||String(s.aid)==String(c.id),'evaid',String(c.id))).join('')}</div>`);
  const pickList=EV_PICK_TYPES.some(([k])=>k==s.et)?EV_PICK_TYPES:[...EV_PICK_TYPES,[s.et,evTypeLabel(s.et)]];
  const typeSect=vet?'':`<div class="sect"><div class="row between nowrap" style="margin-bottom:6px"><div class="lbl" style="margin:0">Art des Ereignisses</div>${shInfo}</div><div class="chips">${pickList.map(([k,l])=>chip('evtype',k,s.et==k,l)).join('')}</div></div>`;
  const timeInput=s.allDay
    ? `<input type="date" data-b="sh.day" value="${esc(s.day||(s.ts||'').slice(0,10))}">`
    : `<input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}"><div style="height:8px"></div><div class="inl"><span class="muted">Dauer</span><input type="number" min="5" max="1440" inputmode="numeric" data-b="sh.dur" value="${esc(s.dur||'60')}" style="width:90px"><span class="muted">Min.</span></div>`;
  const b=(vet?petChips:typeSect+petChips)+
    sect(vet?'Termin, Zeitpunkt & Notiz':'Titel, Zeitpunkt & Notiz',
      `${inp('sh.title',{ph:vet?'z. B. Jahrescheck / Zahnkontrolle / Impfung':'z. B. Neues Nassfutter eingeführt / Umzug / Wurmkur'})}<div style="height:8px"></div>${sw('sh.allDay','Ganztägig (ohne Uhrzeit)')}<div style="height:6px"></div>${timeInput}<div style="height:8px"></div>${sw('sh.syncCal','In Kalender synchronisieren')}<div style="height:8px"></div>${inp('sh.note',{ph:'Notiz (optional)'})}`);
  const head=s.edit?'Ereignis bearbeiten':(vet?'Geplanter TA-Besuch':'Kontext-Ereignis erfassen');
  return[head,b,`<button class="btn primary block" data-a="evtsave" ${ok?'':'disabled'}>${ico('check',18)} ${s.edit?'Änderungen speichern':(vet?'TA-Besuch speichern':'Ereignis speichern')}</button>`];
};
A.evtype=d=>{if(S.sh){S.sh.et=d.v;if(!S.sh.edit)S.sh.syncCal=(d.v=='vet_visit')}};
A.evaid=d=>{if(S.sh)S.sh.aid=d.v};
A.evtsave=T(async()=>{const s=S.sh;if(!s||!(s.title||'').trim())return;
  if(s.vetMode&&!s.aid){toast('Bitte ein Tier auswählen');return}
  const ts=s.allDay?((s.day||(s.ts||nowIso()).slice(0,10))):(s.ts||nowIso());
  const dur=s.allDay?null:(parseInt(s.dur,10)||60);
  const body={animal_id:s.aid?ID(s.aid):null,event_type:s.et,title:s.title.trim(),notes:s.note||'',timestamp:ts,is_all_day:!!s.allDay,sync_to_calendar:!!s.syncCal,duration_minutes:dur};
  if(s.edit)await API('PUT','/api/events/'+s.edit,body);
  else await mut('POST','/api/events',body,null,{t:'event',...body});
  S.sh=null;return()=>toast(s.edit?'Ereignis aktualisiert':okMsg(s.vetMode?'TA-Besuch gespeichert':'Ereignis gespeichert'))});
SH.efind=s=>{const st=s.kind=='stool';
  return[st?'Kot bearbeiten':'Auffälligkeit bearbeiten',`<p class="muted"><b>${esc(s.cat)}</b></p>`+(st?sect('Bristol',`<div class="chips">${BR.map(x=>chip('xb',x[0],s.bristol==x[0],x[0],`title="${esc(x[1])}"`)).join('')}</div><div class="chips" style="margin-top:8px">${Object.entries(FL).map(([k,l])=>chip('xflag',k,s.flags[k],l)).join('')}</div>`):sect('Stelle',inp('sh.loc')))+
   sect('Zeitpunkt & Notiz',`<input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}"><div style="height:8px"></div>${inp('sh.note',{ph:'Notiz (optional)'})}<p class="muted fine">Fotos bleiben unverändert.</p>`),`<button class="btn primary block" data-a="efsave">Änderungen speichern</button>`]};
A.efsave=T(async()=>{const s=S.sh,b={timestamp:s.ts,notes:s.note};if(s.kind=='stool'){b.bristol=s.bristol;b.details=Object.keys(s.flags).filter(k=>s.flags[k]).join(',')}else b.location=s.loc;
  await API('PUT','/api/findings/'+s.id,b);S.sh=null;return()=>toast('Eintrag aktualisiert')});
/* Öffnen aus dem Verlauf */
A.edit=d=>{
  if(d.k=='f'){const b=B0.find(x=>String(x.id)==String(d.id));if(!b)return;const ms=CAT[b.kind]||[];
    const cp={};if(b.invTracked&&b.catPortions)Object.entries(b.catPortions).forEach(([c,v])=>{if(v!=null)cp[c]=fmtDec(v)});
    S.sh={t:'feed',edit:b.id,kind:b.kind,sel:{...b.cats},man:b.mid||(ms[0]&&ms[0].id)||'',food:b.fid||'',catPortions:cp,oldTracked:!!b.invTracked,oldDeducted:b.deducted||0,oldFid:b.fid,trackNow:false,ts:toLocal(b.ts),note:b.note,dm:false,ms:{},saving:false}}
  else if(d.k=='m'){const m=MG0.find(x=>String(x.id)==String(d.id));if(m)S.sh={t:'emed',id:m.id,med:m.med,cats:m.cats,dose:m.dose,wf:m.wf,ts:toLocal(m.ts),note:m.note}}
  else if(d.k=='v'){const v=V0.find(x=>String(x.id)==String(d.id));if(v)S.sh={t:'evomit',id:v.id,cat:v.cat,vtype:v.type,vol:v.volume||'',con:v.consistency||'',vflags:{has_hair:!!v.has_hair,has_food_pieces:!!v.has_food_pieces,has_blood:!!v.has_blood,has_foreign_body:!!v.has_foreign_body},ts:toLocal(v.ts),note:v.note,img:v.img,rm:false,files:[]}}
  else if(d.k=='e'){const ev=EV0.find(x=>String(x.id)==String(d.id));if(ev)S.sh=eventInit(ev)}
  else{const f=FD0.find(x=>String(x.id)==String(d.id));if(f)S.sh={t:'efind',id:f.id,kind:f.kind,cat:f.cat,bristol:f.bristol,flags:Object.fromEntries(f.flags.map(k=>[k,true])),loc:f.loc,note:f.note,ts:toLocal(f.ts)}}};
A.del=(d,el)=>{
  const urlBase={f:'/api/feedings/batch/',m:'/api/med-logs/batch/',v:'/api/vomits/',s:'/api/findings/',b:'/api/findings/',e:'/api/events/'}[d.k];
  const arrMap={f:B0,m:MG0,v:V0,s:FD0,b:FD0,e:EV0};
  const arr=arrMap[d.k];
  if(!urlBase||!arr)return false;
  if(arr.findIndex(x=>String(x.id)==String(d.id))<0)return false;
  const rowEl=el&&el.closest('.swipe-wrap,.gal-card,.card.item');
  ask('Eintrag löschen?','Dieser Eintrag wird endgültig gelöscht.',()=>{
    const idx=arr.findIndex(x=>String(x.id)==String(d.id));
    if(idx<0)return;
    const item=arr[idx],url=urlBase+encodeURIComponent(d.id);
    scheduleUndoDelete({
      label:'Eintrag gelöscht',
      url,
      rowEl,
      remove:()=>{arr.splice(idx,1)},
      restore:()=>{arr.splice(Math.min(idx,arr.length),0,item)},
      commit:()=>API('DELETE',url)
    });
  });
  return false;
};
/* Schnell-Aktionen (Heute) */
const lastFood=()=>[...B0].filter(x=>x.kind=='food').sort((a,c)=>c.ts-a.ts)[0];
const repPost=T(async(b,sel,ts,catPortions)=>{const t2=ts||nowIso();
  const body={cat_ratings:sel,manufacturer_id:b.mid,food_id:b.fid,notes:'',timestamp:t2,kind:'food'};
  if(invOn('food')&&catPortions)body.cat_portions=catPortions;
  const r=await mut('POST','/api/feedings',body,null,feedPend('food',b.mid,b.fid,sel,'',t2));
  const capped=!!(r&&r.inventory&&r.inventory.capped);
  return()=>toast(capped?'Fütterung gespeichert. Bestand war nicht ausreichend und wurde auf 0 Stk. gesetzt.':okMsg('Wie zuletzt gefüttert: '+b.food))});
A.repeat=()=>{const b=lastFood();if(!b)return;
  const cpStr={},cpNum={};
  Object.keys(b.cats).forEach(c=>{const v=b.catPortions&&b.catPortions[c]!=null?b.catPortions[c]:null;if(v!=null){cpStr[c]=fmtDec(v);cpNum[c]=v}else cpNum[c]=null});
  if(PREFS.repeatSkip){repPost(b,{...b.cats},null,b.invTracked?cpNum:null);return}
  S.sh={t:'rep',b,kind:'food',food:b.fid,sel:{...b.cats},catPortions:b.invTracked?cpStr:{},ts:nowIso(),skip:false,saving:false}};
SH.rep=s=>['Wie zuletzt füttern',`<p class="muted"><b>${esc(s.b.food)}</b> · ${esc(s.b.man)}</p>`+rateBlock(s,'Wie war die Akzeptanz?')+
  sect('Zeitpunkt',`<input type="datetime-local" data-b="sh.ts" value="${esc(s.ts)}">`)+
  sw('sh.skip','Künftig nicht mehr fragen – Bewertung 1:1 übernehmen')+'<p class="muted fine">Das lässt sich jederzeit unter Mehr → Darstellung und Bedienung → Eingabe wieder einschalten.</p>',
  `<button class="btn primary block" id="fsave-btn" data-a="repsave" ${s.saving||(feedShowQty(s)&&!feedCatPortionsCheck(s).valid)?'disabled':''}>${ico('check',18)} Fütterung speichern</button>`];
A.repsave=T(async()=>{const s=S.sh;if(!s||s.saving)return;const t2=s.ts||nowIso();
  const body={cat_ratings:s.sel,manufacturer_id:s.b.mid,food_id:s.b.fid,notes:'',timestamp:t2,kind:'food'};
  if(feedShowQty(s)){const cp=buildCatPortionsPayload(s);if(!cp){toast('Menge je Tier muss größer als 0 sein (oder leer für Standard)');return}body.cat_portions=cp}
  s.saving=true;render();
  try{
    const r=await mut('POST','/api/feedings',body,null,feedPend('food',s.b.mid,s.b.fid,s.sel,'',t2));
    if(s.skip){PREFS.repeatSkip=1;savePrefs()}
    const capped=!!(r&&r.inventory&&r.inventory.capped);
    S.sh=null;
    return()=>toast(capped?'Fütterung gespeichert. Bestand war nicht ausreichend und wurde auf 0 Stk. gesetzt.':okMsg('Wie zuletzt gefüttert: '+s.b.food));
  }catch(e){s.saving=false;throw e}});
A.stdDrink=T(async()=>{const n=Object.keys(selAll());if(!n.length){toast('Lege zuerst ein Tier an');return}const m=CAT.drink.find(x=>x.foods.some(f=>f.name==DD));if(!m)return;const f=m.foods.find(z=>z.name==DD);
  const cr=Object.fromEntries(n.map(x=>[x,NR()])),t2=nowIso();await mut('POST','/api/feedings',{cat_ratings:cr,manufacturer_id:m.id,food_id:f.id,timestamp:t2,kind:'drink'},null,feedPend('drink',m.id,f.id,cr,'',t2));return()=>toast(okMsg(DD+' eingetragen'))});

/* ---------- Tierinfo (nur lesend) und Behandlung starten ---------- */
const petPick=(s,a)=>CATS.length>1?sect('Welches Tier?',`<div class="chips">${CATS.map(c=>achip(c.name,s.cat==c.name,a)).join('')}</div>`):'';
const kvr=(l,v)=>v?`<div class="kvr"><span class="muted">${l}</span><b>${v}</b></div>`:'';
SH.pinfo=s=>{
  const c=catByName(s.cat)||CATS[0],p=PRF[c.id]||{},bd=p.birthday||HF.birthdays[c.id]||'';
  const secs=[['profile','Stammdaten','paw'],ft('vaccination')?['vac','Impfstatus','syringe']:null,ft('medical')?['emerg','Notfall-Info','alert']:null,ft('medical')?['vet','Tierarzt','steth']:null].filter(Boolean);
  const sec=secs.some(x=>x[0]==s.sec)?s.sec:'profile';let b=petPick(s,'pcat')+seg(secs,sec,'psec'),body='';
  if(sec=='profile')body=kvr('Tierart',c.sp=='dog'?'Hund':'Katze')+(c.sp!='dog'?kvr('Lebensart',esc(LIFE[p.lifestyle]||'')):'')+kvr('Geburtstag',bd?dFmt(bd)+' · '+ageText(bd):'')+kvr('Rasse',esc(p.breed||''))+kvr('Geschlecht',esc(GENL[p.gender_fixed]||''))+kvr('Farbe',esc(p.color||''))+kvr('Kennzeichen',esc(p.markings||''))+kvr('Chipnummer',esc(p.chip_number||''))+kvr('Implantiert',[p.chip_date?dFmt(p.chip_date):'',esc(p.chip_location||'')].filter(Boolean).join(' · '));
  if(sec=='vac'){const vs=VAC.filter(v=>v.cat_id==c.id);body=vs.length?vs.map(v=>{const st=vacState(v);return`<div class="kvr"><span><b>${esc(v.vaccine_name)}</b><small class="muted">${vplanned(v)?'geplant für '+dFmt(v.planned_date):'gegeben '+dFmt(v.date_given)+(v.no_expiry?'':v.valid_until?' · gültig bis '+dFmt(v.valid_until):'')}</small></span>${st?pill(st.t,st.c):''}</div>`}).join(''):'<p class="muted">Noch keine Impfungen eingetragen.</p>'}
  if(sec=='emerg'){const f=(l,k)=>p[k]?`<div class="kv"><span class="lbl">${l}</span><div class="pre">${esc(p[k])}</div></div>`:'';body=(f('Allergien / Unverträglichkeiten','allergies')+f('Chronische Diagnosen / Vorerkrankungen','conditions')+f('Dauerhafte Medikation & Hinweise','permanent_meds'))||'<p class="muted">Keine Angaben.</p>';body=`<div class="card emerg flat">${body}</div>`}
  if(sec=='vet'){const v=VETS.find(x=>x.id==p.vet_clinic_id),tel=v&&v.phone?v.phone.replace(/[^\d+]/g,''):'',map=v&&v.address?'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(v.address.replace(/\s*\n\s*/g,', ')):'';
    body=v||p.attending_doctor?(v?`<b>${esc(v.name)}</b>`:'')+(p.attending_doctor?`<div class="muted">Behandelnder Arzt: ${esc(p.attending_doctor)}</div>`:'')+(v&&v.address?`<div class="muted pre">${esc(v.address)}</div>`:'')+(v&&v.phone?`<div class="muted">${esc(v.phone)}</div>`:'')+(v&&v.email?`<div class="muted">${esc(v.email)}</div>`:'')+`<div class="row" style="margin-top:10px">${tel?`<a class="btn sm primary" href="tel:${esc(tel)}">${ico('phone',16)} Anrufen</a>`:''}${v&&v.email?`<a class="btn sm ghost" href="mailto:${esc(v.email)}">${ico('mail',16)} E-Mail senden</a>`:''}${map?`<a class="btn sm ghost" href="${map}" target="_blank" rel="noopener">${ico('pin',16)} Navigation starten</a>`:''}</div>`:'<p class="muted">Noch keine Praxis zugeordnet.</p>'}
  return['Tierinfo',b+`<div>${body}</div>`,`<button class="btn ghost block" data-a="pinfoopen">Tier-Akte öffnen</button>`]};
A.pcat=d=>{S.sh.cat=d.v};A.psec=d=>{S.sh.sec=d.v};
A.pinfoopen=()=>{if(typeof saveScrollPos=='function')saveScrollPos();const c=catByName(S.sh.cat);S.sh=null;if(c){S.tab='pets';S.pet=c.id;S.pt='profile'}};
SH.tstart=s=>['Behandlung starten',petPick(s,'tcat')+sect('Behandlung',field('Bezeichnung',inp('sh.title',{ph:'z. B. Zahnsanierung & Extraktion'}))+field('Startzeitpunkt',`<div class="inl"><input type="datetime-local" data-b="sh.start" value="${esc(s.start)}"><button type="button" class="btn sm ghost" data-a="tsnow">Jetzt</button></div>`)+field('Erinnerungs-Intervall',sel('sh.int',IVL,{r:true}))+(s.int=='custom'?field('Intervall in Stunden (1–168)',`<input type="number" min="1" max="168" inputmode="numeric" data-b="sh.cint" value="${esc(s.cint)}">`):'')+field('Notizen / Anweisungen',ta('sh.notes','z. B. Kein Springen erlauben, Schmerzmittel alle 8 Std.',3))),
  `<button class="btn primary block" data-a="tssave" ${s.cat&&(s.title||'').trim()?'':'disabled'}>${ico('check',18)} Behandlung starten</button>`];
A.tcat=d=>{S.sh.cat=d.v};A.tsnow=()=>{S.sh.start=nowIso()};
A.tssave=T(async()=>{const s=S.sh,c=catByName(s.cat),title=(s.title||'').trim();if(!c||!title)return;const iv=s.int=='custom'?parseInt(s.cint):(s.int?+s.int:null);if(s.int=='custom'&&!(iv>=1&&iv<=168)){toast('Intervall: 1 bis 168 Stunden');return}
  await API('POST','/api/health/treatments',{cat_id:c.id,title,start_timestamp:s.start||null,interval_hours:iv||null,notes:s.notes});S.sh=null;return()=>{S.tab='today';toast('Behandlung gestartet')}});
SH.vdone=s=>['Impfung verabreicht',`<p class="muted"><b>${esc(s.name)}</b> – ${esc(s.cat)}</p>`+sect('Verabreicht am',`<input type="date" data-b="sh.g" value="${esc(s.g)}" max="${nowIso().slice(0,10)}">`)+sect('Wie lange hält die Impfung?',durPick('sh',s.g)),`<button class="btn primary block" data-a="vdsave">${ico('check',18)} Als verabreicht eintragen</button>`];
A.vdsave=T(async()=>{const s=S.sh;await API('PUT','/api/health/vaccinations/'+s.id,{date_given:s.g||nowIso().slice(0,10),valid_until:durUntil(s.g,s.dur,s.u),no_expiry:s.dur=='none'});S.sh=null;return()=>toast('Impfung eingetragen')});
