"""Envelope audit: every edge of every enclosed room must be closed by a wall, column, opening,
glass, railing or another room (open plan); every floor must have no slits between rooms and walls.

    python3 tools/check/envelope.py        -> prints findings, writes tools/extracted/envelope.json

Edge test: sample the room edge every 20 mm, step 40 mm outward; the point must fall in a wall,
column, opening, another room of the same floor group, the stair void or a railing line.
Floor test: 50 mm grid; a point with no room, wall, column, void or stair, but with covered points
within 300 mm on both sides along x or y, is a slit (a visible hole in the floor).
"""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
H = None
OUTDOOR = {'fl1_carport', 'fl1_porch'}   # roofed but open-sided


def use(h):
    global H
    H = h
GRP = {'FL1': 'FL1', 'MEZZ': 'FL2', 'FL2': 'FL2'}
MIN_GAP = 30          # mm of open edge that counts as a gap


def pip(x, y, poly):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        xi, yi = poly[i]; xj, yj = poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-9) + xi:
            c = not c
        j = i
    return c


def inr(x, y, r, pad=0):
    return r[0] - pad <= x <= r[2] + pad and r[1] - pad <= y <= r[3] + pad


def col_rect(c):
    (cx, cy), (w, d) = c['center'], c['size']
    return [cx - w / 2, cy - d / 2, cx + w / 2, cy + d / 2]


def seg_d(x, y, a, b):
    ax, ay = a; bx, by = b
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy or 1
    t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / L))
    return ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2) ** 0.5


def solids(g):
    rects = [(w['id'], w['rect']) for w in H['walls'] if GRP.get(w['floor'], w['floor']) == g]
    rects += [(c['id'], col_rect(c)) for c in H['columns'] if GRP.get(c['floor'], c['floor']) == g]
    rects += [(o['id'], o['rect']) for o in H['openings'] if GRP.get(o['floor'], o['floor']) == g]
    return rects


def covered(x, y, g, rects, rooms, me=None, pad=5):
    for _, r in rects:
        if inr(x, y, r, pad):
            return True
    for r in rooms:
        if r['id'] != me and pip(x, y, r['polygon']):
            return True
    for f in H.get('floor_fills', []) if pad == 0 else []:
        if GRP[f['floor']] == g and inr(x, y, f['rect']):
            return True
    for v in H['voids']:
        if GRP[v['floor']] == g and pip(x, y, v['polygon']):
            return True
    for f in H['stair']['flights']:
        if (g == 'FL1') == (f['to_level'] <= 3300 and f['from_level'] < 2560) and inr(x, y, f['rect'], 5):
            return True
    for rl in H['railings']:
        if GRP.get(rl['floor'], rl['floor']) == g:
            p = rl['path']
            if any(seg_d(x, y, p[i], p[i + 1]) < 60 for i in range(len(p) - 1)):
                return True
    return False


def run_info(room, i, a, ux, uy, nx, ny, t0, t1, g, rects, rooms):
    # offset: every sample of the run meets a wall/room within 160 mm further out -> only a floor slit
    n = hit = 0
    t = t0
    while t < t1:
        n += 1
        hit += any(covered(a[0] + ux * t + nx * k, a[1] + uy * t + ny * k, g, rects, rooms, room['id']) for k in (80, 120, 160))
        t += 20
    off = n and (hit / n >= 0.85 or n - hit <= 3)
    return dict(room=room['id'], edge=i, frm=[round(a[0] + ux * t0), round(a[1] + uy * t0)],
                to=[round(a[0] + ux * t1), round(a[1] + uy * t1)], len=round(t1 - t0), kind='offset' if off else 'open', n=[round(nx), round(ny)])


