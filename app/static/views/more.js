/* views/more.js – Mehr: Katalog, Tierarztpraxen, Erinnerungen, Funktionen, Darstellung, Daten & Backup, Konto */
const FG=[
['Füttern','bowl',[['food','Futter','Fütterungen mit Bewertung je Tier'],['snack','Snacks','Leckerlis separat festhalten'],['drink','Getränke','Getränke und Standardgetränk'],['meds','Präparate','Medikamente, Pasten, Pulver und Supplemente mit Dosis'],['dry_food_always','Trockenfutter immer verfügbar','Futterwarnung erst nach 36 h (gelber Hinweis) und nach 48 h (roter Warnhinweis)'],['nutrition','Kalorien- & NFE-Rechner','RER/DER-Tagesbedarf (NRC/WSAVA/FEDIAF) & Kohlenhydrate (NFE i. Tr.)'],['scanner','Barcode-Scanner & Einkaufs-Finder (Experimentell)','Kamera-EAN-Scan, Supermarkt-Filter & optionaler Open-Pet-Food-Facts-Abruf'],['recipes_price','Preis- & Rezeptur-Tracker','Kilopreis, Monatskosten je Tier & Rezeptur-Änderungshistorie']]],
['Vorfall','drop',[['vomit','Spucken','Spuck-Ereignisse mit Foto und Zuordnung zum Futter der letzten 12 Std.'],['stool','Kot','Kotbeschaffenheit mit Bristol-Skala und Fotos'],['finding','Auffälligkeiten','Haut, Wunden und Ohren mit Fotos']]],
['Gesundheit','pulse',[['medical','Medizin & Notfall-Info','Allergien, Vorerkrankungen und Dauermedikation'],['vaccination','Impfpass','Impfungen mit Ablaufdatum und Erinnerung'],['values','Messwerte & Trend','Gewicht, Größe, Temperatur und eigene Werte mit Verlaufskurve'],['treatment','Behandlungen','Post-OP- und Behandlungsphasen mit Protokoll und Erinnerungen'],['events','Kontext-Ereignisse','Futterwechsel, Stress-Events, Umgebung, Reise und Sonstiges im Zeitstrahl'],['gallery','Foto-Vergleichs-Timeline','Chronologische Spuck- & Kot-Foto-Galerie mit Side-by-Side-Vergleich'],['petinfo','Tierinfo im Eintragen-Menü','Stammdaten, Impfstatus, Notfall-Info und Tierarzt direkt abrufen (nur lesend)']]],
['Spuck- & Unverträglichkeits-Analytics','drop',[
  ['an_intol_trend','Spuck-Trend (Frühwarnsystem)','7-, 30- und 90-Tage-Verlauf je Tier im Vergleich zur eigenen Basis'],
  ['an_intol_risk','Relative Spuck-Rate','Normalisierte Spuck-Rate pro 10 Fütterungen je Sorte und Marke'],
  ['an_intol_ingredients','Zutaten- & Protein-Trigger','Automatische Erkennung wiederkehrender Proteine und Zutaten'],
  ['an_intol_latency','Latenz-Verteilung','Zeitspanne zwischen Mahlzeit und Spucken (0–1 h, 1–4 h, 4–12 h)'],
  ['an_intol_fasting','Nüchtern-Erbrechen-Detektor','Erkennung langer Futterpausen (≥ 10 h) bei Galle/Schaum'],
  ['an_redflags','Red-Flag-Checkliste & Kot-Abstand','Regelbasierte Warnsignale und Stunden seit letztem Kotabsatz'],
  ['an_quality','Datenqualitäts- & Konfidenz-Ampel','Stichproben-Konfidenz, Anteil Unbekannt und Zeitstempel-Checks'],
  ['an_events','Event-Overlays im Zeitstrahl','Kontext-Ereignisse, Impfungen und Behandlungen in der Auswertung']
]],
['Verhaltens- & Akzeptanz-Analytics','chart',[
  ['an_ranking','Sorten-Ranking, Harmonie & Trend','Ranking nach Ø-Score oder Gruppen-Harmonie inkl. Geschmacks-Trend'],
  ['an_heatmap','Tageszeit- & Wochentags-Heatmap','Fress-Akzeptanz nach Wochentag und Tagesblock'],
  ['an_fatigue','Ermüdungseffekt / Abwechslung','Prüft, ob direkte Wiederholungen die Akzeptanz senken'],
  ['an_brands','Hersteller- & Marken-Benchmark','Marken-Ø, Konstanz, Verweigerung und Katalog-Badge'],
  ['an_rotation','Rotations-Compliance & Impuls','Abwechslungs-Index, Katalog-Abdeckung und überfällige Sorten im Füttern-Blatt']
]],
['Auswertung & Berichte','file',[
  ['stats','Auswertung-Ansicht','Tab „Auswertung“ inkl. Sorten-Detailansicht'],
  ['an_matrix','Akzeptanz-Matrix','Durchschnittliche Bewertung jeder Sorte je Tier nebeneinander'],
  ['an_radar','Unverträglichkeits-Radar (12 h)','Klassische Liste der Sorten 12 h vor futterrelevantem Spucken'],
  ['report','Bericht','Druckfertiger Bericht für den Tierarzt (PDF)']
]],
['Erinnerungen','bell',[['push','Push-Erinnerungen','Fütterung, Geburtstage, Impfungen und Behandlungen']]],
['Betreuung & Sitter','key',[['sitter','Katzensitter-Notfallpass & Live-Übergabe','1-Klick-Share-Link ohne Login, Live-Checkliste, Notiz-/Foto-Log & 1-Seiten-Notfall-PDF']]]];
const FKEYS=FG.flatMap(g=>g[2].map(x=>x[0]));
const FT_ALL_IDS=[...FG.map((_,i)=>'g'+i),'inv'];
const moreItems=()=>[
  ['inventory','Inventar & Einkauf','Bestand, Einkaufsliste & Supermarkt-Finder','box',true,'m'],
  ['catalog','Katalog','Hersteller, Sorten, Präparate, Kategorien, Bewertung','book',feedOn()||ft('vomit'),'m'],
  ['sitter','Sitter-Pass & Übergabe','Notfallpass, Live-Checkliste, QR & PDF','key',ft('sitter'),'m'],
  ['vets','Tierarztpraxen','Adressbuch für Berichte und Tier-Akte','steth',ft('medical')||ft('report')||ft('sitter'),'m'],
  ['push','Erinnerungen','Push-Benachrichtigungen','bell',ft('push'),'s'],
  ['features','Funktionen','Funktionen ein- und ausschalten','toggle',true,'s'],
  ['look','Darstellung und Bedienung','Design, Sprache, Header-Tier, Eingabe','palette',true,'s'],
  ['backup','Daten & Backup','Sicherung, Export und Synchronisation','db',true,'s'],
  ['account','Konto & Benutzer','Anmeldung und weitere Benutzer','user',true,'s']].filter(x=>x[4]);
A.mopen=d=>{S.more=d.v;if(d.v=='account')loadUsers();if(d.v=='backup')refreshPending().then(render);if(d.v=='push'){if(window.Notify&&Notify.available())Notify.refresh().then(render);if(window.CalendarSync&&CalendarSync.available())CalendarSync.refresh().then(render);if(!BACKEND.local)calLoadServer().then(render)}};A.mback=()=>{S.more=''};
const MT={sync:'Synchronisation',catalog:'Katalog',inventory:'Inventar & Einkauf',sitter:'Sitter-Pass & Übergabe',vets:'Tierarztpraxen',push:'Erinnerungen',features:'Funktionen',look:'Darstellung und Bedienung',backup:'Daten & Backup',account:'Konto & Benutzer'};
/* GitHub-Symbol (Octicons "mark-github", MIT) als dezentes Wasserzeichen unten auf der Mehr-Seite; Tipp öffnet das Projekt */
const REPO_URL='https://github.com/GrosserLacher/MeowMetrics';
const ghMark=()=>`<a href="${REPO_URL}" target="_blank" rel="noopener" aria-label="MeowMetrics auf GitHub öffnen" title="MeowMetrics auf GitHub öffnen" style="display:block;width:44px;height:44px;margin:30px auto 10px;color:var(--mut);opacity:.28"><svg viewBox="0 0 16 16" width="44" height="44" fill="currentColor" aria-hidden="true"><path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg></a>`;
function vMore(){
  if(!S.more||!moreItems().some(x=>x[0]==S.more))S.more='';
  if(!S.more){
    const items=moreItems(),grp=(g,title)=>{const l=items.filter(x=>x[5]==g);return l.length?`<div class="an-sec-head" style="margin-top:${g=='m'?'4px':'16px'}"><h3>${title}</h3></div><div class="rows list">${l.map(([k,t,d,i])=>`<button class="li link big" data-a="mopen" data-v="${k}"><span class="ti">${ico(i,20)}</span><span class="grow"><b>${t}</b><small class="muted">${d}</small></span>${ico('chev',18)}</button>`).join('')}</div>`:''};
    return grp('m','Haushalt & Verwaltung')+grp('s','Einstellungen')+`<p class="muted fine center">${esc(window.APP_NAME||'')}${window.APP_VERSION?' · Version '+esc(window.APP_VERSION):''}</p>${SECURE?'':`<p class="muted fine center">${ico('lock',12)} http-Verbindung: Offline-Start, Erinnerungen, Teilen und Zwischenablage funktionieren nur über https.</p>`}${ghMark()}`;
  }
  const body={catalog:vCatalog,inventory:vInventory,sitter:typeof vSitter=='function'?vSitter:()=>'',vets:vVets,push:pushCard,features:vFeatures,look:vLook,backup:vBackup,account:vAccount}[S.more]();
  return`<button class="back" data-a="mback">${ico('back',18)} Mehr</button><h2 class="ph">${MT[S.more]}</h2>${body}`}

