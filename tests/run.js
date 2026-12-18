/* «Үнем» регрессия тесті: node tests/run.js  (Playwright керек: npm i playwright)
   Жалған ЖИ (mock LLM) қолданады, интернет пен кілт қажет емес. */
const {chromium}=require('playwright');
const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..');
const srv=http.createServer((q,r)=>{let p=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(p.endsWith('/'))p+='index.html';fs.readFile(p,(e,d)=>{if(e){r.writeHead(404);r.end();return}r.writeHead(200,{'Content-Type':p.endsWith('.js')?'text/javascript':p.endsWith('.html')?'text/html;charset=utf-8':'application/octet-stream'});r.end(d)})});
let fail=0;const ok=(n,c,x)=>{console.log((c?'✓ ':'✗ ')+n+(c?'':'  → '+JSON.stringify(x)));if(!c)fail++};
(async()=>{
  await new Promise(r=>srv.listen(0,r));const port=srv.address().port;
  const b=await chromium.launch();const page=await b.newPage();const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  const now=new Date(),y=now.getFullYear(),m=now.getMonth();
  const T=(mo,d,o)=>Object.assign({ts:new Date(y,mo,d,12).getTime(),src:'manual'},o);
  const txs=[T(m-1,5,{id:'p1',amount:300000,type:'in',cat:'income',merchant:'Зарплата'}),T(m,1,{id:'i1',amount:150,type:'in',cat:'income',merchant:'Қайтарым'}),
    T(m,1,{id:'o1',amount:9875,type:'out',cat:'home',merchant:'Аренда'}),T(m,1,{id:'o2',amount:5000,type:'out',cat:'transfer',merchant:'Кирилл Ш.'}),
    T(m,1,{id:'o3',amount:4200,type:'out',cat:'food',merchant:'Magnum'}),T(m,1,{id:'o4',amount:3000,type:'out',cat:'fun',merchant:'Кино'})];
  await page.addInitScript(([txs])=>{if(!localStorage.getItem('aq.v1.tx')){localStorage.setItem('aq.v1.tx',JSON.stringify(txs));localStorage.setItem('aq.v1.settings',JSON.stringify({method:'rule'}));sessionStorage.setItem('un.s','1')}},[txs]);
  await page.goto('http://localhost:'+port+'/aqsha-qayda/index.html?test=1');await page.waitForFunction(()=>window.__unem&&window.__unem.S.ready!==false,null,{timeout:8000}).catch(()=>{});await page.waitForTimeout(600);
  ok('қосымша қатесіз ашылды',errs.length===0,errs);
  const U=await page.evaluate(()=>{const u=window.__unem;return !!u});ok('тест ілгегі бар',U);

  /* сан тексергіш */
  const nc=await page.evaluate(()=>{const {numCheck}=window.__unem,ctx='Қазан: 120000 / 300000\nАйлық лимит: 80000 ₸.',r={};
    r.good=numCheck('Сіз 120 000 ₸ жұмсадыңыз',ctx);r.bad=numCheck('Сіз 777 777 ₸ жұмсадыңыз',ctx);
    r.sum=numCheck('Барлығы 200 000 ₸ болады',ctx);r.diff=numCheck('Қалғаны 180 000 ₸',ctx);r.pct=numCheck('Бұл 40% ('+'шамамен)',ctx);r.badpct=numCheck('Бұл 913% болды',ctx);r.small=numCheck('Бұл 50 ₸ тұрады',ctx);return r});
  ok('дұрыс сан өтеді',nc.good.length===0,nc.good);ok('ойдан шыққан сан ұсталады',nc.bad.length===1,nc.bad);
  ok('қосынды/айырма рұқсат',nc.sum.length===0&&nc.diff.length===0,nc);ok('пайыз: дұрысы өтеді (120/300)',nc.pct.length===0,nc.pct);ok('пайыз: ойдан шыққаны ұсталады',nc.badpct.length===1,nc.badpct);ok('кішкентай сома елемейді',nc.small.length===0,nc.small);

  /* түсіну: орын атауы, қате жазу, қысқа сұрақ */
  const eh=await page.evaluate(()=>{const {entityHints}=window.__unem;return{a:entityHints('Кирилга қанша кетті'),b:entityHints('мегнум'),c:entityHints('тамаққа қанша кетті'),d:entityHints('ақша')}});
  ok('орын атауы табылды',/Кирилл Ш\./.test(eh.a),eh.a);ok('қате жазу (мегнум→Magnum емес, лат/кир): қателіксіз',typeof eh.b==='string');ok('санат табылды (тамаққа→Тамақ)',/food/.test(eh.c),eh.c);ok('тым қысқа сұраққа нақтылау нұсқауы',/нақтылау/.test(eh.d),eh.d);

  /* own әрекеті */
  const ow=await page.evaluate(async()=>{const u=window.__unem,S=u.S;const a=u.normAct({op:'own',match:'Кирилл'});if(!a)return{err:'normAct null'};
    S.chat.msgs.push({r:'a',t:'x',ts:123,acts:[a]});await u.actRun(123,0,true);u.reconcile&&u.reconcile();return{st:a.st,own:S.settings.own,spend:u.notSpend(S.txs.find(t=>t.id==='o2'))}});
  ok('own әрекеті орындалды',ow.st==='d'&&ow.own&&Object.keys(ow.own).length>=1,ow);ok('own: аударым шығынға есептелмейді',ow.spend===true,ow);
  const gen=await page.evaluate(()=>window.__unem.normAct({op:'own',match:'аударым'}));ok('жалпы атау own болмайды',gen===null,gen);

  /* 50/30/20 базасы */
  const rd=await page.evaluate(()=>{const u=window.__unem,d=new Date();return u.ruleData(d.getFullYear(),d.getMonth())});
  ok('кіріс аз болса өткен ай базасы алынады',rd&&rd.est===true&&rd.np<200,rd);

  /* ЖИ жауабы: mock LLM — қате сан → қайталау → түзетілді */
  const rt=await page.evaluate(async()=>{const u=window.__unem,S=u.S;let n=0;S.sample=async()=>{n++;return{text:n===1?'Сен 987 654 ₸ жұмсадың.':'Сен 4 200 ₸ тамаққа жұмсадың.'}};S.sample.json=async()=>({});
    const a=await u.chatReply('тамаққа қанша кетті');return{t:a.t,n}});
  ok('қате сан болса қайта сұрайды',rt.n===2&&!/⚠/.test(rt.t)&&/4 200/.test(rt.t),rt);
  const rw=await page.evaluate(async()=>{const u=window.__unem,S=u.S;S.sample=async()=>({text:'Сен 987 654 ₸ жұмсадың.'});S.sample.json=async()=>({});const a=await u.chatReply('қанша кетті бәрі');return a.t});
  ok('қайтадан қате болса ⚠ ескерту қосады',/⚠/.test(rw)&&/987 654/.test(rw),rw);

  /* ЖИ жауабындағы әрекеттер */
  const ac=await page.evaluate(()=>{const u=window.__unem,r=u.takeActs('Жақсы [[do:{"op":"own","match":"Кирилл"}]] [[do:{"op":"recat","match":"magnum","cat":"fun"}]]');return r.acts.map(a=>a.op)});
  ok('[[do:]] талдайды (own, recat)',ac.join()==='own,recat',ac);

  /* ескертулер қатесіз жұмыс істейді */
  const al=await page.evaluate(()=>window.__unem.alerts().map(x=>x.h));ok('alerts() массив қайтарады',Array.isArray(al),al);

  /* ақылды ескерту: ай соңындағы тапшылық + жақын тұрақты төлем (уақыт 20-ға бекітілген) */
  {const p2=await b.newPage();await p2.clock.setFixedTime(new Date(2026,10,20,12));
   const tx2=[];tx2.push({id:'in0',ts:new Date(2026,9,25,12).getTime(),amount:200000,type:'in',cat:'income',merchant:'Зарплата',src:'manual'});
   for(let d=1;d<=19;d++)tx2.push({id:'e'+d,ts:new Date(2026,10,d,12).getTime(),amount:20000,type:'out',cat:'food',merchant:'Market '+(d%4),src:'manual'});
   for(const mo of [8,9,10])tx2.push({id:'n'+mo,ts:new Date(2026,mo,22,12).getTime(),amount:9990,type:'out',cat:'subs',merchant:'Netflix',src:'manual'});
   await p2.addInitScript(([t])=>{if(!localStorage.getItem('aq.v1.tx')){localStorage.setItem('aq.v1.tx',JSON.stringify(t));localStorage.setItem('aq.v1.settings',JSON.stringify({}));sessionStorage.setItem('un.s','1')}},[tx2]);
   await p2.goto('http://localhost:'+port+'/aqsha-qayda/index.html?test=1');await p2.waitForTimeout(900);
   const h=await p2.evaluate(()=>window.__unem.alerts().map(x=>x.h));
   ok('ай соңы тапшылық ескертуі',h.some(x=>/тапшылық/.test(x)),h);}

  /* бір хабарламада екі төлем (Freedom: кешбэк + покупка) */
  const sp=await page.evaluate(()=>{const u=window.__unem,l=u.splitPush([{id:'n1',pkg:'kz.ffin',title:'Freedom',text:'Кешбэк за покупку +7,95 ₸ MURAT SHOP\nПокупка Murat shop -530 ₸ Доступно 144 802,05 ₸',ts:Date.now()},{id:'n2',pkg:'kz.ffin',title:'Freedom',text:'Кешбэк за покупку +7,95 ₸ MURAT SHOP Покупка Murat shop -530 ₸ Доступно 144 802,05 ₸',ts:Date.now()}]);return l.map(x=>x.id+'|'+u.parseLine(x.text,{},Date.now()).type+'|'+u.parseLine(x.text,{},Date.now()).amount)});
  ok('екі төлем бөлінеді (кешбэк+покупка)',sp.join()==='n1#0|in|7.95,n1#1|out|530,n2#0|in|7.95,n2#1|out|530',sp);

  /* «Перевод … от Имя» — кіріс */
  const inc=await page.evaluate(()=>{const p=window.__unem.parseLine('Перевод 50 000 ₸ от Айгерим К. на карту *1234',{},Date.now());const q=window.__unem.parseLine('Перевод 10 000 ₸ Кирилл Ш.',{},Date.now());return[p.type,q.type]});
  ok('«перевод от Имя» кіріс, «перевод Имя» шығыс',inc.join()==='in,out',inc);
  {const am=await page.evaluate(()=>['Покупка 1,234.00 KZT SMALL','Покупка 1.234 ₸ Magnum','Оплата 12 500,50 ₸ Kcell','Покупка 2,50 ₸ Test','Покупка 1 234 ₸ Magnum. Доступно 50 000 ₸'].map(l=>{const p=window.__unem.parseLine(l,{},Date.now());return p&&p.amount}));
   ok('мыңдық бөлгіш (1,234.00 / 1.234) дұрыс оқылады',am.join()==='1234,1234,12500.5,2.5,1234',am);
   const yc=await page.evaluate(()=>window.__unem.detectCat('Покупка 990 KZT в YANDEX.GO',{}));ok('YANDEX.GO → Көлік',yc==='transport',yc);}
  {const r=await page.evaluate(()=>{const U=window.__unem,S=U.S,D=86400000,now=new Date(),b=new Date(now.getFullYear(),now.getMonth(),1,12).getTime();const keep=S.txs;
     S.txs=[{id:'m1',ts:b,amount:8000,type:'out',cat:'food',merchant:'базар',src:'manual'},{id:'p1',ts:b+D,amount:2200,type:'out',cat:'transport',merchant:'Yandex Go',src:'push'},{id:'m2',ts:b,amount:5000,type:'out',cat:'fun',merchant:'кино',src:'manual'}];
     const rows=[{ts:b+D,amount:7950,type:'out',merchant:'IP BAZAR',cat:'other'},{ts:b+3*D,amount:2200,type:'out',merchant:'YANDEX.GO',cat:'transport'},{ts:b+5*D,amount:5000,type:'out',merchant:'Cinema',cat:'fun'},{ts:b+D,amount:300000,type:'in',merchant:'Зарплата',cat:'income'}];
     U.stMatch(rows);S.txs=keep;return rows.map(x=>(x.dup?x.match+(x.fix?'*':''):'new')).join()});
   ok('үзінді-көшірме: қолмен жазылғаны (±күн, шамамен сома) мен push сәйкес, атауы сақталады',r==='m1*,p1,new,new',r);}
  {const r=await page.evaluate(()=>{const U=window.__unem,S=U.S,old=JSON.stringify(S.look);const out=[];for(const st of ['snow','black','milk']){S.look.style=st;S.look.autoDark=false;U.applyLook();out.push(st+':'+document.documentElement.getAttribute('data-theme')+':'+getComputedStyle(document.documentElement).getPropertyValue('--accent').trim())}S.look=JSON.parse(old);U.applyLook();return out.join(' ')});
   ok('стильдер: Ақ/Қара/Сүтті тақырыбы мен акценті',/snow:light:#1f5fbf black:dark:#7fb0ff milk:light:#0b6477/.test(r),r);}
  {const r=await page.evaluate(()=>{const U=window.__unem,S=U.S,keep=S.txs,now=new Date(),y=now.getFullYear(),m=now.getMonth(),pm=m?m-1:11,py=m?y:y-1;
     S.txs=[{id:'a',ts:new Date(py,pm,3,12).getTime(),amount:4000,type:'out',cat:'food',merchant:'Magnum'},{id:'b',ts:new Date(py,pm,9,12).getTime(),amount:2500,type:'out',cat:'food',merchant:'Magnum'},{id:'c',ts:new Date(py,pm,9,12).getTime(),amount:900,type:'out',cat:'transport',merchant:'Onay'},{id:'d',ts:new Date(y,m,1,12).getTime(),amount:7000,type:'out',cat:'food',merchant:'Magnum'}];
     const mn=['қаңтарда','ақпанда','наурызда','сәуірде','мамырда','маусымда','шілдеде','тамызда','қыркүйекте','қазанда','қарашада','желтоқсанда'][pm];
     const f=U.qaFocus(mn+' Magnum-ға қанша кетті');S.txs=keep;return f});
   ok('чат: сұраққа сай кезең мен орын бойынша дәл қосынды',/шығыс 6500 ₸ \(2 жазба\)/.test(r),r.slice(0,200));}

  /* ЖИ сервері: кілтсіз істейді; күндік лимит түсінікті хабар береді */
  {const p3=await b.newPage();let mode='ok',seen={};
   await p3.route('**/functions/v1/unem-ai',async r=>{const rq=r.request();seen={auth:rq.headers()['authorization'],body:JSON.parse(rq.postData()||'{}')};
     if(mode==='limit')return r.fulfill({status:429,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({error:'Бүгінгі лимит бітті',limit:true})});
     r.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({choices:[{message:{role:'assistant',content:'Сәлем, мен Үнем көмекшісімін.'}}],provider:'groq',model:'openai/gpt-oss-120b'})})});
   await p3.addInitScript(()=>sessionStorage.setItem('un.s','1'));
   await p3.goto('http://localhost:'+port+'/aqsha-qayda/index.html?test=1');await p3.waitForTimeout(800);
   const r1=await p3.evaluate(async()=>{const a=await window.__unem.chatReply('сәлем');return{t:a.t,m:window.__unem.S.lastModel}});
   ok('кілтсіз ЖИ сервер арқылы жауап береді',/Үнем көмекшісімін/.test(r1.t)&&/groq\/openai/.test(r1.m||''),r1);
   ok('құрылғы белгісі жіберіледі, мазмұн дұрыс',/^Bearer [A-Za-z0-9-]{16,64}$/.test(seen.auth||'')&&Array.isArray(seen.body.messages),seen);
   mode='limit';const r2=await p3.evaluate(async()=>{try{await window.__unem.chatReply('қайта сұрау');return'no-throw'}catch(e){return{code:e.code,daily:e.daily}}});
   ok('күндік лимит: қайталамайды (daily)',r2&&r2.code===429&&r2.daily===true,r2);await p3.close();}
  console.log(fail?('\nҚАТЕ: '+fail):'\nБәрі жақсы ✓');await b.close();srv.close();process.exit(fail?1:0);
})().catch(e=>{console.error(e);process.exit(2)});
