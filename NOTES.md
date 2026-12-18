# NOTES: working log for the realism pipeline

Read this first in a new session. Update it after every step.

## Method (gizmo-labs villa guide, applied to this repo)

- One source of truth: `data/render-settings.json`. Sun date/hour, sky, tone mapping, fixed exposure, white balance,
  samples, bake density and the comparison cameras live there. Blender and the browser both read it.
- Light is baked in Blender Cycles into the web model, per vertex (4 values: RGB irradiance + AO). The sun stays live
  in the browser (shadow map), so it moves with the time slider.
- Every step ends with the same cameras rendered in Blender and in the browser, side by side, and the biggest gap fixed.
- We keep our own pipeline and formats: the browser builds the house from `data/house-data.json` as before; the bake
  is a separate small binary keyed by mesh, not a GLB.

## Pipeline

```
npm run -s data && npm run -s build && (npx vite preview --port 4173 &)
node tools/bake/export.cjs WORK                                  # browser -> WORK/scene.json + WORK/tex/*.jpg
python tools/bake/blender_house.py sky    WORK public/bake       # physical sky, aligned sun, sky.hdr, sky.json
python tools/bake/blender_house.py bake   WORK public/bake       # house-bake.json + house-bake.bin (~3 min RTX 5060 OptiX; ~16 min 4 CPU cores)
python tools/bake/blender_house.py render WORK docs/bake exterior_main
python tools/bake/blender_house.py render WORK docs/bake interior_living
node tools/bake/shots.cjs docs/bake                              # browser screenshots of the same cameras + frame time
python3 tools/bake/side.py docs/bake/blender_X.png docs/bake/browser_X.jpg docs/bake/side_X.jpg
```

`python` = Python 3.13 with `pip install bpy` (Blender 5.3.1 as a module). Env: `SPP=16 PCT=30` for quick drafts,
`ONLY='FL1|floor'` to bake one layer for a test. `DEVICE=AUTO` (default: OptiX, then CUDA/HIP/oneAPI/Metal, else CPU), `CPU`, or one backend name.
On Windows: `python -m pip install bpy==5.3.1`, `npm i --no-save playwright` + `npx playwright install chromium`, and run
`python tools/build_house_data.py` instead of `npm run data` (`python3` there is the Microsoft Store stub).

After **any** change to geometry (house-data.json, builtins, house.ts) the bake must be redone: the browser checks the
vertex count of every baked mesh and skips a mesh that no longer matches (it then falls back to the old lighting).
`?nobake=1` in the URL shows the old lighting for comparison.

## Decisions (logged, not asked)

