// ===== Three lessons, each a real flight with real dice. The player makes every move; `reply` is what the crewmate does next. =====
// {id,title,seat,route,gid,start?,steps:[{say,at,want,reply,now}]}. `start` plays the flight up to where the lesson begins.
// `now` is only for tests/lessons_test.js: every number in `say`, in order, worked out from the state (crewmate's dice hidden), and true for each other fact.
// If a rules change breaks a lesson, tests/run_lessons.py find 1|2|3 looks for new dice.
const LESSONS = (() => {
const ROLL = {t:'roll'}, put = (d,s) => ({t:'put',d,s}), swap = (d,i) => ({t:'swap',d,i});
const acts = t => t.split(' ').map(x=>x==='roll'?ROLL:x[1]==='x'?swap(+x[0],+x[2]):put(+x[0],x[1]));
const SIX = [1,2,3,4,5,6], die = (S,a) => S.dice[S.cur][a.d], then = (S,...l) => l.reduce((s,a)=>E.apply(s,a),S);
const togo = S => E.end(S)-S.pos, bellsLeft = S => E.bells(S)-S.bell, low = r => S => S.boats[r].includes('l'), last = a => a[a.length-1];
const inWind = (S,v) => SIX.filter(x=>v+x>=S.wind[0]&&v+x<=S.wind[1]), reachOf = v => Math.max(...SIX.map(x=>Math.abs(v-x)));      // the numbers that keep her in the wind next to v; the furthest any number is from v
const ends = a => [a[0],last(a)];

return [
// Teacup Cove, bell 1. Helm rolls 2 1 4 3, Spark 6 3 4 5.
{id:'helm', title:'Your first bell', seat:'A', route:'a', gid:'first-bell-4961', steps:[
  {say:'You’re Helm, and Spark is your crewmate. You have 6 bells, or rounds, to bring the night mail down on the lagoon, 5 reaches (stretches of water) ahead.', at:'reach', want:null, reply:[], now:S=>[bellsLeft(S),togo(S)]},
  {say:'This is the wind: the wings, one die from each of you, should add up to 5 to 9. Now is the time to talk about a plan.', at:'wind', want:null, reply:[], now:S=>S.wind},
  {say:'Roll the dice. From here until the bell is over, nobody says a word about them.', at:'roll', want:ROLL, reply:[], now:S=>[S.cur==='A']},
  {say:'These 4 are yours, and Spark can’t see them. Your wing and your prop each need one, so you have 2 to spare.', at:'dice', want:null, reply:[], now:S=>[E.left(S,'A'),E.left(S,'A')-E.owed(S,'A')]},
  {say:'Put your 4 on the wing. Next to a 4, anything from 1 to 5 stays in the wind, so Spark can hardly go wrong.', at:'w', want:put(2,'w'), reply:[put(1,'w')], now:S=>[die(S,put(2)),die(S,put(2)),...ends(inWind(S,4)),inWind(S,4).length===5]},
  {say:'Spark added a 3, which makes 7. That’s inside the wind, so she flies straight.', at:'wind', want:null, reply:[], now:S=>[S.wing.B,S.wing.A+S.wing.B,S.drift===0]},
  {say:'Put your 3 on the prop. The gap between the props sets the speed, and no number is more than 3 away from a 3, so she can’t go too fast.', at:'p', want:put(3,'p'), reply:[put(3,'p')], now:S=>[die(S,put(3)),reachOf(3),3,E.speed(reachOf(3))===1]},
  {say:'Spark chose a 5: a gap of 2. Any gap from 1 to 3 moves her 1 reach, and there she goes.', at:'reach', want:null, reply:[], now:S=>[S.prop.B,Math.abs(S.prop.A-S.prop.B),...ends(SIX.filter(g=>E.speed(g)===1)),S.pos]},
  {say:'Lower the first float with your 1. Each float needs a higher number than the last, so starting low leaves room for the other 3.', at:'f', want:put(1,'f'), reply:[put(0,'s')], now:S=>[die(S,put(1)),E.FLOATS-1]},
  {say:'Spark tied a strap with a 6. Straps go the other way, from high to low, so that’s the best start there is.', at:'s', want:null, reply:[], now:S=>[last(S.straps)]},
  {say:'Light your lamp with the 2: a 1 or a 2 signals low boats. There’s one in the very next reach, and flying into it would end the flight.', at:'l', want:put(0,'l'), reply:[put(2,'l')], now:S=>[die(S,put(0)),...E.SIG.l,E.answers(S,2)===S.pos+1&&low(S.pos+1)(S)]},
  {say:'It’s gone, and Spark sent off a middle boat with a 4. The next 2 reaches are clear.', at:'reach', want:null, reply:[], now:S=>[+last(S.log.filter(x=>x.w==='B')).t.match(/\d/)[0],S.boats.findIndex((b,r)=>r>S.pos&&b)-S.pos-1,E.signal(4)==='m']},
  {say:'That was a whole bell. There are 4 reaches and 5 bells to go, and Spark goes first in the next one.', at:'reach', want:null, reply:[], now:S=>[togo(S),bellsLeft(S),S.cur==='B']},
]},
// Saltglass Bay, bells 1 and 2. Helm rolls 1 4 6 3, then 5 4 6 3. Spark rolls 2 5 4 3, then 3 4 2 5.
{id:'spark', title:'Reading your crewmate', seat:'B', route:'c', gid:'spark-2768716', steps:[
  {say:'Now you’re Spark. You tie 4 straps, and you can light 2 lamps a bell where Helm has only 1.', at:'s', want:null, reply:[], now:S=>[E.straps(S),E.lamps(S,'B'),E.lamps(S,'A')]},
  {say:'A low boat waits in the very next reach, so she mustn’t move until it’s gone. Helm goes first this bell and rolls for you both.', at:'reach', want:null, reply:[ROLL,put(3,'w')], now:S=>[low(S.pos+1)(S),S.cur==='A']},
  {say:'Helm put a 3 on the wing, and the wind wants 6 to 9. Your 5 makes 8, so put it on the other wing.', at:'w', want:put(1,'w'), reply:[put(1,'p')], now:S=>[S.wing.A,...S.wind,die(S,put(1)),S.wing.A+die(S,put(1))]},
  {say:'Helm’s prop is a 4. She moves as soon as yours is down, so use your 2 to send off that low boat first.', at:'l', want:put(0,'l'), reply:[put(0,'f')], now:S=>[S.prop.A,die(S,put(0)),E.answers(S,2)===S.pos+1]},
  {say:'You have a second lamp. A 4 signals a middle boat, and there’s one in reach 3.', at:'l', want:put(2,'l'), reply:[put(2,'h')], now:S=>[die(S,put(2)),E.answers(S,4),E.signal(4)==='m'&&S.lamp.B.length===1&&E.lamps(S,'B')===2]},
  {say:'The way is clear now. Your 3 is only 1 away from Helm’s 4, so put it on the prop and she moves 1 reach.', at:'p', want:put(3,'p'), reply:[], now:S=>[die(S,put(3)),Math.abs(3-S.prop.A),S.prop.A,then(S,put(3,'p')).pos-S.pos,!S.boats[S.pos+1]]},
  {say:'Look at the shelf: Helm left a 6 there. It’s too high for the next float, but it’s the best first strap you could wish for.', at:'shelf', want:null, reply:[], now:S=>[S.shelf[0],!E.floatOK(S,6),S.straps.length===0&&E.strapOK(S,6)]},
  {say:'You go first this time, so you roll. The wind now wants 5 to 8.', at:'roll', want:ROLL, reply:[], now:S=>[...S.wind,S.cur==='B']},
  {say:'Once a bell you may swap a die with the shelf. Leave your 2 and take the 6, because Helm’s last float was a 1 and a 2 fits next.', at:'shelf', want:swap(2,0), reply:[], now:S=>[die(S,put(2)),S.shelf[0],last(S.floats),2,E.floatOK(S,2)]},
  {say:'A swap doesn’t use up your turn. Tie the first strap with the 6: each strap must be lower than the last, so start high.', at:'s', want:put(2,'s'), reply:[swap(1,0),put(1,'f')], now:S=>[die(S,put(2)),S.cur==='B']},
  {say:'Helm understood: your 2 is on the next float now. That’s how you talk without talking.', at:'f', want:null, reply:[], now:S=>[last(S.floats)]},
  {say:'You’re first on the wings, so choose a number that’s easy to add to. With your 4, Helm can use anything from 1 to 4.', at:'w', want:put(1,'w'), reply:[put(3,'w')], now:S=>[die(S,put(1)),...ends(inWind(S,4)),S.wing.A===null&&inWind(S,4).length===4]},
  {say:'Put your 3 on the prop. The next reach is empty, and next to a 3 she can never move more than 1.', at:'p', want:put(0,'p'), reply:[put(0,'p')], now:S=>[die(S,put(0)),3,E.speed(reachOf(3)),!S.boats[S.pos+1]&&S.prop.A===null]},
  {say:'Tie the next strap with your 5. It’s just below the 6, so there’s plenty of room for the last 2.', at:'s', want:put(3,'s'), reply:[put(2,'l')], now:S=>[die(S,put(3)),last(S.straps),E.straps(S)-S.straps.length-1]},
  {say:'Helm signalled the boat ahead, and left you a 4 on the shelf for your next strap. You’re 2 reaches along with 2 straps tied: good work.', at:'shelf', want:null, reply:[], now:S=>[S.shelf[0],S.pos,S.straps.length,E.strapOK(S,S.shelf[0]),!S.boats[S.pos+1]]},
]},
// Teacup Cove, bell 6. Helm rolls 2 1 5 4, Spark 4 3 5 2. Floats 1 3 5, straps 6 4 2, a 5 and a 6 on the shelf, 2 to starboard.
{id:'home', title:'Bring her home', seat:'A', route:'a', gid:'home-5909',
 start:acts('roll 0p 2p 1h 1h 2f 3s 3w 0w roll 3l 3x1 3f 2p 1w 0w 2f 1l 0p roll 2p 0p 0o 3w 1l 1s 3w 2x1 2s roll 0p 3w 2o 1l 1w 0p 3x0 3o 2o roll 1w 3w 2p 0p 3o 2o 0o 1o'), steps:[
  {say:'You’re Helm again. It’s the last bell and the lagoon is 1 reach ahead, so everything has to come right now.', at:'reach', want:null, reply:[], now:S=>[togo(S),bellsLeft(S)===1]},
  {say:'To land, you need all 4 floats and Spark needs all 4 straps. You both have 3.', at:'f', want:null, reply:[], now:S=>[E.FLOATS,E.straps(S),S.floats.length,S.straps.length===S.floats.length]},
  {say:'She’s 2 off to starboard, on the right, and at the end only 1 is allowed. If the wings add up to less than 6, she slides left, to port.', at:'wind', want:null, reply:[], now:S=>[S.drift,E.LEVEL,S.wind[0]]},
  {say:'There’s a middle boat on the lagoon, so one of you has to signal before she moves. Spark goes first this bell and rolls.', at:'reach', want:null, reply:[ROLL,put(3,'w')], now:S=>[S.boats[E.end(S)]==='m',S.cur==='B']},
  {say:'Spark put a 2 on the wing. Add your 2: that makes 4, which is 2 too low, and she slides right back to the middle.', at:'w', want:put(0,'w'), reply:[put(0,'l')], now:S=>[S.wing.B,die(S,put(0)),S.wing.B+die(S,put(0)),S.wind[0]-4,then(S,put(0,'w')).drift===0]},
  {say:'She’s in the middle, and Spark signalled the last boat away with a 4. Nothing is in front of you now.', at:'reach', want:null, reply:[], now:S=>[last(S.lamp.B),S.drift===0&&!S.boats.join('')]},
  {say:'Your last float was a 5, so you need a 6. Spark’s last strap was a 2, so Spark needs a 1.', at:'f', want:null, reply:[], now:S=>[last(S.floats),...SIX.filter(v=>E.floatOK(S,v)),last(S.straps),...SIX.filter(v=>E.strapOK(S,v))]},
  {say:'There’s a 6 on the shelf, and you have a 1. Swap them, and you both get what you need.', at:'shelf', want:swap(1,1), reply:[], now:S=>[S.shelf[1],die(S,put(1))]},
  {say:'Put the 6 on the last float. That’s all 4 down.', at:'f', want:put(1,'f'), reply:[swap(1,1),put(1,'s')], now:S=>[die(S,put(1)),then(S,put(1,'f')).floats.length]},
  {say:'Spark saw your 1, took it and tied the last strap. The mail is safe.', at:'s', want:null, reply:[], now:S=>[last(S.straps),S.straps.length===E.straps(S)]},
  {say:'Keep the 4 for your prop, because no number is more than 3 away from it. Nobody can use your 5 now, so it goes overboard.', at:'o', want:put(2,'o'), reply:[put(2,'p')], now:S=>[die(S,put(3)),reachOf(4),die(S,put(2)),!'lfh'.split('').some(s=>E.legal(S).some(a=>a.s===s))&&S.shelf.length===E.SHELF]},
  {say:'Spark’s prop is a 5. Your 4 makes a gap of 1, so she moves 1 reach onto the lagoon and touches down softly.', at:'p', want:put(3,'p'), reply:[], now:S=>[S.prop.B,die(S,put(3)),Math.abs(S.prop.B-die(S,put(3))),E.speed(1),S.pos+1===E.end(S)&&E.routeOf(S.route).calm>=1]},
  {say:'You’re home, and the mail is dry. With no gap she’d have stopped short, and with a gap of 4 or more she’d have flown past the lagoon.', at:'reach', want:null, reply:[], now:S=>[SIX.find(g=>S.pos-1+E.speed(g)>E.end(S)),S.over.how==='home'&&E.speed(0)===0]},
]},
];
})();
