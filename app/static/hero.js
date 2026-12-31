/* hero.js – Header-Tier, jahreszeitliche Hero-Szenen (Advent, Christbaum, Silvester, Geburtstag) & Schneefall */
const svgU=s=>`url("data:image/svg+xml,${encodeURIComponent(s)}")`;
const FS=c=>`<path d='M52 20v10M60 18v11M68 20v10' stroke='${c}' stroke-width='3' stroke-linecap='round'/>`;
const eyeSet=(o,s)=>{const ik=o.ink||'#5a3a2e',op=x=>`<ellipse cx='${x}' cy='50' rx='5.5' ry='6.5' fill='${o.eye}'/><ellipse cx='${x}' cy='50' rx='1.6' ry='5.5' fill='#222'/>`;return s=='wake'?op(44)+op(76):s=='happy'?`<path d='M38 52q5-7 11 0M71 52q5-7 11 0' fill='none' stroke='${ik}' stroke-width='3' stroke-linecap='round'/>`:s=='sleepy'?op(44)+op(76)+`<rect x='37' y='42' width='14' height='8' fill='${o.fur}'/><rect x='69' y='42' width='14' height='8' fill='${o.fur}'/><path d='M38 50h12M70 50h12' stroke='${ik}' stroke-width='2.6' stroke-linecap='round'/>`:`<path d='M38 53h11M71 53h11' stroke='${ik}' stroke-width='3' stroke-linecap='round'/>`};
const mkCSvg=(o,s)=>`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 90'><path d='M20 90V46C20 34 24 24 30 18L28 4L46 14C54 12 66 12 74 14L92 4L90 18C96 24 100 34 100 46V90Z' fill='${o.fur}'/><path d='M33 14l1 6-5 3zM87 14l-1 6 5 3z' fill='${o.ear}'/>${o.x||''}${eyeSet(o,s)}<path d='M55 61h10l-5 6z' fill='${o.nose}'/><path d='M60 67q-3 5-9 3M60 67q3 5 9 3' fill='none' stroke='${o.ink||'#5a3a2e'}' stroke-width='2.4' stroke-linecap='round'/><path d='M22 58l-14-3M22 64l-14 3M98 58l14-3M98 64l14 3' stroke='${o.ink||'#5a3a2e'}' stroke-width='1.8' stroke-linecap='round'/></svg>`;
const mkC=(o,s)=>svgU(mkCSvg(o,s));
const CATD=[
  ['Cremefarben',{fur:'#fff1e4',ear:'#f3b9a6',eye:'#d9a441',nose:'#d9674a'},'cat_cream'],
  ['Schwarz',{fur:'#2b2b33',ear:'#6a5560',eye:'#f2c14e',nose:'#e58a8a',ink:'#cfc6cf'},'cat_black'],
  ['Grau getigert',{fur:'#b7bcc6',ear:'#e8b5b5',eye:'#e2b93b',nose:'#e58a8a',x:FS('#8a909c')},'cat_tabby'],
  ['Orange',{fur:'#f2a65a',ear:'#f7c9a0',eye:'#5f9b3a',nose:'#d9674a',x:FS('#d98338')},'cat_orange'],
  ['Grau mit weißer Schnauze',{fur:'#8d939d',ear:'#e3b4b8',eye:'#e2b93b',nose:'#e58a8a',ink:'#5b5f68',x:`<path d='M54 51h12l4 11H50z' fill='#fff'/><ellipse cx='60' cy='66' rx='15' ry='10' fill='#fff'/>`},'cat_gray_white'],
  ['Snow Lynx',{fur:'#f7f0e6',ear:'#d6b48f',eye:'#5aa9e6',nose:'#e9a0a0',ink:'#7a5a42',x:FS('#b8926d')},'cat_snow_lynx'],
  ['Spotted Tabby (Braun)',{fur:'#9a6a3f',ear:'#e7b9a0',eye:'#e2b93b',nose:'#c0705a',ink:'#4a2e1b',x:`<ellipse cx='60' cy='66' rx='14' ry='9' fill='#e4c7a3'/><g fill='#5b3a22'><circle cx='46' cy='30' r='2.8'/><circle cx='60' cy='25' r='2.8'/><circle cx='74' cy='30' r='2.8'/></g>`},'cat_spotted_brown'],
];
const mkDSvg=(o,s)=>`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 90'><path d='M24 24C10 26 8 52 16 64C26 62 30 40 30 30Z' fill='${o.ear}'/><path d='M96 24C110 26 112 52 104 64C94 62 90 40 90 30Z' fill='${o.ear}'/><path d='M22 90V50C22 30 36 16 60 16S98 30 98 50V90Z' fill='${o.fur}'/>${o.x||''}<ellipse cx='60' cy='70' rx='21' ry='15' fill='${o.snout}'/>${eyeSet(o,s)}<ellipse cx='60' cy='62' rx='7.5' ry='5' fill='${o.nose}'/><path d='M60 66v5M60 71q-6 5-12 2M60 71q6 5 12 2' fill='none' stroke='#3b2b22' stroke-width='2.4' stroke-linecap='round'/>${s=='happy'?`<path d='M55 75q5 11 10 0z' fill='#ee7f8e'/>`:''}</svg>`;
const mkD=(o,s)=>svgU(mkDSvg(o,s));
const DOGD=[
  ['Hund Golden',{fur:'#e0b36b',ear:'#b8823a',snout:'#f3dcb0',eye:'#4a2e1b',nose:'#2a2a2e'},'dog_golden'],
  ['Hund Schwarz-Weiß',{fur:'#2b2b33',ear:'#1c1c22',snout:'#fff',eye:'#8a5a2b',nose:'#111',ink:'#cfc6cf',x:`<path d='M54 17h12l3 32H51z' fill='#fff'/>`},'dog_bw'],
  ['Hund Schokobraun',{fur:'#6b4630',ear:'#4a2f1f',snout:'#c9a27e',eye:'#e2b93b',nose:'#1a1a1a',ink:'#e8d5c4'},'dog_choco'],
  ['Hund Grau-Weiß',{fur:'#9aa3b0',ear:'#6e7683',snout:'#f4f4f4',eye:'#5aa9e6',nose:'#2a2a2e',x:`<path d='M52 17h16l-3 24H55z' fill='#f4f4f4'/>`},'dog_gw'],
];
const ART=[...CATD.map(([n,o,k])=>[n,mk=>mkC(o,mk),k,'cat',mk=>mkCSvg(o,mk)]),...DOGD.map(([n,o,k])=>[n,mk=>mkD(o,mk),k,'dog',mk=>mkDSvg(o,mk)]),['Keine',null,'none','none',null]];
const ART_BY_KEY=Object.fromEntries(ART.map((a,i)=>[a[2],{idx:i,name:a[0],fn:a[1],key:a[2],sp:a[3],svg:a[4]}]));
const heroArtInfo=k=>k&&ART_BY_KEY[k]?ART_BY_KEY[k]:null;
const catState=(now=new Date())=>{const h=now.getHours();return h<5||h>=22?'sleep':h<11?'sleepy':h<17?'wake':'happy'};

