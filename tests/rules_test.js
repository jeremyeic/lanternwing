// Every rule against a situation set up by hand.
let bad=0, n=0; const ok=(c,m)=>{ n++; if(!c){ bad++; print('FAIL '+m); } };
const st=(o={},route='a')=>Object.assign(E.newGame({gid:'t',route}),{phase:'play',boats:['','','','','',''],dice:{A:[1,2,3,4],B:[1,2,3,4]}},o);
const go=(S,...l)=>l.reduce((s,a)=>E.apply(s,a),S), put=(d,s)=>({t:'put',d,s}), no=(S,a,m)=>{ ok(E.why(S,a)!=='',m); let threw=false; try{ E.apply(S,a); }catch(e){ threw=true; } ok(threw,m+' (apply)'); };
// wings: every total against a band, both ways round
for(let a=1;a<=6;a++) for(let b=1;b<=6;b++){ const t=a+b, d=t<6?t-6:t>8?t-8:0, S=go(st({wind:[6,8],dice:{A:[a,1,1,1],B:[b,1,1,1]}}),put(0,'w'),put(0,'w')); ok(S.drift===d,`wings ${a}+${b}`); ok(!!S.over===(Math.abs(d)>=4),'reef only at four'); }
ok(go(st({wind:[6,8],drift:3,dice:{A:[1,1,1,1],B:[3,1,1,1]}}),put(0,'w'),put(0,'w')).drift===1,'drift can be steered back');
ok(go(st({wind:[6,8],drift:3,dice:{A:[5,1,1,1],B:[4,1,1,1]}}),put(0,'w'),put(0,'w')).over.how==='reef','reef');
// props: every pair
for(let a=1;a<=6;a++) for(let b=1;b<=6;b++){ const g=Math.abs(a-b), S=go(st({dice:{A:[a,1,1,1],B:[b,1,1,1]}}),put(0,'p'),put(0,'p')); ok(S.pos===(g===0?0:g<4?1:2),`props ${a},${b}`); }
const pr=(o)=>go(st({dice:{A:[1,1,1,1],B:[6,1,1,1]},...o}),put(0,'p'),put(0,'p'));
ok(pr({boats:['','l','','','','']}).over.how==='boat','a boat in the next reach'); ok(pr({boats:['','','l','','','']}).over.how==='boat','a boat in the second reach of a surge'); ok(!pr({boats:['','','','l','','']}).over,'a boat further on is no danger yet'); ok(pr({pos:4}).over.how==='past','flying past the lagoon'); ok(!pr({pos:3}).over,'reaching the lagoon exactly');
// lamps
for(let v=1;v<=6;v++) for(const s of 'lmh'){ const S=st({boats:['','','',s,'',''],dice:{A:[v,1,1,1],B:[1,1,1,1]}}), fits=E.SIG[s].includes(v); ok((E.why(S,put(0,'l'))==='')===fits,`lamp ${v} on ${s}`); if(fits) ok(go(S,put(0,'l')).boats[3]==='','boat leaves'); }
no(st({boats:['','','','','l','']}),put(0,'l'),'a lamp sees three reaches'); no(st({boats:['','','','l','','']},'d'),put(0,'l'),'in fog it sees two'); ok(!E.why(st({boats:['','','l','','','']},'d'),put(0,'l')),'fog, two away');
{ const S=go(st({boats:['','','l','l','','']}),put(0,'l')); ok(S.boats[2]===''&&S.boats[3]==='l','the nearest boat answers'); }
{ const S=go(st({boats:['','ll','','','','']}),put(0,'l')); ok(S.boats[1]==='l','one boat a signal'); no(Object.assign(E.clone(S),{cur:'A'}),put(1,'l'),'Helm has one lamp'); }
{ let S=st({cur:'B',boats:['','lll','','','',''],dice:{A:[],B:[1,1,2,2,3]}}); S=go(S,put(0,'l'),put(1,'l')); no(S,put(2,'l'),'Spark has two lamps'); ok(S.boats[1]==='l','two signals'); } { let S=st({cur:'B',boats:['','ll','','','',''],dice:{A:[],B:[1,1,2,2]}},'h'); S=go(S,put(0,'l')); no(S,put(1,'l'),'a dim night: one lamp'); }
// floats and straps
const f=(floats,v)=>!E.why(st({floats,dice:{A:[v,1,1,1],B:[1,1,1,1]}}),put(0,'f')), k=(straps,v,r)=>!E.why(st({cur:'B',straps,dice:{A:[1,1,1,1],B:[v,1,1,1]}},r),put(0,'s'));
for(let v=1;v<=6;v++){ ok(f([],v)===(v<=3),'first float '+v); ok(f([2],v)===(v>2&&v<=4),'second float '+v); ok(f([2,4],v)===(v===5),'third float '+v); ok(f([1,2,5],v)===(v===6),'fourth float '+v); ok(!f([1,2,3,4],v),'no fifth float');
  ok(k([],v)===(v>=4),'first strap '+v); ok(k([5],v)===(v>=3&&v<5),'second strap '+v); ok(k([5,3],v)===(v===2),'third strap '+v); ok(k([5,3,2],v)===(v===1),'fourth strap '+v); ok(!k([6,5,4,3],v),'no fifth strap'); ok(k([],v,'f')===(v>=5),'heavy mail, first strap '+v); ok(k([6,4,3,2],v,'f')===(v===1),'heavy mail, fifth strap '+v); }
