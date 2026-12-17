import os

os.environ["OPENBLAS_NUM_THREADS"] = "1"
import numpy as np, math, json, soundfile as sf
from scipy import signal
from scipy.ndimage import gaussian_filter1d
import pyloudnorm as pyln
from timeline import *
from math import pi

S = 24000
rng = np.random.default_rng(13270)
tlen = int(S * T)
timeline = np.arange(tlen, dtype=np.float32) / S
blank = lambda: np.zeros((tlen, 2), np.float32)
music = blank()
fx = blank()
voc = blank()
air = blank()
tick = 16 / 30
meter = pyln.Meter(S)


def filt(arr, freq, how="lowpass", order=2):
    return signal.sosfilt(
        signal.butter(order, freq, btype=how, fs=S, output="sos"), arr, axis=0
    )


def level(a, lufs):
    cur = meter.integrated_loudness(a)
    return a * 10 ** ((lufs - cur) / 20)


def sig(T):
    return np.arange(round(S * T)) / S


def hz(n):
    return 440 * 2 ** ((n - 69) / 12)


def norm(a):
    return a / np.std(a)


def add(layer, s, a, vol=1, pan=0):
    i = int(s * S)
    j = min(tlen, i + len(a))
    if j <= i:
        return
    if a.ndim == 1:
        a = a[:, None]
    layer[i:j, :] += a[: j - i] * np.array([1 - pan, 1 + pan]) ** 0.5 * vol


def env(t, attack, release, tail=0):
    return (
        np.minimum(1, t / attack) ** 1.4
        * np.exp(-t / release)
        * np.minimum(1, (t[-1] - t) / (0.06 + tail)).clip(0)
    )


def beat(n):
    return n * tick


def chime(st, n, vol=0.13, pan=0, d=1.15, kind=0, echo=False):
    t = sig(d)
    f = hz(n)
    p = 2 * pi * f * t
    a = (
        np.sin(p + 0.001 * t + 0.7 * np.exp(-t * 31) * np.sin(p * 2))
        + 0.21 * np.sin(2.004 * p) * np.exp(-9 * t)
        + 0.10 * np.sin(3.02 * p) * np.exp(-12 * t)
        + 0.115 * np.sin(p * 1.003 + 0.14)
    )
    if kind:
        a = (
            np.sin(p + 0.1 * np.sin(p * 3) * np.exp(-14 * t))
            + 0.25 * np.sin(p * 1.997) * np.exp(-10 * t)
            + 0.12 * np.sin(4.98 * p + 0.12) * np.exp(-12 * t)
        )
    a *= env(t, 0.008, d * 0.224)
    add(air, st, a, vol, pan)
    if echo:
        add(air, st + beat(0.75), a, vol * 0.29, -pan)
        add(air, st + beat(1.5), a, vol * 0.14, pan)


def pad(n, st, d, vol, j):
    t = sig(d + 0.85)
    p = pi * 2 * t * hz(n)
    a = 0
    for k in [-1, 0, 1]:
        x = (
            p * (1 + 0.0026 * k)
            + 0.006 * np.sin(t * 2 * pi * (3 + 0.12 * k))
            + rng.random()
        )
        a = (
            a
            + np.sin(x)
            + 0.22 * np.sin(2 * x)
            + 0.09 * np.sin(3 * x)
            + 0.043 * np.sin(4 * x)
        )
    a = (
        a
        * 0.48
        * env(t, 0.36, 4.7, 0.79)
        * (0.86 + 0.14 * np.sin(pi * (t / tick - 0.29)))
    )
    add(music, st, a, vol, j)


def kick(st, vol):
    t = sig(0.5)
    phi = 2 * pi * (46 * t + 3.55 * (1 - np.exp(-33 * t)))
    a = np.sin(phi) * np.exp(-10 * t) + 0.09 * rng.normal(size=len(t)) * np.exp(
        -250 * t
    )
    add(music, st, a * env(t, 0.002, 1.4), vol)


def hat(st, vol, pan, op=0.05):
    t = sig(op * 5)
    a = filt(rng.normal(size=len(t)), 6700, "highpass")
    add(music, st, a * env(t, 0.002, op), vol, pan)


def clap(st, vol):
    t = sig(0.22)
    a = norm(filt(rng.normal(size=len(t)), [1100, 6000], "bandpass"))
    a = (
        0.5 * a * np.exp(-t * 16)
        + 0.41 * np.sin(2 * pi * t * 188) * np.exp(-t * 38)
        + 0.32 * np.sin(2 * pi * t * 373) * np.exp(-t * 65)
    )
    a *= np.minimum(1, t / 0.003)
    add(music, st, a * env(t, 0.002, 0.3), vol)


