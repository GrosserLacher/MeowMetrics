/* views/history.js – Verlauf (Liste + Filter), Foto-Timeline (views/gallery.js) und Bericht-Export (Auswertung liegt in views/analytics.js) */
const histKinds=()=>[['f','Fütterungen',ft('food')||ft('snack')||ft('drink')],['m','Präparate',ft('meds')],['v','Spucken',ft('vomit')],['s','Kot',ft('stool')],['b','Auffälligkeiten',ft('finding')],['e','Ereignisse',ft('events')]].filter(x=>x[2]);
const histSubs=()=>[['list','Verlauf','list'],ft('stats')?['stats','Auswertung','chart']:null,(ft('gallery')&&(ft('vomit')||ft('stool')||ft('finding')))?['gallery','Fotos','image']:null,ft('report')?['report','Bericht','file']:null].filter(Boolean);
function vHist(){
  const subs=histSubs();if(!subs.some(x=>x[0]==S.hist))S.hist='list';
  let o=subs.length>1?seg(subs,S.hist,'hsub'):'';
  const body=S.hist=='stats'?vStats():S.hist=='gallery'&&typeof vGallery=='function'?vGallery():S.hist=='report'?vReport():vList();
  return o+`<div class="subview">${body}</div>`}
A.hsub=d=>{if(typeof saveScrollPos=='function')saveScrollPos();S.hist=d.v};
const hasHidden=()=>CATS.length>0;
function vList(){
  const f=S.fl,ks=histKinds(),ok=k=>ks.some(x=>x[0]==k);
  const allNames=CATS.map(c=>c.name);
  const selAll=f.cats==null||(allNames.length>0&&allNames.every(n=>f.cats.includes(n)));
  const isCatOn=n=>f.cats==null?true:f.cats.includes(n);
  const selSet=f.cats==null?null:new Set(f.cats);
  const catNameById=id=>{const c=CATS.find(x=>x.id==id);return c?c.name:''};
  const trItems=()=>f.kind=='e'&&ft('treatment')?TR.filter(t=>!HD||CATS.some(c=>c.id==t.cat_id)).map(t=>({k:'tr',ts:tms(t.start_timestamp),x:{...t,cat:t.cat_name||catNameById(t.cat_id)}})):[];
  const vacItems=()=>f.kind=='e'&&ft('vaccination')?VAC.filter(v=>v.date_given&&(!HD||CATS.some(c=>c.id==v.cat_id))).map(v=>({k:'vac',ts:tms(v.date_given+'T09:00'),x:{...v,cat:catNameById(v.cat_id)}})):[];
  const matchCat=i=>{
    if(selAll||selSet==null)return true;
    if(!selSet.size)return false;
    if(i.k=='f')return Object.keys(i.x.cats).some(c=>selSet.has(c));
    if(i.k=='m')return i.x.cats.some(c=>selSet.has(c));
    if(i.k=='e')return i.x.animal_id==null||selSet.has(i.x.animal_name);
    return selSet.has(i.x.cat);
  };
  const it=[
    ...B.filter(b=>ok('f')).map(b=>({k:'f',ts:b.ts,x:b})),
    ...MG.filter(()=>ok('m')).map(m=>({k:'m',ts:m.ts,x:m})),
    ...V.filter(()=>ok('v')).map(v=>({k:'v',ts:v.ts,x:v})),
    ...FD.filter(x=>ok(x.kind=='stool'?'s':'b')).map(x=>({k:x.kind=='stool'?'s':'b',ts:x.ts,x})),
    ...EV.filter(()=>ok('e')).map(e=>({k:'e',ts:e.ts,x:e})),
    ...trItems(),
    ...vacItems()
  ]
   .filter(i=>f.kind=='all'||(f.kind=='e'?(i.k=='e'||i.k=='m'||i.k=='tr'||i.k=='vac'):i.k==f.kind))
   .filter(matchCat)
   .sort((a,b)=>b.ts-a.ts);
  let o=`<div class="filters"><div class="chips scroll">${chip('hfc','all',selAll,'Alle Tiere')}${CATS.map(c=>achip(c.name,isCatOn(c.name),'hfc')).join('')}</div>
  <div class="chips scroll">${chip('hfk','all',f.kind=='all','Alle')}${ks.map(([k,l])=>chip('hfk',k,f.kind==k,l)).join('')}</div>
  ${CATS.length?swc('data-hd','Gelöschte Tiere ausblenden',HD):''}</div>`;
  o+=it.slice(0,f.n).map(histItem).join('')||empty('list','Noch keine Einträge','Mit „Aktionen“ legst du den ersten Eintrag an.',`<button class="btn primary" data-a="addmenu">${ico('plus',18)} Aktionen</button>`);
  if(it.length>f.n)o+=`<button class="btn ghost block" data-a="more">Weitere anzeigen (${it.length-f.n})</button>`;
  return o}
