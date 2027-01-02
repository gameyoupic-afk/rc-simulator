"""Makes assets/loading/scene.webp from the loading picture the club drew.
The title, status line and progress bar drawn into it are taken out, because the
page shows the real ones; then the colours are calmed a little.
  pip install opencv-contrib-python-headless pillow
  python tools/loading-picture.py <picture, 2866x1408>"""
import sys, cv2, numpy as np
from PIL import Image
im = cv2.imread(sys.argv[1])[:, :, :3]; H, W = im.shape[:2]; assert (W, H) == (2866, 1408)
def strokes(x0, y0, x1, y1, test, grow, radius=5):
    c = im[y0:y1, x0:x1]; m = np.uint8(test(c.astype(int))) * 255
    m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (grow, grow))); im[y0:y1, x0:x1] = cv2.inpaint(c, m, radius, cv2.INPAINT_NS)
white = lambda t: lambda c: c.min(2) > t
strokes(175, 355, 462, 425, white(175), 13)
strokes(165, 445, 565, 492, white(150), 11)
# Sky behind the title: a smooth surface through the clear sky around it.
yy, xx = np.mgrid[0:H, 0:W]; u, v = (xx - 530) / 500., (yy - 300) / 200.
near = (xx > 20) & (xx < 1130) & (yy > 130) & (yy < 400); clear = near & ((xx < 125) | (xx > 960) | (yy < 205)) & ~((xx > 500) & (xx < 770) & (yy < 240)) & (im.min(2) > 120)
basis = lambda m: np.stack([u[m] ** i * v[m] ** j for i in range(5) for j in range(4) if i + j < 5], 1)
area = (xx > 90) & (xx < 980) & (yy > 218) & (yy < 440); sky = im.astype(np.float32).copy()
for c in range(3):
    k = np.linalg.lstsq(basis(clear), im[..., c][clear].astype(float), rcond=None)[0]; sky[..., c][area] = basis(area) @ k
sky[area] += np.random.default_rng(1).normal(0, 1.0, (int(area.sum()), 1))
step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
g = im.min(2).astype(np.float32); squares = np.zeros((H, W), np.float32); squares[344:428, 460:874] = 1
ridge = np.interp(xx[0], [780, 830, 874, 880], [427, 422, 414, 413]); hidden = (yy > ridge) & (yy < 428) & (xx > 780) & (xx < 874)
squares[hidden] = 0
crest = np.interp(xx[0], [90, 110, 140, 185, 215, 325, 390, 440, 480, 980], [372, 370, 367, 378, 382, 388, 405, 418, 426, 426])
issky = np.maximum(step(100, 145, g), (yy < crest - 8)) * (yy < crest + 14); issky = np.maximum(issky, squares)
k = issky * step(90, 150, xx) * (1 - step(900, 975, xx)) * step(218, 238, yy); k = cv2.GaussianBlur(k.astype(np.float32), (0, 0), 1.2)[..., None]
h = np.zeros((H, W), np.float32); h[hidden] = 1; h = cv2.GaussianBlur(h, (0, 0), 1.2)[..., None]; hill = im.copy(); hill[413:428, 780:874] = im[430:445, 780:874]
im = im * (1 - h) + hill * h; im = (im * (1 - k) + sky * k).clip(0, 255).astype(np.uint8)
def clone(x0, y0, x1, y1, up):
    a, s = im[y0:y1, x0:x1].astype(np.float32), im[y0 - up:y1 - up, x0:x1].astype(np.float32); edge = np.median(im[y0 - 8:y0, x0:x1]) / np.median(s)
    d = np.minimum.reduce([xx[y0:y1, x0:x1] - x0, x1 - xx[y0:y1, x0:x1], yy[y0:y1, x0:x1] - y0]); k = step(0, 8, d)[..., None]
    im[y0:y1, x0:x1] = (a * (1 - k) + s * edge * k).clip(0, 255)
clone(155, 1290, 560, 1350, 76); clone(155, 1344, 826, 1408, 150)
row = cv2.GaussianBlur(np.median(im[1334:1344, 790:990], 0).astype(np.float32)[None], (9, 1), 0)[0]; k = (step(808, 818, xx) * (1 - step(958, 970, xx)) * step(1342, 1348, yy))[1340:1408, 790:990, None]
im[1340:1408, 790:990] = im[1340:1408, 790:990] * (1 - k) + row[None] * np.linspace(1, .8, 68)[:, None, None] * k
m = np.zeros((H, W), np.uint8)
for y0, y1 in ((1360, 1372), (1373, 1385), (1387, 1398)): m[y0:y1, 950:2682] = 255
m[1358:1400, 2640:2684] = 255; im = cv2.inpaint(im, m, 5, cv2.INPAINT_TELEA)
strokes(2565, 1275, 2692, 1345, lambda c: (c[..., 0] > 130) & (c[..., 0] - c[..., 2] > 30), 13)
a = im.astype(np.float32); a = cv2.resize(a, (2400, 1179), interpolation=cv2.INTER_AREA); l = a.mean(2, keepdims=True)
a = (l + (a - l) * .86) * .95
Image.fromarray(a.clip(0, 255).astype(np.uint8)[..., ::-1]).save('assets/loading/scene.webp', quality=78, method=6)
