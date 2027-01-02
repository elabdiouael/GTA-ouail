#!/bin/sh
# Rebuilds public/world/oujda.  usage: build.sh <python with bpy> <work dir> <node dir with gltf-transform> <scan pictures dir> [fast = keep textures, rooms and layout]
set -e
here=$(cd "$(dirname "$0")" && pwd); out="$here/../../public/world/oujda"; PY=$1; W=$2; N=$3; PICS=$4; mkdir -p "$out" "$W/mat" "$W/bake"
if [ "$5" != fast ]; then
  "$PY" "$here/materials.py" "$PICS" "$W/mat"; "$PY" "$here/goods.py" "$W"; "$PY" "$here/facade_models.py" "$W" "$PICS" "$W/bake"; "$PY" "$here/sheets.py" "$W/bake" "$out"; cp "$W"/mat/*.webp "$W"/goods*.webp "$out/"; "$PY" "$here/half.py" "$out"
  "$PY" "$here/kit.py" "$W"; "$PY" "$here/rooms.py" "$W"; "$PY" "$here/pack_rooms.py" "$W"; cp "$W/rooms.json" "$out/"
  "$PY" "$here/build_layout.py" "$W" "$W"
fi
"$PY" "$here/build_city.py" "$W"; "$PY" "$here/build_props.py" "$W"; "$PY" "$here/place_rooms.py" "$W"
cp "$here/compress.mjs" "$N/"
for f in city detail roofs props kit rooms; do (cd "$N" && node compress.mjs "$W/${f}_raw.glb" "$W/$f.glb"); gzip -9 -c "$W/$f.glb" > "$out/$f.bin"; done
"$PY" "$here/merge_json.py" "$W" "$out/city.json"; cp "$W/surface.bin" "$W/plants.bin" "$W/facades.bin" "$W/places.bin" "$out/"
