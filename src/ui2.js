// ===== UI 2: drawing. Everything here reads V. =====
const last={}; function put(id,h){ if(last[id]===h) return false; last[id]=h; const el=$('#'+id); if(el) el.innerHTML=h; return true; }
const PIP={1:[[15,15]],2:[[9,9],[21,21]],3:[[8,8],[15,15],[22,22]],4:[[9,9],[21,9],[9,21],[21,21]],5:[[8,8],[22,8],[15,15],[8,22],[22,22]],6:[[9,7.500],[21,7.500],[9,15],[21,15],[9,22.500],[21,22.500]]};
const face = v => `<svg viewBox="0 0 30 30" aria-hidden="true">${(PIP[v]||[]).map(([x,y])=>`<circle cx="${x}" cy="${y}" r="2.900"/>`).join('')}</svg>`;
const die = (v,c='') => `<span class="die ${c}">${face(v)}</span>`;
const hole = (t='',c='') => `<span class="hole ${c}">${t}</span>`;
const L=(d,w=2)=>`<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const SYM={menu:L('M4 7h16M4 12h16M4 17h16'),x:L('M6 6l12 12M18 6L6 18',2.300),w:L('M2 13c5-5 8-5 10-1 2-4 5-4 10 1M12 12v5'),p:'<circle cx="12" cy="12" r="2.200" fill="currentColor"/>'+L('M12 10c-4-7-1-8 0-8s4 1 0 8zM14 13c8 1 7 4 6.500 5s-3 2.500-6.500-5zM10 13c-8 1-7 4-6.500 5s3 2.500 6.500-5z',1.700),
 l:L('M9 4h6M12 2v2M7 8c0-2.500 10-2.500 10 0v8c0 2.500-10 2.500-10 0zM9 20h6',1.900)+'<circle cx="12" cy="12" r="2.200" fill="currentColor"/>',f:L('M3 14h18c-1 4-4 5-9 5s-8-1-9-5zM8 14V6M16 14V6'),s:L('M5 8h14v12H5zM9 8v12M15 8v12M9 4h6v4'),h:L('M3 15h18M5 15v5M19 15v5M7 9h4v6H7zM14 11h4v4h-4z',1.900),o:L('M3 17c3-3 6 3 9 0s6 3 9 0M12 3v9M8.500 9L12 12.500 15.500 9'),
 gear:'<circle cx="12" cy="12" r="3.200" fill="none" stroke="currentColor" stroke-width="2"/>'+L('M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M18.400 5.600l-2.100 2.100M7.700 16.300l-2.100 2.100'),globe:'<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.900"/>'+L('M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',1.900),join:L('M14 4h5v16h-5M3 12h11M10 8l4 4-4 4'),near:L('M5 9a10 10 0 0 1 14 0M8 12.500a5.700 5.700 0 0 1 8 0')+'<circle cx="12" cy="17" r="2" fill="currentColor"/>',
 pass:L('M4 8h13l-3-3M20 16H7l3 3'),chip:L('M5 7h14v11H5zM12 7V3M9 12h.1M15 12h.1',2.200),sound:'<path d="M4 9.500h3.500L12 6v12l-4.500-3.500H4z" fill="currentColor"/>'+L('M15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11'),eye:L('M2 12s3.600-6 10-6 10 6 10 6-3.600 6-10 6S2 12 2 12z')+'<circle cx="12" cy="12" r="3" fill="currentColor"/>',book:L('M4 5c3-1 6-1 8 1v14c-2-2-5-2-8-1zM20 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z',1.800),again:L('M18.500 8.500A7.500 7.500 0 1 0 19.500 13M14.500 8.500h5v-5'),trash:L('M5 7h14M9 7V4.500h6V7M7 7l1 13h8l1-13'),bulb:L('M9 17.500h6M10 21h4M8 13.500a6 6 0 1 1 8 0c-.8.8-1 1.600-1 2.500H9c0-.9-.2-1.700-1-2.500z',1.900),pen:L('M4 20l1-5L16 4l4 4L9 19zM13 7l4 4',1.900)};
const ic = (k,c='') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${SYM[k]||''}</svg>`;
// A signal is told apart by shape and height as well as colour.
const sig = s => `<svg class="sig s-${s}" viewBox="0 0 20 24" aria-hidden="true"><path d="M10 3v18M4 21h12" stroke="currentColor" stroke-width="1.600" fill="none"/>${s==='l'?'<circle cx="10" cy="17" r="4.600"/>':s==='m'?'<rect x="5.500" y="7.500" width="9" height="9"/>':'<path d="M10 .8l5.500 8.400h-11z"/>'}</svg>`;
const TWT={fog:['Fog','Lamps reach two ahead, not three'],gust:['Gusts','The wind shifts by one when you roll'],drift:['Late boat','A boat drifts in at bell 3'],heavy:['Heavy mail','Five straps, not four'],dim:['Dim lamp','Spark has one lamp']};
const twists = R => R.tw.map(t=>TWT[t][0]).join(', ');

