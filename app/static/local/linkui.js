/* local/linkui.js – Server-Verbindung im lokalen Modus: Karte, Zeitsteuerung. Nur in der App. */
S.lk={open:false,server:'',user:'',pw:'',mode:'merge',err:'',busy:false};
let LINKT=false,LINKERR='';
const wifiOk=()=>{const c=navigator.connection;return !c||c.type!=='cellular'};
const lkOn=()=>!!(BACKEND.local&&BACKEND.cfg.link&&window.LocalSync);
const lkAuto=()=>lkOn()&&BACKEND.cfg.link.auto!==false;
const LKM=[['merge','Zusammenführen','Lokale Daten und Serverdaten werden in beide Richtungen vereint.'],['upload','Lokale Daten hochladen','Die vorhandenen Serverdaten werden nicht geladen, spätere Änderungen schon.'],['download','Serverdaten herunterladen','Die lokalen Daten werden durch die Serverdaten ersetzt (vorher Sicherung).']];

function vLink(){
    const L=S.lk,lk=BACKEND.cfg.link;
    const wrap=(title,body,meta='')=>typeof optCard=='function'?optCard('bak_link',title,body,{meta}):card(title,body);
    if(!lk){
        if(!L.open)return wrap('Server-Verbindung',`<p class="muted">Du kannst diese lokale Datenbank mit einem MeowMetrics-Server abgleichen. Die lokalen Daten bleiben dabei auf dem Gerät.</p><button class="btn primary block" data-a="lkopen">${ico('repeat',18)} Mit Server verbinden</button>`,'Nicht verbunden');
        return wrap('Mit Server verbinden',`${field('Server-Adresse',inp('lk.server',{ph:'https://meowmetrics.example.org',x:'autocapitalize="none" autocomplete="url" spellcheck="false"'}))}${field('Benutzername',inp('lk.user',{x:'autocapitalize="none" autocomplete="username"'}))}${field('Passwort',`<input type="password" data-b="lk.pw" value="${esc(L.pw)}" autocomplete="current-password">`)}
        <div class="lbl" style="margin-top:6px">Zuordnung</div>${LKM.map(([k,t,d])=>`<button type="button" class="opt wide ${L.mode==k?'on':''}" data-a="lkmode" data-v="${k}"><b>${t}</b><small>${d}</small></button>`).join('')}
        ${L.err?`<div class="warnbox">${esc(L.err)}</div>`:''}<div class="row nowrap" style="margin-top:12px"><button class="btn ghost" data-a="lkclose" ${L.busy?'disabled':''}>Abbrechen</button><button class="btn primary grow" data-a="lkgo" ${L.busy?'disabled':''}>${L.busy?'Verbinde …':'Verbinden'}</button></div>`,'Verbinden');
    }
    return wrap('Server-Verbindung',`<div class="kvr"><span class="muted">Server</span><b>${esc(lk.server.replace(/^https?:\/\//,''))}</b></div><div class="kvr"><span class="muted">Letzter Abgleich</span><b>${LASTSYNC?fmt(LASTSYNC):'–'}</b></div>${LINKERR?`<div class="warnbox">${esc(LINKERR)}</div>`:''}
    <button class="btn primary block" style="margin:12px 0" data-a="lksync" ${SYNCING?'disabled':''}>${ico('repeat',18)} Jetzt abgleichen</button>
    ${swc('data-e="lkauto"','Automatisch abgleichen',lk.auto!==false,'Beim Start, beim Zurückkehren in die App und alle 5 Minuten')}${swc('data-e="lkwifi"','Fotos nur im WLAN',lk.wifiOnly!==false,'Fotos werden sonst auch über Mobilfunk übertragen')}
    <button class="btn ghost block dngtxt" style="margin-top:10px" data-a="lkoff">Verbindung trennen</button>`,'Verbunden');
}

