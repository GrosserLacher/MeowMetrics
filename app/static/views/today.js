/* views/today.js – Startseite "Heute" */
const dayStart=()=>{const d=new Date();d.setHours(0,0,0,0);return d.getTime()};
function trBanner(t,extra){
  const nx=trNext(t),last=t.logs[t.logs.length-1];
  return`<section class="card alert"><div class="row between"><div class="row"><span class="dot"></span><b class="big">${esc(t.title)}</b></div>${pill(esc(t.cat_name||''))}</div>
  <p class="muted">Läuft seit <b data-tick="since" data-ts="${tms(t.start_timestamp)}">${tickTxt('since',tms(t.start_timestamp))}</b>${byT({by:t.created_by_name})}</p>
  <p>${nx?`Nächste Erinnerung: <b data-tick="next" data-ts="${nx}" ${nx<=Date.now()?'class="neg"':''}>${tickTxt('next',nx)}</b>`:'<span class="muted">Keine automatischen Intervalle</span>'}</p>
  ${last?`<p class="muted">Zuletzt: ${esc(last.log_type)} · ${fmt(tms(last.timestamp))}${last.value_comment?' · '+esc(last.value_comment):''}</p>`:''}
  ${t.notes?`<div class="note">${esc(t.notes)}</div>`:''}
  <div class="lbl" style="margin-top:12px">Log-Eintrag hinzufügen</div>
  <div class="chips">${LOGT.map(([k,i])=>`<button type="button" class="chip sm" data-a="m_tlog" data-tid="${t.id}" data-type="${k}">${ico(i,14)} ${k}</button>`).join('')}</div>
  ${doneBtn(t)}
  ${extra||''}</section>`}
function dueItems(){const out=[],td=nowIso().slice(0,10),today=new Date(td+'T00:00');
  if(ft('treatment'))activeTR().forEach(t=>{const nx=trNext(t);if(nx&&nx<=Date.now())out.push({i:'pulse',c:'bad',t:`Behandlung „${t.title}“ (${t.cat_name}): Kontrolle überfällig`})});
  if(ft('vaccination'))VAC.filter(vplanned).forEach(v=>{const d=Math.round((new Date(v.planned_date+'T00:00')-today)/864e5),c=CATS.find(x=>x.id==v.cat_id);if(!c||d>14)return;out.push({i:'syringe',c:d<0?'bad':'ok',t:`Geplante Impfung ${v.vaccine_name} (${c.name}): ${d<0?'seit '+(-d)+' Tagen überfällig':d==0?'heute':'in '+d+' Tagen'}`,go:c.id})});
  if(ft('vaccination')){const newest={};VAC.forEach(v=>{if(!v.valid_until||vplanned(v)||v.no_expiry)return;const k=v.cat_id+'|'+v.vaccine_name.toLowerCase();if(!newest[k]||v.valid_until>newest[k].valid_until)newest[k]=v});
    Object.values(newest).forEach(v=>{const d=Math.round((new Date(v.valid_until+'T00:00')-today)/864e5),c=CATS.find(x=>x.id==v.cat_id);if(!c||d>30)return;out.push({i:'syringe',c:d<0?'bad':'ok',t:`Impfung ${v.vaccine_name} (${c.name}): ${d<0?'seit '+(-d)+' Tagen abgelaufen':d==0?'läuft heute ab':'läuft in '+d+' Tagen ab'}`,go:c.id})})}
  CATS.forEach(c=>{const b=HF.birthdays[c.id]||(PRF[c.id]||{}).birthday;if(!b)return;const bd=new Date(b+'T00:00');let n=new Date(today.getFullYear(),bd.getMonth(),bd.getDate());if(n<today)n=new Date(today.getFullYear()+1,bd.getMonth(),bd.getDate());const d=Math.round((n-today)/864e5);
    if(d<=14&&n.getFullYear()-bd.getFullYear()>=1)out.push({i:'cake',c:'good',t:d==0?`${c.name} hat heute Geburtstag`:`${c.name} hat in ${d} Tagen Geburtstag`})});
  return out}
