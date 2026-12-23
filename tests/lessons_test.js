// Plays every lesson and every worked example in the guide through the real engine, and holds their words against the state.
let bad=0, n=0; const ok=(c,m)=>{ n++; if(!c){ bad++; print('FAIL '+m); } }, same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// the numbers a sentence quotes, in order. Amounts are written as digits, so a number word would slip past this check.
const nums=t=>(t.match(/\d+/g)||[]).map(Number), WORDS=/\b(two|three|four|five|six|seven|eight|nine|ten|twelve|dozen|twice)\b/i;
function holds(t,list,m){ const q=nums(t), have=list.filter(x=>typeof x!=='boolean'); ok(same(q,have),`${m}: the words say ${q}, the engine says ${have}`); list.forEach((x,i)=>{ if(typeof x==='boolean') ok(x,`${m}: fact ${i+1} doesn’t hold`); }); ok(!WORDS.test(t),`${m}: write amounts as digits`); }
const sentences=t=>t.split(/[.!?]+(?:\s|$)/).filter(Boolean).length, tags=t=>/<|>/.test(t);
// the state as the player sees it: the crewmate's dice are there, but not their numbers, so a check that peeks comes out wrong
const seen=(S,w)=>{ const T=E.clone(S), o=E.opp(w); T.dice[o]=T.dice[o].map(v=>v==null?null:NaN); return T; };
const AT='w p l f s h o roll wind reach shelf dice'.split(' '), legal=(S,a)=>E.legal(S).some(b=>same(b,a));

// ---------- lessons ----------
ok(LESSONS.length===3&&same(LESSONS.map(l=>l.seat),['A','B','A']),'three lessons: Helm, Spark, and one more'); ok(new Set(LESSONS.map(l=>l.id)).size===3,'lesson ids differ');
for(const L of LESSONS){
  let S=E.newGame({gid:L.gid,route:L.route}); const k={}, does=(a,m)=>{ if(!legal(S,a)){ ok(false,`${m}: not legal: ${JSON.stringify(a)} (${E.why(S,a)||'not on the list'})`); return false; } S=E.apply(S,a); return true; };
  ok(S.route===L.route,L.id+': the route exists'); ok(L.title&&!tags(L.title),L.id+': title');
  ok((L.start||[]).every((a,i)=>does(a,`${L.id} start ${i+1}`)),L.id+': the start plays'); ok(!S.over&&S.phase==='talk',L.id+': starts before a roll');
  ok(L.steps.length>=10&&L.steps.length<=18,`${L.id}: ${L.steps.length} steps`);
  L.steps.forEach((s,i)=>{ const m=`${L.id} step ${i+1}`, a=s.want;
    ok(sentences(s.say)<=2,m+': more than two sentences'); ok(!tags(s.say),m+': plain words only'); ok(AT.includes(s.at),m+': no such place '+s.at); ok(Array.isArray(s.reply),m+': reply is a list');
    let l=null; try{ l=s.now(seen(S,L.seat)); }catch(e){ ok(false,m+': its check broke: '+e.message); } if(l) holds(s.say,l,m);
    if(a){ ok(E.actor(S)===L.seat,m+': it isn’t the player’s turn'); ok(s.at===(a.t==='put'?a.s:a.t==='swap'?'shelf':'roll'),`${m}: points at ${s.at}`); k[a.t==='put'?a.s:a.t]=1;
      if(a.t!=='roll') ok(S.dice[L.seat].filter(v=>v===S.dice[L.seat][a.d]).length===1,m+': two dice with that number'); does(a,m); }
    else ok(!['roll','o'].includes(s.at),m+': points at a button that isn’t the next move');
    s.reply.forEach((r,j)=>{ ok(E.actor(S)===E.opp(L.seat),`${m} reply ${j+1}: it isn’t the crewmate’s turn`); does(r,`${m} reply ${j+1}`); });
    const next=L.steps[i+1]; if(next&&next.want) ok(E.actor(S)===L.seat,m+': the crewmate should still move'); });
  if(L===LESSONS[2]) ok(S.over&&S.over.ok&&S.over.how==='home','the last lesson ends at home: '+JSON.stringify(S.over)); else ok(!S.over&&S.phase==='talk',L.id+': ends at the end of a bell');
  const must=[['roll','w','p','f','l'],['roll','w','p','s','l','swap'],['w','p','f','swap','o']][LESSONS.indexOf(L)]; must.forEach(x=>ok(k[x],`${L.id}: never teaches ${x}`));
  print(`${L.id}: ${L.steps.length} steps, ${L.steps.filter(s=>s.want).length} moves, ends ${S.over?S.over.how:'on bell '+S.bell}`);
}

