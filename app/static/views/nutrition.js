/* views/nutrition.js – Kalorien-/NFE-Rechner (NRC/WSAVA/FEDIAF), Barcode-Scanner (experimentell), Preis-/Rezeptur-Tracker & Einkaufs-Finder */
const CONS_OPTS=[
  ['','– nicht angegeben –'],['pate','Paté'],['jelly','Gelee'],['gravy','Soße'],
  ['chunks','Stückchen'],['fillet','Filet'],['dry','Trockenfutter'],['other','Sonstiges']
];
const CONS_LBL=Object.fromEntries(CONS_OPTS);
const ACT_OPTS_CAT=[
  ['','Automatisch (aus Profil)'],
  ['indoor_neutered','Wohnungskatze / kastriert (× 1,2)'],
  ['adult_intact','Unkastriert / normal aktiv (× 1,4)'],
  ['active_outdoor','Freigänger / sehr aktiv (× 1,6)'],
  ['senior','Senior / ruhig (× 1,1)'],
  ['weight_loss','Gewichtsreduktion auf Zielgewicht (× 0,8)'],
  ['kitten','Kitten / Wachstum < 12 Mon. (× 2,5)'],
];
const ACT_OPTS_DOG=[
  ['','Automatisch (aus Profil)'],
  ['indoor_neutered','Kastriert / normal aktiv (× 1,6)'],
  ['adult_intact','Unkastriert / normal aktiv (× 1,8)'],
  ['active_outdoor','Sehr aktiv / Arbeitshund (× 2,2)'],
  ['senior','Senior / ruhig (× 1,3)'],
  ['weight_loss','Gewichtsreduktion auf Zielgewicht (× 1,0)'],
  ['kitten','Welpe / Wachstum (× 2,5)'],
];
const CAT_F={kitten:2.5,indoor_neutered:1.2,adult_intact:1.4,active_outdoor:1.6,senior:1.1,weight_loss:0.8};
const DOG_F={kitten:2.5,indoor_neutered:1.6,adult_intact:1.8,active_outdoor:2.2,senior:1.3,weight_loss:1.0};

function petLatestWeightKg(catId){
  const flds=(HF&&HF.fields)||[];
  const wf=flds.find(f=>/gewicht|weight/i.test(f.name||''))||flds.find(f=>/^kg$/i.test((f.unit||'').trim()));
  if(!wf)return null;
  const vals=(HV||[]).filter(v=>String(v.cat_id)==String(catId)&&String(v.field_id)==String(wf.id))
    .sort((a,b)=>String(b.ts||'').localeCompare(String(a.ts||'')));
  if(!vals.length)return null;
  let val=Number(vals[0].value);
  if(!Number.isFinite(val)||val<=0)return null;
  if(/^g$/i.test((wf.unit||'').trim()))val=val/1000;
  return Math.round(val*1000)/1000;
}

function inferActKey(p){
  if(p.activity_level&&CAT_F[p.activity_level])return p.activity_level;
  if(p.birthday){
    const d=new Date(p.birthday+'T00:00');
    if(!isNaN(d.getTime())){
      const yrs=(Date.now()-d.getTime())/(365.25*864e5);
      if(yrs<1)return 'kitten';
      if(yrs>=11)return 'senior';
    }
  }
  if(p.lifestyle==='outdoor')return 'active_outdoor';
  if(p.gender_fixed==='female'||p.gender_fixed==='male')return 'adult_intact';
  return 'indoor_neutered';
}

function calcPetEnergyJs(c){
  const p=(PRF&&PRF[c.id])||{};
  const curKg=petLatestWeightKg(c.id);
  const tgtKg=p.target_weight_kg!=null&&Number(p.target_weight_kg)>0?Number(p.target_weight_kg):null;
  const key=inferActKey(p);
  const fmap=c.sp==='dog'?DOG_F:CAT_F;
  const factor=fmap[key]||fmap.indoor_neutered;
  const useTarget=(key==='weight_loss'&&tgtKg)||(curKg==null&&tgtKg);
  const basisKg=useTarget?tgtKg:curKg;
  const rer=basisKg!=null&&basisKg>0?Math.round(70*Math.pow(basisKg,0.75)*10)/10:null;
  const der=rer!=null?Math.round(rer*factor*10)/10:null;
  return{
    curKg,tgtKg,key,factor,basisKg,basisSource:useTarget?'target':(basisKg!=null?'current':'none'),
    rer,der,
    formula:`RER = 70 × (${basisKg!=null?nf(basisKg):'kg'})^0,75${rer!=null?' = '+nf(rer)+' kcal':''} · DER = RER × ${nf(factor)}${der!=null?' = '+nf(der)+' kcal/Tag':''}`,
  };
}