/* ---------- Katalog ---------- */
const catKinds=()=>[['food','Futter','bowl',ft('food')],['snack','Snacks','cookie',ft('snack')],['drink','Getränke','glass',ft('drink')],['meds','Präparate','pill',ft('meds')],['vomit','Spuck-Kategorien','drop',ft('vomit')],['vacc','Impfungen','syringe',ft('vaccination')],['rating','Bewertung','star',ft('food')||ft('snack')||ft('drink')]].filter(x=>x[3]);
function vCatalog(){const ks=catKinds();if(!ks.some(x=>x[0]==S.ck))S.ck=ks[0]?ks[0][0]:'food';
  const k=S.ck;const nav=`<div class="chips scroll">${ks.map(([id,l,i])=>chip('ck',id,k==id,ico(i,14)+' '+l)).join('')}</div>`;let o='';
  if(k=='food'||k=='snack'||k=='drink'){
    const bMap=typeof anBrandMap=='function'?anBrandMap(k):{};
    if(k=='drink')o+=card('Standardgetränk',sel('pr.dd',CAT.drink.flatMap(m=>m.foods).map(f=>[f.name,f.name]),{ch:'pdrink'}));
    o+=CAT[k].map(m=>{const open=S.co['m'+m.id],bm=bMap[m.name];
      const anLine=bm?`<div class="cat-an-bar"><span class="muted">Ø ${bm.avg_score.toFixed(1)} · ${Math.round(bm.refusal_rate*100)} % Verweig. · ${bm.feeding_count}×</span><button type="button" class="chip sm" data-a="anbrands" data-kind="${k}">${ico('chart',13)} Auswertung</button></div>`:'';
      return`<section class="card man"><div class="row nowrap"><button class="ib" data-a="coll" data-id="m${m.id}" aria-label="Auf- oder zuklappen">${ico(open?'back':'chev',16)}</button><input type="text" class="b" data-e="manr" data-i="${m.id}" value="${esc(m.name)}"><span class="muted">${m.foods.length}</span><button class="ib dng" data-a="delman" data-id="${m.id}" aria-label="Löschen">${ico('trash',16)}</button></div>
    ${anLine}${open?`<div class="sub">${m.foods.map(f=>{const det=typeof foodDetailById=='function'?foodDetailById(f.id):null;const hasMeta=det&&(det.barcode||det.kcal_per_100g||det.protein_pct!=null||det.price_eur!=null);return`<div class="row nowrap"><input type="text" data-e="foodr" data-i="${f.id}" data-m="${m.id}" value="${esc(f.name)}">${(k!='drink'&&(ft('nutrition')||ft('scanner')||ft('recipes_price')))?`<button type="button" class="ib${hasMeta?' on':''}" data-a="fdet" data-id="${f.id}" data-n="${esc(f.name)}" data-m="${esc(m.name)}" aria-label="Details & Rechner" title="Barcode, NFE, Preis & Rezeptur">${ico('barcode',15)}</button>`:''}<button class="ib dng" data-a="delfood" data-id="${f.id}" data-n="${esc(f.name)}" aria-label="Löschen">${ico('x',14)}</button></div>`}).join('')}<div class="inl">${inp('nv.f'+m.id,{ph:'Neue Sorte …'})}<button class="btn sm ghost" data-a="addfood" data-id="${m.id}">OK</button></div></div>`:''}</section>`}).join('')||'<p class="muted">Noch kein Eintrag.</p>';
    o+=card('Neuer Hersteller',`<div class="inl">${inp('nv.man',{ph:'Name des Herstellers'})}<button class="btn sm primary" data-a="addman">Anlegen</button></div>`)}
  if(k=='meds')o+=unitList()+MEDS.map(m=>card('',`<div class="row nowrap"><input type="text" class="b" data-e="medn" data-i="${m.id}" value="${esc(m.name)}"><button class="ib dng" data-a="delmed" data-id="${m.id}" aria-label="Löschen">${ico('trash',16)}</button></div><div class="grid2" style="margin-top:8px">${field('Standardmenge',`<input type="text" inputmode="decimal" data-e="medd" data-i="${m.id}" value="${esc(m.dose)}" placeholder="z. B. 1 oder 20">`)}${field('Einheit (fest)',`<input type="text" list="ulist" data-e="medu" data-i="${m.id}" value="${esc(m.unit)}" placeholder="z. B. Tablette, mg">`)}</div>`)).join('')+
    card('Neues Präparat',`${field('Name',inp('nv.mn',{ph:'Neues Präparat …'}))}<div class="grid2">${field('Standardmenge',inp('nv.md',{ph:'z. B. 1 oder 20'}))}${field('Einheit (fest)',`<input type="text" list="ulist" data-b="nv.mu" value="${esc(S.nv.mu||'')}" placeholder="z. B. Tablette, mg">`)}</div><button class="btn primary block" data-a="addmed">Anlegen</button><p class="muted fine">Die Einheit steht fest, beim Eintragen änderst du nur die Menge (z. B. 1 Tablette oder 20 mg). Löschen entfernt das Präparat nur aus der Auswahl; bisherige Einträge bleiben im Verlauf.</p>`);
  if(k=='vomit')o+=card('',`${VT.filter(t=>!t.hidden).map(t=>`<div class="row nowrap rowgap"><input type="text" class="em" data-e="vte" data-k="${t.key}" value="${esc(t.emoji)}" aria-label="Symbol"><input type="text" data-e="vtl" data-k="${t.key}" value="${esc(t.label)}"><label class="sw" title="futterrelevant"><input type="checkbox" data-e="vtr" data-k="${t.key}" ${t.relevant?'checked':''}><i></i></label>${t.key[0]=='c'?`<button class="ib dng" data-a="delvt" data-k="${t.key}" aria-label="Löschen">${ico('trash',16)}</button>`:''}</div>`).join('')}
    <div class="inl">${inp('nv.vte',{ph:'Symbol'}).replace('<input','<input class="em"')}${inp('nv.vtl',{ph:'Neue Kategorie …'})}<button class="btn sm primary" data-a="addvt">Anlegen</button></div><p class="muted fine">Schalter an = futterrelevant (zählt für die 12-h-Zuordnung).</p>`);
  if(k=='vacc')o+=card('Impfarten',`<p class="muted">Grundimmunisierung und Tollwut sind fest. Alle weiteren Impfarten legst du selbst an; sie stehen dann beim Eintragen im Impfpass zur Auswahl.</p>${VTYPES.map(t=>t.builtin?`<div class="row nowrap rowgap"><input type="text" value="${esc(t.name)}" disabled><span class="ti">${ico('lock',16)}</span></div>`:`<div class="row nowrap rowgap"><input type="text" data-e="vtn" data-i="${t.id}" value="${esc(t.name)}"><button class="ib dng" data-a="delvtype" data-id="${t.id}" aria-label="Löschen">${ico('trash',16)}</button></div>`).join('')}<div class="inl">${inp('nv.vt',{ph:'Neue Impfart …'})}<button class="btn sm primary" data-a="addvtype">Anlegen</button></div>`);
  if(k=='rating')o+=card('',`${RL.map(r=>`<div class="row nowrap rowgap"><input type="text" class="em" data-e="rte" data-i="${r.score}" value="${esc(r.emoji)}" aria-label="Symbol"><input type="text" data-e="rtl" data-i="${r.score}" value="${esc(r.label)}"><span class="muted">${r.score}</span></div>`).join('')}
    <div class="row"><button class="btn sm ghost" data-a="addrt">${ico('plus',14)} Stufe hinzufügen</button>${NR()>2?`<button class="btn sm ghost" data-a="delrt">Oberste Stufe entfernen</button>`:''}</div><p class="muted fine">Oben = beste Bewertung (${NR()}), unten = schlechteste (1).</p>`);
  return nav+`<div class="subview">${o}</div>`}
A.ck=d=>{S.ck=d.v};A.coll=d=>{S.co[d.id]=!S.co[d.id]};
A.addman=T(async()=>{const n=(S.nv.man||'').trim();if(!n)return;await API('POST','/api/catalog/manufacturers',{name:n,kind:S.ck});S.nv.man='';return()=>toast('Hersteller angelegt')});
A.addfood=T(async d=>{const n=(S.nv['f'+d.id]||'').trim();if(!n)return;await API('POST','/api/foods',{manufacturer_id:ID(d.id),name:n});S.nv['f'+d.id]=''});
A.delman=d=>{const m=CAT[S.ck].find(x=>x.id==d.id);ask('Hersteller löschen?',`„${m?m.name:''}“ und alle ${m?m.foods.length:0} zugehörigen Sorten werden aus der Auswahl gelöscht.`,T(async()=>{await API('DELETE','/api/manufacturers/'+d.id)}));return false};
A.delfood=d=>{ask('Sorte löschen?',`„${d.n}“ wird aus der Auswahl gelöscht.`,T(async()=>{await API('DELETE','/api/foods/'+d.id)}));return false};
A.addmed=T(async()=>{const n=(S.nv.mn||'').trim();if(!n)return;await API('POST','/api/meds',{name:n,dose:S.nv.md||'',unit:S.nv.mu||''});S.nv.mn='';S.nv.md='';S.nv.mu='';return()=>toast('Präparat angelegt')});
A.delmed=d=>{const m=MEDS.find(x=>x.id==d.id)||{};ask('Präparat löschen?',`„${m.name||''}“ wird aus der Auswahl entfernt. Bisherige Einträge behalten ihren Namen.`,T(async()=>{await API('DELETE','/api/meds/'+d.id)}));return false};
A.addvt=T(async()=>{const l=(S.nv.vtl||'').trim();if(!l)return;await API('POST','/api/vomit-types',{label:l,emoji:S.nv.vte||'',relevant:true});S.nv.vtl='';S.nv.vte=''});
A.delvt=d=>{const t=vtl(d.k);ask('Kategorie löschen?',`„${t.label}“ wird aus der Auswahl entfernt. Bestehende Einträge behalten ihren Namen.`,T(async()=>{await API('DELETE','/api/vomit-types/'+d.k)}));return false};
A.addvtype=T(async()=>{const n=(S.nv.vt||'').trim();if(!n)return;await API('POST','/api/health/vaccine-types',{name:n});S.nv.vt='';return()=>toast('Impfart angelegt')});
A.delvtype=d=>{const t=VTYPES.find(x=>x.id==d.id)||{};ask('Impfart löschen?',`„${t.name||''}“ wird aus der Auswahl entfernt. Bestehende Impfpass-Einträge behalten den Namen.`,T(async()=>{await API('DELETE','/api/health/vaccine-types/'+d.id)}));return false};
const syncR=()=>API('PUT','/api/rating-levels',RL.map(x=>({score:x.score,label:x.label,emoji:x.emoji||''})));
A.addrt=T(async()=>{const n=NR()+1;if(n>7){toast('Maximal 7 Stufen');return}RL=[{score:n,label:'Neue Stufe',emoji:''},...RL];await syncR()});
A.delrt=T(async()=>{const n=NR();if(B0.some(b=>Object.values(b.cats).includes(n))){toast('Diese Stufe wird noch verwendet');return}RL=RL.filter(x=>x.score!=n);await syncR()});
Object.assign(E,{
  manr:T(async t=>{const m=CAT[S.ck].find(x=>x.id==t.dataset.i),v=t.value.trim();if(!m||!v||v==m.name)return;await API('PUT','/api/manufacturers/'+m.id,{name:v})}),
  foodr:T(async t=>{await API('PUT','/api/foods/'+t.dataset.i,{manufacturer_id:ID(t.dataset.m),name:t.value.trim()})}),
  medn:T(async t=>{const m=MEDS.find(x=>x.id==t.dataset.i),v=t.value.trim();if(!m||!v||v==m.name)return;await API('PUT','/api/meds/'+m.id,{name:v,dose:m.dose,unit:m.unit})}),
  medd:T(async t=>{const m=MEDS.find(x=>x.id==t.dataset.i);if(!m||t.value.trim()==m.dose)return;await API('PUT','/api/meds/'+m.id,{name:m.name,dose:t.value.trim(),unit:m.unit})}),
  medu:T(async t=>{const m=MEDS.find(x=>x.id==t.dataset.i);if(!m||t.value.trim()==m.unit)return;await API('PUT','/api/meds/'+m.id,{name:m.name,dose:m.dose,unit:t.value.trim()})}),
  vte:T(async t=>vtSave(t)),vtl:T(async t=>vtSave(t)),vtr:T(async t=>vtSave(t)),
  rte:T(async t=>{const x=RL.find(r=>r.score==t.dataset.i);x.emoji=[...t.value.trim()][0]||'';await syncR()}),
  rtl:T(async t=>{const x=RL.find(r=>r.score==t.dataset.i);if(t.value.trim())x.label=t.value.trim();await syncR()}),
  pdrink:T(async t=>{await API('PUT','/api/default-drink',{name:t.value})}),
  vtn:T(async t=>{const x=VTYPES.find(v=>v.id==t.dataset.i),v=t.value.trim();if(!x||!v||v==x.name)return;await API('PUT','/api/health/vaccine-types/'+x.id,{name:v})}),
  vetf:T(async t=>{const c=t.closest('[data-vet]'),g=k=>c.querySelector(`[data-vf=${k}]`).value,em=c.querySelector('[data-vf=is_emergency]');await API('PUT','/api/vets/'+t.dataset.i,{name:g('name'),address:g('address'),phone:g('phone'),email:g('email'),is_emergency:!!(em&&em.checked)})}),
  pall:t=>{PREFS.autoAll=t.checked?1:0;savePrefs()},
  ft:t=>{FT[t.dataset.k]=t.checked;ftSave()},
  ftgrp:t=>{const g=FG[+t.dataset.g];if(g){g[2].forEach(([k])=>{FT[k]=t.checked});ftSave()}},
  wz:t=>{if(WZ)WZ[t.dataset.k]=t.checked},
  wzgrp:t=>{const g=FG[+t.dataset.g];if(WZ&&g)g[2].forEach(([k])=>{WZ[k]=t.checked})},
  wzinv:t=>{if(WZ_INV)WZ_INV[t.dataset.k]=t.checked},
  wzinvall:t=>{if(WZ_INV){WZ_INV.inventory_enabled_food=t.checked;WZ_INV.inventory_enabled_snacks=t.checked}}});
