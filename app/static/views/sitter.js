/* views/sitter.js – Katzensitter-Notfallpass, 1-Klick-Share-Link, QR, PDF-Export/Teilen & Haushalts-Checkliste */
const SITTER_TASK_KINDS=[['feed','Fütterung'],['water','Wasser'],['meds','Medikation'],['litter','Katzenklo'],['other','Sonstiges']];
const sitterFullUrl=path=>{
  if(!path)return '';
  const base=BACKEND.bundled&&BACKEND.cfg&&BACKEND.cfg.server?BACKEND.cfg.server.replace(/\/+$/,''):location.origin;
  return base+path;
};
const canSharePdf=()=>!!(BACKEND.bundled||(typeof PWA!=='undefined'&&PWA)||(typeof navigator!=='undefined'&&navigator.share&&navigator.canShare));

/* ---------- Heute-Banner bei aktivem Sitter-Pass ---------- */
function sitterTodayBanner(){
  if(!ft('sitter')||!SITTER||!Array.isArray(SITTER.passes))return '';
  const act=SITTER.passes.filter(p=>p.is_active);
  if(!act.length)return '';
  const p=act[0],tot=((SITTER.profile&&SITTER.profile.default_tasks)||[]).length;
  const done=(p.today_checks||[]).length,lastLog=(p.logs||[])[0];
  return`<section class="card sitter-banner">
    <div class="row between nowrap" style="margin-bottom:6px">
      <div class="row nowrap" style="gap:8px"><span class="ti ok">${ico('key',18)}</span><div><b>Sitter-Pass aktiv: ${esc(p.title)}</b><small class="muted">${p.sitter_name?esc(p.sitter_name)+' · ':''}${done}/${tot} Aufgaben heute erledigt</small></div></div>
      ${pill('Aktiv','good')}
    </div>
    ${lastLog?`<p class="muted" style="margin:4px 0 8px">Letzte Sitter-Notiz (${esc((lastLog.timestamp||'').replace('T',' ').slice(0,16))}): „${esc(lastLog.note||'Foto gesendet')}“</p>`:''}
    <div class="row"><button type="button" class="btn sm primary" data-a="sitteropen">${ico('key',14)} Sitter-Pass öffnen</button>${!BACKEND.local?`<button type="button" class="btn sm ghost" data-a="sitcopy" data-u="${esc(p.share_path)}">Link kopieren</button>`:''}</div>
  </section>`;
}
A.sitteropen=()=>{S.tab='more';S.more='sitter';S.sitTab='live'};

/* ---------- Tier-Akte: Einklappbare Karte "Sitter-Hinweise" ---------- */
function petSitterCard(c){
  if(!ft('sitter'))return '';
  const p=(PRF&&PRF[c.id])||{};
  const open=!!(S.pOpen&&S.pOpen['sit_'+c.id]);
  const filled=[p.sitter_feeding,p.sitter_meds,p.sitter_notes].filter(Boolean).length;
  const bodyId='pet-sit-'+c.id;
  const body=`<p class="muted" style="margin-top:0">Diese Hinweise erscheinen automatisch im Sitter-Notfallpass (Live-Link &amp; 1-Seiten-PDF) für ${esc(c.name)}.</p>
    ${field('Fütterungsroutine (Futterart, Gramm, Uhrzeiten)',`<textarea rows="2" data-e="pf" data-i="${c.id}" data-f="sitter_feeding" placeholder="z. B. 2× täglich 100 g Nassfutter (08:00 & 18:00)">${esc(p.sitter_feeding||'')}</textarea>`)}
    ${field('Medikation & Verabreichungstrick (optional)',`<textarea rows="2" data-e="pf" data-i="${c.id}" data-f="sitter_meds" placeholder="z. B. ½ Tablette abends in Leberwurstpaste, Kühlschrank oben">${esc(p.sitter_meds||'')}</textarea>`)}
    ${field('Besonderheiten, Verstecke & Regeln',`<textarea rows="3" data-e="pf" data-i="${c.id}" data-f="sitter_notes" placeholder="z. B. Wohnungskatze – Balkontür geschlossen halten! Versteckt sich bei Besuch unter dem Bett.">${esc(p.sitter_notes||'')}</textarea>`)}`;
  return`<section class="card an-card${open?' is-open':''}">
    <div class="row between nowrap an-head">
      <button type="button" class="row nowrap grow an-coll-tog" data-a="pcoll" data-k="sit_${c.id}" aria-expanded="${open?'true':'false'}" aria-controls="${bodyId}">
        <span class="ib sm">${ico(open?'back':'chev',15)}</span>
        <span class="an-coll-title"><h2>Sitter-Hinweise</h2><span class="an-coll-meta">${filled?filled+'/3 ausgefüllt':'Optional'}</span></span>
      </button>
      ${typeof anInfoBtn=='function'?anInfoBtn('pet_sitter','Sitter-Hinweise'):''}
    </div>
    ${open?`<div class="an-coll-body" id="${bodyId}">${body}</div>`:''}
  </section>`;
}