function calcFoodNutrJs(d){
  const num=v=>(v===null||v===undefined||v==='')?null:(Number.isFinite(Number(String(v).replace(',','.')))?Number(String(v).replace(',','.')):null);
  const kc=num(d.kcal_per_100g),p=num(d.protein_pct),f=num(d.fat_pct),fb=num(d.fiber_pct),a=num(d.ash_pct),m=num(d.moisture_pct);
  const pg=num(d.pack_size_g),pr=num(d.price_eur);
  let nfe=null,dm=null,nfeDm=null,atw=null;
  if([p,f,fb,a,m].every(x=>x!==null)){
    nfe=Math.round(Math.max(0,100-p-f-fb-a-m)*100)/100;
    dm=Math.round(Math.max(0,100-m)*100)/100;
    if(dm>0)nfeDm=Math.round((nfe/dm)*1000)/10;
    atw=Math.round((p*3.5+f*8.5+nfe*3.5)*10)/10;
  }
  const effKcal=(kc!=null&&kc>0)?Math.round(kc*10)/10:((atw!=null&&atw>0)?atw:null);
  const kcalSrc=(kc!=null&&kc>0)?'label':((atw!=null&&atw>0)?'atwater':'none');
  const p100=(pr!=null&&pr>=0&&pg!=null&&pg>0)?Math.round((pr/pg)*100000)/1000:null;
  const pkg=(pr!=null&&pr>=0&&pg!=null&&pg>0)?Math.round((pr/pg)*100000)/100:null;
  return{nfe,dm,nfeDm,atw,effKcal,kcalSrc,p100,pkg};
}

/* Umrechnung der konfigurierten Stammdaten-Skala (1..NR) auf 1..5 Sterne */
const toStars5=avg=>{
  if(avg==null||!Number.isFinite(avg))return null;
  const n=NR();
  if(n<=1)return 5;
  return Math.round((1+((avg-1)/(n-1))*4)*10)/10;
};
const starStr=s5=>{
  if(s5==null)return '–';
  const full=Math.round(s5);
  return '★'.repeat(Math.max(0,Math.min(5,full)))+'☆'.repeat(Math.max(0,5-Math.max(0,Math.min(5,full))))+` ${nf(s5)}`;
};

const foodDetailById=fid=>(typeof FDET!=='undefined'&&FDET?FDET.find(x=>String(x.food_id)==String(fid)):null)||null;
const foodRecipesById=fid=>(typeof FREC!=='undefined'&&FREC?FREC.filter(x=>String(x.food_id)==String(fid)):[]);

function foodPetStats(fid){
  const feedings=(B||[]).filter(b=>String(b.fid)==String(fid));
  const byPet={};
  CATS.forEach(c=>{byPet[c.name]={sum:0,n:0,lastNote:'',lastTs:0,vomit12h:0}});
  feedings.forEach(b=>{
    Object.entries(b.cats||{}).forEach(([cn,sc])=>{
      const e=byPet[cn]=byPet[cn]||{sum:0,n:0,lastNote:'',lastTs:0,vomit12h:0};
      e.sum+=Number(sc)||0;e.n++;
      if(b.ts>=e.lastTs){e.lastTs=b.ts;if(b.note)e.lastNote=b.note}
    });
  });
  let totalVomit=0;
  (V||[]).filter(rel).forEach(v=>{
    const hits=lk(v).filter(b=>String(b.fid)==String(fid));
    if(hits.length){
      totalVomit++;
      if(byPet[v.cat])byPet[v.cat].vomit12h++;
    }
  });
  const pets={};
  let sumAll=0,nAll=0,minS5=6;
  Object.entries(byPet).forEach(([cn,e])=>{
    const avg=e.n?e.sum/e.n:null,s5=toStars5(avg);
    pets[cn]={n:e.n,avg:avg!=null?Math.round(avg*10)/10:null,stars5:s5,lastNote:e.lastNote,lastTs:e.lastTs,vomit12h:e.vomit12h};
    if(e.n){sumAll+=e.sum;nAll+=e.n;if(s5!=null&&s5<minS5)minS5=s5}
  });
  const overallAvg=nAll?Math.round((sumAll/nAll)*10)/10:null;
  return{pets,totalFeedings:feedings.length,overallAvg,overallStars5:toStars5(overallAvg),minStars5:minS5<=5?minS5:null,totalVomit};
}

