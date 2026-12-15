"""Seamless material patches cut from the site photos (PROMPT-2 phase B, photos first).

Each patch: crop a frontal, evenly lit area -> flat-field (divide by a wide blur, keep the mean colour)
-> seamless by cross-fading with a half-offset copy -> public/textures/<name>.jpg, plus a normal map from luminance.
"""
import json, os
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PH = os.path.join(ROOT, 'input', 'site-photos')
OUT = os.path.join(ROOT, 'public', 'textures')
# name: photo, crop box (px in the 1536x2048 photo), output size px, physical size m (w, h)
PATCHES = {  # last item: palette key the tile mean is normalised to (colour sampled earlier from the same photos)
    'laminate_dark': ('01-fl1-foyer-altar.jpg', (455, 1540, 700, 1880), (512, 712), (0.30, 0.42), 'laminate_dark'),
    'stone_panel': ('01-fl1-foyer-altar.jpg', (205, 420, 340, 1330), (256, 1024), (0.32, 1.28), 'stone_panel'),
    'white_door': ('03-fl1-kitchen-cooking-wall.jpg', (130, 160, 430, 620), (512, 512), (0.40, 0.40), 'door_white'),
}
PAL = json.load(open(os.path.join(ROOT, 'data', 'house-data.json')))['materials']['palette']

def seamless(a):
    """Two passes (x then y): blend with a half-rolled copy, weight 0 at the tile border where the copy is continuous,
    1 at the centre where the copy has its seam."""
    for ax in (1, 0):
        n = a.shape[ax]
        r = np.roll(a, n // 2, ax)
        t = np.minimum(np.arange(n), n - 1 - np.arange(n)) / (n / 2)
        m = np.clip(t * 1.6, 0, 1)
        m = m[None, :, None] if ax == 1 else m[:, None, None]
        a = a * m + r * (1 - m)
    return a

def normal_from(lum, strength):
    gy, gx = np.gradient(gaussian_filter(lum, 1.0))
    n = np.dstack([-gx * strength, -gy * strength, np.ones_like(lum)])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return ((n * 0.5 + 0.5) * 255).astype(np.uint8)

meta = {}
for name, (photo, box, size, phys, key) in PATCHES.items():
    im = np.asarray(Image.open(os.path.join(PH, photo)).convert('RGB').crop(box).resize(size, Image.LANCZOS), dtype=np.float64)
    mean = im.reshape(-1, 3).mean(0)
    low = gaussian_filter(im, (size[1] / 6, size[0] / 6, 0))
    target = np.array([int(PAL[key]['hex'][i:i + 2], 16) for i in (1, 3, 5)], dtype=np.float64)
    flat = im / np.maximum(low, 1) * target
    tile = np.clip(seamless(flat), 0, 255)
    Image.fromarray(tile.astype(np.uint8)).save(os.path.join(OUT, f'{name}.jpg'), quality=88)
    lum = tile @ [0.299, 0.587, 0.114] / 255
    Image.fromarray(normal_from(lum, 6.0)).save(os.path.join(OUT, f'{name}_n.jpg'), quality=90)
    meta[name] = {'photo': photo, 'crop': box, 'size_m': phys, 'photo_mean_hex': '#%02X%02X%02X' % tuple(int(v) for v in mean), 'normalised_to': PAL[key]['hex']}
    print(name, meta[name])
json.dump(meta, open(os.path.join(OUT, 'patches.json'), 'w'), indent=1)
