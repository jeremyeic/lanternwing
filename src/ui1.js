// ===== UI 1: state on this device, who may see and do what, and playing moves out one by one =====
const $ = s => document.querySelector(s);
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const {opp,SIDE} = E;
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const LS = {get(k,d){ try{ const v=localStorage.getItem('lanternwing.'+k); return v==null?d:JSON.parse(v); }catch(e){ return d; } }, set(k,v){ try{ localStorage.setItem('lanternwing.'+k,JSON.stringify(v)); }catch(e){} if(k==='games') soonTell(); }};
// Pocket Table's list of flights in progress (ONGOING, before the transports): told at start and a moment after the saved flights change.
let tellT=0; const tellOngoing = () => ONGOING.tell(games,NEAR.has), soonTell = () => { clearTimeout(tellT); tellT=setTimeout(tellOngoing,250); };
// The saved flights (read here, before anything else starts, so ?appdelete below can stop the page right after).
let games = LS.get('games',{})||{}, book = LS.get('book',{})||{};
const isSaved = id => typeof id==='string'&&Object.prototype.hasOwnProperty.call(games,id);
// A saved flight goes from this device only: the trash button in Your flights, and Pocket Table's Delete. Its nearby marks go
// with it at once: SYNC's tick would forget them within a second, but ?appdelete stops before that runs.
function forgetFlight(gid){ delete games[gid]; LS.set('games',games); if(NEAR.on) NEAR.keep(x=>x!==gid); }
// ?appdelete=<id>, in the app only (games-ios/docs/LAYOUT.md section 4): its hidden view deletes that flight as the trash
// button does, tells the new list once and stops here, before the turn alerts, the sound, the scene, the transports and the
// service worker start. Nothing else is written.
if(/[?&]appdelete=/.test(location.search)&&window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.app){
  const id=new URLSearchParams(location.search).get('appdelete'); if(isSaved(id)) forgetFlight(id); clearTimeout(tellT); tellOngoing();
  throw new Error('appdelete: the flight is deleted and the list told, nothing else runs'); }
const prefs = Object.assign({coach:true,hide:true,sure:true,alerts:false,seen:{},fx:true,music:true,haptic:true,gfx:'auto',fast:false,lvl:1,route:'a',made:''},LS.get('prefs',{})||{});
const savePrefs = () => LS.set('prefs',prefs);
function alertId(){ let id=LS.get('alertId',null); if(!/^[0-9a-z]{8}$/.test(id||'')){ id=[...crypto.getRandomValues(new Uint8Array(8))].map(x=>(x%36).toString(36)).join(''); LS.set('alertId',id); } return id; }
const myAlert = () => prefs.alerts?alertId():null;
if(NEAR.alertsDefault()){ prefs.alerts=true; savePrefs(); }
NEAR.alertTopic = () => prefs.alerts?ALERT.topic(alertId()):'';

// The scene and the sound may be missing (no WebGL, an old device): the game plays on without them.
const WD = typeof WORLD!=='undefined'?WORLD:{init(){},gfx(){},resize(){},pause(){},sync(){},play:()=>Promise.resolve(),rush(){},home(){},board(){},reachAt:()=>null};
const SX = typeof SFX!=='undefined'?SFX:{init(){},unlock(){},play(){},music(){},on(){},musicOn(){},hold(){}};
const snd = (n,o) => { try{ SX.play(n,o); }catch(_){} };
// Pocket Table's own Settings (games-ios/docs/LAYOUT.md section 5): window.__appAudio = {fx, music} counts on top of the switches
// here, and an appaudio event says it changed: the music stops or starts and the effects stop at once. The websites have none.
const appSays = k => (window.__appAudio||{})[k]!==false;
function sounds(){ SX.on(prefs.fx&&appSays('fx')); SX.musicOn(prefs.music&&appSays('music')); }
addEventListener('appaudio',()=>{ try{ sounds(); }catch(_){} if(ui.sheet&&ui.sheet.k==='settings') renderLayer(); });
function hap(kind){ if(!prefs.haptic) return;
  try{ if(NEAR.on){ window.webkit.messageHandlers.app.postMessage({op:'haptic',kind}); return; } }catch(_){}
  try{ if(navigator.userActivation&&navigator.userActivation.hasBeenActive&&navigator.vibrate) navigator.vibrate({light:8,medium:18,ok:[12,40,18],bad:[40,40,40]}[kind]||10); }catch(_){} }

