let bad=0,n=0; const ok=(c,m)=>{ n++; if(!c){ bad++; print('FAIL '+m); } };
for(const a of [{t:'roll'},...[0,1,2,3].flatMap(d=>[...'wplfsho'].map(s=>({t:'put',d,s}))),...[0,1,2,3].flatMap(d=>[0,1].map(i=>({t:'swap',d,i})))]) ok(JSON.stringify(P.decode(P.encode(a)))===JSON.stringify(a),'code '+JSON.stringify(a));
for(const c of ['','u','p','p4w','p0x','s02','rr','pw0']){ let t=false; try{ P.decode(c); }catch(e){ t=true; } ok(t,'refused '+c); }
for(const route of [...E.ROUTES.map(r=>r.id),...E.ROUTES.map(E.routeCode)]) for(let k=0;k<20;k++){
  const G={gid:'ab'+b(k)+'9z',route,hostSeat:k%2?'A':'B',names:{A:'Ann-Mary',B:'Bo'},moves:[]}; let S=P.fresh(G);
  while(!S.over){ const l=E.legal(S), a=l[(S.v*7+k*3)%l.length]; G.moves.push(P.encode(a)); S=P.step(S,P.encode(a)); }
  ok(P.stateHash(P.replay(G))===P.stateHash(S),'replay'); ok(G.moves.length<1296,'move numbers fit');
  const all=[P.msgN(G),...P.msgO(G),P.msgJ(G),P.msgX(G,'A'),P.msgY(G,'B'),P.msgA(G,'A','abcd1234'),P.msgA(G,'B',null),...G.moves.map((_,i)=>P.msgM(G,i,'q'))]; ok(all.every(x=>x.length<=16&&P.parse(x)),'every message is short and reads back');
  const N=P.parse(P.msgN(G)), O=P.msgO(G).map(P.parse); ok(N.hostSeat===G.hostSeat&&(P.made(G)?N.opts==='z'&&'z'+O[0].code+O[1].code===route:N.opts===route&&!O.length),'the invite carries the route');
}
function b(k){ return k.toString(36).padStart(1,'0').slice(-1); }
{ const S=E.apply(E.newGame({gid:'aaaaa',route:'a'}),{t:'roll'}), T=E.clone(S); T.dice.B[0]=T.dice.B[0]%6+1; ok(P.stateHash(S)!==P.stateHash(T),'the check covers the dice'); }
print(n+' checks'); print(bad?bad+' FAILED':'all passed');
