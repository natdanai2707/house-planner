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
