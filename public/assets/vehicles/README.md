# Your own car models

Drop a `.glb` here with the name of the car it replaces, then build again (or restart `npm run dev`). If a file is missing the game keeps its own model.

`petit_taxi.glb` `grand_taxi.glb` `sedan.glb` `hatch.glb` `s600.glb` `phantom.glb` `g63.glb` `pickup.glb` `van.glb` `porsche.glb` `lamborghini.glb` `ferrari.glb` `bugatti.glb` `charger_police.glb` `swat_suv.glb`

- Front towards **+Z**, metres, Y up. The length is fitted to the car it replaces.
- 30,000 to 60,000 triangles, textures 1K or 2K, under 5 MB. Draco, Meshopt and KTX2 are all read.
- Wheels as separate nodes: `wheel_fl` `wheel_fr` `wheel_rl` `wheel_rr`.
- Material names the game recognises: `paint` (takes the colour of the car), `glass`, `tire`, `rim`, `trim`. Anything else keeps its own textures.
- The doors of these models do not open.
- Only use models whose licence allows it (CC0 or CC BY) and add their author to `CREDITS.md`.
