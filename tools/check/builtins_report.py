"""Builds docs/builtins/compare.html (drawing | model elevation with dimension lines) and docs/builtins/check.md.
Input: data/house-data.json builtin_units, docs/builtins/model-parts.json (from builtins.cjs), tools/extracted/builtin-fit.json."""
import json, os, html
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
D = json.load(open(os.path.join(ROOT, "data", "house-data.json")))
MP = json.load(open(os.path.join(ROOT, "docs", "builtins", "model-parts.json")))
FIT = json.load(open(os.path.join(ROOT, "tools", "extracted", "builtin-fit.json")))
TOL = 5
TYPES_DIM = {"carcass", "door", "drawer", "open_niche", "top", "panel", "glass_door", "appliance", "mirror", "curved", "bed_platform", "headboard", "shelf"}

parts = {(p["unit"], p["id"]): p for p in MP["parts"]}
units = D.get("builtin_units", [])
GAP_TYPES = {"door", "drawer", "glass_door"}  # 3 mm gap is a modelling rule, the drawing gives the module size

rows_all, n_pass, n_fail, n_est = [], 0, 0, 0
sections = []
for u in units:
    key = u["key"]
    rows = []
    for e in u["elements"]:
        src = str(e.get("src", ""))
        if not src.startswith("แบบ"):
            if "ประมาณ" in src: n_est += 1
            continue
        p = parts.get((u["id"], e["id"]))
        geo = p and p.get("geo")
        dw, dh = e["u"][1] - e["u"][0], e["z"][1] - e["z"][0]
        if not geo:
            rows.append((e, dw, dh, None, None, "ไม่มีรูปทรง")); n_fail += 1; continue
        if e["type"] == "carcass":  # fronts/panels carved out of a carcass fill its outline: measure the union
            for o in u["elements"]:
                if o is e or o["type"] not in ("door", "drawer", "glass_door", "appliance", "panel", "mirror", "curved"): continue
                og = (parts.get((u["id"], o["id"])) or {}).get("geo")
                if not og: continue
                ci = [max(og[0], e["u"][0]), min(og[1], e["u"][1]), max(og[2], e["z"][0]), min(og[3], e["z"][1]), max(og[4], e["d"][0]), min(og[5], e["d"][1])]
                if ci[1] - ci[0] > 1 and ci[3] - ci[2] > 1 and ci[5] - ci[4] > 1:
                    geo = [min(geo[0], ci[0]), max(geo[1], ci[1]), min(geo[2], ci[2]), max(geo[3], ci[3]), geo[4], geo[5]]
        mw, mh = geo[1] - geo[0], geo[3] - geo[2]
        g = 3 if e["type"] in GAP_TYPES else 0
        ok = abs(mw + g - dw) <= TOL and abs(mh + g - dh) <= TOL
        n_pass += ok; n_fail += (not ok)
        rows.append((e, dw, dh, mw, mh, "ผ่าน" if ok else "ไม่ผ่าน"))
    sections.append((u, key, rows))

fit_by = {f["file"]: f for f in FIT}
md = ["# ตรวจ built-in เทียบแบบ (ขั้น 5)", "",
      f"เกณฑ์: ขนาดที่อ่านจากแบบ (src = แบบ) เทียบกับรูปทรงที่โปรแกรมสร้างจริง ±{TOL} มม. บาน/ลิ้นชักบวกร่อง 3 มม. กลับก่อนเทียบ",
      f"สรุป: ผ่าน {n_pass}, ไม่ผ่าน {n_fail}, ค่าประมาณ (ไม่นับ) {n_est}", "",
      "## ความพอดีกับผนัง As-Built (±20 มม.)", "", "| แบบ | ห้อง | กว้างตู้ | ช่องผนัง | ต่าง | ผล | ผนัง |", "|---|---|---|---|---|---|---|"]
for f in FIT:
    if f["status"] != "placed":
        md.append(f"| {f['file']} | | {f.get('w','')} | | | {f['status']} | |"); continue
    md.append(f"| {f['file']} | {f['room']} | {f['w']:.0f} | {f['avail_w']} | {f['diff']:+d} | {'พอดี' if f['ok'] else 'ไม่พอดี (ไม่ยืด รายงานใน issues F)'} | {f['wall']} |")
for u, key, rows in sections:
    md += ["", f"## {key}: {u['title']}", "", "| ชิ้น | ชนิด | แบบ ก×ส | โมเดล ก×ส | ผล |", "|---|---|---|---|---|"]
    for e, dw, dh, mw, mh, st in rows:
        mm = f"{mw:.0f}×{mh:.0f}" if mw is not None else "-"
        md.append(f"| {e['id']} {e.get('name','') if e.get('name')!=e['id'] else ''} | {e['type']} | {dw:.0f}×{dh:.0f} | {mm} | {st} |")
    if u.get("issues"):
        md += ["", "ข้อสังเกตจากการถอดแบบ:"] + [f"- {i}" for i in u["issues"]]
open(os.path.join(ROOT, "docs", "builtins", "check.md"), "w").write("\n".join(md) + "\n")

