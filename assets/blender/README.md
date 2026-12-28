# mezzanine.blend: house B8, mezzanine (ชั้นลอย), for furniture renders

Self-contained Blender file (textures packed). Made by `tools/bake/blender_house.py scene WORK OUT mezzanine`
from the same geometry as the web model. Blender 4.2 or newer (built with Blender 5.3).

Download: https://raw.githubusercontent.com/natdanai2707/house-planner/claude/optimistic-allen-5cryng/assets/blender/mezzanine.blend

## What is inside
| Collection | Content |
|---|---|
| House FL1 / FL2 / MEZZ / ROOF / SITE | Walls, floors, ceilings, glass, railings, built-ins, cut to the mezzanine area |
| Loose furniture (current layout) | The wooden armchair etc. Hide or delete as needed |
| Ground | Context ground disc |
| Lights + cameras | `sun` (21 June 16:45, Hat Yai), 3 cameras, empty `NEW_FURNITURE_west_wall` |

- World: physical sky (Multiple Scattering) aligned with the sun. Cycles, AgX, exposure -0.3, white balance 7200 K, denoise on.
- Units: metres. Blender X = plan x, Blender Y = minus plan y, Z = height. Mezzanine floor at Z = 3.28.

## The blank wall (target for the new furniture)
- West wall of the mezzanine, no built-in. Inside face at X = 10.70, from Y = -9.68 to Y = -12.14 (2.46 m long).
- Floor Z = 3.28. Ceiling about Z = 7.90 (double height with the front glass).
- Furniture placed against it faces -X (towards the room). Empty `NEW_FURNITURE_west_wall` sits at the wall centre on the floor.
- Left of the wall (looking at it): stair void with railing. Right: two-storey front glass (D17) with sheers.

## Cameras
| Camera | View |
|---|---|
| `cam_wall_front` | Square-on to the wall, eye 1.55 m (active camera) |
| `cam_wall_angle` | From the stair side, wall and front glass |
| `cam_wide` | From the desk side, wall with the stair window behind |

Previews (48 samples): `mezzanine_cam_*.jpg` in this folder.

---

# dining.blend: house B8, dining room (ห้องทานข้าว), for furniture planning

Made by `tools/bake/blender_house.py scene WORK OUT dining`. Same sky, sun and render settings as mezzanine.blend
(exposure 0.0). Furniture builders: `tools/bake/furniture_blend.py`.

Download: https://raw.githubusercontent.com/natdanai2707/house-planner/claude/optimistic-allen-5cryng/assets/blender/dining.blend

## Room
- fl1_dining: plan x 0.10 to 3.85 m, y 2.50 to 6.30 m. Floor Z = 0.40, ceiling Z = 3.30.
- South wall: built-in 18 (white base, upper doors, glass niches, lit tall shelf), front face at plan y 5.70 (Blender Y -5.70).
- West: sliding glass to the side garden. East: open to the living room. Coffee counter (built-in 19) on the living side.

## Collection "New dining set" (the old loose dining set is removed)
| Object | Notes |
|---|---|
| `Dining table` | 2000 x 1000 x 750, top 30 mm, four tapered round legs, dark walnut. Centre at plan (1.90, 4.125) |
| `Armchair`, `Armchair.001` to `.005` | Linked duplicates (edit one mesh, all follow). W 568 x D 530 x H 765, seat 425, arm 655. Dark walnut, green felt pad. Generic stand-in for the bentwood armchair in the owner's photos |
| `Linear pendant` + `pendant_led` | 1500 mm wood bar on brass rods, bottom 1.36 m below the ceiling (lt_28, E-11). Area light 25 W warm |

Materials: `walnut_dark` (procedural grain), `seat_felt_green` (swap Base Color for grey or black leather), `brass_brushed`.
Empty `TABLE_CENTRE` marks the table centre on the floor.

## Cameras
| Camera | View |
|---|---|
| `cam_from_living` | From the living room towards the garden glass (active) |
| `cam_to_builtin` | From the north wall towards built-in 18 |
| `cam_from_glass` | From the garden glass corner towards the living room and coffee counter |
| `cam_top` | High corner view, whole set |
| `cam_chair` | Close-up of one chair at the table (portrait) |

Previews: `dining_cam_*.jpg` in this folder.

## Dining options: 6 tables × 2 chairs (dining_options.blend)

- Tables (BNGM brochure size 2400 × 1000 × 750): Linden, Taper, Linea, Atlas, Nord, Haven. Each is in its own collection `Table <name>`. Show one at a time.
- Chairs: `Chairs Curve` and `Chairs Classic`, 6 each, dark walnut with a cream seat.
- Renders: `dining_options/dining_options_<table>_<chair>_cam_side.jpg`, chair close-ups `dining_options_<chair>_cam_chair.jpg`, contact sheet `dining_options/dining_12_combos.jpg`. Wider view: `..._cam_wide.jpg`, sheet `dining_12_combos_wide.jpg`.
- `dining_options/tables_vs_brochure.jpg`: each table rendered through the camera solved from its brochure photo, side by side with the photo.
- Models are built in `tools/bake/furniture_blend.py`. Studio check: `python tools/bake/studio.py OUT <piece> front34 side back34`.