def edge_gaps():
    out = []
    for room in H['rooms']:
        if not room.get('ceiling_height') or room['id'] in OUTDOOR:
            continue                                   # outdoor / semi-outdoor: open by design
        g = GRP[room['floor']]
        rects = solids(g)
        rooms = [r for r in H['rooms'] if GRP[r['floor']] == g]
        P = room['polygon']
        # outward normal: polygon orientation
        area = sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))
        s = 1 if area > 0 else -1
        for i in range(len(P)):
            a, b = P[i], P[(i + 1) % len(P)]
            L = ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2) ** 0.5
            if L < 1:
                continue
            ux, uy = (b[0] - a[0]) / L, (b[1] - a[1]) / L
            nx, ny = -uy * s, ux * s                    # outward for CW-in-screen (y south) polygons
            if pip(a[0] + ux * L / 2 - nx * 40, a[1] + uy * L / 2 - ny * 40, P) is False:
                nx, ny = -nx, -ny                       # make sure the normal points out of the room
            run = None
            t = 10
            while t < L - 10:
                x, y = a[0] + ux * t + nx * 40, a[1] + uy * t + ny * 40
                ok = covered(x, y, g, rects, rooms, room['id'])
                if not ok and run is None:
                    run = t
                if ok and run is not None:
                    if t - run >= MIN_GAP:
                        out.append(run_info(room, i, a, ux, uy, nx, ny, run, t, g, rects, rooms))
                    run = None
                t += 20
            if run is not None and L - 10 - run >= MIN_GAP:
                out.append(run_info(room, i, a, ux, uy, nx, ny, run, L, g, rects, rooms))
    return out


def wall_fills(h, max_len=300):
    """Short open stretches (wall junctions that do not meet): a 100 mm filler wall on the outside of the room edge."""
    use(h)
    out = []
    for k, gp in enumerate(x for x in edge_gaps() if x['kind'] == 'open' and x['len'] <= max_len):
        g = GRP[next(r['floor'] for r in H['rooms'] if r['id'] == gp['room'])]
        if next(r['floor'] for r in H['rooms'] if r['id'] == gp['room']) == 'MEZZ':
            continue
        (x0, y0), (x1, y1), (nx, ny) = gp['frm'], gp['to'], gp['n']
        xs = [x0, x1, x0 + nx * 100, x1 + nx * 100]; ys = [y0, y1, y0 + ny * 100, y1 + ny * 100]
        r = [min(xs) - 10 * abs(ny), min(ys) - 10 * abs(nx), max(xs) + 10 * abs(ny), max(ys) + 10 * abs(nx)]
        out.append(dict(id=f'{g.lower()}_wf{k:02d}', floor=g, rect=r, orient='v' if abs(nx) else 'h', thk=100,
                        base={'FL1': 400, 'FL2': 4000}[g], top={'FL1': 4000, 'FL2': 7200}[g], type='brick',
                        src='ปิดช่องรอยต่อผนัง (tools/check/envelope.py)', conf='estimate'))
    out += column_fills(h)
    return out


def column_fills(h, max_gap=60):
    """A wall that stops just short of a column (gap <= 60 mm) behind the room face: the room edge looks closed, but
    daylight came through the slit (bath 4: fl2_w01 ended 20 mm before column C03, a bright line beside the tub)."""
    out = []
    for c in h['columns']:
        cx, cy = c['center']; sx, sy = c['size']
        cr = [cx - sx / 2, cy - sy / 2, cx + sx / 2, cy + sy / 2]
        for w in h['walls']:
            if GRP.get(w['floor'], w['floor']) != GRP.get(c['floor'], c['floor']) or w.get('top', 0) <= c['base'] or w.get('base', 0) >= c['top']:
                continue
            r = w['rect']
            for ax in (0, 1):
                o = 1 - ax  # across axis
                if r[o] < cr[o + 2] and r[o + 2] > cr[o]:  # overlaps across
                    for gap, a, b in ((cr[ax] - r[ax + 2], r[ax + 2], cr[ax]), (r[ax] - cr[ax + 2], cr[ax + 2], r[ax])):
                        if 0 < gap <= max_gap and (r[ax + 2] - r[ax]) > (r[o + 2] - r[o]) * (1 if ax == (0 if w.get('orient') == 'h' else 1) else 99):
                            fr = [0, 0, 0, 0]; fr[ax], fr[ax + 2] = a, b; fr[o], fr[o + 2] = r[o], r[o + 2]
                            out.append(dict(id=f"{w['id']}_cf_{c['id']}", floor=w['floor'], rect=fr, orient=w.get('orient', 'v'), thk=w.get('thk', 100),
                                            base=max(w.get('base', 0), c['base']), top=min(w.get('top', 0), c['top']), type=w.get('type', 'brick'),
                                            src=f"ปิดช่อง {gap:.0f} มม. ระหว่างปลายผนัง {w['id']} กับเสา {c['id']} (แสงลอด)", conf='design'))
    return out


