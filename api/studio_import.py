"""
Add a video made with the command line (python -m demo all <demo.yaml>) to the Zen Studio library, so it can be
watched, downloaded and searched there like a video made in the studio.

    python -m api.studio_import <demo.yaml> [--build-dir DIR] [--lang en] [--title "..."]

Copies the script and the finished language folder (final.mp4, final.srt, render.json, check.json) into a new
build/studio/<id>/ job marked done. Restart the studio server to see it (jobs are read at start-up).
"""

import argparse
import datetime
import json
import shutil
import sys
import tempfile
import uuid
from pathlib import Path

from demo import media
from demo.script import load

ROOT = Path(__file__).resolve().parent.parent
JOBS_DIR = ROOT / "build" / "studio"
COPY = ("final.mp4", "final.srt", "render.json", "check.json")
STAGES = ["script", "review", "narration", "recording", "render", "check"]


def import_video(script: Path, build_dir: Path | None = None, lang: str | None = None, title: str = "") -> str:
    with tempfile.TemporaryDirectory() as td:
        demo = load(script, build_dir=td)
    lang = lang or demo.languages[0]
    src = (Path(build_dir) if build_dir else ROOT / "build" / script.stem) / lang
    missing = [n for n in COPY[:3] if not (src / n).exists()]
    if missing:
        raise SystemExit(f"{src} has no {', '.join(missing)} - make the video first (python -m demo all {script})")
    now = datetime.datetime.now()
    job_id = now.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4]
    dest = JOBS_DIR / job_id
    (dest / lang).mkdir(parents=True)
    shutil.copyfile(script, dest / "demo.yaml")
    for name in COPY:
        if (src / name).exists():
            shutil.copyfile(src / name, dest / lang / name)
    video = dest / lang / "final.mp4"
    dur = media.duration(video)
    media.run_ffmpeg(["-ss", f"{min(dur * 0.3, dur - 1):.2f}", "-i", video, "-frames:v", 1, "-vf", "scale=640:-2",
                      "-q:v", 3, dest / "poster.jpg"])
    check = json.loads((src / "check.json").read_text(encoding="utf-8")) if (src / "check.json").exists() else None
    stamp = now.isoformat(timespec="seconds")
    job = {
        "id": job_id, "title": title or demo.title, "url": demo.url or "", "created": stamp, "updated": stamp,
        "status": "done", "stage": "check", "progress": 1.0, "error": None,
        "options": {"language": lang, "voice": demo.voice[lang], "speed": demo.speed, "imported_from": str(src)},
        "stages": {s: {"status": "done"} for s in STAGES}, "duration": round(dur, 1), "check": check,
        "transcript_words": sum(len(s.say.get(lang, "").split()) for s in demo.segments),
    }
    (dest / "job.json").write_text(json.dumps(job, indent=2), encoding="utf-8")
    (dest / "job.log").write_text(f"[{now:%H:%M:%S}] Imported from {src}\n", encoding="utf-8")
    return job_id


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("script", type=Path)
    p.add_argument("--build-dir", type=Path)
    p.add_argument("--lang")
    p.add_argument("--title", default="")
    a = p.parse_args()
    print("Imported as job", import_video(a.script, a.build_dir, a.lang, a.title))
    return 0


if __name__ == "__main__":
    sys.exit(main())