/* ---------- Tier-Profil: Einklappbare Karte "Ernaehrung & Kalorienbedarf" ---------- */
function petNutritionCard(c){
  if(!ft('nutrition'))return '';
  const p=(PRF&&PRF[c.id])||{};
  const en=calcPetEnergyJs(c);
  const opts=c.sp==='dog'?ACT_OPTS_DOG:ACT_OPTS_CAT;
  const open=!!(S.pOpen&&S.pOpen['nutr_'+c.id]);
  const meta=en.der!=null?`${Math.round(en.der)} kcal/Tag`:'Gewicht fehlt';
  const bodyId='pet-nutr-'+c.id;
  const body=`<div class="grid2">
    ${field('Aktuelles Gewicht (aus Werte)',`<div class="fstatic"><b>${en.curKg!=null?nf(en.curKg)+' kg':'Noch nicht erfasst'}</b>${en.curKg==null?` <button type="button" class="chip sm" data-a="ptab" data-v="val">Zu Werte</button>`:''}</div>`)}
    ${field('Zielgewicht in kg (optional)',`<input type="number" step="0.05" min="0.2" max="150" inputmode="decimal" data-e="pf" data-i="${c.id}" data-f="target_weight_kg" value="${p.target_weight_kg!=null?esc(p.target_weight_kg):''}" placeholder="z. B. 4.2">`)}
  </div>
  ${field('Aktivitäts- & Lebensphasenfaktor',`<select data-e="pf" data-i="${c.id}" data-f="activity_level">${opts.map(([k,l])=>`<option value="${k}" ${(p.activity_level||'')==k?'selected':''}>${esc(l)}</option>`).join('')}</select>`)}
  ${en.der!=null?`<div class="kpis" style="margin-top:8px">
    <div class="card"><b>${Math.round(en.rer)} kcal</b><span class="muted">RER (Ruhebedarf)</span></div>
    <div class="card"><b>${Math.round(en.der)} kcal</b><span class="muted">DER (Tagesbedarf)</span></div>
    <div class="card"><b>${Math.round(en.der)} g</b><span class="muted">bei 100 kcal/100g</span></div>
  </div>
  <div class="infobox an-formula">${esc(en.formula)}<br><small>Basis: ${en.basisSource==='target'?'Zielgewicht':'aktuelles Gewicht'} (${nf(en.basisKg)} kg) · Standardformel nach NRC (2006) / WSAVA / FEDIAF. Richtwert – ersetzt keine tierärztliche Ernährungsberatung.</small></div>`
  :`<p class="muted fine">Trage unter <b>Werte</b> ein Gewicht (kg) oder oben ein Zielgewicht ein, um den täglichen Kalorienbedarf (RER/DER) zu berechnen.</p>`}`;
  return`<section class="card an-card${open?' is-open':''}">
    <div class="row between nowrap an-head">
      <button type="button" class="row nowrap grow an-coll-tog" data-a="pcoll" data-k="nutr_${c.id}" aria-expanded="${open?'true':'false'}" aria-controls="${bodyId}">
        <span class="ib sm">${ico(open?'back':'chev',15)}</span>
        <span class="an-coll-title"><h2>Ernährung &amp; Kalorienbedarf</h2><span class="an-coll-meta">${esc(meta)}</span></span>
      </button>
      ${typeof anInfoBtn=='function'?anInfoBtn('pet_nutrition','Ernährung & Kalorienbedarf'):''}
    </div>
    ${open?`<div class="an-coll-body" id="${bodyId}">${body}</div>`:''}
  </section>`;
}
A.pcoll=d=>{S.pOpen=S.pOpen||{};S.pOpen[d.k]=!S.pOpen[d.k]};

/* ---------- Katalog-Detail-Sheet (Barcode, Konsistenz, NFE, kcal, Preis, Rezeptur-Historie) ---------- */
A.fdet=d=>{
  const fid=ID(d.id);
  const det=foodDetailById(fid)||{food_id:fid,name:d.n||'',manufacturer_name:d.m||'',barcode:'',consistency:'',pack_size_g:'',kcal_per_100g:'',protein_pct:'',fat_pct:'',fiber_pct:'',ash_pct:'',moisture_pct:'',price_eur:''};
  S.sh={
    t:'fdet',fid,name:det.name||d.n||'',man:det.manufacturer_name||d.m||'',
    barcode:det.barcode||'',consistency:det.consistency||'',
    pack_size_g:det.pack_size_g??'',kcal_per_100g:det.kcal_per_100g??'',
    protein_pct:det.protein_pct??'',fat_pct:det.fat_pct??'',fiber_pct:det.fiber_pct??'',
    ash_pct:det.ash_pct??'',moisture_pct:det.moisture_pct??'',price_eur:det.price_eur??'',
    rdate:nowIso().slice(0,10),rnote:'',saving:false,
  };
};

