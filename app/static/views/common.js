/* views/common.js – gemeinsame Bausteine: Aktionen, Bindings, Chips, Segmented Controls, Dialog */
const A={};
const setPath=(p,v)=>{const k=p.split('.');let o=S;for(let i=0;i<k.length-1;i++){if(o[k[i]]==null||typeof o[k[i]]!='object')o[k[i]]={};o=o[k[i]]}o[k[k.length-1]]=v};
const getPath=p=>p.split('.').reduce((o,k)=>o==null?o:o[k],S);
/* Aktion ausführen, danach neu laden und zeichnen (Fehler werden vom API-Aufruf als Hinweis gezeigt) */
const T=f=>async(...a)=>{QN=false;try{const cb=await f(...a);await load(BACKEND.bundled&&QN);if(cb)cb()}catch(e){console.warn(e);if(e&&e.offline)toast('Keine Verbindung – diese Aktion ist nur online möglich');try{await load()}catch(_){}}render()};

A.dur=d=>{setPath(d.p+'.dur',d.v)};
const chip=(a,v,on,txt,x='')=>`<button type="button" class="chip ${on?'on':''}" data-a="${a}" data-v="${esc(v)}" ${x}>${txt}</button>`;
const achip=(name,on,a,val=name)=>{const c=catByName(name);return`<button type="button" class="chip pet ${on?'on':''}" style="${avStyle(c)}" data-a="${a}" data-v="${esc(val)}">${photoOn(c)?`<i class="ini ph" style="${avStyle(c)};background-image:url('${esc(c.photo)}')"></i>`:`<i class="ini ${spc(c)}">${esc(name[0]||'?')}</i>`}<span class="cn">${esc(name)}</span></button>`};
const seg=(items,cur,a)=>`<div class="seg" role="tablist">${items.map(([k,l,i])=>`<button type="button" role="tab" class="${cur==k?'on':''}" data-a="${a}" data-v="${k}">${i?ico(i,16):''}<span>${l}</span></button>`).join('')}</div>`;
const field=(l,inner,cls='')=>`<label class="fld ${cls}"><span class="lbl">${l}</span>${inner}</label>`;
const inp=(p,o={})=>`<input type="${o.t||'text'}" data-b="${p}" value="${esc(getPath(p)==null?'':getPath(p))}" ${o.ph?`placeholder="${esc(o.ph)}"`:''} ${o.x||''}>`;
const sel=(p,opts,o={})=>`<select data-b="${p}" ${o.r?'data-r':''} ${o.ch?`data-ch="${o.ch}"`:''}>${opts.map(([v,l])=>`<option value="${esc(v)}" ${String(getPath(p))==String(v)?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
const sw=(p,label,r)=>`<label class="row-sw"><span>${label}</span><span class="sw"><input type="checkbox" data-b="${p}" ${getPath(p)?'checked':''} ${r?'data-r':''}><i></i></span></label>`;
const swc=(attr,label,on,sub='')=>`<label class="row-sw"><span><b>${label}</b>${sub?`<small>${sub}</small>`:''}</span><span class="sw"><input type="checkbox" ${attr} ${on?'checked':''}><i></i></span></label>`;
const card=(title,body,cls='')=>`<section class="card ${cls}">${title?`<h2>${title}</h2>`:''}${body}</section>`;
const cardH=(title,infoKey,body,cls='')=>`<section class="card ${cls}"><div class="row between nowrap an-head" style="margin-bottom:10px"><h2>${title}</h2>${typeof anInfoBtn=='function'?anInfoBtn(infoKey,title):''}</div>${body}</section>`;
const empty=(ic,t,sub,btn)=>`<div class="empty">${ico(ic,34)}<b>${t}</b>${sub?`<p>${sub}</p>`:''}${btn||''}</div>`;
const pill=(t,c='neutral')=>`<span class="pill ${c}">${t}</span>`;
const iconBtn=(a,i,l,x='')=>`<button type="button" class="ib" data-a="${a}" aria-label="${l}" title="${l}" ${x}>${ico(i,18)}</button>`;

/* Bestätigungs- & Info-Dialog */
function ask(title,msg,fn,ok='Ja, löschen',danger=true){S.dlg={title,msg,fn,ok,danger};renderDlg()}
function showInfo(title,lines,formula=''){S.dlg={title,lines:Array.isArray(lines)?lines:[lines],formula,infoOnly:true};renderDlg()}
let dlgOn=false;
function renderDlg(){const el=$('#dlg'),d=S.dlg;if(!d){dlgOn=false;el.className='';el.innerHTML='';el.hidden=true;return}const fresh=!dlgOn;dlgOn=true;el.hidden=false;el.className=fresh?'fresh':'';
  if(d.infoOnly){
    const ps=(d.lines||[]).map(t=>`<p>${esc(t)}</p>`).join('');
    const fm=d.formula?`<div class="infobox an-formula">${esc(d.formula)}</div>`:'';
    el.innerHTML=`<div class="box" role="dialog" aria-modal="true"><h3>${esc(d.title)}</h3>${ps}${fm}<div class="row nowrap mt-m"><button class="btn primary block" data-a="dno">Schließen</button></div></div>`;
    el.onclick=e=>{if(e.target===el)A.dno()};
  }else{
    el.innerHTML=`<div class="box" role="alertdialog" aria-modal="true"><h3>${esc(d.title)}</h3><p>${esc(d.msg)}</p><div class="row nowrap"><button class="btn ghost" data-a="dno">Abbrechen</button><button class="btn ${d.danger?'danger':'primary'}" data-a="dyes">${esc(d.ok)}</button></div></div>`;
    el.onclick=null;
  }
  const b=el.querySelector('[data-a=dno]');if(b)b.focus()}
A.dno=()=>{S.dlg=null;renderDlg();return false};
A.dyes=()=>{const d=S.dlg;S.dlg=null;renderDlg();if(d&&d.fn)d.fn();return false};
A.tclose=()=>{if(typeof hideToast=='function')hideToast();else $('#toast').classList.remove('show');return false};
A.tact=()=>{const fn=typeof toastAct=='function'?toastAct:null;if(typeof hideToast=='function')hideToast();if(fn)fn();return false};

/* Optimistic UI & Undo-Toast für Log-Löschungen */
let PENDING_DEL=null;
const isReducedMotion=()=>{try{return typeof matchMedia=='function'&&matchMedia('(prefers-reduced-motion:reduce)').matches}catch(_){return false}};
function flushPendingDelete(keepalive=false){
  const p=PENDING_DEL;if(!p)return Promise.resolve();
  PENDING_DEL=null;clearTimeout(p.timer);clearTimeout(p.animTimer);
  if(typeof hideToast=='function')hideToast();
  if(keepalive&&!BACKEND.local&&p.url){
    try{BACKEND.raw('DELETE',p.url,{keepalive:true}).catch(()=>{})}catch(_){}
    return Promise.resolve();
  }
  return(async()=>{
    try{
      await p.commit();
      try{await load(BACKEND.bundled&&QN)}catch(_){}
      render();
    }catch(e){
      p.restore();
      if(typeof applyHide=='function')applyHide();
      render();
      toast('Löschen fehlgeschlagen – Eintrag wiederhergestellt');
    }
  })();
}
function undoPendingDelete(){
  const p=PENDING_DEL;if(!p)return false;
  PENDING_DEL=null;clearTimeout(p.timer);clearTimeout(p.animTimer);
  p.restore();
  if(typeof applyHide=='function')applyHide();
  if(typeof haptic=='function')haptic('selection');
  render();
  return true;
}
function scheduleUndoDelete({label='Eintrag gelöscht',url,remove,restore,commit,rowEl}){
  if(PENDING_DEL)flushPendingDelete(false);
  remove();
  if(typeof applyHide=='function')applyHide();
  let animTimer=null;
  if(rowEl&&rowEl.offsetHeight>0&&!isReducedMotion()){
    rowEl.style.maxHeight=rowEl.offsetHeight+'px';
    void rowEl.offsetHeight;
    rowEl.classList.add('row-removing');
    animTimer=setTimeout(()=>{if(PENDING_DEL&&PENDING_DEL.animTimer===animTimer){PENDING_DEL.animTimer=null;render()}},175);
  }else{
    render();
  }
  const entry={url,restore,commit,animTimer,timer:setTimeout(()=>{if(PENDING_DEL===entry)flushPendingDelete(false)},4500)};
  PENDING_DEL=entry;
  toast(label,{actionLabel:'Rückgängig',onAction:undoPendingDelete,duration:4500});
}
if(typeof document!=='undefined'&&document){
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState=='hidden'&&PENDING_DEL)flushPendingDelete(true)});
  window.addEventListener('pagehide',()=>{if(PENDING_DEL)flushPendingDelete(true)});
}

