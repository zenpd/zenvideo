"""
Chapters: the topics a video talks about, with where each one starts and ends. Search uses them so a snippet
starts where the topic starts, not at the sentence that happens to say the searched word.

Example (the ICICI home loan EMI video): "That's how quickly a customer can plan a home loan" is said at 00:43, but
the home loan working-out it sums up starts at 00:11 ("Let's work out the monthly instalment..."), and the steps in
between ("Say a customer needs a loan of ten lakh rupees", "The interest rate is...") never say "home loan".
The chapter 00:11-00:47 holds all of it, so a search for "home loan" plays the whole working-out.

The parts a video is made of are its units:
  screen demos      the demo steps (render.json segments: start, narration_end; demo.yaml for the written text)
  animated videos   the scenes or dialogue lines (timeline.json scenes: start, voice_end, title, say)
  anything else     the caption sentences
Each unit's text is what is said in it (the captions, so numbers are as spoken); "say" is the same as written.

Units are grouped into chapters by how people talk (free and local, no AI service):
  - a unit that opens something new starts a chapter: "Let's...", "Say a customer...", "Suppose...",
    "For example...", "Here's how...", "What is...", or a question;
  - a unit that ends by announcing what follows ("Great topic. Let's get started.") takes the next unit along;
  - a unit that refers back continues the chapter: "That's how...", "So...", "This means...", "It...";
  - otherwise a unit continues the chapter if it shares key words with it, and starts a new one if it shares none;
  - a chapter is at most MAX_S long.

Each chapter also gets "about": one line saying specifically what that part shows, for the search result.
  - straight away, free and local: the chapter's most specific sentences (names, numbers), from the written text so
    numbers read as digits ("8.75 percent", "12,533 rupees"); a chapter that opens with a question keeps it;
  - then, if Azure OpenAI is configured (.env) and reachable (VPN), the model writes a better line for every chapter
    in the background, once per video, saved with "about_by": "ai". It costs about a cent per video, once; set
    SEARCH_AI_ABOUT=0 in .env to keep it local only. A failed call is tried again after AI_RETRY_S.

The chapters are written next to the video as chapters.json, and rebuilt when the video's captions or timing
change. To set the chapters (or their "about" lines) by hand, edit the file and add "locked": true so it is never
rebuilt.
"""

import json
import os
import re
import threading
import time
from pathlib import Path

import yaml

from demo.text import LANGS, norm

VERSION = 3
MAX_S = 60.0
AI_RETRY_S = 1800
STOP = set("""a an the and or but so of to in on at for with by from is are was were be been being it its it's this
that these those as up out over into than then there here how what why when who which do does did can could will
would should may might i i'm you you're we we're they he she our your their my me us them not no yes just about
also very all any some more most much many one if each every get gets got let let's lets say says said see shows show
now well okay ok right""".split())
OPENERS = ("let's", "let us", "lets ", "say ", "say,", "suppose", "imagine", "for example", "for instance",
           "here's how", "here is how", "here's what", "now let's", "now, let's", "moving on", "another ",
           "what is", "what's", "what are", "why ", "how do", "how does", "how can", "how is", "what about")
BACK = ("that's how", "that is how", "that's it", "that's all", "so that's", "and that's", "in short",
        "to sum up", "in summary", "all in all", "overall", "this means", "that means", "which means")
BACK_WORDS = {"it", "this", "that", "these", "those", "they", "so", "and", "but", "which", "also", "then", "next",
              "finally", "after", "once", "plus", "here"}
GREETING = re.compile(r"^(hi|hello|hey|great|thanks|thank you|welcome|good (morning|afternoon|evening))\b", re.I)
SENTENCE_END = re.compile(r"(?<=[.?!।])\s+")


def stem(word: str) -> str:
    w = norm(word)
    return w[:-1] if len(w) > 3 and w.endswith("s") and not w.endswith("ss") else w