/* ---------- Mehr -> Sitter-Pass & Uebergabe ---------- */
function vSitter(){
  const tab=S.sitTab||'live';
  const tabs=[['live','Freigabe','key'],['plan','Haushalt & Plan','home'],['history','Historie','clock']];
  const body=tab=='plan'?vSitterPlan():tab=='history'?vSitterHistory():vSitterLive();
  return seg(tabs,tab,'sittab')+`<div class="subview">${body}</div>`;
}
A.sittab=d=>{S.sitTab=d.v};

function sitterPdfButtons(passId){
  const pid=passId!=null?String(passId):'';
  if(BACKEND.local){
    return`<div class="row mt-s"><button type="button" class="btn sm primary" data-a="sitpdf" data-id="${pid}" data-share="1">${ico('file',15)} Notfallpass (HTML) teilen / drucken</button></div>`;
  }
  const shareBtn=canSharePdf()?`<button type="button" class="btn sm primary" data-a="sitpdf" data-id="${pid}" data-share="1">${ico('file',15)} PDF teilen</button>`:'';
  return`<div class="row mt-s">${shareBtn}<button type="button" class="btn sm ${shareBtn?'ghost':'primary'}" data-a="sitpdf" data-id="${pid}" data-share="0">${ico('download',15)} PDF herunterladen</button></div>`;
}

