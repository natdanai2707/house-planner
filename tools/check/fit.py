"""Re-check every built-in unit drawn at its drawing size (no stretching) against the As-Built plan, in 3D.

Hard conflicts: a unit element overlaps a wall, column, another unit, or the passage in front of a door/opening
(door width x 700 mm each side, up to +2.00 m). Soft: a unit covers a window in elevation.
For each unit, also searches the smallest slide along its wall (|s| <= 600 mm, 5 mm steps) that clears all hard conflicts.
Writes docs/builtins/fit-recheck.md and tools/extracted/fit-recheck.json.

Run: python3 tools/check/fit.py
"""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = json.load(open(os.path.join(ROOT, "data", "house-data.json")))
ROOMS = {r["id"]: r for r in D["rooms"]}
grp = lambda f: "FL1" if f == "FL1" else "FL2"   # MEZZ shares FL2 structure
TOL = 15  # mm: touching faces and drawing rounding are not conflicts
FRAME = 50  # mm: a unit may run onto a door frame/jamb
# the unit IS this opening (mirror door over D11)
OWN_OPENING = {"bu_01": "D11"}
# glass walls and room-dividing partitions: no passage zone, only the glass line itself must stay clear
GLASS_WALL = lambda o: (o.get("width_schedule") or 0) > 2500

def ov(a, b):
    return min(a[2], b[2]) - max(a[0], b[0]) > TOL and min(a[3], b[3]) - max(a[1], b[1]) > TOL

def zov(a0, a1, b0, b1):
    return min(a1, b1) - max(a0, b0) > TOL

def unit_boxes(u, shift=0.0):
    r = ROOMS[u["room"]]; lv = r["level"] + u.get("z0", 0)
    (ox, oy), (rx, ry) = u["anchor"]["origin"], u["anchor"]["right"]; nx, ny = -ry, rx
    out = []
    for e in u["elements"]:
        if e["type"] in ("led", "socket", "rod", "pants_rack"): continue
        (u0, u1), (z0, z1), (d0, d1) = e["u"], e["z"], e["d"]
        u0 += shift; u1 += shift
        pts = [(ox + uu * rx + dd * nx, oy + uu * ry + dd * ny) for uu in (u0, u1) for dd in (d0, d1)]
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        out.append({"id": e["id"], "rect": [min(xs), min(ys), max(xs), max(ys)], "z0": lv + z0, "z1": lv + z1})
    return out

def obstacles(fg, skip_unit):
    obs = []
    for w in D["walls"]:
        if grp(w["floor"]) == fg: obs.append(("ผนัง " + w["id"], w["rect"], w["base"], w["top"], "hard", None))
    for c in D["columns"]:
        if grp(c["floor"]) != fg: continue
        (x, y), (a, b) = c["center"], c["size"]
        obs.append(("เสา " + c["id"], [x - a / 2, y - b / 2, x + a / 2, y + b / 2], c["base"], c["top"], "hard", None))
    for o in D["openings"]:
        if grp(o["floor"]) != fg: continue
        x0, y0, x1, y1 = o["rect"]; vert = (y1 - y0) > (x1 - x0)
        if o["code"].startswith("W"):
            obs.append(("หน้าต่าง " + o["code"], o["rect"], o["sill"], o["head"], "window", o["code"]))
            continue
        if GLASS_WALL(o):
            obs.append(("แนวกระจก " + o["code"], o["rect"], 0, 1e5, "hard", o["code"]))
            continue
        if vert: zone = [x0 - 700, y0 + FRAME, x1 + 700, y1 - FRAME]
        else: zone = [x0 + FRAME, y0 - 700, x1 - FRAME, y1 + 700]
        base = 3180 if o["floor"] == "MEZZ" else (400 if fg == "FL1" else 4000)
        obs.append(("ทางผ่านประตู " + o["code"], zone, base, base + 2000, "hard", o["code"]))
    same = lambda a, b: a.split("_")[1] == b.split("_")[1]   # bu_06_back / bu_06_right are one drawing joined at the corner
    for v in D["builtin_units"]:
        if v["id"] == skip_unit or same(v["id"], skip_unit) or grp(ROOMS[v["room"]]["floor"]) != fg: continue
        for b in unit_boxes(v):
            obs.append(("ตู้ " + v["id"].replace("bu_", ""), b["rect"], b["z0"], b["z1"], "hard", None))
    return obs

def conflicts(u, shift, obs):
    hard, soft = set(), set()
    for b in unit_boxes(u, shift):
        for name, r, z0, z1, kind, code in obs:
            if code and OWN_OPENING.get(u["id"]) == code: continue
            if not zov(b["z0"], b["z1"], z0, z1): continue
            if kind == "window":
                # window in the wall behind the unit: grow the window rect 60 mm into the room to catch it
                rr = [r[0] - 60, r[1] - 60, r[2] + 60, r[3] + 60]
                if ov(b["rect"], rr): soft.add(name)
            elif ov(b["rect"], r): hard.add(name)
    return sorted(hard), sorted(soft)

def main():
    rows = []
    for u in D["builtin_units"]:
        fg = grp(ROOMS[u["room"]]["floor"]); obs = obstacles(fg, u["id"])
        h0, s0 = conflicts(u, 0, obs)
        best = None
        if h0:
            for s in sorted(range(-600, 601, 5), key=abs):
                h, _ = conflicts(u, s, obs)
                if not h: best = s; break
        rows.append({"unit": u["id"], "room": u["room"], "w": u["overall"]["w"], "hard": h0, "window": s0, "shift": best})
    json.dump(rows, open(os.path.join(ROOT, "tools", "extracted", "fit-recheck.json"), "w"), ensure_ascii=False, indent=1)
    for r in rows:
        st = "วางได้" if not r["hard"] else (f"เลื่อน {r['shift']:+d} มม. แล้ววางได้" if r["shift"] is not None else "เลื่อน ±600 ไม่พ้น")
        print(f"{r['unit']:12s} {st:28s} ชน: {', '.join(r['hard']) or '-'} | บังหน้าต่าง: {', '.join(r['window']) or '-'}")
    return rows

if __name__ == "__main__":
    main()