SH.fdet=s=>{
  const c=calcFoodNutrJs(s);
  const recs=foodRecipesById(s.fid);
  const petGrams=c.effKcal?CATS.map(pet=>{
    const en=calcPetEnergyJs(pet);
    if(!en.der)return `<div class="kvr"><span>${esc(pet.name)}</span><span class="muted">Gewicht fehlt</span></div>`;
    const g=Math.round((en.der/c.effKcal)*100);
    const mon=c.p100!=null?` · ca. ${nf(Math.round((g*30/100)*c.p100*100)/100)} €/Mon.`:'';
    return `<div class="kvr"><span>${esc(pet.name)} <small class="muted" style="display:inline">(${Math.round(en.der)} kcal)</small></span><b>${g} g/Tag${mon}</b></div>`;
  }).join(''):'';
  const body=`<p class="muted" style="margin-top:0"><b>${esc(s.name)}</b> · ${esc(s.man)}</p>
    <div class="grid2">
      ${field('Barcode / EAN',`<div class="inl" style="margin:0"><input type="text" inputmode="numeric" data-b="sh.barcode" value="${esc(s.barcode)}" placeholder="z. B. 4017721831234">${ft('scanner')?`<button type="button" class="ib" data-a="m_scan" data-for="${s.fid}" aria-label="Scannen">${ico('barcode',18)}</button>`:''}</div>`)}
      ${field('Konsistenz',sel('sh.consistency',CONS_OPTS))}
      ${field('Packungsgröße (g)',`<input type="number" step="1" min="1" inputmode="decimal" data-b="sh.pack_size_g" value="${esc(s.pack_size_g)}" placeholder="z. B. 200">`)}
      ${ft('recipes_price')?field('Kaufpreis (€ pro Packung)',`<input type="number" step="0.01" min="0" inputmode="decimal" data-b="sh.price_eur" value="${esc(s.price_eur)}" placeholder="z. B. 1.79">`):''}
    </div>
    ${c.p100!=null?`<div class="infobox"><b>Preis-Rechner:</b> ${nf(c.p100)} €/100 g · <b>${nf(c.pkg)} €/kg</b></div>`:''}
    ${ft('nutrition')?`<div class="sect"><div class="row between nowrap"><div class="lbl">Nährwerte &amp; NFE-Rechner (optional)</div>${typeof anInfoBtn=='function'?anInfoBtn('food_nfe','NFE- & Kalorienrechner'):''}</div>
      ${field('Energiedichte laut Etikett (kcal/100g)',`<input type="number" step="0.1" min="1" inputmode="decimal" data-b="sh.kcal_per_100g" value="${esc(s.kcal_per_100g)}" placeholder="leer = Berechnung aus Bestandteilen">`)}
      <div class="grid2">
        ${field('Rohprotein (%)',`<input type="number" step="0.1" min="0" max="100" inputmode="decimal" data-b="sh.protein_pct" value="${esc(s.protein_pct)}" placeholder="z. B. 10.6">`)}
        ${field('Rohfett (%)',`<input type="number" step="0.1" min="0" max="100" inputmode="decimal" data-b="sh.fat_pct" value="${esc(s.fat_pct)}" placeholder="z. B. 6.5">`)}
        ${field('Rohfaser (%)',`<input type="number" step="0.1" min="0" max="100" inputmode="decimal" data-b="sh.fiber_pct" value="${esc(s.fiber_pct)}" placeholder="z. B. 0.4">`)}
        ${field('Rohasche (%)',`<input type="number" step="0.1" min="0" max="100" inputmode="decimal" data-b="sh.ash_pct" value="${esc(s.ash_pct)}" placeholder="z. B. 2.2">`)}
        ${field('Feuchtigkeit (%)',`<input type="number" step="0.1" min="0" max="100" inputmode="decimal" data-b="sh.moisture_pct" value="${esc(s.moisture_pct)}" placeholder="z. B. 79">`)}
      </div>
      ${c.nfe!=null||c.effKcal!=null?`<div class="infobox an-formula">
        ${c.nfe!=null?`<div><b>NFE (OS):</b> ${nf(c.nfe)} % · <b>NFE i. Tr.:</b> ${c.nfeDm!=null?nf(c.nfeDm)+' %':'–'} ${c.nfeDm!=null&&c.nfeDm<=10?pill('≤ 10 % Diabetiker-geeignet','good'):''}</div>`:''}
        ${c.effKcal!=null?`<div><b>Energie:</b> ${nf(c.effKcal)} kcal/100 g <small style="display:inline" class="muted">(${c.kcalSrc==='label'?'Etikett':'Mod. Atwater: P×3,5 + F×8,5 + NFE×3,5'})</small></div>`:''}
        ${petGrams?`<div style="margin-top:6px;border-top:1px solid var(--line);padding-top:6px">${petGrams}</div>`:''}
      </div>`:''}
    </div>`:''}
    ${ft('recipes_price')?`<div class="sect"><div class="lbl">Rezeptur-Historie</div>
      ${recs.length?`<div class="rows">${recs.map(r=>`<div class="li"><span class="grow"><b>${dFmt(r.changed_date)}</b><small class="muted">${esc(r.note)}</small></span><button type="button" class="ib dng" data-a="recdel" data-id="${r.id}" aria-label="Löschen">${ico('trash',15)}</button></div>`).join('')}</div>`:'<p class="muted fine" style="margin-top:0">Noch keine Rezeptur-Änderung markiert.</p>'}
      <div class="grid2 mt-s">${field('Datum',`<input type="date" data-b="sh.rdate" value="${esc(s.rdate)}">`)}${field('Hinweis',`<input type="text" data-b="sh.rnote" value="${esc(s.rnote)}" placeholder="z. B. Neue Rezeptur ab 2027">`)}</div>
      <button type="button" class="btn sm ghost" data-a="recadd">${ico('plus',15)} Rezeptur-Änderung eintragen</button>
    </div>`:''}`;
  return['Futterdetails & Rechner',body,`<button class="btn primary block" data-a="fdetsave" ${s.saving?'disabled':''}>${ico('check',18)} Details speichern</button>`];
};

A.fdetsave=T(async()=>{
  const s=S.sh;if(!s||s.t!='fdet')return;
  const optN=v=>(v===''||v===null||v===undefined)?null:Number(String(v).replace(',','.'));
  s.saving=true;render();
  try{
    await API('PUT','/api/foods/'+s.fid+'/details',{
      barcode:s.barcode||'',consistency:s.consistency||'',
      pack_size_g:optN(s.pack_size_g),kcal_per_100g:optN(s.kcal_per_100g),
      protein_pct:optN(s.protein_pct),fat_pct:optN(s.fat_pct),fiber_pct:optN(s.fiber_pct),
      ash_pct:optN(s.ash_pct),moisture_pct:optN(s.moisture_pct),price_eur:optN(s.price_eur),
    });
    S.sh=null;
    return()=>toast('Futterdetails gespeichert');
  }finally{if(S.sh===s)s.saving=false}
});
A.recadd=T(async()=>{
  const s=S.sh;if(!s||s.t!='fdet')return;
  if(!(s.rnote||'').trim()){toast('Bitte eine Beschreibung eingeben');return}
  await API('POST','/api/foods/'+s.fid+'/recipes',{changed_date:s.rdate||nowIso().slice(0,10),note:s.rnote.trim()});
  s.rnote='';
  return()=>toast('Rezeptur-Hinweis gespeichert');
});
A.recdel=T(async d=>{await API('DELETE','/api/foods/recipes/'+d.id);return()=>toast('Gelöscht')});