async function linkSync(manual){
    if(!lkOn()||SYNCING)return;
    const lk=BACKEND.cfg.link,was=LINKERR;let r=null;
    SYNCING=true;if(manual)render();
    try{r=await LocalSync.syncNow({photos:lk.wifiOnly===false||wifiOk()});LASTSYNC=Date.now();LINKERR=''}
    catch(e){LINKERR=(e&&e.message)||String(e)}
    SYNCING=false;
    const ran=r&&!r.skipped;
    if(ran&&typeof Notify!='undefined')Notify.markSynced();   // ab jetzt gilt der lokale Stand als abgeglichen: Erinnerungen dürfen neu geplant werden
    if(ran&&typeof CalendarSync!='undefined')CalendarSync.markSynced();
    if(ran&&r.pulled>0){try{await load()}catch(e){}}
    else{
        if(ran&&typeof Notify!='undefined')Notify.replan();
        if(ran&&typeof CalendarSync!='undefined')CalendarSync.syncNow();
    }
    if(manual)toast(LINKERR||(ran?`Abgleich fertig: ${r.pushed} gesendet, ${r.pulled} empfangen`+((r.photosUp||r.photosDown)?`, Fotos ↑${r.photosUp} ↓${r.photosDown}`:'')+(r.photosFailed?`, ${r.photosFailed} Fotos fehlgeschlagen`:''):'Abgleich läuft bereits'));
    if(manual||(ran&&r.pulled>0)||LINKERR!==was)render();
}
function linkTimers(){
    if(LINKT)return;LINKT=true;
    setInterval(()=>{if(!document.hidden&&lkAuto())linkSync(false)},300000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden&&lkAuto())linkSync(false)});
}
function startLink(){
    if(!lkOn())return;
    LocalSync.info().then(i=>{LASTSYNC=i.last||0}).catch(()=>{});
    linkTimers();if(lkAuto())linkSync(false);
}

A.lkopen=()=>{S.lk.open=true;S.lk.err=''};
A.lkclose=()=>{S.lk.open=false;S.lk.pw='';S.lk.err=''};
A.lkmode=d=>{S.lk.mode=d.v};
A.lksync=()=>{linkSync(true);return false};
A.lkgo=()=>{
    const L=S.lk,n=normServer(L.server);L.err='';
    if(n.e){L.err=n.e;return}
    if(!L.user.trim()||!L.pw){L.err='Bitte Benutzername und Passwort eingeben';return}
    if(L.mode==='download'){ask('Lokale Daten ersetzen?','Alle lokalen Daten werden durch die Daten des Servers ersetzt. Vorher wird der aktuelle Stand gesichert (Teilen-Dialog).',()=>lkConnect(n.u),'Ersetzen');return}
    lkConnect(n.u)};
    async function lkConnect(url){
        const L=S.lk;L.busy=true;L.err='';render();
        try{
            if(L.mode==='download'){
                try{await saveBlob(new Blob([await BACKEND.local.backup()],{type:'application/zip'}),'meowmetrics_vor_serververbindung_'+stamp()+'.zip')}
                catch(e){throw new Error('Sicherung abgebrochen – es wurde nichts geändert')}}
                const r=await LocalSync.connect(url,L.user.trim(),L.pw,L.mode,{photos:wifiOk()});
                L.pw='';L.open=false;LASTSYNC=Date.now();LINKERR='';linkTimers();
                try{await load()}catch(e){}
                toast(`Verbunden: ${r.pushed} gesendet, ${r.pulled} empfangen`);
        }catch(e){L.err=(e&&e.message)||String(e)}
        L.busy=false;render()}
        A.lkoff=()=>{ask('Verbindung trennen?','Die lokalen Daten bleiben erhalten. Beim erneuten Verbinden werden beide Seiten wieder zusammengeführt.',async()=>{await LocalSync.disconnect();LINKERR='';render()},'Trennen',false);return false};
        E.lkauto=t=>{BACKEND.setCfg({link:{...BACKEND.cfg.link,auto:t.checked}})};
        E.lkwifi=t=>{BACKEND.setCfg({link:{...BACKEND.cfg.link,wifiOnly:t.checked}})};
        const _snc=A.syncnow;A.syncnow=()=>{if(BACKEND.local){linkSync(true);return false}return _snc()};