| # | Decision | Why |
|---|---|---|
| D1 | HDRI = Blender's physical sky (multiple scattering) for the same sun, not Poly Haven/ambientCG | Both hosts are blocked from the build machine. The physical sky matches the sun exactly, which a photo HDRI would not. |
| D2 | Sun: 21 June 16:45 solar time, Hat Yai 7°N: 20° high from WNW | Lights the street (north) and west facades low and warm, like the guide's 13° sun, still daylight inside. |
| D3 | Sun strength and colour measured from the sky itself (disc minus no-disc integral): 110 W/m² normal, sky 9.9 horizontal | The browser's sun uses the same number, so one exposure works on both sides. |
| D4 | AgX in both (Blender view transform, postprocessing AGX). Exposure fixed: exterior -3.5 EV, interior +0.7 EV, eased when the walk camera crosses into a room | Guide: fixed exposure, no auto exposure. The interior value is a fixed per-zone setting, not metering. |
| D5 | White balance: exterior 6500 K, interior 7200 K (warmer). Gain measured from Blender's own WB and applied before tone mapping in the browser | Same look on both sides. |
| D6 | Per-vertex bake after tessellation to 0.35 m (site 0.6, roof 0.5). The browser repeats the same tessellation (`src/app/bake.ts tessellate`) | Our meshes are big flat boxes with few vertices; per-vertex light needs density. Lightmaps would need UV atlases and are far slower on CPU. |
| D7 | Bake = pass A (sky only, direct + indirect) + pass B (sun only, indirect) + pass C (AO 1 m). Sun direct is not baked | The live sun adds it, with moving shadows. |
| D8 | Vertices buried in other geometry (bake = 0) take their neighbours' value | Otherwise every wall base gets a dark 35 cm smear (texture 'margin' for vertices). |
| D9 | Encoding: 4 bytes/vertex, log2 in 1/18-stop steps over 2^-9..2^5, AO 0..255 | Half the size of float16, no visible banding on smooth light. |
| D10 | Furniture is not baked (it moves). It takes environment light scaled by the baked irradiance around it (0.6 m grid) | Without this, furniture indoors gets open-sky light and glows. |
| D11 | Screen-space AO (N8AO) kept for contact shadow only: radius 0.35, intensity 1.1 when baked | Guide: never apply AO twice. |
| D12 | Night (sun below about 4°): the bake fades out and the old lamp rig takes over | The bake is a daylight bake. A night bake with the E-11/E-15 lamps is a later step. |
| D13 | Context ground: 160 m disc at road level around the plot | Eye-level views had a black/empty horizon in Blender and a flat colour in the browser. |
| D15 | Bake denoise: 6 passes of neighbour averaging per welded mesh in `encode` (env SMOOTH) | 128 samples per vertex left visible blotches on interior ceilings; hard edges are separate vertices so they stay sharp. |
| D16 | Bake on only for the closed house (walk, or whole house with roof). Section cut, roof off, plan or isolated room fall back to the old live lighting | The bake was computed with roof and ceilings in place, and the exterior exposure is 4.2 EV below the interior one, so opened rooms seen from above went black (owner report, phone, cut +3.45 m). |
| D17 | Baked/probe/glass material copies share the original clippingPlanes array | three.js Material.clone() deep-copies clip planes, so the section-cut slider stopped moving baked surfaces (owner report, cut +2.50 m). |
| D18 | Removed the estimated beams fl1_b12, fl1_b13, fl2_b40 on the open edges of the light well over the service yard (generator filter `OPEN_WELL_BEAMS`), then re-baked | Owner site photo from the dressing room window: the well is open to the sky and the stair glass runs full height; the beams were generated from column lines (conf estimate), not from the structural drawings. |
| D19 | Columns and beams inset 10 mm; FL1 wall pieces stop where an FL2 wall piece starts; re-baked (567,724 vertices, 994 s, 2.27 MB) | Wall faces shared a plane with column/beam faces and with the wall of the other floor: each blocked the bake rays of the other, so both baked black and z-fought (owner report, rear view). Coplanar ray scan: 86 -> 24 and 32 -> 2 hits; remaining ones are 100 mm bands at slab level. |
| D20 | GPU when there is one (`DEVICE`, default AUTO). WORK/OUT paths made absolute | Owner PC has an RTX 5060: bake 190 s vs 994 s on CPU, renders 9 s / 32 s vs 202 s / 1499 s. Blender does not resolve relative output paths against the working directory, so renders were silently not saved. |
| D21 | Exterior glass: reflection divided by opacity (`uGlassRefl`, 1); sheers lit from the darker half of the probe cells (`localProbeIndoor`) | Glass read grey/milky from the street. Two causes: alpha blending scaled the sky reflection by opacity 0.35 (saturation 0.09 vs Blender 0.31), and the sheers behind it averaged the bright facade/balcony just outside into their light. Glass region now rgb .36/.39/.41 vs Blender .35/.38/.38; interior window and curtains closer too. |
| D22 | Laundry wash pit and wall drying rail (fixtures) replaced by loose furniture ff_wash_sink (laundry_sink 600x500x850) and ff_wash_rack (drying_rack 1500x600x1600); re-baked (566,337 vertices, 179 s GPU, 107/107 meshes). When the defaults change, the owner's current layout is kept and only new default pieces are added | Owner request: move, edit and delete them like other furniture. The old boot code dropped the current layout whenever the defaults changed, which would have wiped pieces the owner placed (e.g. a washer in the laundry). |
| D23 | Stairs to FL2: floor strip 5400-6500 / 9640-9720 at 3280 between the mezz flight and the mezz floor; landing end wall at x 10700 (flush with C10/C13 and B16) | Owner: could not walk up (the walk probe found no floor in the 50 mm gap) and the wall before the mezz showed a slit where the end wall sat 100 mm behind the column faces. |
| D24 | Lower roofs (canopies) in their own layer `ROOF\|canopy`, shown while the cut is >= 3.9 m; the main roof only at >= 8.7 m | Owner: cutting below the main roof hid every roof at once; they should step down with the cut. |
| D25 | Sun shadow map: shell layers cast with both faces (shadowSide = DoubleSide on walls/structure/exterior/roof/ceiling); wall ends that poke <= 15 mm past a crossing wall are trimmed; a wall that stops <= 60 mm short of a column gets a filler (envelope.py column_fills) | Owner: a light line in the bath 4 corner by the tub. With back faces only, the occluder at an inside corner is the room face itself, so a 2 cm strip beside it stayed in the morning sun. |
| D26 | Loose furniture: every mesh receives the sun's shadow | Owner: the dressing-table stools glowed; the seat was built without receiveShadow and was sunlit through the roof. |
| D27 | Bedroom 3 built-ins: drawn wall panels of the same finish and depth that meet edge to edge are merged into one sheet (builtin_units.py merge_panels, room set SEAMLESS_ROOMS) | Owner site photo: one smooth sheet, no reveals between panel pieces. |
| D28 | Walk-in: the door at D11 (unit 01) is light wood, not mirror; wardrobe 02 fronts are clear fluted glass, not the dark smoked glass | Owner: the bath door is a built-in wooden slider; the wardrobe fronts are fluted glass, not mirror. |
| D29 | Exterior plaster skin: one 12 mm painted sheet over every outside face of walls, columns and beams (per floor, raster + close + flood fill), with holes for openings | Owner: a real house is plastered and painted smooth, so wall/column/beam joints must not show on the facade |
| D30 | Stair glass along flight f2 (service-yard side) continues down to a stringer upstand whose top slopes with the stair (fl1_w29 top_slope axis x, keep_under_opening); new opening fl1_glass_stair_n | Site photos 2026-12-18: glass runs from the stair to the ceiling, not a brick wall up to the FL2 slab |
| D31 | Interior plaster skin: the same raster as the facade skin, one 12 mm sheet per wall plane of every roofed room in that room's finish, over walls, columns and beam sides; plastered reveals line every opening | Owner: inside, wall/beam/column joints must not show (plastered and painted smooth); the bare cut beside window frames also let light slip in |
| D32 | No light leaks: walls beside the mezzanine (ceiling +7.90), heads of openings above +7.20, FL2 columns and the 10 mm slot under the roof sheet all run up to the roof; open balconies count as outside. tools/check/leaks.py casts dense parallel sun/sky rays and lists any that reach a room without passing glass (0 for 33 sun + 8 sky directions) | Owner: fix every light leak |
| D33 | Site photos 2026-12-18: stair-void pendants are wooden slatted cages at two heights; D12 is a frosted double door with a vertical aluminium louvre transom; stair glass has bars only at +4.00 and +5.85; teak wall handrail on brackets along flight f2 | Photos sent by the owner |
| D14 | CPU only (no GPU in this container; superseded by D20 on a GPU machine): render samples exterior 192 / interior 400 with adaptive sampling + OIDN; bake 128 | Guide numbers for renders; the bake is per vertex and smooths over triangles. |

