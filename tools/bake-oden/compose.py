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
base = load('k0')
def frame(k):
    f = bg.copy()
    if k == 0: f.alpha_composite(base); return f
    r = np.asarray(base).copy(); q = np.asarray(load(f'k{k}'))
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
full = [load(f's{i}').getbbox() for i in range(N)]
pw, ph = max(b[2] - b[0] for b in full) + 4, max(b[3] - b[1] for b in full) + 4
cells = []; where = []
for b in full: where.append(((b[0] + b[2] - pw) // 2, b[3] + 2 - ph))
for kind in 'sbt': cells += [load(f'{kind}{i}').crop((x, y, x + pw, y + ph)) for i, (x, y) in enumerate(where)]
atlas('oden-pull', cells, N, (pw, ph), 80)
pc = lambda v, of: f'{v / of * 100:.3f}%'
with open('src/loading-oden.css', 'w') as f:
    f.write('/* Written by tools/bake-oden/compose.py: where the oden pictures sit in the scene. */\n')
    f.write(f'.oden-pot i{{left:{pc(pot[0], W)};top:{pc(pot[1], H)};width:{pc(size[0], W)};height:{pc(size[1], H)}}}\n')
    f.write(f'.oden-pull{{width:{pc(pw, W)};height:{pc(ph, H)}}}\n')
    for i, (x, y) in enumerate(where): f.write(f'.oden-pull:nth-of-type({i + 1}){{left:{pc(x, W)};top:{pc(y, H)}}}\n')
print('pot', pot, 'pull', pw, ph)