A.hfc=d=>{
  const allNames=CATS.map(c=>c.name);
  if(d.v=='all'){
    const isAll=S.fl.cats==null||(allNames.length>0&&allNames.every(n=>S.fl.cats.includes(n)));
    S.fl.cats=isAll?[]:null;
  }else{
    const cur=new Set(S.fl.cats==null?allNames:S.fl.cats);
    if(cur.has(d.v))cur.delete(d.v);else cur.add(d.v);
    S.fl.cats=allNames.length>0&&allNames.every(n=>cur.has(n))?null:[...cur];
  }
  S.fl.cat=S.fl.cats==null?'all':(S.fl.cats.length==1?S.fl.cats[0]:'multi');
  S.fl.n=60;if(typeof resetScrollPos=='function')resetScrollPos('hist:list');
};A.hfk=d=>{S.fl.kind=d.v;S.fl.n=60;if(typeof resetScrollPos=='function')resetScrollPos('hist:list')};A.more=()=>{S.fl.n+=60};
const acts=(k,id)=>String(id)[0]=='p'?`<div class="acts">${pill('Wartet auf Sync','ok')}</div>`:`<div class="acts card-menu-wrap"><button type="button" class="ib card-menu-btn" data-a="cmenu" aria-haspopup="menu" aria-expanded="false" aria-label="Weitere Aktionen">${ico('dots',18)}</button><div class="card-menu" role="menu" hidden><button type="button" class="cm-item" role="menuitem" data-a="edit" data-k="${k}" data-id="${esc(id)}">${ico('edit',16)}<span>Bearbeiten</span></button><button type="button" class="cm-item dngtxt" role="menuitem" data-a="del" data-k="${k}" data-id="${esc(id)}">${ico('trash',16)}<span>Löschen</span></button></div></div>`;
const thumbsH=f=>f.imgs&&f.imgs.length?`<div class="thumbs">${f.imgs.map(u=>`<img src="${esc(u)}" loading="lazy" alt="Foto" data-a="zoom" data-src="${esc(u)}">`).join('')}</div>`:'';
const swipeMode=()=>{const m=PREFS&&PREFS.swipeMode;return(m==='split'||m==='drawer'||m==='off')?m:'split'};
const swipeAct=dir=>{const v=PREFS&&(dir=='right'?PREFS.swipeRight:PREFS.swipeLeft);return(v==='edit'||v==='del'||v==='none')?v:(dir=='right'?'edit':'del')};
const swipeBg=(side,act)=>act==='none'?'':`<div class="swipe-bg swipe-${side} ${act==='del'?'sw-del':'sw-edit'}" aria-hidden="true">${ico(act==='del'?'trash':'edit',18)}<span>${act==='del'?'Löschen':'Bearbeiten'}</span></div>`;
const swipeDrawer=(k,id)=>`<div class="swipe-acts" aria-hidden="true"><button type="button" class="sw-btn sw-edit" data-a="edit" data-k="${k}" data-id="${esc(id)}" aria-label="Bearbeiten">${ico('edit',17)}<span>Bearbeiten</span></button><button type="button" class="sw-btn sw-del" data-a="del" data-k="${k}" data-id="${esc(id)}" aria-label="Löschen">${ico('trash',17)}<span>Löschen</span></button></div>`;
const swipeWrap=(k,id,inner)=>{
  if(String(id)[0]=='p')return inner;
  const m=swipeMode();
  if(m==='off'||(m==='split'&&swipeAct('right')==='none'&&swipeAct('left')==='none'))return`<div class="swipe-wrap sw-off" data-sw-k="${k}" data-sw-id="${esc(id)}">${inner}</div>`;
  if(m==='drawer')return`<div class="swipe-wrap sw-drawer" data-sw-k="${k}" data-sw-id="${esc(id)}">${swipeDrawer(k,id)}${inner}</div>`;
  return`<div class="swipe-wrap" data-sw-k="${k}" data-sw-id="${esc(id)}">${swipeBg('left',swipeAct('right'))}${swipeBg('right',swipeAct('left'))}${inner}</div>`;
};
function histItem(i){const x=i.x;
  if(i.k=='f'){const pInfo=x.invTracked&&x.requested>0?` · ${fmtDec(x.requested)} Stk.`:'';
    return swipeWrap('f',x.id,`<article class="card item"><div class="row between top"><div class="row nowrap"><span class="ti">${ico(x.kind=='snack'?'cookie':x.kind=='drink'?'glass':'bowl',18)}</span><div><b>${esc(x.food)}</b><div class="muted">${esc(x.man)} · ${KL[x.kind]} · ${fmt(x.ts)}${pInfo}${byT(x)}</div></div></div>${acts('f',x.id)}</div>
    <div class="chips">${Object.entries(x.cats).map(([c,r])=>{const cp=x.invTracked&&x.catPortions&&x.catPortions[c]!=null?` · ${fmtDec(x.catPortions[c])} Stk.`:'';return pill(esc(c)+' · '+esc(rl(r).label)+cp,'r'+rc(r))}).join('')}</div>${x.note?`<p class="muted">${esc(x.note)}</p>`:''}</article>`)}
  if(i.k=='m')return swipeWrap('m',x.id,`<article class="card item"><div class="row between top"><div class="row nowrap"><span class="ti">${ico('pill',18)}</span><div><b>${esc(x.med)}${x.dose?' · '+esc(x.dose):''}</b><div class="muted">Präparat · ${fmt(x.ts)}${byT(x)}</div></div></div>${acts('m',x.id)}</div>
    <div class="chips">${x.cats.map(c=>pill(esc(c))).join('')}${x.wf?pill('mit Fütterung','ok'):pill('ohne Fütterung')}</div>${x.note?`<p class="muted">${esc(x.note)}</p>`:''}</article>`);
  if(i.k=='v'){const l=rel(x)?lk(x):[],t=vtl(x.type);
    const vm=[];
    const vl={small:'Klein',medium:'Mittel',large:'Groß'},cl={liquid:'Flüssig',foamy:'Schaumig',mushy:'Breiig',solid:'Fest'};
    if(x.volume&&vl[x.volume])vm.push(pill(vl[x.volume]));
    if(x.consistency&&cl[x.consistency])vm.push(pill(cl[x.consistency]));
    if(x.has_hair)vm.push(pill('Haare'));
    if(x.has_food_pieces)vm.push(pill('Futterstücke'));
    if(x.has_blood)vm.push(pill('Blut','bad'));
    if(x.has_foreign_body)vm.push(pill('Fremdkörper','bad'));
    return swipeWrap('v',x.id,`<article class="card item"><div class="row between top"><div class="row nowrap"><span class="ti bad">${ico('drop',18)}</span><div><b>${t.emoji?esc(t.emoji)+' ':''}${esc(t.label)}</b> · ${esc(x.cat)}<div class="muted">${fmt(x.ts)}${byT(x)}${x.note?' · '+esc(x.note):''}</div></div></div>${acts('v',x.id)}</div>
    ${vm.length?`<div class="chips">${vm.join('')}</div>`:''}${x.img?`<img class="thumb" src="${esc(x.img)}" alt="Foto" data-a="zoom" data-src="${esc(x.img)}" onerror="this.style.display='none'">`:''}${rel(x)?(l.length?`<div class="warnbox"><b>Mahlzeiten in den 12 h davor:</b><br>${l.map(b=>`${hm(b.ts)} ${esc(b.food)}`).join('<br>')}</div>`:'<div class="infobox">Keine Mahlzeit in den 12 h davor.</div>'):''}</article>`)}
  if(i.k=='e'){const lbl=typeof evTypeLabel=='function'?evTypeLabel(x.event_type):x.event_type;
    const isFuture=x.ts>Date.now();
    const whenTxt=x.is_all_day?esc((x.timestamp||'').slice(0,10))+' (ganztägig)':fmt(x.ts);
    return swipeWrap('e',x.id,`<article class="card item"><div class="row between top"><div class="row nowrap"><span class="ti ok">${ico('clock',18)}</span><div><b>${esc(x.title)}</b> ${pill(esc(lbl),'ok')}${isFuture?' '+pill('Geplant','ok'):''}<div class="muted">${esc(x.animal_name||'Alle Tiere')} · ${whenTxt}${byT(x)}</div></div></div>${acts('e',x.id)}</div>${x.note?`<p class="muted">${esc(x.note)}</p>`:''}</article>`)}
  if(i.k=='tr')return`<article class="card item"><div class="row between top"><div class="row nowrap"><span class="ti ${x.is_active?'bad':'ok'}">${ico('pulse',18)}</span><div><b>${esc(x.title)}</b> ${pill('Behandlung','ok')} ${x.is_active?pill('aktiv','bad'):pill('abgeschlossen','neutral')}<div class="muted">${esc(x.cat||'')} · ${fmt(i.ts)}${byT({by:x.created_by_name})}</div></div></div></div>${x.notes?`<p class="muted">${esc(x.notes)}</p>`:''}</article>`;
  if(i.k=='vac')return`<article class="card item"><div class="row between top"><div class="row nowrap"><span class="ti good">${ico('syringe',18)}</span><div><b>${esc(x.vaccine_name)}</b> ${pill('Impfung','good')}<div class="muted">${esc(x.cat||'')} · ${dFmt(x.date_given)}${x.no_expiry?' · unbegrenzt':x.valid_until?' · gültig bis '+dFmt(x.valid_until):''}${byT({by:x.created_by_name})}</div></div></div></div></article>`;
  const st=x.kind=='stool',b=st?BR[(x.bristol||4)-1]:null;
  return swipeWrap(st?'s':'b',x.id,`<article class="card item"><div class="row between top"><div class="row nowrap"><span class="ti">${ico(st?'stool':'eye',18)}</span><div><b>${st?'Kot · Bristol '+x.bristol:FK[x.kind][0]}</b> ${st?pill(b[2],'r'+brc(x.bristol)):''}<div class="muted">${esc(x.cat)} · ${fmt(x.ts)}${byT(x)}${x.loc?' · '+esc(x.loc):''}</div></div></div>${acts(st?'s':'b',x.id)}</div>
  ${x.flags.length?`<div class="chips">${x.flags.map(k=>pill(FL[k]||esc(k),'r1')).join('')}</div>`:''}${x.note?`<p class="muted">${esc(x.note)}</p>`:''}${thumbsH(x)}</article>`)}

