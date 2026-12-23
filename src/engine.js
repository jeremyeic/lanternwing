// ===== ENGINE: the rules of Lanternwing. Pure: apply(state, action) returns a new state. =====
// Two crew bring a night-mail flying boat down a lantern-lit channel. A = Helm, B = Spark.
// Each bell: talk, roll four dice each in secret, then place them in turn without talking.
const E = (() => {
const SIDE = {A:'Helm', B:'Spark'};
const opp = s => s==='A'?'B':'A';
const clone = o => JSON.parse(JSON.stringify(o));
const DICE = 4, FLOATS = 4, SHELF = 2, REEF = 4, LEVEL = 1, LOGMAX = 160;
const SIG = {l:[1,2], m:[3,4], h:[5,6]};                 // a boat answers one kind of lamp signal
const SIGN = {l:'low', m:'middle', h:'high'};
// wind: the band the two Wings dice should add up to, one per bell (so its length is the number of bells).
// boats: the signals waiting in each reach, from the first reach after the start to the lagoon.
// calm: the widest gap between the Props dice that still makes a gentle touchdown on the last bell.
// tw: fog (lamps see 2 reaches, not 3), gust (the wind shifts by one when you roll), drift (a late boat appears),
//     heavy (a fifth strap), dim (Spark has one lamp)
const ROUTES = [
  {id:'a', name:'Teacup Cove',      tier:1, wind:[[5,9],[5,9],[6,9],[5,8],[5,9],[6,8]], boats:['','l','m','h','lm'], calm:3, tw:[]},
  {id:'b', name:'Heron Steps',      tier:1, wind:[[5,8],[6,9],[6,9],[5,8],[6,8],[6,8]], boats:['','m','lh','','mh'], calm:3, tw:[]},
  {id:'c', name:'Saltglass Bay',    tier:1, wind:[[6,9],[5,8],[5,7],[6,9],[6,8],[6,8]], boats:['l','','mh','l','h'], calm:3, tw:[]},
  {id:'d', name:'Mothwick Harbour', tier:2, wind:[[6,8],[5,7],[7,9],[6,8],[6,8],[6,8]], boats:['','lm','h','lm','h'], calm:2, tw:['fog']},
  {id:'e', name:'The Combs',        tier:2, wind:[[6,8],[7,9],[5,7],[6,8],[6,8],[6,8]], boats:['l','mh','','lh','m'], calm:3, tw:['gust']},
  {id:'f', name:'Parcel Rock',      tier:2, wind:[[6,8],[6,8],[7,9],[5,7],[6,8],[6,8]], boats:['','lh','m','h','m'], calm:3, tw:['heavy']},
  {id:'g', name:'Old Bell Sound',   tier:3, wind:[[6,8],[8,10],[6,8],[4,6],[6,8],[7,8]], boats:['','lmh','m','lh','m'], calm:2, tw:['drift']},
  {id:'h', name:'Candlewreck',      tier:3, wind:[[5,7],[7,9],[7,9],[5,7],[6,8],[6,7]], boats:['m','lh','','lmh','h'], calm:2, tw:['dim']},
  {id:'j', name:'Thornsea Gate',    tier:3, wind:[[7,8],[5,6],[8,9],[6,7],[5,7],[7,8]], boats:['l','mh','lh','m','lh'], calm:2, tw:['gust','drift']},
  {id:'i', name:'Widow Lantern',    tier:4, wind:[[6,8],[5,6],[8,9],[6,8],[7,8],[6,8]], boats:['l','hm','l','mh','m'], calm:2, tw:['fog','heavy']},
  {id:'k', name:'The Drowned Stair',tier:4, wind:[[6,7],[8,9],[5,6],[7,8],[6,7],[7,8]], boats:['m','hh','l','lm','mh'], calm:1, tw:['fog','dim']},
  {id:'l', name:'Last Light',       tier:4, wind:[[7,8],[5,6],[8,9],[5,6],[7,8],[7,7]], boats:['m','lh','mm','lh','lh'], calm:1, tw:['gust','heavy']},
];
// A route made in the route builder is its own id: 'z' and 13 characters, so it fits in a link or an invite.
//   6 winds (lowest total and width), 5 reaches (how many of each boat, 0 to 2), the calm limit, the twists
const TW = ['fog','gust','drift','heavy','dim'], C64 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
function routeCode(r){
  const n=(b,c)=>Math.min(2,[...b].filter(x=>x===c).length);
  return 'z'+r.wind.map(([lo,hi])=>C64[(lo-2)*5+Math.min(4,hi-lo)]).join('')+r.boats.map(b=>C64[n(b,'l')*9+n(b,'m')*3+n(b,'h')]).join('')+C64[r.calm]+C64[TW.reduce((m,t,i)=>m|(r.tw.includes(t)?1<<i:0),0)];
}
const made = {};
function readRoute(c){                                    // null unless it is a whole, sensible code
  if(made[c]) return made[c]; if(!/^z[0-9A-Za-z_-]{13}$/.test(c||'')) return null;
  const v=[...c.slice(1)].map(x=>C64.indexOf(x)), wind=v.slice(0,6).map(x=>[2+Math.floor(x/5),2+Math.floor(x/5)+x%5]), b=v.slice(6,11);
  if(wind.some(([lo,hi])=>hi>12) || b.some(x=>x>26) || v[11]<1 || v[11]>3 || v[12]>31) return null;
  return made[c]={id:c, name:'Your own route', tier:0, wind, boats:b.map(x=>'l'.repeat(Math.floor(x/9))+'m'.repeat(Math.floor(x/3)%3)+'h'.repeat(x%3)), calm:v[11], tw:TW.filter((_,i)=>v[12]>>i&1)};
}
const routeOf = id => ROUTES.find(r => r.id===id) || readRoute(id) || ROUTES[0];
const has = (S,t) => routeOf(S.route).tw.includes(t);

function rnd(S){ let t=(S.rng=(S.rng+0x6D2B79F5)|0); t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; }
function seedOf(s){ let h=0x811c9dc5; s=String(s); for(let i=0;i<s.length;i++){ h^=s.charCodeAt(i); h=Math.imul(h,0x01000193); } return h|0; }
// A copy to play on. quiet leaves the log out: the crewmate tries thousands of moves.
function copy(S,quiet){ return Object.assign({},S,{dice:{A:S.dice.A.slice(),B:S.dice.B.slice()},wing:{A:S.wing.A,B:S.wing.B},prop:{A:S.prop.A,B:S.prop.B},lamp:{A:S.lamp.A.slice(),B:S.lamp.B.slice()},
  floats:S.floats.slice(),straps:S.straps.slice(),shelf:S.shelf.slice(),swapped:{A:S.swapped.A,B:S.swapped.B},boats:S.boats.slice(),wind:S.wind.slice(),over:S.over?{...S.over}:null,log:quiet||!S.log?null:S.log.slice(),fx:[]}); }
const die = S => 1+Math.floor(rnd(S)*6);
function log(S,w,t){ if(!S.log) return; S.log.push({w,t,v:S.v,n:S.bell}); if(S.log.length>LOGMAX) S.log.shift(); }

const bells = S => routeOf(S.route).wind.length;
const end = S => S.boats.length-1;                       // the lagoon is the last reach
const look = S => has(S,'fog')?2:3;
const lamps = (S,w) => w==='A'?1:has(S,'dim')?1:2;
const straps = S => has(S,'heavy')?5:4;
const speed = gap => gap===0?0:gap<4?1:2;                // props in step hover; a wide gap surges
const actor = S => S.phase==='over'?null:S.cur;
const left = (S,w) => S.dice[w].filter(x=>x!=null).length;
const owed = (S,w) => (S.wing[w]==null?1:0)+(S.prop[w]==null?1:0);
const signal = v => v<3?'l':v<5?'m':'h';
// the nearest boat ahead that answers this die, or null
function answers(S,v){ const s=signal(v); for(let r=S.pos+1;r<=Math.min(end(S),S.pos+look(S));r++) if(S.boats[r].includes(s)) return r; return null; }
// Floats go down in rising order, straps tighten in falling order; the early ones leave room for the rest.
function floatOK(S,v){ const n=S.floats.length; return n<FLOATS && v>(n?S.floats[n-1]:0) && v<=7-FLOATS+n; }
function strapOK(S,v){ const n=S.straps.length, N=straps(S); return n<N && v<(n?S.straps[n-1]:7) && v>=N-n; }

function newGame(o){
  const R=routeOf(o.route);
  const S={gid:o.gid, route:R.id, v:0, rng:seedOf('lw:'+o.gid+':'+R.id), bell:0, phase:'talk', first:'A', cur:'A', dice:{A:[],B:[]}, wing:{A:null,B:null}, prop:{A:null,B:null},
    lamp:{A:[],B:[]}, floats:[], straps:[], shelf:[], swapped:{A:false,B:false}, pos:0, boats:['',...R.boats], drift:0, wind:R.wind[0].slice(), over:null, log:[], fx:[], by:null};
  log(S,null,`The night mail sets out for ${R.name}.`);
  return S;
}
function finish(S,ok,how){ if(S.over) return; S.over={ok,how}; S.phase='over'; S.fx.push({k:'over',ok,how}); }

function legal(S){
  if(S.phase==='over') return [];
  if(S.phase==='talk') return [{t:'roll'}];
  const w=S.cur, out=[], spare=left(S,w)>owed(S,w), seen=new Set();
  S.dice[w].forEach((v,d)=>{
    if(v==null) return;
    if(!S.swapped[w]) S.shelf.forEach((x,i)=>{ if(x!==v) out.push({t:'swap',d,i}); });
    if(seen.has(v)) return; seen.add(v);                 // two dice with the same number: one entry is enough
    if(S.wing[w]==null) out.push({t:'put',d,s:'w'});
    if(S.prop[w]==null) out.push({t:'put',d,s:'p'});
    if(!spare) return;
    if(S.lamp[w].length<lamps(S,w) && answers(S,v)!=null) out.push({t:'put',d,s:'l'});
    if(w==='A' && floatOK(S,v)) out.push({t:'put',d,s:'f'});
    if(w==='B' && strapOK(S,v)) out.push({t:'put',d,s:'s'});
    if(S.shelf.length<SHELF) out.push({t:'put',d,s:'h'});
    out.push({t:'put',d,s:'o'});                         // overboard
  });
  return out;
}
function why(S,a){                                       // '' when the action is fine, else what to tell the player
  if(S.phase==='over') return 'The flight is over';
  if(a.t==='roll') return S.phase==='talk'?'':'The dice are already out';
  if(S.phase!=='play') return 'Roll the dice first';
  const w=S.cur, v=S.dice[w][a.d]; if(v==null) return 'That die has been used';
  if(a.t==='swap') return S.swapped[w]?'One swap a bell':S.shelf[a.i]==null?'Nothing there to swap':S.shelf[a.i]===v?'That’s the same number':'';
  if(a.t!=='put') return 'Unknown move';
  if(a.s==='w') return S.wing[w]==null?'':'Your wing is set';
  if(a.s==='p') return S.prop[w]==null?'':'Your prop is set';
  if(left(S,w)<=owed(S,w)) return 'Keep this die: your wing and prop both need one';
  if(a.s==='l') return S.lamp[w].length>=lamps(S,w)?'Your lamp is lit already':answers(S,v)==null?`No boat in sight answers a ${SIGN[signal(v)]} signal`:'';
  if(a.s==='f') return w!=='A'?'Helm lowers the floats':floatOK(S,v)?'':S.floats.length>=FLOATS?'The floats are down':'That number doesn’t fit the next float';
  if(a.s==='s') return w!=='B'?'Spark ties the straps':strapOK(S,v)?'':S.straps.length>=straps(S)?'The mail is tied down':'That number doesn’t fit the next strap';
  if(a.s==='h') return S.shelf.length<SHELF?'':'The shelf is full';
  return a.s==='o'?'':'No such place';
}
function setWings(S){
  const sum=S.wing.A+S.wing.B, [lo,hi]=S.wind, d=sum<lo?sum-lo:sum>hi?sum-hi:0;
  S.drift+=d; S.fx.push({k:'wings',sum,d,drift:S.drift});
  log(S,null,d?`Wings add up to ${sum}: the boat slides ${Math.abs(d)} to ${d<0?'port':'starboard'}.`:`Wings add up to ${sum}: steady in the wind.`);
  if(Math.abs(S.drift)>=REEF) finish(S,false,'reef');
}
function setProps(S){
  const gap=Math.abs(S.prop.A-S.prop.B), n=speed(gap); S.fx.push({k:'props',gap,n});
  log(S,null,n?`Props ${gap} apart: ahead ${n} reach${n>1?'es':''}.`:'Props in step: the boat hangs where it is.');
  for(let i=0;i<n && !S.over;i++){
    S.pos++; if(S.pos>end(S)){ finish(S,false,'past'); break; }
    S.fx.push({k:'move',to:S.pos}); if(S.boats[S.pos]) finish(S,false,'boat');
  }
}
function land(S){
  const R=routeOf(S.route), gap=Math.abs(S.prop.A-S.prop.B);
  const how=S.pos<end(S)?'short':S.floats.length<FLOATS?'floats':S.straps.length<straps(S)?'straps':Math.abs(S.drift)>LEVEL?'crooked':gap>R.calm?'hard':'home';
  finish(S,how==='home',how);
}
function nextBell(S){
  S.bell++; if(S.bell>=bells(S)) return land(S);
  S.first=opp(S.first); S.cur=S.first; S.phase='talk'; S.wing={A:null,B:null}; S.prop={A:null,B:null}; S.lamp={A:[],B:[]}; S.dice={A:[],B:[]}; S.swapped={A:false,B:false};
  S.wind=routeOf(S.route).wind[S.bell].slice(); S.fx.push({k:'bell',n:S.bell});
}
function apply(S0,a,quiet){
  const bad=why(S0,a); if(bad) throw new Error(bad);
  const S=copy(S0,quiet), w=S.cur; S.v++; S.fx=[]; S.by=w;
  if(a.t==='roll'){
    for(const x of ['A','B']) S.dice[x]=Array.from({length:DICE},()=>die(S));
    if(has(S,'gust')){ const g=rnd(S)<.5?-1:1; S.wind=S.wind.map(x=>x+g); S.fx.push({k:'gust',g}); log(S,null,`A gust: the wind now wants ${S.wind.join(' to ')}.`); }
    if(has(S,'drift') && S.bell===2){ const r=Math.min(end(S),S.pos+2), s='lmh'[Math.floor(rnd(S)*3)]; S.boats[r]+=s; S.fx.push({k:'late',r,s}); log(S,null,'A late boat drifts into the channel.'); }
    S.phase='play'; S.fx.push({k:'roll'}); return S;
  }
  const v=S.dice[w][a.d];
  if(a.t==='swap'){ S.dice[w][a.d]=S.shelf[a.i]; S.shelf[a.i]=v; S.swapped[w]=true; S.fx.push({k:'swap',w,i:a.i,v}); log(S,w,`leaves a ${v} on the shelf and takes a ${S.dice[w][a.d]}.`); return S; }
  S.dice[w][a.d]=null; S.fx.push({k:'put',w,s:a.s,v});
  const say={w:'on the wing',p:'on the prop',f:'on a float',s:'on a strap',h:'on the shelf',o:'overboard'};
  if(a.s!=='l') log(S,w,`puts a ${v} ${say[a.s]}.`);
  if(a.s==='w'){ S.wing[w]=v; if(S.wing[opp(w)]!=null) setWings(S); }
  else if(a.s==='p'){ S.prop[w]=v; if(S.prop[opp(w)]!=null) setProps(S); }
  else if(a.s==='l'){ const r=answers(S,v), s=signal(v); S.lamp[w].push(v); S.boats[r]=S.boats[r].replace(s,''); S.fx.push({k:'clear',r,s}); log(S,w,`signals with a ${v}: a boat pulls out of reach ${r}.`); }
  else if(a.s==='f') S.floats.push(v);
  else if(a.s==='s') S.straps.push(v);
  else if(a.s==='h') S.shelf.push(v);
  if(S.over) return S;
  if(!left(S,'A') && !left(S,'B')) nextBell(S); else S.cur=left(S,opp(w))?opp(w):w;
  return S;
}
return {TW,routeCode,readRoute,copy,FLOATS,SIDE,ROUTES,SIG,SIGN,DICE,SHELF,REEF,LEVEL,opp,clone,routeOf,has,newGame,legal,why,apply,actor,bells,end,look,lamps,straps,speed,signal,answers,floatOK,strapOK,left,owed,seedOf};
})();