/* ---------- Advents- & Kalender-Helfer ---------- */
function adventDates(year){
  const dec24=new Date(year,11,24);
  const a4=24-dec24.getDay();   // 4. Advent: letzter Sonntag vor dem 25.12. (18..24)
  return{advent1:a4-21,advent2:a4-14,advent3:a4-7,advent4:a4};
}
const seasonalOn=()=>!(PREFS&&PREFS.ui&&PREFS.ui.seasonal===false);
const snowPrefOn=()=>!(PREFS&&PREFS.ui&&PREFS.ui.snow===false);
const seasonalGiftDay=()=>(PREFS&&PREFS.ui&&Number(PREFS.ui.giftDay)===25)?25:24;

const HERO_PREVIEWS=[
  ['','Echtes Datum'],
  ['advent1','1. Dez. (Socke)'],
  ['advent2','2. Advent (leerer Baum)'],
  ['advent3','3. Advent (halb geschmückt)'],
  ['advent4','4. Advent (voll bestückt)'],
  ['gifts','Geschenketag'],
  ['postxmas','Nach Bescherung'],
  ['nye','Silvester (Feuerwerk)'],
  ['birthday','Tiergeburtstag'],
];

function previewDateFor(key,refNow){
  const base=refNow instanceof Date?refNow:new Date();
  const y=base.getFullYear(),h=base.getHours(),mi=base.getMinutes();
  const adv=adventDates(y),gd=seasonalGiftDay();
  const mk=(m,d)=>new Date(y,m-1,d,h,mi,0,0);
  if(key==='advent1')return mk(12,1);
  if(key==='advent2')return mk(12,adv.advent2);
  if(key==='advent3')return mk(12,adv.advent3);
  if(key==='advent4')return mk(12,adv.advent4);
  if(key==='gifts')return mk(12,gd);
  if(key==='postxmas')return mk(12,gd+1);
  if(key==='nye')return mk(12,31);
  if(key==='birthday')return mk(6,15);
  return base;
}