/* ---------- Bericht ---------- */
const RPK=[['food','Futter'],['snack','Snacks'],['drink','Getränke'],['meds','Präparate'],['vomit','Spucken'],['stool','Kot'],['finding','Auffälligkeiten'],['health','Messwerte'],['hgraph','Gesundheitsgraphen'],['vacc','Impfstatus'],['treat','Behandlungen']];
const RFT={health:'values',hgraph:'values',vacc:'vaccination',treat:'treatment'},RPKA=()=>RPK.filter(([k])=>ft(RFT[k]||k));
const RPAN=[['trend','Häufigkeitstrend (7/30/90 T.)','an_intol_trend'],['latency','Latenz (Fütterung → Spucken)','an_intol_latency'],['fasting','Nüchtern-Erbrechen (Galle)','an_intol_fasting'],['ingredients','Zutaten- & Protein-Trigger','an_intol_ingredients'],['risk','Relative Spuck-Rate','an_intol_risk']];
const RPANA=()=>RPAN.filter(([,,fk])=>ft(fk));
const hasUnk=()=>V0.some(v=>v.cat=='Unbekannt')||FD0.some(f=>f.cat=='Unbekannt');
function rpInit(){if(!S.rp)S.rp={k:Object.fromEntries(RPK.map(([k])=>[k,1])),an:Object.fromEntries(RPAN.map(([k])=>[k,1])),x:{},u:1,days:30,cust:0,from:'',to:'',mix:0};if(!S.rp.an)S.rp.an=Object.fromEntries(RPAN.map(([k])=>[k,1]))}
function vReport(){rpInit();const r=S.rp,td=nowIso().slice(0,10),all=CATS.every(c=>!r.x[c.id]),anList=r.k.vomit&&ft('vomit')?RPANA():[];
  const vp=S.vp||(S.vp={animal:'all',days:30}),vpAll=!vp.animal||vp.animal=='all';
  const onePagerCard=BACKEND.local?'':cardH('Tierarzt-1-Seiten-Anamnesebogen','vetsummary',`<p class="muted">Kompakter A4-Snapshot (1 Seite pro Tier) mit Gewichtsverlauf, aktiven Medikamenten, Top-3-Verdächtigen inkl. Konfidenz, Spuck-/Kot-Frequenz, Red-Flags und Ereignissen.</p>
  <div class="lbl">Tier</div><div class="chips">${chip('vpa','all',vpAll,'Alle Tiere')}${CATS.map(c=>achip(c.name,vpAll||String(vp.animal)==String(c.id),'vpa',String(c.id))).join('')}</div>
  <div class="lbl mt-s">Zeitraum</div><div class="chips">${chip('vpd','30',vp.days==30,'30 Tage')}${chip('vpd','90',vp.days==90,'90 Tage')}</div>
  <button class="btn primary block mt-m" data-a="vpgo">${ico('file',18)} 1-Seiten-Bogen erstellen</button>`);
  return onePagerCard+cardH('Detailbericht zusammenstellen','detailreport',`<p class="muted">Wähle Kategorien, Tiere und Zeitraum. Der Bericht kann als PDF gespeichert, gedruckt oder per E-Mail an die Praxis gesendet werden. Das Alter eines Tieres steht einmal im Tierkopf (Stand: heute).</p>
  <div class="lbl">Kategorien</div><div class="chips">${RPKA().map(([k,l])=>chip('rpk',k,r.k[k],l)).join('')}</div>
  ${anList.length?`<div class="lbl mt-m">Auswertungen im Bericht (Spucken)</div><div class="chips">${anList.map(([k,l])=>chip('rpan',k,r.an[k],l)).join('')}</div>`:''}
  <div class="lbl mt-m">Tiere</div><div class="chips">${chip('rpall','',all,'Alle Tiere')}${CATS.map(c=>achip(c.name,!r.x[c.id],'rpa')).join('')}${hasUnk()?chip('rpa','Unbekannt',r.u,'Unbekannt'):''}</div>
  <div class="lbl mt-m">Zeitraum</div><div class="chips">${[7,14,30,90,365].map(d=>chip('rpd',d,!r.cust&&r.days==d,d+' Tage')).join('')}${chip('rpc','',r.cust,'Eigener Zeitraum')}</div>
  ${r.cust?`<div class="grid2 mt-s">${field('Von',`<input type="date" data-b="rp.from" value="${r.from}" max="${td}">`)}${field('Bis',`<input type="date" data-b="rp.to" value="${r.to}" max="${td}">`)}</div>`:`<div class="inl mt-s"><span class="muted">Letzte</span><input type="number" min="1" max="3650" inputmode="numeric" data-b="rp.days" value="${r.days}" style="width:96px"><span class="muted">Tage</span></div>`}
  ${sw('rp.mix','Zeitlich gemischt')}<p class="muted fine">Aus: Kategorien getrennt. An: alle Einträge eines Tieres in zeitlicher Abfolge (Gesundheit bleibt oben).</p>
  <button class="btn primary block mt-s" data-a="rpgo">${ico('file',18)} Bericht erstellen</button>`)}