function render(){
  document.body.className=(ui.home?'in-home':'in-game')+(isTable()?' table':'')+(NEAR.on?' app':'');
  if(ui.home){ put('home',homeHTML()); fitScene(); renderLayer(); return; }
  put('home',''); put('top',topHTML()); put('deck',deckHTML()); drawSay(); fitScene(); drawMarks(); renderLayer();
}
const modeLabel = () => G.table?'Table':G.lesson?'Lesson':G.ai?'With the computer':G.role==='local'?'One device':watching()?'Watching':NEAR.has(G.gid)?'Nearby':'Two devices';
function linkDot(){ if(!isNet()) return ''; const near=NEAR.has(G.gid), st=near?NEAR.status:G.net.internet?NET.status:'off', ok=st==='online'||G.net.sound&&SND.started; return `<button class="dot ${ok?'on':'warn'}" data-act="link" aria-label="Connection: ${ok?'connected':'not connected'}"><i></i></button>`; }
// Playing by sound: chirp the last move again, or turn the microphone back on after the page was closed.
const quick = () => !isNet()||isTable()||!G.net.sound?'':`<button class="ib" data-act="${SND.started?'qresend':'soundon'}" aria-label="${SND.started?'Chirp the last move again':'Turn sound on'}">${ic(SND.started?'again':'sound')}</button>`;
function topHTML(){ const R=E.routeOf(V.route), n=E.bells(V);
  return `<button class="ib" data-act="menu" aria-label="Menu">${ic('menu')}</button><div class="ttl"><b>${esc(R.name)}</b><span>${modeLabel()}${R.tw.length?' · '+twists(R):''}</span></div>${quick()}${linkDot()}<div class="bells" aria-label="Bell ${Math.min(n,V.bell+1)} of ${n}">${Array.from({length:n},(_,i)=>`<i class="${i<V.bell?'done':i===V.bell?'now':''}"></i>`).join('')}</div>`; }
// On a phone held sideways the scene goes in the space beside the panel; the scene looks after every other shape itself.
let frameK=''; function fitScene(){ if(!WD.frame) return; const d=$('#deck').getBoundingClientRect(), side=V&&!ui.home&&innerWidth>innerHeight&&innerHeight<=500, k=side?Math.round(d.left)+'x'+innerHeight:''; if(k===frameK) return; frameK=k; const m=$('#top').getBoundingClientRect(), x=side?parseFloat(getComputedStyle($('#top')).paddingLeft)-12:0; WD.frame(side?{x,y:m.bottom-12,w:d.left-x,h:innerHeight-m.bottom+12}:null); }
// When an iPhone turns, Safari keeps the old heights of the wrapped rows in the panel. Taking them out and putting them back makes it measure again.
function remeasure(){ const s=$('.sts'); if(!s) return; s.style.display='none'; void s.offsetHeight; s.style.display=''; }
function drawMarks(){                                     // which boats are where, over the scene
  let h=''; for(let r=V.pos;r<V.boats.length;r++){ const at=WD.reachAt(r,true); if(!at) continue; const b=[...V.boats[r]], end=r===V.boats.length-1;
    if(b.length||end||r===V.pos) h+=`<div class="mk ${end?'end':''} ${r===V.pos?'me':''}" style="left:${Math.round(at.x)}px;top:${Math.round(at.y)}px">${b.map(sig).join('')}<b>${r===V.pos&&!end?'':end?'Lagoon':r}</b></div>`; }
  put('marks',h); }