function heroNow(override){
  if(override instanceof Date)return override;
  if(typeof override==='string'&&override){
    const m=/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(override);
    if(m)return new Date(+m[1],+m[2]-1,+m[3],m[4]!=null?+m[4]:14,m[5]!=null?+m[5]:0,0,0);
    const parsed=new Date(override);
    if(!isNaN(parsed.getTime()))return parsed;
  }
  if(typeof window!=='undefined'&&window.__MM_DATE)return heroNow(window.__MM_DATE);
  const pv=(typeof S!=='undefined'&&S&&S.heroPrev)||'';
  if(pv)return previewDateFor(pv,new Date());
  return new Date();
}

/* ---------- Tiergeburtstage ---------- */
const isLeapYear=y=>(y%4===0&&y%100!==0)||y%400===0;
function birthdayPets(now){
  const list=typeof CATS!=='undefined'&&Array.isArray(CATS)?CATS:[];
  const prf=typeof PRF!=='undefined'&&PRF?PRF:{};
  const bds=(typeof HF!=='undefined'&&HF&&HF.birthdays)||{}
  const y=now.getFullYear(),mo=now.getMonth()+1,da=now.getDate();
  const leap=isLeapYear(y);
  return list.filter(c=>{
    const raw=bds[c.id]||(prf[c.id]||{}).birthday||'';
    const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
    if(!m)return false;
    const by=+m[1],bm=+m[2],bd=+m[3];
    if(y-by<1)return false;
    if(bm===mo&&bd===da)return true;
    if(bm===2&&bd===29&&!leap&&mo===2&&da===28)return true;
    return false;
  });
}

/* ---------- Header-Tier Auswahl (pro Tier mit Fallback auf bisherige Auswahl) ---------- */
let HI=null,HI_PET=null;
function petHeroKey(c){
  if(!c)return '';
  const p=(typeof PRF!=='undefined'&&PRF&&PRF[c.id])||{};
  return p.hero_art||'';
}
function defaultArtKeyForPet(c){
  const k=petHeroKey(c);
  if(k&&k!=='none'&&ART_BY_KEY[k]&&ART_BY_KEY[k].fn)return k;
  return c&&c.sp==='dog'?'dog_golden':'cat_cream';
}
function eligibleHeroPets(){
  if(PREFS&&PREFS.ui&&PREFS.ui.heroOff)return[];
  const list=typeof CATS!=='undefined'&&Array.isArray(CATS)?CATS:[];
  return list.filter(c=>petHeroKey(c)!=='none');
}
function pickNormalArtKey(){
  if(PREFS&&PREFS.ui&&PREFS.ui.heroOff)return 'none';
  const list=typeof CATS!=='undefined'&&Array.isArray(CATS)?CATS:[];
  const assigned=list.filter(c=>{const k=petHeroKey(c);return k&&k!=='none'&&ART_BY_KEY[k]&&ART_BY_KEY[k].fn});
  if(assigned.length){
    if(!assigned.some(c=>c.id===HI_PET))HI_PET=assigned[Math.random()*assigned.length|0].id;
    const chosen=assigned.find(c=>c.id===HI_PET)||assigned[0];
    return petHeroKey(chosen);
  }
  if(list.length&&list.every(c=>petHeroKey(c)==='none'))return 'none';
  const legacy=((PREFS&&PREFS.ui&&PREFS.ui.hs&&PREFS.ui.hs.length?PREFS.ui.hs:[PREFS&&PREFS.ui&&PREFS.ui.cat||0]).filter(i=>ART[i]));
  const ls=legacy.length?legacy:[0];
  if(!ls.includes(HI))HI=ls[Math.random()*ls.length|0];
  const a=ART[HI]||ART[0];
  return a?a[2]:'cat_cream';
}
function heroArt(){
  const sc=heroScene();
  return sc.petArtUri||'none';
}