// S is the real state, always up to date. V is what the screen shows: it follows S as each move is played out.
let G=null, S=null, V=null, applied=0, myName=LS.get('name','');
const ui = {home:true,sheet:null,sel:null,aim:null,open:-1,hseat:LS.get('seat','A'),toastQ:[],joining:null,invite:null,joinBox:false,nearBox:false,asTable:false,over:false,overSeen:null,quietUntil:0,quietCap:0,fresh:false};
const quiet = () => Date.now()<ui.quietUntil;
// Report a problem (games-ios docs/LAYOUT.md section 7): the open flight's saved record, how it is played, the screen and
// sheet showing, the prefs and the logbook go with it. Only what this device keeps. Never this device's own alert id: sentA
// says only whether one was sent. (The shared block drops the other player's alertIds itself.)
REPORT.setup({game:'lanternwing',name:()=>myName,state:()=>{
  const mode=!G?null:G.lesson?'lesson':G.ai?'computer':G.role==='local'?'one device':G.table?'table':NEAR.has(G.gid)?'nearby':'online';
  let hash=null; try{ hash=S?P.stateHash(S):null; }catch(_){}
  return {home:ui.home,mode,cur:G?G.gid:null,sheet:ui.sheet?Object.assign({},ui.sheet):null,
    flight:S?{phase:S.phase,bell:S.bell,pos:S.pos,cur:S.cur,v:S.v,over:S.over||null}:null,hash,shown:V?V.v:null,playing,
    hand:{sel:ui.sel,aim:ui.aim,open:ui.open},screen:{joinBox:ui.joinBox,nearBox:ui.nearBox,asTable:ui.asTable,joining:!!ui.joining,over:ui.over},
    prefs,seat:ui.hseat,book,game:G?Object.assign({},G,{sentA:G.sentA?'set':G.sentA}):null,count:Object.keys(games).length}; }});

// ---------- who is who ----------
const isNet = () => !!(G&&G.role!=='local');
const isTable = () => !!(G&&G.table);
const watching = () => !!(isNet()&&!G.table&&G.oneSeat&&G.oneSeat!==G.mySeat);
const noSeat = () => !!(isNet()&&!G.mySeat);                 // the table, or a device that hasn't said which player it is yet
const solo = () => !!(G&&(G.ai||G.lesson));
const shared = () => !!(G&&(G.role==='local'&&!solo()||G.oneSeat&&G.oneSeat===G.mySeat));       // both crew on this device
const seated = () => !!(G&&(G.role==='local'||G.mySeat));
function mySeatIn(st){ return G.ai?opp(G.ai.seat):G.lesson?G.lesson.seat:shared()?st.cur:G.mySeat; }
// Rolling is for either crew member; placing is for whoever's turn it is.
function canAct(){ if(!S||!G||S.over||watching()) return false; if(G.table) return !!G.hostSeat&&S.phase==='talk'; if(!seated()) return false; if(S.phase==='talk') return true; return shared()||S.cur===mySeatIn(S); }
const live = () => !playing&&V===S&&canAct();
// The one rule for the table device: nothing that needs a die only one player can see.
const tableMay = a => a.t==='roll';
// May this screen show w's unplaced dice? On one shared device only after that player asks to see them, and only on their turn.
function sees(w){ if(!V||noSeat()||watching()) return false; if(V.over) return true; if(shared()) return !prefs.hide||(w===V.cur&&ui.open===V.v); return w===mySeatIn(V); }
const nm = w => esc((V||S).names[w]);
const decorate = N => { N.names=Object.assign({},G.names); return N; };
const why = a => isTable()&&!tableMay(a)?'Place dice on your own device':E.why(S,a);

// ---------- the scene ----------
function model(st){ const R=E.routeOf(st.route); return {route:st.route,tier:R.tier||2,pos:st.pos,end:E.end(st),boats:st.boats.slice(),drift:st.drift,bell:st.bell,bells:E.bells(st),look:E.look(st),floats:st.floats.length,floatsMax:E.FLOATS,straps:st.straps.length,strapsMax:E.straps(st),tw:R.tw.slice(),over:st.over}; }