/* ---------- Barcode-Scanner (Experimentell, Kamera + Offline-Suche + Opt-in Open Pet Food Facts) ---------- */
let SCAN_STREAM=null,SCAN_RAF=null;
function stopBarcodeCam(){
  if(SCAN_RAF){cancelAnimationFrame(SCAN_RAF);SCAN_RAF=null}
  if(SCAN_STREAM){try{SCAN_STREAM.getTracks().forEach(t=>t.stop())}catch(_){}SCAN_STREAM=null}
}

A.m_scan=d=>{
  stopBarcodeCam();
  S.sh={
    t:'scan',forFid:d&&d.for?ID(d.for):null,forFeed:!!(d&&d.feed),
    ean:'',camOn:false,camErr:'',offRes:null,offBusy:false,
    qMan:'',qName:'',qCons:'',qPack:'',qKcal:'',qPrice:'',qKind:'food',
  };
};

async function startBarcodeCam(){
  const s=S.sh;if(!s||s.t!='scan')return;
  stopBarcodeCam();
  s.camErr='';
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){
    s.camErr='Kamera-API nicht verfügbar (HTTPS oder App-Berechtigung nötig). Bitte EAN manuell eingeben.';
    render();return;
  }
  try{
    SCAN_STREAM=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}});
    s.camOn=true;render();
    const vid=document.getElementById('scan-vid');
    if(!vid)return;
    vid.srcObject=SCAN_STREAM;
    await vid.play().catch(()=>{});
    const det=('BarcodeDetector' in window)?new window.BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e']}):null;
    if(!det){
      s.camErr='Dieser Browser unterstützt keine native Barcode-Erkennung. Bitte EAN direkt unten eingeben.';
      render();return;
    }
    const tick=async()=>{
      if(!S.sh||S.sh.t!='scan'||!SCAN_STREAM)return;
      try{
        if(vid.readyState>=2){
          const hits=await det.detect(vid);
          if(hits&&hits.length&&hits[0].rawValue){
            const code=String(hits[0].rawValue).trim();
            stopBarcodeCam();
            S.sh.camOn=false;S.sh.ean=code;S.sh.offRes=null;
            if(typeof haptic=='function')haptic('action');
            if(S.sh.forFid){
              await API('PUT','/api/foods/'+S.sh.forFid+'/details',{barcode:code});
              await load(BACKEND.bundled&&QN);
              A.fdet({id:S.sh.forFid});
              toast('Barcode übernommen: '+code);
            }
            render();return;
          }
        }
      }catch(_){}
      SCAN_RAF=requestAnimationFrame(tick);
    };
    SCAN_RAF=requestAnimationFrame(tick);
  }catch(e){
    s.camOn=false;s.camErr='Kamera konnte nicht gestartet werden: '+(e&&e.message||'Berechtigung fehlt');
    render();
  }
}

A.scancam=()=>{if(S.sh&&S.sh.t=='scan'){if(S.sh.camOn){stopBarcodeCam();S.sh.camOn=false}else startBarcodeCam()}};
A.scanapply=T(async()=>{
  const s=S.sh;if(!s||s.t!='scan'||!s.forFid||!s.ean.trim())return;
  stopBarcodeCam();
  await API('PUT','/api/foods/'+s.forFid+'/details',{barcode:s.ean.trim()});
  const fid=s.forFid;S.sh=null;
  return()=>{A.fdet({id:fid});toast('Barcode gespeichert')};
});
A.scanoff=async()=>{
  const s=S.sh;if(!s||s.t!='scan')return;
  const code=(s.ean||'').replace(/\D+/g,'');
  if(!/^\d{8,14}$/.test(code)){toast('Bitte gültige 8- bis 14-stellige EAN eingeben');return false}
  s.offBusy=true;s.offRes=null;render();
  try{
    let res;
    if(BACKEND.local){
      const r=await fetch('https://world.openpetfoodfacts.org/api/v2/product/'+encodeURIComponent(code)+'.json');
      const j=await r.json();
      if(j&&j.status===1&&j.product){
        const p=j.product,nutr=p.nutriments||{};
        const mG=/(\d+(?:[.,]\d+)?)\s*(kg|g)\b/i.exec(String(p.quantity||''));
        const pg=mG?(parseFloat(mG[1].replace(',','.'))*(mG[2].toLowerCase()==='kg'?1000:1)):null;
        res={found:true,barcode:code,manufacturer:String(p.brands||'').split(',')[0].trim(),name:String(p.product_name_de||p.product_name||'').trim(),pack_size_g:pg,kcal_per_100g:nutr['energy-kcal_100g']||null};
      }else res={found:false,barcode:code};
    }else{
      res=await API('GET','/api/nutrition/openpetfoodfacts/'+encodeURIComponent(code));
    }
    s.offRes=res;
    if(res&&res.found){
      if(res.manufacturer&&!s.qMan)s.qMan=res.manufacturer;
      if(res.name&&!s.qName)s.qName=res.name;
      if(res.pack_size_g&&!s.qPack)s.qPack=String(res.pack_size_g);
      if(res.kcal_per_100g&&!s.qKcal)s.qKcal=String(res.kcal_per_100g);
    }
  }catch(e){s.offRes={found:false,error:true}}
  s.offBusy=false;render();return false;
};
A.scancreate=T(async()=>{
  const s=S.sh;if(!s||s.t!='scan')return;
  const mn=(s.qMan||'').trim(),fn=(s.qName||'').trim(),code=(s.ean||'').trim(),kind=s.qKind||'food';
  if(!mn||!fn){toast('Bitte Hersteller und Sorte eingeben');return}
  let man=(CAT[kind]||[]).find(m=>m.name.toLowerCase()==mn.toLowerCase());
  let mid=man?man.id:(await API('POST','/api/catalog/manufacturers',{name:mn,kind})).id;
  const fr=await API('POST','/api/foods',{manufacturer_id:mid,name:fn});
  const optN=v=>(v===''||v===null||v===undefined)?null:Number(String(v).replace(',','.'));
  await API('PUT','/api/foods/'+fr.id+'/details',{
    barcode:code,consistency:s.qCons||'',pack_size_g:optN(s.qPack),kcal_per_100g:optN(s.qKcal),price_eur:optN(s.qPrice),
  });
  stopBarcodeCam();S.sh=null;
  return()=>toast('Sorte angelegt & Barcode verknüpft');
});
A.scanfeed=d=>{
  stopBarcodeCam();
  const det=foodDetailById(ID(d.id));
  if(!det)return;
  const sh=feedInit(det.kind=='snack'?'snack':'food');
  sh.man=det.manufacturer_id;sh.food=det.food_id;
  S.sh=sh;
};