/* ---------- Saisonale SVG-Illustrationen ---------- */
function svgFireplace(stockingDay){
  const sock=stockingDay?`<g class="hero-stocking" data-day="${stockingDay}">
    <path d="M24 22c-1 14-1 22-1 26c0 4-8 7-10 12c-2 5 3 10 9 9c8-1 14-5 15-12c1-7 0-21 1-35z" fill="#c83e37" stroke="#8d2420" stroke-width="1.3" stroke-linejoin="round"/>
    <path d="M13 60c-1 4 3 8 8 8c2 0 4-.5 5-1.2c-3-4-7-6.8-13-6.8z" fill="#fff6eb" opacity=".92"/>
    <path d="M35 45c-4 1-6 4-6 8c4 0 7-1.5 8-5z" fill="#fff6eb" opacity=".88"/>
    <rect x="21" y="18" width="20" height="8" rx="3.2" fill="#fff6eb" stroke="#e4cbb8" stroke-width="1.2"/>
    <circle cx="31" cy="18" r="2.2" fill="#d9a441"/>
    <text x="30.5" y="45" text-anchor="middle" font-family="Fraunces,Georgia,serif" font-size="${stockingDay>=10?'12.5':'13.5'}" font-weight="700" fill="#fff7ec">${stockingDay}</text>
  </g>`:'';
  return `<svg class="hero-fp-svg" viewBox="0 0 132 126" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="mmFireGlow" cx="50%" cy="75%" r="55%">
        <stop offset="0%" stop-color="#ffd670" stop-opacity=".85"/>
        <stop offset="55%" stop-color="#f28c38" stop-opacity=".42"/>
        <stop offset="100%" stop-color="#f28c38" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <!-- Kaminwand & Sims -->
    <rect x="18" y="24" width="106" height="102" rx="6" fill="#b4634c" opacity=".42"/>
    <g fill="#8c4432" opacity=".32">
      <rect x="24" y="34" width="22" height="8" rx="2"/><rect x="52" y="34" width="24" height="8" rx="2"/><rect x="82" y="34" width="26" height="8" rx="2"/>
      <rect x="34" y="48" width="24" height="8" rx="2"/><rect x="64" y="48" width="22" height="8" rx="2"/><rect x="92" y="48" width="22" height="8" rx="2"/>
      <rect x="22" y="64" width="16" height="9" rx="2"/><rect x="104" y="64" width="16" height="9" rx="2"/>
      <rect x="22" y="80" width="16" height="9" rx="2"/><rect x="104" y="80" width="16" height="9" rx="2"/>
      <rect x="22" y="96" width="16" height="9" rx="2"/><rect x="104" y="96" width="16" height="9" rx="2"/>
    </g>
    <!-- Kaminsims mit Tannengirlande -->
    <rect x="10" y="16" width="118" height="10" rx="4" fill="#9c6a4a" opacity=".78"/>
    <rect x="12" y="17" width="114" height="3.5" rx="2" fill="#cfa07a" opacity=".72"/>
    <path d="M16 17q16-6 32-1t34-1t38 1" fill="none" stroke="#2f6f46" stroke-width="5" stroke-linecap="round" opacity=".88"/>
    <circle cx="28" cy="14" r="2.2" fill="#d9453a"/><circle cx="62" cy="13" r="2.2" fill="#f2c14e"/><circle cx="96" cy="14" r="2.2" fill="#d9453a"/><circle cx="114" cy="15" r="2" fill="#f2c14e"/>
    <!-- Feuerstelle -->
    <path d="M40 126V74a31 28 0 0 1 62 0v52z" fill="#3a231c" opacity=".58"/>
    <ellipse cx="71" cy="108" rx="30" ry="22" fill="url(#mmFireGlow)" class="hero-fire"/>
    <path d="M56 122q6-18 15-24q6 9 4 16q5-5 8-12q7 10 4 20z" fill="#f2953a" opacity=".72" class="hero-fire"/>
    <path d="M62 123q4-11 9-15q5 6 4 15z" fill="#ffe184" opacity=".85" class="hero-fire"/>
    ${sock}
  </svg>`;
}

