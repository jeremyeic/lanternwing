let bad=0; const ok=(c,m)=>{ if(!c){ bad++; print('FAIL '+m); } };
let x=7; const r=n=>{ x=(x*1103515245+12345)&0x7fffffff; return (x>>8)%n; };
for(const R of E.ROUTES) for(let i=0;i<150;i++){
  let S=E.newGame({gid:'r'+i,route:R.id}), T=S, k=0;
  while(!S.over){ const l=E.legal(S); if(!l.length||++k>200){ ok(false,'stuck '+R.id+i); break; } l.forEach(a=>ok(!E.why(S,a),'legal but refused'));
    if(S.phase==='play'){ const D=S.dice[S.cur], key=a=>a.t+D[a.d]+(a.t==='put'?a.s:S.shelf[a.i]), L=new Set(l.map(key)); for(let d=0;d<4;d++){ for(const s of 'wplfsho'){ const a={t:'put',d,s}; if(!E.why(S,a)) ok(L.has(key(a)),'allowed but not listed '+key(a)); } for(let i=0;i<2;i++){ const a={t:'swap',d,i}; if(!E.why(S,a)) ok(L.has(key(a)),'allowed but not listed '+key(a)); } } }
    const a=l[r(l.length)], was=JSON.stringify(S), N=E.apply(S,a); ok(JSON.stringify(S)===was,'apply changed its input'); T=E.apply(T,a); ok(JSON.stringify(T)===JSON.stringify(N),'replay differs'); S=N; }
}
for(const lv of [0,1]) for(let g=0;g<12;g++){ let S=E.apply(E.newGame({gid:'peek'+g,route:'g'}),{t:'roll'}); const a=JSON.stringify(AI.choose(S,lv)); for(let i=1;i<=6;i++){ const T=E.clone(S); T.dice[E.opp(S.cur)]=[i,i,i,i]; T.rng=i; ok(JSON.stringify(AI.choose(T,lv))===a,'the crewmate peeked'); } }
print(bad?bad+' FAILED':'all passed');
