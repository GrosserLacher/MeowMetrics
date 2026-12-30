/* app.js – Rendering, Navigation, Ereignisse, Sprache, Anmeldung, Start */
const SUBTITLE={today:'',hist:'Tagebuch',pets:'Tiere',more:'Mehr'};
const histOn=()=>histKinds().length>0||ft('stats')||ft('report');
const navTabs=()=>[['today','Heute','home'],histOn()?['hist','Tagebuch','list']:null,'fab',['pets','Tiere','paw'],['more','Mehr','more']].filter(Boolean);
const PWA=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const APPSHELL=/MeowMetricsApp/.test(navigator.userAgent);   // läuft in der Android-App: immer die PWA-Ansicht (untere Leiste)
const CK=[['bg','Hintergrund'],['card','Karten'],['nav','Menüleiste'],['ink','Text'],['mut','Zweittext'],['acc','Akzent / Buttons'],['onacc','Text auf Akzent'],['line','Linien & Rahmen'],['hg1','Header-Verlauf Start'],['hg2','Header-Verlauf Ende'],['good','Bewertung gut'],['ok','Bewertung okay'],['bad','Bewertung schlecht / Warnung']],SOFT={acc:'accs',good:'goods',ok:'oks',bad:'bads'};
const FHL=['Fraunces','Playfair Display','Lora','Georgia','Poppins','Inter','system-ui'],FBL=['Inter','DM Sans','Nunito','Poppins','system-ui'];
const isDark=()=>{const r=document.documentElement;return r.dataset.theme?r.dataset.theme=='dark':matchMedia('(prefers-color-scheme:dark)').matches};
const loadFont=n=>{if(n=='Georgia'||n=='system-ui'||document.getElementById('f-'+n))return;const l=document.createElement('link');l.id='f-'+n;l.rel='stylesheet';l.href='https://fonts.googleapis.com/css2?family='+n.replace(/ /g,'+')+':wght@400;500;600;700&display=swap';document.head.append(l)};
const fam=n=>`'${n}',${/Fraunces|Playfair|Lora|Georgia/.test(n)?'Georgia,serif':'system-ui,sans-serif'}`;
const navColor=()=>{const U=PREFS.ui,cs=getComputedStyle(document.documentElement),c=(cs.getPropertyValue('--nav')||cs.getPropertyValue('--card')).trim();return U.tc||(/^#[0-9a-f]{6}$/i.test(c)?c:(isDark()?'#241c18':'#fffdfa'))};
function applyTheme(){const r=document.documentElement,st=r.style,U=PREFS.ui;
  if(PREFS.theme&&PREFS.theme!='auto')r.dataset.theme=PREFS.theme;else delete r.dataset.theme;
  CK.forEach(([k])=>st.removeProperty('--'+k));['accs','goods','oks','bads'].forEach(k=>st.removeProperty('--'+k));
  Object.entries(U[isDark()?'dark':'light']||{}).forEach(([k,v])=>{st.setProperty('--'+k,v);if(SOFT[k])st.setProperty('--'+SOFT[k],`color-mix(in srgb,${v} 16%,var(--card))`)});
  ['fh','fb'].forEach(k=>{if(U[k]){loadFont(U[k]);st.setProperty('--'+k,fam(U[k]))}else st.removeProperty('--'+k)});
  document.body.style.fontSize=(U.fs||15)+'px';
  r.classList.toggle('pwa',APPSHELL||U.view=='pwa'||(U.view!='web'&&PWA));
  const m=document.querySelector('meta[name=theme-color]');if(m)m.setAttribute('content',navColor());
  if(window.MMNative&&MMNative.setBars)try{MMNative.setBars(isDark())}catch(e){}}
const SCROLL_POS=Object.create(null);
const scrollKey=()=>S.tab=='hist'&&(S.hist=='list'||S.hist=='gallery')?'hist:'+S.hist:'';
function saveScrollPos(){const k=scrollKey();if(k)SCROLL_POS[k]=window.scrollY||document.documentElement.scrollTop||0}
function resetScrollPos(k){if(k)SCROLL_POS[k]=0;window.scrollTo(0,0)}
function haptic(kind='selection'){
  if(PREFS&&(PREFS.haptics===false||PREFS.haptics===0))return;
  try{if(typeof matchMedia=='function'&&matchMedia('(prefers-reduced-motion:reduce)').matches)return}catch(_){}
  try{if(window.MMNative&&typeof MMNative.haptic=='function'){MMNative.haptic(kind);return}}catch(_){}
  try{if(typeof navigator!='undefined'&&typeof navigator.vibrate=='function')navigator.vibrate(kind=='selection'?10:12)}catch(_){}
}
A.tab=d=>{saveScrollPos();if(d.v&&d.v!==S.tab)haptic('selection');S.tab=d.v;S.pet=null;S.np=null;S.more='';S.sh=null};
A.lang=()=>{const ks=Object.keys((window.I18N||{}).languages||{de:1});setLang(ks[(ks.indexOf(LANG)+1)%ks.length])};

const syncBadge=()=>SYNCING?'<span class="syncb ok">Synchronisiere …</span>':(OFFLINE||PENDING)?`<button class="syncb ${OFFLINE?'bad':'ok'}" data-a="syncnow">${OFFLINE?'Offline':'Sync'}${PENDING?' · '+PENDING+' ausstehend':''}</button>`:'';
let LAST_MAIN_VK='',LAST_SUB_VK='',LAST_APP_HTML=null;
function render(){
  if(!ME||typeof document==='undefined'||!document)return;
  if(S.tab=='hist'&&!histOn())S.tab='today';
  const tabs=navTabs();
  $('#top').innerHTML=`<div class="topbar"><div class="brand">${S.tab=='today'?`<span class="logo">${ico('paw',18)}</span><b>${esc(window.APP_NAME||'')}</b>`:`<b>${SUBTITLE[S.tab]}</b>`}</div><div class="row nowrap">${syncBadge()}${iconBtn('togtheme','theme','Hell/Dunkel wechseln')}<button class="ib txt" data-a="lang" aria-label="Sprache">${LANG.toUpperCase()}</button></div></div>`;
  const a=$('#app');
  const hs=typeof heroScene=='function'?heroScene():{hasArt:false,petArtUri:'none',snowActive:false};
  if(typeof syncSnowOverlay=='function')syncSnowOverlay(hs.snowActive);
  a.style.setProperty('--catimg',S.tab=='today'?hs.petArtUri:'none');
  const mainVk=[S.tab,S.pet,S.more,!!S.np].join('|');
  const subVk=[S.hist,S.pt,S.invTab,S.ck].join('|');
  const mainChanged=mainVk!==LAST_MAIN_VK,subChanged=!mainChanged&&subVk!==LAST_SUB_VK;
  LAST_MAIN_VK=mainVk;LAST_SUB_VK=subVk;
  const html={today:vToday,hist:vHist,pets:vPets,more:vMore}[S.tab]();
  const baseCls=(S.tab=='today'&&!hs.hasArt?'nocat ':'')+'view';
  if(html!==LAST_APP_HTML||mainChanged||subChanged){
    LAST_APP_HTML=html;
    if(mainChanged&&a.classList.contains('anim')){a.classList.remove('anim');void a.offsetWidth}
    a.className=baseCls+(mainChanged?' anim':'');
    a.innerHTML=html;
    if(subChanged){const sv=a.querySelector('.subview');if(sv)sv.classList.add('anim')}
    $$('.cpv').forEach(e=>{const x=e.dataset.k&&typeof heroArtInfo=='function'?heroArtInfo(e.dataset.k):ART[+e.dataset.i];const fn=x&&(x.fn||x[1]);if(fn)e.style.backgroundImage=fn(e.dataset.s||'wake')});
  }else{
    a.className=baseCls;
    const sv=a.querySelector('.subview.anim');if(sv)sv.classList.remove('anim');
  }
  if(mainChanged||subChanged){const sk=scrollKey();window.scrollTo(0,sk?(SCROLL_POS[sk]||0):0)}
  const canAdd=menuTiles().length>0&&CATS.length>=0;
  $('#nav').innerHTML=`<div class="navi">${tabs.map(t=>t=='fab'?(canAdd?`<button class="fab" data-a="addmenu" aria-label="Aktionen">${ico('plus',28)}<span>Aktionen</span></button>`:'<span class="fabgap"></span>'):`<button class="${S.tab==t[0]?'on':''}" data-a="tab" data-v="${t[0]}" aria-label="${t[1]}">${ico(t[2],22)}<span>${t[1]}</span></button>`).join('')}</div>`;
  renderSheet();renderDlg();renderWizard();xoRender();renderLb();syncHistory()}

/* ---------- Zurück (Android-Taste, Browser-Zurück): erst im App-Zustand zurück, am Start verlassen ---------- */
const atRoot=()=>!(S.lb||S.dlg||(typeof XO!='undefined'&&XO)||S.sh||S.np||S.pet!=null||S.more||S.tab!='today');
function backStep(){
  if(CROPCANCEL){CROPCANCEL();return true}
  if(S.lb){S.lb=null;return true}
  if(S.dlg){A.dno();return true}
  if(typeof XO!='undefined'&&XO){XO=null;return true}
  if(S.sh){A.shclose();return true}
  saveScrollPos();
  if(S.np){S.np=null;return true}
  if(S.pet!=null){S.pet=null;S.em=null;return true}
  if(S.more){S.more='';return true}
  if(S.tab!='today'){S.tab='today';return true}
  return false}
/* Solange der Zustand nicht am Start ist, liegt genau ein zusätzlicher Verlaufseintrag auf dem Stapel. */
let EXTRA=false,IGNPOP=false;
function syncHistory(){
  const root=atRoot();
  if(!root&&!EXTRA){history.pushState({mm:1},'');EXTRA=true}
  else if(root&&EXTRA){EXTRA=false;IGNPOP=true;history.back()}}
window.addEventListener('popstate',()=>{
  if(IGNPOP){IGNPOP=false;return}
  EXTRA=false;
  if(backStep())render()});

/* ---------- Ereignisse ---------- */
let OPEN_CMENU=null;
function closeCardMenu(except){
  if(OPEN_CMENU&&OPEN_CMENU!==except){
    OPEN_CMENU.classList.remove('open');
    const b=OPEN_CMENU.querySelector('.card-menu-btn'),m=OPEN_CMENU.querySelector('.card-menu'),sw=OPEN_CMENU.closest('.swipe-wrap');
    if(b)b.setAttribute('aria-expanded','false');if(m)m.hidden=true;if(sw)sw.classList.remove('menu-open');
    OPEN_CMENU=null;
  }
}
A.cmenu=(d,el)=>{
  const wrap=el&&el.closest('.card-menu-wrap');if(!wrap)return false;
  const opening=!wrap.classList.contains('open');
  closeCardMenu(wrap);
  const m=wrap.querySelector('.card-menu'),sw=wrap.closest('.swipe-wrap');
  wrap.classList.toggle('open',opening);
  el.setAttribute('aria-expanded',opening?'true':'false');
  if(m)m.hidden=!opening;
  if(sw)sw.classList.toggle('menu-open',opening);
  OPEN_CMENU=opening?wrap:null;
  return false;
};
document.addEventListener('click',e=>{
  if(OPEN_CMENU&&!e.target.closest('.card-menu-wrap'))closeCardMenu();
  if(SWIPE_OPEN_EL&&!e.target.closest('.swipe-acts'))closeOpenSwipe();
  const t=e.target.closest('[data-a]');if(!t||t.disabled)return;
  if(t.dataset.a!=='cmenu'&&OPEN_CMENU)closeCardMenu();
  const f=A[t.dataset.a];if(!f)return;if(f(t.dataset,t)!==false)render();
});

/* ---------- Touch-Wischen auf Verlaufs-Einträgen (Getrennt / Linkswisch-Drawer / Aus) ---------- */
const SWIPE_MAX=112,SWIPE_THRESH=72,SWIPE_DRAWER_MAX=148,SWIPE_DRAWER_THRESH=64,SWIPE_DEAD=10;
let SW_STATE=null,SWIPE_OPEN_EL=null;
function setSwipeDrawer(wrap,px,open){
  const fg=wrap&&wrap.querySelector('.card.item'),actsEl=wrap&&wrap.querySelector('.swipe-acts');
  if(fg)fg.style.transform=px?`translate3d(${px}px,0,0)`:'';
  if(wrap)wrap.classList.toggle('is-open',!!open);
  if(actsEl)actsEl.setAttribute('aria-hidden',open?'false':'true');
}
function closeOpenSwipe(except){
  if(SWIPE_OPEN_EL&&SWIPE_OPEN_EL!==except){setSwipeDrawer(SWIPE_OPEN_EL,0,false);SWIPE_OPEN_EL=null}
}
document.addEventListener('touchstart',e=>{
  if(!e.touches||e.touches.length!==1)return;
  const wrap=e.target.closest('.swipe-wrap');
  if(!wrap||wrap.classList.contains('sw-off')){closeOpenSwipe();SW_STATE=null;return}
  if(e.target.closest('.card-menu-wrap,.swipe-acts'))return;
  const mode=typeof swipeMode=='function'?swipeMode():'split';
  if(mode==='off'){closeOpenSwipe();SW_STATE=null;return}
  closeCardMenu();
  if(mode==='drawer'){
    closeOpenSwipe(wrap);
    const startOff=wrap.classList.contains('is-open')?-SWIPE_DRAWER_MAX:0;
    SW_STATE={mode,wrap,sx:e.touches[0].clientX,sy:e.touches[0].clientY,startOff,off:startOff,dir:'',ticked:startOff<=-SWIPE_DRAWER_THRESH};
    return;
  }
  const actR=typeof swipeAct=='function'?swipeAct('right'):'edit';
  const actL=typeof swipeAct=='function'?swipeAct('left'):'del';
  if(actR==='none'&&actL==='none'){SW_STATE=null;return}
  SW_STATE={mode:'split',wrap,sx:e.touches[0].clientX,sy:e.touches[0].clientY,startOff:0,off:0,dir:'',actR,actL,ticked:false};
},{passive:true});
document.addEventListener('touchmove',e=>{
  if(!SW_STATE||!e.touches||e.touches.length!==1)return;
  const dx=e.touches[0].clientX-SW_STATE.sx,dy=e.touches[0].clientY-SW_STATE.sy;
  if(!SW_STATE.dir){
    if(Math.abs(dx)<SWIPE_DEAD&&Math.abs(dy)<SWIPE_DEAD)return;
    SW_STATE.dir=Math.abs(dx)>Math.abs(dy)?'h':'v';
    if(SW_STATE.dir==='h')SW_STATE.wrap.classList.add('swiping');
  }
  if(SW_STATE.dir!=='h')return;
  e.preventDefault();
  if(SW_STATE.mode==='drawer'){
    const next=Math.max(-SWIPE_DRAWER_MAX,Math.min(0,SW_STATE.startOff+dx));
    SW_STATE.off=next;
    if(!SW_STATE.ticked&&next<=-SWIPE_DRAWER_THRESH){SW_STATE.ticked=true;haptic('selection')}
    else if(SW_STATE.ticked&&next>-SWIPE_DRAWER_THRESH+12){SW_STATE.ticked=false}
    const fg=SW_STATE.wrap.querySelector('.card.item');
    if(fg)fg.style.transform=`translate3d(${next}px,0,0)`;
    return;
  }
  const minX=SW_STATE.actL==='none'?0:-SWIPE_MAX;
  const maxX=SW_STATE.actR==='none'?0:SWIPE_MAX;
  const next=Math.max(minX,Math.min(maxX,dx));
  SW_STATE.off=next;
  const ready=(next>=SWIPE_THRESH&&SW_STATE.actR!=='none')||(next<=-SWIPE_THRESH&&SW_STATE.actL!=='none');
  SW_STATE.wrap.classList.toggle('sw-ready',ready);
  if(ready&&!SW_STATE.ticked){SW_STATE.ticked=true;haptic('selection')}
  else if(!ready&&SW_STATE.ticked){SW_STATE.ticked=false}
  const fg=SW_STATE.wrap.querySelector('.card.item');
  if(fg)fg.style.transform=next?`translate3d(${next}px,0,0)`:'';
},{passive:false});
function endSwipe(){
  if(!SW_STATE)return;
  const st=SW_STATE;SW_STATE=null;
  st.wrap.classList.remove('swiping','sw-ready');
  if(st.dir!=='h')return;
  if(st.mode==='drawer'){
    const open=st.off<=-SWIPE_DRAWER_THRESH;
    setSwipeDrawer(st.wrap,open?-SWIPE_DRAWER_MAX:0,open);
    SWIPE_OPEN_EL=open?st.wrap:null;
    return;
  }
  const fg=st.wrap.querySelector('.card.item');
  if(fg)fg.style.transform='';
  const k=st.wrap.dataset.swK,id=st.wrap.dataset.swId;
  let act='none';
  if(st.off>=SWIPE_THRESH&&st.actR!=='none')act=st.actR;
  else if(st.off<=-SWIPE_THRESH&&st.actL!=='none')act=st.actL;
  if(act==='edit'&&A.edit){A.edit({k,id});render()}
  else if(act==='del'&&A.del){A.del({k,id},st.wrap)}
}
document.addEventListener('touchend',endSwipe,{passive:true});
document.addEventListener('touchcancel',endSwipe,{passive:true});
document.addEventListener('input',e=>{const t=e.target;
  if(t.dataset.catqty&&S.sh){S.sh.catPortions=S.sh.catPortions||{};S.sh.catPortions[t.dataset.catqty]=t.value;
    const p=$('#feed-inv-prev');if(p&&typeof feedInvPreviewHtml=='function')p.innerHTML=feedInvPreviewHtml(S.sh);
    const fb=$('#fsave-btn');if(fb){const okPort=!feedShowQty(S.sh)||feedCatPortionsCheck(S.sh).valid;
      const okBase=S.sh.t=='rep'?true:(Object.keys(S.sh.sel||{}).length&&S.sh.food&&S.sh.food!='new'&&S.sh.man!='new');fb.disabled=!!S.sh.saving||!okBase||!okPort}
    return}
  if(t.dataset.b&&t.type!='checkbox'&&t.tagName!='SELECT'){setPath(t.dataset.b,t.value);
  if(t.dataset.pid&&S.sh&&S.sh.t=='purchase'){const it=invItem(t.dataset.pid),el=$('#purch-prev-'+t.dataset.pid),qH=parseDecH(t.value);
    if(el&&it){const curH=Math.round((Number(it.current_stock)||0)*100);el.innerHTML=qH!=null&&qH>0?`<small>Vorschau: <b>${esc(fmtStk(curH/100))} → ${esc(fmtStk((curH+qH)/100))}</b></small>`:''}
    const ftEl=$('#purch-foot');if(ftEl&&typeof purchaseFootHtml=='function')ftEl.innerHTML=purchaseFootHtml(S.sh)}
  else if(t.dataset.b=='invEdit.corr'&&S.invEdit){const it=invItem(S.invEdit.id),corrH=parseDecH(t.value),el=$('#inv-corr-prev'),cb=$('#inv-corr-btn');
    if(el&&it){if(corrH!=null){const curH=Math.round((Number(it.current_stock)||0)*100),mode=S.invEdit.mode||'target',nextH=mode=='target'?Math.max(0,corrH):Math.max(0,curH+corrH);
      el.innerHTML=`<div class="infobox" style="margin-top:8px">Vorschau Bestand: <b>${esc(fmtStk(curH/100))} → ${esc(fmtStk(nextH/100))}</b>${mode=='delta'&&curH+corrH<0?' (wird bei 0 gekappt)':''}</div>`}else el.innerHTML=''}
    if(cb)cb.disabled=!!S.invEdit.busy||corrH==null}
  else if(t.id=='invq'||t.id=='pq'){const id=t.id,pos=t.selectionStart;render();const nx=$('#'+id);if(nx){nx.focus();if(pos!=null)try{nx.setSelectionRange(pos,pos)}catch(_){}}}
}});
document.addEventListener('change',e=>{const t=e.target,d=t.dataset;
  if((t.id=='ximg'||t.id=='xcam')&&S.sh){const s=S.sh,fl=[...t.files];t.value='';
    (async()=>{const single=s.t=='evomit'||s.ty=='vomit',lim=single?1:Math.max(0,4-s.files.length),pick=fl.slice(0,lim),out=[];
      for(let i=0;i<pick.length;i++){const f=await cropPhoto(pick[i],pick.length>1?(LANG=='en'?`Photo ${i+1} of ${pick.length}`:`Foto ${i+1} von ${pick.length}`):'');if(f)out.push(f)}
      if(S.sh!==s||!out.length)return;
      if(s.t=='evomit'){s.files=out.slice(0,1)}
      else if(s.ty=='vomit'){s.pv.forEach(u=>URL.revokeObjectURL(u));s.files=out.slice(0,1);s.pv=s.files.map(f=>URL.createObjectURL(f))}
      else{out.forEach(f=>{s.files.push(f);s.pv.push(URL.createObjectURL(f))});if(fl.length>lim)toast('Maximal 4 Fotos pro Eintrag')}
      render()})();return}
  if(t.id=='phcam'||t.id=='phpick'){const f=t.files[0],pid=S.pet;t.value='';if(f&&pid!=null)cropPhoto(f,'').then(b=>{if(b)uploadPetPhoto(pid,b)});return}
  if(d.b){setPath(d.b,t.type=='checkbox'?t.checked:t.value);if(d.ch&&A[d.ch])A[d.ch](t.value,t);if('r' in d||d.ch)render();return}
  if(d.e&&E[d.e]){E[d.e](t);render();return}
  if('hd' in d){HD=t.checked;PREFS.hd=HD?1:0;applyHide();savePrefs();resetScrollPos('hist:list');render();return}
  if(d.xo&&XO)XO.sel[d.xo]=t.checked});
A.pdrink=T(async v=>{await API('PUT','/api/default-drink',{name:v})});
document.addEventListener('input',e=>{const t=e.target,d=t.dataset;
  if(d.col){PREFS.ui.preset='custom';const m=isDark()?'dark':'light';PREFS.ui[m]=PREFS.ui[m]||{};PREFS.ui[m][d.col]=t.value;applyTheme();savePrefs()}
  else if(d.fs!==undefined){PREFS.ui.fs=+t.value;const o=$('#fso');if(o)o.textContent=t.value+'px';applyTheme();savePrefs()}
  else if(d.tc!==undefined){PREFS.ui.tc=t.value;applyTheme();savePrefs()}});
/* Vollbild-Ansicht für Fotos */
A.zoom=(d,t)=>{const g=t.closest('.card,.panel')||document,l=[...g.querySelectorAll('[data-a=zoom]')].map(e=>e.dataset.src);S.lb={list:l,i:Math.max(0,l.indexOf(d.src))}};
A.lbc=()=>{S.lb=null};A.lbp=()=>{const l=S.lb;l.i=(l.i-1+l.list.length)%l.list.length};A.lbnx=()=>{const l=S.lb;l.i=(l.i+1)%l.list.length};
let lbOn=false,lbSrc='';
function renderLb(){const el=$('#lb'),l=S.lb;
  if(!l){lbOn=false;lbSrc='';el.className='';el.innerHTML='';return}
  const src=l.list[l.i]||'',fresh=!lbOn,swap=lbOn&&src!==lbSrc;
  if(!fresh&&!swap)return;
  lbOn=true;lbSrc=src;el.className=fresh?'on fresh':'on';const n=l.list.length;
  el.innerHTML=`<div class="lbbg" data-a="lbc"></div><button class="lbx" data-a="lbc" aria-label="Schließen">${ico('x',24)}</button>${n>1?`<button class="lbn l" data-a="lbp" aria-label="Zurück">${ico('back',28)}</button><button class="lbn r" data-a="lbnx" aria-label="Weiter">${ico('chev',28)}</button><div class="lbc">${l.i+1} / ${n}</div>`:''}<img${swap?' class="lb-swap"':''} src="${esc(src)}" alt="Foto">`;lbBind(el,l)}
document.addEventListener('keydown',e=>{if(!S.lb)return;if(e.key=='ArrowLeft'){A.lbp();render()}else if(e.key=='ArrowRight'){A.lbnx();render()}},true);
document.addEventListener('keydown',e=>{if(e.key=='Escape'){if(OPEN_CMENU){closeCardMenu();return}if(S.lb){S.lb=null;render();return}if(S.dlg)A.dno();else if(S.sh){A.shclose();render()}}});
setInterval(()=>$$('[data-tick]').forEach(e=>{e.textContent=tickTxt(e.dataset.tick,+e.dataset.ts)}),30000);
matchMedia('(prefers-color-scheme:dark)').addEventListener('change',()=>{applyTheme();render()});

/* ---------- Sprache (Texte in /static/i18n.js) ---------- */
const L10N=window.I18N||{languages:{de:'Deutsch'},locale:{de:'de-DE'},de:{}};
const ATTRS=['placeholder','title','aria-label','alt'];
let EX=Object.create(null),SUBK=[],RX=[],BUSY=false;
function prepLang(){EX=Object.assign(Object.create(null),L10N[LANG]||{});SUBK=Object.keys(EX).filter(k=>k.length>=7||k.includes(' ')||k[0]=='~').sort((a,b)=>b.length-a.length);RX=(((L10N.rx||{})[LANG])||[]).map(([p,r])=>[new RegExp(p,'g'),r])}
function trStr(s){const t=s.trim();if(!t)return s;const i=s.indexOf(t),lead=s.slice(0,i),trail=s.slice(i+t.length);if(EX[t]!==undefined)return lead+EX[t]+trail;let o=t;RX.forEach(([r,x])=>{o=o.replace(r,x)});for(const k of SUBK){const kk=k[0]=='~'?k.slice(1):k;if(o.includes(kk))o=o.split(kk).join(EX[k])}return o==t?s:lead+o+trail}
function trNode(n,re){const v=n.nodeValue;if(!re&&n.__t!==undefined&&n.__t===v)return;if(!(re&&n.__o!==undefined))n.__o=v;const out=trStr(n.__o);n.__t=out;if(out!==v)n.nodeValue=out}
function trAttr(el,a,re){const v=el.getAttribute(a);if(v==null)return;el.__a=el.__a||{};const r=el.__a[a];if(!re&&r&&r.t===v)return;const o=re&&r?r.o:v,out=trStr(o);el.__a[a]={o,t:out};if(out!==v)el.setAttribute(a,out)}
function trTree(root,re){const go=n=>{if(n.nodeType==3)trNode(n,re);else if(n.nodeType==1&&!/^(SCRIPT|STYLE|TEXTAREA)$/.test(n.tagName)){ATTRS.forEach(a=>{if(n.hasAttribute(a))trAttr(n,a,re)});n.childNodes.forEach(go)}};go(root)}
new MutationObserver(ms=>{if(BUSY)return;BUSY=true;try{ms.forEach(m=>{if(m.type=='childList')m.addedNodes.forEach(n=>trTree(n));else if(m.type=='characterData')trNode(m.target);else if(m.type=='attributes')trAttr(m.target,m.attributeName)})}finally{BUSY=false}}).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:ATTRS});
function setLang(l,init){if(!L10N[l])l='de';LANG=l;prepLang();document.documentElement.lang=l;BUSY=true;try{trTree(document.body,true)}finally{BUSY=false}if(!init){PREFS.lang=l;savePrefs();render()}}
const detectLang=()=>{const n=(navigator.language||'de').slice(0,2).toLowerCase();return L10N[n]&&n!='de'?n:'de'};

