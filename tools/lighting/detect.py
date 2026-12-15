"""Detect luminaire symbols on the As-Built lighting plans (E-11 FL1, E-15 FL2) and map to plan mm."""
import sys, json
import numpy as np
from PIL import Image
from scipy import ndimage

def classes(a):
    r, g, b = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int)
    return {
        'magenta': (r > 200) & (b > 200) & (g < 90),               # XAL2 downlight
        'red': (r > 200) & (g < 60) & (b > 60) & (b < 160),        # Y-BOY twin spot (crimson)
        'brown': (r > 140) & (r < 220) & (g > 70) & (g < 140) & (b < 110) & (r - b > 60),  # XAL4 IP65 / chandelier
        'green': (g > 150) & (r < 100) & (b < 120),                 # GR-CEIL (dashed green lines too)
        'maroon': (r > 150) & (r < 185) & (g > 70) & (g < 100) & (b > 90) & (b < 120),  # chandelier
        'cyan': (r < 60) & (g > 190) & (b > 190),                   # LWALL wall light H=2.00
        'orange': (r > 230) & (g > 120) & (g < 190) & (b < 60),     # XS-CEIL
    }

def blobs(mask, lo, hi):
    lab, n = ndimage.label(ndimage.binary_dilation(mask, iterations=3))
    out = []
    for i, sl in enumerate(ndimage.find_objects(lab), 1):
        h, w = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
        if lo <= h <= hi and lo <= w <= hi and 0.6 < h / w < 1.7:
            out.append(((sl[1].start + sl[1].stop) / 2, (sl[0].start + sl[0].stop) / 2, w, h))
    return out

if __name__ == '__main__':
    im = np.array(Image.open(sys.argv[1]).convert('RGB'))
    im[:, int(im.shape[1] * 0.74):] = 255  # drop legend / title block
    res = {}
    for k, m in classes(im).items():
        res[k] = blobs(m, 14, 90)
    print(json.dumps(res))