async function vtSave(t){const x=VT.find(v=>v.key==t.dataset.k);if(!x)return;const e=t.dataset.e;if(e=='vte')x.emoji=[...t.value.trim()][0]||'';if(e=='vtl'&&t.value.trim())x.label=t.value.trim();if(e=='vtr')x.relevant=t.checked;await API('PUT','/api/vomit-types/'+x.key,{label:x.label,emoji:x.emoji,relevant:x.relevant})}
S.pr={dd:''};
Object.defineProperty(S.pr,'dd',{get:()=>DD,set:v=>{DD=v},enumerable:true});

/* ---------- Tierarztpraxen ---------- */
function vVets(){return`<p class="muted">Das Adressbuch gilt für alle Tiere. Welche Praxis zu welchem Tier gehört, stellst du in der Tier-Akte ein.</p>
${VETS.map(v=>`<section class="card" data-vet="${v.id}"><div class="grid2">${field('Name der Praxis',`<input type="text" data-e="vetf" data-i="${v.id}" data-vf="name" value="${esc(v.name)}">`)}${field('Telefon',`<input type="tel" data-e="vetf" data-i="${v.id}" data-vf="phone" value="${esc(v.phone)}">`)}${field('E-Mail',`<input type="email" data-e="vetf" data-i="${v.id}" data-vf="email" value="${esc(v.email)}">`)}</div>${field('Adresse',`<textarea rows="2" data-e="vetf" data-i="${v.id}" data-vf="address">${esc(v.address)}</textarea>`)}${swc(`data-e="vetf" data-i="${v.id}" data-vf="is_emergency"`,'24h-Notfallklinik (für Sitter-Notfallpass)',!!v.is_emergency)}<button class="btn ghost block dngtxt mt-s" data-a="delVet" data-id="${v.id}">${ico('trash',16)} Praxis entfernen</button></section>`).join('')}
${card('Neue Praxis',`<div class="grid2">${field('Name der Praxis',inp('nv.vn',{ph:'z. B. Tierarztpraxis Dr. Meier'}))}${field('Telefon',inp('nv.vp'))}${field('E-Mail',inp('nv.ve'))}</div>${field('Adresse',ta('nv.va','Straße, PLZ Ort'))}${sw('nv.vem','Als 24h-Notfallklinik markieren')}<button class="btn primary block mt-s" data-a="addVet">Praxis anlegen</button>`)}`}
A.addVet=T(async()=>{const n=(S.nv.vn||'').trim();if(!n){toast('Bitte den Namen der Praxis eingeben');return}await API('POST','/api/vets',{name:n,address:S.nv.va||'',phone:S.nv.vp||'',email:S.nv.ve||'',is_emergency:!!S.nv.vem});['vn','va','vp','ve','vem'].forEach(k=>S.nv[k]='');return()=>toast('Praxis angelegt')});
A.delVet=d=>{const v=VETS.find(x=>x.id==d.id)||{};ask('Praxis entfernen?',`„${v.name||''}“ wird aus dem Adressbuch gelöscht. Tiere, die diese Praxis hatten, verlieren nur die Zuordnung.`,T(async()=>{await API('DELETE','/api/vets/'+d.id)}));return false};

/* ---------- Funktionen (alle Kategorien minimierbar, Default minimiert, mit "Alles an" / "Individuell"-Schalter) ---------- */
const ftRows=(g,src,attr)=>g[2].map(([k,l,d])=>swc(`data-e="${attr}" data-k="${k}"`,l,k=='dry_food_always'?src[k]===true:src[k]!==false,d)).join('');
function ftGroupCard({id,title,icon,items,isOnFn,bodyHtml,open,collAction,masterAttr,cls=''}){
  const nTot=items.length,nOn=items.filter(isOnFn).length;
  const allOn=nTot>0&&nOn===nTot,isMixed=nTot>1&&nOn>0&&nOn<nTot;
  const masterLbl=isMixed?'Individuell':'Alles an';
  const bodyId=`${collAction}-body-${id}`;
  const rightCtrl=nTot>1
    ?`<label class="ft-all-sw${isMixed?' is-mixed':''}"><span class="ft-all-lbl">${masterLbl}</span><span class="sw"><input type="checkbox" ${masterAttr} ${allOn?'checked':''} aria-label="${esc(title)}: ${masterLbl}"><i></i></span></label>`
    :pill(allOn?'An':'Aus',allOn?'good':'neutral');
  return`<section class="card an-card ft-card ${cls}${open?' is-open':''}" id="${collAction}-card-${id}">
    <div class="row between nowrap an-head">
      <button type="button" class="row nowrap grow an-coll-tog" data-a="${collAction}" data-k="${id}" aria-expanded="${open?'true':'false'}" aria-controls="${bodyId}">
        <span class="ib sm">${ico(open?'back':'chev',15)}</span>
        <span class="an-coll-title"><h2 class="h2i">${ico(icon,16)}${esc(title)}</h2><span class="muted fine">${nOn}/${nTot}</span></span>
      </button>
      ${rightCtrl}
    </div>
    ${open?`<div class="an-coll-body" id="${bodyId}">${bodyHtml}</div>`:''}
  </section>`;
}
function vFeatures(){
  const openMap=S.ftOpen||{};
  const anyOpen=FT_ALL_IDS.some(id=>!!openMap[id]);
  const invCard=typeof invSettingsCard=='function'?invSettingsCard(!!openMap.inv):'';
  return`<p class="muted">Blende Funktionen aus, die du nicht brauchst. Es wird nur die Anzeige ausgeblendet – alle gespeicherten Daten bleiben erhalten und sind nach dem Wieder-Einschalten sofort da.</p><div class="infobox">Diese Auswahl gilt nur für dein Konto – jeder Benutzer hat seine eigene Ansicht, auch beim Design.</div>
<div class="row between" style="margin:10px 0 8px"><span class="muted fine">Kategorien zum Anpassen aufklappen</span><button type="button" class="chip sm" data-a="ftcollall" data-v="${anyOpen?'close':'open'}">${anyOpen?'Alle zuklappen':'Alle aufklappen'}</button></div>
${FG.map((g,i)=>ftGroupCard({
  id:'g'+i,title:g[0],icon:g[1],items:g[2],isOnFn:([k])=>ft(k),
  bodyHtml:ftRows(g,FT,'ft'),open:!!openMap['g'+i],collAction:'ftcoll',
  masterAttr:`data-e="ftgrp" data-g="${i}"`
})).join('')}
${invCard}
<button type="button" class="btn ghost block mt-m" data-a="wzopen">${ico('repeat',18)} Einrichtungs-Assistent erneut starten</button>
<p class="muted fine">Immer sichtbar: Verlauf, Tiere, Darstellung und Bedienung, Konto und die Datensicherung.</p>`}
let ftT=null;
const ftSave=()=>{clearTimeout(ftT);ftT=setTimeout(async()=>{try{await API('PUT','/api/features',{features:FT})}catch(e){try{FT=(await API('GET','/api/features')).features||{}}catch(_){}}render()},250)};
A.ftcoll=d=>{S.ftOpen=S.ftOpen||{};S.ftOpen[d.k]=!S.ftOpen[d.k]};
A.ftcollall=d=>{const on=d.v=='open';S.ftOpen={};if(on)FT_ALL_IDS.forEach(id=>{S.ftOpen[id]=true})};
A.wzcoll=d=>{S.wzOpen=S.wzOpen||{};S.wzOpen[d.k]=!S.wzOpen[d.k]};
A.wzcollall=d=>{const on=d.v=='open';S.wzOpen={};if(on)FT_ALL_IDS.forEach(id=>{S.wzOpen[id]=true})};
/* Erst-Auswahl (mehrseitig, einmalig pro Benutzer) */
let WZON=0,WZ_INV=null,WZ_CAL=null,wzOn=false;
function renderWizard(){const el=$('#wz');if(!WZ){wzOn=false;el.className='';el.innerHTML='';return}const fresh=!wzOn;wzOn=true;el.className=fresh?'on fresh':'on';
  const step=S.wzStep||0;
  const wi=WZ_INV||{inventory_enabled_food:false,inventory_enabled_snacks:false};
  const wc=WZ_CAL||(WZ_CAL={local:false,feed:false});
  const openMap=S.wzOpen||{};
  const anyOpen=FT_ALL_IDS.some(id=>!!openMap[id]);
  const invItems=[
    ['inventory_enabled_food','Bestandsverwaltung für Futter','Bestand, automatische Abbuchung und Einkaufsliste für Futter'],
    ['inventory_enabled_snacks','Bestandsverwaltung für Snacks','Bestand, automatische Abbuchung und Einkaufsliste für Snacks']
  ];
  const invBody=invItems.map(([k,l,d])=>swc(`data-e="wzinv" data-k="${k}"`,l,!!wi[k],d)).join('');
  const invGrp=ftGroupCard({
    id:'inv',title:'Bestandsverwaltung (Haushalt)',icon:'box',items:invItems,isOnFn:([k])=>!!wi[k],
    bodyHtml:invBody,open:!!openMap.inv,collAction:'wzcoll',masterAttr:'data-e="wzinvall"',cls:'wz-ft-card'
  });
  const stepHdr=`<div class="row between nowrap" style="margin-bottom:10px"><span class="pill ok">Schritt ${step+1} von 3</span><button type="button" class="btn sm ghost" data-a="${FT_DONE?'wzclose':'wzskip'}">${FT_DONE?'Abbrechen':'Später / Überspringen'}</button></div>`;
  let inner='';
  if(step===0){
    inner=`${stepHdr}<div class="lbl">Sprache / Language</div><div class="chips">${Object.keys((window.I18N||{}).languages||{de:1}).map(k=>chip('wzlang',k,LANG==k,k.toUpperCase())).join('')}</div>
    <h2 class="ph" style="margin-top:16px">Willkommen${window.APP_NAME?' bei '+esc(window.APP_NAME):''}</h2><p>Wähle zuerst, welche Module du nutzen möchtest. Nicht gewählte Funktionen werden nur ausgeblendet.</p>
    <div class="row between" style="margin:14px 0 10px"><div class="row"><button class="chip sm" data-a="wzall">Alles aktivieren</button><button class="chip sm" data-a="wzbasic">Nur Basis (Füttern & Spucken)</button></div><button type="button" class="chip sm" data-a="wzcollall" data-v="${anyOpen?'close':'open'}">${anyOpen?'Alle zuklappen':'Alle aufklappen'}</button></div>
    ${FG.map((g,i)=>ftGroupCard({
      id:'g'+i,title:g[0],icon:g[1],items:g[2],isOnFn:([k])=>(k=='dry_food_always'?WZ[k]===true:WZ[k]!==false),
      bodyHtml:ftRows(g,WZ,'wz'),open:!!openMap['g'+i],collAction:'wzcoll',
      masterAttr:`data-e="wzgrp" data-g="${i}"`,cls:'wz-ft-card'
    })).join('')}${invGrp}
    <div class="row nowrap mt-m"><button class="btn primary block" data-a="wznext">Weiter</button></div>`;
  }else if(step===1){
    const canLocal=!!(window.CalendarSync&&CalendarSync.available());
    const canFeed=!BACKEND.local&&!!(ME&&ME.is_admin);
    const srvActive=!!(window.CAL_CFG&&window.CAL_CFG.enabled);
    inner=`${stepHdr}<h2 class="ph">Erinnerungen &amp; Kalender-Sync</h2>
    <p class="muted">Impfungen, Geburtstage und geplante Tierarztbesuche können automatisch in deinen Kalender synchronisiert werden (Behandlungs-Intervalle und Fütterungen bleiben außen vor).</p>
    ${canLocal?`<div class="wz-ft-card">${swc('data-e="wzcallocal"','Automatischer Kalender-Sync (lokaler Android-Kalender „MeowMetrics“)',!!wc.local,'Fordert Kalender-Berechtigung erst beim Abschluss an')}${srvActive?'<p class="muted fine">Hinweis: Auf dem Server ist bereits ein .ics-Feed aktiv. Nutze nur eine Methode, um Duplikate zu vermeiden.</p>':''}</div>`:''}
    ${canFeed?`<div class="wz-ft-card">${swc('data-e="wzcalfeed"','Abonnierbaren Server-.ics-Feed aktivieren',!!wc.feed,'Erzeugt einen geheimen Feed-Link inkl. Offline-QR-Code unter Mehr → Erinnerungen')}</div>`:''}
    ${(!canLocal&&!canFeed)?`<div class="infobox">Kalender-Einstellungen findest du jederzeit unter Mehr → Erinnerungen.</div>`:''}
    <div class="row nowrap mt-m"><button class="btn ghost" data-a="wzprev">Zurück</button><button class="btn primary grow" data-a="wznext">Weiter</button></div>`;
  }else{
    const activeCount=FKEYS.filter(k=>(k=='dry_food_always'?WZ[k]===true:WZ[k]!==false)).length;
    const calSummary=wc.local?'Lokaler Android-Kalender „MeowMetrics“':wc.feed?'Server-.ics-Feed aktivieren':'Aus (später unter Mehr → Erinnerungen)';
    inner=`${stepHdr}<h2 class="ph">Bereit zum Start</h2>
    <div class="infobox">Du kannst alle Einstellungen jederzeit unter <b>Mehr → Funktionen</b> und <b>Mehr → Erinnerungen</b> anpassen.</div>
    <div class="kvr mt-s"><span class="muted">Aktive Module</span><b>${activeCount} von ${FKEYS.length}</b></div>
    <div class="kvr"><span class="muted">Bestandsverwaltung</span><b>${wi.inventory_enabled_food||wi.inventory_enabled_snacks?'Aktiv':'Aus'}</b></div>
    <div class="kvr"><span class="muted">Kalender-Sync</span><b>${esc(calSummary)}</b></div>
    <div class="row nowrap mt-m"><button class="btn ghost" data-a="wzprev">Zurück</button><button class="btn primary grow" data-a="wzdone">Los geht’s</button></div>`;
  }
  el.innerHTML=`<div class="card wz">${inner}</div>`}
