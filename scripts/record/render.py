"""
Turns recordings/frames.txt (from record.py) into docs/images/demo.mp4 and extracts
screenshots from that same video at moments taken from recordings/log.json.

Usage: python scripts/record/render.py --ffmpeg <path to ffmpeg.exe>
"""
import argparse
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REC = ROOT / "recordings"
IMG = ROOT / "docs" / "images"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ffmpeg", required=True)
    args = ap.parse_args()
    IMG.mkdir(parents=True, exist_ok=True)
    log = {e["event"]: e for e in json.loads((REC / "log.json").read_text(encoding="utf-8"))}
    video = IMG / "demo.mp4"
    subprocess.run([args.ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(REC / "frames.txt"),
                    "-vf", "fps=60,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "20", "-movflags", "+faststart",
                    str(video)], check=True, cwd=REC)
    shots = {
        "01-play.png": (log["combat"]["t"] + log["combat_end"]["t"]) / 2,
        "02-sim-running.png": log["sim_click"]["t"] + (log["sim_done"]["t"] - log["sim_click"]["t"]) * 0.7,
        "03-flags.png": log["sim_done"]["t"] + 3.0,
        "04-before-after.png": log["rerun_done"]["t"] + 5.0,
    }
    for name, t in shots.items():
        subprocess.run([args.ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1", str(IMG / name)], check=True)
        print(name, f"{t:.2f}s")
    print(video, f"{video.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