A.rpk=d=>{S.rp.k[d.v]=S.rp.k[d.v]?0:1};
A.rpan=d=>{S.rp.an[d.v]=S.rp.an[d.v]?0:1};
A.rpa=d=>{if(d.v=='Unbekannt'){S.rp.u=S.rp.u?0:1;return}const c=catByName(d.v);if(c)S.rp.x[c.id]=S.rp.x[c.id]?0:1};
A.rpall=()=>{const all=CATS.every(c=>!S.rp.x[c.id]);CATS.forEach(c=>{S.rp.x[c.id]=all?1:0});S.rp.u=all?0:1};
A.rpd=d=>{S.rp.days=+d.v;S.rp.cust=0};
A.vpa=d=>{S.vp.animal=d.v};
A.vpd=d=>{S.vp.days=+d.v};
const vpQuery=()=>{const vp=S.vp||{animal:'all',days:30};const q=new URLSearchParams({days:String(vp.days==90?90:30),lang:LANG,cc:CATS.map(c=>c.id+'-'+ccol(c).slice(1)).join(',')});if(vp.animal&&vp.animal!='all')q.set('animal_id',String(vp.animal));return q.toString()};
A.vpgo=()=>{const vp=S.vp||{animal:'all',days:30};const an=vp.animal&&vp.animal!='all'?[ID(vp.animal)]:CATS.map(c=>c.id);xoOpen(vpQuery(),an,{pdfPath:'/api/export/vet-summary.pdf',printPath:'/api/export/vet-summary',filePrefix:'vet_summary',title:'1-Seiten-Bogen erstellen'});return false};
A.vpprint=()=>{window.open(BACKEND.url('/api/export/vet-summary?'+vpQuery()+'&autoprint=1'),'_blank');return false};
A.vppdf=()=>{download('/api/export/vet-summary.pdf?'+vpQuery(),'vet_summary_'+new Date().toISOString().slice(0,10)+'.pdf');return false};
A.rpc=()=>{const r=S.rp;if(!r.cust){r.from=r.from||new Date(Date.now()-(Math.max(1,r.days)-1)*864e5-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);r.to=r.to||nowIso().slice(0,10)}r.cust=r.cust?0:1};
A.rpgo=()=>{const r=S.rp,k=RPKA().map(x=>x[0]).filter(x=>r.k[x]),an=CATS.filter(c=>!r.x[c.id]),u=r.u&&hasUnk()?1:0;
  if(!k.length)return toast('Bitte mindestens eine Kategorie wählen');if(!an.length&&!u)return toast('Bitte mindestens ein Tier wählen');
  const q=new URLSearchParams({kinds:k.join(','),animals:an.map(c=>c.id).join(','),unknown:u,lang:LANG,cc:CATS.map(c=>c.id+'-'+ccol(c).slice(1)).join(',')});
  if(k.includes('vomit'))q.set('analyses',RPANA().map(x=>x[0]).filter(x=>r.an[x]).join(','));
  if(r.cust){if(!r.from||!r.to||r.from>r.to)return toast('Bitte einen gültigen Zeitraum wählen');q.set('date_from',r.from);q.set('date_to',r.to)}else q.set('days',Math.max(1,Math.min(3650,+r.days||30)));
  q.set('mode',r.mix?'mixed':'split');xoOpen(q,an.map(c=>c.id))};

