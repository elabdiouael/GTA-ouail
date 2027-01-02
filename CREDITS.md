# Credits

- **Oujda map data**: © OpenStreetMap contributors, Overture Maps Foundation, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). `public/world/oujda/city.json` is a derived database under the same licence. Keep the attribution visible on the title screen and the GPS map.
- **People and their motion capture**: [Microsoft Rocketbox Avatar Library](https://github.com/microsoft/Microsoft-Rocketbox), MIT licence, Copyright (c) 2020 Microsoft Corporation. Bodies, textures and animations were converted, reduced and recoloured for this game (`tools/characters/`).
  Logos that are part of the original clothing textures belong to their owners.
- **Blows, kicks, rolls, getting up** (`act_*` in `clips.bin`): [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu/), created with funding from NSF EIA-0196217, free to use; BVH conversion by Bruce Hahne, taken from [una-dinosauria/cmu-mocap](https://github.com/una-dinosauria/cmu-mocap).
- **Armed stance**: from the Soldier example model of [three.js](https://github.com/mrdoob/three.js) (Mixamo).
- **Faces, fingers, hair movement**: blinking, gaze, speech, smiles and hand poses are made for this game (`src/game/peopleDetail.ts`).
- **Concept GT** (`public/models/vehicles/lamborghini*.glb`): [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) created by Eric Chadwick of Darmstadt Graphics Group GmbH, 2024, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), based on a CC0 model by Unity Fan. Changed: reduced, logos left out, materials simplified, split into body, cabin, door and wheels.
- **Oujda buildings, facades, gardens, shop and home interiors, vehicles and props**: generated for this project with Blender, see `tools/`. Shop names and the brands on the goods are made up.
- **Surface scans** (`public/world/oujda/material_*.webp`, and baked into `facade_*.webp`): sheets of [@zaisma/materials-realistic](https://zaisma.com), [PolyForm Shield 1.0.0](https://polyformproject.org/licenses/shield/1.0.0), made from CC0 scans by Poly Haven and ambientCG. The licence allows use in any product that does not compete with the licensor's.
  Required Notice: Copyright (c) 2026 Zaisma LLC (https://zaisma.com)
- **Light panoramas** (`public/world/env/`): Poly Haven (CC0): abandoned_tank_farm_02, venice_sunset, the_sky_is_on_fire, moonless_golf; sun position and size changed.
- **Skies on screen** (`public/world/env/*.webp`): Poly Haven (CC0): autumn_field_puresky, kloofendal_48d_partly_cloudy_puresky, qwantani_sunset_puresky, kloppenheim_02_puresky (darkened).
- **Scanned plants, street furniture and ground**: Poly Haven (CC0): island_tree_02 (leaves), palm_tree_bark, bark_brown_02, leafy_grass, brown_mud_dry, metal_trash_can, utility_box_01, utility_box_02, planter_box_01, trashbag, outdoor_table_chair_set_01, plastic_crate_02, fire_hydrant, standing_chalkboard_01, exterior_aircon_unit, planter_box_03; reduced for this game.
- **Screen effects**: [postprocessing](https://github.com/pmndrs/postprocessing) (Zlib).
- **Ambient occlusion**: [n8ao](https://github.com/N8python/n8ao) (CC0).
- **Draco decoder** (`public/draco/`): Google, Apache 2.0, copied from three.js.
- **Basis Universal transcoder** (`public/basis/`): Binomial LLC, Apache 2.0, copied from three.js.
