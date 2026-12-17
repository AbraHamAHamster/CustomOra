from pathlib import Path
import subprocess as sp, time, json

parts = json.load(open("timeline.json"))
Path("stream").mkdir(exist_ok=True)
for name, info in parts.items():
    path = "stream/" + name + ".mp4"
    if Path(path).exists():
        continue
    sp.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-threads",
            "2",
            "-i",
            "chapters/" + name + ".mp4",
            "-map",
            "0:v",
            "-an",
            "-c:v",
            "libx264",
            "-threads",
            "2",
            "-pix_fmt",
            "yuv420p",
            "-preset",
            "fast",
            "-crf",
            "21",
            "-maxrate",
            "2900k",
            "-bufsize",
            "4900k",
            "-g",
            "60",
            "-video_track_timescale",
            "30000",
            "-movflags",
            "+faststart",
            path,
        ],
        check=True,
    )
    print("Compressed", name, Path(path).stat().st_size, flush=True)
Path("web.txt").write_text("".join("file 'stream/%s.mp4'\n" % key for key in parts))
names = [
    "Supply and valuation",
    "Meet Customora",
    "Meteora DBC",
    "Create Ember",
    "Change supply",
    "Compare valuations",
    "Allocation",
    "Bonding curve",
    "Migration threshold",
    "Low float",
    "Creator buy limits",
    "Review Meteora",
    "Compare platforms",
    "Raydium LaunchLab",
    "Export a plan",
    "Customora",
]
s = ";FFMETADATA1\ntitle=Customora | Simulating two Solana launches\nartist=Customora\ncomment=Simulation only. No tokens were minted.\n"
for info, title in zip(parts.values(), names):
    s += (
        "[CHAPTER]\nTIMEBASE=1/30\nSTART="
        + str(info["start"])
        + "\nEND="
        + str(info["start"] + info["frames"])
        + "\ntitle="
        + title
        + "\n"
    )
Path("metadata.txt").write_text(s)
for playlist, filename in [
    ("web.txt", "../../public/demo/customora.mp4"),
    ("concat.txt", "../../docs/demo/Customora.mp4"),
]:
    sp.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            playlist,
            "-i",
            "mix.wav",
            "-i",
            "Customora.srt",
            "-i",
            "metadata.txt",
            "-map",
            "0:v:0",
            "-map",
            "1:a:0",
            "-map",
            "2:s:0",
            "-map_metadata",
            "3",
            "-map_chapters",
            "3",
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-ar",
            "48000",
            "-c:s",
            "mov_text",
            "-disposition:s:0",
            "0",
            "-metadata:s:s:0",
            "language=eng",
            "-metadata:s:a:0",
            "language=eng",
            "-movflags",
            "+faststart",
            filename,
        ],
        check=True,
    )
    print("Wrote", filename, Path(filename).stat().st_size)