def bass(st, n, vol, d=0.79):
    t = sig(d)
    p = 2 * pi * hz(n) * t
    a = np.tanh(
        1.37
        * (
            np.sin(p)
            + 0.35 * np.sin(2 * p + 0.11)
            + 0.16 * np.sin(p * 3) * np.exp(-7 * t)
        )
    )
    add(music, st, a * env(t, 0.028, d * 0.48), vol)


def sweep(st, d=0.81, vol=0.10, dir=1):
    t = sig(d)
    x = t / d
    a = norm(filt(rng.normal(size=len(t)), [440, 1750], "bandpass"))
    b = norm(filt(rng.normal(size=len(t)), [1800, 5100], "bandpass"))
    a = (
        a * 0.52 + b * 0.24 * x**2 + np.sin(2 * pi * (110 * t + 142 * t * t)) * 0.20
    ) * np.sin(pi * x**1.45) ** 3
    b = np.column_stack(
        (a * (0.5 + 0.5 * dir - x * dir), a * (0.5 - 0.5 * dir + x * dir))
    )
    add(fx, st - d * 0.68, b, vol)


def click(st, pitch=1, vol=0.084):
    t = sig(0.08)
    a = (
        np.sin(2 * pi * 765 * pitch * t)
        + 0.6 * np.sin(2 * pi * 1240 * pitch * t)
        + 0.5 * np.sin(2 * pi * 2670 * pitch * t)
        + rng.normal(size=len(t)) * 0.46
    )
    a *= env(t, 0.0007, 0.008)
    add(fx, st, a, vol, 0.12)
    add(fx, st + 0.051, a, vol * 0.51, -0.13)


def lowhit(st, vol):
    t = sig(1.3)
    a = np.sin(2 * pi * (55 * t + 4.4 * (1 - np.exp(-20 * t)))) * env(t, 0.007, 0.28)
    add(fx, st, a, vol)


def notes(st, mel, vol=0.07):
    for j, n in enumerate(mel):
        chime(st + 0.12 * j, n, vol, (j - 1) * 0.2, 1.25, 1)


