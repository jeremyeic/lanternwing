// ===== The guide: how Lanternwing works, in plain words. html({route}) gives the whole page as a string of sections. =====
// Rule numbers are read from the engine. Worked examples are plain sentences with a position beside them (EX), and
// tests/lessons_test.js plays each one: `now` lists, in order, every number in the sentence as the engine has it (true = a fact that must hold).
const GUIDE = (() => {
const {DICE,FLOATS,SHELF,REEF,LEVEL,SIG,SIGN,ROUTES,TW} = E;
const put = (d,s) => ({t:'put',d,s}), swap = (d,i) => ({t:'swap',d,i}), ROLL = {t:'roll'};
// a calm route with only these twists: enough for the engine's functions to answer how far a lamp sees, and so on
const bare = (...tw) => E.routeCode({wind:Array(6).fill([6,8]),boats:['','','','',''],calm:2,tw});
const under = (...tw) => ({route:bare(...tw),floats:[],straps:[]});
const BELLS = E.bells(under()), REACHES = ROUTES[0].boats.length, SIX = [1,2,3,4,5,6];
const SPARE = DICE-2, STRAPS = E.straps(under()), HEAVY = E.straps(under('heavy')), SEE = E.look(under()), FOG = E.look(under('fog'));

// ---------- words ----------
const n_ = (n,w,ws) => n+' '+(n===1?w:ws||w+'s');
const list = (a,and='and') => a.length<2?a.join(''):a.slice(0,-1).join(', ')+' '+and+' '+a[a.length-1];
const span = a => a.length<2?String(a[0]):a.length===2&&a[1]-a[0]===1?a[0]+' or '+a[1]:a[0]+' to '+a[a.length-1];
const cap = s => s[0].toUpperCase()+s.slice(1);
const band = ([lo,hi]) => lo===hi?'exactly '+lo:lo+' to '+hi;
const gaps = n => span([0,1,2,3,4,5].filter(g=>E.speed(g)===n));
const boatsIn = b => { const l=['l','m','h'].map(s=>[s,[...b].filter(x=>x===s).length]).filter(x=>x[1]); return list(l.map(([s,n])=>n>1?n+' '+SIGN[s]+' boats':'a '+SIGN[s]+' boat')); };
// how wide the winds are on the routes of one tier
const widths = t => { const w=ROUTES.filter(r=>r.tier===t).flatMap(r=>r.wind.map(([lo,hi])=>hi-lo+1)); return [Math.min(...w),Math.max(...w)]; };
// how many ways the floats can still be finished when the first one takes v (the straps are the same, counted down from 6)
const ways = l => l.length===FLOATS?1:SIX.filter(v=>E.floatOK({floats:l},v)).reduce((n,v)=>n+ways([...l,v]),0);

// ---------- worked examples: a new game with `set` on top, then `acts` ----------
const D = (A,B) => ({A,B}), EMPTY = ['','','','','',''];
const EX = {
  wings:{set:{wind:[6,8],dice:D([2,1,1,1],[3,1,1,1])}, acts:[put(0,'w'),put(0,'w')],
    say:'The wind wants 6 to 8. Helm puts a 2 and Spark a 3. That makes 5, which is 1 under, so she slides 1 to port.',
    now:(a,b)=>[...a.wind,a.dice.A[0],a.dice.B[0],b.fx[1].sum,-b.fx[1].d,-b.drift]},
  back:{set:{wind:[6,8],drift:2,dice:D([3,1,1,1],[2,1,1,1])}, acts:[put(0,'w'),put(0,'w')],
    say:'She’s 2 to starboard and the wind wants 6 to 8. A 3 and a 2 make 5, which is 1 under, and she comes back to 1.',
    now:(a,b)=>[a.drift,...a.wind,a.dice.A[0],a.dice.B[0],b.fx[1].sum,-b.fx[1].d,b.drift]},
  props:{set:{dice:D([5,1,1,1],[3,1,1,1])}, acts:[put(0,'p'),put(0,'p')],
    say:'Helm’s prop is a 5. A 3 from Spark makes a gap of 2, and she moves 1 reach. A 1 would make a gap of 4, and she’d surge 2.',
    now:(a,b)=>{ const c=E.apply(E.apply(a,put(0,'p')),put(1,'p')); return [a.dice.A[0],a.dice.B[0],b.fx[1].gap,b.pos-a.pos,c.prop.B,c.fx[1].gap,c.pos-a.pos]; }},
  lamps:{set:{pos:1,boats:['','','l','','l',''],dice:D([2,1,1,1],[1,1,1,1])}, acts:[put(0,'l')],
    say:'She’s in reach 1, and low boats wait in reaches 2 and 4. Helm lights a lamp with a 2, and the boat in reach 2 leaves because it’s nearer.',
    now:(a,b)=>[a.pos,...a.boats.map((x,r)=>x==='l'?r:0).filter(Boolean),a.dice.A[0],b.fx[1].r,b.boats[2]===''&&b.boats[4]==='l']},
  floats:{set:{floats:[1,3],dice:D([4,5,6,2],[1,1,1,1])}, acts:[],
    say:'With a 1 and a 3 down, the next float takes a 4 or a 5. A 6 doesn’t fit yet: nothing would be left for the last float.',
    now:a=>[...a.floats,...SIX.filter(v=>E.floatOK(a,v)),6,!E.floatOK(a,6)&&ways([1,3,6])===0]},
  straps:{set:{cur:'B',straps:[5],dice:D([1,1,1,1],[4,3,2,1])}, acts:[],
    say:'After a 5, the next strap takes a 4 or a 3. A 2 is too low: only a 1 would be left, and there would still be 2 straps to tie.',
    now:a=>[...a.straps,...SIX.filter(v=>E.strapOK(a,v)).reverse(),2,...SIX.filter(v=>v<2),E.straps(a)-2,!E.strapOK(a,2)]},
  shelf:{set:{cur:'B',shelf:[1],straps:[6,4,2],dice:D([2,3,4,5],[5,3,4,4])}, acts:[swap(0,0),put(0,'s')],
    say:'Spark needs a 1 for the last strap, and there’s a 1 on the shelf. Spark leaves a 5, takes the 1 and ties it down. Now the 5 is there for Helm.',
    now:(a,b)=>[...SIX.filter(v=>E.strapOK(a,v)),a.shelf[0],a.dice.B[0],b.straps[3],b.shelf[0],b.straps.length===E.straps(a)&&E.legal(b).some(x=>x.t==='swap')&&b.cur==='A']},
  over:{set:{dice:D([null,2,3,6],[1,2,3,4])}, acts:[put(3,'o'),put(0,'o')],
    say:'Helm has 3 dice left, and wing and prop are both open. 1 die may go overboard, and then the last 2 must go to the wing and the prop.',
    now:(a,b)=>[E.left(a,'A'),E.left(a,'A')-E.owed(a,'A'),E.left(b,'A'),E.legal(b).every(x=>x.s==='w'||x.s==='p')]},
  home:{set:{bell:5,pos:4,wind:[6,8],drift:-1,floats:[1,3,4,6],straps:[6,5,3,1],wing:{A:3,B:4},dice:D([3],[5])}, route:'d', acts:[put(0,'p'),put(0,'p')],
    say:'It’s the last bell and she’s in reach 4, 1 to port, with every float and strap done. Props of 3 and 5 make a gap of 2: she moves onto the lagoon and stays there. You’re home.',
    now:(a,b)=>[a.pos,-a.drift,a.dice.A[0],a.dice.B[0],b.fx[1].gap,a.bell===E.bells(a)-1&&b.pos===E.end(b)&&b.over.how==='home']},
  hover:{set:{bell:5,pos:5,wind:[6,8],floats:[1,3,4,6],straps:[6,5,3,1],wing:{A:3,B:4},dice:D([4],[4])}, acts:[put(0,'p'),put(0,'p')],
    say:'If she’s on the lagoon already, the last props have to match. A 4 and a 4 keep her there; a 4 and a 5 would carry her past.',
    now:(a,b)=>[a.dice.A[0],a.dice.B[0],4,5,b.over.how==='home'&&E.apply(E.apply({...a,dice:D([4],[5])},put(0,'p')),put(0,'p')).over.how==='past']},
  fog:{route:bare('fog'),set:{boats:['','','l','l','',''],dice:D([1,1,2,3],[1,1,1,1])}, acts:[put(0,'l')],
    say:'From the start, a boat in reach 2 can see your lamp and a boat in reach 3 can’t.',
    now:(a,b)=>[b.fx[1].r,3,E.answers(b,1)===null&&a.pos===0]},
  gust:{route:bare('gust'),set:{phase:'talk'}, acts:[ROLL],
    say:'You planned for 6 to 8. After the roll the wind wants 5 to 7, or 7 to 9.',
    now:a=>{ const w={}; for(let i=0;i<60;i++) w[E.apply({...a,rng:i*7919},ROLL).wind.join()]=1; const k=Object.keys(w).sort(); return [...a.wind,...k.join().split(',').map(Number),k.length===2]; }},
  late:{route:bare('drift'),set:{phase:'talk',bell:2,pos:1}, acts:[ROLL],
    say:'She’s in reach 1 when you roll for bell 3, so the late boat turns up in reach 3.',
    now:(a,b)=>[a.pos,a.bell+1,b.fx.find(f=>f.k==='late').r,!E.apply({...a,bell:1},ROLL).fx.some(f=>f.k==='late')]},
  heavy:{route:bare('heavy'),set:{cur:'B'}, acts:[],
    say:'The first strap has to be a 5 or a 6, or there won’t be room under it for the other 4.',
    now:a=>[...SIX.filter(v=>E.strapOK(a,v)),E.straps(a)-1]},
};
const ex = id => `<div class="ex"><b>Example</b> ${EX[id].say}</div>`;
const examples = Object.entries(EX).map(([id,x])=>({id,route:'a',...x}));

// ---------- the twists ----------
const TWIST = {
  fog:  ['Fog',      `Lamps carry ${n_(FOG,'reach','reaches')} ahead instead of ${SEE}.`],
  gust: ['Gusts',    'Right after every roll, the wind moves by 1, up or down. Make plans that survive either way.'],
  drift:['Late boat',`When you roll for bell 3, one more boat turns up 2 reaches ahead, or on the lagoon if that’s closer. Nobody knows its signal until then.`],
  heavy:['Heavy mail',`There are ${HEAVY} straps to tie, not ${STRAPS}. That leaves only 1 number out of 6 to skip.`],
  dim:  ['Dim lamp',`Spark has ${n_(E.lamps(under('dim'),'B'),'lamp')} a bell instead of ${E.lamps(under(),'B')}.`],
};
const TIER = ['','Gentle','Steady','Hard','Wild'];                       // the names the routes sheet uses
const twists = R => TW.filter(t=>R.tw.includes(t)).map(t=>TWIST[t][0]);

// ---------- the sections: [id, title, body] ----------
const p = (...s) => s.map(x=>`<p>${x}</p>`).join(''), ul = (...s) => `<ul>${s.map(x=>`<li>${x}</li>`).join('')}</ul>`;
const table = (head,rows) => `<table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const firsts = w => list(Array.from({length:BELLS},(_,i)=>i+1).filter(i=>(i%2===1)===(w==='A')));
const SECTIONS = [
['idea','The idea',()=>p(
  `You and your crewmate bring a small flying boat down a dark channel with the night mail. One of you is <b>Helm</b>, the other is <b>Spark</b>.`,
  `You have ${BELLS} bells, which are rounds, to fly ${REACHES} reaches, which are stretches of the channel. The last reach is the lagoon, where you land. You get home together or not at all.`,
  `Each of you rolls dice the other can’t see, and once they’re rolled you may not talk about them. What you put down has to speak for you.`)],

['bell','How a bell goes',()=>ul(
  `<b>Talk.</b> Look at the wind and the boats, and agree on a plan.`,
  `<b>Roll.</b> You each get ${DICE} dice. Only you see yours.`,
  `<b>Place.</b> Take turns putting down one die until all ${DICE*2} are used. Every die takes effect the moment it’s down.`)
  +p(`Your wing and your prop each need one die every bell. That leaves ${SPARE} spare dice each for everything else. The game won’t let you use up a die that your wing or prop still needs.`,
  `Helm goes first on bells ${firsts('A')}, Spark on bells ${firsts('B')}.`)],

['wings','Wings',()=>p(
  `<b>One die each, every bell.</b> When the second wing die is down, add the two together. Every bell has its own wind: a lowest and a highest total.`,
  `Inside the wind she flies straight. Under it she slides to port, which is left. Over it she slides to starboard, which is right. She slides by as much as you missed. At ${REEF} off centre she’s on the reef and the flight is over.`)
  +ex('wings')+p(`Good wings don’t bring her back to the middle, they only stop her sliding further. To come back, miss on purpose on the other side.`)+ex('back')],

['props','Props',()=>p(
  `<b>One die each, every bell.</b> When the second prop die is down, the gap between the two sets the speed, and she moves at once.`)
  +table(['Gap','She'],[[gaps(0),'hovers where she is'],[gaps(1),'moves '+n_(1,'reach','reaches')],[gaps(2),'surges '+n_(2,'reach','reaches')]])
  +ex('props')+p(`If any reach she enters has a boat in it, the flight is over. That goes for both reaches of a surge, and for the lagoon.`)],

['lamps','Lamps',()=>p(
  `<b>Helm may light ${n_(E.lamps(under(),'A'),'lamp')} a bell, Spark ${E.lamps(under(),'B')}.</b> A lamp is a signal, and every boat answers one kind:`)
  +table(['Die','Signal'],Object.keys(SIG).map(s=>[span(SIG[s]),cap(SIGN[s])]))
  +p(`The nearest boat with that signal leaves, as long as it’s within ${n_(SEE,'reach','reaches')} ahead. One lamp sends off one boat. If nobody ahead would answer, you can’t light it.`)+ex('lamps')],

['floats','Floats',()=>p(
  `<b>Helm’s job: ${FLOATS} floats, all down by the end.</b> Each number must be higher than the one before, and must leave room for the floats still to come. So the first can only be ${span(SIX.filter(v=>E.floatOK({floats:[]},v)))}.`,
  `You can lower more than one in a bell.`)+ex('floats')],

['straps','Straps',()=>p(
  `<b>Spark’s job: ${STRAPS} straps to hold the mail.</b> They run the other way. Each number must be lower than the one before, with room left for the rest, so the first can only be ${span(SIX.filter(v=>E.strapOK(under(),v)))}.`,
  `You can tie more than one in a bell.`)+ex('straps')],

['shelf','The shelf',()=>p(
  `<b>Leave a spare die here, face up,</b> for a swap later on. It’s the best way to help your crewmate without a word. The shelf holds ${SHELF} dice and keeps them from one bell to the next.`,
  `Once a bell, on your turn, you may swap one of your dice for one on the shelf. A swap isn’t a turn: you still put down a die afterwards.`)
  +ex('shelf')+p(`A swap never makes space. Once ${SHELF} dice are up there, the shelf stays full for the rest of the flight.`)],

['over','Overboard',()=>p(
  `<b>A spare die nobody can use may go overboard.</b> It does nothing at all, and sometimes that’s the best thing a die can do.`)+ex('over')],

['ends','What ends a flight',()=>p(`These end it on the spot:`)+ul(
  `She enters a reach with a boat in it.`,
  `She drifts ${REEF} off centre and hits the reef.`,
  `She flies past the lagoon.`)
  +p(`After bell ${BELLS} the flight ends anyway. If anything on the next list is missing, she doesn’t make it.`)],

['home','Coming home',()=>p(`When the last die of bell ${BELLS} is down, all of this has to be true:`)+ul(
  `She’s on the lagoon.`,
  `All ${FLOATS} floats are down.`,
  `All ${STRAPS} straps are tied, or ${HEAVY} with heavy mail.`,
  `She’s no more than ${LEVEL} off centre.`,
  `The last gap between the props is within the route’s <b>calm limit</b>, so she touches down softly.`)
  +ex('home')+p(`You can get there early, but then she has to hover on every bell that’s left.`)+ex('hover')],

['twists','Twists',()=>p(`Harder routes add one or two of these.`)
  +TW.map(t=>p(`<b>${TWIST[t][0]}.</b> ${TWIST[t][1]}`)+(EX[{drift:'late'}[t]||t]?ex({drift:'late'}[t]||t):'')).join('')],

['talk','Talking and not talking',()=>p(`<b>Before the roll, say anything you like.</b> For example:`)+ul(
  `“Let’s move one reach this bell.”`,
  `“I’ll take care of the high boat if I can.”`,
  `“If you have a low number to spare, leave it on the shelf.”`,
  `“Whoever goes second on the props, check the way is clear first.”`)
  +p(`<b>After the roll, not a word about dice until the bell is over.</b> That means no numbers, no “mine are awful”, no asking for something, and no pointing or groaning. Typing it counts too.`,
  `Chat about anything else is fine. When the last die is down, you can talk again, also about what just happened.`)],

['well','Playing well',()=>ul(
  `<b>Going first? Use a 3 or a 4.</b> No number is more than ${E.speed(3)===1?3:'?'} away from either, so on the props you can’t surge. On the wings, one of the two nearly always leaves your crewmate the most ways to hit the wind.`,
  `<b>Lamps before props.</b> She moves the moment the second prop is down. If a boat is in the way, whoever still has a prop to set should wait until it’s gone.`,
  `<b>Count the reaches.</b> There are ${BELLS} bells for ${REACHES} reaches, so you can afford to hover ${BELLS-REACHES===1?'once':BELLS-REACHES+' times'}. After that you need a surge to catch up, and a surge needs a clear path.`,
  `<b>Start the floats low and the straps high.</b> A first float of 1 leaves ${ways([1])} ways to finish, a 2 leaves ${ways([2])} and a 3 leaves only ${ways([3])}. The same goes for a first strap of 6, 5 or 4.`,
  `<b>Don’t save floats and straps for later.</b> You each have ${n_(SPARE,'spare die','spare dice')} a bell, and the boats want some of those too.`,
  `<b>Choose what you put on the shelf.</b> Low numbers help with early floats and late straps, high numbers with early straps and late floats. A number nobody wants takes up a place for good.`,
  `<b>Fix a slide early.</b> At ${REEF-1} off centre, the next small miss the same way is the last.`)],

['routes','The routes',()=>p(`There are ${ROUTES.length} routes in ${new Set(ROUTES.map(r=>r.tier)).size} groups, from ${TIER[1].toLowerCase()} to ${TIER[Math.max(...ROUTES.map(r=>r.tier))].toLowerCase()}. <b>Calm</b> is the widest gap allowed between the props when you land.`)
  +[...new Set(ROUTES.map(r=>r.tier))].sort().map(t=>p(`<b>${TIER[t]}</b>`)+table(['Route','Boats','Calm','Twists'],ROUTES.filter(r=>r.tier===t).map(r=>[`<b>${r.name}</b>`,r.boats.join('').length,r.calm,twists(r).join(', ')||'None']))).join('')],

['own','Making your own route',()=>p(`You can also draw up a route yourself. You choose:`)+ul(
  `the wind for each of the ${BELLS} bells`,
  `the boats in each of the ${REACHES} reaches, up to 2 of each signal`,
  `the calm limit, from 1 (strict) to 3 (easy)`,
  `any of the ${TW.length} twists, or none`)
  +p(`Your route turns into a short code, so your crewmate gets exactly the same one. The gentle routes have winds ${span(widths(1))} numbers wide, so start near that.`,`Test it before you fly: the computer tries it many times and tells you how often it gets home.`)],

['ways','Ways to play',()=>ul(
  `<b>With the computer.</b> Take either seat, and pick how good your crewmate is. It only knows its own dice and what’s on the board, just like you.`,
  `<b>On one device.</b> Hand it over after every turn, and look away while the other one has it.`,
  `<b>Online.</b> Each on your own device, as far apart as you like.`,
  `<b>Nearby, in the app.</b> Devices in the same room connect to each other directly. You don’t need internet.`,
  `<b>By sound, on the website.</b> Two devices in the same room pass the moves as short chirps. Keep them close together.`,
  `<b>With a spare device as the table.</b> Put a third device between you to show the channel and the board. Your own device keeps your dice.`)],
];
const toc = SECTIONS.map(([id,title])=>({id:'g-'+id,title}));

// ---------- the route on the table ----------
function special(R){
  const all=R.boats.join(''), w=R.wind.map(([lo,hi])=>hi-lo+1), tight=Math.min(...w), at=w.map((x,i)=>x===tight?i+1:0).filter(Boolean), most=Math.max(...R.boats.map(b=>b.length)), busy=R.boats.map((b,i)=>b.length===most?i+1:0).filter(Boolean), out=[];
  if(R.boats[0]) out.push(`<b>No easy start.</b> The very first reach has ${boatsIn(R.boats[0])} in it, so somebody has to signal before you can move.`);
  out.push(all?`<b>${n_(all.length,'boat')} to send off.</b> `+(most>1?`The most crowded: ${list(busy.map(r=>r===REACHES?'the lagoon':'reach '+r))}, with ${most}${busy.length>1?' each':''}.`:'Never more than 1 in a reach.'):`<b>No boats at all.</b> The way is clear to the lagoon.`);
  if(tight<5&&at.length<BELLS) out.push(`<b>The narrowest wind</b> comes on ${at.length>1?'bells':'bell'} ${list(at)}: only ${n_(tight,'total')} will do.`); else out.push(`<b>The wind</b> is ${n_(tight,'total')} wide on every bell.`);
  out.push(`<b>Calm limit ${R.calm}.</b> `+(R.calm>2?'Any landing without a surge is soft enough.':`On the last bell the props may be at most ${R.calm} apart.`));
  R.tw.forEach(t=>out.push(`<b>${TWIST[t][0]}.</b> ${TWIST[t][1]}`));
  return ul(...out);
}
const find = r => r&&typeof r==='object'?r:ROUTES.find(x=>x.id===r)||(r&&E.readRoute(r))||null;     // an unknown route gets no section, rather than the wrong one
const routeSection = R => `<section id="g-now" class="now"><h3>${R.name}</h3>`+p(R.tier?`Your route, one of the ${TIER[R.tier].toLowerCase()} ones. What to look out for:`:'Made in the route builder. What to look out for:')+special(R)
  +table(['Bell',...R.wind.map((_,i)=>i+1)],[['Wind',...R.wind.map(([lo,hi])=>lo===hi?lo:lo+'–'+hi)]])
  +table(['Reach','Boats'],R.boats.map((b,i)=>[i+1===REACHES?i+1+', the lagoon':i+1,b?cap(boatsIn(b)):'None']))+'</section>';
function html({route}={}){
  const R=find(route);
  return (R?routeSection(R):'')+SECTIONS.map(([id,title,body])=>`<section id="g-${id}"><h3>${title}</h3>${body()}</section>`).join('');
}
return {toc,html,examples};
})();
