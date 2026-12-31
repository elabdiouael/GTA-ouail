# Asset pipelines

The game ships the finished files in `public/`; these scripts are only needed to rebuild them.
They need Python 3.11+ with `bpy` (Blender as a module), `numpy`, `shapely`, `pyarrow`, `requests`, `Pillow`, plus Node with `@gltf-transform/*`, `draco3dgltf` and `sharp`.

| What | Script | Output |
|---|---|---|
| Oujda: download map data | `oujda/fetch_overture.py <theme> <type> <xmin,ymin,xmax,ymax> <work>/oujda_<n>.parquet` | parquet extracts |
| Oujda: streets, blocks, stadium, landmarks, facades modelled and baked in Blender | `oujda/build.sh <python> <work dir> <node dir> <scan pictures dir> [fast]` | `public/world/oujda/` |
| Light panoramas | `oujda/environments.py <work>/env <out>` | `public/world/env/` |
| CMU motion takes for the people, as `cmu.json` in the mocap dir | `characters/cmu_takes.py <ara3d package>/dist/index.js <mocap dir>/cmu.json` | (input of the next step) |
| People (19 characters with fingers, face bones and strand hair from `characters/hair.py`, shared animation clips) | `characters/build_characters.py <makehuman data> <mocap dir> <2k textures dir> <out>`, then `oujda/compress.mjs` | `public/models/people/` |
| Cars, vans, buses, bikes | `vehicles/build_vehicles.py <out> [names]` | `public/models/vehicles/` |

`n` for `fetch_overture.py`: `b` buildings, `r` road segments, `lu` land use, `l` land, `w` water, `i` infrastructure, `p` places. A second extract in `<work>/ext/` is merged by id (the quarter around the Stade d'Honneur).
`oujda/stadium.py` holds the Stade d'Honneur, measured from aerial photographs; missing streets of houses are filled in along the real street grid.
The bridge between Solaris and Oujda, the coast, shop signs and building facades are invented; street layout, street names, building footprints and landmark positions come from the map data.

URL switches: `?autostart=1`, `?city=solaris`, `?quality=low|high`.

Tests: `npx tsx --test src/game/physics.test.ts src/game/oujda/oujda.test.ts`