def _content(text: str) -> set[str]:
    return {s for s in (stem(w) for w in text.split()) if len(s) > 2 and s not in STOP}


def _first_sentence(text: str, limit: int = 90) -> str:
    s = SENTENCE_END.split(text.strip(), maxsplit=1)[0]
    return s if len(s) <= limit else s[:limit].rsplit(" ", 1)[0] + "…"


def _opens(text: str) -> bool:
    t = text.lower().lstrip(" \"'“")
    return t.startswith(OPENERS) or text.rstrip().endswith("?")


def _announces(text: str) -> bool:
    """Ends by saying what comes next ("Great topic. Let's get started."): belongs with the unit after it."""
    last = SENTENCE_END.split(text.strip())[-1]
    t = last.lower().lstrip(" \"'“")
    return t.startswith(("let's", "let us", "lets ", "here's how", "here is how", "now let's", "now, let's")) \
        or text.rstrip().endswith((":", "?"))


def _refers_back(text: str) -> bool:
    t = text.lower().lstrip(" \"'“")
    first = re.split(r"[\s,]+", t, maxsplit=1)[0] if t else ""
    return t.startswith(BACK) or first in BACK_WORDS


def local_about(text: str, limit: int = 260) -> str:
    """The chapter's most specific sentences (names, numbers, key words), in the order they are said."""
    sents = [x.strip() for x in SENTENCE_END.split(text.strip()) if x.strip()]
    if not sents:
        return ""
    words = [w for x in sents for w in _content(x)]
    common = {w for w in set(words) if words.count(w) > 1}

    def score(x: str) -> float:
        if GREETING.match(x) or x.lower().startswith(BACK) or (_announces(x) and len(_content(x)) < 4):
            return -1
        return len(_content(x)) + 6 * len(re.findall(r"\d[\d,.]*", x)) + 2 * len(_content(x) & common) + \
            2 * bool(re.search(r"\b[A-Z][A-Za-z]+", x[1:]))

    question = sents[0] if sents[0].endswith("?") and not GREETING.match(sents[0]) else ""
    rest = [x for x in sents if x != question]
    picked = [rest[i] for i in sorted(sorted(range(len(rest)), key=lambda i: -score(rest[i]))[:3])
              if score(rest[i]) > 0]
    lead = [question] if question else []
    out = " ".join(lead + picked)
    while len(out) > limit and len(picked) > 1:
        picked.pop()
        out = " ".join(lead + picked)
    return out if len(out) <= limit else out[:limit].rsplit(" ", 1)[0] + "…"


def group(units: list[dict]) -> list[dict]:
    """Units [{start, end, text, say?, title?}] -> chapters [{start, end, title, about, text, say, units: [i]}]."""
    chapters: list[dict] = []
    for i, u in enumerate(units):
        if not u["text"].strip():
            continue
        cur = chapters[-1] if chapters else None
        if cur is None:
            new = True
        else:
            only_announce = all(_announces(units[j]["text"]) for j in cur["units"])
            if u["end"] - cur["start"] > MAX_S:
                new = True
            elif only_announce:
                new = False                          # "Let's work out the EMI." + the working-out
            elif _opens(u["text"]):
                new = True
            elif _refers_back(u["text"]):
                new = False
            else:
                recent = set().union(*(_content(units[j]["text"]) for j in cur["units"][-2:]))
                new = not (_content(u["text"]) & recent)
        if new:
            chapters.append({"start": u["start"], "end": u["end"], "units": [i]})
        else:
            cur["end"] = max(cur["end"], u["end"])
            cur["units"].append(i)
    for c in chapters:
        titles = [units[j].get("title") for j in c["units"] if units[j].get("title")]
        c["text"] = " ".join(units[j]["text"] for j in c["units"])
        c["say"] = " ".join(units[j].get("say") or units[j]["text"] for j in c["units"])
        c["title"] = titles[0] if titles else _first_sentence(c["text"])
        c["about"] = local_about(c["say"])
        c["start"], c["end"] = round(c["start"], 2), round(c["end"], 2)
    return chapters


