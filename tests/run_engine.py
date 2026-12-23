#!/usr/bin/env python3
"""Rules and crewmate tests in macOS's jsc (no Node needed).
  run_engine.py                        every rule, random flights, and that the crewmate never peeks
  run_engine.py balance [level] [n]    how each route plays with the computer in both seats"""
import os, subprocess, sys, tempfile
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'
PAGE = open(os.path.join(R, 'src', 'lanternwing.src.html'), encoding='utf-8').read()
PROTO = PAGE[PAGE.index('/*@@PROTO-BEGIN@@*/'):PAGE.index('/*@@PROTO-END@@*/')]
def run(test, head='', quiet=False):
    js = head + '\n'.join(open(os.path.join(R, f), encoding='utf-8').read() for f in ('src/engine.js', 'src/ai.js')) + '\n' + PROTO + '\n' + open(os.path.join(R, 'tests', test), encoding='utf-8').read()
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as t: t.write(js)
    p = subprocess.run([JSC, t.name], capture_output=True, text=True); os.unlink(t.name)
    if not quiet: print('== ' + test + '\n' + p.stdout + p.stderr)
    return p
if sys.argv[1:2] == ['balance']:
    a = sys.argv[2:] + ['1', '100'][len(sys.argv) - 2:]
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(6) as ex:                      # one jsc a route, six at a time
        out = list(ex.map(lambda r: run('balance.js', f"const LEVEL={int(a[0])},GAMES={int(a[1])},ONLY='{r}';\n", True), 'abcdefghijkl'))
    print(''.join(p.stdout + p.stderr for p in out)); sys.exit(max(p.returncode for p in out))
sys.exit(1 if [1 for t in ('rules_test.js', 'proto_test.js', 'engine_test.js') if (lambda p: p.returncode or 'FAIL' in p.stdout or 'all passed' not in p.stdout)(run(t))] else 0)
