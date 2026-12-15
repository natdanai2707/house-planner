"""Redraw plans from data/house-data.json.
Outputs (docs/step1/):
  plan-fl1.svg, plan-fl2.svg      SVG plans drawn only from house-data.json
  original-a12.png, original-a13.png   crops of the source sheets at the same frame
  overlay-fl1.png, overlay-fl2.png     data drawn over the source sheet (check alignment)
Needs: pymupdf (render source page), Pillow.
"""
import json, os, sys, html
import pymupdf as fitz
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda *p: os.path.join(ROOT, *p)
OUT = J("docs", "step1"); os.makedirs(OUT, exist_ok=True)
D = json.load(open(J("data", "house-data.json")))
K = 25.4 / 72 * 75; OX, OY = 244.62, 94.43
FRAME = (-2300, -1300, 12800, 15800)  # mm x0,y0,x1,y1
SHOW = {"FL1": ("FL1",), "FL2": ("FL2", "MEZZ")}
TYPE_COL = {"brick": "#7a6a58", "light": "#b07cc6", "breeze_block": "#c9a36b"}

def fl_of(item):
    return item.get("floor")

def room_floor(rid):
    for r in D["rooms"]:
        if r["id"] == rid: return r["floor"]

def svg_plan(fl):
    x0, y0, x1, y1 = FRAME; W, H = x1 - x0, y1 - y0
    s = []
    A = s.append
    A(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} {y0} {W} {H}" width="{W/12:.0f}" height="{H/12:.0f}" font-family="sans-serif">')
    A(f'<rect x="{x0}" y="{y0}" width="{W}" height="{H}" fill="#fff"/>')
    # grid
    for k, v in D["grid"]["x"].items():
        A(f'<line x1="{v}" y1="{y0+600}" x2="{v}" y2="{y1-300}" stroke="#9ab" stroke-width="12" stroke-dasharray="120 60 20 60"/>')
        A(f'<circle cx="{v}" cy="{y0+350}" r="230" fill="#fff" stroke="#678" stroke-width="15"/><text x="{v}" y="{y0+430}" font-size="230" text-anchor="middle" fill="#345">{k}</text>')
    for k, v in D["grid"]["y"].items():
        if k in ("5",): continue
        A(f'<line x1="{x0+600}" y1="{v}" x2="{x1-300}" y2="{v}" stroke="#9ab" stroke-width="12" stroke-dasharray="120 60 20 60"/>')
        A(f'<circle cx="{x0+350}" cy="{v}" r="230" fill="#fff" stroke="#678" stroke-width="15"/><text x="{x0+350}" y="{v+80}" font-size="230" text-anchor="middle" fill="#345">{k}</text>')
    # roof outline (dashed)
    pts = " ".join(f"{p[0]},{p[1]}" for p in D["roof"]["outline"])
    A(f'<polygon points="{pts}" fill="none" stroke="#c55" stroke-width="18" stroke-dasharray="150 90"/>')
    # rooms
    for r in D["rooms"]:
        if r["floor"] not in SHOW[fl]: continue
        pts = " ".join(f"{p[0]},{p[1]}" for p in r["polygon"])
        col = "#f4efe6" if r["floor"] != "MEZZ" else "#e8f0f7"
        if "bath" in r["id"]: col = "#e3ecef"
        if r["id"] in ("fl1_carport", "fl1_ramp", "fl1_wash") or "balcony" in r["id"]: col = "#eef1e6"
        A(f'<polygon points="{pts}" fill="{col}" stroke="#d8cdbd" stroke-width="10"/>')
    for v in D["voids"]:
        if v["floor"] not in SHOW[fl]: continue
        pts = " ".join(f"{p[0]},{p[1]}" for p in v["polygon"])
        A(f'<polygon points="{pts}" fill="url(#hv)" stroke="#888" stroke-width="10"/>')
    A('<defs><pattern id="hv" width="200" height="200" patternUnits="userSpaceOnUse"><path d="M0,200 L200,0" stroke="#bbb" stroke-width="10"/></pattern></defs>')
    # planters
    for p in D["planters"]:
        if p["floor"] not in SHOW[fl]: continue
        a, b, c, d = p["rect"]
        A(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}" fill="#d9e8cf" stroke="#6a8a55" stroke-width="12"/>')
    # railings + facade louvres
    for rl in D["railings"]:
        if rl["floor"] not in SHOW[fl]: continue
        pts = " ".join(f"{p[0]},{p[1]}" for p in rl["path"])
        A(f'<polyline points="{pts}" fill="none" stroke="#1a1a1a" stroke-width="30"/>')
    if fl == "FL2":
        for fc in D["facade"]:
            pts = " ".join(f"{p[0]},{p[1]}" for p in fc["path"])
            A(f'<polyline points="{pts}" fill="none" stroke="#b8893a" stroke-width="60" stroke-dasharray="40 30"/>')
    # stair
    for f in D["stair"]["flights"]:
        flr = "FL1" if f["to_level"] <= 2560 else ("MEZZ" if f["from_level"] >= 3280 else "FL1")
        if fl == "FL1" and f["from_level"] >= 2560: continue
        if fl == "FL2" and f["to_level"] < 2560: continue
        a, b, c, d = f["rect"]
        A(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}" fill="#fff" stroke="#555" stroke-width="12"/>')
        n = f["risers"]
        horiz = f["dir"] in ("+x", "-x")
        for i in range(1, n):
            if horiz:
                xx = a + (c - a) * i / n; A(f'<line x1="{xx}" y1="{b}" x2="{xx}" y2="{d}" stroke="#777" stroke-width="8"/>')
            else:
                yy = b + (d - b) * i / n; A(f'<line x1="{a}" y1="{yy}" x2="{c}" y2="{yy}" stroke="#777" stroke-width="8"/>')
        A(f'<text x="{(a+c)/2}" y="{(b+d)/2+60}" font-size="150" text-anchor="middle" fill="#555">{f["from_level"]/1000:+.2f}→{f["to_level"]/1000:+.2f}</text>')
    for l in D["stair"]["landings"]:
        if fl == "FL1" and l["level"] > 1000: continue
        if fl == "FL2" and l["level"] < 1000: continue
        a, b, c, d = l["rect"]
        A(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}" fill="#f7f7f7" stroke="#555" stroke-width="12"/>')
        A(f'<text x="{(a+c)/2}" y="{(b+d)/2}" font-size="150" text-anchor="middle" fill="#555">{l["level"]/1000:+.2f}</text>')
    # built-ins
    for bi in D["builtins"]:
        if room_floor(bi["room"]) not in SHOW[fl]: continue
        a, b, c, d = bi["box"]
        A(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}" fill="#d8c3a0" fill-opacity="0.75" stroke="#8a6a3a" stroke-width="10"><title>{html.escape(bi["name"])}</title></rect>')
    for fx in D["fixtures"]:
        if room_floor(fx["room"]) not in SHOW[fl]: continue
        if "box" in fx:
            a, b, c, d = fx["box"]; A(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}" fill="#fff" stroke="#3a6a8a" stroke-width="10"/>')
        else:
            x, y = fx["at"]; A(f'<circle cx="{x}" cy="{y}" r="{220 if fx["type"]=="wc" else 160}" fill="#fff" stroke="#3a6a8a" stroke-width="10"/>')
    # furniture (dashed)
    for ff in D["furniture"]:
        if room_floor(ff["room"]) not in SHOW[fl]: continue
        a, b, c, d = ff["box"]
        op = "0.35" if ff.get("enabled") is False else "1"
        A(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}" fill="none" stroke="#3b7d3b" stroke-width="10" stroke-dasharray="60 40" opacity="{op}"/>')
    # walls
    for w in D["walls"]:
        if w["floor"] not in SHOW[fl]: continue
        a, b, c, d = w["rect"]
        A(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}" fill="{TYPE_COL.get(w["type"],"#555")}" stroke="#222" stroke-width="6"/>')
    # columns
    for cl in D["columns"]:
        if cl["floor"] != ("FL1" if fl == "FL1" else "FL2"): continue
        (x, y), (w, d) = cl["center"], cl["size"]
        A(f'<rect x="{x-w/2}" y="{y-d/2}" width="{w}" height="{d}" fill="#d22" stroke="#600" stroke-width="8"/>')
    # openings
    for o in D["openings"]:
        if o["floor"] not in SHOW[fl]: continue
        a, b, c, d = o["rect"]
        col = "#1f6fd1" if o["code"].startswith("D") else ("#0aa" if o["code"].startswith("W") else "#999")
        A(f'<rect x="{a}" y="{b}" width="{c-a}" height="{d-b}" fill="#fff" stroke="{col}" stroke-width="22"/>')
        sw = o.get("swing")
        if sw and "hinge" in sw:
            hx, hy = sw["hinge"]; L = max(c - a, d - b)
            A(f'<circle cx="{hx}" cy="{hy}" r="70" fill="{col}"/>')
        tx, ty = (a + c) / 2, (b + d) / 2
        A(f'<text x="{tx}" y="{ty-90}" font-size="170" font-weight="bold" text-anchor="middle" fill="{col}" stroke="#fff" stroke-width="30" paint-order="stroke">{o["code"]}</text>')
    # room labels
    for r in D["rooms"]:
        if r["floor"] not in SHOW[fl]: continue
        xs = [p[0] for p in r["polygon"]]; ys = [p[1] for p in r["polygon"]]
        cx, cy = sum(xs) / len(xs), sum(ys) / len(ys)
        if r.get("label_at"): cx, cy = r["label_at"]
        A(f'<text x="{cx}" y="{cy}" font-size="200" text-anchor="middle" fill="#222" stroke="#fff" stroke-width="40" paint-order="stroke">{html.escape(r["name"])}</text>')
        A(f'<text x="{cx}" y="{cy+230}" font-size="160" text-anchor="middle" fill="#555" stroke="#fff" stroke-width="30" paint-order="stroke">{r["level"]/1000:+.2f}</text>')
    A(f'<text x="{x0+700}" y="{y1-150}" font-size="260" fill="#222">{fl} — redrawn from data/house-data.json (หน่วย มม.)</text>')
    A('</svg>')
    return "\n".join(s)