def _attach_text(units: list[dict], cues: list[dict]) -> list[dict]:
    """Each unit's text = the captions said in it (each caption goes to the last unit started by then)."""
    starts = [u["start"] for u in units]
    texts: list[list[str]] = [[] for _ in units]
    for c in cues:
        k = max((i for i, s in enumerate(starts) if s <= c["start"] + 0.3), default=0)
        texts[k].append(c["text"])
    for u, t in zip(units, texts):
        u["text"] = " ".join(t)
    return units


def _script_says(video_dir: Path) -> dict[str, str]:
    """{segment id: its narration as written} from the video's demo.yaml (in the job folder above the language)."""
    for f in (video_dir.parent / "demo.yaml", video_dir / "demo.yaml"):
        try:
            doc = yaml.safe_load(f.read_text(encoding="utf-8"))
        except (OSError, yaml.YAMLError):
            continue
        out = {}
        for seg in (doc or {}).get("segments") or []:
            say = seg.get("say") or ""
            if isinstance(say, dict):
                say = say.get(video_dir.name) or next(iter(say.values()), "")
            out[seg.get("id")] = str(say)
        return out
    return {}


def units_for(video_dir: Path, cues: list[dict]) -> tuple[str, list[dict]]:
    """(where the parts came from, the units) for a video folder holding final.srt and render.json/timeline.json."""
    try:
        segs = json.loads((video_dir / "render.json").read_text(encoding="utf-8"))["segments"]
        written = _script_says(video_dir)
        units = [{"start": float(s["start"]), "end": float(s["narration_end"]), "say": written.get(s.get("id"), "")}
                 for s in segs]
        if units:
            return "render.json", _attach_text(units, cues)
    except (OSError, ValueError, KeyError, TypeError):
        pass
    try:
        scenes = json.loads((video_dir / "timeline.json").read_text(encoding="utf-8"))["scenes"]
        units = [{"start": float(s["start"]), "end": float(s.get("voice_end") or s["end"]),
                  "title": (s.get("title") or "").strip(), "say": s.get("say") or ""} for s in scenes if "start" in s]
        if units:
            return "timeline.json", _attach_text(sorted(units, key=lambda u: u["start"]), cues)
    except (OSError, ValueError, KeyError, TypeError):
        pass
    units, cur = [], None                      # no timing data: the caption sentences
    for c in cues:
        if cur is None:
            cur = {"start": c["start"], "end": c["end"], "text": c["text"]}
        else:
            cur["end"], cur["text"] = c["end"], f'{cur["text"]} {c["text"]}'
        if c["text"].rstrip().endswith((".", "?", "!", "।")):
            units.append(cur)
            cur = None
    if cur:
        units.append(cur)
    return "captions", units


KEEP = ("start", "end", "title", "about", "text", "say")


def _save(path: Path, doc: dict) -> None:
    try:
        path.write_text(json.dumps(doc, indent=2, ensure_ascii=False), encoding="utf-8")
    except OSError:
        pass


def chapters_for(video_dir: Path, cues: list[dict], title: str = "", lang: str = "en") -> list[dict]:
    """The video's chapters, from chapters.json when it is up to date (or locked), else built and saved.
    Asks for better "about" lines in the background when Azure OpenAI is available (see the module notes)."""
    path = video_dir / "chapters.json"
    inputs = [video_dir / n for n in ("final.srt", "render.json", "timeline.json") if (video_dir / n).exists()]
    newest = max((p.stat().st_mtime for p in inputs), default=0)
    try:
        saved = json.loads(path.read_text(encoding="utf-8"))
        if saved.get("locked") or (saved.get("version") == VERSION and path.stat().st_mtime >= newest):
            _improve_later(path, saved, title, lang)
            return saved["chapters"]
    except (OSError, ValueError, KeyError):
        pass
    source, units = units_for(video_dir, cues)
    doc = {"version": VERSION, "source": source, "locked": False, "about_by": "local",
           "chapters": [{k: c[k] for k in KEEP} for c in group(units)]}
    _save(path, doc)
    _improve_later(path, doc, title, lang)
    return doc["chapters"]


