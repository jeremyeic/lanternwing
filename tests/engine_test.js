let bad=0; const ok=(c,m)=>{ if(!c){ bad++; print('FAIL '+m); } };
const play=(route,gid,pick)=>{ let S=E.newGame({gid,route}), n=0; while(S.phase!=='over'){ const l=E.legal(S); ok(l.length>0,'stuck '+route+gid); if(!l.length) break; l.forEach(a=>ok(!E.why(S,a),'legal but refused')); const before=JSON.stringify(S); const T=E.apply(S,pick(S,l)); ok(JSON.stringify(S)===before,'apply changed its input'); S=T; if(++n>200){ ok(false,'endless'); break; } } return S; };
// random play never gets stuck, and the same moves give the same flight
let x=7; const r=n=>{ x=(x*1103515245+12345)&0x7fffffff; return (x>>8)%n; };
for(const R of E.ROUTES) for(let i=0;i<150;i++){ const moves=[]; const S=play(R.id,'r'+i,(s,l)=>{ const a=l[r(l.length)]; moves.push(a); return a; }); let T=E.newGame({gid:'r'+i,route:R.id}); moves.forEach(a=>T=E.apply(T,a)); ok(JSON.stringify(T)===JSON.stringify(S),'replay differs'); }
ok(E.speed(0)===0&&E.speed(1)===1&&E.speed(3)===1&&E.speed(4)===2,'speed');
// the crewmate must not depend on dice it can't see
{ let S=E.apply(E.newGame({gid:'peek',route:'a'}),{t:'roll'}); const a=JSON.stringify(AI.choose(S)); for(let i=1;i<=6;i++){ const T=E.clone(S); T.dice[E.opp(S.cur)]=[i,i,i,i]; T.rng=i; ok(JSON.stringify(AI.choose(T))===a,'the crewmate peeked'); } }
const N=+(this.GAMES||300); print('route               tier  home   why flights fail');
for(const R of E.ROUTES){ const h={}; for(let i=0;i<N;i++){ const S=play(R.id,'g'+i,s=>AI.choose(s)); h[S.over.how]=(h[S.over.how]||0)+1; } const home=h.home||0; delete h.home; print(R.name.padEnd(20)+R.tier+'    '+String(Math.round(100*home/N)).padStart(3)+'%   '+Object.entries(h).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+' '+Math.round(100*v/N)+'%').join(', ')); }
print(bad?bad+' FAILED':'all passed');