A.wzall=()=>{FKEYS.forEach(k=>{WZ[k]=true});if(WZ_INV){WZ_INV.inventory_enabled_food=true;WZ_INV.inventory_enabled_snacks=true}};
A.wzbasic=()=>{FKEYS.forEach(k=>{WZ[k]=['food','snack','drink','vomit'].includes(k)});if(WZ_INV){WZ_INV.inventory_enabled_food=false;WZ_INV.inventory_enabled_snacks=false}};
A.wzlang=d=>{setLang(d.v)};
A.wznext=()=>{S.wzStep=Math.min(2,(S.wzStep||0)+1)};
A.wzprev=()=>{S.wzStep=Math.max(0,(S.wzStep||0)-1)};
A.wzskip=async()=>{if(!WZ)return false;try{await API('PUT','/api/features',{features:FT,setup_done:true})}catch(e){return false}FT_DONE=true;WZ=null;WZ_INV=null;WZ_CAL=null;S.wzOpen={};S.wzStep=0;render();toast('Einrichtung übersprungen – jederzeit unter Mehr änderbar');return false};
Object.assign(E,{wzcallocal:t=>{if(WZ_CAL){WZ_CAL.local=t.checked;if(t.checked)WZ_CAL.feed=false}},wzcalfeed:t=>{if(WZ_CAL){WZ_CAL.feed=t.checked;if(t.checked)WZ_CAL.local=false}}});
A.wzdone=async()=>{if(!WZ)return false;const f={...WZ},wi=WZ_INV?{...WZ_INV}:null,wc=WZ_CAL?{...WZ_CAL}:null;
  try{
    await API('PUT','/api/features',{features:f,setup_done:true});
    if(wi)await API('PUT','/api/inventory/settings',{inventory_enabled_food:!!wi.inventory_enabled_food,inventory_enabled_snacks:!!wi.inventory_enabled_snacks});
    if(wc&&wc.feed&&!BACKEND.local&&ME&&ME.is_admin)await API('PUT','/api/calendar/settings',{enabled:true});
  }catch(e){return false}
  FT=f;FT_DONE=true;WZ=null;WZ_INV=null;WZ_CAL=null;S.wzOpen={};S.wzStep=0;
  try{await load()}catch(_){}
  if(wc&&wc.local&&window.CalendarSync&&CalendarSync.available()){await CalendarSync.setMode('local')}
  render();toast('Gespeichert – später änderbar unter Mehr → Funktionen & Erinnerungen');return false};
function openWizard(){S.wzOpen={};S.wzStep=0;WZ=Object.fromEntries(FKEYS.map(k=>[k,ft(k)]));
  WZ_INV={inventory_enabled_food:!!(INV.settings&&INV.settings.inventory_enabled_food),inventory_enabled_snacks:!!(INV.settings&&INV.settings.inventory_enabled_snacks)};
  WZ_CAL={local:!!(window.CalendarSync&&CalendarSync.isLocalOn()),feed:!!(window.CAL_CFG&&window.CAL_CFG.enabled)}}
A.wzopen=()=>{openWizard();render();return false};
A.wzclose=()=>{WZ=null;WZ_INV=null;WZ_CAL=null;S.wzOpen={};S.wzStep=0;render();return false};
function maybeWizard(){if(!FT_DONE&&ME&&!WZON){WZON=1;openWizard();render()}}

