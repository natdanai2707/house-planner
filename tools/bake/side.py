"""Side-by-side: Blender render | browser screenshot, same camera. Usage: python3 tools/bake/side.py <blender.png> <browser.jpg> <out.jpg> [title]"""
import sys
from PIL import Image, ImageDraw, ImageFont
a, b, out = sys.argv[1:4]
title = sys.argv[4] if len(sys.argv) > 4 else ''
A = Image.open(a).convert('RGB'); B = Image.open(b).convert('RGB').resize(A.size)
W = 1000; h = round(A.height * W / A.width)
A = A.resize((W, h)); B = B.resize((W, h))
im = Image.new('RGB', (W * 2 + 12, h + 44), 'white')
im.paste(A, (0, 44)); im.paste(B, (W + 12, 44))
d = ImageDraw.Draw(im)
try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 20)
except Exception: f = ImageFont.load_default()
d.text((10, 10), 'Blender Cycles  ' + title, fill='black', font=f)
d.text((W + 22, 10), 'Browser (three.js, baked)', fill='black', font=f)
im.save(out, quality=88)