function vSitterLive(){
  const prof=(SITTER&&SITTER.profile)||{default_tasks:[],sync_to_diary:false,push_on_activity:true,auto_delete_days:30};
  const passes=((SITTER&&SITTER.passes)||[]).filter(p=>p.is_active);
  const f=S.sitNew||(S.sitNew={title:'',sitter_name:'',date_from:nowIso().slice(0,10),date_to:'',aids:CATS.map(c=>c.id),sync:!!prof.sync_to_diary,push:prof.push_on_activity!==false,days:prof.auto_delete_days||30});
  let o='';

  if(BACKEND.local){
    o+=cardH('Offline-Notfallpass','sitter_live',`<p class="muted">Im reinen Lokalmodus ohne Server gibt es keinen Live-Weblink – du kannst aber jederzeit das druckbare <b>1-Seiten-Notfallblatt</b> mit allen Tier- und Haushaltsdaten erzeugen und teilen.</p>${sitterPdfButtons('')}`);
    return o;
  }

  if(passes.length){
    o+=passes.map(p=>{
      const url=sitterFullUrl(p.share_path);
      const qr=url&&window.MMQR?`<div style="margin:10px auto;width:168px;max-width:100%">${window.MMQR.svg(url,{size:168})}</div>`:'';
      const checks=p.today_checks||[];
      const logs=p.logs||[];
      const tot=(prof.default_tasks||[]).length;
      return`<section class="card">
        <div class="row between nowrap"><div class="grow"><h2>${esc(p.title)}</h2><small class="muted">${p.sitter_name?'Sitter: '+esc(p.sitter_name)+' · ':''}${p.date_from||p.date_to?esc(p.date_from||'…')+' – '+esc(p.date_to||'…')+' · ':''}${checks.length}/${tot} heute erledigt</small></div>${pill('Aktiv','good')}</div>
        ${qr}
        <div class="inl mt-s"><input type="text" readonly value="${esc(url)}" style="font-size:12px"><button type="button" class="btn sm ghost" data-a="sitcopy" data-u="${esc(p.share_path)}">Kopieren</button></div>
        ${sitterPdfButtons(p.id)}
        <div class="mt-s">
          ${swc(`data-e="sitsync" data-id="${p.id}"`,'Abgehakte Fütterungen/Präparate ins Tagebuch übernehmen',!!p.sync_to_diary,'Trägt erledigte Futter-/Medikamenten-Aufgaben automatisch im Tagebuch ein')}
          ${swc(`data-e="sitpush" data-id="${p.id}"`,'Push-Nachricht bei Sitter-Aktivität',!!p.push_on_activity,'Benachrichtigt dich sofort beim Abhaken oder bei neuen Sitter-Notizen')}
        </div>
        ${checks.length?`<div class="lbl mt-s">Heute abgehakt</div><div class="chips">${checks.map(c=>pill('✓ '+c.task_label+' ('+(c.checked_at||'').slice(11,16)+')','good')).join('')}</div>`:''}
        ${logs.length?`<div class="lbl mt-s">Sitter-Logbuch</div><div class="rows">${logs.slice(0,5).map(l=>`<div class="li col"><div><b>${esc(l.author||'Sitter')}</b> <small class="muted" style="display:inline">· ${esc((l.timestamp||'').replace('T',' ').slice(0,16))}</small></div>${l.note?`<div class="pre">${esc(l.note)}</div>`:''}${l.image_path?`<img class="sit-log-img" src="${esc(MU(l.image_path))}" alt="Foto">`:''}</div>`).join('')}</div>`:''}
        <div class="row mt-m">
          <button type="button" class="btn sm ghost" data-a="sitrot" data-id="${p.id}">${ico('repeat',15)} Link erneuern</button>
          <button type="button" class="btn sm ghost dngtxt" data-a="sitrev" data-id="${p.id}">${ico('lock',15)} Zugriff widerrufen</button>
        </div>
      </section>`;
    }).join('');
  }else{
    o+=cardH('1-Seiten-Notfallpass (ohne aktiven Link)','sitter_live',`<p class="muted">Kein aktiver Sitter-Link vorhanden. Erstelle unten einen 1-Klick-Share-Link oder lade das 1-Seiten-Notfall-PDF direkt herunter.</p>${sitterPdfButtons('')}`);
  }

  o+=cardH('Neuen Sitter-Link erstellen','sitter_live',`
    <div class="grid2">
      ${field('Titel / Anlass',inp('sitNew.title',{ph:'z. B. Urlaub Ostern'}))}
      ${field('Name des Sitters (optional)',inp('sitNew.sitter_name',{ph:'z. B. Anna'}))}
      ${field('Von',`<input type="date" data-b="sitNew.date_from" value="${esc(f.date_from||'')}">`)}
      ${field('Bis',`<input type="date" data-b="sitNew.date_to" value="${esc(f.date_to||'')}">`)}
    </div>
    ${CATS.length?`<div class="lbl">Enthaltene Tiere</div><div class="chips">${CATS.map(c=>achip(c.name,(f.aids||[]).includes(c.id),'sitpet',String(c.id))).join('')}</div>`:''}
    ${sw('sitNew.sync','Abgehakte Fütterungen/Präparate ins Tagebuch übernehmen')}
    ${sw('sitNew.push','Push-Benachrichtigung bei Sitter-Aktivität')}
    ${field('DSGVO: Sitter-Logs automatisch löschen nach (Tagen, 0 = nie)',`<input type="number" min="0" max="365" data-b="sitNew.days" value="${esc(f.days??30)}">`)}
    <button type="button" class="btn primary block mt-s" data-a="sitcreate">${ico('key',18)} 1-Klick-Sitter-Link erzeugen</button>`);
  return o;
}

