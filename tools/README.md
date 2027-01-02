# Asset pipelines

The game ships the finished files in `public/`; these scripts are only needed to rebuild them.
They need Python 3.11+ with `bpy` (Blender as a module), `numpy`, `shapely`, `pyarrow`, `requests`, `Pillow`, plus Node with `@gltf-transform/*`, `draco3dgltf` and `sharp`.

| What | Script | Output |
|---|---|---|
| Oujda: download map data | `oujda/fetch_overture.py <theme> <type> <xmin,ymin,xmax,ymax> <work>/oujda_<n>.parquet` | parquet extracts |
| Oujda: streets, blocks, stadium, landmarks, facades modelled and baked in Blender | `oujda/build.sh <python> <work dir> <node dir> <scan pictures dir> [fast]` | `public/world/oujda/` |
| Oujda: gardens, squares, cemeteries | `oujda/gardens.py` (planned in `build_layout.py`), `oujda/green.py` (built in `build_city.py`) | part of `city.bin`, `detail.bin`, `plants.bin` |
| Oujda: windows, doors and shop fronts as real geometry near the player | `oujda/kit.py <work dir>`, from the same models as the facade sheets | `public/world/oujda/kit.bin`, `facades.bin` |
| Oujda: shops and homes to walk into, with baked light | `oujda/goods.py`, `oujda/rooms.py` (parts in `roomkit.py`), `oujda/pack_rooms.py`; `oujda/place_rooms.py` decides which door leads where and has to run after every `build_city.py` | `goods*.webp`, `rooms.bin`, `rooms.json`, `places.bin` |
| Oujda: half-size texture sheets for phones and weak computers | `oujda/half.py <public/world/oujda>` (part of `build.sh`) | `public/world/oujda/*_half.webp` |
| Oujda: trees and bushes from scanned plants | `oujda/leaf_sheet.py`, `oujda/bark.py`, then `oujda/build_props.py` and `oujda/compress.mjs` (gzip the result to `props.bin`) | `public/world/oujda/props.bin` |
| Oujda: scanned street furniture (café tables, cabinets, dustbins, crates, air conditioners) | `oujda/scans.mjs <poly haven models dir> <out.glb>` | `public/world/oujda/scans.glb` |
| Oujda: lawn and bare earth from photographs | `oujda/ground.py`, then `oujda/half.py` | `public/world/oujda/material_*.webp` |
| Photographed skies | `env/sky.py <dir> <out>` | `public/world/env/*.webp` |
| View from the driver's seat, weapons in the hands | `vehicles/build_cockpit.py`, `people/build_guns.py`, then `pack.mjs` | `public/models/vehicles/cockpit.glb`, `public/models/weapons/guns.glb` |
| Light panoramas | `oujda/environments.py <work>/env <out>` | `public/world/env/` |
| People: 35 Rocketbox avatars to one skeleton with fingers and face bones, 3 levels of detail each, 2K atlases | `characters/build_people.py` (see its header), then `characters/textures.mjs` for the WebP sizes of each quality class and `oujda/compress.mjs` | `public/models/people/<name>.glb`, `<name>_{c,n}<size>.webp` |
| People: 89 motion capture clips with fingers | `characters/build_clips.py` (see its header; the armed stance is taken over from the existing `clips.bin`) | `public/models/people/clips.bin` |
| People: blows, kicks, rolls and getting up from the CMU motion capture database | `characters/build_actions.py` (uses `bvh.py`), then `characters/build_clips.py ... pack` | the `act_*` clips of `public/models/people/clips.bin` |
| Light copy of a detailed car | `vehicles/lite.mjs in.glb out.glb 0.07` | `public/models/vehicles/ferrari_lite.glb` |
| Concept GT (body, cabin, door, wheels) from the Khronos Car Concept model | `vehicles/build_concept.py <CarConcept.gltf> <out.glb> [.35]`, then `pack.mjs`; `.35` makes the light copy | `public/models/vehicles/lamborghini.glb`, `lamborghini_lite.glb` |
| Your own car models | drop `<name>.glb` in, see `public/assets/vehicles/README.md` | `public/assets/vehicles/` |
| Oujda: washing lines on the balconies | `oujda/laundry.mjs` | `public/world/oujda/laundry.json` |
| Cars, vans, buses, bikes | `vehicles/build_vehicles.py <out> [names]` | `public/models/vehicles/` |

`n` for `fetch_overture.py`: `b` buildings, `r` road segments, `lu` land use, `l` land, `w` water, `i` infrastructure, `p` places. A second extract in `<work>/ext/` is merged by id (the quarter around the Stade d'Honneur).
`oujda/stadium.py` holds the Stade d'Honneur, measured from aerial photographs; missing streets of houses are filled in along the real street grid.
Shop signs and building facades are invented; street layout, street names, building footprints and landmark positions come from the map data.

URL switches: `?autostart=1`, `?quality=software|mini|low|medium|high` (otherwise the choice in the settings panel, otherwise by graphics card, see `src/game/quality.ts`).

Tests: `npx tsx --test src/game/physics.test.ts src/game/oujda/oujda.test.ts src/game/peopleDetail.test.ts src/game/quality.test.ts src/game/frame.test.ts src/game/vehicleDecals.test.ts src/game/action.test.ts src/game/eyes.test.ts src/game/carDynamics.test.ts src/game/ragdoll.test.ts src/game/brawl.test.ts`

Where the game logic for movement lives: `src/game/carDynamics.ts` (tyres, gearbox, suspension), `src/game/ragdoll.ts` (falling bodies), `src/game/brawl.ts` (fist fights), `src/game/officer.ts` (police on foot), `src/game/peopleRig.ts` (turns all of that into a pose).
