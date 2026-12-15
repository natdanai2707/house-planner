"""Score model vs render images in docs/compare: SSIM, mean ΔE76 (CIELAB) per zone, luminance histogram distance.

Zones are image bands (no per-pixel material ids yet): ceiling = top 22 %, floor = bottom 25 %,
walls/cabinets = the middle band split into left, centre and right thirds.
Usage: python3 tools/check/score.py <label>   -> docs/realism/scores-<label>.json and docs/realism/scores.md table
"""
import glob, json, os, sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CMP = os.path.join(ROOT, 'docs', 'compare')
OUT = os.path.join(ROOT, 'docs', 'realism')

def srgb_to_lab(a):
    a = a / 255.0
    a = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
    M = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    xyz = a @ M.T / np.array([0.95047, 1.0, 1.08883])
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    L = 116 * f[..., 1] - 16
    return np.stack([L, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)

def ssim(x, y):
    C1, C2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    mx, my = gaussian_filter(x, 1.5), gaussian_filter(y, 1.5)
    sx = gaussian_filter(x * x, 1.5) - mx * mx
    sy = gaussian_filter(y * y, 1.5) - my * my
    sxy = gaussian_filter(x * y, 1.5) - mx * my
    m = ((2 * mx * my + C1) * (2 * sxy + C2)) / ((mx * mx + my * my + C1) * (sx + sy + C2))
    return float(m.mean())

def zones(h, w):
    t, b = int(h * 0.22), int(h * 0.75)
    return {'ceiling': (slice(0, t), slice(0, w)), 'floor': (slice(b, h), slice(0, w)),
            'left': (slice(t, b), slice(0, w // 3)), 'centre': (slice(t, b), slice(w // 3, 2 * w // 3)), 'right': (slice(t, b), slice(2 * w // 3, w))}

def score(render, model):
    a = np.asarray(Image.open(render).convert('RGB'), dtype=np.float64)
    b = np.asarray(Image.open(model).convert('RGB').resize((a.shape[1], a.shape[0])), dtype=np.float64)
    ga, gb = a @ [0.299, 0.587, 0.114], b @ [0.299, 0.587, 0.114]
    la, lb = srgb_to_lab(a), srgb_to_lab(b)
    # zone ΔE: compare mean colours of each zone (tolerant to small misalignment), plus pixelwise mean
    z = {k: float(np.linalg.norm(la[s].reshape(-1, 3).mean(0) - lb[s].reshape(-1, 3).mean(0))) for k, s in zones(*ga.shape).items()}
    ha, _ = np.histogram(ga, 32, (0, 255)); hb, _ = np.histogram(gb, 32, (0, 255))
    hist = float(0.5 * np.abs(ha / ha.sum() - hb / hb.sum()).sum())
    return {'ssim': round(ssim(ga, gb), 3), 'dE_pix': round(float(np.linalg.norm(la - lb, axis=-1).mean()), 1),
            'dE_zone': {k: round(v, 1) for k, v in z.items()}, 'dE_zone_mean': round(float(np.mean(list(z.values()))), 1),
            'L_render': round(float(la[..., 0].mean()), 1), 'L_model': round(float(lb[..., 0].mean()), 1), 'hist': round(hist, 3)}

if __name__ == '__main__':
    label = sys.argv[1] if len(sys.argv) > 1 else 'now'
    os.makedirs(OUT, exist_ok=True)
    res = {}
    for r in sorted(glob.glob(os.path.join(CMP, '[0-9][0-9]-*-render.jpg'))):
        m = r.replace('-render.jpg', '-model.jpg')
        if os.path.exists(m): res[os.path.basename(r)[:-len('-render.jpg')]] = score(r, m)
    json.dump(res, open(os.path.join(OUT, f'scores-{label}.json'), 'w'), indent=1, ensure_ascii=False)
    # markdown: every label found, side by side
    labels = sorted(f[len('scores-'):-5] for f in os.listdir(OUT) if f.startswith('scores-') and f.endswith('.json'))
    order = ['baseline'] + [l for l in labels if l != 'baseline']
    order = [l for l in order if l in labels]
    S = {l: json.load(open(os.path.join(OUT, f'scores-{l}.json'))) for l in order}
    lines = ['# คะแนนเทียบเรนเดอร์ (ก่อน/หลังแต่ละเฟส)', '',
             'SSIM สูงดี (1 = เหมือน) · ΔE โซน = ความต่างสีเฉลี่ยของ 5 โซนภาพ (ฝ้า พื้น ซ้าย กลาง ขวา) ต่ำดี เป้า < 8 · L = ความสว่างเฉลี่ย (เรนเดอร์/โมเดล)', '',
             '| ภาพ | ' + ' | '.join(f'{l} SSIM | {l} ΔE โซน | {l} L' for l in order) + ' |',
             '|---|' + '---|---|---|' * len(order)]
    for k in sorted(S[order[-1]]):
        row = [k]
        for l in order:
            v = S[l].get(k)
            row += [f"{v['ssim']:.3f}", f"{v['dE_zone_mean']:.1f}", f"{v['L_render']:.0f}/{v['L_model']:.0f}"] if v else ['', '', '']
        lines.append('| ' + ' | '.join(row) + ' |')
    for l in order:
        v = list(S[l].values())
        lines.append('')
        lines.append(f"**{l}**: SSIM เฉลี่ย {np.mean([x['ssim'] for x in v]):.3f} · ΔE โซนเฉลี่ย {np.mean([x['dE_zone_mean'] for x in v]):.1f} · ผ่าน ΔE<8 {sum(x['dE_zone_mean'] < 8 for x in v)}/{len(v)} รูป")
    open(os.path.join(OUT, 'scores.md'), 'w').write('\n'.join(lines) + '\n')
    print(lines[-1] if len(order) == 1 else '\n'.join(lines[-len(order) * 2:]))