function vSitterPlan(){
  const p=(SITTER&&SITTER.profile)||{default_tasks:[],auto_delete_days:30,sync_to_diary:false,push_on_activity:true};
  const emergVet=(VETS||[]).find(v=>v.is_emergency);
  const keys=['sitter_contacts','sitter_locations','sitter_tasks','sitter_privacy'];
  const nt=S.sitNT||(S.sitNT={label:'',kind:'other',time_hint:''});
  const tasksHtml=(p.default_tasks||[]).map((t,i)=>`<div class="li"><span class="grow"><b>${esc(t.label)}</b><small class="muted">${esc((SITTER_TASK_KINDS.find(x=>x[0]==t.kind)||['','Sonstiges'])[1])}${t.time_hint?' · '+esc(t.time_hint):''}</small></span><button type="button" class="ib dng" data-a="sittdel" data-i="${i}" aria-label="Entfernen">${ico('trash',15)}</button></div>`).join('');

  return optCollBar(keys)+
    optCard('sitter_contacts','Notfallkontakte',`
      <div class="grid2">
        ${field('Eigener Name',`<input type="text" data-e="sitp" data-f="owner_name" value="${esc(p.owner_name||'')}" placeholder="Dein Name">`)}
        ${field('Eigene Telefonnummer',`<input type="tel" data-e="sitp" data-f="owner_phone" value="${esc(p.owner_phone||'')}" placeholder="+49 …">`)}
        ${field('Ersatzkontakt (z. B. Nachbar)',`<input type="text" data-e="sitp" data-f="backup_name" value="${esc(p.backup_name||'')}" placeholder="Name">`)}
        ${field('Telefon Ersatzkontakt',`<input type="tel" data-e="sitp" data-f="backup_phone" value="${esc(p.backup_phone||'')}" placeholder="+49 …">`)}
      </div>
      ${field('Hinweis zum Ersatzkontakt',`<input type="text" data-e="sitp" data-f="backup_note" value="${esc(p.backup_note||'')}" placeholder="z. B. hat den Ersatzschlüssel">`)}
      <div class="lbl mt-s">24h-Tierklinik ${emergVet?`(Standard aus Tierarztpraxen: ${esc(emergVet.name)})`:''}</div>
      <div class="grid2">
        ${field('Name der 24h-Klinik',`<input type="text" data-e="sitp" data-f="emergency_clinic_name" value="${esc(p.emergency_clinic_name||'')}" placeholder="${esc(emergVet?emergVet.name:'z. B. Tierklinik Musterstadt')}">`)}
        ${field('Telefon 24h-Klinik',`<input type="tel" data-e="sitp" data-f="emergency_clinic_phone" value="${esc(p.emergency_clinic_phone||'')}" placeholder="${esc(emergVet?emergVet.phone:'+49 …')}">`)}
      </div>
      ${field('Adresse 24h-Klinik',`<input type="text" data-e="sitp" data-f="emergency_clinic_address" value="${esc(p.emergency_clinic_address||'')}" placeholder="${esc(emergVet?emergVet.address:'Straße, Ort')}">`)}
      <p class="muted fine">Der Stammtierarzt jedes Tieres wird automatisch aus <b>Mehr → Tierarztpraxen</b> übernommen.</p>`,{meta:p.owner_phone?'Hinterlegt':'Offen'})+
    optCard('sitter_locations','Haushalt & Lagerorte',`
      <div class="grid2">
        ${field('Futter-Lagerort',`<input type="text" data-e="sitp" data-f="loc_food" value="${esc(p.loc_food||'')}" placeholder="z. B. Küchenschrank links">`)}
        ${field('Wassernäpfe / Brunnen',`<input type="text" data-e="sitp" data-f="loc_water" value="${esc(p.loc_water||'')}" placeholder="z. B. Flur & Wohnzimmer">`)}
        ${field('Katzenklo (Ort)',`<input type="text" data-e="sitp" data-f="loc_litter" value="${esc(p.loc_litter||'')}" placeholder="z. B. Bad & Flur">`)}
        ${field('Reinigungsintervall',`<input type="text" data-e="sitp" data-f="litter_interval" value="${esc(p.litter_interval||'')}" placeholder="z. B. 2× täglich">`)}
        ${field('Transportbox',`<input type="text" data-e="sitp" data-f="loc_carrier" value="${esc(p.loc_carrier||'')}" placeholder="z. B. Abstellkammer oben">`)}
        ${field('Müllbeutel & Streu',`<input type="text" data-e="sitp" data-f="loc_trash" value="${esc(p.loc_trash||'')}" placeholder="z. B. unter der Spüle">`)}
      </div>
      ${field('Weitere Haushaltshinweise (z. B. Balkon, Schlüssel, WLAN)',`<textarea rows="3" data-e="sitp" data-f="house_notes" placeholder="z. B. Balkontür bitte immer schließen, Schlüssel bei Nachbar …">${esc(p.house_notes||'')}</textarea>`)}`,{meta:p.loc_food?'Hinterlegt':'Offen'})+
    optCard('sitter_tasks','Tages-Checkliste (Vorlage)',`
      <p class="muted">Diese Aufgaben erscheinen jeden Tag interaktiv zum Abhaken in der Sitter-Ansicht.</p>
      <div class="rows">${tasksHtml||'<p class="muted">Keine Aufgaben hinterlegt.</p>'}</div>
      <div class="grid2 mt-s">
        ${field('Neue Aufgabe',inp('sitNT.label',{ph:'z. B. Medikament abends'}))}
        ${field('Typ',sel('sitNT.kind',SITTER_TASK_KINDS))}
        ${field('Uhrzeit-Hinweis (optional)',inp('sitNT.time_hint',{ph:'z. B. 19:00'}))}
      </div>
      <button type="button" class="btn sm ghost" data-a="sittadd">${ico('plus',15)} Aufgabe hinzufügen</button>`,{meta:String((p.default_tasks||[]).length)+' Aufgaben'})+
    optCard('sitter_privacy','Datenschutz & Automatik',`
      ${swc('data-e="sitpsync"','Standard: Fütterungen/Präparate ins Tagebuch übernehmen',!!p.sync_to_diary)}
      ${swc('data-e="sitppush"','Standard: Push-Nachricht bei Sitter-Aktivität',p.push_on_activity!==false)}
      ${field('Sitter-Logs automatisch löschen nach (Tagen, 0 = nie)',`<input type="number" min="0" max="365" data-e="sitpdays" value="${esc(p.auto_delete_days??30)}">`)}
      <p class="muted fine">Sitter-Links enthalten ein 256-Bit-Zufallstoken, senden <code>X-Robots-Tag: noindex, nofollow</code> und können jederzeit widerrufen werden.</p>`,{meta:(p.auto_delete_days||0)?p.auto_delete_days+' Tage':'Manuell'});
}

