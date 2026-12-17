from film import *

folder = Path("../../docs/demo")
for k, t, title in [
    ("proof", 8.5, "supply"),
    ("split", 6.3, "allocation"),
    ("review", 5.18, "meteora"),
    ("curve", 3.58, "curve"),
    ("ray", 6.35, "raydium"),
    ("target", 5.9, "migration"),
]:
    sceneAt(k, t * FPS)
    surface.makeImageSnapshot().save(str(folder / (title + ".jpg")), sk.kJPEG, 97)
