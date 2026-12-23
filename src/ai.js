// ===== The computer crewmate. It only uses what its own seat can see: its dice, and everything on the board. =====
// choose(S, level): 0 goes by feel, 1 and 2 imagine how the rest of the bell could go (2 for longer).
const AI = (() => {
const {opp} = E;
const TRIES = [0,10,40], KEEP = 6;
// How good is a board, as far as both players can see? Higher is better.
function board(S){
  if(S.over) return S.over.ok?400:-400;
  const L=E.end(S), togo=L-S.pos, moved=S.phase==='play'&&S.prop.A!=null&&S.prop.B!=null, n0=E.bells(S)-S.bell-(moved?1:0), d=Math.abs(S.drift); let n=0;
  n-=[0,3,14,45][d]||0;
  const early=n0-togo;                                   // bells to spare: one is comfortable, more means hovering, fewer means surging
  n-=early>1?(early-1)*22:early<0?-early*18:early===1?2:0;
  for(let r=S.pos+1;r<=L;r++) n-=S.boats[r].length*(r===S.pos+1?26:r===S.pos+2?15:9);
  n+=S.floats.length*11+S.straps.length*11;
  if(S.floats.length<E.FLOATS) n-=Math.max(0,(S.floats[S.floats.length-1]||0)-S.floats.length-1)*2.5;
  const N=E.straps(S); if(S.straps.length&&S.straps.length<N) n-=Math.max(0,(7-S.straps.length-1)-S.straps[S.straps.length-1])*2.5;
  const needF=E.FLOATS-S.floats.length, needS=N-S.straps.length; n-=Math.max(0,needF-n0)*30+Math.max(0,needS-n0)*30;
  return n+S.shelf.length;
}
// The first half of a pair: a middling number leaves the other player the most ways to finish it well.
function half(S,s,v){
  let n=0; for(let x=1;x<=6;x++){
    if(s==='w'){ const t=v+x, d=t<S.wind[0]?t-S.wind[0]:t>S.wind[1]?t-S.wind[1]:0, e=Math.abs(S.drift+d); n-=e>=E.REEF?60:[0,3,14,45][e]; }
    else { const k=E.speed(Math.abs(v-x)), T=E.copy(S,true); T.pos+=k; n+=T.pos>E.end(S)||(k&&S.boats[S.pos+1])||(k>1&&S.boats[S.pos+2])?-60:board(Object.assign(T,{prop:{A:1,B:1}}))-board(S); }
  }
  return n/6*.6;
}
function feel(S,a){
  const w=S.cur, o=opp(w);
  if(a.t==='swap'){ const T=E.apply(S,a,true); let m=-1e9; for(const b of E.legal(T)) if(b.t==='put') m=Math.max(m,feel(T,b)); return m-1; }
  if((a.s==='w'&&S.wing[o]==null)||(a.s==='p'&&S.prop[o]==null)) return board(S)+half(S,a.s,S.dice[w][a.d]);
  return board(E.apply(S,a,true))-(a.s==='o'?1:0);
}
function best(S,l){ let b=null, m=-Infinity; for(const a of l){ const x=feel(S,a); if(x>m){ m=x; b=a; } } return b; }
// Deal the other seat dice at random (they're a secret), then play the bell out by feel.
function imagine(S,w,rand){
  let T=E.copy(S,true); const o=opp(w), bell=S.bell; T.dice[o]=T.dice[o].map(v=>v==null?null:1+Math.floor(rand()*6)); T.rng=Math.floor(rand()*2**31);
  let guard=0; while(!T.over && T.bell===bell && guard++<40) T=E.apply(T,best(T,E.legal(T)),true);
  return board(T);
}
function choose(S,level=1){
  const l=E.legal(S); if(l.length<=1) return l[0]||null;
  const w=S.cur, ranked=l.map(a=>({a,f:feel(S,a)})).sort((x,y)=>y.f-x.f), N=TRIES[level]; if(!N) return ranked[0].a;
  // The same position always gives the same answer, and the seed holds nothing the seat can't see.
  let seed=E.seedOf(JSON.stringify([S.dice[w],S.wing,S.prop,S.shelf,S.pos,S.drift,S.bell,S.boats,S.floats,S.straps])); const rand=()=>{ seed=(seed+0x6D2B79F5)|0; let t=Math.imul(seed^(seed>>>15),seed|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; };
  let top=null, m=-Infinity;
  for(const {a,f} of ranked.slice(0,KEEP)){ const T=E.apply(S,a,true); let n=0; for(let i=0;i<N;i++) n+=T.over||T.bell!==S.bell?board(T):imagine(T,w,rand); n=n/N+f*.05; if(n>m){ m=n; top=a; } }
  return top;
}
return {choose,feel,board};
})();