SH.scan=s=>{
  const code=(s.ean||'').replace(/\s+/g,'');
  const matches=code?(typeof FDET!=='undefined'?FDET:[]).filter(x=>x.barcode&&x.barcode.toLowerCase()===code.toLowerCase()):[];
  const expBanner=`<div class="warnbox is-notice" style="margin:0 0 10px"><b>Experimentell:</b> Kamera-Barcode-Scan (EAN-13/EAN-8). Lokale Katalog-Treffer erscheinen sofort offline; bei Bedarf kannst du unbekannte EANs per Button online bei Open Pet Food Facts nachschlagen.</div>`;
  const camBox=`<div class="scan-box">${s.camOn?`<video id="scan-vid" playsinline muted class="scan-vid"></video><div class="scan-guide"></div>`:''}
    <div class="row nowrap" style="margin-top:${s.camOn?8:0}px">
      <button type="button" class="btn ${s.camOn?'ghost':'primary'} grow" data-a="scancam">${ico('camera',18)} ${s.camOn?'Kamera stoppen':'Kamera-Scanner starten'}</button>
    </div>
    ${s.camErr?`<p class="muted fine">${esc(s.camErr)}</p>`:''}
  </div>`;
  const eanInput=field('EAN / Barcode (oder manuell eingeben)',`<div class="inl" style="margin:0"><input type="text" inputmode="numeric" data-b="sh.ean" data-r value="${esc(s.ean)}" placeholder="z. B. 4017721831234">${s.forFid&&code?`<button type="button" class="btn sm primary" data-a="scanapply">Übernehmen</button>`:''}</div>`);

  let resultHtml='';
  if(code&&!s.forFid){
    if(matches.length){
      resultHtml=matches.map(m=>{
        const st=foodPetStats(m.food_id),c=calcFoodNutrJs(m),recs=foodRecipesById(m.food_id);
        const petLines=CATS.map(pet=>{
          const ps=st.pets[pet.name]||{n:0};
          const en=calcPetEnergyJs(pet);
          const gDay=(c.effKcal&&en.der)?` · ${Math.round((en.der/c.effKcal)*100)} g/Tag`:'';
          return`<div class="li">${av(pet)}<span class="grow"><b>${esc(pet.name)}</b><small class="muted">${ps.n?`${starStr(ps.stars5)} (${nf(ps.avg)}/${NR()} · ${ps.n}×)`:'Noch nicht probiert'}${gDay}${ps.lastNote?' · „'+esc(ps.lastNote)+'“':''}</small></span>${ps.vomit12h?pill(ps.vomit12h+'× Spucken','bad'):''}</div>`;
        }).join('');
        return`<section class="card flat" style="margin-top:10px">
          <div class="row between nowrap"><div><b>${esc(m.name)}</b><small class="muted">${esc(m.manufacturer_name)}${m.consistency?' · '+CONS_LBL[m.consistency]:''}${m.pack_size_g?' · '+nf(m.pack_size_g)+' g':''}</small></div>${st.overallStars5!=null?pill('★ '+nf(st.overallStars5),st.overallStars5>=4?'good':st.overallStars5>=3?'ok':'bad'):''}</div>
          <div class="chips mt-s">
            ${c.effKcal?pill(nf(c.effKcal)+' kcal/100g','neutral'):''}
            ${c.nfeDm!=null?pill('NFE i.Tr. '+nf(c.nfeDm)+' %',c.nfeDm<=10?'good':'neutral'):''}
            ${c.p100!=null?pill(nf(c.p100)+' €/100g','neutral'):''}
            ${recs.length?pill('Rezeptur '+dFmt(recs[0].changed_date),'ok'):''}
          </div>
          ${recs.length?`<div class="warnbox is-notice">${esc(recs[0].note)}</div>`:''}
          <div class="rows mt-s">${petLines}</div>
          <div class="row mt-s">
            <button type="button" class="btn sm primary" data-a="scanfeed" data-id="${m.food_id}">${ico('bowl',15)} Füttern</button>
            <button type="button" class="btn sm ghost" data-a="fdet" data-id="${m.food_id}">${ico('edit',15)} Details &amp; Rechner</button>
          </div>
        </section>`;
      }).join('');
    }else{
      resultHtml=`<section class="card flat" style="margin-top:10px">
        <b>Barcode ${esc(code)} noch nicht im lokalen Katalog</b>
        <p class="muted fine" style="margin-top:4px">Du kannst das Produkt optional online nachschlagen oder direkt unten neu anlegen.</p>
        <button type="button" class="btn sm ghost mt-s" data-a="scanoff" ${s.offBusy?'disabled':''}>${ico('globe',15)} ${s.offBusy?'Suche läuft …':'Online nachschlagen (Open Pet Food Facts)'}</button>
        ${s.offRes?(s.offRes.found?`<div class="infobox">Treffer bei Open Pet Food Facts – Felder wurden vorausgefüllt.</div>`:`<p class="muted fine">${s.offRes.error?'Abruf fehlgeschlagen (offline?).':'Kein Eintrag bei Open Pet Food Facts gefunden.'}</p>`):''}
        <div class="grid2 mt-s">
          ${field('Hersteller',inp('sh.qMan',{ph:'z. B. Mjamjam'}))}
          ${field('Sorte',inp('sh.qName',{ph:'z. B. Saftiges Huhn'}))}
          ${field('Art',sel('sh.qKind',[['food','Futter'],['snack','Snack']]))}
          ${field('Konsistenz',sel('sh.qCons',CONS_OPTS))}
          ${field('Packungsgröße (g)',`<input type="number" step="1" data-b="sh.qPack" value="${esc(s.qPack)}" placeholder="200">`)}
          ${field('kcal/100g (optional)',`<input type="number" step="0.1" data-b="sh.qKcal" value="${esc(s.qKcal)}" placeholder="95">`)}
          ${field('Preis € (optional)',`<input type="number" step="0.01" data-b="sh.qPrice" value="${esc(s.qPrice)}" placeholder="1.79">`)}
        </div>
        <button type="button" class="btn primary block mt-s" data-a="scancreate">${ico('plus',16)} Sorte anlegen &amp; Barcode speichern</button>
      </section>`;
    }
  }
  return['Barcode-Scanner (Experimentell)',expBanner+camBox+eanInput+resultHtml,''];
};