function svgTree(stage,withGifts){
  const st=Math.max(0,Math.min(14,stage|0));
  /* 14 tägliche Dekorationsschritte vom 2. Advent (0 = leer) bis 4. Advent (14 = voll bestückt inkl. Stern) */
  const decs=[
    `<path d="M20 82q22 8 44 0" fill="none" stroke="#f2c14e" stroke-width="2.2" stroke-linecap="round" opacity=".9"/>`,                                // 1: Girlande unten
    `<circle cx="25" cy="86" r="3.6" fill="#d9453a"/>`,                                                                                                // 2: rote Kugel u.l.
    `<circle cx="59" cy="87" r="3.6" fill="#f2c14e"/>`,                                                                                                // 3: goldene Kugel u.r.
    `<circle cx="31" cy="64" r="3.3" fill="#63a4e6"/>`,                                                                                                // 4: blaue Kugel m.l.
    `<g class="hero-candle"><rect x="41" y="76" width="2.6" height="6.5" rx="1" fill="#fff6eb"/><ellipse cx="42.3" cy="74.5" rx="1.6" ry="2.4" fill="#ffd15c"/></g>`, // 5: Kerze unten
    `<circle cx="55" cy="65" r="3.3" fill="#d9453a"/>`,                                                                                                // 6: rote Kugel m.r.
    `<path d="M25 60q17 6 34 0" fill="none" stroke="#f2c14e" stroke-width="2" stroke-linecap="round" opacity=".9"/>`,                                  // 7: Girlande mitte
    `<g class="hero-candle"><rect x="27" y="53" width="2.4" height="6" rx="1" fill="#fff6eb"/><ellipse cx="28.2" cy="51.6" rx="1.5" ry="2.2" fill="#ffd15c"/></g>`,    // 8: Kerze m.l.
    `<circle cx="42" cy="46" r="3.1" fill="#c06bc9"/>`,                                                                                                // 9: lila Kugel oben
    `<circle cx="50" cy="83" r="3.2" fill="#f0f4f8" stroke="#c8d2dc" stroke-width=".7"/>`,                                                             // 10: silberne Kugel
    `<g class="hero-candle"><rect x="55" y="54" width="2.4" height="6" rx="1" fill="#fff6eb"/><ellipse cx="56.2" cy="52.6" rx="1.5" ry="2.2" fill="#ffd15c"/></g>`,    // 11: Kerze m.r.
    `<circle cx="35" cy="41" r="2.9" fill="#f2c14e"/>`,                                                                                                // 12: goldene Kugel o.l.
    `<circle cx="49" cy="41" r="2.9" fill="#d9453a"/><g class="hero-candle"><rect x="41" y="32" width="2.2" height="5.5" rx="1" fill="#fff6eb"/><ellipse cx="42.1" cy="30.6" rx="1.4" ry="2" fill="#ffd15c"/></g>`, // 13: Kugel + Kerze oben
    `<g class="hero-star"><circle cx="42" cy="14" r="9" fill="#ffd66b" opacity=".28"/><path d="M42 5.5l2.3 5l5.4.6l-4 3.6l1.1 5.3l-4.8-2.7l-4.8 2.7l1.1-5.3l-4-3.6l5.4-.6z" fill="#ffd15c" stroke="#c98e1e" stroke-width=".8" stroke-linejoin="round"/></g>`, // 14: 4. Advent Stern
  ];
  const gifts=withGifts?`<g class="hero-tree-gifts">
    <g transform="translate(8,93)">
      <rect x="0" y="5" width="18" height="14" rx="2" fill="#d9453a"/>
      <rect x="7.5" y="5" width="3" height="14" fill="#f7d06b"/>
      <rect x="0" y="10" width="18" height="2.8" fill="#f7d06b"/>
      <path d="M9 5c-2.5-3.5-6-2.5-4.5 0M9 5c2.5-3.5 6-2.5 4.5 0" fill="none" stroke="#f7d06b" stroke-width="1.6" stroke-linecap="round"/>
    </g>
    <g transform="translate(27,96)">
      <rect x="0" y="4" width="16" height="12" rx="2" fill="#4f83c7"/>
      <rect x="6.6" y="4" width="2.8" height="12" fill="#fff5e6"/>
      <rect x="0" y="8.5" width="16" height="2.5" fill="#fff5e6"/>
      <path d="M8 4c-2-3-5-2-3.5 0M8 4c2-3 5-2 3.5 0" fill="none" stroke="#fff5e6" stroke-width="1.5" stroke-linecap="round"/>
    </g>
    <g transform="translate(55,94)">
      <rect x="0" y="5" width="17" height="13" rx="2" fill="#3f8f5f"/>
      <rect x="7" y="5" width="3" height="13" fill="#f2c14e"/>
      <rect x="0" y="10" width="17" height="2.6" fill="#f2c14e"/>
      <path d="M8.5 5c-2.2-3.2-5.4-2.2-4 0M8.5 5c2.2-3.2 5.4-2.2 4 0" fill="none" stroke="#f2c14e" stroke-width="1.5" stroke-linecap="round"/>
    </g>
  </g>`:'';
  return `<svg class="hero-tree-svg" viewBox="0 0 84 114" xmlns="http://www.w3.org/2000/svg" data-stage="${st}" data-gifts="${withGifts?1:0}" aria-hidden="true">
    <rect x="36" y="92" width="12" height="18" rx="2" fill="#7a4c30"/>
    <path d="M42 16L68 50H56L74 74H58L78 96H6L26 74H10L28 50H16Z" fill="#2c6b45" stroke="#1e4f32" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M42 16L58 46H26Z" fill="#347b50" opacity=".65"/>
    <path d="M42 36L64 70H20Z" fill="#2d6e47" opacity=".5"/>
    ${decs.slice(0,st).join('')}
    ${gifts}
  </svg>`;
}

