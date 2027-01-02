"""Turns the renders into the loading screen's pictures and their positions.
python compose.py <folder written by bake-loading.mjs> [aircraft_id]   (run in the repository)
With an aircraft, only its parked pictures are written."""
import sys, os, json, math
import numpy as np
from PIL import Image, ImageFilter
ROOT = sys.argv[1]; ONLY = sys.argv[2] if len(sys.argv) > 2 else None; N = 10; W, H = 1920, 1080
SCENES = json.load(open('tools/bake-oden/scenes.json'))
AIRCRAFT = [e['aircraft_id'] for e in json.load(open('data/aircrafts/manifest.json'))['aircrafts']]
pc = lambda v, of=1: f'{v / of * 100:.3f}%'
def calm(im):
    """A little less colour and contrast, to sit quietly in the light."""
    q = np.asarray(im, np.float32).copy(); c = q[..., :3] / 255; l = c.mean(2, keepdims=True)
    c = (l + (c - l) * .84) * .93 + .012; q[..., :3] = np.clip(c, 0, 1) * 255; return Image.fromarray(np.uint8(q))
def window(s):
    x0, x1, y0, y1 = s['window']; return round(x0 * W), round((1 - y1) * H), round(x1 * W), round((1 - y0) * H)
def parked(scene, s, name):
    """The aircraft and its shadow; transparent where the kettle stands in front."""
    load = lambda n: Image.open(f'{ROOT}/{scene}/out/{n}.png').convert('RGBA')
    q = np.asarray(calm(load(name))).copy(); al = q[..., 3] / 255.
    for k in ('k0', f'k{N}'): al *= 1 - np.asarray(load(k))[..., 3] / 255.
    x0, y0, x1, y1 = box = window(s); yy, xx = np.mgrid[0:H, 0:W]
    edge = np.minimum(y1 - yy, yy - y0) / 30.                       # no hard end to a long shadow
    if x0 > 0: edge = np.minimum(edge, (xx - x0) / 30.)
    if x1 < W: edge = np.minimum(edge, (x1 - xx) / 30.)
    q[..., 3] = al * np.clip(edge, 0, 1) * 255
    Image.fromarray(q).crop(box).save(f'assets/loading/{scene}-{name}.webp', quality=80, method=6, alpha_quality=80)
for scene, s in SCENES.items():
    for name in [ONLY] if ONLY else AIRCRAFT: parked(scene, s, name)
if ONLY: sys.exit()
def scenery(scene, s):
    """Backdrop with the empty kettle, and ten layers that each add a skewer."""
    load = lambda n: Image.open(f'{ROOT}/{scene}/out/{n}.png').convert('RGBA')
    bg = Image.open(f'{ROOT}/{scene}/bg.png').convert('RGB')
    # Distant things out of focus, the ground around the kettle sharp.
    y = np.linspace(0, 1, H)[:, None]; soft = np.clip((.40 - y) / .24, 0, 1)
    mask = Image.fromarray(np.uint8(np.repeat(soft, W, 1) * 255))
    bg = Image.composite(bg.filter(ImageFilter.GaussianBlur(3.2)), bg, mask)
    a = np.asarray(bg, np.float32) / 255; gx, gy, power = s['glow']
    xx, yy = np.meshgrid(np.arange(W), np.arange(H)); d = np.hypot(xx - gx, (yy - gy) * 1.25) / 1000
    glow = np.exp(-(d / .30) ** 1.1)[..., None] * np.array(s['warm']) * power
    a = 1 - (1 - a) ** s['gain'] * (1 - glow); a = a + .10 * (a - a.mean(2, keepdims=True))
    bg = Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).convert('RGBA'); bg.alpha_composite(load('shadow'))
    base = calm(load('k0'))
    cx = .5 + s['kettle'][0] / (s['kettle'][1] * .97 + .13) / (2 * math.tan(math.radians(23)) * 16 / 9)
    def frame(k):                                                    # same part as MOUTH in render.py
        f = bg.copy(); r = np.asarray(base).copy()
        if k:
            q = np.asarray(calm(load(f'k{k}'))); x0, x1 = int((cx - .125) * W) + 2, int((cx + .135) * W) - 2
            y0, y1 = int((1 - .68) * H) + 2, int((1 - .22) * H) - 2; r[y0:y1, x0:x1] = q[y0:y1, x0:x1]
        f.alpha_composite(Image.fromarray(r)); return f
    frames = [frame(k) for k in range(N + 1)]
    frames[0].convert('RGB').save(f'assets/loading/{scene}.webp', quality=70, method=6)
    px = [np.asarray(f.convert('RGB'), np.int16) for f in frames]; cuts = []
    for k in range(1, N + 1):
        diff = np.uint8((np.abs(px[k] - px[k - 1]).max(2) > 9) * 255)
        cuts.append(Image.fromarray(diff).filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(7)).filter(ImageFilter.GaussianBlur(1.2)))
    boxes = [m.point(lambda v: 255 if v > 24 else 0).getbbox() for m in cuts]
    x0, y0, x1, y1 = pot = [f(b[i] for b in boxes) for i, f in enumerate((min, min, max, max))]
    sheet = Image.new('RGBA', (N * (x1 - x0), y1 - y0))
    for k in range(N):
        f = frames[k + 1].copy(); f.putalpha(cuts[k]); sheet.paste(f.crop(pot), (k * (x1 - x0), 0))
    sheet.save(f'assets/loading/{scene}-oden.webp', quality=80, method=6, alpha_quality=85)
    wx0, wy0, wx1, wy1 = window(s); print(scene, 'pot', pot)
    return (f'.scene-{scene}{{--side:{s["side"]};--pot:{pc(cx)}}}\n'
            f'.scene-{scene} .load-plane{{left:{pc(wx0, W)};top:{pc(wy0, H)};width:{pc(wx1 - wx0, W)};height:{pc(wy1 - wy0, H)}}}\n'
            f'.scene-{scene} .oden-pot i{{left:{pc(x0, W)};top:{pc(y0, H)};width:{pc(x1 - x0, W)};height:{pc(y1 - y0, H)};'
            f'background-image:url(../assets/loading/{scene}-oden.webp)}}\n')
with open('src/loading-oden.css', 'w') as f:
    f.write('/* Written by tools/bake-oden/compose.py: where things sit in each scene. */\n')
    for scene, s in SCENES.items(): f.write(scenery(scene, s))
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