/* ---------- Darstellung ---------- */
const NL={bg:'#fdfbff',card:'#ffffff',ink:'#1b1b1f',mut:'#5f5e66',line:'#e3e1ec',onacc:'#ffffff',good:'#1e7a3c',ok:'#1a5fb4',bad:'#b3261e'},ND={bg:'#121316',card:'#1d1e22',ink:'#e4e2e6',mut:'#c7c5d0',line:'#46464f',good:'#7ddb9a',ok:'#9fc4ff',bad:'#ffb4ab'};
const mkP=(name,a,hl,h2l,ad,oad,hd,h2d)=>({name,light:{...NL,acc:a,hg1:hl,hg2:h2l},dark:{...ND,acc:ad,onacc:oad,hg1:hd,hg2:h2d}});
const PRESETS=[{name:'Standard (warm)',sw:'#c8563a'},mkP('Material Violett','#6750a4','#eaddff','#e8def8','#d0bcff','#381e72','#4f378b','#4a4458'),mkP('Material Blau','#1a73e8','#d3e3fd','#c2e7ff','#a8c7fa','#062e6f','#0842a0','#004a77'),mkP('Material Grün','#1e8e3e','#c4eed0','#d3e8d3','#6dd58c','#0a3818','#0f5223','#1d4b2c'),mkP('Material Türkis','#00696b','#9cf1f2','#cce8e7','#4cdada','#003737','#004f50','#324b4b'),mkP('Material Orange','#9a4600','#ffdcc2','#ffe1c4','#ffb784','#4f2500','#733600','#5b4235'),mkP('Material Rot','#b3261e','#ffdad6','#f9dedc','#ffb4ab','#690005','#93000a','#5c3f3d'),mkP('Material Rosa','#984061','#ffd9e2','#fde0e8','#ffb1c8','#5e1133','#7b2949','#5b3f45'),mkP('Material Graphit','#455a64','#cfd8dc','#eceff1','#b0bec5','#263238','#37474f','#455a64')];
A.preset=d=>{const p=PRESETS[+d.v];if(p.light){PREFS.ui.light={...p.light};PREFS.ui.dark={...p.dark}}else{delete PREFS.ui.light;delete PREFS.ui.dark}PREFS.ui.preset=p.name;delete PREFS.ui.tc;applyTheme();savePrefs()};
const hexc=x=>{x=(x||'').trim();return/^#[0-9a-f]{6}$/i.test(x)?x:'#888888'};
const optIsOpen=k=>!!(S.mOpen&&S.mOpen[k]);
function optCard(key,title,body,opts={}){
  const open=optIsOpen(key),infoKey=opts.infoKey||key,meta=opts.meta||'',cls=opts.cls||'';
  const bodyId='m-body-'+key;
  const infoBtn=typeof anInfoBtn=='function'?anInfoBtn(infoKey,title):'';
  return`<section class="card an-card ${cls}${open?' is-open':''}" id="m-card-${key}">
    <div class="row between nowrap an-head">
      <button type="button" class="row nowrap grow an-coll-tog" data-a="mcoll" data-k="${key}" aria-expanded="${open?'true':'false'}" aria-controls="${bodyId}">
        <span class="ib sm">${ico(open?'back':'chev',15)}</span>
        <span class="an-coll-title"><h2>${esc(title)}</h2>${meta?`<span class="an-coll-meta">${esc(meta)}</span>`:''}</span>
      </button>
      ${infoBtn}
    </div>
    ${open?`<div class="an-coll-body" id="${bodyId}">${body}</div>`:''}
  </section>`;
}
function optCollBar(keys){
  const anyOpen=keys.some(k=>optIsOpen(k));
  return`<div class="row between" style="margin:2px 0 8px"><span class="muted fine">Bereiche zum Anpassen aufklappen</span><button type="button" class="chip sm" data-a="mcollall" data-ks="${keys.join(',')}" data-v="${anyOpen?'close':'open'}">${anyOpen?'Alle zuklappen':'Alle aufklappen'}</button></div>`;
}
A.mcoll=d=>{S.mOpen=S.mOpen||{};S.mOpen[d.k]=!S.mOpen[d.k]};
A.mcollall=d=>{S.mOpen=S.mOpen||{};const op=d.v=='open';(d.ks||'').split(',').filter(Boolean).forEach(k=>{S.mOpen[k]=op})};
A.phero=T(async d=>{const id=ID(d.id),cur=(PRF[id]&&PRF[id].hero_art)||'',val=(d.v===cur&&d.v!=='none')?'':d.v;S.heroPick=id;await API('PUT','/api/animals/'+id+'/profile',{hero_art:val});HI=null;HI_PET=null});
const heroPrevDesc=sc=>{
  if(!sc)return '';
  const bits=[];
  if(sc.isNye)bits.push('Silvester (31.12.) · Feuerwerk ohne Tier');
  else{
    if(sc.stockingDay)bits.push(`Adventssocke #${sc.stockingDay}`);
    if(sc.showTree)bits.push(`Christbaum (${sc.treeStage}/14 Schmuck)`);
    if(sc.hasTreeGifts)bits.push(`Geschenke am ${sc.giftDay}.12.`);
    if(sc.xmasTreePets&&sc.xmasTreePets.length>1)bits.push(`${sc.xmasTreePets.length} Tiere am Baum`);
    if(sc.isBirthday)bits.push(`Tiergeburtstag${sc.bdayPet&&sc.bdayPet.name?' ('+sc.bdayPet.name+')':''} + Geschenk${sc.bgPets&&sc.bgPets.length?' · '+sc.bgPets.length+' im Hintergrund':''}`);
  }
  if(sc.snowActive)bits.push('Schneefall aktiv');
  return bits.length?bits.join(' · '):'Normaler Tag (kein aktives Saison-Event)';
};
function vLook(){const U=PREFS.ui,th=PREFS.theme||'auto',dk=isDark(),cs=getComputedStyle(document.documentElement);
  const fs=(k,L,d,t)=>`<label class="cp"><span>${t}</span><select data-e="font" data-k="${k}">${L.map(n=>`<option ${(U[k]||d)==n?'selected':''}>${n}</option>`).join('')}</select></label>`;
  const swModes=[['split','Rechts/Links getrennt'],['drawer','Beide Aktionen per Linkswisch'],['off','Aus (nur 3-Punkte-Menü)']];
  const swOpts=[['edit','Bearbeiten'],['del','Löschen'],['none','Aus']];
  const swSel=(ek,cur,lbl,opts)=>`<label class="cp"><span>${lbl}</span><select data-e="${ek}">${opts.map(([v,l])=>`<option value="${v}" ${cur==v?'selected':''}>${l}</option>`).join('')}</select></label>`;
  const swM=typeof swipeMode=='function'?swipeMode():'split';
  const swR=typeof swipeAct=='function'?swipeAct('right'):'edit',swL=typeof swipeAct=='function'?swipeAct('left'):'del';
  const activeHeroCount=CATS.filter(c=>typeof petHeroKey=='function'&&petHeroKey(c)!=='none').length;
  const pickFocus=CATS.some(c=>c.id===S.heroPick)?S.heroPick:(CATS.length===1?CATS[0].id:null);
  const petHeroBlocks=CATS.map(c=>{
    const hk=typeof petHeroKey=='function'?petHeroKey(c):'';
    const hi=typeof heroArtInfo=='function'?heroArtInfo(hk):null;
    const hlist=c.sp=='dog'?DOGD:CATD;
    const hchips=hlist.map(([n,,k])=>chip('phero',k,hk===k,esc(n),`data-id="${c.id}"`)).join('')+chip('phero','none',hk==='none','Keine',`data-id="${c.id}"`);
    const thumb=(hi&&hi.fn)?`<span class="cpv cpv-sm" data-k="${hk}" data-s="wake"></span>`:av(c);
    const lbl=hk==='none'?'Ausgeblendet':(hi?hi.name:'Standard');
    const showPv=hi&&hi.fn&&(pickFocus===c.id||CATS.length===1);
    return`<div class="hero-pet-pick">
      <div class="row between nowrap"><div class="row nowrap">${thumb}<div><b>${esc(c.name)}</b><small class="muted">${c.sp=='dog'?'Hund':'Katze'} · ${esc(lbl)}</small></div></div></div>
      <div class="chips mt-s">${hchips}</div>
      ${showPv?`<div class="cpvs">${[['sleepy','Morgens'],['wake','Tagsüber'],['happy','Abends'],['sleep','Nachts']].map(([s,l])=>`<div class="cpvw"><div class="cpv" data-k="${hk}" data-s="${s}"></div>${l}</div>`).join('')}</div>`:''}
    </div>`;
  }).join('');
  const prevSc=typeof heroScene=='function'?heroScene({preview:S.heroPrev||''}):null;
  const gd=typeof seasonalGiftDay=='function'?seasonalGiftDay():24;
  const thLbl={auto:'Automatisch',light:'Hell',dark:'Dunkel'}[th]||'Automatisch';
  const navLbl={'':'Automatisch',web:'Seitenleiste',pwa:'Untere Leiste'}[U.view||'']||'Automatisch';
  const langLbl=((window.I18N||{}).languages||{de:'Deutsch'})[LANG]||LANG.toUpperCase();
  const heroMeta=U.heroOff?'Aus':(CATS.length?`${activeHeroCount}/${CATS.length} aktiv`:'Keine Tiere');
  const seasMeta=(U.seasonal===false?'Aus':'An')+` · ${gd}.12.`;
  const keys=['look_theme',APPSHELL?null:'look_nav','look_presets','look_colors','look_font','look_lang','look_input','look_photos','look_hero','look_seasonal'].filter(Boolean);
  return optCollBar(keys)+
  optCard('look_theme','Erscheinungsbild',`${seg([['auto','Automatisch','theme'],['light','Hell','theme'],['dark','Dunkel','theme']],th,'theme')}<p class="muted" style="margin:0">Du bearbeitest gerade den <b>${dk?'Dunkelmodus':'Hellmodus'}</b>. Beide Modi haben getrennte Farben.</p>`,{meta:thLbl})+
  (APPSHELL?'':optCard('look_nav','Navigation',`${seg([['','Automatisch'],['web','Seitenleiste'],['pwa','Untere Leiste']],U.view||'','view')}<p class="muted fine">Automatisch: im Browser als Seitenleiste, in der installierten App als untere Leiste.</p>`,{meta:navLbl}))+
  optCard('look_presets','Farbthemen',`<p class="muted">Wähle ein Farbthema (angelehnt an Material Design). Darunter kannst du jede Farbe weiter individuell anpassen.</p><div class="chips">${PRESETS.map((p,i)=>`<button type="button" class="chip ${(U.preset||'Standard (warm)')==p.name?'on':''}" data-a="preset" data-v="${i}"><i class="sdot" style="background:${p.sw||p.light.acc}"></i>${p.name}</button>`).join('')}</div>${U.preset=='custom'?'<p class="muted fine">Eigene Anpassung aktiv.</p>':''}`,{meta:U.preset||'Standard (warm)'})+
  optCard('look_colors','Farben',CK.map(([k,l])=>`<label class="cp"><span>${l}</span><input type="color" data-col="${k}" value="${hexc(cs.getPropertyValue('--'+k))}"></label>`).join('')+`<label class="cp"><span>Logo- & Statusleistenfarbe<small class="muted">Standard: Farbe der Navigationsleiste</small></span><input type="color" data-tc value="${navColor()}"></label>`,{meta:dk?'Dunkel':'Hell'})+
  optCard('look_font','Schrift',fs('fh',FHL,'Fraunces','Überschriften')+fs('fb',FBL,'Inter','Fließtext')+`<label class="cp"><span>Schriftgröße <output id="fso">${U.fs||15}px</output></span><input type="range" min="13" max="19" step="1" value="${U.fs||15}" data-fs></label>`,{meta:(U.fs||15)+' px'})+
  optCard('look_lang','Sprache',`<p class="muted">Sprache der Oberfläche und der Exporte.</p><div class="chips">${Object.entries((window.I18N||{}).languages||{de:'Deutsch'}).map(([k,n])=>chip('setlang',k,LANG==k,esc(n))).join('')}</div>`,{meta:langLbl})+
  optCard('look_input','Eingabe',swc('data-e="pall"','Alle Tiere beim Füttern vorauswählen',PREFS.autoAll!==0&&PREFS.autoAll!==false)+swc('data-e="prskip"','Bei „Wie zuletzt füttern“ die Bewertung abfragen',!PREFS.repeatSkip,'Aus: Die Bewertungen der letzten Fütterung werden 1:1 übernommen')+swSel('swm',swM,'Wischgesten (Verlauf)',swModes)+(swM==='split'?swSel('swr',swR,'Nach rechts wischen (Verlauf)',swOpts)+swSel('swl',swL,'Nach links wischen (Verlauf)',swOpts):''))+
  optCard('look_photos','Tierbilder',swc('data-e="pphoto"','Tierfotos statt Avatare verwenden',!!PREFS.photoAv,'Zeigt das Foto überall dort, wo sonst der Avatar mit Initiale steht (sofern ein Foto hinterlegt ist)'),{meta:PREFS.photoAv?'Fotos':'Avatare'})+
  optCard('look_hero','Header-Tier',`<p class="muted">Wähle für jedes angelegte Tier den passenden Avatar für die Startseite. An normalen Tagen wechselt der Header zufällig; am Tiergeburtstag steht das Geburtstagstier vorne und die übrigen Tiere im Hintergrund, an Weihnachten versammeln sich alle um den Baum.</p>${swc('data-e="pherooff"','Header-Tier auf der Startseite anzeigen',!U.heroOff)}${CATS.length?`<div class="hero-pet-list mt-s">${petHeroBlocks}</div>`:'<p class="muted fine">Noch kein Tier angelegt – sobald du Tiere unter „Tiere“ anlegst, kannst du hier für jedes Tier den Avatar wählen.</p>'}`,{meta:heroMeta})+
  optCard('look_seasonal','Jahreszeitliche Events',`${swc('data-e="pseason"','Jahreszeitliche Dekorationen & Events',U.seasonal!==false,'Adventssocke ab 1. Dez., wachsender Christbaum ab 2. Advent, Tiere am Baum an Weihnachten, Silvester-Feuerwerk & Tiergeburtstag')}${swc('data-e="psnow"','Schneefall im Dezember',U.snow!==false,'Leiser Schneefall über der App von Mitte bis Ende Dezember (pausiert bei „Bewegung reduzieren“)')}
  <div class="lbl mt-s">Geschenke unter dem Christbaum am</div><div class="chips">${chip('giftday','24',gd===24,'24. Dezember')}${chip('giftday','25',gd===25,'25. Dezember')}</div>
  <p class="muted fine">Am Folgetag verschwinden die Geschenke automatisch wieder.</p>
  <div class="lbl mt-m">Event-Vorschau</div><div class="chips">${(typeof HERO_PREVIEWS!=='undefined'?HERO_PREVIEWS:[]).map(([k,l])=>chip('hprev',k,(S.heroPrev||'')===k,l)).join('')}</div>
  ${prevSc?`<div class="hero-prev-box"><div class="${prevSc.cls} hero-mini"><div class="hero-body"><b>Vorschau</b><small>${esc(heroPrevDesc(prevSc))}</small></div>${prevSc.html}</div></div>`:''}
  <p class="muted fine">Eine gewählte Vorschau gilt bis zum Zurücksetzen auf „Echtes Datum“ auch live auf der Startseite.</p>`,{meta:seasMeta})+
  `<button class="btn ghost block" data-a="dreset">Design zurücksetzen</button>`}
A.theme=d=>{PREFS.theme=d.v;applyTheme();savePrefs()};
A.view=d=>{if(d.v)PREFS.ui.view=d.v;else delete PREFS.ui.view;applyTheme();savePrefs()};
A.togtheme=()=>{PREFS.theme=isDark()?'light':'dark';applyTheme();savePrefs()};
A.dreset=()=>{['light','dark','fh','fb','fs','tc','preset'].forEach(k=>delete PREFS.ui[k]);applyTheme();savePrefs();toast('Design zurückgesetzt')};
A.setlang=d=>{setLang(d.v)};
A.hs=d=>{const i=+d.v;S.hpv=i;const s=new Set(PREFS.ui.hs||[PREFS.ui.cat||0]);if(s.has(i)){if(s.size>1)s.delete(i)}else s.add(i);PREFS.ui.hs=[...s];HI=null;savePrefs()};
A.giftday=d=>{PREFS.ui.giftDay=Number(d.v)===25?25:24;savePrefs()};
A.hprev=d=>{S.heroPrev=d.v||'';HI_PET=null};
Object.assign(E,{font:t=>{PREFS.ui[t.dataset.k]=t.value;applyTheme();savePrefs()},pphoto:t=>{PREFS.photoAv=t.checked?1:0;savePrefs()},prskip:t=>{PREFS.repeatSkip=t.checked?0:1;savePrefs()},pherooff:t=>{PREFS.ui.heroOff=t.checked?0:1;HI=null;HI_PET=null;savePrefs()},pseason:t=>{PREFS.ui.seasonal=t.checked;savePrefs()},psnow:t=>{PREFS.ui.snow=t.checked;savePrefs()},swm:t=>{PREFS.swipeMode=t.value;savePrefs()},swr:t=>{PREFS.swipeRight=t.value;savePrefs()},swl:t=>{PREFS.swipeLeft=t.value;savePrefs()}});

/* ---------- Backup & Konto ---------- */
function vBackup(){
  if(BACKEND.local){
    const keys=['bak_db','bak_export',typeof vLink=='function'?'bak_link':null].filter(Boolean);
    return optCollBar(keys)+
      optCard('bak_db','Sicherung',`<p class="muted">Deine Daten liegen nur auf diesem Gerät. Die Sicherung ist eine ZIP-Datei mit allen Einträgen und Fotos. Bewahre sie außerhalb des Geräts auf (Teilen-Dialog).</p><button class="btn primary block" data-a="dbdump">${ico('download',18)} Sicherung erstellen</button><button class="btn ghost block" style="margin-top:10px" data-a="dbmerge">${ico('repeat',18)} Sicherung zusammenführen</button><button class="btn ghost block" style="margin-top:10px" data-a="dbrestore">${ico('repeat',18)} Sicherung wiederherstellen (alles ersetzen)</button>`,{meta:'ZIP inkl. Fotos'})+
      optCard('bak_export','Export',`<p class="muted">Alle Fütterungen als CSV (Semikolon-getrennt, direkt in Excel nutzbar).</p><button class="btn ghost block" data-a="expCsv">${ico('download',18)} CSV exportieren</button><button class="btn ghost block" style="margin-top:8px" data-a="expAll">${ico('download',18)} Alles als CSV-ZIP exportieren</button>`,{meta:'CSV / ZIP'})+
      (typeof vLink=='function'?vLink():'');
  }
  const keys=['bak_db','bak_export','bak_sync',OPS.length?'bak_pending':null].filter(Boolean);
  return optCollBar(keys)+
    optCard('bak_db','Datensicherung',`<p class="muted">Lädt eine vollständige Sicherung der Datenbank (.db) herunter: Tiere, Einträge, Gesundheitsdaten, Einstellungen und Benutzerkonten. Hochgeladene Fotos liegen im Ordner data/uploads und werden separat gesichert.</p>${ME&&ME.is_admin?`<button class="btn primary block" data-a="dbdump">${ico('download',18)} Datenbank sichern</button>`:'<p class="muted">Die Datensicherung ist nur für Administratoren verfügbar.</p>'}`,{meta:'.db'})+
    optCard('bak_export','Export',`<p class="muted">Alle Fütterungen als CSV (Semikolon-getrennt, direkt in Excel nutzbar).</p><button class="btn ghost block" data-a="expCsv">${ico('download',18)} CSV exportieren</button><button class="btn ghost block" style="margin-top:8px" data-a="expAll">${ico('download',18)} Alles als CSV-ZIP exportieren</button>`,{meta:'CSV / ZIP'})+
    vSync()}
const stamp=()=>new Date().toISOString().slice(0,10);
A.dbdump=()=>{download('/api/export/db','meowmetrics_backup_'+stamp()+(BACKEND.local?'.zip':'.db'));return false};A.expCsv=()=>{download('/api/export/csv?lang='+LANG,'meowmetrics_export_'+stamp()+'.csv');return false};
A.expAll=()=>{download('/api/export/all.zip','meowmetrics_export_'+stamp()+'.zip');return false};
A.dbmerge=()=>{ask('Sicherung zusammenführen?','Die Einträge der Sicherung werden mit den lokalen Daten zusammengeführt. Neuere lokale Änderungen bleiben erhalten. Gelöscht wird nur, was in der Sicherung als gelöscht markiert und lokal nicht neuer bearbeitet ist.',()=>{const i=document.createElement('input');i.type='file';i.accept='.zip,application/zip,application/octet-stream';i.onchange=async()=>{const f=i.files[0];if(!f)return;try{const r=await BACKEND.local.merge(new Uint8Array(await f.arrayBuffer()));toast('Zusammengeführt: '+r.applied+' Änderungen übernommen'+(r.pending?', '+r.pending+' zurückgestellt':''));setTimeout(()=>location.reload(),1300)}catch(e){toast((e&&e.detail)||(e&&e.message)||'Zusammenführen fehlgeschlagen')}};i.click()},'Weiter',false);return false};
A.dbrestore=()=>{ask('Sicherung wiederherstellen?','Alle lokalen Daten werden durch den Inhalt der Sicherung ersetzt. Vorher wird der aktuelle Stand gesichert (Teilen-Dialog).',()=>{const i=document.createElement('input');i.type='file';i.accept='.zip,application/zip,application/octet-stream';i.onchange=async()=>{const f=i.files[0];if(!f)return;const bytes=new Uint8Array(await f.arrayBuffer());
  const go=async()=>{try{await BACKEND.local.restore(bytes);toast('Sicherung wiederhergestellt');setTimeout(()=>location.reload(),900)}catch(e){toast((e&&e.detail)||(e&&e.message)||'Wiederherstellung fehlgeschlagen')}};
  let saved=true;try{await saveBlob(new Blob([await BACKEND.local.backup()],{type:'application/zip'}),'meowmetrics_vor_wiederherstellung_'+stamp()+'.zip')}catch(e){saved=false}
  if(saved)await go();else ask('Aktuellen Stand nicht gesichert','Die Sicherung des aktuellen Stands wurde abgebrochen oder ist fehlgeschlagen. Trotzdem wiederherstellen?',go,'Trotzdem wiederherstellen')};i.click()},'Weiter',false);return false};
let USERS=[];
async function loadUsers(){if(BACKEND.local||!ME||!ME.is_admin)return;   // lokaler Modus: keine Benutzerverwaltung, es gibt kein /api/users
  try{USERS=await API('GET','/api/users')}catch(e){}render()}
const userEdit=(u,me)=>`<div class="ue">${field('Benutzername',inp('ue.name'))}${field('Neues Passwort',`<input type="password" data-b="ue.pw" value="${esc(S.ue.pw||'')}" placeholder="leer lassen = unverändert (mind. 8 Zeichen)" autocomplete="new-password">`)}${sw('ue.admin','Administrator')}<p class="muted fine">Ein neues Passwort meldet alle Geräte dieses Benutzers ab.</p><div class="row nowrap" style="margin-top:8px"><button class="btn primary" data-a="usave">Speichern</button>${me?'':`<button class="btn ghost dngtxt" data-a="udel" data-id="${u.id}">${ico('trash',16)} Löschen</button>`}</div></div>`;
function vAccount(){
  if(BACKEND.local)return optCollBar(['acc_local'])+optCard('acc_local','Lokaler Modus',`<p>Deine Daten liegen auf diesem Gerät. Es gibt kein Konto. Eine Server-Verbindung richtest du unter Daten & Backup ein.</p><button class="btn ghost block" data-a="modechange">${ico('repeat',18)} Zur Moduswahl</button><p class="muted fine">Die lokalen Daten bleiben dabei auf dem Gerät erhalten.</p>`,{meta:'Gerät'});
  const keys=['acc_me','acc_pw',...(ME&&ME.is_admin?['acc_users','acc_add']:[])];
  let o=optCollBar(keys);
  o+=optCard('acc_me','Konto',`<p>Angemeldet als <b>${esc(ME?ME.username:'')}</b>${ME&&ME.is_admin?' (Administrator)':''}</p><button class="btn ghost block" data-a="logout">${ico('logout',18)} Abmelden</button>`+(APPSHELL?`<p class="muted fine">Verbunden mit ${esc(BACKEND.bundled?(BACKEND.cfg.server||'').replace(/^https?:\/\//,''):location.host)}</p><button class="btn ghost block" data-a="srvchange">${ico('repeat',18)} Server wechseln</button>`:''),{meta:ME?ME.username:''});
  const pwi=(p,ac)=>`<input type="password" data-b="${p}" value="${esc(getPath(p)||'')}" autocomplete="${ac}">`;
  o+=optCard('acc_pw','Passwort ändern',`${field('Aktuelles Passwort',pwi('pw.cur','current-password'))}${field('Neues Passwort (mind. 8 Zeichen)',pwi('pw.n1','new-password'))}${field('Neues Passwort wiederholen',pwi('pw.n2','new-password'))}<button class="btn primary block" data-a="pwsave">Passwort ändern</button><p class="muted fine">Alle anderen Geräte werden dabei abgemeldet.</p>`);
  if(ME&&ME.is_admin){
    o+=optCard('acc_users','Benutzer verwalten',`<div class="rows">${USERS.map(u=>{const me=u.id==ME.id,op=S.uedit==u.id;return`<div class="li col"><div class="row between nowrap"><span class="row nowrap"><span class="ti">${ico('user',18)}</span><span><b>${esc(u.username)}</b>${me?' <small class="muted">(du)</small>':''}</span></span><span class="row nowrap">${u.is_admin?pill('Administrator','ok'):pill('Benutzer')}<button class="chip sm" data-a="uedit" data-id="${u.id}">${op?'Schließen':'Bearbeiten'}</button></span></div>${op?userEdit(u,me):''}</div>`}).join('')||'<p class="muted">Lade …</p>'}</div>`,{meta:USERS.length?String(USERS.length):''});
    o+=optCard('acc_add','Neuen Benutzer anlegen',`${field('Benutzername',inp('nv.un',{x:'autocomplete="off"'}))}${field('Passwort (mind. 8 Zeichen)',`<input type="password" data-b="nv.up" value="${esc(S.nv.up||'')}" autocomplete="new-password">`)}<button class="btn primary block" data-a="addUser">Anlegen</button>`)}
  return o}
A.pwsave=async()=>{const p=S.pw;if(!p.cur||!p.n1)return false;if(p.n1.length<8){toast('Neues Passwort mind. 8 Zeichen');return false}if(p.n1!=p.n2){toast('Die neuen Passwörter stimmen nicht überein');return false}
  try{await API('PUT','/api/me/password',{current:p.cur,new:p.n1});toast('Passwort geändert');S.pw={cur:'',n1:'',n2:''}}catch(e){}render();return false};
A.uedit=d=>{if(S.uedit==d.id){S.uedit=null;return}const u=USERS.find(x=>x.id==d.id);S.uedit=u.id;S.ue={name:u.username,pw:'',admin:u.is_admin}};
async function refreshMe(){try{const st=await BACKEND.raw('GET','/api/auth/status').then(r=>r.json());if(st.user)ME=st.user}catch(e){}}
A.usave=async()=>{const u=USERS.find(x=>x.id==S.uedit),e=S.ue,b={};if(!u)return false;
  if(e.name.trim()&&e.name.trim()!=u.username)b.username=e.name.trim();if(e.pw)b.password=e.pw;if(!!e.admin!=u.is_admin)b.is_admin=!!e.admin;
  if(!Object.keys(b).length){toast('Keine Änderung');return false}
  try{await API('PUT','/api/users/'+u.id,b);toast('Benutzer aktualisiert');S.uedit=null;await refreshMe();await loadUsers()}catch(x){}return false};
A.udel=d=>{const u=USERS.find(x=>x.id==d.id)||{};ask('Benutzer löschen?',`„${u.username||''}“ wird samt Anmeldung entfernt. Bereits erfasste Einträge bleiben erhalten.`,async()=>{try{await API('DELETE','/api/users/'+d.id);S.uedit=null;toast('Benutzer gelöscht');await loadUsers()}catch(x){}});return false};
A.srvchange=()=>{if(PENDING>0)ask('Server wechseln?',`Es gibt noch ${PENDING} nicht gesendete Einträge. Sie gehen verloren, wenn du einen anderen Server wählst.`,showServer,'Trotzdem fortfahren',false);else showServer();return false};
A.modechange=()=>{ask('Zur Moduswahl?','Die lokalen Daten bleiben auf dem Gerät erhalten.',()=>{BACKEND.setCfg({mode:'',server:'',token:'',key:'',link:null});location.reload()},'Ja',false);return false};
A.logout=async()=>{try{await API('POST','/api/logout')}catch(e){}if(BACKEND.bundled){BACKEND.setCfg({token:'',key:''});if(HAVE_IDB)IDB.clearKv().catch(()=>{})}location.reload();return false};
A.addUser=async()=>{const u=(S.nv.un||'').trim(),p=S.nv.up||'';if(!u||!p)return false;try{await API('POST','/api/users',{username:u,password:p});toast('Benutzer „'+u+'“ angelegt');S.nv.un='';S.nv.up='';await loadUsers()}catch(e){}render();return false};

/* ---------- Push-Erinnerungen ---------- */
const PUSH={ok:false,avail:false,key:null,sub:false,slots:[]};
const b64u=s=>{const r=atob((s+'='.repeat((4-s.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/'));return Uint8Array.from([...r].map(c=>c.charCodeAt(0)))};
const pushSend=s=>{const j=s.toJSON();return API('POST','/api/push/subscribe',{endpoint:j.endpoint,keys:j.keys,lang:LANG,tz:-new Date().getTimezoneOffset()})};
async function pushInit(){PUSH.ok=!!(window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);
  try{const st=await API('GET','/api/push/status');PUSH.avail=st.available;PUSH.key=st.public_key;if(st.available)PUSH.slots=await API('GET','/api/push/preview')}catch(e){}
  if(PUSH.ok&&PUSH.avail){try{const reg=await navigator.serviceWorker.getRegistration('/'),s=reg&&await reg.pushManager.getSubscription();PUSH.sub=!!s;if(s&&Notification.permission=='granted')await pushSend(s)}catch(e){}}}
A.pushOn=async()=>{try{const reg=await navigator.serviceWorker.register('/sw.js',{scope:'/'});await navigator.serviceWorker.ready;if(await Notification.requestPermission()!='granted'){toast('Benachrichtigungen wurden nicht erlaubt');return}
  const s=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64u(PUSH.key)});await pushSend(s);PUSH.sub=true;toast('Erinnerungen aktiviert')}catch(e){console.warn(e);toast('Aktivierung fehlgeschlagen')}render()};
A.pushOff=async()=>{try{const reg=await navigator.serviceWorker.getRegistration('/'),s=reg&&await reg.pushManager.getSubscription();if(s){await API('POST','/api/push/unsubscribe',{endpoint:s.endpoint});await s.unsubscribe()}PUSH.sub=false;toast('Erinnerungen deaktiviert')}catch(e){console.warn(e)}render()};
const pushTest=k=>async()=>{try{const r=await API('POST','/api/push/test'+(k?'?kind='+k:''));toast(r.sent?'Testnachricht gesendet':'Keine Nachricht gesendet')}catch(e){}return false};
Object.assign(A,{pushTest:pushTest(''),pushTestB:pushTest('birthday'),pushTestV:pushTest('vaccination'),pushTestT:pushTest('treatment'),pushTestI:pushTest('inventory')});
function pushCard(){let b;
  const CS=window.CalendarSync,hasNative=!!(CS&&CS.available());
  if(BACKEND.bundled){
    const N=window.Notify,hasN=!!(N&&N.available());
    const keys=[...(hasN?['push_local','push_test','push_hints']:['push_local']),...(hasNative?['cal_sync']:[]),...(!BACKEND.local?['cal_feed']:[])];
    return optCollBar(keys)+notifyCard()+calendarSyncCard();
  }
  else if(!PUSH.ok)b='<p class="muted">Benachrichtigungen funktionieren nur über HTTPS und in der installierten App (iPhone: „Zum Home-Bildschirm“, ab iOS 16.4).</p>';
  else if(!PUSH.avail)b='<p class="muted">Der Server hat noch keine Push-Unterstützung. Installiere im Container das Paket „pywebpush“.</p>';
  else b=`<p class="muted">Erinnerung ca. 2 Stunden nach den üblichen Fütterungszeiten, falls bis dahin kein Futter eingetragen wurde (Snacks und Getränke zählen nicht). Dazu kommen Geburtstags-Nachrichten (zwei Wochen vorher und am Geburtstag um 09:00 Uhr), Impf-Erinnerungen und Bestands-Warnungen. ${PUSH.slots.length?`Erkannte Zeiten: <b>${PUSH.slots.map(s=>s.time+' → '+s.reminder).join(', ')}</b>.`:'Noch keine Fütterungszeiten erkannt (mindestens 3 Tage Daten nötig).'}</p><div class="row">${PUSH.sub?'<button class="btn sm ghost" data-a="pushTest">Test: Futter</button><button class="btn sm ghost" data-a="pushTestB">Test: Geburtstag</button><button class="btn sm ghost" data-a="pushTestV">Test: Impfung</button><button class="btn sm ghost" data-a="pushTestT">Test: Behandlung</button><button class="btn sm ghost" data-a="pushTestI">Test: Bestand</button><button class="btn sm ghost" data-a="pushOff">Deaktivieren</button>':'<button class="btn sm primary" data-a="pushOn">Erinnerungen aktivieren</button>'}</div>`;
  const keys=['push_web',...(hasNative?['cal_sync']:[]),...(!BACKEND.local?['cal_feed']:[])];
  return optCollBar(keys)+optCard('push_web','Push-Benachrichtigungen',b,{meta:PUSH.sub?'Aktiv':'Aus'})+calendarSyncCard()}

/* ---------- Automatischer Kalender-Sync (Android lokal + Server-.ics-Feed mit Offline-QR) ---------- */
let CAL_SCHEME='https';
async function calLoadServer(){
  if(BACKEND.local)return null;
  try{window.CAL_CFG=await API('GET','/api/calendar/settings')}catch(_){}
  return window.CAL_CFG;
}
function calFullUrl(path,scheme){
  if(!path)return'';
  const base=BACKEND.bundled&&BACKEND.cfg&&BACKEND.cfg.server?BACKEND.cfg.server.replace(/\/+$/,''):location.origin;
  const full=base+path;
  return scheme=='webcal'?full.replace(/^https?:\/\//i,'webcal://'):full;
}
function calendarSyncCard(){
  const CS=window.CalendarSync;
  const hasNative=!!(CS&&CS.available());
  const srv=window.CAL_CFG||null;
  const isAdmin=!!(ME&&ME.is_admin);
  const canServer=!BACKEND.local||!!(BACKEND.cfg&&BACKEND.cfg.link);
  let out='';

  if(hasNative){
    const c=CS.cfg(),u=CS.ui;
    const modeOpts=[['off','Aus'],['local','Lokal auf diesem Gerät']];
    if(canServer)modeOpts.push(['feed','Server-Feed (.ics)']);
    out+=optCard('cal_sync','Kalender-Sync',`<p class="muted">Synchronisiert Impfungen, Geburtstage und geplante Tierarztbesuche automatisch in einen eigenen lokalen Kalender „MeowMetrics“ – ohne Cloud und ohne Duplikate.</p>
    ${seg(modeOpts,c.mode,'calmode')}
    ${swc('data-e="callocal"','Automatischer Kalender-Sync (lokal)',c.mode=='local','Schreibt still in den lokalen Android-Kalender „MeowMetrics“')}
    ${u.serverFeedActive?`<div class="warnbox">Auf dem Server ist ein .ics-Feed aktiv. Nutze entweder den Server-Feed oder den lokalen Sync – nicht beides gleichzeitig, sonst entstehen Duplikate.</div>`:''}
    ${c.mode=='local'?`${swc('data-e="calnotes_loc"','Notizen im Kalender anzeigen',!!c.includeNotes,'Aus (Datenschutz-Standard): nur Titel und Zeitpunkt werden übertragen')}
    <div class="kvr"><span class="muted">Berechtigung</span><b>${u.perm?'Erteilt':'Nicht erteilt'}</b></div>
    <div class="kvr"><span class="muted">Synchronisierte Termine</span><b>${u.lastCount}</b></div>
    <div class="kvr"><span class="muted">Stand</span><b>${u.synced?'Abgeglichen':'Wartet auf Abgleich'}</b></div>
    ${u.error?`<div class="warnbox">${esc(u.error)}</div>`:''}
    <button class="btn ghost block mt-s" data-a="calsyncnow">${ico('repeat',18)} Jetzt synchronisieren</button>`:''}`,{meta:c.mode=='local'?'Lokal':c.mode=='feed'?'Feed':'Aus'});
  }

  if(!BACKEND.local){
    const on=!!(srv&&srv.enabled);
    const url=on?calFullUrl(srv.feed_path,CAL_SCHEME):'';
    const qrHtml=url&&window.MMQR?`<div style="margin:12px auto;width:200px;max-width:100%">${window.MMQR.svg(url,{size:200})}</div>`:'';
    out+=optCard('cal_feed',hasNative?'Server-Feed (.ics)':'Kalender-Sync (Server-Feed .ics)',`<p class="muted">Abonnierbarer .ics-Kalender für Impfungen, Geburtstage und geplante Tierarztbesuche (alle vergangenen &amp; zukünftigen Termine bleiben erhalten). Kein Login-Cookie nötig, gesichert über ein geheimes Token.</p>
    ${isAdmin?swc('data-e="calfeed"','Server-Feed (.ics) aktivieren',on,'Gilt für diese Server-Instanz'):`<div class="kvr"><span class="muted">Status</span><b>${on?'Aktiv':'Aus (nur Admin kann aktivieren)'}</b></div>`}
    ${isAdmin&&on?`${swc('data-e="calnotes_srv"','Notizen im Feed anzeigen',!!srv.include_notes,'Aus (Datenschutz-Standard): keine privaten Notizen im .ics-Feed')}
    <div class="mt-s">${field('IANA-Zeitzone (für Termine mit Uhrzeit)',`<div class="inl"><input type="text" id="caltzin" value="${esc(srv.timezone||'Europe/Berlin')}" placeholder="Europe/Berlin"><button type="button" class="btn sm ghost" data-a="caltzsave">Speichern</button></div>`)}</div>`:''}
    ${on&&url?`<div class="lbl mt-s">QR-Code &amp; Abo-Link</div>
    <div class="chips">${chip('calscheme','https',CAL_SCHEME=='https','https://')}${chip('calscheme','webcal',CAL_SCHEME=='webcal','webcal://')}</div>
    ${qrHtml}
    <div class="inl mt-s"><input type="text" readonly value="${esc(url)}" style="font-size:12px"><button type="button" class="btn sm ghost" data-a="calcopy">Kopieren</button></div>
    ${isAdmin?`<button type="button" class="btn ghost block mt-s dngtxt" data-a="calrotate">${ico('repeat',18)} Token neu erzeugen (rotieren)</button>`:''}`:''}`,{meta:on?'Aktiv':'Aus'});
  }
  return out;
}

A.calscheme=d=>{CAL_SCHEME=d.v=='webcal'?'webcal':'https'};
A.calcopy=()=>{const srv=window.CAL_CFG;const url=srv&&srv.enabled?calFullUrl(srv.feed_path,CAL_SCHEME):'';if(!url)return false;if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>toast('Feed-Link kopiert')).catch(()=>toast('Kopieren fehlgeschlagen'));return false};
A.caltzsave=async()=>{const inpEl=$('#caltzin');const tz=(inpEl&&inpEl.value||'').trim();if(!tz)return false;try{window.CAL_CFG=await API('PUT','/api/calendar/settings',{timezone:tz});toast('Zeitzone gespeichert')}catch(_){}render();return false};
A.calrotate=()=>{ask('Feed-Token neu erzeugen?','Der bisherige Kalender-Link wird sofort ungültig. Abonnierte Kalender-Apps müssen den neuen Link bzw. QR-Code einmalig neu einlesen.',async()=>{try{window.CAL_CFG=await API('POST','/api/calendar/token/rotate');toast('Neues Token erzeugt')}catch(_){}render()},'Token rotieren');return false};
A.calsyncnow=()=>{if(!window.CalendarSync)return false;toast('Kalender wird synchronisiert');CalendarSync.syncNow().then(()=>CalendarSync.refresh()).then(render);return false};
function disableLocalCalendarPrompt(nextMode){
  const el=$('#dlg');
  if(!el){CalendarSync.setMode(nextMode,{deleteCalendar:false}).then(render);return}
  ask('Lokalen Kalender-Sync deaktivieren?','Möchtest du den lokalen Kalender „MeowMetrics“ samt Terminen vom Gerät entfernen oder behalten?',()=>{
    CalendarSync.setMode(nextMode,{deleteCalendar:true}).then(()=>{toast('Kalender-Sync aus & Kalender gelöscht');render()});
  },'Kalender löschen',true);
  // Zusatzknopf "Nur deaktivieren (Kalender behalten)" im bestehenden Dialog ergänzen
  const row=el.querySelector('.row');
  if(row){
    const keepBtn=document.createElement('button');
    keepBtn.type='button';keepBtn.className='btn ghost';keepBtn.textContent='Behalten';
    keepBtn.onclick=()=>{el.hidden=true;el.innerHTML='';CalendarSync.setMode(nextMode,{deleteCalendar:false}).then(()=>{toast('Kalender-Sync aus (Kalender behalten)');render()})};
    row.insertBefore(keepBtn,row.lastElementChild);
  }
}
async function setCalModeUi(target){
  if(!window.CalendarSync)return;
  if(target=='local'){
    const r=await CalendarSync.setMode('local');
    if(!r.ok&&r.reason=='server_feed_active'){
      ask('Server-Feed bereits aktiv','Auf dem Server ist bereits ein .ics-Feed aktiv. Lokaler Sync parallel kann zu doppelten Terminen führen. Trotzdem lokal aktivieren?',async()=>{
        const r2=await CalendarSync.setMode('local',{force:true});
        if(!r2.ok&&r2.reason=='permission_denied')toast('Kalender-Berechtigung wurde nicht erteilt');
        render();
      },'Trotzdem lokal aktivieren',false);
      return;
    }
    if(!r.ok&&r.reason=='permission_denied')toast('Kalender-Berechtigung wurde nicht erteilt');
    render();
    return;
  }
  if(CalendarSync.isLocalOn()){disableLocalCalendarPrompt(target);return}
  await CalendarSync.setMode(target);
  render();
}
A.calmode=d=>{setCalModeUi(d.v);return false};
Object.assign(E,{
  callocal:t=>{setCalModeUi(t.checked?'local':'off')},
  calnotes_loc:t=>{if(window.CalendarSync)CalendarSync.setIncludeNotes(t.checked).then(render)},
  calfeed:async t=>{try{window.CAL_CFG=await API('PUT','/api/calendar/settings',{enabled:t.checked});toast(t.checked?'Server-Feed aktiviert':'Server-Feed deaktiviert')}catch(_){}render()},
  calnotes_srv:async t=>{try{window.CAL_CFG=await API('PUT','/api/calendar/settings',{include_notes:t.checked})}catch(_){}render()}
});

/* ---------- Erinnerungen als Android-Benachrichtigungen (App, local/notify.js) ---------- */
function notifyCard(){
  const N=window.Notify;
  if(!N||!N.available())return optCard('push_local','Erinnerungen auf diesem Gerät',`<p class="muted">Android-Benachrichtigungen sind in dieser Version nicht verfügbar.</p>`,{meta:'Nicht verfügbar'});
  const u=N.ui,on=N.isOn(),granted=u.perm=='granted',nx=u.next?fmt(new Date(u.next).getTime()):'–';
  let o=optCard('push_local','Erinnerungen auf diesem Gerät',`<p class="muted">Die App berechnet die Erinnerungen selbst aus deinen Daten und zeigt sie als Android-Benachrichtigungen – ohne Google-Dienste und ohne Push-Server. Futter: ca. 2 Stunden nach den üblichen Fütterungszeiten, falls bis dahin kein Futter eingetragen wurde (Snacks und Getränke zählen nicht). Dazu kommen Geburtstage (14 Tage vorher und am Tag um 09:00 Uhr), Impfungen und Behandlungen.</p>
  ${swc('data-e="ntfon"','Erinnerungen auf diesem Gerät',on,'Gilt nur für dieses Gerät')}
  ${on?`<div class="kvr"><span class="muted">Berechtigung</span><b>${granted?'Erteilt':'Nicht erteilt'}</b></div>
  <div class="kvr"><span class="muted">Genaue Uhrzeit</span><b>${u.exact=='granted'?'Erlaubt':u.exact=='n/a'?'Nicht nötig':'Nicht erlaubt'}</b></div>
  ${u.exact=='denied'?`<p class="muted fine">Ohne diese Erlaubnis kann Android Erinnerungen um einige Minuten verschieben.</p><button class="btn ghost block" data-a="ntfexact">Einstellung öffnen</button>`:''}
  <div class="kvr"><span class="muted">Geplant</span><b>${u.planned}</b></div>
  <div class="kvr"><span class="muted">Nächste</span><b>${esc(nx)}</b></div>
  <div class="kvr"><span class="muted">Stand</span><b>${u.synced?'Abgeglichen':'Wartet auf Abgleich'}</b></div>
  ${u.synced?'':'<p class="muted fine">Neue Erinnerungen werden erst geplant, wenn die Daten mit dem Server abgeglichen sind, damit nichts erinnert wird, was dort schon erledigt ist. Bereits geplante, noch gültige Erinnerungen bleiben bestehen.</p>'}
  <button class="btn ghost block" style="margin-top:10px" data-a="ntfplan">${ico('repeat',18)} Jetzt neu berechnen</button>`:''}`,{meta:on?'Aktiv':'Aus'});
  o+=optCard('push_test','Testbenachrichtigung',`<p class="muted">Zeigt in wenigen Sekunden eine Beispiel-Nachricht, damit du prüfen kannst, ob sie ankommt.</p><div class="row">${[['feed','Futter'],['bday','Geburtstag'],['vac','Impfung'],['treat','Behandlung'],['inv','Bestand']].map(([k,l])=>`<button class="btn sm ghost" data-a="ntfTest" data-k="${k}">${l}</button>`).join('')}</div>`);
  o+=optCard('push_hints','Hinweise',`<p class="muted fine">Neu berechnet wird nach dem Abgleich, beim App-Start und nach jeder Änderung. Eine Erinnerung für Futter kann nicht wissen, ob später etwas eingetragen wurde, wenn du die App nicht öffnest.</p><p class="muted fine">Manche Hersteller (z. B. Xiaomi, Huawei, Samsung, OnePlus) beenden Apps im Hintergrund oder verzögern Alarme im Energiesparmodus. Nimm die App in den Android-Einstellungen von der Akku-Optimierung aus und erlaube Benachrichtigungen. Nach einem Neustart des Geräts stellt Android die geplanten Erinnerungen wieder her.</p>`);
  return o}
E.ntfon=async t=>{const want=t.checked,ok=await Notify.setOn(want);if(want&&!ok)toast('Benachrichtigungen sind nicht erlaubt – erlaube sie in den Android-Einstellungen der App');render()};
A.ntfplan=()=>{toast('Erinnerungen werden neu berechnet');Notify.replan().then(()=>Notify.refresh()).then(render);return false};
A.ntfexact=()=>{Notify.openExactSettings().then(render);return false};
A.ntfTest=d=>{Notify.test(d.k).then(ok=>{toast(ok?'Testbenachrichtigung kommt in wenigen Sekunden':'Benachrichtigungen sind nicht erlaubt');return Notify.refresh()}).then(render);return false};

/* ---------- Synchronisation ---------- */
const httpsNote=()=>SECURE?'':`<p class="muted fine">${ico('lock',12)} Du nutzt eine unverschlüsselte Verbindung (http). Der Offline-Start der App, Erinnerungen, App-Installation, Teilen und das Kopieren in die Zwischenablage funktionieren nur über https. Ein Eintrag, den du bei geöffneter App ohne Verbindung machst, wird trotzdem gespeichert und später gesendet.</p>`;
function vSync(){
  let o=optCard('bak_sync','Synchronisation',`<div class="kvr"><span class="muted">Status</span><b>${OFFLINE?'Offline':'Online'}</b></div><div class="kvr"><span class="muted">Ausstehende Einträge</span><b>${PENDING}</b></div><div class="kvr"><span class="muted">Letzte Synchronisation</span><b>${LASTSYNC?fmt(LASTSYNC):'–'}</b></div><button class="btn primary block" style="margin-top:12px" data-a="syncnow" ${SYNCING?'disabled':''}>${ico('repeat',18)} Jetzt synchronisieren</button><p class="muted fine">Neue Einträge (Füttern, Präparat, Vorfall, Messwert, Behandlungs-Eintrag) werden ohne Verbindung auf dem Gerät gespeichert und automatisch gesendet, sobald der Server wieder erreichbar ist. Bearbeiten, Löschen und Stammdaten benötigen eine Verbindung.</p>${httpsNote()}`,{meta:OFFLINE?'Offline':(PENDING?PENDING+' ausstehend':'Online')});
  if(OPS.length)o+=optCard('bak_pending','Wartet auf Synchronisation',`<div class="rows">${OPS.map(op=>`<div class="li"><span class="grow"><b>${esc(opLabel(op))}</b><small class="muted">${fmt(op.ts)}</small></span><button class="ib dng" data-a="opdel" data-id="${op.id}" aria-label="Verwerfen">${ico('trash',16)}</button></div>`).join('')}</div>`,{meta:String(OPS.length)});
  return o}
