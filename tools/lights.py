"""Place the luminaires read from E-11 / E-15 (tools/extracted/lights-raw.json) in rooms, with mounting heights."""
import json, os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CEIL_DEFAULT = {'FL1': 2900, 'FL2': 2800}
OUT_Z = {'FL1': 3000, 'FL2': 7000}     # eaves/soffits outside, estimate
SPEC = {  # Lamptitude catalogue names from the sheet legends; lumen/colour are typical values for the type (estimate)
    'downlight': {'model': 'Lamptitude XAL2', 'lm': 600, 'k': 3000, 'beam': 60},
    'twin_spot': {'model': 'Lamptitude Y-BOY-2-WW', 'lm': 900, 'k': 3000, 'beam': 40},
    'outdoor_downlight': {'model': 'Lamptitude XAL4-GU10-IP65-WW', 'lm': 400, 'k': 3000, 'beam': 50},
    'ceiling_light': {'model': 'Lamptitude GR-CEIL', 'lm': 900, 'k': 3000, 'beam': 120},
    'chandelier': {'model': 'โคมแขวนไม้ระแนงทรงหัวหอม (ภาพหน้างาน)', 'lm': 1500, 'k': 2700, 'beam': 160},
    'wall_light': {'model': 'Lamptitude LWALL-G-BK H=2.00', 'lm': 300, 'k': 3000, 'beam': 90},
    'linear_pendant': {'model': 'โคมแขวนไม้ทรงยาว LED (เจ้าของบ้านเลือก)', 'lm': 1500, 'k': 3000, 'beam': 120},
}

def inpoly(x, y, p):
    c = False
    j = len(p) - 1
    for i in range(len(p)):
        if (p[i][1] > y) != (p[j][1] > y) and x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]: c = not c
        j = i
    return c

def build(rooms):
    raw = json.load(open(os.path.join(ROOT, 'tools', 'extracted', 'lights-raw.json')))
    out = []
    for i, l in enumerate(raw):
        x, y = l['at']; f = l['floor']
        cand = [r for r in rooms if r['floor'] == f and inpoly(x, y, r['polygon'])]
        if not cand and l['type'] == 'wall_light':  # on a wall line: take a room within 200 mm
            cand = [r for r in rooms if r['floor'] == f and any(inpoly(x + dx, y + dy, r['polygon']) for dx, dy in ((200, 0), (-200, 0), (0, 200), (0, -200)))]
        r = cand[0] if cand else None
        lv = r['level'] if r else (150 if f == 'FL1' else 3900)
        ceil = (r['level'] + (r.get('ceiling_height') or CEIL_DEFAULT[f])) if r and r.get('ceiling_height') else OUT_Z[f] if not r else r['level'] + CEIL_DEFAULT[f]
        z, drop = ceil, 0
        if l['type'] == 'wall_light': z = lv + 2000
        if l['type'] == 'chandelier':
            if not r: z = 7100      # FL2 sheet, over the stair void: hangs from the roof beam level
            # site photos: two wooden cage pendants in the stair void, hung at different heights
            drop = 1600 if not r and sum(1 for o in out if o['type'] == 'chandelier' and not o['room']) % 2 else 900
        extra = {}
        if l['type'] == 'chandelier' and r and r['id'] == 'fl1_dining':
            # owner (2026-12-18): long wooden LED pendant over the dining table, parallel to it, instead of the round cage
            # centred on the 2.40 x 0.95 table, bar 1.50 m, bottom 0.75 m above the 0.75 m table top
            x, y = 1900, 4125
            l = {**l, 'type': 'linear_pendant'}
            drop = z - (r['level'] + 1500 + 40)
            extra = {'len': 1500, 'axis': 'x', 'note': 'เจ้าของบ้านเลือกโคมไม้ทรงยาวขนานโต๊ะอาหาร แทนโคมระย้าทรงกลม'}
        out.append({'id': f'lt_{i:02d}', 'floor': f, 'room': r['id'] if r else None, 'type': l['type'], 'at': [x, y], 'z': z, 'drop': drop,
                    **SPEC[l['type']], 'src': l['sheet'], 'conf': 'scaled' if l['type'] != 'chandelier' or r else 'estimate', **extra})
    return out