function sayText(){
  if(ui.cap) return ui.cap; if(V.over) return V.over.ok?'Home safe':'The flight is over';
  const w=V.cur, me=shared()?w:mySeatIn(V), n=E.bells(V);
  if(V.phase==='talk') return V.bell===n-1?'Last bell. Talk it over, then roll.':'Talk it over, then roll.';
  if(noSeat()||watching()) return `${nm(w)} is choosing`;
  if(!shared()&&w!==me) return `${nm(w)} is choosing. No talking about dice.`;
  if(!sees(w)) return `${nm(w)}, you’re up`;
  if(ui.sel==null) return 'Your turn. Pick a die.';
  return ui.aim?preview():`Where does the ${V.dice[w][ui.sel]} go?`; }
const drawSay = () => put('say',`<span>${sayText()}</span>`);
const PLACE={w:'wing',p:'prop',l:'lamp',f:'float',s:'strap',h:'shelf',o:'overboard'};
function preview(){                                       // what this placement does, from what this player can see
  const a=ui.aim, w=V.cur, v=V.dice[w][ui.sel], o=opp(w), N=E.apply(V,a); if(N.over&&!N.over.ok) return `<em class="bad">${v} here ends the flight: ${LOST[N.over.how].toLowerCase()}</em>`; if(N.over) return 'This brings her home';
  if(a.t==='swap') return `Leave the ${v}, take the ${V.shelf[a.i]}`;
  const f=N.fx.find(x=>x.k==='wings'||x.k==='props'||x.k==='clear'); if(f) return CAP[f.k](f);
  if(a.s==='w') return `${v} on your wing. ${nm(o)} needs ${need(V.wind[0]-v,V.wind[1]-v)}`;
  if(a.s==='p') return `${v} on your prop. ${nm(o)} sets the gap`;
  return a.s==='h'?`${v} on the shelf, for either of you`:a.s==='o'?`${v} goes overboard`:`${v} on the next ${PLACE[a.s]}`; }
const need = (a,b) => { a=Math.max(1,a); b=Math.min(6,b); return a>b?'luck: nothing fits the wind':a===b?`a ${a}`:`${a} to ${b}`; };
const LOST={reef:'Blown onto the reef',boat:'A boat was in the way',past:'You flew past the lagoon',short:'You came down short of the lagoon',floats:'The floats weren’t down',straps:'The mail wasn’t tied down',crooked:'You came in crooked',hard:'You came down too hard'};

function station(k,title,slots,note,c=''){
  const can=live()&&ui.sel!=null&&!E.why(S,{t:'put',d:ui.sel,s:k}), aim=ui.aim&&ui.aim.t==='put'&&ui.aim.s===k;
  return `<button class="st st-${k} ${c} ${can?'can':''} ${aim?'aim':''}" data-act="st" data-s="${k}"><span class="sh">${ic(k)}${title}</span><span class="sl">${slots}</span>${note?`<span class="sn">${note}</span>`:''}</button>`; }