/* ---------- Anmeldung und Start ---------- */
const loginShell=inner=>{let el=$('#login');if(!el){document.body.insertAdjacentHTML('beforeend','<div id="login"></div>');el=$('#login')}
  el.innerHTML=`<div class="card logincard"><div class="brandbig"><span class="logo">${ico('paw',22)}</span><b>${esc(window.APP_NAME||'')}</b></div>${inner}</div>`;return el};
const scrollOnFocus=sels=>sels.forEach(q=>{const e=$(q);if(e)e.addEventListener('focus',ev=>setTimeout(()=>ev.target.scrollIntoView({block:'center',behavior:'smooth'}),350))});
/* Android-App, erster Start: Server oder lokal */
function showMode(){
  loginShell(`<h2 class="ph">Wie möchtest du MeowMetrics nutzen?</h2><button class="btn primary block" id="mser">Mit Server verbinden</button><button class="btn ghost block" id="mloc" style="margin-top:10px">Lokal auf diesem Gerät</button><p class="muted fine">Lokal bleiben alle Daten auf diesem Gerät, ein Server ist nicht nötig. Den Abgleich mit einem Server ergänzen wir später.</p><button class="btn ghost block" id="mtest" style="margin-top:6px">Datenbank testen</button><pre id="mtr" class="muted fine pre" hidden></pre>`);
  $('#mser').onclick=showServer;
  $('#mloc').onclick=()=>{BACKEND.setCfg({mode:'local'});$('#login').remove();initApp()};
  $('#mtest').onclick=()=>runSelftest($('#mtr'))}
  async function runSelftest(out){out.hidden=false;out.textContent='Teste …';
    try{out.textContent=window.LocalBoot?await LocalBoot.selftestText():'Nicht verfügbar'}catch(e){out.textContent='Abbruch: '+((e&&e.message)||e)}}
