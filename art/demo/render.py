from film import *
import time, cv2

cv2.setNumThreads(1)
Path("chapters").mkdir(exist_ok=True)
Path("frames").mkdir(exist_ok=True)
if "poster" in sys.argv:
    opening(1.56, 5, True)
    surface.makeImageSnapshot().save("poster.jpg", sk.kJPEG, 97)
    sys.exit(0)
jobs = sys.argv[1:] or keys
jobs = [k for k in jobs if k in keys]
for k in jobs:
    n = keys.index(k)
    count = parts[k]["frames"]
    if k == "question":
        if not Path("anim/063.png").exists():
            raise ValueError("wait for token")
        if not Path("anim/filtered").exists():
            for a in list(Path("anim").glob("*.png")):
                im = cv2.imread(str(a), -1)
                filtered = cv2.bilateralFilter(im[:, :, :3], 5, 94, 2)
                im[:, :, :3] = cv2.addWeighted(filtered, 0.85, im[:, :, :3], 0.15, 0)
                cv2.imwrite(str(a), im, [cv2.IMWRITE_PNG_COMPRESSION, 1])
            Path("anim/filtered").touch()
    if n:
        prev = keys[n - 1]
        sceneAt(prev, parts[prev]["frames"] - 1)
        pre = surface.makeImageSnapshot()
    print("Starting", k, count, flush=True)
    start = time.time()
    f = subprocess.Popen(
        [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "rawvideo",
            "-pix_fmt",
            "bgra",
            "-s",
            "1920x1080",
            "-r",
            "30",
            "-i",
            "-",
            "-vf",
            "scale=out_color_matrix=bt709,format=yuv420p",
            "-c:v",
            "libx264",
            "-threads",
            "2",
            "-preset",
            "veryfast",
            "-crf",
            "16",
            "-g",
            "60",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-video_track_timescale",
            "30000",
            "chapters/" + k + ".mp4",
        ],
        stdin=subprocess.PIPE,
    )
    for i in range(count):
        sceneAt(k, i)
        if n and i < 8:
            q = sm(-1, 7, i)
            pic(pre, -10 * q, -5.625 * q, 1920 + 20 * q, 1080 + 11.25 * q, 1 - q)
        if i in (int(count * 0.23), int(count * 0.8)):
            surface.makeImageSnapshot().resize(960, 540).save(
                "frames/" + k + str(i) + ".jpg", sk.kJPEG, 94
            )
        f.stdin.write(memoryview(A))
        if i % 100 == 99:
            print(k, i, round(time.time() - start, 1), flush=True)
    f.stdin.close()
    assert f.wait() == 0
    print(k, "finished", round(time.time() - start, 2), "sec", flush=True)
Path("concat.txt").write_text("".join("file 'chapters/%s.mp4'\n" % key for key in keys))
