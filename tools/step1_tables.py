"""Generate docs/step1/summary.md (tables) and docs/step1/index.html (plans side by side) from data/house-data.json."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda *p: os.path.join(ROOT, *p)
D = json.load(open(J("data", "house-data.json")))
OUT = J("docs", "step1")

def area(poly):
    a = 0
    for i in range(len(poly)):
        x1, y1 = poly[i]; x2, y2 = poly[(i + 1) % len(poly)]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2 / 1e6

def bbox(poly):
    xs = [p[0] for p in poly]; ys = [p[1] for p in poly]
    return min(xs), min(ys), max(xs), max(ys)

L = []
A = L.append
A("# สรุปขั้นที่ 1: ข้อมูลบ้านจากแบบ\n")
A("สร้างจาก `data/house-data.json` ด้วย `tools/step1_tables.py` ห้ามแก้ไฟล์นี้ด้วยมือ\n")
A("ความเชื่อมั่น: **measured** = มีตัวเลขในแบบ, **scaled** = วัดจากเวกเตอร์ ±20 มม., **estimate** = ตีความ/ประมาณ ต้องตรวจ\n")
A("แปลนวาดใหม่เทียบต้นฉบับ: เปิด `docs/step1/index.html` (SVG จากข้อมูล ซ้าย / A-12, A-13 ขวา / ภาพซ้อนทับ)\n")

A("\n## 1. ห้อง\n")
A("| id | ชั้น | ห้อง | ระดับพื้น | ฝ้าสูง | กล่องขอบเขต x0,y0 → x1,y1 | กว้าง x ลึก (กล่อง) | ขนาดในแบบ | พื้นที่ ตร.ม. | พื้น/ฝ้า | conf |")
A("|---|---|---|---|---|---|---|---|---|---|---|")
for r in D["rooms"]:
    x0, y0, x1, y1 = bbox(r["polygon"])
    dims = r.get("dims_on_drawing")
    ds = " x ".join(f"{v/1000:.2f}" for v in dims.values()) if dims else ""
    ch = f'{r["ceiling_height"]/1000:.2f}' if r.get("ceiling_height") else "-"
    A(f'| {r["id"]} | {r["floor"]} | {r["name"]} | {r["level"]/1000:+.2f} | {ch} | {x0},{y0} → {x1},{y1} | {(x1-x0)/1000:.2f} x {(y1-y0)/1000:.2f} | {ds} | {area(r["polygon"]):.1f} | {r.get("floor_finish") or "-"} / {r.get("ceiling_finish") or "-"} | {r["conf"]} |')

A("\n## 2. ประตูหน้าต่าง\n")
A("ตำแหน่งเป็นกล่องในแปลน (มม.) ความสูงเป็นระดับ z จาก ±0.00\n")
A("| id | รหัส | ชั้น | ตำแหน่ง x0,y0 → x1,y1 | กว้างในแปลน | กว้างตามตาราง | สูงตามตาราง | ขอบล่าง z | ขอบบน z | การเปิด | กรอบ | conf | หมายเหตุ |")
A("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
for o in D["openings"]:
    x0, y0, x1, y1 = o["rect"]
    w = max(x1 - x0, y1 - y0)
    A(f'| {o["id"]} | {o["code"]} | {o["floor"]} | {x0},{y0} → {x1},{y1} | {w/1000:.2f} | {o.get("width_schedule", "-") if "width_schedule" not in o else o["width_schedule"]/1000:} | {o["height_schedule"]/1000 if "height_schedule" in o else "-"} | {o["sill"]/1000:+.2f} | {o["head"]/1000:+.2f} | {o["operation"]} | {(o.get("frame") or "")[:28]} | {o["conf"]} | {o.get("note", "")} |')

A("\n## 3. Built-in\n")
A("| id | ห้อง | รายการ | กล่อง x0,y0 → x1,y1 | กว้าง x ลึก | สูง z (จากพื้นห้อง) | วัสดุ | สี | ที่มา | conf |")
A("|---|---|---|---|---|---|---|---|---|---|")
hexes = {k: v["hex"] for k, v in D["materials"]["render_samples"].items()}
for b in D["builtins"]:
    x0, y0, x1, y1 = b["box"]
    col = hexes.get(b["colour_key"], "-") if b["colour_key"] else "-"
    A(f'| {b["id"]} | {b["room"]} | {b["name"]} | {x0},{y0} → {x1},{y1} | {(x1-x0)/1000:.2f} x {(y1-y0)/1000:.2f} | {b["z"][0]/1000:.2f}..{b["z"][1]/1000:.2f} | {b["material"]} | {col} | {b["src"]} | {b["conf"]} |')
A("\n### สุขภัณฑ์\n")
A("| id | ห้อง | ชนิด | ตำแหน่ง | ที่มา | conf |")
A("|---|---|---|---|---|---|")
for f in D["fixtures"]:
    A(f'| {f["id"]} | {f["room"]} | {f["type"]} | {f.get("box") or f.get("at")} | {f["src"]} | {f["conf"]} |')
A("\n### เฟอร์นิเจอร์ลอยตัว (layout เริ่มต้น A-15, A-16)\n")
A("| id | ห้อง | ชนิด | กล่อง | สูง | เปิดใช้ | หมายเหตุ |")
A("|---|---|---|---|---|---|---|")
for f in D["furniture"]:
    A(f'| {f["id"]} | {f["room"]} | {f["type"]} | {f["box"]} | {f["height"]} | {"ไม่" if f.get("enabled") is False else "ใช่"} | {f.get("note", "")} |')

A("\n## 4. วัสดุและสี\n")
A("### Palette ที่ใช้ในโมเดล\n")
A("| key | HEX | ค่าดิบจากเรนเดอร์ | ที่มา | conf |")
A("|---|---|---|---|---|")
for k, v in D["materials"]["palette"].items():
    A(f'| {k} | `{v["hex"]}` | {v.get("raw", "")} | {v["src"]} | {v.get("conf", "scaled")} |')
A("\n### รายห้อง\n")
A("| ห้อง | ผนัง | พื้น | ฝ้า | legend ผนัง |")
A("|---|---|---|---|---|")
for k, v in D["materials"]["per_room"].items():
    A(f'| {k} | {v.get("wall", "")} | {v.get("floor", "")} | {v.get("ceiling", "")} | {v.get("wall_legend", "")} |')
A("\n### Legend ตามรายการประกอบแบบ (A-03)\n")
for grp, items in D["materials"]["legend"].items():
    if grp == "src": continue
    A(f"- **{grp}**: " + "; ".join(f"{k} {v}" for k, v in items.items()))
A("\n" + D["materials"]["sampling_note"] + "\n")
A("ภาพ patch ที่ sample: `docs/img/color-samples.png`\n")

A("\n## 5. ระดับ\n")
A("| ชื่อ | z (ม.) |")
A("|---|---|")
for k, v in D["levels"].items():
    A(f"| {k} | {v/1000:+.2f} |")

A("\n## 6. จำนวนรายการ\n")
for k in ("rooms", "walls", "columns", "openings", "builtins", "fixtures", "furniture"):
    A(f"- {k}: {len(D[k])}")
A(f'- walls conf estimate (snap ไม่ได้ทั้งสองข้าง): {sum(1 for w in D["walls"] if w["conf"]=="estimate")}')
open(os.path.join(OUT, "summary.md"), "w").write("\n".join(L) + "\n")

html = """<!doctype html><html lang="th"><meta charset="utf-8"><title>Step 1: แปลนจาก house-data.json เทียบต้นฉบับ</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:sans-serif;margin:16px;background:#fafafa}h2{margin-top:28px}.row{display:flex;gap:12px;flex-wrap:wrap}
.row figure{flex:1 1 480px;margin:0;background:#fff;border:1px solid #ddd;padding:6px}.row img{width:100%;height:auto}figcaption{font-size:13px;color:#555}
.legend span{display:inline-block;margin-right:14px;font-size:13px}.sw{display:inline-block;width:14px;height:10px;vertical-align:middle;margin-right:4px}</style>
<h1>ขั้นที่ 1: แปลนวาดใหม่จาก data/house-data.json เทียบแบบต้นฉบับ</h1>
<p class="legend"><span><i class="sw" style="background:#7a6a58"></i>ผนังก่อ</span><span><i class="sw" style="background:#b07cc6"></i>ผนังเบา</span>
<span><i class="sw" style="background:#c9a36b"></i>บล็อกช่องลม</span><span><i class="sw" style="background:#d22"></i>เสา</span>
<span><i class="sw" style="border:2px solid #1f6fd1"></i>ประตู</span><span><i class="sw" style="border:2px solid #0aa"></i>หน้าต่าง</span>
<span><i class="sw" style="background:#d8c3a0"></i>built-in</span><span><i class="sw" style="border:2px dashed #3b7d3b"></i>เฟอร์นิเจอร์ลอยตัว</span>
<span><i class="sw" style="border:2px dashed #c55"></i>ขอบหลังคา</span><span><i class="sw" style="border:2px dashed #b8893a"></i>ระแนง facade</span></p>
<p>ภาพซ้อนทับ: สีส้ม = ผนัง, น้ำเงิน = ช่องเปิด, ม่วง = เสา, เขียว = ขอบห้อง, น้ำตาล = built-in วาดทับแบบจริงเพื่อตรวจตำแหน่ง</p>
"""
for fl, sheet in (("fl1", "a12"), ("fl2", "a13")):
    html += f"""<h2>{fl.upper()} ({'A-12' if sheet=='a12' else 'A-13 รวมชั้นลอย'})</h2><div class="row">
<figure><img src="plan-{fl}.svg"><figcaption>วาดใหม่จาก house-data.json</figcaption></figure>
<figure><img src="original-{sheet}.png"><figcaption>ต้นฉบับ {sheet.upper()}</figcaption></figure></div>
<div class="row"><figure><img src="overlay-{fl}.png"><figcaption>ซ้อนทับข้อมูลบนต้นฉบับ</figcaption></figure></div>"""
html += "</html>\n"
open(os.path.join(OUT, "index.html"), "w").write(html)
print("ok")
