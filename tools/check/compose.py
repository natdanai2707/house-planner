"""Compose plan overlays and elevation comparisons from captures in docs/elevations/."""
import json, os
import pymupdf as fitz
from PIL import Image, ImageDraw, ImageFont, ImageOps
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
E = os.path.join(ROOT, "docs", "elevations")
M = json.load(open(os.path.join(E, "meta.json")))
try: FONT = ImageFont.truetype("/usr/share/fonts/opentype/tlwg/Loma.otf", 22)
except Exception: FONT = ImageFont.load_default()

def lines_red(sheet, alpha=220):
    """Sheet line work as red RGBA (white -> transparent)."""
    g = ImageOps.grayscale(sheet)
    a = g.point(lambda v: 0 if v > 235 else min(255, int((255 - v) * 1.6)))
    red = Image.new("RGBA", sheet.size, (220, 20, 30, 0)); red.putalpha(a.point(lambda v: v * alpha // 255))
    return red

def overlay(model, sheet):
    base = model.convert("RGB").resize(sheet.size, Image.LANCZOS)
    base = Image.blend(base, Image.new("RGB", base.size, "white"), 0.25).convert("RGBA")
    return Image.alpha_composite(base, lines_red(sheet)).convert("RGB")

def label(im, text):
    d = ImageDraw.Draw(im); d.rectangle([0, 0, im.width, 34], fill="white"); d.text((10, 4), text, fill="black", font=FONT); return im

# plans: model under red line work of A-12 / A-13
for fl, src in (("fl1", "original-a12.png"), ("fl2", "original-a13.png")):
    sheet = Image.open(os.path.join(ROOT, "docs", "step1", src)).convert("RGB")
    model = Image.open(os.path.join(E, f"model-plan-{fl}.png"))
    ov = overlay(model, sheet)
    label(ov, f"{'A-12 ชั้น 1' if fl == 'fl1' else 'A-13 ชั้น 2'} (เส้นแดง) ซ้อนบนโมเดล 3D มุมบน ตัดที่ +1.20 จากพื้น")
    ov.save(os.path.join(ROOT, "docs", f"overlay-{fl}.png"))

doc = fitz.open(os.path.join(ROOT, "input", "plans", "As_Built_B8.pdf"))
NAMES = {"S": "ทิศใต้ (หน้าบ้าน)", "E": "ทิศตะวันออก", "N": "ทิศเหนือ", "Wv": "ทิศตะวันตก"}
for k, m in M["meta"].items():
    pix = doc[m["sheet"] - 1].get_pixmap(dpi=M["dpi"], clip=fitz.Rect(*m["clip"]))
    sheet = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    model = Image.open(os.path.join(E, f"model-{k}.png")).convert("RGB").resize(sheet.size, Image.LANCZOS)
    ov = overlay(model, sheet)
    w, h = sheet.size
    out = Image.new("RGB", (w, h * 3 + 3 * 34), "white")
    for i, (im, t) in enumerate(((sheet, f"{m['name']} รูปด้าน{NAMES[k]} (แบบ)"), (model, "โมเดล 3D orthographic"), (ov, "ซ้อนทับ: เส้นแบบสีแดงบนโมเดล"))):
        out.paste(im, (0, i * (h + 34) + 34)); ImageDraw.Draw(out).text((10, i * (h + 34) + 4), t, fill="black", font=FONT)
    out.save(os.path.join(E, f"{m['name']}.png"))
    print("ok", m["name"])