// ---------- the guide's worked examples: what each one comes to, worked out by hand ----------
const HAND={
  wings:S=>S.drift===-1, back:S=>S.drift===1, props:S=>S.pos===1&&!S.over, lamps:S=>same(S.boats,['','','','','l','']), floats:S=>E.floatOK(S,4)&&E.floatOK(S,5)&&!E.floatOK(S,3)&&!E.floatOK(S,6), straps:S=>E.strapOK(S,4)&&E.strapOK(S,3)&&!E.strapOK(S,5)&&!E.strapOK(S,2),
  shelf:S=>same(S.straps,[6,4,2,1])&&same(S.shelf,[5]), over:S=>same(S.dice.A,[null,2,3,null])&&!legal(S,{t:'put',d:1,s:'o'})&&legal(S,{t:'put',d:1,s:'w'}), home:S=>S.over.how==='home'&&S.pos===5, hover:S=>S.over.how==='home'&&S.pos===5,
  fog:S=>same(S.boats,['','','','l','','']), gust:S=>['5,7','7,9'].includes(S.wind.join()), late:S=>S.boats[3].length===1&&S.boats.join('').length===1, heavy:S=>E.strapOK(S,5)&&E.strapOK(S,6)&&!E.strapOK(S,4),
};
const page=GUIDE.html({}); ok(same(GUIDE.examples.map(x=>x.id).sort(),Object.keys(HAND).sort()),'every example is worked out by hand here');
for(const x of GUIDE.examples){ const m='example '+x.id; let S=Object.assign(E.newGame({gid:'guide',route:x.route}),{phase:'play',boats:['','','','','',''],dice:{A:[1,1,1,1],B:[1,1,1,1]}},x.set); const S0=E.clone(S);
  try{ for(const a of x.acts){ ok(legal(S,a),m+': not legal '+JSON.stringify(a)); S=E.apply(S,a); } holds(x.say,x.now(S0,S),m); ok(HAND[x.id](S),m+': comes to something else'); }catch(e){ ok(false,m+': '+e.message); }
  ok(page.includes(x.say),m+' is on the page'); }
ok((page.match(/class="ex"/g)||[]).length===GUIDE.examples.length,'every example on the page is a checked one');

// ---------- the guide's rule sentences, against the engine ----------
const text=page.replace(/<[^>]+>/g,' ').replace(/\s+/g,' '), says=t=>ok(text.includes(t),'the guide says: '+t);
const base=(o,r='a')=>Object.assign(E.newGame({gid:'g',route:r}),{phase:'play',boats:['','','','','',''],dice:{A:[1,2,3,4],B:[1,2,3,4]}},o), SIX=[1,2,3,4,5,6];
says('You have 6 bells, which are rounds, to fly 5 reaches'); ok(E.bells(base())===6&&E.end(base())===5&&E.ROUTES.every(R=>R.wind.length===6&&R.boats.length===5),'six bells, five reaches');
says('Helm goes first on bells 1, 3 and 5, Spark on bells 2, 4 and 6'); { let S=E.newGame({gid:'order',route:E.routeCode({wind:Array(6).fill([2,6]),boats:['','','','',''],calm:3,tw:[]})}), f='', b=-1; while(!S.over){ if(S.bell!==b){ b=S.bell; f+=S.cur; } S=E.apply(S,E.legal(S).find(a=>a.s==='p'||a.s==='w')||E.legal(S)[0]); } ok('ABABAB'.startsWith(f)&&f.length>1,'who goes first: '+f); }
says('At 4 off centre'); says('the first can only be 1 to 3'); says('the first can only be 4 to 6'); says('0 hovers where she is'); says('1 to 3 moves 1 reach'); says('4 or 5 surges 2 reaches'); says('1 or 2 Low 3 or 4 Middle 5 or 6 High'); says('Helm may light 1 lamp a bell, Spark 2'); says('within 3 reaches ahead');
says('The shelf holds 2 dice'); { let S=base({shelf:[5,6],cur:'A'}); S=E.apply(S,{t:'swap',d:0,i:0}); ok(S.shelf.length===2&&S.cur==='A','a swap keeps the shelf full and the turn'); ok(E.legal(base({shelf:[5],dice:{A:[null,null,null,4],B:[]},wing:{A:3,B:3}})).some(a=>a.t==='swap'),'even the last die can be swapped'); }
says('All 4 straps are tied, or 5 with heavy mail'); says('no more than 1 off centre'); says('Lamps carry 2 reaches ahead instead of 3'); says('Spark has 1 lamp a bell instead of 2'); says('only 1 number out of 6 to skip');
for(const f of [3,4]) ok(SIX.every(x=>E.speed(Math.abs(f-x))<2),f+' on the props never surges'); for(const f of [1,2,5,6]) ok(SIX.some(x=>E.speed(Math.abs(f-x))===2),f+' on the props can surge');
for(const R of E.ROUTES) for(const w of R.wind) for(const g of R.tw.includes('gust')?[-1,1]:[0]){ const c=SIX.map(v=>SIX.filter(x=>v+x>=w[0]+g&&v+x<=w[1]+g).length); ok(Math.max(c[2],c[3])===Math.max(...c),`a 3 or a 4 leaves the most ways, wind ${w}: ${c}`); }
says('A first float of 1 leaves 10 ways to finish, a 2 leaves 4 and a 3 leaves only 1'); { const c={}, s={}; for(const a of SIX) for(const b of SIX) for(const d of SIX) for(const e of SIX){ if(a<b&&b<d&&d<e) c[a]=(c[a]||0)+1; if(a>b&&b>d&&d>e) s[a]=(s[a]||0)+1; } ok(same(c,{1:10,2:4,3:1})&&same(s,{4:1,5:4,6:10}),'ways to finish floats and straps'); }
ok(E.ROUTES.every(R=>R.tw.length<=2&&(R.tier>1)===R.tw.length>0),'harder routes have one or two twists'); { const S=Object.assign(E.newGame({gid:'l',route:'g'}),{bell:2,pos:4}); ok(E.apply(S,{t:'roll'}).fx.find(f=>f.k==='late').r===5,'a late boat never goes past the lagoon'); }
says('so you can afford to hover once'); says('At 3 off centre'); says('The gentle routes have winds 3 to 5 numbers wide');
{ const R=o=>E.readRoute(E.routeCode({wind:Array(6).fill([6,8]),boats:['','','','',''],calm:2,tw:[],...o})); ok(R({calm:1})&&R({calm:3})&&!R({calm:4})&&!R({calm:0}),'calm 1 to 3'); ok(R({boats:['llmmhh','','','','']}).boats[0]==='llmmhh'&&R({boats:['lll','','','','']}).boats[0]==='ll','up to 2 of each boat'); ok(same(R({tw:E.TW}).tw,E.TW)&&E.TW.length===5,'any of the 5 twists'); says('any of the 5 twists'); }

