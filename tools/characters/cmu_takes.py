"""Collects the CMU motion capture takes that ship as data inside the npm package `ara3d` (MIT) into one JSON file.

usage: python -I cmu_takes.py <ara3d package>/dist/index.js <out>/cmu.json
The package is only read as text; nothing in it is run.
"""
import json, re, sys
src = open(sys.argv[1], encoding="utf8").read(); out = {}
for m in re.finditer(r"([a-z_0-9]+):(\{duration:[^{}]*?frames:\d+,bones:\[)", src):
    i = m.start(2); d = 0; k = i
    while True:                                               # matching brace
        d += {"{": 1, "}": -1}.get(src[k], 0); k += 1
        if d == 0: break
    t = src[i:k].replace("!0", "true").replace("!1", "false").replace("`", '"'); t = re.sub(r'([{,])([A-Za-z_]\w*):', r'\1"\2":', t); t = re.sub(r'(?<![\w"/+])(-?)\.(\d)', r"\g<1>0.\2", t)
    try: out[m.group(1)] = json.loads(t)
    except ValueError as e: print("skipped", m.group(1), e)
json.dump(out, open(sys.argv[2], "w")); print({k: (v["duration"], v["frames"], v.get("travel")) for k, v in out.items()})
