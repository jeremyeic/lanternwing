#!/usr/bin/env python3
"""Rules and crewmate tests in macOS's jsc (no Node needed). Also prints how often the computer crew gets each route home."""
import os, subprocess, sys, tempfile
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JSC = '/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc'
js = '\n'.join(open(os.path.join(R, f), encoding='utf-8').read() for f in ('src/engine.js', 'src/ai.js', 'tests/engine_test.js'))
with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as t: t.write(js)
p = subprocess.run([JSC, t.name], capture_output=True, text=True); os.unlink(t.name)
print(p.stdout + p.stderr); sys.exit(1 if p.returncode or 'FAIL' in p.stdout or 'all passed' not in p.stdout else 0)
