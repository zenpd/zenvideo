"""
Search inside the videos: find where a topic is talked about, and the clip that covers the whole of it.

GET /api/search?q=home loan -> every finished video (screen demos in build/studio, animated videos in build/explainers)
whose narration says it, one result per chapter (topic) it is said in:
  t, clip_start, clip_end   the chapter: where the topic starts and ends ("Play from" and the snippet start here)
  said_at                   the moments in the chapter where the words are said
  chapter, about, text      the chapter's title, a one-line description of it, and what is said in it, for showing the match in context

The chapters come from api/chapters.py (saved next to each video as chapters.json): a snippet starts where the topic
starts, not at the sentence that happens to say the searched word. E.g. "home loan" said at 00:43 in "That's how
quickly a customer can plan a home loan" gives the snippet 00:11-00:47: the whole working-out it sums up.

The narration's captions (final.srt) are the word index: exactly what is said, with times in the final video. A word's
time inside a caption is interpolated from its position in the caption text. Matching ignores case and punctuation,
"loans" finds "loan", and the last word may be typed in part ("home lo"). If the words are not said together, a chapter
that says all of them also counts.
"""

import json
import re
from pathlib import Path

from fastapi import APIRouter, HTTPException

from api.chapters import MAX_S, chapters_for, stem
from demo import media

ROOT = Path(__file__).resolve().parent.parent
STUDIO_DIR = ROOT / "build" / "studio"
EXPLAINER_DIR = ROOT / "build" / "explainers"
TEXT_CHARS = 320         # how much of a long chapter's text to show around the match

router = APIRouter(prefix="/api/search")
_cache: dict[Path, tuple[float, list[dict]]] = {}
_durations: dict[Path, tuple[float, float]] = {}


def _srt_time(s: str) -> float:
    h, m, rest = s.strip().replace(",", ".").split(":")
    return int(h) * 3600 + int(m) * 60 + float(rest)


def _cues(srt: Path) -> list[dict]:
    """The captions: [{start, end, text, words: [(word, stem, time)]}], cached until the file changes."""
    mtime = srt.stat().st_mtime
    if srt in _cache and _cache[srt][0] == mtime:
        return _cache[srt][1]
    cues = []
    for block in re.split(r"\n\s*\n", srt.read_text(encoding="utf-8-sig").strip()):
        lines = block.strip().splitlines()
        times = next((i for i, line in enumerate(lines) if "-->" in line), None)
        if times is None:
            continue
        a, b = lines[times].split("-->")
        start, end, text = _srt_time(a), _srt_time(b), " ".join(lines[times + 1:]).strip()
        words = [(m.group(), stem(m.group()), start + (end - start) * m.start() / max(len(text), 1))
                 for m in re.finditer(r"\S+", text)]
        cues.append({"start": start, "end": end, "text": text, "words": words})
    _cache[srt] = (mtime, cues)
    return cues


def _duration(video: Path) -> float:
    mtime = video.stat().st_mtime
    if video not in _durations or _durations[video][0] != mtime:
        _durations[video] = (mtime, media.duration(video))
    return _durations[video][1]


def _videos() -> list[dict]:
    """Every finished video with captions."""
    out = []
    for f in sorted(STUDIO_DIR.glob("*/job.json")):
        job = json.loads(f.read_text(encoding="utf-8"))
        lang = (job.get("options") or {}).get("language") or "en"
        d = f.parent / lang
        if job.get("status") != "done" or not (d / "final.srt").exists() or not (d / "final.mp4").exists():
            continue
        base = f"/api/studio/jobs/{job['id']}/files"
        out.append({"kind": "video", "id": job["id"], "title": job.get("title") or "Untitled video", "dir": d, "lang": lang,
                    "video_url": f"{base}/final.mp4",
                    "poster_url": f"{base}/poster.jpg" if (f.parent / "poster.jpg").exists() else None,
                    "open": f"/videos/{job['id']}"})
    for f in sorted(EXPLAINER_DIR.glob("*/job.json")):
        d = f.parent
        if d.name.startswith("_") or not (d / "final.srt").exists() or not (d / "final.mp4").exists():
            continue
        job = json.loads(f.read_text(encoding="utf-8"))
        if job.get("status") != "done":
            continue
        base = f"/api/explainer/videos/{d.name}/files"
        out.append({"kind": "animated", "id": d.name, "title": job.get("title") or "Animated video", "dir": d, "lang": "en",
                    "video_url": f"{base}/final.mp4",
                    "poster_url": f"{base}/poster.jpg" if (d / "poster.jpg").exists() else None,
                    "open": f"/explainers/{d.name}"})
    return out