function vSitterHistory(){
  const past=((SITTER&&SITTER.passes)||[]).filter(p=>!p.is_active);
  if(!past.length)return card('',empty('clock','Noch keine abgeschlossenen Einsätze','Widerrufene Sitter-Einsätze erscheinen hier zur Nachvollziehbarkeit.'));
  return past.map(p=>`<section class="card">
    <div class="row between nowrap"><div class="grow"><b>${esc(p.title)}</b><small class="muted">${p.sitter_name?esc(p.sitter_name)+' · ':''}${p.date_from||p.date_to?esc(p.date_from||'…')+' – '+esc(p.date_to||'…')+' · ':''}${p.total_checks||0} Abhakungen · ${(p.logs||[]).length} Notizen</small></div><button type="button" class="ib dng" data-a="sitdel" data-id="${p.id}" aria-label="Löschen">${ico('trash',16)}</button></div>
    ${(p.logs||[]).length?`<div class="rows mt-s">${p.logs.slice(0,5).map(l=>`<div class="li col"><small class="muted"><b>${esc(l.author||'Sitter')}</b> · ${esc((l.timestamp||'').replace('T',' ').slice(0,16))}</small>${l.note?`<div class="pre">${esc(l.note)}</div>`:''}</div>`).join('')}</div>`:''}
  </section>`).join('');
}

