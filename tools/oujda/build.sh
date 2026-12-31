#!/bin/sh
# Rebuilds public/world/oujda from the downloaded Overture extract.  usage: build.sh <python with bpy> <work dir> <node dir with gltf-transform>
set -e
here=$(cd "$(dirname "$0")" && pwd); out="$here/../../public/world/oujda"; PY=$1; W=$2; N=$3; mkdir -p "$out"
[ "$4" = fast ] || { "$PY" "$here/build_layout.py" "$W" "$out"; "$PY" "$here/facades.py" "$out"; }
"$PY" "$here/build_city.py" "$W"; "$PY" "$here/build_props.py" "$W"
cp "$here/compress.mjs" "$N/"
for f in city detail props; do (cd "$N" && node compress.mjs "$W/${f}_raw.glb" "$W/$f.glb"); gzip -9 -c "$W/$f.glb" > "$out/$f.bin"; done
"$PY" -c "import json,sys; c=json.load(open('$out/city.json')); c['solids']=json.load(open('$W/extra_colliders.json')); json.dump(c,open('$out/city.json','w'),separators=(',',':'),ensure_ascii=False)"