no(st({cur:'B'}),put(0,'f'),'Spark has no floats'); no(st({cur:'A'}),put(3,'s'),'Helm has no straps');
// the shelf, swapping, keeping dice for the wing and prop
{ let S=go(st(),put(0,'h')); ok(S.shelf[0]===1&&S.cur==='B','shelf'); S=go(S,{t:'swap',d:3,i:0}); ok(S.shelf[0]===4&&S.dice.B[3]===1&&S.cur==='B','a swap doesn’t use the turn'); no(S,{t:'swap',d:0,i:0},'one swap a bell'); S=go(S,put(0,'h'),{t:'swap',d:1,i:1}); no(go(S,put(2,'o')),{t:'swap',d:1,i:0},'still one swap, a turn later'); ok(S.shelf[1]===2,'Helm may swap next'); no(S,put(2,'h'),'the shelf holds two'); }
no(st({dice:{A:[null,null,3,4],B:[1,2,3,4]}}),put(2,'o'),'the last two dice are owed'); ok(!E.why(st({dice:{A:[null,2,3,4],B:[1,2,3,4]}}),put(1,'o')),'a spare die can go overboard'); no(st({wing:{A:3,B:null}}),put(0,'w'),'one die a wing'); no(st({prop:{A:3,B:null}}),put(0,'p'),'one die a prop'); no(st({dice:{A:[null,2,3,4],B:[1,2,3,4]}}),put(0,'w'),'a used die');
// landing: each way it can end, on the last bell
const last=(o,g=[3,4],r='a')=>go(st(Object.assign({bell:5,wind:[2,12],pos:4,floats:[1,2,4,5],straps:[6,4,3,1],wing:{A:3,B:3},dice:{A:[g[0]],B:[g[1]]}},o),r),put(0,'p'),put(0,'p')).over.how;
ok(last({})==='home','home'); ok(last({pos:3})==='short','short'); ok(last({floats:[1,2,4]})==='floats','floats up'); ok(last({straps:[6,4,3]})==='straps','loose mail'); ok(last({},[3,4],'f')==='straps'&&last({straps:[6,5,4,3,1]},[3,4],'f')==='home','heavy mail needs five'); ok(last({drift:1})==='home'&&last({drift:-1})==='home','a little off is fine'); ok(last({drift:2})==='crooked'&&last({drift:-2})==='crooked','crooked'); ok(last({pos:3},[1,6])==='hard','a surge is a hard landing'); ok(last({pos:4},[1,4],'d')==='hard'&&last({pos:4},[2,4],'d')==='home','calm limit'); ok(last({pos:5},[4,4])==='home','hovering down');
// bells: first player swaps over, board clears, twists
{ let S=st({wind:[2,12],dice:{A:[3],B:[4]},wing:{A:3,B:3}}); S=go(S,put(0,'p'),put(0,'p')); ok(S.bell===1&&S.phase==='talk'&&S.cur==='B'&&S.wing.A===null&&S.lamp.B.length===0,'next bell'); no(S,put(0,'w'),'roll first'); S=go(S,{t:'roll'}); ok(S.dice.A.length===4&&S.dice.B.length===4,'four dice each'); no(S,{t:'roll'},'one roll a bell'); }
{ const c={}; for(let i=0;i<200;i++){ const S=go(E.newGame({gid:'g'+i,route:'e'}),{t:'roll'}); c[S.wind[0]-6]=1; ok(S.wind[1]-S.wind[0]===2,'a gust keeps the width'); } ok(c[1]&&c[-1]&&!c[0],'gusts go both ways'); }
{ let S=Object.assign(E.newGame({gid:'q',route:'g'}),{bell:2,pos:1}); const b=S.boats.join('').length, b3=S.boats[3].length; S=go(S,{t:'roll'}); ok(S.boats.join('').length===b+1&&S.boats[3].length===b3+1,'a late boat, two reaches ahead'); }
{ const c=[0,0,0,0,0,0,0]; for(let i=0;i<3000;i++) for(const w of 'AB') go(E.newGame({gid:'d'+i,route:'a'}),{t:'roll'}).dice[w].forEach(v=>c[v]++); ok(c.slice(1).every(x=>Math.abs(x-4000)<260),'fair dice: '+c.slice(1)); }
// route codes: every route survives the trip, and broken ones are refused
for(const R of E.ROUTES){ const c=E.routeCode(R), Q=E.readRoute(c), so=b=>[...b].sort().join(''); ok(c.length===14&&Q&&JSON.stringify([Q.wind,Q.calm,[...Q.tw].sort(),Q.boats.map(so)])===JSON.stringify([R.wind,R.calm,[...R.tw].sort(),R.boats.map(so)]),'route code '+R.name); const S=E.newGame({gid:'c',route:c}); ok(S.route===c&&E.bells(S)===6&&E.end(S)===5,'a made route plays'); }
for(const c of ['','z','zzzzz','z0000000000000','z00000000000100','y0000000000010','z______0000010','z000000~000010']) ok(E.readRoute(c)===null,'refused: '+c);
print(n+' checks'); print(bad?bad+' FAILED':'all passed');
