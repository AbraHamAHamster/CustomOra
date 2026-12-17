import os

os.environ["OPENBLAS_NUM_THREADS"] = "1"
os.environ["OMP_NUM_THREADS"] = "1"
import skia as sk, numpy as np, math, sys, subprocess, json, random
from math import pi, cos, sin, exp
from pathlib import Path
from functools import lru_cache

W, H = 1920, 1080
A = np.empty((H, W, 4), dtype="uint8")
surface = sk.Surface(A, colorType=sk.ColorType.kBGRA_8888_ColorType)
c = surface.getCanvas()


def lim(x, m=0, n=1):
    return min(n, max(m, x))


def sm(a, b, t):
    x = lim((t - a) / (b - a))
    return x * x * (3 - 2 * x)


def out(a, b, t):
    x = lim((t - a) / (b - a))
    return 1 - (1 - x) ** 4


def ease(a, b, t):
    x = lim((t - a) / (b - a))
    return x * x * x * (10 - 15 * x + 6 * x * x)


def lerp(x, y, z):
    return x + (y - x) * z


def between(a, b, q):
    return [lerp(x, y, q) for x, y in zip(a, b)]


def key(t, frames):
    if t <= frames[0][0]:
        return frames[0][1:]
    for (a, *x), (b, *y) in zip(frames, frames[1:]):
        if t < b:
            return between(x, y, ease(a, b, t))
    return frames[-1][1:]


R = sk.Rect.MakeXYWH
white = "f9f7f6"
ink = "0c0b0e"
orange = "ff8b46"
pale = "ffc389"
ice = "b0a2ff"
muted = "bdb8c2"
slate = "151417"
gray = "39353a"


def color(v, a=1):
    return (round(lim(a) * 255) << 24) + int(v, 16)


def paint(v, a=1, sw=0):
    p = sk.Paint(AntiAlias=True, Color=color(v, a))
    if sw > 0:
        p.setStyle(sk.Paint.kStroke_Style)
        p.setStrokeWidth(sw)
        p.setStrokeCap(sk.Paint.kRound_Cap)
        p.setStrokeJoin(sk.Paint.kRound_Join)
    return p


def rect(x, y, w, h, r=0, v=white, a=1, sw=0):
    if a > 0 and w * h > 0:
        c.drawRoundRect(R(x, y, w, h), r, r, paint(v, a, sw))


def line(x, y, x2, y2, v=white, a=1, sw=1):
    if a > 0:
        c.drawLine(x, y, x2, y2, paint(v, a, sw))


def dot(x, y, r, v=white, a=1, sw=0):
    if a > 0 and r > 0:
        c.drawCircle(x, y, r, paint(v, a, sw))


def glow(x, y, r, v=orange, a=0.55, s=1):
    if a <= 0 or r <= 0:
        return
    c.save()
    c.translate(x, y)
    c.scale(1, s)
    p = sk.Paint(
        Shader=sk.GradientShader.MakeRadial(
            (0.0, 0.0),
            r,
            [color(v, a), color(v, a * 0.38), color(v, a * 0.10), color(v, 0)],
            [0, 0.25, 0.62, 1],
        )
    )
    c.drawRect(R(-r, -r, 2 * r, 2 * r), p)
    c.restore()


def grad(x, y, w, h, v, v2, a, a2):
    p = sk.Paint(
        Shader=sk.GradientShader.MakeLinear(
            [(x, y), (x, y + h)], [color(v, a), color(v2, a2)]
        )
    )
    c.drawRect(R(x, y, w, h), p)


def clip(x, y, w, h, r):
    c.save()
    c.clipRRect(sk.RRect.MakeRectXY(R(x, y, w, h), r, r), doAntiAlias=True)


@lru_cache(None)
def face(family, w):
    return sk.Typeface.MakeFromFile(family + str(w) + ".ttf")


@lru_cache(1450)
def font(z, b=560, f="space-grotesk"):
    ft = sk.Font(face(f, b), z)
    ft.setSubpixel(True)
    ft.setEdging(sk.Font.Edging.kAntiAlias)
    ft.setHinting(sk.FontHinting.kNone)
    return ft


def txt(
    s,
    x,
    y,
    z=32,
    v=white,
    b=560,
    a=1,
    align=0,
    f="space-grotesk",
    maxw=0,
    tracking=None,
):
    if a <= 0 or not s:
        return 0
    ft = font(z, b, f)
    if tracking == None:
        tracking = -0.043 * z if f == "space-grotesk" and z > 44 else -0.018 * z
    widths = ft.getWidths(ft.textToGlyphs(s))
    tw = sum(widths) + tracking * (len(widths) - 1)
    if maxw and tw > maxw:
        return txt(
            s,
            x,
            y,
            round(z * maxw / tw, 2) - 0.1,
            v,
            b,
            a,
            align,
            f,
            0,
            tracking * maxw / tw,
        )
    x -= align * tw
    p = paint(v, a)
    pos = []
    for w in widths:
        pos.append(sk.Point(x, y))
        x += w + tracking
    c.drawTextBlob(sk.TextBlob.MakeFromPosText(s, pos, ft), 0, 0, p)
    return tw


