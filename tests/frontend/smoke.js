const {JSDOM,VirtualConsole}=require('jsdom');
const mapSignal=o=>{const {signal,...rest}=o||{};if(signal){const ac=new AbortController();signal.addEventListener('abort',()=>ac.abort());rest.signal=ac.signal}return rest};
const BASE='http://127.0.0.1:8123';
let cookie='';
const api=async(m,u,b)=>{const r=await fetch(BASE+u,{method:m,headers:{'Content-Type':'application/json',Cookie:cookie},body:b?JSON.stringify(b):undefined});
  const sc=r.headers.get('set-cookie');if(sc)cookie=sc.split(';')[0];return r.json()};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let fails=0;const ok=(c,m)=>{console.log((c?'  OK  ':' FEHL ')+m);if(!c)fails++};
(async()=>{
  await api('POST','/api/setup-admin',{username:'admin',password:'geheim1234'});
  if(!cookie)await api('POST','/api/login',{username:'admin',password:'geheim1234'});
  await api('POST','/api/animals',{name:'Mia',species:'cat',birthday:'2020-05-01'});
  await api('POST','/api/animals',{name:'Rex',species:'dog'});
  const cat=await api('GET','/api/catalog?kind=food');
  await api('PUT','/api/features',{features:{},setup_done:true});
  const errors=[];
  const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push('jsdomError: '+(e.detail&&e.detail.message||e.message)));vc.on('error',e=>errors.push('console.error: '+e));
  const dom=await JSDOM.fromURL(BASE+'/',{runScripts:'dangerously',resources:'usable',pretendToBeVisual:true,virtualConsole:vc,
    beforeParse(w){
      w.__rm=false;
      w.matchMedia=q=>({matches:q.includes('prefers-reduced-motion')?!!w.__rm:false,media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
      w.__scrollY=0;w.__scrollLog=[];
      Object.defineProperty(w,'scrollY',{get:()=>w.__scrollY,set:v=>{w.__scrollY=v},configurable:true});
      w.scrollTo=(x,y)=>{w.__scrollY=y||0;w.__scrollLog.push(y||0)};
      Object.defineProperty(w.navigator,'language',{value:'de-DE'});
      w.fetch=(u,o={})=>fetch(new URL(u,BASE).href,{...mapSignal(o),headers:{...(o.headers||{}),Cookie:cookie}});
      w.HTMLElement.prototype.scrollIntoView=()=>{};
      w.window.addEventListener('error',e=>errors.push('window error: '+e.message+' @'+(e.filename||'').split('/').pop()+':'+e.lineno));
    }});
  const w=dom.window,$=s=>w.document.querySelector(s),ev=s=>w.eval(s);
  await wait(1500);
  ok(ev('typeof BACKEND')=='object' && ev('typeof ID')=='function','BACKEND und ID sind definiert');
  ok(ev('CATS.length')==2,'Daten geladen: '+ev('CATS.map(c=>c.name).join(", ")'));
  ok($('#app').innerHTML.includes('Mia'),'Startseite zeigt die Tiere');
  // Tab-Wechsel per Klick
  for(const [v,txt] of [['pets','Meine Tiere'],['more','Katalog'],['today','Heute bisher']]){
    $(`#nav [data-v="${v}"]`).click();await wait(100);
    ok($('#app').innerHTML.includes(txt),`Tab ${v}`);
  }
  // Tierakte öffnen, ID-Umwandlung
  $('#nav [data-v="pets"]').click();await wait(50);
  $('#app [data-a="openpet"]').click();await wait(100);
  ok(ev('typeof S.pet')=='number','Tier-ID bleibt eine Zahl (ID())');
  ok($('#app').innerHTML.includes('Stammdaten'),'Tierakte offen');
  // Zurück-Navigation: History-Eintrag vorhanden, Zurück schließt die Tierakte
  ok(ev('EXTRA')===true,'Verlaufseintrag für die Tierakte angelegt');
  w.history.back();await wait(150);
  ok(ev('S.pet')===null,'Zurück schließt die Tierakte');
  ok(ev('EXTRA')===false&&ev('atRoot()')===true || ev('S.tab')=='pets','Zustand nach Zurück konsistent (Tab '+ev('S.tab')+')');
  w.history.back();await wait(150);
  ok(ev('S.tab')=='today','Zurück führt zu Heute');
  // Aktionen-Menü (2x2-Grid + Nebenaktionen) und Füttern über die Oberfläche
  $('[data-a="addmenu"]').click();await wait(100);
  ok(ev('S.sh&&S.sh.t')=='menu','Aktionen-Menü offen');
  ok(!!$('#sheet .tiles-grid .tile[data-a="m_feed"]')&&!$('#sheet [data-a="m_stoolquick"]')&&!$('#sheet [data-a="m_pinfo"]'),'Aktionen-Menü nutzt 2x2-Hauptgrid ohne doppeltes 1-Tap-Kot/Tierinfo');
  w.history.back();await wait(150);
  ok(ev('S.sh')===null,'Zurück schließt das Menü');
  ok($('#nav [data-v="hist"]').textContent.trim()==='Tagebuch','Tab 2 heißt "Tagebuch"');
  $('[data-a="addmenu"]').click();await wait(50);$('.tile[data-a="m_feed"]').click();await wait(100);
  const sh=ev('S.sh');ok(sh&&sh.t=='feed','Füttern-Blatt offen');
  // Hersteller anlegen, damit gefüttert werden kann
  const m=await api('POST','/api/catalog/manufacturers',{name:'Testfutter',kind:'food'});
  await api('POST','/api/foods',{manufacturer_id:m.id,name:'Huhn'});
  await ev('load()');
  w.eval('S.sh=feedInit("food");render()');await wait(100);
  ok($('#sheet').innerHTML.includes('Huhn'),'Futter im Blatt sichtbar');
  w.eval('A.fsave()');await wait(800);
  const feed=await api('GET','/api/feedings');
  ok(feed.length>=1,'Fütterung wurde über BACKEND gespeichert ('+feed.length+')');
  // Kein Flackern: Auswahl im Blatt darf weder die Ansicht noch das Blatt neu einblenden
  w.eval('S.sh=feedInit("food");render()');await wait(60);
  ok($('#sheet .panel').classList.contains('fresh'),'Blatt blendet beim Öffnen ein (fresh)');
  w.eval('render()');await wait(30);
  ok(!$('#sheet .panel').classList.contains('fresh'),'Blatt blendet bei Auswahl NICHT erneut ein');
  const chip=$('#sheet .chip.pet');chip.click();await wait(40);
  ok(!$('#sheet .panel').classList.contains('fresh')&&!$('#app').classList.contains('anim'),'Tier abwählen: weder Blatt noch Ansicht werden neu eingeblendet');
  w.eval('A.shclose();render()');await wait(30);
  w.eval('A.tab({v:"pets"});render()');await wait(30);
  ok($('#app').classList.contains('anim'),'Tabwechsel blendet die Ansicht ein');
  w.eval('render()');await wait(30);
  ok(!$('#app').classList.contains('anim'),'erneutes Zeichnen derselben Ansicht blendet nicht erneut ein');
  w.eval('A.tab({v:"today"});render()');await wait(30);
  // Synchronisation unter Daten & Backup
  w.eval('S.tab="more";S.more="";render()');await wait(30);
  ok(!!$('#app a[href="https://github.com/GrosserLacher/MeowMetrics"] svg')&&$('#app').textContent.includes('Version '),'Mehr (Browser): GitHub-Symbol und Server-Version sichtbar');
  ok(![...$('#app').querySelectorAll('.li.link b')].some(b=>b.textContent=='Synchronisation'),'Mehr: kein eigener Punkt Synchronisation mehr');
  w.eval('S.more="backup";render()');await wait(30);
  ok([...$('#app').querySelectorAll('h2')].some(h=>h.textContent.trim()=='Synchronisation'),'Daten & Backup enthält Synchronisation');
  w.eval('S.tab="today";S.more="";render()');await wait(30);
  // Anmeldeseite: Enter-Hinweise
  w.eval('showLogin(false)');
  ok($('#lu').getAttribute('enterkeyhint')=='next'&&$('#lp').getAttribute('enterkeyhint')=='go','Anmeldung: enterkeyhint gesetzt');
  // Android-Brücke: setBars wird aufgerufen
  let bars=null;w.MMNative={setBars:d=>{bars=d}};w.eval('applyTheme()');
  ok(bars===false,'applyTheme ruft MMNative.setBars(isDark) auf');
  // Behandlung: großer grüner Abschließen-Knopf auf Heute, Hinweis im Behandlungs-Eintrag
  const mia=ev('CATS.find(c=>c.name=="Mia").id');
  await api('POST','/api/health/treatments',{cat_id:mia,title:'Rauchtest',interval_hours:4});
  await ev('load()');w.eval('S.tab="today";S.more="";S.pet=null;S.sh=null;render()');await wait(50);
  const db=$('#app [data-a="trdone"]');
  ok(!!db&&db.classList.contains('big')&&db.classList.contains('block')&&db.classList.contains('good'),'Heute: großer grüner Knopf "Behandlung abschließen"');
  w.eval('S.tab="pets";S.pet='+mia+';S.pt="treat";render()');await wait(50);
  ok(!!$('#app [data-a="trdone"].big'),'Tier-Akte: derselbe große Knopf');
  w.eval('A.m_tlog({});render()');await wait(50);
  ok($('#sheet').textContent.includes('Behandlung beenden?')&&$('#sheet').textContent.includes('Behandlung abschließen'),'Behandlungs-Eintrag: Hinweis zum Beenden');
  w.eval('S.sh=null;S.tab="today";S.pet=null;render()');await wait(30);
  $('#app [data-a="trdone"]').click();await wait(50);
  ok(ev('S.dlg&&S.dlg.title')=='Behandlung abschließen?','Knopf fragt vor dem Abschließen nach');
  w.eval('A.dyes()');await wait(700);
  ok(ev('activeTR().length')===0&&!$('#app [data-a="trdone"]'),'nach Bestätigung: Behandlung archiviert, Knopf weg');
  // Screen Transitions, entkoppelte Sub-Nav, Scroll-Restore, Lightbox, Haptik & CSS-Leitplanken
  w.eval('S.tab="hist";S.hist="list";render()');
  ok($('#app').classList.contains('anim')&&!!$('#app .seg')&&!$('#app .subview').classList.contains('anim'),'Verlauf: Hauptwechsel animiert #app, keine Doppel-Animation auf .subview');
  w.eval('A.hsub({v:"stats"});render()');
  ok(!$('#app').classList.contains('anim')&&$('#app .subview').classList.contains('anim'),'Sub-Tab-Wechsel: .seg entkoppelt (kein #app.anim), nur .subview.anim');
  await wait(80);
  const svBefore=$('#app .subview');
  w.eval('render()');
  ok(!$('#app').classList.contains('anim')&&!$('#app .subview').classList.contains('anim')&&$('#app .subview')===svBefore,'gleicher Sub-Tab bei unverändertem HTML: kein Remount und keine Animation');
  // Scroll-Restore für Verlauf & Fotos, Reset bei Filterwechsel, Haupttabs starten oben
  w.eval('A.hsub({v:"list"});render()');await wait(20);
  w.__scrollY=420;
  w.eval('A.hsub({v:"gallery"});render()');await wait(20);
  ok(w.__scrollY===0,'Fotos startet beim ersten Öffnen bei 0');
  w.__scrollY=260;
  w.eval('A.tab({v:"today"});render()');await wait(20);
  ok(w.__scrollY===0,'Haupttab Heute startet bei 0');
  w.eval('A.tab({v:"hist"});render()');await wait(20);
  ok(w.__scrollY===260,'Rückkehr auf Fotos stellt Scroll-Position (260) wieder her');
  w.eval('A.hsub({v:"list"});render()');await wait(20);
  ok(w.__scrollY===420,'Rückkehr auf Verlauf stellt Scroll-Position (420) wieder her');
  w.eval('A.hfk({v:"f"});render()');await wait(20);
  ok(w.__scrollY===0&&ev('SCROLL_POS["hist:list"]')===0,'Filterwechsel in Verlauf setzt Scroll-Position auf 0 zurück');
  w.eval('A.hsub({v:"gallery"});render()');await wait(20);
  ok(w.__scrollY===260,'Fotos behält Scroll-Position bis Filterwechsel');
  w.eval('A.galt({v:"vomit"});render()');await wait(20);
  ok(w.__scrollY===0&&ev('SCROLL_POS["hist:gallery"]')===0,'Filterwechsel in Fotos setzt Scroll-Position auf 0 zurück');
  w.eval('A.tab({v:"pets"});render()');await wait(20);
  ok(w.__scrollY===0,'Haupttab Tiere startet bei 0');
  // Lightbox: dezentes Einblenden, Bildwechsel mit lb-swap, sofortiges Schließen
  w.eval('S.lb={list:["/a.jpg","/b.jpg"],i:0};render()');await wait(20);
  ok($('#lb').classList.contains('on')&&$('#lb').classList.contains('fresh'),'Lightbox blendet beim Öffnen mit fresh ein');
  w.eval('A.lbnx();render()');await wait(20);
  ok($('#lb').classList.contains('on')&&!$('#lb').classList.contains('fresh')&&$('#lb img').classList.contains('lb-swap'),'Lightbox-Bildwechsel nutzt lb-swap ohne erneutes fresh');
  w.eval('A.lbc();render()');await wait(20);
  ok($('#lb').className===''&&$('#lb').innerHTML==='','Lightbox schließt sofort ohne Verzögerung');
  // Minimale Haptik beim Haupttab-Wechsel
  const vibs=[];
  Object.defineProperty(w.navigator,'vibrate',{value:ms=>{vibs.push(ms);return true},configurable:true});
  w.eval('S.tab="today";render()');await wait(20);
  w.eval('A.tab({v:"pets"});render()');await wait(20);
  ok(vibs.length===1&&vibs[0]>=8&&vibs[0]<=12,'Haptik beim Haupttab-Wechsel ausgelöst ('+vibs[0]+' ms)');
  w.eval('A.tab({v:"pets"});render()');await wait(20);
  ok(vibs.length===1,'Klick auf aktiven Haupttab löst keine Haptik aus');
  w.__rm=true;
  w.eval('A.tab({v:"more"});render()');await wait(20);
  ok(vibs.length===1,'prefers-reduced-motion unterdrückt Haptik');
  w.__rm=false;w.eval('PREFS.haptics=false;A.tab({v:"today"});render()');await wait(20);
  ok(vibs.length===1,'PREFS.haptics=false unterdrückt Haptik');
  w.eval('delete PREFS.haptics');
  Object.defineProperty(w.navigator,'vibrate',{value:()=>{throw new Error('blocked')},configurable:true});
  w.eval('A.tab({v:"pets"});render()');await wait(20);
  ok(ev('S.tab')==='pets','Fehler in navigator.vibrate wird still abgefangen');
  const nativeH=[];w.MMNative={setBars:()=>{},haptic:k=>nativeH.push(k)};
  w.eval('A.tab({v:"today"});render()');await wait(20);
  ok(nativeH.length===1&&nativeH[0]==='selection','MMNative.haptic wird in der Android-App bevorzugt aufgerufen');
  w.eval('A.addmenu();render()');await wait(20);
  ok(nativeH.length===2&&nativeH[1]==='action','Aktionen-Button (FAB) löst Haptik (action) aus');
  w.eval('A.shclose();render()');await wait(20);
  w.MMNative={setBars:()=>{}};
  // Einheitliche Berichts-Exports, Tier-Chips mit Avatar & Info-Buttons
  w.eval('S.tab="hist";S.hist="report";render()');await wait(20);
  ok($('#app .chip.pet[data-a="vpa"] .ini')!==null,'1-Seiten-Bogen nutzt Tier-Chips mit Avatar (achip)');
  ok($('#app [data-a="aninfo"][data-k="detailreport"]')!==null,'Detailbericht hat i-Button');
  w.eval('A.vpgo()');await wait(20);
  ok($('#xo').classList.contains('on')&&ev('XO.pdfPath')==='/api/export/vet-summary.pdf','1-Seiten-Bogen öffnet einheitlichen Export-Dialog (#xo)');
  w.eval('A.xoclose()');await wait(20);
  w.eval('A.m_event();render()');await wait(20);
  ok($('#sheet .chip.pet[data-a="evaid"] .ini')!==null,'Kontext-Ereignis nutzt Tier-Chips mit Avatar (achip)');
  const evChips=[...$('#sheet').querySelectorAll('[data-a="evaid"]')];
  ok(evChips.length>1&&evChips[0].textContent.trim()==='Alle Tiere'&&evChips.every(b=>b.classList.contains('on')),'Kontext-Ereignis: "Alle Tiere" steht zuerst und hebt alle Tier-Chips mit hervor');
  const evTypes=[...$('#sheet').querySelectorAll('[data-a="evtype"]')].map(b=>b.dataset.v);
  ok(evTypes.join(',')==='food_change,stress,environment,travel,other','Kontext-Ereignis zeigt nur die 5 eigenständigen Typen');
  w.eval('A.shclose();render()');await wait(20);
  // Verlauf -> Ereignisse zeigt auch Behandlungen & Impfungen; "Alle Tiere" zuerst + Mehrfachauswahl
  w.eval('S.tab="hist";S.hist="list";S.fl={cat:"all",cats:null,kind:"e",n:60};render()');await wait(20);
  const hfcChips=[...$('#app').querySelectorAll('[data-a="hfc"]')];
  ok(hfcChips.length>1&&hfcChips[0].textContent.trim()==='Alle Tiere'&&hfcChips.every(b=>b.classList.contains('on')),'Verlauf: "Alle Tiere" steht zuerst und hebt alle Tier-Chips mit hervor');
  ok($('#app').textContent.includes('Rauchtest')&&$('#app').textContent.includes('Behandlung'),'Verlauf -> Ereignisse bindet Behandlungen mit ein');
  w.eval('A.hfc({v:"Mia"});render()');await wait(20);
  ok(!$('#app [data-a="hfc"][data-v="all"]').classList.contains('on')&&!$('#app [data-a="hfc"][data-v="Mia"]').classList.contains('on')&&$('#app [data-a="hfc"][data-v="Rex"]').classList.contains('on'),'Verlauf Mehrfachauswahl: Mia abwählen lässt Rex aktiv und schaltet Alle Tiere aus');
  w.eval('A.hfc({v:"all"});render()');await wait(20);
  ok($('#app [data-a="hfc"][data-v="all"]').classList.contains('on')&&$('#app [data-a="hfc"][data-v="Mia"]').classList.contains('on'),'Verlauf: Klick auf Alle Tiere aktiviert wieder alle');
  w.eval('S.tab="pets";S.pet='+mia+';S.pt="profile";render()');await wait(20);
  ok($('#app [data-a="aninfo"][data-k="pet_profile"]')!==null&&$('#app [data-a="aninfo"][data-k="pet_ident"]')!==null&&$('#app [data-a="aninfo"][data-k="pet_emerg"]')!==null,'Tier-Akte Profil/Identifikation/Notfall-Info haben i-Buttons');
  // Englische Übersetzungen für neue Überschriften
  ok(ev('L10N.en["Foto-Vergleichs-Timeline"]')==='Photo comparison timeline'&&ev('L10N.en["Detailbericht zusammenstellen"]')==='Compose detailed report'&&ev('L10N.en["Tierarzt-1-Seiten-Anamnesebogen"]')==='1-Page Vet Summary','i18n.js enthält EN-Übersetzungen für neue Überschriften');
  // CSS-Leitplanken (130-170 ms, translate3d, Floating-Nav, horizontale Filter, Side-by-Side, reduced-motion, print)
  const css=require('fs').readFileSync(require('path').join(__dirname,'../../app/static/styles.css'),'utf8');
  ok(/html\.pwa #nav\{[^}]*border-radius:26px/.test(css)&&/--nav:var\(--card\)/.test(css)&&/\.chips\.scroll\{flex-wrap:nowrap;overflow-x:auto/.test(css),'CSS nutzt flache abgerundete Floating-Nav (--nav) und horizontal scrollbare Filterzeilen');
  ok(/\.view\.anim,\.subview\.anim\{animation:mm-view-in 150ms cubic-bezier\(\.22,1,\.36,1\)/.test(css)&&/translate3d\(0,6px,0\)/.test(css),'CSS nutzt 150ms Crossfade + translate3d(0,6px,0)');
  ok(/\.gal-cmp-box,\.gal-cmp-box \*,\.gal-cmp-grid,\.gal-cmp-grid \*\{animation:none!important;transition:none!important\}/.test(css),'CSS deaktiviert Animationen im Side-by-Side-Vergleich');
  ok(/@media \(prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation:none!important;transition:none!important/.test(css),'CSS deaktiviert Animationen/Transitionen bei prefers-reduced-motion');
  ok(/@media print\{\*,\*::before,\*::after\{animation:none!important;transition:none!important\}/.test(css),'CSS deaktiviert Animationen/Transitionen in @media print');
  ok(/\.panel \.body\{[^}]*overscroll-behavior:contain/.test(css)&&/html\.lock,body\.lock\{overflow:hidden;overscroll-behavior:none\}/.test(css),'Bottom-Sheet erzwingt overscroll-behavior:contain und Scroll-Lock');
  // 1) 3-Punkte-Menü, Optimistic UI + Undo-Toast & 2) Bidirektionales Touch-Wischen (konfigurierbar)
  w.eval('S.tab="hist";S.hist="list";S.fl={cat:"all",kind:"all",n:60};render()');await wait(30);
  const swWrap=$('#app .swipe-wrap');
  ok(!!swWrap&&!!swWrap.querySelector('.card-menu-btn')&&!!swWrap.querySelector('.card-menu [data-a="edit"]')&&!!swWrap.querySelector('.card-menu [data-a="del"]'),'Verlauf-Einträge rendern 3-Punkte-Menü mit Bearbeiten/Löschen');
  swWrap.querySelector('.card-menu-btn').click();await wait(20);
  ok(!swWrap.querySelector('.card-menu').hidden&&swWrap.classList.contains('menu-open'),'3-Punkte-Menü öffnet sich per Klick');
  $('#top').click();await wait(20);
  ok(swWrap.querySelector('.card-menu').hidden&&!swWrap.classList.contains('menu-open'),'Tippen außerhalb schließt 3-Punkte-Menü');
  const swH=[];w.MMNative={setBars:()=>{},haptic:k=>swH.push(k)};
  const mkTouch=(target,x,y)=>{const ev=new w.Event('touchstart',{bubbles:true,cancelable:true});ev.touches=[{clientX:x,clientY:y}];target.dispatchEvent(ev)};
  const mkMove=(target,x,y)=>{const ev=new w.Event('touchmove',{bubbles:true,cancelable:true});ev.touches=[{clientX:x,clientY:y}];target.dispatchEvent(ev)};
  const mkEnd=(target)=>{target.dispatchEvent(new w.Event('touchend',{bubbles:true,cancelable:true}))};
  // Vertikales Scrollen darf Swipe NICHT auslösen (Directional Lock)
  w.eval('hideToast()');
  const swCard=swWrap.querySelector('.card.item');
  mkTouch(swCard,200,100);mkMove(swCard,195,180);mkEnd(swCard);
  ok(ev('S.sh')===null&&ev('PENDING_DEL')===null&&!$('#toast').classList.contains('show'),'Vertikales Scrollen löst keine Swipe-Aktion aus (Directional Lock)');
  // Rechts-Swipe (Default) -> Bearbeiten + Haptik
  mkTouch(swCard,100,100);mkMove(swCard,190,104);mkEnd(swCard);await wait(20);
  ok(ev('S.sh&&S.sh.t')==='feed'&&swH.includes('selection'),'Rechts-Swipe öffnet Bearbeiten-Sheet und löst Haptik aus');
  w.eval('A.shclose();render()');await wait(20);
  // Links-Swipe (Default) -> Sicherheits-Popup -> nach Bestätigung Optimistic Delete + Undo-Toast
  const nBefore=ev('B0.length'),firstId=ev('String(B0[0].id)');
  const swCard2=$('#app .swipe-wrap .card.item');
  mkTouch(swCard2,240,100);mkMove(swCard2,140,104);mkEnd(swCard2);await wait(20);
  ok(ev('S.dlg&&S.dlg.title')==='Eintrag löschen?'&&ev('B0.length')===nBefore,'Links-Swipe öffnet Sicherheits-Popup bevor gelöscht wird');
  w.eval('A.dyes()');await wait(30);
  ok(ev('S.dlg')===null&&ev('B0.length')===nBefore-1,'Nach Bestätigung im Popup wird Eintrag optimistisch entfernt');
  ok($('#toast').classList.contains('show')&&$('#toast .tact')&&$('#toast .tact').textContent.trim()==='Rückgängig','Undo-Toast mit Rückgängig-Button sichtbar');
  $('#toast .tact').click();await wait(30);
  ok(ev('B0.length')===nBefore&&ev('String(B0[0].id)')===firstId&&!$('#toast').classList.contains('show'),'Rückgängig stellt Eintrag exakt an Ursprungsposition wieder her');
  // Wischmodus: Linkswisch-Drawer (beide Aktionen) & Aus (nur 3-Punkte-Menü)
  w.eval('PREFS.swipeMode="drawer";render()');await wait(20);
  const drWrap=$('#app .swipe-wrap'),drCard=drWrap.querySelector('.card.item');
  ok(drWrap.classList.contains('sw-drawer')&&!!drWrap.querySelector('.swipe-acts .sw-edit')&&!!drWrap.querySelector('.swipe-acts .sw-del'),'Modus drawer rendert beide Aktionen im Linkswisch-Drawer');
  mkTouch(drCard,240,100);mkMove(drCard,140,104);mkEnd(drCard);await wait(20);
  ok(drWrap.classList.contains('is-open'),'Linkswisch öffnet Drawer im Modus drawer');
  $('#top').click();await wait(20);
  ok(!drWrap.classList.contains('is-open'),'Tippen außerhalb schließt Drawer');
  w.eval('PREFS.swipeMode="off";render()');await wait(20);
  const offWrap=$('#app .swipe-wrap');
  ok(offWrap.classList.contains('sw-off')&&!offWrap.querySelector('.swipe-bg')&&!offWrap.querySelector('.swipe-acts')&&!!offWrap.querySelector('.card-menu-btn'),'Modus off deaktiviert Wischen und belässt 3-Punkte-Menü');
  // Swipe-Einstellungen & Menüleisten-Farbe unter Mehr -> Darstellung und Bedienung
  w.eval('S.tab="more";S.more="";render()');await wait(20);
  ok($('#app').textContent.includes('Darstellung und Bedienung')&&ev('L10N.en["Darstellung und Bedienung"]')==='Appearance & Controls','Darstellung wurde zu "Darstellung und Bedienung" (EN: Appearance & Controls) umbenannt');
  w.eval('PREFS.swipeMode="split";S.tab="more";S.more="look";S.mOpen={look_colors:true,look_input:true};render()');await wait(20);
  ok(!!$('#app input[data-col="nav"]')&&!!$('#app select[data-e="swm"]')&&!!$('#app select[data-e="swr"]')&&!!$('#app select[data-e="swl"]'),'Darstellung und Bedienung zeigt Menüleisten-Farbe + Wischmodus + Rechts-/Links-Auswahl');
  w.eval('PREFS.swipeMode="drawer";render()');await wait(20);
  ok(!!$('#app select[data-e="swm"]')&&!$('#app select[data-e="swr"]')&&!$('#app select[data-e="swl"]'),'Im Modus drawer werden Rechts-/Links-Unterauswahlen ausgeblendet');
  w.eval('delete PREFS.swipeMode;S.mOpen={};S.tab="more";S.more="features";S.ftOpen={g0:true};render()');await wait(20);
  ok(!!$('#app input[data-e="ft"][data-k="dry_food_always"]')&&!$('#app input[data-e="ft"][data-k="dry_food_always"]').checked,'Trockenfutter-Option unter Füttern vorhanden und standardmäßig aus');
  ok(!!$('#app [data-a="wzopen"]'),'Mehr -> Funktionen bietet Button zum Neustart des Einrichtungs-Assistenten');
  $('#app [data-a="wzopen"]').click();await wait(20);
  ok($('#wz').classList.contains('on')&&!!$('#wz [data-a="wzclose"]'),'Einrichtungs-Assistent öffnet erneut inkl. Abbrechen-Button');
  $('#wz [data-a="wzclose"]').click();await wait(20);
  ok(!$('#wz').classList.contains('on'),'Abbrechen schließt den erneut gestarteten Assistenten');
  w.eval('S.tab="today";S.more="";S.ftOpen={};render()');await wait(20);
  // 3) Smooth Bottom-Sheet: Drag-Handle, Scroll-Lock, Drag-to-Dismiss & Escape
  w.eval('A.addmenu();render()');await wait(30);
  const shPanel=$('#sheet .panel');
  ok(!!shPanel&&!!shPanel.querySelector('.sheet-handle')&&shPanel.getAttribute('aria-modal')==='true'&&w.document.documentElement.classList.contains('lock'),'Bottom-Sheet rendert Drag-Handle, aria-modal und sperrt Hintergrund-Scroll');
  const shH=[];w.MMNative={setBars:()=>{},haptic:k=>shH.push(k)};
  const shHandle=shPanel.querySelector('.sheet-handle');
  mkTouch(shHandle,160,100);mkMove(shHandle,160,240);mkEnd(shHandle);await wait(30);
  ok(ev('S.sh')===null&&!w.document.documentElement.classList.contains('lock')&&shH.includes('selection'),'Drag-to-Dismiss schließt Bottom-Sheet, hebt Scroll-Lock auf und triggert Haptik');
  w.eval('A.addmenu();render()');await wait(20);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await wait(20);
  ok(ev('S.sh')===null,'Escape-Taste schließt Bottom-Sheet weiterhin');
  w.MMNative={setBars:()=>{}};
  // Navigation-Karte in der App ausgeblendet
  const real=errors.filter(e=>!/fonts\.(googleapis|gstatic)/.test(e));
  real.forEach(e=>console.log('JSERR:',String(e).slice(0,300)));
  ok(real.length==0,'keine JavaScript-Fehler ('+real.length+')');
  real.forEach(e=>console.log('   !',e));
  console.log(fails?`\n${fails} FEHLER`:'\nalles ok');
  w.close();process.exit(fails?1:0);
})().catch(e=>{console.error('Abbruch',e);process.exit(2)});