## Status

- [x] settings file, export, sky + sun, AgX, WB measurement
- [x] full bake: 549,461 vertices, 16 min on 4 CPU cores (pass A sky 11 min, B sun bounce 4 min, C AO 1 min), 2.2 MB
- [x] Blender renders: exterior_main 202 s (192 spp), interior_living 1499 s (400 spp), CPU, OIDN. `docs/bake/blender_*.png`
- [x] browser screenshots `docs/bake/browser_*.jpg`; side by side v1 (first) and latest (`side_exterior_main_v5`, `side_interior_living_v4`)
- [x] differences fixed (round 1):
  1. Haze over the whole exterior: bloom threshold was in old units. Now it follows exposure, and in baked mode only light sources bloom.
  2. Interior walls and ceiling about +1 EV too bright: reflections came from the outdoor sky map. Specular is now scaled by local baked light / open sky (now about +0.3 EV).
  3. Glass and sheers: clear glass has no diffuse in daylight and dim reflections seen from inside; sheer curtains are lit per vertex from the bake probe grid (they glowed white).
  Plus: unlit lamp discs follow exposure (the pendant blew out to white indoors).
- [x] fresh-eyes review (agent that never saw the project). Still open from its list:
  - contact shadow at wall bases and under overhangs is softer than Cycles (0.35 m vertex spacing);
  - ground is a flat colour;
  - specular glints on the floor near the kitchen;
  - the pendant/downlights exist only in the browser (light fixtures are not exported to Blender yet).
- [x] GPU run on owner PC (RTX 5060, OptiX, 2026-12-18): bake 567,724 vertices in 190 s (A 80 s, B 57 s, C 49 s), 2.27 MB;
  browser accepts all meshes (ok 112, miss 0); renders 9 s / 32 s; `docs/bake/side_*_gpu.jpg`. Exterior render no longer
  shows the black coplanar stripes (the old render predates D19).
- [x] numbers:
  - app download before 2.12 MB, after 6.44 MB (+2.20 MB bake, +2.10 MB sky.hdr, +4 kB code);
  - house triangles 117k -> 892k, vertices 350k -> 559k;
  - software-GL median frame 850-883 ms nobake vs 883-917 ms baked (about +5%; not real FPS).

## Next

- [x] `npm run test:e2e` 30/30 (twice): the test still added furniture with one click; since 171889d a library pick starts a placement, so the test now clicks the room floor (`placeIn`), and on a phone waits for the library panel to slide away first.

- Coplanar duplicate faces (walls overlapping walls/structure) render black in Cycles and darken the bake there: dedupe in house.ts.
- Export light fixtures (lights.group) to Blender; a night bake with the E-11/E-15 lamps.
- Mobile: bake density 0.5 m on phones (or a lighter file) if frame rate suffers; sky.hdr can drop to 512 px.
- More cameras (each room), same loop: render, side by side, fix the biggest gap.

## Known limits

- The bake is valid for one date (21 June). The slider moves the hour; sky/bounce scale with sin(sun height). Morning
  light on the east side is approximate (the bake was made with the sun in the west).
- Glass is thin (transparent + reflection) in Blender. The browser's glass is a tinted transparent surface.
- Frame time measured here is software GL (SwiftShader): use it to compare before/after, not as real FPS.
