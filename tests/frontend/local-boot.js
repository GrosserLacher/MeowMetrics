// Lokaler Modus in jsdom: Selbsttest, Erststart, Einträge, Neustart. Datenbank: node:sqlite statt Capacitor.
const {JSDOM,VirtualConsole}=require('jsdom');
const {indexedDB,IDBKeyRange}=require('fake-indexeddb');
const http=require('http'),fs=require('fs'),path=require('path'),{execFileSync}=require('child_process');
const nodeDriver=require('./node-driver.js');
const APP='http://127.0.0.1:8125';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let fails=0;const ok=(c,m)=>{console.log((c?'  OK  ':' FEHL ')+m);if(!c)fails++};
const until=async(f,ms=5000)=>{const t=Date.now();while(Date.now()-t<ms){try{if(await f())return true}catch(e){}await wait(50)}return false};
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'};
(async()=>{
    const out=fs.mkdtempSync(path.join(require('os').tmpdir(),'www-local-'));
    execFileSync('node',[path.join(__dirname,'../../mobile/scripts/build-www.mjs')],{env:{...process.env,WWW_OUT:out}});
    const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p=='/')p='/index.html';const f=path.join(out,p);
        if(!f.startsWith(out)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);r.end();return}
        r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f))}).listen(8125);
        const errors=[],fetched=[];
        const store=new Map(),driver=nodeDriver();
        const env={driver,files:{put:async(n,b)=>{store.set(n,b)},remove:async(n)=>{store.delete(n)}},newDriver:()=>nodeDriver()};
        const open=async(cfg)=>{
            const vc=new VirtualConsole();vc.on('jsdomError',e=>errors.push(String(e.detail&&e.detail.message||e.message)));
            const dom=await JSDOM.fromURL(APP+'/',{runScripts:'dangerously',resources:'usable',pretendToBeVisual:true,virtualConsole:vc,beforeParse(w){
                w.matchMedia=q=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){}});w.scrollTo=()=>{};
                Object.defineProperty(w.navigator,'language',{value:'de-DE'});w.HTMLElement.prototype.scrollIntoView=()=>{};
                w.indexedDB=indexedDB;w.IDBKeyRange=IDBKeyRange;
                if(!w.crypto)w.crypto={};
                if(!w.crypto.randomUUID)w.crypto.randomUUID=()=>require('crypto').randomUUID();
                if(!w.crypto.getRandomValues)w.crypto.getRandomValues=a=>require('crypto').randomFillSync(a);
                w.fetch=u=>{fetched.push(String(u));return Promise.reject(new TypeError('Failed to fetch'))};   // lokal darf nichts über das Netz laufen
                w.LOCAL_ENV=env;if(cfg)w.localStorage.setItem('mm_cfg',cfg)}});
            return dom.window};
            const text=w=>w.document.body.textContent.replace(/\s+/g,' ');
            // 1) Moduswahl und Selbsttest
            let w=await open(null);
            ok(await until(()=>w.document.querySelector('#mloc')),'Moduswahl erscheint');
            ok(!w.document.querySelector('#mloc').disabled,'Lokal ist wählbar');
            w.document.querySelector('#mtest').click();
            ok(await until(()=>/bestanden/.test(w.document.querySelector('#mtr').textContent),8000),'Selbsttest läuft durch');
            const rep=w.document.querySelector('#mtr').textContent,m=/(\d+) von (\d+) bestanden/.exec(rep);
            ok(m&&m[1]==m[2]&&!rep.includes('✗'),'Selbsttest: alle Prüfungen bestanden');
            if(!(m&&m[1]==m[2]))console.log(rep);
            // 2) Lokal starten
            w.document.querySelector('#mloc').click();
    ok(await until(()=>w.eval('ME!==null')&&!w.document.querySelector('#login')),'Lokaler Start, kein Anmeldebildschirm');
    ok(await until(()=>w.eval('WZ!==null')),'Erst-Auswahl der Funktionen erscheint');
    await w.eval('A.wzdone()');
    ok(w.eval('FT_DONE')===true&&w.eval('WZ')===null,'Erst-Auswahl gespeichert');
    await w.eval("API('POST','/api/animals',{name:'Mia',species:'cat'})");
    await w.eval('load()');w.eval('render()');
    ok(w.eval('CATS.length')===1&&text(w).includes('Mia'),'Tier angelegt und angezeigt');
    w.eval('S.sh=feedInit("food");render()');await wait(50);
    await w.eval('A.fsave()');
    ok(w.eval('B0.length')===1&&w.eval('PENDING')===0,'Fütterung direkt gespeichert, keine Warteschlange');
    w.eval('S.tab="more";S.more="account";render()');
    ok(text(w).includes('Lokaler Modus'),'Konto zeigt den lokalen Modus');
    // Mehr: Version und GitHub-Wasserzeichen
    w.eval('A.tclose();S.more="";render()');await wait(60);
    const ver=require('../../mobile/package.json').version,gh=w.document.querySelector('#app a[href^="https://github.com/GrosserLacher/MeowMetrics"]');
    ok(text(w).includes('Version '+ver),'Mehr zeigt die Version ('+ver+')');
    ok(!!gh&&gh.target=='_blank'&&/noopener/.test(gh.rel)&&!!gh.querySelector('svg path'),'Mehr: GitHub-Symbol als Link zum Projekt (neuer Tab, noopener)');
    // wie ein Tipp auf Mehr → Konto (A.mopen ruft loadUsers auf): im lokalen Modus darf keine Fehlermeldung erscheinen
    w.eval('A.tclose();S.more="";render()');w.eval('A.mopen({v:"account"});render()');await wait(400);
    ok(!w.document.querySelector('#toast').classList.contains('show')&&text(w).includes('Lokaler Modus'),'Konto öffnen (Mehr → Konto): keine Fehlermeldung "Nicht gefunden /api/users"');
    ok(fetched.length===0,'kein Netzwerkzugriff ('+fetched.length+')');
    const cfg=w.localStorage.getItem('mm_cfg');
    ok(JSON.parse(cfg).mode=='local','Modus gespeichert');
    w.close();
    // 3) Neustart mit derselben Datenbank
    w=await open(cfg);
    ok(await until(()=>w.eval('FT_DONE')===true&&w.eval('B0.length')===1),'Neustart: Daten sind da');
    ok(await until(()=>text(w).includes('Mia'))&&w.eval('WZ')===null,'Neustart: Tier sichtbar, keine erneute Erst-Auswahl');
    ok(fetched.length===0,'Neustart ohne Netzwerkzugriff');
    const real=errors.filter(e=>!/fonts\.(googleapis|gstatic)|Not implemented: navigation/.test(e));
    ok(real.length==0,'keine JavaScript-Fehler ('+real.length+')');real.forEach(e=>console.log('   !',e));
    console.log(fails?`\n${fails} FEHLER`:'\nalles ok');
    srv.close();process.exit(fails?1:0);
})().catch(e=>{console.error('Abbruch',e);process.exit(2)});