def _same(have: str, q: str, last: bool) -> bool:
    return have == q or (last and len(q) >= 2 and have.startswith(q))


def _phrase_hits(stems: list[str], want: list[str]) -> list[int]:
    """The index of the first word of every place the words are said together."""
    n = len(want)
    return [i for i in range(len(stems) - n + 1) if all(_same(stems[i + j], want[j], j == n - 1) for j in range(n))]


def _clock(t: float) -> str:
    t = int(t)
    return f"{t // 3600}:{t // 60 % 60:02d}:{t % 60:02d}" if t >= 3600 else f"{t // 60:02d}:{t % 60:02d}"


def _excerpt(text: str, want: list[str]) -> str:
    """A long chapter's text, cut to the part around the first match."""
    if len(text) <= TEXT_CHARS:
        return text
    words = text.split()
    at = next((i for i, w in enumerate(words) if any(_same(stem(w), q, True) for q in want)), 0)
    lo = at
    while lo > 0 and len(" ".join(words[lo - 1:at + 1])) < TEXT_CHARS // 3:
        lo -= 1
    hi = at + 1
    while hi < len(words) and len(" ".join(words[lo:hi + 1])) < TEXT_CHARS:
        hi += 1
    return ("… " if lo else "") + " ".join(words[lo:hi]) + (" …" if hi < len(words) else "")


def _chapter_of(chapters: list[dict], t: float) -> int:
    return max((i for i, c in enumerate(chapters) if c["start"] <= t + 0.3), default=0)


@router.get("")
def search(q: str, limit: int = 30):
    want = [s for s in (stem(w) for w in q.split()) if s]
    if not want:
        raise HTTPException(422, "Type a word or phrase to search for")
    results = []
    videos = _videos()
    for v in videos:
        cues = _cues(v["dir"] / "final.srt")
        words = [(s, t) for c in cues for (_, s, t) in c["words"]]
        if not words:
            continue
        chapters = chapters_for(v["dir"], cues, v["title"], v["lang"])
        if not chapters:
            continue
        stems = [s for s, _ in words]
        found: dict[int, list[float]] = {}                      # chapter -> when the words are said in it
        for i in _phrase_hits(stems, want):
            found.setdefault(_chapter_of(chapters, words[i][1]), []).append(words[i][1])
        phrase = bool(found)
        if not found and len(want) > 1:                         # all the words, in the same chapter
            for k, c in enumerate(chapters):
                inside = [(s, t) for s, t in words if c["start"] - 0.3 <= t <= c["end"] + 0.5]
                if all(any(_same(s, w, j == len(want) - 1) for s, _ in inside) for j, w in enumerate(want)):
                    found[k] = [next(t for s, t in inside if _same(s, want[0], len(want) == 1))]
        duration = _duration(v["dir"] / "final.mp4")
        for k, times in sorted(found.items()):
            c = chapters[k]
            start = max(0.0, c["start"] - 0.3)
            end = min(c["end"] + 0.6, start + MAX_S, duration)
            results.append({
                "kind": v["kind"], "id": v["id"], "title": v["title"], "video_url": v["video_url"],
                "poster_url": v["poster_url"], "open": v["open"], "duration": round(duration, 2),
                "t": round(start, 2), "at": _clock(start), "clip_start": round(start, 2), "clip_end": round(end, 2),
                "clip": f"{_clock(start)} – {_clock(end)}", "phrase": phrase, "mentions": len(times),
                "said_at": [_clock(t) for t in times], "chapter": c["title"], "about": c.get("about") or "", "text": _excerpt(c["text"], want),
            })
    title_words = set(want)
    for r in results:
        r["score"] = (2 if r["phrase"] else 1) + 0.25 * min(r["mentions"], 4) + \
            (0.5 if title_words <= {stem(w) for w in r["title"].split()} else 0)
    results.sort(key=lambda r: (-r["score"], r["title"], r["t"]))
    return {"query": q, "count": len(results), "searched": len(videos),
            "videos": len({(r["kind"], r["id"]) for r in results}), "results": results[:max(1, min(limit, 100))]}