# F sharp minor, Dmaj9, Aadd9, E6
chords = [
    (30, [49, 56, 57, 64, 68]),
    (26, [50, 57, 61, 64, 69]),
    (33, [49, 52, 59, 64, 69]),
    (28, [52, 56, 61, 64, 71]),
]
for bar in range(49):
    s = 4 * bar
    if s >= 187:
        break
    root, ns = chords[(bar // 2) % 4]
    if bar % 2 == 0:
        for j, n in enumerate(ns):
            pad(
                n,
                beat(s) + 0.021 * j,
                beat(8),
                [0.112, 0.076, 0.046, 0.052, 0.036][j],
                [-0.3, 0.26, -0.53, 0.56, 0.35][j],
            )
    if bar < 2:
        continue
    energy = 0.74 if bar < 4 or 17 <= bar < 21 or 34 <= bar < 38 else 1
    for j in range(8):
        u = beat(s + j * 0.5) + 0.018 * (j % 2)
        note = ns[[1, 2, 3, 2, 4, 2, 3, 1][j]]
        if j == 6 and bar % 2 == 1:
            note = ns[1] + 12
        if bar < 4 and j % 2:
            continue
        if j in (1, 4) and bar % 4 in [2, 3]:
            continue
        chime(
            u,
            note,
            [0.104, 0.031, 0.082, 0.067, 0.060, 0.062, 0.084, 0.047][j] * energy,
            (-1) ** j * (0.12 + 0.05 * j),
            d=0.76,
            echo=True,
        )
    if bar < 3:
        continue
    for off in [0, 1.72, 2.5, 3.73]:
        if off > 3 and bar % 2 == 0:
            continue
        bass(
            beat(s + off) + 0.01,
            root if off < 2 or bar % 2 == 1 else root + 12,
            0.3 if off == 0 else 0.17,
            0.95 if off == 0 else 0.55,
        )
    if bar in [17, 18, 34, 35, 36, 46]:
        continue
    for off in [0, 2.5] if bar % 2 == 0 else [0, 1.75, 2.5]:
        kick(beat(s + off), 0.52 * energy if off == 0 else 0.385 * energy)
    for off in [0.5, 1.5, 2.5, 3.5]:
        hat(
            beat(s + off),
            (0.032 if off == 0.5 else 0.024) * energy,
            0.24 if off > 2 else -0.33,
            0.035 if off < 3 else 0.061,
        )
    for off in [1, 3]:
        clap(beat(s + off) + 0.018, 0.091 * energy)
# end on the tonic
for j, n in enumerate((45, 52, 56, 61, 64, 69)):
    pad(n, 99.8 + 0.058 * j, 4.8, 0.12 if j < 4 else 0.065, (-1) ** j * 0.36)
chime(0.08, 69, 0.29, -0.24, 2.7, 1, True)
chime(0.31, 76, 0.17, 0.36, 2, 1, True)
lowhit(0.18, 0.33)
chime(2, 73, 0.18, 0.38, 2, 1, True)
chime(3.46, 68, 0.16, -0.3, 2, 1, True)
for k, p in parts.items():
    s = p["start"] / 30
    a, sr = sf.read("voice/" + k + ".wav")
    a = filt(a, 74, "highpass")
    a = a + 0.10 * filt(a, 3600, "highpass")
    rms = np.sqrt(
        np.maximum(0, signal.fftconvolve(a * a, np.ones(1800) / 1800, "same"))
    )
    a = a * np.minimum(1.45, (0.069 / (rms + 0.00001)) ** 0.32)
    a = level(a, -19.4)
    add(voc, s + p["pre"], a)
    if k not in ["question", "identity", "curve", "review", "export", "choice", "save"]:
        sweep(s + 0.02, 0.63, 0.058, 1 if int(s) % 2 else -1)
    if k in ["intro", "proof", "curve", "outro", "ray"]:
        lowhit(s, 0.26)
    starts = dict(
        intro=[6.57],
        choice=[4.35],
        identity=[0.68, 1.63, 2.73],
        scale=[3.83],
        curve=[0.96, 2.08],
        target=[1.78],
        float=[2.86, 3.65],
        buy=[1.76, 5.12, 6.7],
        save=[0.89, 2.98, 4.44],
        ray=[5.34, 7.63],
        export=[1.53],
    )
    for x in starts.get(k, []):
        click(s + x)
    if k == "identity":
        for j in range(9):
            click(
                s + 0.81 + j * 0.117 + (j > 4) * 0.32, 0.59 + rng.random() * 0.2, 0.04
            )
    if k in ["curve", "target", "float"]:
        a, b = {"curve": (2.13, 3.33), "target": (1.8, 3.95), "float": (3.7, 5.04)}[k]
        for j in range(10):
            click(s + a + (b - a) * j / 10, 0.68 + 0.048 * j, 0.019)
    if k == "buy":
        notes(s + 2.33, [63, 57], 0.058)
    if k == "save":
        notes(s + 1.02, [73, 76], 0.07)
    if k == "export":
        notes(s + 1.66, [64, 68, 71], 0.081)
    if k == "outro":
        for j, n in enumerate([61, 68, 71, 73, 76, 81]):
            chime(
                s + [0, 0.33, 1.08, 2.32, 3.08, 3.34][j],
                n,
                0.168 if j < 5 else 0.125,
                (-1) ** j * 0.33,
                2.2,
                1,
                True,
            )
# A short, dark stereo room for the instruments. Dry narration remains centred.
wet = blank()
for j in range(2):
    t = sig(1.2)
    ir = (
        filt(rng.normal(size=len(t)), 3900)
        * np.exp(-t * 5.8)
        * np.minimum(1, t / 0.023)
    )
    ir[:370] = 0
    ir = ir / np.linalg.norm(ir)
    wet[:, j] = signal.fftconvolve(
        0.22 * air[:, j] + fx[:, j] * 0.07 + music[:, j] * 0.031, ir
    )[:tlen]
mus = level(music + air + wet, -27.2)
duck = signal.fftconvolve(
    (abs(voc[:, 0]) > 0.008).astype(float),
    np.ones(round(0.24 * S)) / int(0.24 * S),
    mode="same",
)
duck = np.clip(duck * 2.9, 0, 1)
mus *= 1.17 - 0.24 * duck[:, None]
x = level(fx, -29.0)
print(
    "vox",
    meter.integrated_loudness(voc),
    "music",
    meter.integrated_loudness(mus),
    "fx",
    meter.integrated_loudness(x),
    flush=True,
)
a = level(voc + mus + x, -15.6)
a = 0.89 * np.tanh(a / 0.89)
a *= (np.minimum(1, timeline / 0.032) * np.minimum(1, (T - timeline) / 1.64))[:, None]
print(
    "loudness",
    meter.integrated_loudness(a),
    "dB peak",
    20 * np.log10(abs(a).max()),
    flush=True,
)
sf.write("mix.wav", a, S, subtype="PCM_24")
sf.write("original-score.wav", mus, S, subtype="PCM_24")
