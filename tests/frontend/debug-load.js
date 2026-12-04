const {JSDOM,VirtualConsole}=require('jsdom');
const BASE='http://127.0.0.1:8123';
(async()=>{
    const vc=new VirtualConsole();
    vc.on('jsdomError',e=>console.log('jsdomError:',e.message,'|',(e.detail&&e.detail.message)||'',(e.detail&&e.detail.stack||'').split('\n').slice(0,4).join('\n')));
    vc.on('error',e=>console.log('console.error:',e));
    const dom=await JSDOM.fromURL(BASE+'/',{runScripts:'dangerously',resources:'usable',pretendToBeVisual:true,virtualConsole:vc,
        beforeParse(w){w.matchMedia=q=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){}});w.scrollTo=()=>{};
        w.addEventListener('error',e=>console.log('window error:',e.message,(e.filename||'').split('/').pop()+':'+e.lineno));}});
    await new Promise(r=>setTimeout(r,2000));
    const w=dom.window;
    for(const n of ['BACKEND','ID','CATS','HAVE_IDB','IDB','LocalBoot'])
        console.log(n,w.eval('typeof '+n));
    process.exit(0);
})();