function svgBirthdayGift(){
  return `<svg class="hero-bday-svg" viewBox="0 0 58 60" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g class="hero-confetti">
      <circle cx="11" cy="11" r="2.2" fill="#f2c14e"/><circle cx="48" cy="9" r="2" fill="#e56b6f"/>
      <circle cx="29" cy="6" r="1.8" fill="#5aa9e6"/><rect x="40" y="16" width="4" height="2" rx="1" transform="rotate(28 42 17)" fill="#6ec493"/>
      <rect x="14" y="18" width="4" height="2" rx="1" transform="rotate(-24 16 19)" fill="#c06bc9"/>
    </g>
    <rect x="9" y="29" width="40" height="27" rx="4" fill="#d95d4a" stroke="#a63c2d" stroke-width="1.3"/>
    <rect x="6" y="22" width="46" height="9" rx="3" fill="#e8735f" stroke="#a63c2d" stroke-width="1.3"/>
    <rect x="25.5" y="22" width="7" height="34" fill="#f7d06b"/>
    <rect x="9" y="40" width="40" height="5.5" fill="#f7d06b"/>
    <path d="M29 22c-5-8-14-7-11 0c1.4 3 7 1.5 11 0zM29 22c5-8 14-7 11 0c-1.4 3-7 1.5-11 0z" fill="#f7d06b" stroke="#c89226" stroke-width="1.2" stroke-linejoin="round"/>
    <circle cx="29" cy="22" r="3" fill="#ffd97a" stroke="#c89226" stroke-width="1.1"/>
  </svg>`;
}