def body(s, x, y, z=31, v=muted, b=450, a=1, align=0, m=0):
    return txt(s, x, y, z, v, b, a, align, "inter", m)


def label(s, x, y, v=orange, a=1, align=0, z=22):
    return txt(s.upper(), x, y, z, v, 650, a, align, "inter", tracking=2.8)


def title(s, x, y, t, delay=0.0, z=76, v=white, align=0, maxw=0):
    t = out(delay, delay + 0.62, t)
    txt(s, x, y + (1 - t) * 35, z, v, 650, t, align, maxw=maxw)


@lru_cache(12)
def img(path):
    im = sk.Image.MakeFromEncoded(sk.Data.MakeFromFileName(path))
    if im is None:
        raise ValueError(path)
    return im.makeRasterImage()


linear = sk.SamplingOptions(sk.FilterMode.kLinear)


def pic(path, x, y, w, h=None, a=1, src=None, r=0):
    if a <= 0:
        return
    im = img(path) if isinstance(path, str) else path
    if src is None:
        src = [0, 0, im.width(), im.height()]
    if h == None:
        h = w * src[3] / src[2]
    if r:
        clip(x, y, w, h, r)
    p = sk.Paint(AntiAlias=True)
    p.setAlphaf(lim(a))
    c.drawImageRect(im, R(*src), R(x, y, w, h), linear, p)
    if r:
        c.restore()


def asset(key):
    return "shots/" + key + ".png"


def crop(k, source, dest, r=0, a=1, border=True):
    x, y, w, h = dest
    pic(asset(k), x, y, w, h, a, [n * 2 for n in source], r)
    if border and r:
        rect(x, y, w, h, r, "60524c", 0.58 * a, 1.7)
    return lambda u, v: (
        x + (u - source[0]) * w / source[2],
        y + (v - source[1]) * h / source[3],
    )


def middle(k, source, x, y, w, r=30, a=1, border=True):
    h = w * source[3] / source[2]
    return crop(k, source, (x - w / 2, y - h / 2, w, h), r, a, border)


def camera(k, cx, cy, w, a=1):
    h = w * H / W
    cx = lim(cx, w / 2, 1280 - w / 2)
    cy = lim(cy, h / 2, 1580 - h / 2)
    return crop(k, [cx - w / 2, cy - h / 2, w, h], (0, 0, W, H), a=a)


def scene(**kwa):
    c.clear(color(ink))


def addbrand(x=82, y=62, sz=48, a=1):
    pic("mark.png", x, y - sz / 2, sz, sz, a)
    txt("Customora", x + sz * 1.3, y + sz * 0.29, sz * 0.82, white, 650, a)


def bug(t, right="Simulation only", align=1):
    w = 244 if len(right) < 17 else 320
    x = W - w - 78
    rect(x, 37, w, 55, 27.5, "221913", 0.94)
    rect(x, 37, w, 55, 27.5, "7d492d", 0.67, 1.5)
    dot(x + 31, 64, 6, orange)
    glow(x + 31, 64, 23, orange, 0.3 + 0.09 * sin(2 * t))
    body(right, x + 51, 72, 23, "ffb785", 560)


def progress(p):
    for start, stop in zip(
        (0, 0.1717, 0.3535, 0.5556, 0.7525, 0.9445),
        (0.1717, 0.3535, 0.5556, 0.7525, 0.9445, 1),
    ):
        x = 82 + start * 1756
        w = (stop - start) * 1756 - 10
        rect(x, 1017, w, 4, 2, "3a3334", 0.85)
        rect(x, 1017, w * lim((p - start) / (stop - start)), 4, 2, orange, 0.95)


def pulse(x, y, d, v=orange, a=1):
    if d < 0 or d > 0.55:
        return
    q = d / 0.55
    dot(x, y, 12 + 42 * sm(0, 1, q), v, (1 - q) * 0.95 * a, 3)
    glow(x, y, 62, v, (1 - q) * 0.6 * a)


def cur(x, y, t=3, a=1, sz=1):
    if a <= 0:
        return
    pulse(x, y, t, orange, a)
    c.save()
    c.translate(x, y)
    q = sz * (1 - 0.23 * max(0, 1 - abs(t - 0.025) * 6))
    c.scale(q, q)
    path = sk.Path()
    path.moveTo(-1, -3)
    for u, v in [(3, 40), (13.5, 29.4), (23, 47), (31, 43), (21.5, 25.4), (37, 24)]:
        path.lineTo(u, v)
    path.close()
    c.drawPath(path, paint("0b0806", 0.88 * a, 6))
    c.drawPath(path, paint("fff6eb", a))
    c.restore()


