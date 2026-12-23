// ===== The computer crewmate. It only uses what its own seat can see: its dice, and everything on the board. =====
const AI = (() => {
const {opp} = E;
// How good is a board, as far as both players can see? Higher is better.
function board(S){
  if(S.over) return S.over.ok?1000:-1000;
  const L=E.end(S), togo=L-S.pos, bellsLeft=E.bells(S)-S.bell, d=Math.abs(S.drift); let n=0;
  n-=[0,2,9,26][d]||0;
  n-=6*Math.abs(togo-Math.min(L,bellsLeft-(S.prop.A!=null&&S.prop.B!=null?1:0)));
  for(let r=S.pos+1;r<=L;r++) n-=S.boats[r].length*(r===S.pos+1?14:r===S.pos+2?9:6);
  n+=S.floats.length*7+S.straps.length*7-(S.floats[S.floats.length-1]||0)*.8+(S.straps[S.straps.length-1]||0)*.8;
  return n+S.shelf.length*.8;
}
// The other half of a pair isn't known, so try all six numbers, leaning towards the ones that work out well:
// a crewmate with several dice picks a good one.
function hoped(S,w,s,v,k){
  const vals=[];
  for(let x=1;x<=6;x++){ const T=E.clone(S), o=opp(w); T.dice[o]=[x,1,1,1]; T.dice[w]=T.dice[w].map(y=>y); T.cur=o; T[s==='w'?'wing':'prop'][o]=null; vals.push(board(E.apply(T,{t:'put',d:0,s}))); }
  vals.sort((a,b)=>b-a); let p=1, sum=0; const q=1-Math.pow(5/6,Math.max(1,k));
  vals.forEach((x,i)=>{ const c=i===5?p:p*q; sum+=c*x; p-=c; });
  return sum;
}
function score(S,a){
  const w=S.cur, o=opp(w);
  if(a.t==='swap'){ const T=E.apply(S,a); return Math.max(...E.legal(T).map(b=>score(T,b)))-1.5; }
  const T=E.apply(S,a);
  if((a.s==='w'&&S.wing[o]==null)||(a.s==='p'&&S.prop[o]==null)) return hoped(T,w,a.s,S.dice[w][a.d],E.left(S,o)-1)-3;
  return board(T)-(a.s==='o'?2:0);
}
function choose(S){
  const l=E.legal(S); if(l.length===1) return l[0];
  let best=null, bs=-Infinity; for(const a of l){ const x=score(S,a); if(x>bs){ bs=x; best=a; } } return best;
}
return {choose,score,board};
})();