/* Export-Dialog: PDF speichern · drucken · per E-Mail senden */
let XO=null,xoOn=false;
const xoName=()=>((XO&&XO.filePrefix)||((window.APP_NAME||'report').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'')||'report')+'_'+(LANG=='en'?'report':'bericht'))+'_'+new Date().toISOString().slice(0,10)+(BACKEND.local?'.html':'.pdf');
const xoClinics=()=>{const m={};XO.an.forEach(id=>{const p=PRF[id]||{},v=VETS.find(x=>x.id==p.vet_clinic_id);if(v&&v.email)(m[v.id]=m[v.id]||{v,names:[]}).names.push((CATS.find(c=>c.id==id)||{}).name||'')});return Object.values(m)};
function xoOpen(q,an,opts={}){XO={q:typeof q=='string'?q:q.toString(),an,pdfPath:opts.pdfPath||'/api/export/report.pdf',printPath:opts.printPath||'/api/export/report',filePrefix:opts.filePrefix||'',title:opts.title||'Bericht erstellen',step:'choose',busy:0,cl:[],sel:{},pending:null};xoRender()}
function xoRender(){const el=$('#xo');if(!XO){xoOn=false;el.className='';el.innerHTML='';el.onclick=null;return}const fresh=!xoOn;xoOn=true;el.className=fresh?'on fresh':'on';
  el.onclick=e=>{if(e.target===el&&!XO.busy)A.xoclose()};
  const opt=(a,i,t,d)=>`<button class="opt wide" data-a="${a}"><b>${ico(i,16)} ${t}</b><small>${d}</small></button>`;let inner;
  if(XO.busy)inner='<h3>PDF wird erstellt …</h3><p class="muted">Das dauert einen Moment.</p>';
  else if(XO.step=='vet')inner=`<h3>An welche Praxis soll der Bericht gesendet werden?</h3><p class="muted">Die ausgewählten Tiere gehören zu verschiedenen Praxen. Wähle die E-Mail-Adressen.</p>${XO.cl.map(x=>swc(`data-xo="${x.v.id}"`,esc(x.v.name),XO.sel[x.v.id],esc(x.v.email)+' · '+x.names.map(esc).join(', '))).join('')}<div class="row nowrap mt-m"><button class="btn ghost" data-a="xoback">Zurück</button><button class="btn primary" data-a="xovetgo">Weiter</button></div>`;
  else if(XO.step=='ready'){const em=XO.pending.em;inner=`<h3>Bericht ist bereit</h3>${em.length?`<div class="lbl">Empfänger</div><div class="chips">${em.map(a=>`<span class="chip static">${esc(a)}</span>`).join('')}</div>`:'<p class="muted">Für die gewählten Tiere ist keine Praxis-E-Mail hinterlegt.</p>'}
    <p class="muted fine">Das Teilen-Menü kann keine Empfängeradresse an die Mail-App übergeben (Einschränkung von Android und iOS). Kopiere die Adresse vorher – oder öffne die Mail-App direkt mit Empfänger und hänge das heruntergeladene PDF an.</p>
    <div style="display:grid;gap:8px;margin-top:12px">${em.length?`<button class="btn primary block" data-a="xomailto">${ico('mail',18)} Mail-App mit Empfänger öffnen</button><button class="btn ghost block" data-a="xocopy">Adresse kopieren</button>`:''}<button class="btn ${em.length?'ghost':'primary'} block" data-a="xosharenow">${ico('download',18)} PDF teilen …</button><button class="btn ghost block" data-a="xoclose">Schließen</button></div>`}
  else inner=`<h3>${esc(XO.title||'Bericht erstellen')}</h3><p class="muted">Wie möchtest du den Bericht verwenden?</p>${opt('xopdf','download',BACKEND.local?'Als HTML-Datei speichern':'Nur PDF speichern',BACKEND.local?'Öffnet den Teilen-Dialog. Die Datei im Browser öffnen und dort als PDF drucken.':'Lädt den Bericht als PDF-Datei herunter.')}${BACKEND.bundled?'':opt('xoprint','printer','Direkt drucken','Öffnet den Druckdialog deines Browsers.')}${opt('xomail','mail','Per E-Mail versenden','Mail-App mit der Praxis als Empfänger oder PDF teilen.')}<button class="btn ghost block" data-a="xoclose">Abbrechen</button>`;
  el.innerHTML=`<div class="box">${inner}</div>`}
