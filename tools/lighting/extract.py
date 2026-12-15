"""Luminaires from the As-Built lighting plans -> tools/extracted/lights-raw.json.

E-11 (PDF page 78) = FL1, E-15 (page 82) = FL2, both 1:75 on A3. Rendered at 200 dpi -> 9.525 mm/px.
Calibration: E-11 by the kitchen twin spot (1.40 from each kitchen wall, 0.80 from the north wall -> x 9400, y 3300),
checked against the dining downlight (0.85 / 0.70 -> 950, 3200; read 951, 3171).
E-15 sits 175/320 mm off on the sheet: fitted from bedroom 3 (0.90 from west wall, 0.70 from north wall),
bath 4 (0.65 from east wall) and bedroom 2 (0.70 from south wall).
"""
import json, os, subprocess, sys, tempfile
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from detect import classes, blobs

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PDF = os.path.join(ROOT, 'input', 'plans', 'As_Built_B8.pdf')
MMPX = 25.4 / 200 * 75
SHEETS = [('E-11', 78, 'FL1', (0, 0)), ('E-15', 82, 'FL2', (175, 320))]
KIND = {'magenta': 'downlight', 'red': 'twin_spot', 'brown': 'outdoor_downlight', 'green': 'ceiling_light',
        'maroon': 'chandelier', 'cyan': 'wall_light'}
SIZE = {'magenta': (14, 40), 'red': (40, 80), 'brown': (25, 45), 'green': (30, 40), 'maroon': (60, 90), 'cyan': (20, 45)}

out = []
tmp = tempfile.mkdtemp()
for sheet, page, floor, (dx, dy) in SHEETS:
    base = os.path.join(tmp, f's{page}')
    subprocess.run(['pdftoppm', '-f', str(page), '-l', str(page), '-r', '200', '-png', '-singlefile', PDF, base], check=True)
    im = np.array(Image.open(base + '.png').convert('RGB'))
    im[:, int(im.shape[1] * 0.74):] = 255
    for k, m in classes(im).items():
        if k not in KIND: continue
        lo, hi = SIZE[k]
        for x, y, w, h in blobs(m, lo, hi):
            if not (lo <= w <= hi and lo <= h <= hi) and k != 'red': continue
            if k == 'magenta' and (w > 40 or h > 40): continue
            out.append({'sheet': sheet, 'floor': floor, 'type': KIND[k],
                        'at': [round(9400 + (x - 1466) * MMPX + dx), round(3300 + (y - 644.5) * MMPX + dy)]})
json.dump(out, open(os.path.join(ROOT, 'tools', 'extracted', 'lights-raw.json'), 'w'), indent=0)
from collections import Counter
print(len(out), Counter((o['sheet'], o['type']) for o in out))