const slot = (v,w,t) => v!=null?die(v,'on '+w):hole(t||'',w);
function driftHTML(){ const d=V.drift; return `<div class="drift" role="img" aria-label="${d?Math.abs(d)+' to '+(d<0?'port':'starboard'):'On course'}">${[-4,-3,-2,-1,0,1,2,3,4].map(i=>`<i class="${Math.abs(i)===4?'reef':Math.abs(i)<=E.LEVEL?'ok':''} ${i===Math.max(-4,Math.min(4,d))?'at':''}"></i>`).join('')}</div>`; }
function windHTML(){ const R=E.routeOf(V.route); return `<div class="wind"><span>Wind</span>${R.wind.map((b,i)=>i<V.bell?'':`<b class="${i===V.bell?'now':''}">${(i===V.bell?V.wind:b).join('–')}</b>`).join('')}</div>`; }
function deckHTML(){
  const A=V.lamp.A, B=V.lamp.B, f=V.floats, s=V.straps, N=E.straps(V), R=E.routeOf(V.route), lastBell=V.bell>=E.bells(V)-1;
  const fl=Array.from({length:E.FLOATS},(_,i)=>slot(f[i],'A',i===f.length?`${Math.max((f[i-1]||0)+1,1)}–${7-E.FLOATS+i}`:'')).join(''), sr=Array.from({length:N},(_,i)=>slot(s[i],'B',i===s.length?`${N-i}–${(s[i-1]||7)-1}`:'')).join('');
  const shelf=[0,1].map(i=>V.shelf[i]!=null?`<span class="sw ${ui.aim&&ui.aim.t==='swap'&&ui.aim.i===i?'aim':''}" data-act="swap" data-i="${i}">${die(V.shelf[i],'on')}</span>`:hole()).join('');
  return `<div class="gauges">${windHTML()}${driftHTML()}</div><div class="sts">
   ${station('w','Wings',slot(V.wing.A,'A')+'<em>+</em>'+slot(V.wing.B,'B'),'make '+V.wind.join(' to '),'must')}
   ${station('p','Props',slot(V.prop.A,'A')+'<em>−</em>'+slot(V.prop.B,'B'),lastBell?`to land: ${R.calm} apart or less`:'1–3 apart: go 1. 4+: go 2','must')}
   ${station('l','Lamps',Array.from({length:E.lamps(V,'A')},(_,i)=>slot(A[i],'A')).join('')+Array.from({length:E.lamps(V,'B')},(_,i)=>slot(B[i],'B')).join(''),`${sig('l')}1–2 ${sig('m')}3–4 ${sig('h')}5–6`)}
   ${station('h','Shelf',shelf,'')}
   ${station('f','Floats',fl,'','A wide')}${station('s','Straps',sr,'','B wide')}</div>${handHTML()}`; }
function handHTML(){
  if(V.over) return `<div class="hand"><button class="btn main" data-act="showover">See how it went</button></div>`;
  if(V.phase==='talk') return canAct()?`<div class="hand talk"><button class="btn main big" data-act="roll" ${playing?'disabled':''}>Roll the dice</button><p>Once they’re rolled, no talking about dice.</p></div>`:`<div class="hand talk"><p>Waiting for the crew to roll.</p></div>`;
  const row=(w,mine)=>`<div class="dice ${w} ${mine?'mine':'theirs'}" aria-label="${nm(w)}’s dice">${V.dice[w].map((v,d)=>v==null?`<span class="gone"></span>`:sees(w)?`<button class="die ${w} ${mine&&ui.sel===d?'sel':''}" ${mine?`data-act="die" data-d="${d}"`:'disabled'} aria-label="${v}">${face(v)}</button>`:`<span class="die back ${w}"></span>`).join('')}</div>`;
  if(noSeat()||watching()) return `<div class="hand both"><div><small>${nm('A')}, Helm</small>${row('A')}</div><div><small>${nm('B')}, Spark</small>${row('B')}</div></div>`;
  const w=shared()?V.cur:mySeatIn(V), o=opp(w), my=V.cur===w;
  const act2=!my?'':!sees(w)?`<button class="btn main" data-act="peek">Show ${shared()?nm(w)+'’s':'my'} dice</button>`:ui.aim?`<button class="btn main" data-act="placeit">${ui.aim.t==='swap'?'Swap':ui.aim.s==='o'?'Throw it':'Place it'}</button>`:`<button class="btn over ${live()&&ui.sel!=null&&!E.why(S,{t:'put',d:ui.sel,s:'o'})?'':'off'}" data-act="st" data-s="o">${ic('o')}Overboard</button>`;
  return `<div class="hand ${my?'my':''}"><div class="hl"><small><b class="${w}">${nm(w)}</b> ${SIDE[w]}</small>${row(w,true)}</div><div class="hr"><small>${nm(o)}</small>${row(o)}${act2}</div></div>`; }
