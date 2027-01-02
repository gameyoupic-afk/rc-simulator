"""Turns the renders into the loading screen's pictures and their positions.
python compose.py <folder with bg.png> <render folder>   (run in the repository)"""
import sys
import numpy as np
from PIL import Image, ImageFilter
SRC, OUT = sys.argv[1:3]; N = 10; W, H = 1920, 1080
load = lambda n: Image.open(f'{OUT}/{n}.png').convert('RGBA')
bg = Image.open(f'{SRC}/bg.png').convert('RGB')
# Distant things out of focus, the ground around the kettle sharp.
y = np.linspace(0, 1, H)[:, None]; soft = np.clip((.62 - y) / .34, 0, 1)
mask = Image.fromarray(np.uint8(np.repeat(soft, W, 1) * 255))
bg = Image.composite(bg.filter(ImageFilter.GaussianBlur(3.2)), bg, mask)
a = np.asarray(bg, np.float32) / 255
xx, yy = np.meshgrid(np.arange(W), np.arange(H)); d = np.hypot(xx - 748, (yy - 147) * 1.25) / 1000
glow = np.exp(-(d / .30) ** 1.1)[..., None] * np.array([1., .60, .26]) * .62
a = 1 - (1 - a * 1.04) * (1 - glow); a = np.clip(a, 0, 1); a = a + .10 * (a - a.mean(2, keepdims=True))
bg = Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).convert('RGBA'); bg.alpha_composite(load('shadow'))
def calm(im):
    """A little less colour and contrast, to sit quietly in the evening light."""
    q = np.asarray(im, np.float32).copy(); c = q[..., :3] / 255; l = c.mean(2, keepdims=True)
    c = (l + (c - l) * .84) * .93 + .012; q[..., :3] = np.clip(c, 0, 1) * 255; return Image.fromarray(np.uint8(q))
base = calm(load('k0'))
def frame(k):
    f = bg.copy()
    if k == 0: f.alpha_composite(base); return f
    r = np.asarray(base).copy(); q = np.asarray(calm(load(f'k{k}')))
    x0, x1, y0, y1 = int(.50 * W) + 2, int(.80 * W) - 2, int((1 - .68) * H) + 2, int((1 - .20) * H) - 2
    r[y0:y1, x0:x1] = q[y0:y1, x0:x1]; f.alpha_composite(Image.fromarray(r)); return f
frames = [frame(k) for k in range(N + 1)]
frames[0].convert('RGB').save('assets/loading/backdrop.webp', quality=76, method=6)
# Each layer holds only what changes when one more skewer stands in the kettle.
px = [np.asarray(f.convert('RGB'), np.int16) for f in frames]; cuts = []
for k in range(1, N + 1):
    diff = np.uint8((np.abs(px[k] - px[k - 1]).max(2) > 9) * 255)
    m = Image.fromarray(diff).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1.2)); cuts.append(m)
boxes = [m.point(lambda v: 255 if v > 24 else 0).getbbox() for m in cuts]
pot = (min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes))
def atlas(name, cells, cols, size, quality):
    rows = -(-len(cells) // cols); sheet = Image.new('RGBA', (cols * size[0], rows * size[1]))
    for i, c in enumerate(cells): sheet.paste(c, (i % cols * size[0], i // cols * size[1]))
    sheet.save(f'assets/loading/{name}.webp', quality=quality, method=6, alpha_quality=85)
size = (pot[2] - pot[0], pot[3] - pot[1]); cells = []
for k in range(1, N + 1):
    f = frames[k].copy(); f.putalpha(cuts[k - 1]); cells.append(f.crop(pot))
atlas('oden-pot', cells, N, size, 80)
# Steam: three soft wisps of warped noise, side by side, white with alpha.
rng = np.random.default_rng(5); SW, SH = 300, 520
def fbm(x, y, seed):
    out = np.zeros_like(x); g = np.random.default_rng(seed)
    for o in range(5):
        n = g.random((64, 64)); f = 2 ** o; u, v = x * f % 64, y * f % 64
        i, j = u.astype(int), v.astype(int); a, c = u - i, v - j; a, c = a * a * (3 - 2 * a), c * c * (3 - 2 * c)
        p = lambda q, r: n[(j + r) % 64, (i + q) % 64]
        out += ((p(0, 0) * (1 - a) + p(1, 0) * a) * (1 - c) + (p(0, 1) * (1 - a) + p(1, 1) * a) * c - .5) / f
    return out
u, v = np.meshgrid(np.linspace(-1, 1, SW), np.linspace(1, 0, SH)); sheet = []   # v is the height
for k in range(3):
    warp = fbm(u * 1.1 + 9, v * 2.2 + 7 * k, 40 + k)
    bend = .26 * np.sin(v * 4.2 + k * 2.1) * v + .5 * warp * v
    width = .17 + .42 * v
    body = np.exp(-((u - bend) / width) ** 2 * 1.5)
    strand = np.clip(.5 + 1.5 * fbm((u - bend) / width * 1.5 + 20 + warp, v * 2.1 + warp * 1.6 + 5 * k, 60 + k), 0, 1) ** 1.7
    ends = np.clip(v / .2, 0, 1) * np.clip((1 - v) / .45, 0, 1); ends = ends * ends * (3 - 2 * ends)
    side = np.clip((1 - np.abs(u)) / .2, 0, 1)
    sheet.append(body * strand * ends * side)
al = np.concatenate(sheet, 1); al = al / al.max()
im = Image.fromarray(np.uint8(al * 255)).filter(ImageFilter.GaussianBlur(2.2))
steam = Image.new('RGBA', im.size, (255, 246, 234, 0)); steam.putalpha(im)
steam.save('assets/loading/steam.webp', quality=60, method=6, alpha_quality=70, exact=True)
pc = lambda v, of: f'{v / of * 100:.3f}%'
with open('src/loading-oden.css', 'w') as f:
    f.write('/* Written by tools/bake-oden/compose.py: where the oden pictures sit in the scene. */\n')
    f.write(f'.oden-pot i{{left:{pc(pot[0], W)};top:{pc(pot[1], H)};width:{pc(size[0], W)};height:{pc(size[1], H)}}}\n')
print('pot', pot)
