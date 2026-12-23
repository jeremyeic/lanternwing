#!/usr/bin/env python3
"""Tests for the guide and the lessons in macOS's jsc (no Node needed).
  run_lessons.py               play every lesson and every worked example through the real engine; exits 1 on any failure
  run_lessons.py find 1|2|3    look for flights whose dice suit a lesson, if a rules change ever breaks one (3 takes minutes)"""
import os, subprocess, sys, tempfile
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'

# The lessons as written need these dice; the words in src/lessons.js then have to follow the ones that come up.
FIND = r'''
// the dice of the first n bells: they hang on the seed alone, except on routes with a gust or a late boat
function rolls(gid,route,n){ const o={rng:E.newGame({gid,route}).rng}, die=()=>{ let t=(o.rng=(o.rng+0x6D2B79F5)|0); t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return 1+Math.floor((((t^(t>>>14))>>>0)/4294967296)*6); };
  return Array.from({length:n},()=>({A:Array.from({length:4},die),B:Array.from({length:4},die)})); }
const is=(d,s)=>[...d].sort().join('')===s, perms=a=>a.length<2?[a]:a.flatMap((x,j)=>perms(a.filter((_,q)=>q!==j)).map(p=>[x,...p]));
if(WHICH===1) for(let i=0,k=0;i<4e5&&k<5;i++){ const [b]=rolls('first-bell-'+i,'a',1); if(is(b.A,'1234')&&is(b.B,'3456')){ k++; print('first-bell-'+i+'  Helm '+b.A+'  Spark '+b.B); } }
if(WHICH===2) for(let i=0,k=0;i<8e6&&k<5;i++){ const g='spark-'+i,[b,c]=rolls(g,'c',2);      // Helm's second bell: a 4 to leave, a wing up to 4, a prop that isn't a 3, a 5 or 6 for the lamp
  if(is(b.B,'2345')&&is(c.B,'2345')&&is(b.A,'1346')&&perms(c.A).some(([y,w,p,l])=>y===4&&w<=4&&p!==3&&l>=5)){ k++; print(g+'  bell 1: Helm '+b.A+'  Spark '+b.B+'  bell 2: Helm '+c.A+'  Spark '+c.B); } }
// Lesson 3 starts at bell 6: one reach to go, 2 off centre, three floats and three straps, one boat on the lagoon, and a die on the shelf that finishes the floats.
// Helm has a 1, which Spark needs. The seed fixes all the dice, so go bell by bell and keep the best positions.
if(WHICH===3){
  let sd=777, hits=0; const rand=()=>{ sd=(sd+0x6D2B79F5)|0; let t=Math.imul(sd^(sd>>>15),sd|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; }, t0=Date.now();
  for(let i=0;hits<3&&Date.now()-t0<540000;i++) for(const route of 'abc'){
    const gid='home-'+i, d=rolls(gid,route,6)[5]; if(!d.A.includes(1)||d.B.includes(1)||new Set(d.A).size<4||new Set(d.B).size<4||d.A.includes(6)) continue;
    const plans=[]; for(const [bw,bl,bx,bp] of perms(d.B)) for(const [aw,ao,ap] of perms(d.A.filter(x=>x!==1))){ const g=Math.abs(ap-bp), sum=aw+bw; if(g>=1&&g<=3&&(sum===4||sum===10)) plans.push({spark:{wing:bw,lamp:bl,swap:bx,prop:bp},helm:{wing:aw,overboard:ao,prop:ap},drift:sum===4?2:-2}); }
    let front=plans.length?[{S:E.newGame({gid,route}),acts:[],bad:0}]:[];
    for(let b=0;b<5&&front.length;b++){ const next=new Map();
      for(const f of front) for(let n=0;n<100;n++){ let S=f.S, bad=f.bad; const acts=f.acts.slice();
        while(!S.over&&S.bell===b){ const l=E.legal(S), u=l.filter(a=>(a.s!=='o'||rand()<.15)&&(a.t!=='swap'||rand()<.1)), m=u.length?u:l, a=m[Math.floor(rand()*m.length)]; bad+=a.s==='o'?1:a.t==='swap'?.3:0; acts.push(a); S=E.apply(S,a,true); }
        if(S.over||S.floats.length>3||S.straps.length>3||S.pos>4||Math.abs(S.drift)>2||S.straps.length===3&&S.straps[2]!==2||S.floats.includes(6)) continue;
        const k=JSON.stringify([S.pos,S.drift,S.floats,S.straps,S.boats,S.shelf]), c=bad+Math.abs(S.drift)*.2; if(!next.has(k)||next.get(k).bad>c) next.set(k,{S,acts,bad:c}); }
      front=[...next.values()].map(f=>({f,v:b<4?(f.S.floats.length+f.S.straps.length)*1.2-f.bad-Math.abs(4*(b+1)/5-f.S.pos)*.5-f.S.boats.join('').length*.4+(f.S.shelf.some(x=>x>4)?1:0)+rand()*1.5:-f.bad})).sort((x,y)=>y.v-x.v).slice(0,b<4?100:1e6).map(x=>x.f); }
    for(const {S,acts} of front){ const L=S.floats[2], p=S.pos===4&&S.floats.length===3&&S.straps.length===3&&S.boats[5].length===1&&S.shelf.length===2&&S.shelf.some(x=>x>L)&&!S.shelf.includes(1)&&!d.A.some(x=>x>L)&&plans.find(p=>p.drift===S.drift&&E.signal(p.spark.lamp)===S.boats[5]);
      if(p){ hits++; print(JSON.stringify({gid,route,helm:d.A,spark:d.B,plan:p,floats:S.floats,straps:S.straps,shelf:S.shelf,boats:S.boats,start:acts.map(a=>a.t==='roll'?'roll':a.t==='swap'?`${a.d}x${a.i}`:a.d+a.s).join(' ')})); break; } }
  }
}
'''

def run(files, head='', tail=''):
    js = head + '\n'.join(open(os.path.join(R, f), encoding='utf-8').read() for f in files) + tail
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as t: t.write(js)
    p = subprocess.run([JSC, t.name], capture_output=True, text=True); os.unlink(t.name)
    print(p.stdout + p.stderr); return p

if sys.argv[1:2] == ['find']:
    sys.exit(run(['src/engine.js'], f'const WHICH={int(sys.argv[2])};\n', FIND).returncode)
p = run(['src/engine.js', 'src/guide.js', 'src/lessons.js', 'tests/lessons_test.js'])
sys.exit(1 if p.returncode or 'FAIL' in p.stdout or 'all passed' not in p.stdout else 0)
