# Asset pipelines

The game ships the finished files in `public/`; these scripts are only needed to rebuild them.
They need Python 3.11+ with `bpy` (Blender as a module), `numpy`, `shapely`, `pyarrow`, `requests`, `Pillow`, plus Node with `@gltf-transform/*`, `draco3dgltf` and `sharp`.

| What | Script | Output |
|---|---|---|
| Oujda: download map data | `oujda/fetch_overture.py <theme> <type> <xmin,ymin,xmax,ymax> <work>/oujda_<n>.parquet` | parquet extracts |
| Oujda: streets, blocks, stadium, landmarks, facades modelled and baked in Blender | `oujda/build.sh <python> <work dir> <node dir> <scan pictures dir> [fast]` | `public/world/oujda/` |
| Oujda: half-size texture sheets for phones and weak computers | `oujda/half.py <public/world/oujda>` (part of `build.sh`) | `public/world/oujda/*_half.webp` |
| Light panoramas | `oujda/environments.py <work>/env <out>` | `public/world/env/` |
| People: 35 Rocketbox avatars to one skeleton with fingers and face bones, 3 levels of detail each, 2K atlases | `characters/build_people.py` (see its header), then `characters/textures.mjs` for the WebP sizes of each quality class and `oujda/compress.mjs` | `public/models/people/<name>.glb`, `<name>_{c,n}<size>.webp` |
| People: 89 motion capture clips with fingers | `characters/build_clips.py` (see its header; the armed stance is taken over from the existing `clips.bin`) | `public/models/people/clips.bin` |
| Light copy of a detailed car | `vehicles/lite.mjs in.glb out.glb 0.07` | `public/models/vehicles/ferrari_lite.glb` |
| Cars, vans, buses, bikes | `vehicles/build_vehicles.py <out> [names]` | `public/models/vehicles/` |

`n` for `fetch_overture.py`: `b` buildings, `r` road segments, `lu` land use, `l` land, `w` water, `i` infrastructure, `p` places. A second extract in `<work>/ext/` is merged by id (the quarter around the Stade d'Honneur).
`oujda/stadium.py` holds the Stade d'Honneur, measured from aerial photographs; missing streets of houses are filled in along the real street grid.
The bridge between Solaris and Oujda, the coast, shop signs and building facades are invented; street layout, street names, building footprints and landmark positions come from the map data.

URL switches: `?autostart=1`, `?city=solaris`, `?quality=software|mini|low|medium|high` (otherwise the choice in the settings panel, otherwise by graphics card, see `src/game/quality.ts`).

Tests: `npx tsx --test src/game/physics.test.ts src/game/oujda/oujda.test.ts src/game/peopleDetail.test.ts src/game/quality.test.ts src/game/frame.test.ts src/game/action.test.ts`