function invBanner(){
  const sl=(INV&&INV.shopping_list)||[],sum=(INV&&INV.summary)||{};
  if(!sl.length||!sum.total_count)return'';
  const emp=sum.empty_count||0,tot=sum.total_count;
  const shown=S.invHomeExp?sl:sl.slice(0,3);
  return`<section class="card ${emp?'inv-banner-empty':'inv-banner-low'}">
    <div class="row between nowrap" style="margin-bottom:8px">
      <div class="row" style="gap:8px"><span class="ti ${emp?'bad':'ok'}">${ico('cart',18)}</span><div><b>Vorrat knapp</b><small class="muted">${tot} ${tot==1?'Artikel':'Artikel'} auf der Einkaufsliste</small></div></div>
      <div class="row" style="gap:6px">${emp?pill(emp+' leer','bad'):''}${pill(tot+' knapp','ok')}</div>
    </div>
    <div class="rows">${shown.map(it=>`<div class="li inv-home-li">
      <span class="grow"><b>${esc(it.name)}</b> <span class="muted">· ${esc(it.manufacturer_name)}</span></span>
      <span class="${it.current_stock<=0?'neg':''}" style="font-weight:600;white-space:nowrap">${esc(fmtDec(it.current_stock))} / ${esc(fmtDec(it.min_stock))} Stk.</span>
    </div>`).join('')}</div>
    <div class="row between" style="margin-top:10px">
      ${sl.length>3?`<button type="button" class="btn sm ghost" data-a="invhomeexp">${S.invHomeExp?'Weniger anzeigen':'Alle anzeigen ('+sl.length+')'}</button>`:'<span></span>'}
      <button type="button" class="btn sm primary" data-a="invopen" data-sub="shopping">${ico('cart',15)} Zur Einkaufsliste</button>
    </div>
  </section>`;
}
function redFlagBanner(){
  if(!ft('an_redflags')||typeof anSigGet!='function')return'';
  const entry=anSigGet({animalId:null,days:'30'});
  const rf=entry&&entry.data&&entry.data.red_flags;
  if(!rf||!rf.has_red_flags||!(rf.alerts&&rf.alerts.length))return'';
  const en=LANG=='en';
  const hasDanger=rf.alerts.some(a=>a.severity!=='notice');
  const disc=en?rf.disclaimer_en:rf.disclaimer_de;
  if(!hasDanger){
    return`<section class="card rf-banner rf-warn" role="status">
      <div class="row between nowrap" style="margin-bottom:6px">
        <div class="row" style="gap:8px"><span class="ti warn">${ico('info',18)}</span><div><b>Fütterungs-Hinweis</b><small class="muted">${rf.count} ${rf.count==1?'Hinweis':'Hinweise'}</small></div></div>
        <div class="row nowrap" style="gap:6px">${pill('Hinweis','warn')}${typeof anInfoBtn=='function'?anInfoBtn('redflags','Red-Flag-Checkliste & Kot-Abstand'):''}</div>
      </div>
      <div class="rows">${rf.alerts.slice(0,4).map(a=>`<div class="li rf-item"><span class="grow"><b>${esc(en?a.title_en:a.title_de)}</b><small class="muted">${esc(en?a.detail_en:a.detail_de)}</small></span></div>`).join('')}</div>
    </section>`;
  }
  return`<section class="card rf-banner" role="alert">
    <div class="row between nowrap" style="margin-bottom:6px">
      <div class="row" style="gap:8px"><span class="ti bad">${ico('alert',18)}</span><div><b>Bitte tierärztliche Abklärung erwägen</b><small class="muted">${rf.count} ${rf.count==1?'Warnsignal erkannt':'Warnsignale erkannt'}</small></div></div>
      <div class="row nowrap" style="gap:6px">${pill('Warnhinweis','bad')}${typeof anInfoBtn=='function'?anInfoBtn('redflags','Red-Flag-Checkliste & Kot-Abstand'):''}</div>
    </div>
    <div class="rows">${rf.alerts.slice(0,4).map(a=>`<div class="li rf-item"><span class="grow"><b>${esc(en?a.title_en:a.title_de)}</b><small class="muted">${esc(en?a.detail_en:a.detail_de)}</small></span>${a.severity==='notice'?pill('Hinweis','warn'):''}</div>`).join('')}</div>
    <p class="muted fine" style="margin:8px 0 0">${esc(disc)}</p>
  </section>`;
}
function vToday(){
  const sc=typeof heroScene=='function'?heroScene():{cls:'hero',html:'',date:new Date(),previewKey:''};
  const h=(sc.date||new Date()).getHours(),k=h<5||h>=22?'n':h<11?'m':h<17?'d':'e',G={m:'Guten Morgen!',d:'Hallo, schön dich zu sehen!',e:'Guten Abend!',n:'Noch wach?'};
  const lv=[...V].sort((a,b)=>b.ts-a.ts)[0],ds=dayStart(),fedToday=B.some(b=>b.ts>=ds&&b.kind!='drink');
  let sub=CATS.map(c=>c.name).join(' · ')+' — euer Futter-Tagebuch';
  if(sc.isBirthday&&sc.bdayPet&&sc.bdayPet.name)sub=`Alles Gute zum Geburtstag, ${sc.bdayPet.name}!`;
  else if(ft('vomit')&&lv&&rel(lv)&&Date.now()-lv.ts<24*H)sub=`Letztes Spucken: ${lv.cat}, ${fmt(lv.ts)} – wir behalten es im Blick`;
  else if((ft('food')||ft('snack'))&&CATS.length&&!fedToday)sub='Heute noch keine Mahlzeit erfasst';
  const lastF=[...B].filter(x=>x.kind=='food').sort((a,b)=>b.ts-a.ts)[0],due=dueItems();
  const prevReset=sc.previewKey?`<button type="button" class="chip sm hero-prev-pill" data-a="hprev" data-v="">Vorschau aktiv · Zurücksetzen</button>`:'';
  let o=`<header class="${sc.cls}"><div class="hero-body"><h1>${G[k]}</h1><p>${esc(sub)}</p><div class="avs">${CATS.map(c=>av(c)).join('')}</div>${prevReset}</div>${sc.html}</header>`;
  if(!CATS.length)return o+card('Willkommen',empty('paw','Noch kein Tier','Lege dein erstes Tier an, dann kannst du loslegen.',`<button class="btn primary" data-a="newpet">${ico('plus',18)} Tier anlegen</button>`));
  o+=`<button class="btn primary big block cta" data-a="addmenu">${ico('plus',22)} Aktion starten</button>`;
  const q=[];
  if(ft('food')&&lastF)q.push(`<button class="qa" data-a="repeat"><span class="ti">${ico('repeat',20)}</span><span><b>Wie zuletzt füttern</b><small>${esc(lastF.food)} · ${esc(Object.keys(lastF.cats).join(', '))}${PREFS.repeatSkip?' · Bewertung wird 1:1 übernommen':''}</small></span></button>`);
  if(ft('drink'))q.push(`<button class="qa" data-a="stdDrink"><span class="ti">${ico('glass',20)}</span><span><b>Standardgetränk</b><small>${esc(DD)} für ${Object.keys(selAll()).length||'alle'} Tiere</small></span></button>`);
  if(q.length)o+=`<div class="qas">${q.join('')}</div>`;
  o+=redFlagBanner();
  if(typeof sitterTodayBanner=='function')o+=sitterTodayBanner();
  if(ft('treatment'))o+=activeTR().map(t=>trBanner(t)).join('');
  o+=invBanner();
  if(due.length)o+=card('Fällig und wichtig',`<div class="rows">${due.map(x=>`<div class="li ${x.go?'link':''}" ${x.go?`data-a="openpet" data-id="${x.go}"`:''}><span class="ti ${x.c}">${ico(x.i,18)}</span><span>${esc(x.t)}</span></div>`).join('')}</div>`);
  const rows=CATS.map(c=>{
    const f=B.filter(b=>b.ts>=ds&&c.name in b.cats&&b.kind!='drink').length,m=MG.filter(x=>x.ts>=ds&&x.cats.includes(c.name)).length,
      i=V.filter(x=>x.ts>=ds&&x.cat==c.name).length+FD.filter(x=>x.ts>=ds&&x.cat==c.name).length,lastB=[...B].filter(b=>c.name in b.cats&&b.kind!='drink').sort((a,b)=>b.ts-a.ts)[0];
    const st=[];if(ft('food')||ft('snack'))st.push(`${ico('bowl',14)} ${f}`);if(ft('meds'))st.push(`${ico('pill',14)} ${m}`);if(incOn())st.push(`${ico('drop',14)} ${i}`);
    return`<div class="li link" data-a="openpet" data-id="${c.id}">${av(c)}<span class="grow"><b>${esc(c.name)}</b><small class="muted">${lastB?'Zuletzt gefüttert '+fmt(lastB.ts):'Heute noch nicht gefüttert'}</small></span><span class="stats">${st.map(x=>`<span>${x}</span>`).join('')}</span></div>`}).join('');
  o+=card('Heute bisher',`<div class="rows">${rows}</div>`);
  return o}