/* ---------- Sitter-Aktionen ---------- */
A.sitpet=d=>{
  const f=S.sitNew||(S.sitNew={aids:CATS.map(c=>c.id)}),id=ID(d.v);
  f.aids=Array.isArray(f.aids)?[...f.aids]:[];
  const i=f.aids.indexOf(id);if(i>=0)f.aids.splice(i,1);else f.aids.push(id);
};
A.sitcreate=T(async()=>{
  const f=S.sitNew||{};
  await API('POST','/api/sitter/passes',{
    title:(f.title||'').trim()||'Sitter-Einsatz',sitter_name:(f.sitter_name||'').trim(),
    date_from:f.date_from||'',date_to:f.date_to||'',animal_ids:f.aids||[],
    sync_to_diary:!!f.sync,push_on_activity:f.push!==false,auto_delete_days:parseInt(f.days,10)||0,
  });
  S.sitNew=null;
  return()=>toast('Sitter-Link erstellt');
});
A.sitcopy=d=>{
  const url=sitterFullUrl(d.u);
  if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>toast('Sitter-Link kopiert')).catch(()=>toast(url));
  else toast(url);
  return false;
};
A.sitrev=d=>{ask('Sitter-Link widerrufen?','Der Link funktioniert sofort nicht mehr. Der Einsatz bleibt in der Historie erhalten.',T(async()=>{await API('POST','/api/sitter/passes/'+d.id+'/revoke');return()=>toast('Zugriff widerrufen')}),'Widerrufen');return false};
A.sitrot=d=>{ask('Neuen Link erzeugen?','Der bisherige Sitter-Link wird sofort ungültig und durch einen neuen ersetzt.',T(async()=>{await API('POST','/api/sitter/passes/'+d.id+'/rotate');return()=>toast('Neuer Link erzeugt')}),'Erneuern',false);return false};
A.sitdel=d=>{ask('Einsatz löschen?','Dieser Sitter-Einsatz inkl. Protokoll und Fotos wird dauerhaft gelöscht.',T(async()=>{await API('DELETE','/api/sitter/passes/'+d.id);return()=>toast('Gelöscht')}));return false};
A.sittadd=T(async()=>{
  const nt=S.sitNT||{},lbl=(nt.label||'').trim();
  if(!lbl){toast('Bitte Aufgabe eingeben');return}
  const tasks=[...((SITTER&&SITTER.profile&&SITTER.profile.default_tasks)||[])];
  tasks.push({key:'t'+Date.now().toString(36),label:lbl,kind:nt.kind||'other',time_hint:(nt.time_hint||'').trim()});
  await API('PUT','/api/sitter/profile',{default_tasks:tasks});
  S.sitNT={label:'',kind:'other',time_hint:''};
  return()=>toast('Aufgabe hinzugefügt');
});
A.sittdel=T(async d=>{
  const tasks=[...((SITTER&&SITTER.profile&&SITTER.profile.default_tasks)||[])];
  tasks.splice(+d.i,1);
  await API('PUT','/api/sitter/profile',{default_tasks:tasks});
});
A.sitpdf=async d=>{
  const pid=d.id?('?pass_id='+encodeURIComponent(d.id)):'';
  const wantShare=d.share==='1';
  const stampStr=new Date().toISOString().slice(0,10);
  if(BACKEND.local){
    try{
      const f=await BACKEND.local.file('/api/export/sitter-pass');
      await saveBlob(new Blob([f.bytes],{type:f.type}),'sitter_notfallpass_'+stampStr+'.html');
    }catch(e){toast((e&&e.message)||'Export fehlgeschlagen')}
    return false;
  }
  const fname='sitter_notfallpass_'+stampStr+'.pdf';
  if(!wantShare){
    download('/api/export/sitter-pass.pdf'+pid,fname);
    return false;
  }
  try{
    toast('PDF wird erstellt …');
    const r=await BACKEND.raw('GET','/api/export/sitter-pass.pdf'+pid,{timeout:60000});
    if(!r.ok)throw new Error('PDF konnte nicht erstellt werden');
    const blob=await r.blob();
    if(BACKEND.bundled){await saveBlob(blob,fname);return false}
    const file=new File([blob],fname,{type:'application/pdf'});
    if(navigator.canShare&&navigator.canShare({files:[file]})){
      try{await navigator.share({title:'Katzensitter-Notfallpass',files:[file]});return false}catch(e){if(e&&e.name=='AbortError')return false}
    }
    await saveBlob(blob,fname);
  }catch(e){toast((e&&e.message)||'PDF-Export fehlgeschlagen')}
  return false;
};
Object.assign(E,{
  sitp:T(async t=>{await API('PUT','/api/sitter/profile',{[t.dataset.f]:t.value})}),
  sitpsync:T(async t=>{await API('PUT','/api/sitter/profile',{sync_to_diary:t.checked})}),
  sitppush:T(async t=>{await API('PUT','/api/sitter/profile',{push_on_activity:t.checked})}),
  sitpdays:T(async t=>{await API('PUT','/api/sitter/profile',{auto_delete_days:parseInt(t.value,10)||0})}),
  sitsync:T(async t=>{await API('PUT','/api/sitter/passes/'+t.dataset.id,{sync_to_diary:t.checked})}),
  sitpush:T(async t=>{await API('PUT','/api/sitter/passes/'+t.dataset.id,{push_on_activity:t.checked})}),
});