// ---------- the page itself, for no route, every route, made routes and nonsense ----------
const made=[{wind:[[2,2],[12,12],[5,9],[6,8],[7,7],[4,8]],boats:['llmmhh','','hh','l','mh'],calm:1,tw:E.TW},{wind:Array(6).fill([5,9]),boats:['','','','',''],calm:3,tw:[]},{wind:Array(6).fill([7,7]),boats:['l','m','h','l','m'],calm:2,tw:['drift']}].map(E.routeCode);
const VOID=new Set(['br','img','hr']);
function balanced(h){ const st=[]; for(const [,c,t] of h.matchAll(/<(\/?)([a-z0-9]+)[^>]*>/g)){ if(VOID.has(t)) continue; if(!c) st.push(t); else if(st.pop()!==t) return false; } return !st.length; }
for(const r of [undefined,null,...E.ROUTES.map(x=>x.id),...made,'nonsense','z0000']){ const m='guide for '+r, h=GUIDE.html({route:r}), R=E.ROUTES.find(x=>x.id===r)||(r&&E.readRoute(r));
  ok(balanced(h),m+': tags'); ok(GUIDE.toc.every(t=>h.split(`id="${t.id}"`).length===2),m+': every heading is there once'); const ids=[...h.matchAll(/ id="([^"]+)"/g)].map(x=>x[1]); ok(new Set(ids).size===ids.length,m+': ids differ');
  ok(!/undefined|NaN|null|\[object|\?\?|>\?</.test(h),m+': a hole in the text'); ok(!/style=|<script|<\/script|href|src=|on[a-z]+=/i.test(h),m+': no styles, scripts or links'); ok([...h.matchAll(/<([a-z0-9]+)/g)].every(x=>'section h3 p ul li table thead tbody tr th td b div'.split(' ').includes(x[1])),m+': simple tags only');
  ok(h.includes('id="g-now"')===!!R,m+': a route section only for a real route'); if(R){ const now=h.slice(0,h.indexOf('</section>')); ok(now.includes(R.name)&&now.includes(`Calm limit ${R.calm}`)&&R.tw.length===(now.match(/<b>(Fog|Gusts|Late boat|Heavy mail|Dim lamp)\.<\/b>/g)||[]).length,m+': what’s special'); const c=R.boats.join('').length; ok(c?now.includes(`<b>${c} boat`):now.includes('No boats at all'),m+': boats counted'); } }
ok(GUIDE.html().length>0,'html() without arguments'); for(const R of E.ROUTES) ok(page.includes(`<b>${R.name}</b>`),R.name+' is in the list'); ok(GUIDE.toc.every(t=>t.title&&!tags(t.title)),'titles are plain words');
ok(!/<\/script/i.test(JSON.stringify(LESSONS.map(l=>l.steps.map(s=>s.say)))),'nothing in the lessons closes a script');
print(n+' checks'); print(bad?bad+' FAILED':'all passed');