def focus(x, y, w, h, t, r=15, v=orange, a=1):
    if t <= 0 or t > 3:
        return
    q = out(0, 0.26, t)
    u = sm(0, 0.22, t) * (1 - sm(2.25, 2.88, t))
    b = (1 - q) * 13
    rect(x - b, y - b, w + 2 * b, h + 2 * b, r, v, 0.088 * a * u)
    rect(x - b, y - b, w + 2 * b, h + 2 * b, r, v, 0.92 * a * u, 2.4)


def plate(kind="warm"):
    c.clear(color("0c0b0d"))
    warm = kind != "blue"
    tone = "ff6720" if warm else "7251ff"
    glow(1460, 420, 910, tone, 0.16, 1.1)
    glow(202, 1090, 740, "e55011" if warm else "3853ff", 0.095, 0.91)
    if kind == "hero":
        glow(1378, 520, 680, "ff580d", 0.44, 1)
        glow(1422, 538, 936, "ff4812", 0.16, 0.55)
    rnd = random.Random(342)
    for i in range(1800):
        x, y = rnd.randrange(1920), rnd.randrange(1080)
        d = exp(-(((0.38 * x + y - 1100) / 220) ** 2))
        dot(
            x,
            y,
            rnd.uniform(0.25, 1.7),
            "ffb579" if warm else "9a9feb",
            (0.07 + rnd.random() * 0.44)
            * (0.24 + d * 0.76)
            * (1 if kind == "hero" else 0.38),
        )
    for i in range(55):
        q = i / 55
        p = sk.Path()
        p.moveTo(-1, 701 + 370 * q)
        p.cubicTo(400, 440 + 680 * q, 900, 1470 - 410 * q, 1460, 849 + 150 * q)
        p.cubicTo(1640, 650 + 490 * q, 1720, 400 + 520 * q, 1930, 565 + 390 * q)
        c.drawPath(
            p, paint(tone, (0.14 - 0.08 * q) * (0.58 if kind == "hero" else 0.58), 1.2)
        )
    return surface.makeImageSnapshot()


backs = {i: plate(i) for i in ["hero", "warm", "blue"]}


def background(t, k="warm"):
    c.drawImage(backs[k], 0, 0)
    for i in range(50):
        x = (i * 313 + t * (8 + i % 4 * 4)) % 1970 - 25
        y = (1091 + sin(i * 4.8) * 120 - x * 0.29 - t * (3 + i % 3 * 3)) % 1120 - 20
        dot(
            x,
            y,
            1.05 + (i % 4) * 0.38,
            "ff9954" if k != "blue" else ice,
            0.2 + 0.18 * cos(t * 2 + i),
        )


def orbit(t, x, y, front=False, a=1):
    c.save()
    c.translate(x, y)
    c.rotate(-21 + sin(t * 0.85) * 3)
    for i, (rx, ry) in enumerate(
        [
            (599, 245),
            (612, 253),
            (634, 278),
            (561, 221),
            (686, 316),
            (662, 309),
            (498, 210),
        ]
    ):
        p = paint(
            ["ff9145", "ffc387", "ff5b16", "ff7c28", "fb985b", "ff9444", "fd9e61"][i],
            [0.64, 0.34, 0.32, 0.32, 0.22, 0.43, 0.25][i] * a,
            [2.3, 1.3, 1, 1, 1.2, 1.3, 1][i],
        )
        if i in [5, 6]:
            p.setPathEffect(sk.DashPathEffect.Make([2, 7], 0))
        c.drawArc(R(-rx, -ry, rx * 2, ry * 2), 0, 180 if front else -180, False, p)
    for i in range(5):
        ang = i * 1.257 + t * (0.47 if i % 2 else 0.69)
        if (sin(ang) > 0) != front:
            continue
        u = cos(ang) * (599 if i % 2 else 634)
        v = sin(ang) * (245 if i % 2 else 278)
        glow(u, v, 49, "ff6314", a)
        glow(u, v, 17, "ffb677", a)
        dot(u, v, 3.6, "fff9e4", a)
        for n in range(55):
            ang -= 0.003
            u = cos(ang) * (599 if i % 2 else 634)
            v = sin(ang) * (245 if i % 2 else 278)
            dot(u, v, 1.7, "ffdaa3", a * (1 - n / 55))
    c.restore()


def token(t, x, y, w, index=-1, a=1):
    c.save()
    c.translate(x, y + 8 * sin(t * 1.8))
    c.rotate(1.8 * sin(t * 1.22))
    glow(0, 0, w * 0.58, "ff5e12", 0.42 * a)
    if index >= 0 and index < 64:
        path = f"anim/{index:03d}.png"
        if not Path(path).exists():
            path = "../token.png"
        pic(path, -w / 2, -w / 2, w, w, a)
        if index > 55:
            pic("../token.png", -w / 2, -w / 2, w, w, sm(55, 64, index) * a)
    else:
        pic("../token.png", -w / 2, -w / 2, w, w, a)
    c.restore()