function svgFireworks(){
  const burst=(cx,cy,r,c1,c2,cls)=>{
    let rays='';
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,x1=cx+Math.cos(a)*(r*.26),y1=cy+Math.sin(a)*(r*.26),x2=cx+Math.cos(a)*r,y2=cy+Math.sin(a)*r;
      const sx=cx+Math.cos(a+.26)*(r*.68),sy=cy+Math.sin(a+.26)*(r*.68);
      rays+=`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${i%2?c2:c1}" stroke-width="2.1" stroke-linecap="round"/>`+
            `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="1.5" fill="${i%2?c1:c2}"/>`;
    }
    return`<g class="fw-burst ${cls}"><circle cx="${cx}" cy="${cy}" r="${(r*.22).toFixed(1)}" fill="${c2}" opacity=".75"/>${rays}</g>`;
  };
  return `<svg class="hero-fw-svg" viewBox="0 0 280 132" preserveAspectRatio="xMaxYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g class="fw-stars" fill="#fff3c4">
      <circle cx="24" cy="20" r="1.5"/><circle cx="72" cy="16" r="1.2"/><circle cx="118" cy="28" r="1.4"/>
      <circle cx="145" cy="96" r="1.2"/><circle cx="262" cy="22" r="1.6"/><circle cx="192" cy="112" r="1.3"/>
      <path d="M52 38l1.6 3.5l3.5 1.6l-3.5 1.6l-1.6 3.5l-1.6-3.5l-3.5-1.6l3.5-1.6z" opacity=".8"/>
      <path d="M168 18l1.3 2.8l2.8 1.3l-2.8 1.3l-1.3 2.8l-1.3-2.8l-2.8-1.3l2.8-1.3z" opacity=".85"/>
    </g>
    <path d="M148 132q10-34 28-64" fill="none" stroke="#ffd166" stroke-width="1.3" stroke-dasharray="3 4" opacity=".55"/>
    <path d="M236 132q-6-28-8-46" fill="none" stroke="#90d5ff" stroke-width="1.3" stroke-dasharray="3 4" opacity=".5"/>
    ${burst(214,44,32,'#ffd166','#ff7b54','fw-1')}
    ${burst(148,58,24,'#7dd3fc','#f472b6','fw-2')}
    ${burst(250,86,21,'#a7f3d0','#fde047','fw-3')}
  </svg>`;
}

/* ---------- Gesamte Hero-Szene berechnen ---------- */
function heroScene(opts){
  const o=opts||{};
  const previewKey=o.preview!=null?o.preview:((typeof S!=='undefined'&&S&&S.heroPrev)||'');
  const now=o.now?heroNow(o.now):(previewKey?previewDateFor(previewKey,new Date()):heroNow());
  const seas=o.forceSeasonal!=null?!!o.forceSeasonal:seasonalOn();
  const giftDay=o.giftDay!=null?o.giftDay:seasonalGiftDay();
  const m=now.getMonth()+1,d=now.getDate(),y=now.getFullYear();
  const adv=adventDates(y);
  const elig=eligibleHeroPets();
  const rawBPets=previewKey==='birthday'
    ?(elig.length?[elig[0]]:[{id:0,name:'',sp:'cat'}])
    :birthdayPets(now).filter(c=>petHeroKey(c)!=='none');
  const isNye=seas&&m===12&&d===31&&previewKey!=='birthday';
  const isDec=seas&&m===12&&d>=1&&d<=30;
  const isChristmas=isDec&&d>=24&&d<=26;
  const stockingDay=isDec&&d<=giftDay?d:null;
  const showTree=isDec&&d>=adv.advent2;
  const treeStage=showTree?Math.max(0,Math.min(14,d-adv.advent2)):null;
  const hasTreeGifts=showTree&&d===giftDay;
  const isBirthday=seas&&!isNye&&rawBPets.length>0&&!(PREFS&&PREFS.ui&&PREFS.ui.heroOff);
  const snowActive=snowPrefOn()&&((m===12&&d>=15&&d<=31)||['advent4','gifts','postxmas','nye'].includes(previewKey));
  const state=catState(now);

  let petArtKey='none',bdayPet=null,bgPets=[],xmasTreePets=[];
  if(!isNye){
    if(isBirthday){
      if(!rawBPets.some(c=>c.id===HI_PET))HI_PET=rawBPets[Math.random()*rawBPets.length|0].id;
      bdayPet=rawBPets.find(c=>c.id===HI_PET)||rawBPets[0];
      petArtKey=defaultArtKeyForPet(bdayPet);
      bgPets=elig.filter(c=>c.id!==bdayPet.id).slice(0,4).map(c=>{
        const k=defaultArtKeyForPet(c),inf=heroArtInfo(k);
        return inf&&inf.svg?{id:c.id,name:c.name,key:k,svg:inf.svg(state)}:null;
      }).filter(Boolean);
    }else if(isChristmas&&elig.length>0){
      xmasTreePets=elig.slice(0,4).map(c=>{
        const k=defaultArtKeyForPet(c),inf=heroArtInfo(k);
        return inf&&inf.svg?{id:c.id,name:c.name,key:k,svg:inf.svg(state)}:null;
      }).filter(Boolean);
      petArtKey=xmasTreePets[0]?xmasTreePets[0].key:'none';
    }else{
      petArtKey=pickNormalArtKey();
    }
  }
  const info=heroArtInfo(petArtKey);
  const petArtUri=(!isNye&&info&&info.fn)?info.fn(state):'none';
  const petArtSvg=(!isNye&&!xmasTreePets.length&&info&&info.svg)?info.svg(state):'';
  const hasPet=!!petArtSvg||xmasTreePets.length>0;

  let html='';
  const cls=['hero'];
  if(isNye){
    cls.push('hero-nye');
    html=`<div class="hero-scene hero-scene-nye" aria-hidden="true">${svgFireworks()}</div>`;
  }else if(isDec||isBirthday||hasPet){
    if(isDec)cls.push('hero-dec');
    if(showTree)cls.push('hero-has-tree');
    if(isBirthday)cls.push('hero-bday');
    if(bgPets.length)cls.push('hero-multi-bg');
    if(xmasTreePets.length)cls.push('hero-xmas-pets');
    const parts=[];
    if(isDec)parts.push(`<div class="hero-fp">${svgFireplace(stockingDay)}</div>`);
    if(showTree)parts.push(`<div class="hero-tree">${svgTree(treeStage,hasTreeGifts)}</div>`);
    if(xmasTreePets.length){
      parts.push(`<div class="hero-tree-pets">${xmasTreePets.map((p,i)=>`<div class="hero-bg-pet hero-xmas-pet hero-xmas-p${i}" data-pet-id="${p.id}" data-art="${p.key}">${p.svg}</div>`).join('')}</div>`);
    }
    if(bgPets.length){
      parts.push(`<div class="hero-bg-pets">${bgPets.map((p,i)=>`<div class="hero-bg-pet hero-bg-p${i}" data-pet-id="${p.id}" data-art="${p.key}">${p.svg}</div>`).join('')}</div>`);
    }
    if(isBirthday)parts.push(`<div class="hero-bday-gift">${svgBirthdayGift()}</div>`);
    if(petArtSvg)parts.push(`<div class="hero-pet" data-art="${petArtKey}">${petArtSvg}</div>`);
    html=`<div class="hero-scene" aria-hidden="true">${parts.join('')}</div>`;
  }
  const hasArt=isNye||isDec||isBirthday||hasPet;
  return{
    html,cls:cls.join(' '),hasArt,petArtUri,petArtKey,hasPet,
    isNye,isDec,isChristmas,stockingDay,showTree,treeStage,hasTreeGifts,
    isBirthday,bdayPet,bgPets,xmasTreePets,snowActive,previewKey,date:now,advent:adv,giftDay,
  };
}