function normServer(raw){let s=(raw||'').trim();const bad={e:'Bitte eine gültige Adresse eingeben, z. B. https://meowmetrics.example.org'};
  if(!s)return bad;if(location.protocol=='https:'&&/^http:\/\//i.test(s))return{e:'Aus Sicherheitsgründen sind nur Adressen mit https:// erlaubt.'};if(!/^https?:\/\//i.test(s))s='https://'+s;   // http nur außerhalb der App (Tests)
  try{const u=new URL(s);if(!u.hostname||(u.hostname.indexOf('.')<0&&u.hostname!='localhost'))return bad;return{u:u.origin+(u.pathname=='/'?'':u.pathname.replace(/\/$/,''))}}catch(e){return bad}}
async function pingServer(u){const c=new AbortController(),t=setTimeout(()=>c.abort(),9000);
  try{const r=await fetch(u+'/api/auth/status',{credentials:'omit',signal:c.signal}),j=await r.json();if(typeof j.needs_setup!='boolean')return{e:'Das ist kein MeowMetrics-Server.'};return{st:j}}
  catch(e){return{e:'Der Server ist nicht erreichbar. Prüfe Adresse und Internetverbindung. Auf dem Server muss CORS_ORIGINS=https://localhost gesetzt sein.'}}finally{clearTimeout(t)}}
function showServer(){
  loginShell(`<h2 class="ph">Server</h2><p class="muted">Mit welchem Server soll sich die App verbinden? Diese Adresse speicherst du nur einmal.</p><input type="url" id="su" inputmode="url" enterkeyhint="go" autocapitalize="none" autocomplete="url" spellcheck="false" placeholder="https://meowmetrics.example.org" value="${esc(BACKEND.cfg.server||'')}"><div id="se" class="warnbox" hidden></div><div class="row nowrap" style="margin-top:12px"><button class="btn ghost" id="sno">Abbrechen</button><button class="btn primary grow" id="sok">Weiter</button></div><p class="muted fine">Die Adresse muss mit https:// beginnen.</p>`);
  const err=m=>{const x=$('#se');x.hidden=!m;x.textContent=m||''};
  const go=async()=>{const n=normServer($('#su').value);if(n.e){err(n.e);return}err('');
    const b=$('#sok');b.disabled=true;b.textContent='Prüfe Verbindung …';const r=await pingServer(n.u);b.disabled=false;b.textContent='Weiter';
    if(r.e){err(r.e);return}
    if(n.u==BACKEND.cfg.server&&BACKEND.cfg.token&&!r.st.needs_setup){$('#login').remove();initApp();return}   // derselbe Server, weiter angemeldet
    if(n.u!=BACKEND.cfg.server){if(HAVE_IDB)await IDB.clearAll().catch(()=>{});BACKEND.setCfg({server:n.u,token:'',key:''})}   // anderer Server: Daten des alten verwerfen
    else BACKEND.setCfg({token:'',key:''});
    showLogin(r.st.needs_setup)};
  $('#sok').onclick=go;$('#su').onkeydown=e=>{if(e.key=='Enter')go()};
  $('#sno').onclick=()=>{if(BACKEND.cfg.server&&BACKEND.cfg.token){$('#login').remove();initApp()}else showMode()};
  scrollOnFocus(['#su']);$('#su').focus()}
function showLogin(setup){
  loginShell(`<h2 class="ph">${setup?'Willkommen! Administrator anlegen':'Anmelden'}</h2><p class="muted">${setup?'Der erste Benutzer wird Administrator. Weitere Benutzer legst du später in den Einstellungen an.':'Dieses Gerät bleibt danach angemeldet.'}</p>
  <input type="text" id="lu" placeholder="Benutzername" autocomplete="username" enterkeyhint="next"><div style="height:8px"></div><input type="password" id="lp" placeholder="Passwort${setup?' (mind. 8 Zeichen)':''}" autocomplete="${setup?'new-password':'current-password'}" enterkeyhint="go"><div id="le" class="warnbox" hidden></div><div class="row nowrap" style="margin-top:12px">${BACKEND.bundled?'<button class="btn ghost" id="lno">Abbrechen</button>':''}<button class="btn primary grow" id="lb">${setup?'Konto anlegen':'Anmelden'}</button></div>`);
  const err=m=>{const x=$('#le');x.hidden=false;x.textContent=m};
  const go=async()=>{const u=$('#lu').value,pw=$('#lp').value,body=BACKEND.bundled?{username:u,password:pw,token:true}:{username:u,password:pw};let r;
    try{r=await BACKEND.raw('POST',setup?'/api/setup-admin':'/api/login',{json:body})}catch(e){err('Keine Verbindung zum Server');return}
    if(!r.ok){let d='Anmeldung fehlgeschlagen';try{d=(await r.json()).detail||d}catch(e){}err(d);return}
    if(BACKEND.bundled){
      if(setup){try{r=await BACKEND.raw('POST','/api/login',{json:body})}catch(e){err('Keine Verbindung zum Server');return}if(!r.ok){err('Anmeldung fehlgeschlagen');return}}
      let j={};try{j=await r.json()}catch(e){}BACKEND.setCfg({token:j.token||''})}
    $('#login').remove();await initApp()};
  $('#lb').onclick=go;if($('#lno'))$('#lno').onclick=showServer;
  $('#lp').onkeydown=e=>{if(e.key=='Enter')go()};$('#lu').onkeydown=e=>{if(e.key=='Enter'){e.preventDefault();$('#lp').focus()}};
  scrollOnFocus(['#lu','#lp']);$('#lu').focus()}
function showOffline(){
  loginShell(`<h2 class="ph">Keine Verbindung</h2><p class="muted">Beim ersten Start wird eine Verbindung zum Server benötigt. Danach funktioniert die App auch offline.</p><button class="btn primary block" onclick="location.reload()">Erneut versuchen</button>${BACKEND.bundled?'<button class="btn ghost block" id="osrv" style="margin-top:10px">Server wechseln</button>':''}`);
  if($('#osrv'))$('#osrv').onclick=showServer}
function registerSW(){if(!BACKEND.bundled&&SECURE&&'serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{scope:'/'}).catch(()=>{})}
function startFrom(p){PREFS={...p,ui:{...(p.ui||{})}};HD=!!p.hd;if(p.lang&&L10N[p.lang])setLang(p.lang,true);applyTheme()}
/* Android-App: Abgleich mit dem Server im Hintergrund (höchstens einmal pro Minute, außer erzwungen) */
let LASTREFRESH=0;
async function refreshOnline(force){
  if(BACKEND.local)return;
  if(!force&&Date.now()-LASTREFRESH<60000)return;LASTREFRESH=Date.now();
  try{
    const st=await BACKEND.raw('GET','/api/auth/status').then(r=>r.json());
    if(!st.user){BACKEND.setCfg({token:''});showLogin(false);return}
    ME=st.user;const p=await API('GET','/api/prefs');
    if(HAVE_IDB){IDB.set('me',ME).catch(()=>{});IDB.set('prefs',p).catch(()=>{})}
    try{const k=await API('GET','/api/auth/media-key');if(k.key!==BACKEND.cfg.key)BACKEND.setCfg({key:k.key})}catch(e){}
    OFFLINE=false;await syncOutbox();await load();render()
  }catch(e){if(e&&e.message=='401')return;OFFLINE=true;render()}}
function showLocalError(e){
  loginShell(`<h2 class="ph">Lokaler Start fehlgeschlagen</h2><div class="warnbox">${esc((e&&e.message)||String(e))}</div><button class="btn primary block" style="margin-top:12px" onclick="location.reload()">Erneut versuchen</button><button class="btn ghost block" id="mtest" style="margin-top:8px">Datenbank testen</button><pre id="mtr" class="muted fine pre" hidden></pre><button class="btn ghost block" id="mback" style="margin-top:8px">Zur Moduswahl</button>`);
  $('#mtest').onclick=()=>runSelftest($('#mtr'));
  $('#mback').onclick=()=>{BACKEND.setCfg({mode:''});showMode()}}
async function initLocal(){
  try{await LocalBoot.start()}catch(e){console.error(e);showLocalError(e);return}
  try{
    const st=await API('GET','/api/auth/status');ME=st.user;
    startFrom(await API('GET','/api/prefs'));
    await load();LASTSYNC=0;render();if(typeof startLink=='function')startLink()
  }catch(e){console.error(e);showLocalError(e)}}
async function initApp(){
  if(BACKEND.bundled){
    if(BACKEND.cfg.mode=='local'){await initLocal();return}
    if(!BACKEND.cfg.server){showMode();return}
    if(!BACKEND.cfg.token){showLogin(false);return}
    const me=HAVE_IDB?await IDB.get('me').catch(()=>null):null,pr=HAVE_IDB?await IDB.get('prefs').catch(()=>null):null,bt=HAVE_IDB?await IDB.get('bootstrap').catch(()=>null):null;
    if(me&&pr&&bt){   // Schnellstart: sofort aus dem Zwischenspeicher, der Abgleich folgt unsichtbar im Hintergrund
      ME=me;startFrom(pr);
      try{await load(true)}catch(e){console.error(e)}
      try{LASTSYNC=(HAVE_IDB&&await IDB.get('lastsync'))||0}catch(e){}
      render();refreshOnline(true);return}}
  let st,p;
  try{
    st=await BACKEND.raw('GET','/api/auth/status').then(r=>r.json());
    if(st.needs_setup){showLogin(true);return}
    ME=st.user;if(!ME){if(BACKEND.bundled)BACKEND.setCfg({token:''});showLogin(false);return}
    p=await API('GET','/api/prefs');
    if(HAVE_IDB){IDB.set('me',ME).catch(()=>{});IDB.set('prefs',p).catch(()=>{})}
    if(BACKEND.bundled){try{const k=await API('GET','/api/auth/media-key');BACKEND.setCfg({key:k.key})}catch(e){}}
  }catch(e){
    if(e&&e.message=='401')return;
    if(!(e instanceof TypeError||(e&&e.offline)))throw e;
    ME=HAVE_IDB?await IDB.get('me').catch(()=>null):null;p=HAVE_IDB?await IDB.get('prefs').catch(()=>null):null;
    if(!ME||!p){showOffline();return}
    OFFLINE=true}
  startFrom(p);
  try{await load()}catch(e){console.error(e);if(!OFFLINE)throw e}
  try{LASTSYNC=(HAVE_IDB&&await IDB.get('lastsync'))||0}catch(e){}
  render();registerSW();
  if(!OFFLINE){if(!BACKEND.bundled)pushInit().then(()=>render());syncOutbox()}}
function applyHashRoute(){if(location.hash=='#inventory-shopping'){S.tab='more';S.more='inventory';S.invTab='shopping';try{history.replaceState(null,'',location.pathname+location.search)}catch(_){}}}
window.addEventListener('hashchange',()=>{applyHashRoute();if(ME)render()});
setLang(detectLang(),true);applyHashRoute();initApp().catch(e=>console.error(e));
