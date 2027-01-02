"""Cuts the two pictures given by the user out of their white background.
Usage: cut.py <coffee.png> <oden.png> <out folder>. Needs numpy, scipy, pillow.
Writes coffee.webp and oden-0..2.webp (whole, one fold and two folds eaten)."""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd

coffee, oden, out = sys.argv[1:4]
S = 2  # Cut at twice the size, so that the outline stays smooth on large screens.
def read(path):
    im = Image.open(path).convert('RGB'); return np.asarray(im.resize((im.width * S, im.height * S), Image.LANCZOS)).astype(float)
def matte(a, solid=None, clear=None):
    """Alpha from the distance to the paper white; whatever is enclosed stays solid."""
    paper = np.median(a[40 * S:200 * S, 20 * S:140 * S].reshape(-1, 3), 0); away = np.abs(a - paper).max(2)
    core = away > 24
    if solid is not None: core |= solid
    label, n = nd.label(core); core = label == 1 + np.argmax(nd.sum(core, label, range(1, n + 1)))
    filled = nd.binary_fill_holes(core)
    if clear is not None: filled &= ~(clear & (away < 60))
    # Rounded, pulled in by a pixel: neither steps nor a white line are left.
    alpha = np.clip((nd.gaussian_filter(filled.astype(float), 2.6) - .56) * 3.4, 0, 1)
    # Colours near the edge come from just inside it: white paper never shines through.
    inner = nd.binary_erosion(filled, iterations=7)
    _, near = nd.distance_transform_edt(~inner, return_indices=True)
    spread = nd.gaussian_filter(a[near[0], near[1]], (1, 1, 0)); blend = np.clip((nd.distance_transform_edt(filled) - 2) / 6, 0, 1)[..., None]
    return a * blend + spread * (1 - blend), alpha
def write(name, rgb, alpha, box):
    x0, y0, x1, y1 = (S * k for k in box); rgba = np.dstack([rgb, alpha * 255]).round().clip(0, 255).astype('uint8')[y0:y1, x0:x1]
    Image.fromarray(rgba).save(f'{out}/{name}.webp', quality=88, alpha_quality=100, method=6, exact=True); print(name, rgba.shape)

if __name__ == '__main__':
    c = read(coffee); h, w = c.shape[:2]; y, x = np.mgrid[:h, :w] / S; h //= S
    # The rim is as white as the paper: an ellipse measured on its thin grey outline.
    t = np.radians(-26); dx, dy = x - 407.5, y - 194; u = dx * np.cos(t) + dy * np.sin(t); v = -dx * np.sin(t) + dy * np.cos(t)
    rim = (u / 133) ** 2 + (v / 56) ** 2 < 1
    gap = (x > 383) & (x < 407) & (y > 392) & (y < 428)
    rgb, alpha = matte(c, rim, gap); write('coffee', rgb, alpha, (200, 100, 700, h))

    o = read(oden); h, w = o.shape[:2]; y, x = np.mgrid[:h, :w] / S; h //= S
    # The buttons of the screen the picture was taken from, and the mark in its corner.
    o[(y < 70) & (x > 620)] = o[200, 40]; o[(y > 860) & (y < 920) & (x > 660)] = o[200, 40]
    rgb, alpha = matte(o)
    write('oden-0', rgb, alpha, (170, 70, 700, h))
    # Bites: along the stick (s) everything above the cut goes, except the stick itself.
    d = np.array([271, 346]) / np.hypot(271, 346); s = (x - 209) * d[0] + (y - 84) * d[1]; v = -(x - 209) * d[1] + (y - 84) * d[0]
    # The bare piece above the fingers shows how the stick looks where the fish cake hid it.
    bare = nd.map_coordinates; fold = 352 + np.abs((s - 352) % 100 - 50)
    px, py = 209 + fold * d[0] - v * d[1], 84 + fold * d[1] + v * d[0]
    wood = np.dstack([bare(o[..., k], [py * S, px * S], order=1, mode='nearest') for k in range(3)])
    paper = o[200, 40]; line = np.abs(wood - paper).max(2) > 24
    middle = np.median(v[line & (np.abs(v) < 16) & (s > 352) & (s < 400)]); print('stick off the axis by', middle)
    rod = np.clip((6.3 - np.abs(v - middle)) * S * .7, 0, 1)
    for n, cut in ((1, 196), (2, 282)):
        edge = cut + 5 * np.sin(v / 7.5 + n) + 2.5 * np.sin(v / 3.1)
        left = np.clip((s - edge) * S * .6, 0, 1); hidden = (s > 88) & (s < edge + 1)
        crumb = np.clip(1 - (s - edge) / 7, 0, 1)[..., None] * (s > edge)[..., None] * (np.abs(v - middle) > 7)[..., None] * .55
        tip = (s <= 88) * (np.abs(v) < 9) * alpha; keep = np.where(hidden, rod, np.maximum(tip, left * alpha))
        colour = rgb * (1 - crumb) + np.array([236, 214, 176]) * crumb
        colour = np.where(hidden[..., None] & (rod > 0)[..., None], wood, colour)
        write(f'oden-{n}', colour, keep, (170, 70, 700, h))