/* Zeit- und Behandlungs-Helfer (Heute und Tier-Akte) */
const durTxt=ms=>{const m=Math.max(0,Math.floor(ms/6e4)),d=Math.floor(m/1440),h=Math.floor(m%1440/60),mi=m%60,u=LANG=='en'?['d','h','min']:['Tg.','Std.','Min.'];return d?`${d} ${u[0]} ${h} ${u[1]}`:h?`${h} ${u[1]} ${mi} ${u[2]}`:`${mi} ${u[2]}`};
const tickTxt=(k,ts)=>{if(k=='since')return durTxt(Date.now()-ts);const en=LANG=='en',tm=hm(ts);return ts<=Date.now()?(en?'overdue for ':'überfällig seit ')+durTxt(Date.now()-ts):(en?'in ':'in ')+durTxt(ts-Date.now())+' ('+tm+')'};
const trNext=t=>{if(!t.interval_hours)return null;const last=t.logs.length?t.logs[t.logs.length-1].timestamp:'',ref=last>t.start_timestamp?last:t.start_timestamp;return tms(ref)+t.interval_hours*36e5};
/* Großer grüner Knopf "Behandlung abschließen" (Heute und Tier-Akte) */
const doneBtn=t=>`<button type="button" class="btn good big block mt-m" data-a="trdone" data-id="${t.id}">${ico('check',22)} Behandlung abschließen</button>`;
const byT=x=>MULTI&&x&&x.by?` · ${esc(x.by)}`:'';
const LOGT=[['Medikament','pill','Name & Dosis'],['Wundkontrolle','eye','z. B. trocken, leicht gerötet'],['Futteraufnahme','bowl','z. B. halbe Portion gefressen'],['Allgemeinbefinden','paw','z. B. munter, etwas müde'],['Sonstiges','edit','Beschreibung']];
