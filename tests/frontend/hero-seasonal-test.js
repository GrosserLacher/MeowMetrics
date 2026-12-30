/* hero-seasonal-test.js – End-to-End-Tests für Header-Tier pro Tier, jahreszeitliche Hero-Events & Schneefall */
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
  const w=dom.window,$=s=>w.document.querySelector(s),ev=s=>w.eval(s);
  await wait(1200);

  // 1. Adventssonntage für mehrere Jahre korrekt berechnen
  const a2026=ev('adventDates(2026)');
  ok(a2026.advent2===6&&a2026.advent3===13&&a2026.advent4===20,'2026: 2. Advent=6.12., 3. Advent=13.12., 4. Advent=20.12.');
  const a2028=ev('adventDates(2028)');
  ok(a2028.advent2===10&&a2028.advent4===24,'2028 (Heiligabend=Sonntag): 2. Advent=10.12., 4. Advent=24.12.');
  const a2025=ev('adventDates(2025)');
  ok(a2025.advent2===7&&a2025.advent4===21,'2025: 2. Advent=7.12., 4. Advent=21.12.');

  // 2. Header-Tier pro Tier im Tier-Profil setzen & speichern
  w.eval(`S.tab="pets";S.pet=${mia.id};S.pt="profile";render()`);await wait(60);
  ok($('#app').textContent.includes('Header-Tier')&&!!$('#app [data-a="phero"][data-v="cat_tabby"]'),'Tier-Profil zeigt Header-Tier-Auswahl für Katzen');
  $('#app [data-a="phero"][data-v="cat_tabby"]').click();await wait(500);
  ok(ev(`PRF[${mia.id}].hero_art`)==='cat_tabby','Mia erhält hero_art = cat_tabby');
  ok(!!$('#app .cpvs .cpv[data-k="cat_tabby"]'),'Tier-Profil zeigt 4-Tageszeiten-Vorschau');

  w.eval(`S.tab="pets";S.pet=${rex.id};S.pt="profile";render()`);await wait(60);
  ok(!!$('#app [data-a="phero"][data-v="dog_choco"]')&&!$('#app [data-a="phero"][data-v="cat_tabby"]'),'Hunde-Profil zeigt Hunde-Avatare');
  $('#app [data-a="phero"][data-v="dog_choco"]').click();await wait(500);
  ok(ev(`PRF[${rex.id}].hero_art`)==='dog_choco','Rex erhält hero_art = dog_choco');

  // 3. Zusammenfassung & Event-Einstellungen unter Mehr -> Darstellung
  w.eval('S.tab="more";S.more="look";render()');await wait(60);
  ok($('#app').textContent.includes('Die Avatare werden unter dem jeweiligen Tier im Profil ausgewählt'),'Darstellung enthält Hinweis auf Tier-Profil');
  ok($('#app').textContent.includes('Mia')&&$('#app').textContent.includes('Grau getigert')&&$('#app').textContent.includes('Hund Schokobraun'),'Darstellung zeigt Zusammenfassung der zugewiesenen Tier-Avatare');
  ok($('#app').textContent.includes('Jahreszeitliche Events')&&!!$('#app [data-a="giftday"][data-v="24"]')&&!!$('#app [data-a="giftday"][data-v="25"]'),'Darstellung zeigt Saison-Einstellungen inkl. 24./25.12.');

  // 4. Normaler Tag (10. Juli): kein Schnee, kein Kamin, kein Baum, kein Feuerwerk
  w.__MM_DATE='2026-07-10T14:00';
  w.eval('S.tab="today";S.more="";S.pet=null;S.heroPrev="";render()');await wait(40);
  ok(!!$('#app .hero .hero-pet')&&!$('#app .hero-fp')&&!$('#app .hero-tree')&&!$('#app .hero-fw-svg')&&!$('#snow'),'Normaler Tag: nur Hero-Tier, keine Saison-Deko und kein Schnee');

  // 5. 1. Dezember: Kamin + Socke mit Zahl 1, noch kein Christbaum, noch kein Schnee
  w.__MM_DATE='2026-12-01T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-stocking')&&$('#app .hero-stocking').getAttribute('data-day')==='1'&&$('#app .hero-stocking text').textContent==='1','1. Dez.: Weihnachtssocke mit Zahl 1 hängt hinter dem Tier');
  ok(!$('#app .hero-tree')&&!$('#snow'),'1. Dez.: noch kein Christbaum und noch kein Schnee');

  // 6. 2. Advent (6.12.2026): Socke #6 + leerer Christbaum (Stage 0)
  w.__MM_DATE='2026-12-06T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-stocking').getAttribute('data-day')==='6','2. Advent (6.12.): Socke zeigt 6');
  ok($('#app .hero-tree-svg')&&$('#app .hero-tree-svg').getAttribute('data-stage')==='0'&&$('#app .hero-tree-svg').getAttribute('data-gifts')==='0','2. Advent: leerer Christbaum (Stage 0, keine Geschenke)');

  // 7. Tägliches Wachsen des Baumschmucks (10.12. = Stage 4, 15.12. = Stage 9 + Schnee startet)
  w.__MM_DATE='2026-12-10T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-tree-svg').getAttribute('data-stage')==='4'&&!$('#snow'),'10.12.: Baumschmuck wächst täglich (Stage 4), noch kein Schnee');

  w.__MM_DATE='2026-12-15T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-tree-svg').getAttribute('data-stage')==='9'&&!!$('#snow')&&$('#snow').querySelectorAll('.sf').length>=15,'15.12.: Baumschmuck Stage 9 + Schneefall-Overlay aktiv');

  // 8. 4. Advent (20.12.2026): voll bestückt (Stage 14 mit Stern), noch keine Geschenke
  w.__MM_DATE='2026-12-20T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-tree-svg').getAttribute('data-stage')==='14'&&!!$('#app .hero-star')&&$('#app .hero-tree-svg').getAttribute('data-gifts')==='0','4. Advent: Christbaum voll bestückt (Stage 14 + Stern), noch keine Geschenke');

  // 9. Geschenke am 24.12. (Standard) und wieder weg am 25.12.
  w.__MM_DATE='2026-12-24T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-stocking').getAttribute('data-day')==='24'&&$('#app .hero-tree-svg').getAttribute('data-gifts')==='1'&&!!$('#app .hero-tree-gifts'),'24.12. (Standard): Socke #24 + Geschenke unter dem Baum');

  w.__MM_DATE='2026-12-25T14:00';
  w.eval('render()');await wait(40);
  ok($('#app .hero-tree-svg').getAttribute('data-gifts')==='0'&&!$('#app .hero-tree-gifts')&&!$('#app .hero-stocking'),'25.12. (bei Option 24.12.): keine Geschenke mehr unter dem Baum');

  // 10. Option Geschenketag = 25.12.: am 24.12. noch keine Geschenke, am 25.12. Geschenke, am 26.12. wieder weg
  w.eval('PREFS.ui.giftDay=25;');
  w.__MM_DATE='2026-12-24T14:00';w.eval('render()');await wait(30);
  ok($('#app .hero-tree-svg').getAttribute('data-gifts')==='0','Option 25.12.: am 24.12. noch keine Geschenke');
  w.__MM_DATE='2026-12-25T14:00';w.eval('render()');await wait(30);
  ok($('#app .hero-tree-svg').getAttribute('data-gifts')==='1'&&$('#app .hero-stocking').getAttribute('data-day')==='25','Option 25.12.: am 25.12. liegen Geschenke unter dem Baum');
  w.__MM_DATE='2026-12-26T14:00';w.eval('render()');await wait(30);
  ok($('#app .hero-tree-svg').getAttribute('data-gifts')==='0','Option 25.12.: am 26.12. sind die Geschenke wieder weg');
  w.eval('PREFS.ui.giftDay=24;');

  // 11. Silvester (31.12.): Feuerwerk im Hero OHNE Tier + Schnee noch aktiv
  w.__MM_DATE='2026-12-31T21:00';
  w.eval('render()');await wait(40);
  ok(!!$('#app .hero.hero-nye')&&!!$('#app .hero-fw-svg')&&!$('#app .hero-pet')&&!!$('#snow'),'Silvester (31.12.): Feuerwerk im Hero ohne Tier + Schneefall');

  // 12. Schneefall abschaltbar & ab 1. Januar wieder aus
  w.eval('PREFS.ui.snow=false;render()');await wait(30);
  ok(!$('#snow'),'Schneefall lässt sich per Option abschalten');
  w.eval('PREFS.ui.snow=true;');
  w.__MM_DATE='2027-01-01T14:00';w.eval('render()');await wait(30);
  ok(!$('#snow')&&!$('#app .hero-fw-svg')&&!!$('#app .hero-pet'),'1. Januar: kein Schnee, kein Feuerwerk, normales Hero-Tier');

  // 13. Tiergeburtstag: zwingt Avatar des Geburtstagstiers + Geschenk daneben
  w.__MM_DATE='2026-05-01T14:00';
  w.eval('render()');await wait(40);
  const scMia=ev('heroScene()');
  ok(scMia.isBirthday&&scMia.bdayPet&&scMia.bdayPet.name==='Mia'&&scMia.petArtKey==='cat_tabby','Tiergeburtstag Mia (01.05.): erzwingt Mias Avatar (cat_tabby)');
  ok(!!$('#app .hero.hero-bday')&&!!$('#app .hero-bday-gift')&&!!$('#app .hero-pet')&&$('#app .hero').textContent.includes('Alles Gute zum Geburtstag, Mia!'),'Tiergeburtstag Mia: Geschenk neben Hero-Tier & Glückwunsch');

  // Schaltjahr-Geburtstag (Rex: 29.02.2020 -> am 28.02.2026 gefeiert)
  w.__MM_DATE='2026-02-28T14:00';
  w.eval('render()');await wait(40);
  const scRex=ev('heroScene()');
  ok(scRex.isBirthday&&scRex.bdayPet&&scRex.bdayPet.name==='Rex'&&scRex.petArtKey==='dog_choco','Schaltjahr-Geburtstag Rex (29.02. -> 28.02.): erzwingt Rex-Avatar (dog_choco) + Geschenk');

  // 14. Event-Vorschau aus den Einstellungen funktioniert live
  w.__MM_DATE='2026-07-10T14:00';
  w.eval('S.heroPrev="nye";render()');await wait(40);
  ok(!!$('#app .hero.hero-nye')&&!!$('#app .hero-prev-pill'),'Event-Vorschau (Silvester) wirkt live auf Heute inkl. Zurücksetzen-Button');
  $('#app .hero-prev-pill').click();await wait(40);
  ok(ev('S.heroPrev')===''&&!$('#app .hero.hero-nye'),'Klick auf Vorschau-Zurücksetzen stellt echtes Datum wieder her');

  ok(errors.length===0,'keine JS-/Konsolenfehler'+(errors.length?': '+errors.join('; '):''));
  dom.window.close();
  process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
