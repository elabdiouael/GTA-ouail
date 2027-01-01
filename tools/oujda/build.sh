#!/bin/sh
# Rebuilds public/world/oujda.  usage: build.sh <python with bpy> <work dir> <node dir with gltf-transform> <scan pictures dir> [fast = keep textures and layout]
set -e
here=$(cd "$(dirname "$0")" && pwd); out="$here/../../public/world/oujda"; PY=$1; W=$2; N=$3; PICS=$4; mkdir -p "$out" "$W/mat" "$W/bake"
if [ "$5" != fast ]; then
  "$PY" "$here/materials.py" "$PICS" "$W/mat"; "$PY" "$here/facade_models.py" "$W" "$PICS" "$W/bake"; "$PY" "$here/sheets.py" "$W/bake" "$out"; cp "$W"/mat/*.webp "$out/"; "$PY" "$here/half.py" "$out"
  "$PY" "$here/build_layout.py" "$W" "$W"
fi
"$PY" "$here/build_city.py" "$W"; "$PY" "$here/build_props.py" "$W"
cp "$here/compress.mjs" "$N/"
for f in city detail props; do (cd "$N" && node compress.mjs "$W/${f}_raw.glb" "$W/$f.glb"); gzip -9 -c "$W/$f.glb" > "$out/$f.bin"; done
"$PY" -c "import json; c=json.load(open('$W/city.json')); c.update(json.load(open('$W/extra_colliders.json'))); json.dump(c,open('$out/city.json','w'),separators=(',',':'),ensure_ascii=False)"; cp "$W/surface.bin" "$out/"
