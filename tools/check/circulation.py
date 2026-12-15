"""Circulation check: built-in units and loose furniture must not block doors, open passages or stair ends.
For every door/opening a clear zone 700 mm deep on both sides (width = opening) is tested against solid pieces below 1500 mm."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = json.load(open(os.path.join(ROOT, "data", "house-data.json")))
rooms = {r["id"]: r for r in D["rooms"]}
FLOOR = lambda f: "FL2" if f in ("FL2", "MEZZ") else f
SOLID = {"carcass", "bed_platform", "curved", "appliance", "toe_kick"}
solids = []
for u in D.get("builtin_units", []):
    (ox, oy), (rx, ry) = u["anchor"]["origin"], u["anchor"]["right"]; nx, ny = -ry, rx
    fl = rooms[u["room"]]["floor"]
    for e in u["elements"]:
        if e["type"] not in SOLID or e["z"][0] >= 1500: continue
        pts = [(ox + a * rx + b * nx, oy + a * ry + b * ny) for a in e["u"] for b in e["d"]]
        solids.append((f"{u['id']}:{e['id']}", fl, [min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)]))
for b in D["builtins"]:
    solids.append((b["id"], rooms[b["room"]]["floor"], b["box"]))
for f in D["furniture"]:
    if f.get("enabled", True) and f["type"] not in ("rug", "rug_round"):
        solids.append((f["id"], rooms[f["room"]]["floor"], f["box"]))
for fl in D["stair"]["flights"]:
    pass
issues = []
for o in D["openings"]:
    if not any(k in o["operation"] for k in ("swing", "slide", "open", "pocket")): continue
    x0, y0, x1, y1 = o["rect"]; C = 700
    zones = [[x0 - C, y0, x0, y1], [x1, y0, x1 + C, y1]] if (x1 - x0) < (y1 - y0) else [[x0, y0 - C, x1, y0], [x0, y1, x1, y1 + C]]
    for z in zones:
        for sid, sfl, r in solids:
            if FLOOR(sfl) != FLOOR(o["floor"]): continue
            ix = min(z[2], r[2]) - max(z[0], r[0]); iy = min(z[3], r[3]) - max(z[1], r[1])
            if ix > 30 and iy > 30: issues.append((o["id"], o["code"], sid, round(ix), round(iy)))
for fl in D["stair"]["flights"]:  # 900 mm clear beyond the top and bottom step
    x0, y0, x1, y1 = fl["rect"]
    ends = {"+x": ([x0 - 900, y0, x0, y1], [x1, y0, x1 + 900, y1]), "-x": ([x1, y0, x1 + 900, y1], [x0 - 900, y0, x0, y1]),
            "+y": ([x0, y0 - 900, x1, y0], [x0, y1, x1, y1 + 900]), "-y": ([x0, y1, x1, y1 + 900], [x0, y0 - 900, x1, y0])}[fl["dir"]]
    for z in ends:
        for sid, sfl, r in solids:
            ix = min(z[2], r[2]) - max(z[0], r[0]); iy = min(z[3], r[3]) - max(z[1], r[1])
            if ix > 30 and iy > 30 and abs(rooms_level := 0) == 0:
                lv = {"FL1": 400, "FL2": 4000, "MEZZ": 3280}.get(sfl, 0)
                if min(fl["from_level"], fl["to_level"]) - 800 <= lv <= max(fl["from_level"], fl["to_level"]) + 100:
                    issues.append((fl["id"], "stair", sid, round(ix), round(iy)))
md = ["# ตรวจทางเดิน (ประตู ช่องเปิด บันได)", "", "ระยะว่างหน้าประตู/ช่องเปิดทั้งสองด้าน 700 มม. และหัว-ท้ายบันได 900 มม. เทียบกับ built-in และเฟอร์นิเจอร์ที่สูงจากพื้นไม่เกิน 1500", "",
      f"พบ {len(issues)} จุด", "", "| ช่อง | รหัส | ชิ้นที่กีด | ทับ x | ทับ y |", "|---|---|---|---|---|"]
md += [f"| {a} | {b} | {c} | {d} | {e} |" for a, b, c, d, e in issues]
open(os.path.join(ROOT, "docs", "tests", "circulation.md"), "w").write("\n".join(md) + "\n")
print("circulation issues", len(issues)); [print(i) for i in issues]