/* ---------- Supermarkt Einkaufs-Finder (100 % offline, 5-Sterne-Umrechnung aus Stammdaten-Skala) ---------- */
function vShoppingFinder(){
  const fl=S.sfFl||(S.sfFl={pets:null,minStar:4,noVomit:true,maxNfe:false,cons:'',sort:'stars',q:''});
  const actNames=CATS.map(c=>c.name);
  const picked=Array.isArray(fl.pets)?fl.pets.filter(n=>actNames.includes(n)):actNames;
  const allFoods=(typeof FDET!=='undefined'&&FDET?FDET:[]).filter(f=>f.kind=='food'||f.kind=='snack');
  const q=(fl.q||'').trim().toLowerCase();

  const rows=allFoods.map(f=>{
    const st=foodPetStats(f.food_id),c=calcFoodNutrJs(f),recs=foodRecipesById(f.food_id);
    const petScores=picked.map(cn=>st.pets[cn]||{n:0,stars5:null});
    const allRated=picked.length>0&&petScores.every(p=>p.n>0&&p.stars5!=null);
    const minPetStar=allRated?Math.min(...petScores.map(p=>p.stars5)):null;
    const avgPetStar=allRated?(petScores.reduce((a,p)=>a+p.stars5,0)/petScores.length):st.overallStars5;
    return{f,st,c,recs,allRated,minPetStar,avgPetStar};
  }).filter(x=>{
    if(q&&!(x.f.name+' '+x.f.manufacturer_name+' '+x.f.barcode).toLowerCase().includes(q))return false;
    if(fl.cons&&x.f.consistency!==fl.cons)return false;
    if(fl.noVomit&&x.st.totalVomit>0)return false;
    if(fl.maxNfe&&(x.c.nfeDm==null||x.c.nfeDm>10))return false;
    if(fl.minStar>0){
      if(picked.length){if(!x.allRated||x.minPetStar<fl.minStar)return false}
      else if(x.avgPetStar==null||x.avgPetStar<fl.minStar)return false;
    }
    return true;
  }).sort((a,b)=>{
    if(fl.sort==='price')return (a.c.p100??1e9)-(b.c.p100??1e9);
    if(fl.sort==='nfe')return (a.c.nfeDm??1e9)-(b.c.nfeDm??1e9);
    return (b.minPetStar??b.avgPetStar??-1)-(a.minPetStar??a.avgPetStar??-1);
  });

  let o=`<div class="warnbox is-notice" style="margin:0 0 12px"><b>Experimentell:</b> Supermarkt-Einkaufs-Finder &amp; Barcode-Check arbeiten 100 % offline aus deinen Bewertungen (umgerechnet von deiner ${NR()}-Stufen-Skala auf 1–5 ★).</div>`;
  if(ft('scanner'))o+=`<button type="button" class="btn primary block" style="margin-bottom:12px" data-a="m_scan">${ico('barcode',18)} Barcode scannen (Experimentell)</button>`;
  o+=cardH('Filter','shopping_finder',`
    <input type="text" data-b="sfFl.q" data-r value="${esc(fl.q||'')}" placeholder="Hersteller, Sorte oder EAN suchen …" style="margin-bottom:8px">
    ${CATS.length?`<div class="lbl">Muss bei diesen Tieren ankommen</div><div class="chips">${CATS.map(c=>achip(c.name,picked.includes(c.name),'sfpet',c.name)).join('')}</div>`:''}
    <div class="lbl mt-s">Mindestbewertung (umgerechnet aus ${NR()}-Stufen-Skala)</div>
    <div class="chips">${[[0,'Alle'],[3,'≥ 3 ★'],[4,'≥ 4 ★'],[4.8,'5 ★']].map(([v,l])=>chip('sfstar',v,fl.minStar==v,l)).join('')}</div>
    <div class="chips mt-s">
      ${chip('sfnovom','1',fl.noVomit,'Spuck-frei (12 h)')}
      ${chip('sfnfe','1',fl.maxNfe,'NFE ≤ 10 % (Diabetiker)')}
    </div>
    <div class="grid2 mt-s">
      ${field('Konsistenz',`<select data-e="sfcons">${CONS_OPTS.map(([v,l])=>`<option value="${v}" ${fl.cons===v?'selected':''}>${v?l:'Alle Konsistenzen'}</option>`).join('')}</select>`)}
      ${field('Sortieren nach',`<select data-e="sfsort"><option value="stars" ${fl.sort=='stars'?'selected':''}>Beste Akzeptanz</option><option value="price" ${fl.sort=='price'?'selected':''}>Günstigster €/100g</option><option value="nfe" ${fl.sort=='nfe'?'selected':''}>Niedrigster NFE</option></select>`)}
    </div>`);

  if(!rows.length){
    o+=card('',empty('cart','Keine passenden Sorten','Passe die Filter an (z. B. Mindestbewertung senken) oder bewerte weitere Sorten im Alltag.'));
  }else{
    o+=rows.map(({f,st,c,recs})=>{
      const petBadges=CATS.map(pet=>{
        const ps=st.pets[pet.name];
        const sTxt=ps&&ps.stars5!=null?`★ ${nf(ps.stars5)}`:'–';
        return pill(`${pet.name}: ${sTxt}`,ps&&ps.stars5>=4?'good':ps&&ps.stars5>=3?'ok':'neutral');
      }).join(' ');
      return`<section class="card item">
        <div class="row between top nowrap">
          <div class="grow"><b>${esc(f.name)}</b><small class="muted">${esc(f.manufacturer_name)}${f.consistency?' · '+CONS_LBL[f.consistency]:''}${f.pack_size_g?' · '+nf(f.pack_size_g)+' g':''}</small></div>
          <div class="row nowrap" style="gap:4px">
            <button type="button" class="ib" data-a="fdet" data-id="${f.food_id}" aria-label="Details">${ico('edit',16)}</button>
            <button type="button" class="btn sm ghost" data-a="scanfeed" data-id="${f.food_id}">${ico('bowl',14)}</button>
          </div>
        </div>
        <div class="chips">${petBadges}${c.p100!=null?pill(nf(c.p100)+' €/100g','neutral'):''}${c.nfeDm!=null?pill('NFE '+nf(c.nfeDm)+' %',c.nfeDm<=10?'good':'neutral'):''}${st.totalVomit?pill(st.totalVomit+'× Spucken','bad'):''}${recs.length?pill('Rezeptur '+dFmt(recs[0].changed_date),'ok'):''}</div>
      </section>`;
    }).join('');
  }
  return o;
}

A.sfpet=d=>{
  const fl=S.sfFl||(S.sfFl={pets:null,minStar:4,noVomit:true,maxNfe:false,cons:'',sort:'stars',q:''});
  const all=CATS.map(c=>c.name);
  const cur=Array.isArray(fl.pets)?[...fl.pets]:[...all];
  const idx=cur.indexOf(d.v);
  if(idx>=0)cur.splice(idx,1);else cur.push(d.v);
  fl.pets=cur;
};
A.sfstar=d=>{S.sfFl=S.sfFl||{};S.sfFl.minStar=Number(d.v)||0};
A.sfnovom=()=>{S.sfFl=S.sfFl||{};S.sfFl.noVomit=!S.sfFl.noVomit};
A.sfnfe=()=>{S.sfFl=S.sfFl||{};S.sfFl.maxNfe=!S.sfFl.maxNfe};
if(typeof E!=='undefined'){
  E.sfcons=t=>{S.sfFl=S.sfFl||{};S.sfFl.cons=t.value};
  E.sfsort=t=>{S.sfFl=S.sfFl||{};S.sfFl.sort=t.value};
}