# ---------- compare.html ----------
def svg_dims(u, meta):
    fu0, fu1, fz0, fz1 = meta["frame"]; px = meta["px"]; W, H = meta["w"], meta["h"]
    X = lambda uu: (uu - fu0) * px
    Y = lambda zz: (fz1 - zz) * px
    out = [f'<svg viewBox="0 0 {W} {H}" class="ov">']
    seen = set()
    for e in u["elements"]:
        if not str(e.get("src", "")).startswith("แบบ") or e["type"] not in TYPES_DIM: continue
        a, b = e["u"]; z0, z1 = e["z"]
        k = (round(a), round(b), "w")
        if k not in seen and b - a > 80:
            seen.add(k); y = Y(z0) - 14
            out.append(f'<line x1="{X(a):.1f}" y1="{y:.1f}" x2="{X(b):.1f}" y2="{y:.1f}" class="d"/>'
                       f'<line x1="{X(a):.1f}" y1="{y-8:.1f}" x2="{X(a):.1f}" y2="{y+8:.1f}" class="d"/><line x1="{X(b):.1f}" y1="{y-8:.1f}" x2="{X(b):.1f}" y2="{y+8:.1f}" class="d"/>'
                       f'<text x="{(X(a)+X(b))/2:.1f}" y="{y-5:.1f}">{b-a:.0f}</text>')
        k = (round(z0), round(z1), round(a), "h")
        if (round(z0), round(z1)) not in {(s[0], s[1]) for s in seen if len(s) == 4} and z1 - z0 > 80:
            seen.add(k); x = X(a) + 14
            out.append(f'<line x1="{x:.1f}" y1="{Y(z0):.1f}" x2="{x:.1f}" y2="{Y(z1):.1f}" class="d"/>'
                       f'<line x1="{x-8:.1f}" y1="{Y(z0):.1f}" x2="{x+8:.1f}" y2="{Y(z0):.1f}" class="d"/><line x1="{x-8:.1f}" y1="{Y(z1):.1f}" x2="{x+8:.1f}" y2="{Y(z1):.1f}" class="d"/>'
                       f'<text x="{x+6:.1f}" y="{(Y(z0)+Y(z1))/2:.1f}" class="v">{z1-z0:.0f}</text>')
    out.append("</svg>")
    return "".join(out)

cards = []
for u, key, rows in sections:
    meta = MP["meta"].get(key)
    if not meta: continue
    f = fit_by.get(key, {})
    nf = sum(1 for r in rows if r[5] != "ผ่าน")
    fit_txt = f"ผนัง {f.get('avail_w')} / ตู้ {f.get('w',0):.0f} ต่าง {f.get('diff',0):+d} มม." if f.get("status") == "placed" else ""
    cards.append(f'''<section><h2>{html.escape(key)} · {html.escape(u["title"])}</h2>
<p class="m">ห้อง {u["room"]} · {fit_txt} · ขนาดตามแบบ {len(rows)} ค่า ไม่ผ่าน {nf}</p>
<div class="g"><figure><img src="../../input/builtin-drawings/{u["file"]}" loading="lazy"><figcaption>แบบ (SketchUp)</figcaption></figure>
<figure><div class="w"><img src="img/{key}-model.png" loading="lazy">{svg_dims(u, meta)}</div><figcaption>โมเดล รูปด้านตั้งฉาก + เส้นบอกขนาดจากรูปทรงที่สร้าง (มม.)</figcaption></figure></div></section>''')
page = f'''<!doctype html><html lang="th"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Built-in: แบบ vs โมเดล</title><style>
body{{font:14px/1.5 system-ui,"IBM Plex Sans Thai",sans-serif;margin:0;background:#f3f4f1;color:#222}}
header{{padding:16px 24px;background:#fff;border-bottom:1px solid #ddd}} h1{{margin:0;font-size:20px}}
section{{background:#fff;margin:16px;padding:12px 16px;border-radius:10px}} h2{{font-size:16px;margin:4px 0}} .m{{color:#666;margin:0 0 8px}}
.g{{display:grid;grid-template-columns:1fr 1fr;gap:12px}} @media(max-width:900px){{.g{{grid-template-columns:1fr}}}}
figure{{margin:0}} img{{width:100%;display:block;border:1px solid #ddd;background:#fff}} figcaption{{color:#777;font-size:12px}}
.w{{position:relative}} .ov{{position:absolute;inset:0;width:100%;height:100%}}
.d{{stroke:#d22;stroke-width:2}} text{{fill:#d22;font-size:22px;text-anchor:middle;paint-order:stroke;stroke:#fff;stroke-width:4px}} text.v{{text-anchor:start}}
</style><header><h1>Built-in: แบบ SketchUp เทียบโมเดล</h1><p class="m">ผ่าน {n_pass} · ไม่ผ่าน {n_fail} · ดูรายละเอียดใน check.md</p></header>
{"".join(cards)}</html>'''
open(os.path.join(ROOT, "docs", "builtins", "compare.html"), "w").write(page)
print("builtins check: pass", n_pass, "fail", n_fail, "estimates", n_est)