// ---------- playing moves out ----------
const Q=[]; let playing=false, tok=0;
const wait = ms => new Promise(r=>setTimeout(r,ms*(prefs.fast?.5:1)));
const CUE = {wings:f=>f.d?'drift':'wings-ok',props:f=>f.n>1?'surge':f.n?null:'hover',move:()=>V.fx.some(x=>x.k==='props'&&x.n>1)?null:'move',clear:()=>'boat-off',late:()=>'late',gust:()=>'gust',bell:()=>'bell',roll:()=>'roll',swap:()=>'swap',over:f=>f.ok?'home':'lost',put:f=>({l:'lamp',f:'float',s:'strap',h:'shelf',o:'overboard'}[f.s]||'place')};
const CAP = {wings:f=>f.d?`Wings make ${f.sum}: ${Math.abs(f.d)} to ${f.d<0?'port':'starboard'}`:`Wings make ${f.sum}: steady`,props:f=>f.n?`Props ${f.gap} apart: ahead ${f.n}`:'Props in step: hovering',clear:f=>`The ${E.SIGN[f.s]} boat leaves reach ${f.r}`,gust:()=>`A gust. The wind now wants ${V.wind.join(' to ')}`,late:f=>`A late boat drifts into reach ${f.r}`,bell:f=>`Bell ${f.n+1}`};
// Pitch follows what everyone can see. Picking up a die never does: it would tell the other player its number.
const PITCH = f => f.k!=='put'?null:f.s==='f'?V.floats.length:f.s==='s'?V.straps.length:'wpl'.includes(f.s)?f.v:null;
const yourTurn = () => { const p=V.fx.find(f=>f.k==='put'); return !!p&&!shared()&&live()&&S.phase==='play'&&p.w!==S.cur; };
async function pump(){
  if(playing) return; playing=true; const t=tok;
  while(Q.length&&t===tok){
    V=Q.shift(); render();
    for(const f of V.fx){ if(t!==tok) return; const c=CUE[f.k]&&CUE[f.k](f); if(c) snd(c,{n:PITCH(f)}); if(CAP[f.k]){ ui.cap=CAP[f.k](f); drawSay(); } if(f.k==='over') hap(f.ok?'ok':'bad');
      const cap=f.k==='over'?4200:2200; await Promise.race([WD.play(f).catch(()=>{}),wait(cap)]); if(CAP[f.k]) await wait(RM?500:380); }
  }
  if(t!==tok) return; playing=false; ui.cap=''; WD.sync(model(V)); render(); if(yourTurn()) snd('turn'); after();
}
function jump(N){ tok++; Q.length=0; playing=false; ui.cap=''; S=V=N; ui.sel=ui.aim=null; WD.rush(); WD.sync(model(V),{quiet:true}); saveStore(); render(); after(); }
function show(N){ const mine=S&&S.cur; S=N; ui.sel=ui.aim=null; Q.push(N); saveStore(); pump(); return mine; }
let aiT=0;
function after(){                                         // things that wait until the boat is still
  if(!S||ui.home||playing||V!==S) return;
  SX.music(S.over?null:S.bell===E.bells(S)-1?'last':'flight');
  if(S.over){ if(G.lesson){ lessonTick(); return; } if(!G.booked){ G.booked=true; const b=book[S.route]=book[S.route]||{n:0,home:0}; b.n++; if(S.over.ok) b.home++; LS.set('book',book); saveStore(); } if(ui.overSeen!==G.gid){ ui.over=true; renderLayer(); } return; }
  if(G.lesson){ lessonTick(); return; }
  clearTimeout(aiT);
  if(G.ai&&S.phase==='play'&&S.cur===G.ai.seat){ const g=G,s=S; aiT=setTimeout(()=>{ if(G===g&&S===s&&!ui.home) commit(P.encode(AI.choose(S,g.ai.level)),false); },(RM?500:900)*(prefs.fast?.5:1)); }
}
function commit(code,local){
  const N=decorate(P.step(S,code)); G.moves.push(code); applied=G.moves.length; if(isNet()) G.mineAt=applied-1;
  const other=S.phase; show(N); if(isNet()){ sendMove(applied-1); if(other) turnAlert(N); }
}
function act(a){
  if(!live()) return false; const no=why(a); if(no){ snd('no'); toast(no); return false; }
  if(G.lesson&&!lessonAllows(a)) return false;
  hap('light'); commit(P.encode(a),true); return true;
}
let toastT=0;
function toast(t,p,ms){ ui.toastQ.push({t,p:p||'',ms:ms||(p?4600:2400)}); if(ui.toastQ.length>3) ui.toastQ.shift(); nextToast(); }
function nextToast(){ clearTimeout(toastT); renderLayer(); if(ui.toastQ.length) toastT=setTimeout(()=>{ ui.toastQ.shift(); nextToast(); },ui.toastQ[0].ms); }
