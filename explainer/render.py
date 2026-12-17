"""
The explainer's picture and sound: the timeline as a self-contained HTML player (player.html), its frames taken one by
one in hidden browsers, and the final MP4 with the voice-over, a music bed and captions.

Frames are exact: the player's animations are all paused Web Animations, so seek(t) puts the page at second t and the
frame is captured - no screen recording, no dropped frames, and the same result on any machine. The frames are split
between a few browsers working in parallel; each writes a chunk, and the chunks are joined without re-encoding.

    write_player(work_dir, timeline, theme) -> player.html
    render(work_dir, timeline, log, progress, captions) -> final.mp4 (+ final.srt)
"""

import base64
import json
import math
import os
import re
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile as sf

from demo import media
from demo.render import build_cues, write_ass, write_srt
from ppt.icons import ICONS

WEB = Path(__file__).resolve().parent / "web"
CHARACTERS = Path(__file__).resolve().parent / "characters"     # the conversation's people, Inkscape SVGs by cast id
# GSAP and its MorphSVG plugin (3.14.2, free under GreenSock's standard no-charge licence), for the conversation's
# mouth morphs; inlined so player.html stays one self-contained file
LIBS = {"office": ("vendor/gsap.min.js", "vendor/MorphSVGPlugin.min.js"), "player": ("objects.js",)}
REPO = Path(__file__).resolve().parent.parent
MUSIC = REPO / "music" / "corporate.mp3"
SIZE = (1920, 1080)
FPS = 30
THEMES = {"midnight": "Midnight", "daylight": "Daylight", "sunrise": "Sunrise", "forest": "Forest", "sketch": "Sketch (hand-drawn)"}
MUSIC_UP = -19         # the music bed (dB) while nobody speaks
DUCK = 9               # and this much lower under the voice
ROOM_DB = -60          # a faint room tone, so silences don't sound dead
TICK_DB = -30          # a screen point appearing
WHOOSH_DB = -33        # a new slide or scene
LOUDNESS = -16         # the final mix's integrated loudness (LUFS)
WORKERS = max(1, min(4, (os.cpu_count() or 2) // 2))


def write_player(work_dir: Path, timeline: dict, theme: str = "midnight") -> Path:
    """player.html: the player with its CSS, script and this video's data inlined - opens from disk or the API."""
    data = {**timeline, "theme": theme if theme in THEMES else "midnight", "icons": ICONS, "audio": "audio/mix.wav",
            # the player needs scene and item times, and each word only as [word, start, end] (the sketch theme's
            # caption strip follows them)
            "scenes": [{**{k: v for k, v in sc.items() if k != "words"}, "w": _written(sc.get("say") or "", sc.get("words") or [])}
                       for sc in timeline["scenes"]]}
    # which player draws it: the hosted explainer is the room's player, its wall screen showing the explainer's
    page = {"conversation": "office", "presenters": "stage", "hosted": "office"}.get(timeline.get("style"), "player")
    if page == "office":
        # the pair traced from a picture (scene) sit in their studio room and only come as a pair; next to one of the
        # office's people they are replaced by the default cast's drawing for their side
        scene = _room(timeline)
        data["cast"] = [{**c, "scene": scene} for c in timeline["cast"]]
        data["characters"] = {c["id"]: _character(c["id"], i, scene) for i, c in enumerate(timeline["cast"])}
    if timeline.get("style") == "hosted":
        # the full-screen explainer: a page of its own, which the room's wall screen shows and grows to fill the frame
        data["explain_html"] = _page("player", {
            "title": timeline["title"], "app_name": timeline.get("app_name", ""), "duration": timeline["duration"],
            "theme": data["theme"], "icons": ICONS, "embedded": True, "scenes": timeline["explain"]})
        data.pop("explain", None)
    out = work_dir / "player.html"
    out.write_text(_page(page, data), encoding="utf-8")
    return out


def _written(say: str, words: list[dict]) -> list[list]:
    """The voice-over as written ("74", not the voice's "seventy-four"), each word as [word, start, end]: the written
    words are matched to the spoken ones, and a written word said as several (a number) spans their time."""
    import difflib
    if not words:
        return []
    key = lambda w: re.sub(r"[^\w]", "", w.lower())   # noqa: E731
    written, spoken = say.split(), [w["word"] for w in words]
    out: list[list] = []
    ops = difflib.SequenceMatcher(None, [key(w) for w in written], [key(w) for w in spoken], autojunk=False).get_opcodes()
    for tag, i1, i2, j1, j2 in ops:
        if tag == "equal":
            out += [[written[i1 + k], words[j1 + k]["start"], words[j1 + k]["end"]] for k in range(i2 - i1)]
        elif tag in ("replace", "delete") and i2 > i1:
            t0 = words[j1]["start"] if j2 > j1 else (out[-1][2] if out else words[0]["start"])
            t1 = words[j2 - 1]["end"] if j2 > j1 else t0
            step = (t1 - t0) / (i2 - i1)
            out += [[written[i1 + k], t0 + step * k, t0 + step * (k + 1)] for k in range(i2 - i1)]
    return [[w, round(a, 2), round(b, 2)] for w, a, b in out]


def _page(page: str, data: dict) -> str:
    """One player page (explainer/web/<page>.html) with its libraries, CSS, script and data inlined."""
    libs = "\n".join((WEB / f).read_text(encoding="utf-8") for f in LIBS.get(page, ()))
    html = (WEB / f"{page}.html").read_text(encoding="utf-8")
    return (html.replace("/*LIBS*/", libs.replace("</script", "<\\/script"))
            .replace("/*CSS*/", (WEB / f"{page}.css").read_text(encoding="utf-8"))
            .replace("/*DATA*/", "window.VIDEO = " + json.dumps(data, ensure_ascii=False).replace("</", "<\\/") + ";")
            .replace("/*JS*/", (WEB / f"{page}.js").read_text(encoding="utf-8")))


def _room(timeline: dict) -> bool:
    """A conversation between the seated pair traced from a picture (Ethan and Maya): drawn in their studio room."""
    from explainer.dialogue import CAST
    cast = timeline.get("cast") or []
    return timeline.get("style") in ("conversation", "hosted") and bool(cast) and \
        all(CAST.get(c["id"], {}).get("scene") for c in cast)


def _character(cast_id: str, i: int, scene: bool = False) -> str:
    """A person's drawing: explainer/characters/<id>.svg, or the default cast's for their side if it has none (or is
    a standing scene drawing among seated people)."""
    from explainer.dialogue import CAST, DEFAULT_CAST
    f = CHARACTERS / f"{cast_id}.svg"
    if not f.exists() or bool(CAST.get(cast_id, {}).get("scene")) != scene:
        f = CHARACTERS / f"{DEFAULT_CAST[min(i, 1)]}.svg"
    return f.read_text(encoding="utf-8")


def _smooth(x: np.ndarray, seconds: float, rate: int) -> np.ndarray:
    """x averaged over a moving window (a soft envelope)."""
    n = max(1, int(seconds * rate))
    return np.convolve(x, np.ones(n, dtype=np.float32) / n, mode="same")


def _duck(voice: np.ndarray, n: int, rate: int) -> np.ndarray:
    """The music's level, per sample (dB): MUSIC_UP while nobody speaks, down by DUCK under speech - lowered a moment
    before the voice starts and raised slowly after it stops."""
    step = rate // 100                                       # 10 ms blocks
    blocks = len(voice[:n]) // step
    level = np.sqrt((voice[:blocks * step].reshape(blocks, step) ** 2).mean(axis=1)) if blocks else np.zeros(0)
    talk = (level > 10 ** (-42 / 20)).astype(np.float32)     # above -42 dBFS: someone is speaking
    talk = np.maximum(talk, np.convolve(talk, np.ones(60), mode="same")[:blocks] > 0)   # pauses under 0.3 s stay ducked
    env = np.clip(_smooth(np.concatenate([talk, np.zeros(1)]), 0.45, 100), 0, 1)        # ~0.2 s down, ~0.45 s up
    curve = np.interp(np.arange(n) / step, np.arange(len(env)), env).astype(np.float32)
    return MUSIC_UP - DUCK * np.clip(curve * 1.6, 0, 1)


def _tick(rate: int) -> np.ndarray:
    """A soft, short marimba-like note: a screen point appearing."""
    t = np.arange(int(0.16 * rate)) / rate
    env = np.minimum(1, t / 0.004) * np.exp(-t / 0.045)
    return (0.8 * np.sin(2 * np.pi * 1046 * t) + 0.2 * np.sin(2 * np.pi * 2093 * t)) * env


def _whoosh(rate: int) -> np.ndarray:
    """A soft air whoosh rising and falling over 0.5 s: a new slide or scene (fixed noise, the same every time)."""
    n = int(0.5 * rate)
    noise = np.random.default_rng(7).standard_normal(n).astype(np.float32)
    low, high = _smooth(noise, 0.0012, rate), _smooth(noise, 0.0004, rate)
    k = np.linspace(0, 1, n)
    swept = low * (1 - k) + high * k                          # darker at the start, brighter at the end
    env = np.sin(np.pi * np.clip(k * 1.25, 0, 1)) ** 2
    return swept / (np.abs(swept).max() + 1e-9) * env


def sound_events(timeline: dict) -> list[tuple[float, str]]:
    """When the picture changes, for its sound effects: a whoosh as a slide or scene comes in, a tick as a point
    appears (ticks closer than 0.25 s together are one)."""
    ev = []
    for ln in timeline.get("lines") or []:                    # conversation and presenters: the wall screen
        sc = ln.get("screen")
        if sc:
            ev.append((sc["at"], "whoosh"))
            ev += [(p["at"], "tick") for p in sc.get("points") or [] if p.get("at") is not None]
    explain = timeline.get("explain") or ([] if timeline.get("lines") else timeline["scenes"])
    if explain:                                               # explainer (and the hosted one's): each scene, its items
        from explainer.voice import ITEM_KEYS
        for k, sc in enumerate(explain):
            if k:
                ev.append((sc["start"], "whoosh"))
            for item in sc.get(ITEM_KEYS.get(sc.get("type"), ""), []) if isinstance(sc, dict) else []:
                if isinstance(item, dict) and item.get("at") is not None:
                    ev.append((item["at"], "tick"))
    ev.sort()
    out: list[tuple[float, str]] = []
    for at, kind in ev:
        if kind == "tick" and out and out[-1][1] == "tick" and at - out[-1][0] < 0.25:
            continue
        out.append((at, kind))
    return out


def _loudness(raw: Path, out: Path) -> None:
    """out: raw at LOUDNESS (EBU R128, the level YouTube and LinkedIn play at), one linear gain from a first measuring
    pass, true peaks under -1.5 dB."""
    target = f"I={LOUDNESS}:TP=-1.5:LRA=11"
    probe = subprocess.run([media.FFMPEG, "-hide_banner", "-nostats", "-i", str(raw), "-af",
                            f"loudnorm={target}:print_format=json", "-f", "null", "-"], capture_output=True, text=True,
                           encoding="utf-8", errors="replace")
    try:
        m = json.loads(probe.stderr[probe.stderr.rindex("{"):probe.stderr.rindex("}") + 1])
        measured = (f":measured_I={m['input_i']}:measured_TP={m['input_tp']}:measured_LRA={m['input_lra']}"
                    f":measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
    except (ValueError, KeyError):
        measured = ""
    media.run_ffmpeg(["-i", raw, "-af", f"loudnorm={target}{measured}", "-ar", media.SAMPLE_RATE, "-c:a", "pcm_s16le",
                      out])


def mix_audio(work_dir: Path, duration: float, music: bool = True, timeline: dict | None = None) -> Path:
    """audio/mix.wav: the voice-over; under it a faint room tone, the music bed (faded in and out, and ducked while
    anyone speaks) and soft sound effects as the picture changes (timeline); the whole at a standard loudness."""
    rate = media.SAMPLE_RATE
    voice, _ = sf.read(work_dir / "audio" / "voice.wav", dtype="float32")
    n = int(round(duration * rate))
    buf = np.zeros(n, dtype=np.float32)
    buf[:min(n, len(voice))] += voice[:n]
    room = _smooth(np.random.default_rng(3).standard_normal(n).astype(np.float32), 0.002, rate)
    buf += room / (np.sqrt((room ** 2).mean()) + 1e-9) * 10 ** (ROOM_DB / 20)
    if music and MUSIC.exists():
        bed = media.decode_audio(MUSIC, rate)
        if bed.size:
            bed = np.tile(bed, int(math.ceil(n / len(bed))))[:n]
            bed *= 10 ** (_duck(buf, n, rate) / 20)
            n_in, n_out = min(rate, n), min(3 * rate, n)
            bed[:n_in] *= np.linspace(0, 1, n_in, dtype=np.float32)
            bed[-n_out:] *= np.linspace(1, 0, n_out, dtype=np.float32)
            buf += bed
    if timeline:
        fx = {"tick": _tick(rate) * 10 ** (TICK_DB / 20), "whoosh": _whoosh(rate) * 10 ** (WHOOSH_DB / 20)}
        for at, kind in sound_events(timeline):
            pos = int(round(max(0.0, at) * rate))
            clip = fx[kind][:max(0, n - pos)]
            buf[pos:pos + len(clip)] += clip
    peak = float(np.abs(buf).max()) if buf.size else 0.0
    if peak > 0.99:
        buf *= 0.99 / peak
    raw, out = work_dir / "audio" / "mix_raw.wav", work_dir / "audio" / "mix.wav"
    sf.write(raw, buf, rate, subtype="PCM_16")
    _loudness(raw, out)
    raw.unlink(missing_ok=True)
    return out


def _render_chunk(player: Path, first: int, last: int, out: Path, fps: int, counter: list, lock,
                  halt: threading.Event | None = None) -> None:
    """Frames first..last-1 of the player into one video chunk, from its own hidden browser; it gives up as soon as
    halt is set (the render was stopped)."""
    from playwright.sync_api import sync_playwright

    w, h = SIZE
    cmd = [media.FFMPEG, "-hide_banner", "-loglevel", "error", "-y",
           "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(fps), "-i", "pipe:0",
           "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p", "-profile:v", "high",
           "-r", str(fps), "-g", str(fps * 2), str(out)]
    enc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--force-color-profile=srgb", "--disable-lcd-text"])
            page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
            page.add_init_script("window.RENDER = true")
            page.goto(player.as_uri())
            page.wait_for_function("window.READY === true", timeout=30000)
            cdp = page.context.new_cdp_session(page)
            for k in range(first, last):
                if halt and halt.is_set():
                    return
                page.evaluate(f"window.seek({k / fps:.6f})")
                shot = cdp.send("Page.captureScreenshot", {"format": "jpeg", "quality": 93, "optimizeForSpeed": True})
                enc.stdin.write(base64.b64decode(shot["data"]))
                with lock:
                    counter[0] += 1
            browser.close()
        enc.stdin.close()
        if enc.wait() != 0:
            raise media.MediaError(f"ffmpeg failed on {out.name}: {enc.stderr.read().decode(errors='replace')[-1500:]}")
    finally:
        if enc.poll() is None:
            enc.kill()


def render(work_dir: Path, timeline: dict, log=print, progress=None, captions: str = "soft",
           music: bool = True) -> Path:
    """final.mp4 from player.html and the voice-over. captions: "soft" (a track players can switch on), "burned"
    (always on screen) or "none"; final.srt is written either way."""
    fps, duration = FPS, timeline["duration"]
    if captions == "burned" and _room(timeline):
        captions = "soft"           # the studio room shows its own subtitles: never a second set burned in under them
    n = int(math.ceil(duration * fps))
    player = work_dir / "player.html"
    mix = mix_audio(work_dir, duration, music, timeline)

    segs = [{"index": i, "start": 0.0, "narration_end": sc["voice_end"]} for i, sc in enumerate(timeline["scenes"])]
    words = {"segments": [{"index": i, "words": sc.get("words") or []} for i, sc in enumerate(timeline["scenes"])]}
    cues = build_cues(words, segs, 0.0)
    write_srt(cues, work_dir / "final.srt")

    chunks_dir = work_dir / "chunks"
    chunks_dir.mkdir(exist_ok=True)
    for old in chunks_dir.glob("*.mp4"):
        old.unlink()
    workers = max(1, min(WORKERS, n // (fps * 10)))
    bounds = [round(n * i / workers) for i in range(workers + 1)]
    chunks = [chunks_dir / f"chunk_{i:02d}.mp4" for i in range(workers)]
    log(f"Rendering {duration:.1f}s ({n:,} frames at {SIZE[0]}x{SIZE[1]}, {fps} fps) in {workers} hidden browser(s)")
    counter, lock, t0 = [0], threading.Lock(), time.perf_counter()
    halt = threading.Event()
    with ThreadPoolExecutor(workers) as pool:
        jobs = [pool.submit(_render_chunk, player, bounds[i], bounds[i + 1], chunks[i], fps, counter, lock, halt)
                for i in range(workers)]
        last_log = 0.0
        try:
            while not all(j.done() for j in jobs):
                time.sleep(0.5)
                done = counter[0]
                if progress:
                    progress(done / n)
                if time.perf_counter() - last_log > 15 and done:
                    rate = done / (time.perf_counter() - t0)
                    log(f"  {done:,} / {n:,} frames ({rate:.0f} fps, ~{(n - done) / rate:.0f}s left)")
                    last_log = time.perf_counter()
        except BaseException:       # stopped (progress or log raised): the hidden browsers stop too
            halt.set()
            raise
        for j in jobs:
            j.result()
    log(f"Frames done in {time.perf_counter() - t0:.0f}s")

    (chunks_dir / "list.txt").write_text("".join(f"file '{c.name}'\n" for c in chunks), encoding="utf-8")
    out = work_dir / "final.mp4"
    args = ["-f", "concat", "-safe", "0", "-i", chunks_dir / "list.txt", "-i", mix]
    maps = ["-map", "0:v", "-map", "1:a"]
    if captions == "burned" and cues:
        write_ass(cues, work_dir / "final.ass", SIZE[0], SIZE[1], True)
        video = ["-vf", "ass=final.ass", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p"]
    else:
        video = ["-c:v", "copy"]
    if captions == "soft" and cues:
        args += ["-i", work_dir / "final.srt"]
        maps += ["-map", "2:s", "-c:s", "mov_text", "-metadata:s:s:0", "language=eng", "-disposition:s:0", "0"]
    media.run_ffmpeg([*args, *maps, *video, "-c:a", "aac", "-b:a", "192k", "-ar", media.SAMPLE_RATE, "-ac", 2,
                      "-t", f"{n / fps:.6f}", "-metadata", f"title={timeline['title']}", "-movflags", "+faststart",
                      out.name], cwd=work_dir)
    for c in chunks:
        c.unlink(missing_ok=True)
    second = timeline["scenes"][1] if len(timeline["scenes"]) > 1 else timeline["scenes"][0]
    # explainer: near the end of the second scene, when all its items are on screen; conversation: the opening shot
    # of the office with the title
    at = 1.8 if timeline.get("style") in ("conversation", "presenters", "hosted") else max(second["start"] + 1.5, second["end"] - 1.2)
    media.run_ffmpeg(["-ss", f"{at:.2f}", "-i", out, "-frames:v", 1,
                      "-vf", "scale=640:-2", "-q:v", 3, "poster.jpg"], cwd=work_dir)   # the list's thumbnail
    log(f"Video ready: {out.name} ({duration:.1f}s, {out.stat().st_size / 1e6:.1f} MB)")
    return out
