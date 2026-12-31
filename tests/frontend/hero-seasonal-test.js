/* hero-seasonal-test.js – End-to-End-Tests für Header-Tier unter Darstellung, Multi-Tier-Geburtstag & Weihnachten, einklappbare Optionen mit i-Buttons & Schneefall */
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
  const mia=await api('POST','/api/animals',{name:'Mia',species:'cat',birthday:'2020-05-01'});
  const rex=await api('POST','/api/animals',{name:'Rex',species:'dog',birthday:'2020-02-29'});
  const lilly=await api('POST','/api/animals',{name:'Lilly',species:'cat',birthday:'2021-08-15'});
  await api('PUT','/api/features',{features:{},setup_done:true});

  const errors=[];
  const vc=new VirtualConsole();
  vc.on('jsdomError',e=>errors.push('jsdomError: '+(e.detail&&e.detail.message||e.message)));
  vc.on('error',e=>errors.push('console.error: '+e));
  const dom=await JSDOM.fromURL(BASE+'/',{runScripts:'dangerously',resources:'usable',pretendToBeVisual:true,virtualConsole:vc,
    beforeParse(w){
      w.__MM_DATE='2026-07-10T14:00';
      w.matchMedia=q=>({matches:false,media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
      w.scrollTo=()=>{};
      Object.defineProperty(w.navigator,'language',{value:'de-DE'});
      w.fetch=(u,o={})=>fetch(new URL(u,BASE).href,{...mapSignal(o),headers:{...(o.headers||{}),Cookie:cookie}});
      w.HTMLElement.prototype.scrollIntoView=()=>{};
      w.window.addEventListener('error',e=>errors.push('window error: '+e.message+' @'+(e.filename||'').split('/').pop()+':'+e.lineno));
    }});
  const w=dom.window,$=s=>w.document.querySelector(s),$$=s=>[...w.document.querySelectorAll(s)],ev=s=>w.eval(s);
  await wait(1200);

  // 1. Adventssonntage für mehrere Jahre korrekt berechnen
  const a2026=ev('adventDates(2026)');
  ok(a2026.advent2===6&&a2026.advent3===13&&a2026.advent4===20,'2026: 2. Advent=6.12., 3. Advent=13.12., 4. Advent=20.12.');
  const a2028=ev('adventDates(2028)');
  ok(a2028.advent2===10&&a2028.advent4===24,'2028 (Heiligabend=Sonntag): 2. Advent=10.12., 4. Advent=24.12.');
  const a2025=ev('adventDates(2025)');
  ok(a2025.advent2===7&&a2025.advent4===21,'2025: 2. Advent=7.12., 4. Advent=21.12.');

  // 2. Keine Avatarauswahl mehr in der Tier-Akte
  w.eval(`S.tab="pets";S.pet=${mia.id};S.pt="profile";render()`);await wait(60);
  ok(!$('#app [data-a="phero"]')&&!$('#app').textContent.includes('Header-Tier'),'Tier-Akte enthält keine Header-Tier-Auswahl mehr');

  // 3. Alle Optionen unter Darstellung, Erinnerungen, Backup & Konto standardmäßig eingeklappt + i-Button
  for(const [view,minCards] of [['look',9],['push',2],['backup',3],['account',4]]){
    w.eval(`S.tab="more";S.more="${view}";S.mOpen={};render()`);await wait(40);
    const cards=$$('#app .card.an-card');
    const allCollapsed=cards.length>=minCards&&cards.every(c=>c.querySelector('.an-coll-tog[aria-expanded="false"]')&&!c.querySelector('.an-coll-body'));
    const allInfo=cards.every(c=>!!c.querySelector('[data-a="aninfo"]'));
    ok(allCollapsed&&allInfo&&!!$('#app [data-a="mcollall"]'),`Mehr → ${view}: ${cards.length} Karten standardmäßig eingeklappt, alle mit i-Button und Alle-aufklappen`);
  }

  // 4. Header-Tier-Auswahl NUR unter Mehr → Darstellung, dynamisch pro Tier
  w.eval('S.tab="more";S.more="look";S.mOpen={look_hero:true,look_seasonal:true};render()');await wait(60);
  ok($$('#app .hero-pet-pick').length===3,'Darstellung → Header-Tier zeigt genau 3 Blöcke für die 3 angelegten Tiere');
  ok(!!$(`#app [data-a="phero"][data-id="${mia.id}"][data-v="cat_tabby"]`)&&!$(`#app [data-a="phero"][data-id="${mia.id}"][data-v="dog_choco"]`),'Mia (Katze) zeigt nur Katzen-Avatare + Keine');
  ok(!!$(`#app [data-a="phero"][data-id="${rex.id}"][data-v="dog_choco"]`)&&!$(`#app [data-a="phero"][data-id="${rex.id}"][data-v="cat_tabby"]`),'Rex (Hund) zeigt nur Hunde-Avatare + Keine');
  $(`#app [data-a="phero"][data-id="${mia.id}"][data-v="cat_tabby"]`).click();await wait(450);
  $(`#app [data-a="phero"][data-id="${rex.id}"][data-v="dog_choco"]`).click();await wait(450);
  $(`#app [data-a="phero"][data-id="${lilly.id}"][data-v="none"]`).click();await wait(450);
  ok(ev(`PRF[${mia.id}].hero_art`)==='cat_tabby'&&ev(`PRF[${rex.id}].hero_art`)==='dog_choco'&&ev(`PRF[${lilly.id}].hero_art`)==='none','Avatare für Mia (cat_tabby), Rex (dog_choco) und Lilly (none) gespeichert');
  ok(!!$('#app [data-a="giftday"][data-v="24"]')&&!!$('#app [data-a="giftday"][data-v="25"]'),'Darstellung → Jahreszeitliche Events zeigt 24./25.12.');

  // i-Popup öffnen testen
  $('#app [data-a="aninfo"][data-k="look_hero"]').click();await wait(30);
  ok(!!$('#dlg .box')&&$('#dlg').textContent.includes('Header-Tier'),'Info-Popup (i) öffnet Erklärung zu Header-Tier');
  w.eval('A.dno();');

  // 5. Normaler Tag (10. Juli): einzelnes Hero-Tier, kein Schnee, keine Hintergrundtiere
  w.__MM_DATE='2026-07-10T14:00';
  w.eval('S.tab="today";S.more="";S.pet=null;S.heroPrev="";render()');await wait(40);
  ok(!!$('#app .hero .hero-pet')&&!$('#app .hero-bg-pets')&&!$('#app .hero-tree-pets')&&!$('#app .hero-fp')&&!$('#snow'),'Normaler Tag: 1 Hero-Tier, keine Saison-Deko, keine Hintergrundtiere, kein Schnee');

  // 6. 1. Dezember: Kamin + Socke #1, noch kein Christbaum, noch kein Schnee
  w.__MM_DATE='2026-12-01T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-stocking')&&$('#app .hero-stocking').getAttribute('data-day')==='1'&&$('#app .hero-stocking text').textContent==='1','1. Dez.: Weihnachtssocke mit Zahl 1 hängt hinter dem Tier');
  ok(!$('#app .hero-tree')&&!$('#snow'),'1. Dez.: noch kein Christbaum und noch kein Schnee');

  // 7. 2. Advent (6.12.2026): Socke #6 + leerer Christbaum (Stage 0)
  w.__MM_DATE='2026-12-06T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-stocking').getAttribute('data-day')==='6','2. Advent (6.12.): Socke zeigt 6');
  ok($('#app .hero-tree-svg')&&$('#app .hero-tree-svg').getAttribute('data-stage')==='0'&&$('#app .hero-tree-svg').getAttribute('data-gifts')==='0','2. Advent: leerer Christbaum (Stage 0, keine Geschenke)');

  // 8. Tägliches Wachsen des Baumschmucks (10.12. = Stage 4, 15.12. = Stage 9 + Schnee)
  w.__MM_DATE='2026-12-10T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-tree-svg').getAttribute('data-stage')==='4'&&!$('#snow'),'10.12.: Baumschmuck Stage 4, noch kein Schnee');

  w.__MM_DATE='2026-12-15T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-tree-svg').getAttribute('data-stage')==='9'&&!!$('#snow')&&$('#snow').querySelectorAll('.sf').length>=15,'15.12.: Baumschmuck Stage 9 + Schneefall-Overlay aktiv');

  // 9. 4. Advent (20.12.2026): voll bestückt (Stage 14 mit Stern), noch keine Geschenke
  w.__MM_DATE='2026-12-20T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-tree-svg').getAttribute('data-stage')==='14'&&!!$('#app .hero-star')&&$('#app .hero-tree-svg').getAttribute('data-gifts')==='0','4. Advent: Christbaum voll bestückt (Stage 14 + Stern), noch keine Geschenke');

  // 10. Weihnachten (24.12.): Geschenke unter dem Baum + alle aktiven Tiere (Mia & Rex, NICHT Lilly=none) um den Baum!
  w.__MM_DATE='2026-12-24T14:00';
  w.eval('render()');await wait(40);
  const xmasPets=$$('#app .hero-xmas-pet').map(e=>e.getAttribute('data-art'));
  ok($('#app .hero-stocking').getAttribute('data-day')==='24'&&$('#app .hero-tree-svg').getAttribute('data-gifts')==='1'&&!!$('#app .hero-tree-gifts'),'24.12. (Standard): Socke #24 + Geschenke unter dem Baum');
  ok(xmasPets.length===2&&xmasPets.includes('cat_tabby')&&xmasPets.includes('dog_choco'),'Weihnachten (24.12.): alle aktiven Tiere (Mia & Rex) stehen um den Baum, Lilly (Keine) bleibt ausgeblendet');

  // 25.12. (bei Option 24.12.): keine Geschenke mehr, Tiere stehen an Weihnachten weiter um den Baum
  w.__MM_DATE='2026-12-25T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-tree-svg').getAttribute('data-gifts')==='0'&&!$('#app .hero-tree-gifts')&&!$('#app .hero-stocking')&&$$('#app .hero-xmas-pet').length===2,'25.12. (Option 24.12.): keine Geschenke mehr, Tiere an Weihnachten weiter am Baum');

  // 11. Option Geschenketag = 25.12.
  w.eval('PREFS.ui.giftDay=25;');
  w.__MM_DATE='2026-12-24T14:00';w.eval('render()');await wait(30);
  ok($('#app .hero-tree-svg').getAttribute('data-gifts')==='0','Option 25.12.: am 24.12. noch keine Geschenke');
  w.__MM_DATE='2026-12-25T14:00';w.eval('render()');await wait(30);
  ok($('#app .hero-tree-svg').getAttribute('data-gifts')==='1'&&$('#app .hero-stocking').getAttribute('data-day')==='25','Option 25.12.: am 25.12. Geschenke unter dem Baum + Socke #25');
  w.__MM_DATE='2026-12-26T14:00';w.eval('render()');await wait(30);
  ok($('#app .hero-tree-svg').getAttribute('data-gifts')==='0','Option 25.12.: am 26.12. keine Geschenke mehr');
  w.eval('PREFS.ui.giftDay=24;');

  // 12. Silvester (31.12.): Feuerwerk OHNE Tier + Schnee
  w.__MM_DATE='2026-12-31T21:00';
  w.eval('render()');await wait(40);
  ok(!!$('#app .hero.hero-nye')&&!!$('#app .hero-fw-svg')&&!$('#app .hero-pet')&&!$('#app .hero-xmas-pet')&&!!$('#snow'),'Silvester (31.12.): Feuerwerk im Hero ohne Tier + Schneefall');

  // 13. Schneefall abschaltbar & 1. Januar wieder normal
  w.eval('PREFS.ui.snow=false;render()');await wait(30);
  ok(!$('#snow'),'Schneefall lässt sich per Option abschalten');
  w.eval('PREFS.ui.snow=true;');
  w.__MM_DATE='2027-01-01T14:00';w.eval('render()');await wait(30);
  ok(!$('#snow')&&!$('#app .hero-fw-svg')&&!!$('#app .hero-pet'),'1. Januar: kein Schnee, kein Feuerwerk, normales Hero-Tier');

  // 14. Tiergeburtstag Mia (01.05.): Mia im Vordergrund + Geschenk, Rex im Hintergrund, Lilly (Keine) ausgeblendet
  w.__MM_DATE='2026-05-01T14:00';
  w.eval('render()');await wait(40);
  const scMia=ev('heroScene()');
  const bgArts=$$('#app .hero-bg-pets .hero-bg-pet').map(e=>e.getAttribute('data-art'));
  ok(scMia.isBirthday&&scMia.bdayPet.name==='Mia'&&$('#app .hero-pet').getAttribute('data-art')==='cat_tabby','Tiergeburtstag Mia: Mia (cat_tabby) steht im Vordergrund');
  ok(bgArts.length===1&&bgArts[0]==='dog_choco','Tiergeburtstag Mia: Rex (dog_choco) steht im Hintergrund, Lilly (Keine) bleibt ausgeblendet');
  ok(!!$('#app .hero.hero-bday')&&!!$('#app .hero-bday-gift')&&$('#app .hero').textContent.includes('Alles Gute zum Geburtstag, Mia!'),'Tiergeburtstag Mia: Geschenk & Glückwunsch vorhanden');

  // Schaltjahr-Geburtstag Rex (29.02. -> 28.02.): Rex vorne, Mia im Hintergrund
  w.__MM_DATE='2026-02-28T14:00';
  w.eval('render()');await wait(40);
  const bgRex=$$('#app .hero-bg-pets .hero-bg-pet').map(e=>e.getAttribute('data-art'));
  ok($('#app .hero-pet').getAttribute('data-art')==='dog_choco'&&bgRex.length===1&&bgRex[0]==='cat_tabby','Schaltjahr-Geburtstag Rex: Rex vorne, Mia im Hintergrund');

  // Geburtstag eines Tieres mit "Keine" (Lilly, 15.08.): bleibt komplett ausgeblendet (kein Geburtstags-Hero)
  w.__MM_DATE='2026-08-15T14:00';
  w.eval('render()');await wait(40);
  ok(!$('#app .hero-bday-gift'),'Tier mit „Keine“ (Lilly) bleibt auch an seinem Geburtstag aus dem Hero ausgeblendet');

  // 15. Event-Vorschau live + Zurücksetzen
  w.__MM_DATE='2026-07-10T14:00';
  w.eval('S.heroPrev="nye";render()');await wait(40);
  ok(!!$('#app .hero.hero-nye')&&!!$('#app .hero-prev-pill'),'Event-Vorschau (Silvester) wirkt live auf Heute inkl. Zurücksetzen-Button');
  $('#app .hero-prev-pill').click();await wait(40);
  ok(ev('S.heroPrev')===''&&!$('#app .hero.hero-nye'),'Klick auf Vorschau-Zurücksetzen stellt echtes Datum wieder her');

  ok(errors.length===0,'keine JS-/Konsolenfehler'+(errors.length?': '+errors.join('; '):''));
  dom.window.close();
  process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