def fills(h):
    """Floor strips that close the slits: slit cluster grown 60 mm, top 3 mm under the lowest neighbouring floor."""
    use(h)
    out = []
    for k, sl in enumerate(floor_slits()):
        g = sl['floor']; r = sl['rect']
        rr = [r[0] - 60, r[1] - 60, r[2] + 60, r[3] + 60]
        near = [m for m in H['rooms'] if GRP[m['floor']] == g and
                any(pip(x, y, m['polygon']) for x in (rr[0] - 200, (rr[0] + rr[2]) / 2, rr[2] + 200) for y in (rr[1] - 200, (rr[1] + rr[3]) / 2, rr[3] + 200))]
        if not near:
            continue
        lo = min(near, key=lambda m: m['level'])
        out.append(dict(id=f'fill_{g.lower()}_{k:02d}', floor=lo['floor'], room=lo['id'], rect=rr, top=lo['level'] - 3))
    return out


def floor_slits():
    out = []
    for g in ('FL1', 'FL2'):
        rects = solids(g)
        rooms = [r for r in H['rooms'] if GRP[r['floor']] == g]
        xs = [p[0] for r in rooms for p in r['polygon']]; ys = [p[1] for r in rooms for p in r['polygon']]
        x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
        grid = {}
        STEP = 50
        for x in range(int(x0), int(x1) + 1, STEP):
            for y in range(int(y0), int(y1) + 1, STEP):
                grid[(x, y)] = covered(x, y, g, rects, rooms, None, pad=0)
        holes = set()
        R = 300 // STEP
        for (x, y), ok in grid.items():
            if ok:
                continue
            def hit(dx, dy):
                return any(grid.get((x + dx * k * STEP, y + dy * k * STEP)) for k in range(1, R + 1))
            if (hit(1, 0) and hit(-1, 0)) or (hit(0, 1) and hit(0, -1)):
                holes.add((x, y))
        # cluster
        seen = set()
        for p in sorted(holes):
            if p in seen:
                continue
            stack, cl = [p], []
            seen.add(p)
            while stack:
                q = stack.pop(); cl.append(q)
                for dx, dy in ((STEP, 0), (-STEP, 0), (0, STEP), (0, -STEP)):
                    n = (q[0] + dx, q[1] + dy)
                    if n in holes and n not in seen:
                        seen.add(n); stack.append(n)
            bx = [c[0] for c in cl]; by = [c[1] for c in cl]
            out.append(dict(floor=g, rect=[min(bx), min(by), max(bx), max(by)], cells=len(cl)))
    return out


if __name__ == '__main__':
    use(json.load(open(os.path.join(ROOT, 'data', 'house-data.json'))))
    e = edge_gaps()
    f = floor_slits()
    for x in e:
        print(f"EDGE  {x['kind']:6s} {x['room']:18s} {x['frm']} -> {x['to']}  {x['len']} mm")
    for x in f:
        print(f"FLOOR {x['floor']}  rect {x['rect']}  ({x['cells']} cells)")
    print(f"edges open: {sum(x['kind'] == 'open' for x in e)}  offset (floor slit only): {sum(x['kind'] == 'offset' for x in e)}  floor slits: {len(f)}")
    json.dump(dict(edges=e, floor=f), open(os.path.join(ROOT, 'tools', 'extracted', 'envelope.json'), 'w'), ensure_ascii=False, indent=1)
