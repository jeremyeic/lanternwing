// How the routes play: how often a crew gets home, and whether the dice are worth something.
const N=+GAMES, LV=+LEVEL; if(ONLY==='a') print(`level ${LV}, ${N} flights a route\nroute               tier home  overboard shelf swaps one-choice turns  why flights fail`);
for(const R of E.ROUTES.filter(r=>r.id===ONLY)){ const h={}, c={o:0,h:0,sw:0,put:0,one:0,t:0};
  for(let i=0;i<N;i++){ let S=E.newGame({gid:'g'+i,route:R.id}); while(!S.over){ const a=AI.choose(S,LV); if(a.t==='put'){ c.put++; if(a.s==='o') c.o++; if(a.s==='h') c.h++; if(E.legal(S).length<2) c.one++; } if(a.t==='swap') c.sw++; if(a.t!=='roll') c.t++; S=E.apply(S,a); } h[S.over.how]=(h[S.over.how]||0)+1; }
  const p=(x,y)=>(String(Math.round(100*x/y))+'%').padStart(4), home=h.home||0; delete h.home;
  print(R.name.padEnd(20)+R.tier+'   '+p(home,N)+'   '+p(c.o,c.put)+'     '+p(c.h,c.put)+'  '+(c.sw/N).toFixed(1).padStart(4)+'   '+p(c.one,c.put)+'     '+(c.t/N).toFixed(0).padStart(3)+'   '+Object.entries(h).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+' '+Math.round(100*v/N)+'%').join(', ')); }
