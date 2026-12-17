from say import *
from pathlib import Path
import json, sys

voice = 0.80 * k.voices["af_heart"] + 0.20 * k.voices["af_bella"]
Path("voice").mkdir(exist_ok=True)
for name, words in json.load(open("../../docs/demo/narration.json")):
    if len(sys.argv) > 1 and name not in sys.argv:
        continue
    path = Path("voice/" + name + ".wav")
    if path.exists() and len(sys.argv) == 1:
        continue
    text = words.replace("|", " ").replace("SOL", "sohl")
    ph = k.tokenizer.phonemize(text, "en-us")
    ph = ph.replace("mˈiːɾɪˌɔːɹə", "mˌiːtiˈɔːɹə").replace(
        "kˈʌstəmˌɔːɹə", "kˌʌstəmˈɔːɹə"
    )
    print(name, ph, flush=True)
    a, sr = k.create(
        ph,
        voice=voice,
        speed=1.04 if name not in ["question", "outro"] else 0.98,
        is_phonemes=True,
    )
    cut = np.flatnonzero(np.abs(a) > 0.006)
    a = a[max(0, cut[0] - 1300) : cut[-1] + 2700]
    a[-400:] *= np.linspace(1, 0, 400)
    a[:220] *= np.linspace(0, 1, 220)
    sf.write(str(path), a, sr, subtype="FLOAT")
    print(name, len(a) / sr, flush=True)
