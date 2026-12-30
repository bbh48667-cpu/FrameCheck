"""Build four silent review clips and their per-frame signals. Only FFmpeg and Python 3 are needed."""
import argparse
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MEDIA = ROOT / "media"
RAIN = "Cyberpunk_Rainy_Street_(Hailuo_AI).webm"
LAKE = "Late_Afternoon_Swans_(CogVideoX).webm"

# A synthetic pulse lasts frames 50..54. Frames 90..101 repeat frame 89.
JUMP = ("[0:v]split=2[l][r];"
        "[l]trim=end_frame=90,setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop=12[p];"
        "[r]trim=start_frame=102,setpts=PTS-STARTPTS[q];"
        "[p][q]concat=n=2:v=1:a=0,fps=25,scale=960:540:flags=lanczos,"
        "eq=gamma=1.25,eq=brightness=0.22:enable='between(n,50,54)'[v]")
CLIPS = [
    ("rain-a", RAIN, 25, 141, JUMP),
    ("rain-b", RAIN, 25, 141, "[0:v]scale=960:540:flags=lanczos[v]"),
    ("lake-a", LAKE, 8, 49, "[0:v]null[v]"),
    ("lake-b", LAKE, 8, 49, "[0:v]crop=480:320:96:48,scale=720:480:flags=lanczos[v]"),
]


def signals(raw):
    """Average grayscale and mean absolute pixel difference, in decoded 8-bit units."""
    width = 96 * 54
    assert len(raw) % width == 0
    light, change = [], []
    previous = None
    for off in range(0, len(raw), width):
        frame = raw[off:off + width]
        light.append(round(sum(frame) / width, 2))
        change.append(0 if previous is None else
                      round(sum(abs(a - b) for a, b in zip(frame, previous)) / width, 2))
        previous = frame
    return {"luma": light, "diff": change}


def build(folder, ffmpeg):
    base = [ffmpeg, "-nostdin", "-loglevel", "error", "-y"]
    MEDIA.mkdir(exist_ok=True)
    data = {}
    for key, source, rate, length, graph in CLIPS:
        output = MEDIA / (key + ".mp4")
        subprocess.run(base + ["-i", str(folder / source), "-filter_complex", graph,
                       "-map", "[v]", "-an", "-map_metadata", "-1", "-r", str(rate),
                       "-c:v", "libx264", "-crf", "22", "-g", str(rate), "-bf", "0",
                       "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output)], check=True)
        raw = subprocess.check_output(base + ["-i", str(output), "-an", "-vf",
                                      "scale=96:54:flags=area,format=gray", "-f", "rawvideo", "-"])
        stats = signals(raw)
        assert len(stats["luma"]) == length, (key, len(stats["luma"]))
        data[key] = dict(stats, fps=rate)
        print(key, length, output.stat().st_size)
        if key.endswith("-a"):
            subprocess.run(base + ["-i", str(output), "-frames:v", "1", "-vf",
                           "scale=240:-2", "-q:v", "3", str(MEDIA / (key[:-2] + ".jpg"))], check=True)
    (MEDIA / "signals.js").write_bytes(("window.SIGNALS = " + json.dumps(data) + ";\n").encode("utf-8"))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path, help="Directory containing the two original WebM files")
    cli.add_argument("--ffmpeg", default="ffmpeg")
    args = cli.parse_args()
    build(args.source, args.ffmpeg)