/* ---------- Schneefall-Overlay (Mitte bis Ende Dezember) ---------- */
const SNOW_FLAKES=[
  [4,11,0,9.5,14],[9,9,-3.2,12.2,10],[14,13,-6.1,10.8,18],[19,8,-1.5,13.5,12],
  [24,12,-8.4,9.8,16],[29,10,-4.7,11.6,11],[34,14,-2.1,10.2,19],[39,8,-7.3,14.1,10],
  [44,12,-5.0,9.4,15],[49,9,-9.2,12.8,12],[54,13,-1.8,10.6,17],[59,8,-6.6,13.2,10],
  [64,11,-3.9,11.1,14],[69,14,-8.1,9.6,18],[74,9,-0.8,12.6,11],[79,12,-5.4,10.4,16],
  [84,8,-7.8,13.8,11],[89,13,-2.7,9.9,17],[94,10,-6.2,11.9,13],[97,9,-4.1,12.9,10],
];
function syncSnowOverlay(active){
  if(typeof document==='undefined'||!document.body)return;
  let el=document.getElementById('snow');
  if(!active){if(el)el.remove();return}
  if(!el){
    el=document.createElement('div');
    el.id='snow';
    el.setAttribute('aria-hidden','true');
    el.innerHTML=SNOW_FLAKES.map(([left,sz,del,dur,drift])=>
      `<i class="sf" style="left:${left}%;font-size:${sz}px;animation-duration:${dur}s;animation-delay:${del}s;--dx:${drift}px">❄</i>`
    ).join('');
    document.body.appendChild(el);
  }
}