async function xoFetch(){if(BACKEND.local){const f=await BACKEND.local.file(XO.printPath+'?'+XO.q+'&autoprint=0&photos=0');return new Blob([f.bytes],{type:f.type})}const r=await BACKEND.raw('GET',XO.pdfPath+'?'+XO.q,{timeout:90000});if(!r.ok){let m='PDF konnte nicht erstellt werden';try{const j=await r.json();if(j.detail)m=j.detail}catch(_){}throw new Error(m)}return r.blob()}
function xoDownload(blob,name){saveBlob(blob,name).catch(e=>toast((e&&e.message)||'Speichern fehlgeschlagen'))}
async function xoReady(em){XO.busy=1;xoRender();try{const blob=await xoFetch();XO.pending={blob,name:xoName(),em};XO.step='ready'}catch(e){XO.step='choose';toast(e.message)}XO.busy=0;xoRender()}
Object.assign(A,{
  xoclose:()=>{XO=null;xoRender();return false},xoback:()=>{if(XO){XO.step='choose';xoRender()}return false},
  xopdf:async()=>{XO.busy=1;xoRender();try{xoDownload(await xoFetch(),xoName());XO=null}catch(e){XO.busy=0;toast(e.message)}xoRender();return false},
  xoprint:()=>{window.open(BACKEND.url(XO.printPath+'?'+XO.q+'&autoprint=1'),'_blank');XO=null;xoRender();return false},
  xomail:()=>{XO.cl=xoClinics();if(XO.cl.length>1){XO.step='vet';XO.sel=Object.fromEntries(XO.cl.map(x=>[x.v.id,1]));xoRender()}else xoReady(XO.cl.map(x=>x.v.email));return false},
  xovetgo:()=>{const em=XO.cl.filter(x=>XO.sel[x.v.id]).map(x=>x.v.email);if(!em.length){toast('Bitte mindestens eine Praxis wählen');return false}xoReady(em);return false},
  xocopy:async()=>{const em=XO.pending.em.join(', ');try{await navigator.clipboard.writeText(em);toast('Adresse kopiert')}catch(e){toast(em)}return false},
  xomailto:()=>{const pd=XO.pending,title=LANG=='en'?'Vet report':'Tierarztbericht',note=LANG=='en'?'The PDF was downloaded – please attach it to this e-mail.':'Das PDF wurde heruntergeladen – bitte an diese E-Mail anhängen.';
    xoDownload(pd.blob,pd.name);setTimeout(()=>{const a=document.createElement('a');a.href='mailto:'+pd.em.map(encodeURIComponent).join(',')+'?subject='+encodeURIComponent(title)+'&body='+encodeURIComponent((LANG=='en'?'Please find the current report attached.':'Anbei der aktuelle Bericht.')+'\n\n('+note+')');document.body.appendChild(a);a.click();a.remove()},400);return false},
  xosharenow:async()=>{const pd=XO&&XO.pending;if(!pd)return false;const file=new File([pd.blob],pd.name,{type:pd.blob.type||'application/pdf'}),data={title:LANG=='en'?'Vet report':'Tierarztbericht',files:[file]};
    if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share(data);XO=null}catch(e){if(e&&e.name=='AbortError')return false;xoDownload(pd.blob,pd.name);XO=null}}else{xoDownload(pd.blob,pd.name);XO=null}xoRender();return false}});