# ── better "about" lines from Azure OpenAI, in the background ─────────────────────────────────────────────────
_busy: set[Path] = set()
_busy_lock = threading.Lock()
_ai_slots = threading.Semaphore(3)          # at most 3 calls at once (the first search touches every video)

ABOUT_PROMPT = """You write the one-line description shown under each search result of a video library.
The video is split into chapters. For EACH chapter write one sentence (15-30 words) that says specifically what
that part of the video shows or explains, so a viewer knows exactly what they will see:
- name the concrete things in it: product, page, feature, amounts, rates, durations, results, names;
- write it as a description, not as narration: start with a verb such as "Works out", "Shows", "Explains",
  "Walks through", "Compares", "Answers";
- use only facts said in that chapter; no marketing words; no "this chapter" or "in this video";
- write numbers as digits with their units (e.g. "Rs 10 lakh", "8.75%", "10 years").
Write in {language}. Return JSON: {{"about": ["...", ...]}} with exactly {n} items, one per chapter, in order."""


def _improve_later(path: Path, doc: dict, title: str, lang: str) -> None:
    if doc.get("locked") or doc.get("about_by") == "ai" or os.environ.get("SEARCH_AI_ABOUT", "1") == "0":
        return
    if time.time() - doc.get("ai_tried", 0) < AI_RETRY_S:
        return
    with _busy_lock:
        if path in _busy:
            return
        _busy.add(path)
    threading.Thread(target=_ai_about, args=(path, title, lang), daemon=True).start()


def _ai_about(path: Path, title: str, lang: str) -> None:
    try:
        from demo.draft import azure_config
        cfg = azure_config()
        if not cfg or os.environ.get("SEARCH_AI_ABOUT", "1") == "0":
            return
        doc = json.loads(path.read_text(encoding="utf-8"))
        chapters = doc["chapters"]
        try:
            from openai import AzureOpenAI
            client = AzureOpenAI(azure_endpoint=cfg["endpoint"], api_key=cfg["api_key"],
                                 api_version=cfg["api_version"], timeout=40, max_retries=1)
            language = LANGS.get(lang, LANGS["en"])["name"]
            with _ai_slots:
                resp = client.chat.completions.create(
                model=cfg["deployment"], temperature=0.2, response_format={"type": "json_object"},
                messages=[{"role": "system", "content": ABOUT_PROMPT.format(language=language, n=len(chapters))},
                          {"role": "user", "content": json.dumps({"video_title": title, "chapters": [
                              {"n": i + 1, "said": c.get("say") or c["text"]} for i, c in enumerate(chapters)]},
                              ensure_ascii=False)}])
            about = json.loads(resp.choices[0].message.content or "{}").get("about")
            if not (isinstance(about, list) and len(about) == len(chapters) and all(isinstance(a, str) for a in about)):
                raise ValueError(f"expected {len(chapters)} lines, got {about!r}"[:200])
        except Exception as e:                                   # offline, no VPN, quota, bad answer: keep local
            doc["ai_tried"], doc["ai_error"] = time.time(), f"{type(e).__name__}: {e}"[:300]
            _save(path, doc)
            return
        latest = json.loads(path.read_text(encoding="utf-8"))   # rebuilt meanwhile? then leave it for next time
        if len(latest["chapters"]) != len(chapters) or latest.get("locked"):
            return
        for c, a in zip(latest["chapters"], about):
            c["about"] = a.strip()
        latest["about_by"] = "ai"
        latest.pop("ai_error", None)
        latest.pop("ai_tried", None)
        _save(path, latest)
    except (OSError, ValueError, KeyError):
        pass
    finally:
        with _busy_lock:
            _busy.discard(path)
