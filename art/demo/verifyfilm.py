from pathlib import Path
import cv2, numpy as np, sys

cv2.setNumThreads(1)
file = sys.argv[1]
movie = cv2.VideoCapture(file, cv2.CAP_FFMPEG, [cv2.CAP_PROP_N_THREADS, 2])
assert movie.isOpened()
assert round(movie.get(cv2.CAP_PROP_FPS), 5) == 30
assert (movie.get(cv2.CAP_PROP_FRAME_WIDTH), movie.get(cv2.CAP_PROP_FRAME_HEIGHT)) in [
    (1920, 1080),
    (1280, 720),
]
count = 0
panels = []
while 1:
    ret = movie.grab()
    if not ret:
        break
    if count % 30 == 15:
        ret, frame = movie.retrieve()
        reduced = cv2.resize(frame, (360, 202), interpolation=cv2.INTER_AREA)
        assert reduced.std() > 8 or count >= 3150, count
        if count % 120 == 15:
            panels.append(reduced)
    count += 1
print("All frames decoded", count)
assert count == 3168
while len(panels) % 4:
    panels.append(np.zeros_like(panels[0]))
cv2.imwrite(
    "proof-" + Path(file).stem + ".jpg",
    np.concatenate(
        [np.concatenate(panels[i : i + 4], axis=1) for i in range(0, len(panels), 4)]
    ),
)
