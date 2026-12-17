from pathlib import Path
import re
import json, numpy as np, soundfile as sf

script = json.load(open("../../docs/demo/narration.json"))
FPS = 30
BEAT = 16
F = 0
parts = {}
subs = []


def ts(s):
    ms = int(round(s * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


for n, (key, tx) in enumerate(script):
    a, sr = sf.read("voice/" + key + ".wav")
    dur = len(a) / sr
    p = 0.37 if n else 0.5
    lenf = int(np.ceil((dur + p + 0.35) * FPS / BEAT)) * BEAT
    if key == "outro":
        lenf += BEAT * 3
    parts[key] = dict(start=F, dur=dur, frames=lenf, pre=p)
    if __name__ == "__main__":
        print(key, round(F / FPS, 2), round(lenf / FPS, 2), round(dur, 2))
    low = np.convolve(np.abs(a[::24]), np.ones(60) / 60, mode="same")
    cuts = [0]
    for x, val in enumerate(tx):
        if val != "|":
            continue
        approx = int((x + 1) / len(tx) * len(low))
        poss = np.arange(
            max(cuts[-1] + 680, approx - 615), min(len(low) - 625, approx + 615)
        )
        best = poss[np.argmin(low[poss] + 0.0007 * ((poss - approx) / 350) ** 2)]
        cuts.append(best)
    cuts.append(len(low) + 150)
    for j, text in enumerate(tx.split("|")):
        start = F / FPS + p + cuts[j] / 1000
        end = F / FPS + p + cuts[j + 1] / 1000 - 0.008
        subs.append(f"{len(subs) + 1}\n{ts(start)} --> {ts(end)}\n{text}\n")
        if __name__ == "__main__":
            print("  ", round(start - F / FPS, 2), text)
    F += lenf
T = F / FPS
if __name__ == "__main__":
    print(F, T)
    Path("Customora.srt").write_text("\n".join(subs))
    Path("timeline.json").write_text(json.dumps(parts, indent=1))

if __name__ == "__main__":
    caps = Path("Customora.srt").read_text()
    Path("../../docs/demo/Customora.srt").write_text(caps)
    Path("../../public/demo/captions.vtt").write_text(
        "WEBVTT\n\n" + re.sub(r"(\d{2}:\d{2}:\d{2}),", r"\1.", caps)
    )