def render_page(pno, dpi=100):
    doc = fitz.open(J("input", "plans", "Floor_Plan_FL1-2.pdf"))
    pix = doc[pno].get_pixmap(dpi=dpi)
    im = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    s = dpi / 72
    P = lambda x, y: ((OX + x / K) * s, (OY + y / K) * s)
    a = P(FRAME[0], FRAME[1]); b = P(FRAME[2], FRAME[3])
    return im.crop((int(a[0]), int(a[1]), int(b[0]), int(b[1]))), P, a

def overlay(fl, pno):
    im, P, a = render_page(pno, dpi=150)
    im = im.convert("RGBA"); ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    Q = lambda x, y: (P(x, y)[0] - a[0], P(x, y)[1] - a[1])
    def rect(r, fill, outline=None, w=1):
        p0, p1 = Q(r[0], r[1]), Q(r[2], r[3])
        d.rectangle([min(p0[0], p1[0]), min(p0[1], p1[1]), max(p0[0], p1[0]), max(p0[1], p1[1])], fill=fill, outline=outline, width=w)
    for r in D["rooms"]:
        if r["floor"] in SHOW[fl]:
            d.polygon([Q(*p) for p in r["polygon"]], outline=(0, 150, 0, 255), width=2)
    for w in D["walls"]:
        if w["floor"] in SHOW[fl]: rect(w["rect"], (255, 140, 0, 110))
    for cl in D["columns"]:
        if cl["floor"] == ("FL1" if fl == "FL1" else "FL2"):
            (x, y), (w, h) = cl["center"], cl["size"]; rect([x - w / 2, y - h / 2, x + w / 2, y + h / 2], None, (200, 0, 200, 255), 2)
    for o in D["openings"]:
        if o["floor"] in SHOW[fl]:
            rect(o["rect"], (0, 90, 255, 120), (0, 60, 200, 255), 2)
    for bi in D["builtins"]:
        if room_floor(bi["room"]) in SHOW[fl]: rect(bi["box"], (150, 90, 20, 60), (150, 90, 20, 255), 1)
    out = Image.alpha_composite(im, ov).convert("RGB")
    out.save(os.path.join(OUT, f"overlay-{fl.lower()}.png"))
    im.convert("RGB").save(os.path.join(OUT, f"original-{'a12' if pno == 0 else 'a13'}.png"))

if __name__ == "__main__":
    for fl, pno in (("FL1", 0), ("FL2", 1)):
        open(os.path.join(OUT, f"plan-{fl.lower()}.svg"), "w").write(svg_plan(fl))
        overlay(fl, pno)
    print("ok", os.listdir(OUT))
