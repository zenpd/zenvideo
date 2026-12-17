"""
The explainer's voice-over and timeline: each scene's words through Kokoro (exact word timings, cached like the video
studio's), then when every scene and every revealed item happens.

    narrate(plan, work_dir, voice, speed, log) -> timeline (also saved as timeline.json)

Times are in seconds of the final video. A scene's visuals start a moment before its voice (the transition is done by
the time the first word is said); an item with a cue appears just before its words, items without one are spread
over the scene.
"""

import json
import re
from pathlib import Path

import numpy as np
import soundfile as sf

from demo import media, tts
from demo.text import find_phrase, spoken, tokens
from explainer import quiz

LEAD_IN = 0.9          # before the first word
GAP = 0.55             # silence between two scenes' voice-overs
OUTRO = 2.6            # after the last word
LEAD = 0.45            # a scene's visuals start this long before its voice
EARLY = 0.15           # an item appears this long before its cue word
HOLD = 1.6             # every item is on screen at least this long before its scene's voice ends
SILENT_SCENE = 3.2     # a scene with nothing to say (e.g. an added closing) stays this long
CACHE_VERSION = 1


# words in capitals said as people say them (demo.text: SPELL, spell, unspell - shared with the demo videos' voice)
from demo.text import SPELL, spell as _spell, unspell as _unspell  # noqa: E402


def _speak(text: str, voice: str, speed: float, cache: Path, phones: bool = False):
    """WAV (48 kHz mono) and word timings of one scene's voice-over, cached by text, voice, speed and model; with
    phones, also every phoneme's (phoneme, start, end) - for lip-sync (an empty list without exact timing)."""
    say = spoken(re.sub(r"(?<=[A-Z])\.\.(?!\.)", ".", SPELL.sub(_spell, text)))   # "A.P.I.." at a sentence end
    toks = tokens(say)
    key = tts._hash({"v": CACHE_VERSION, "text": say, "voice": voice, "speed": speed, "lang": "en-us",
                     "model": tts._model_id(voice)})
    wav, words = cache / "tts" / f"{key}.wav", cache / "words" / f"{key}-x.json"
    ph_file = cache / "words" / f"{key}-ph.json"
    exact = tts.timing_available(voice)
    if not (wav.exists() and words.exists()) or (phones and exact and not ph_file.exists()):
        for d in (wav.parent, words.parent):
            d.mkdir(parents=True, exist_ok=True)
        if exact:
            ph: list = []
            samples, rate, timed = tts.synthesize_timed(say, voice, speed, "en-us", toks, ph)
            tts._write_wav(samples, rate, wav)
            ph_file.write_text(json.dumps(ph, ensure_ascii=False), encoding="utf-8")
        else:
            tts._synthesize(say, voice, speed, "en-us", wav)
            samples, rate = sf.read(wav, dtype="float32")
            timed = tts.estimate_words(toks, samples, rate)
        words.write_text(json.dumps(timed), encoding="utf-8")
    timed = [{**w, "word": _unspell(w["word"])} for w in json.loads(words.read_text(encoding="utf-8"))]
    if phones:
        return wav, timed, json.loads(ph_file.read_text(encoding="utf-8")) if ph_file.exists() else []
    return wav, timed


def _cue_times(items: list[dict], words: list[dict], start: float, voice_start: float, end: float) -> list[float]:
    """When each item appears: just before its cue words; items without a cue (or with one said out of order) are
    spread evenly between their neighbours."""
    toks = [w["word"] for w in words]
    times: list[float | None] = []
    floor = start + 0.6
    for it in items:
        i = find_phrase(toks, it["cue"]) if it.get("cue") else None
        t = voice_start + words[i]["start"] - EARLY if i is not None else None
        if t is not None and (t < floor or (times and any(x is not None and t <= x for x in times))):
            t = None
        times.append(t)
    last = max(start + 0.8, end - 1.4)
    k = 0
    while k < len(times):         # fill the gaps between known times evenly
        if times[k] is not None:
            k += 1
            continue
        j = k
        while j < len(times) and times[j] is None:
            j += 1
        lo = times[k - 1] if k > 0 else floor - 0.45
        hi = times[j] if j < len(times) else min(last, lo + 0.9 * (j - k + 1))
        step = (hi - lo) / (j - k + 1)
        for n in range(k, j):
            times[n] = lo + step * (n - k + 1)
        k = j
    # an item cued in the closing words would flash up as the scene leaves: the late ones come in a little earlier,
    # still in order, so the last of them is on screen for at least HOLD seconds before the voice ends
    cap = max(floor, end - HOLD)
    late = [n for n, x in enumerate(times) if x > cap]
    if late:
        lo = times[late[0] - 1] if late[0] else floor - 0.45
        step = min(0.6, max(0.0, cap - lo) / len(late))
        for m, n in enumerate(late):
            times[n] = cap - (len(late) - 1 - m) * step
    return [round(t, 3) for t in times]


ITEM_KEYS = {"points": "items", "stats": "stats", "steps": "steps", "compare": "rows", "icons": "items", "chart": "bars",
             "flow": "nodes", "hub": "spokes", "ladder": "levels", "chat": "messages", "match": "items",
             "overload": "items"}


def narrate(plan: dict, work_dir: Path, voice: str, speed: float = 1.0, log=print, cache: Path | None = None,
            intro: float = 0.0) -> dict:
    """intro: seconds of the company's opening card (its logo and studio name) before anything else."""
    cache = cache or work_dir.parent / "_cache"
    audio_dir = work_dir / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    t = LEAD_IN + intro
    clips, scenes = [], []
    for n, sc in enumerate(plan["scenes"], 1):
        if sc["say"].strip():
            wav, words = _speak(sc["say"], voice, speed, cache)
            dur = media.duration(wav)
            clips.append((t, wav))
            voice_start, voice_end = t, t + dur
            log(f"  scene {n:02d} {sc['type']:<9} {dur:5.1f}s  {sc['say'][:60]}...")
        else:
            words, voice_start, voice_end = [], t, t + SILENT_SCENE
        scenes.append({**sc, "start": round(max(0.0, voice_start - LEAD), 3), "voice_start": round(voice_start, 3),
                       "voice_end": round(voice_end, 3), "words": [{**w, "start": round(w["start"] + voice_start, 3),
                                                                     "end": round(w["end"] + voice_start, 3)}
                                                                    for w in words]})
        t = voice_end + GAP
    duration = round(scenes[-1]["voice_end"] + OUTRO, 3)
    for i, sc in enumerate(scenes):
        sc["end"] = scenes[i + 1]["start"] if i + 1 < len(scenes) else duration
        key = ITEM_KEYS.get(sc["type"])
        if key:
            local = [{**w, "start": w["start"] - sc["voice_start"]} for w in sc["words"]]
            for item, at in zip(sc[key], _cue_times(sc[key], local, sc["start"], sc["voice_start"], sc["voice_end"])):
                item["at"] = at

    # the voice-over: every clip at its start, in one 48 kHz track
    rate = media.SAMPLE_RATE
    buf = np.zeros(int(round(duration * rate)), dtype=np.float32)
    for start, wav in clips:
        clip, clip_rate = sf.read(wav, dtype="float32")
        if clip_rate != rate:
            raise ValueError(f"{wav} is {clip_rate} Hz, expected {rate}")
        pos = int(round(start * rate))
        buf[pos:pos + len(clip)] += clip[:len(buf) - pos]
    sf.write(audio_dir / "voice.wav", buf, rate, subtype="PCM_16")

    timeline = {"intro": intro, "title": plan["title"], "app_name": plan.get("app_name", ""), "voice": voice, "speed": speed,
                "duration": duration, "scenes": scenes}
    (work_dir / "timeline.json").write_text(json.dumps(timeline, indent=2, ensure_ascii=False), encoding="utf-8")
    log(f"Voice-over: {len(clips)} scene(s), {duration:.1f}s in all")
    return timeline


# ── the conversation style ───────────────────────────────────────────────────

TALK_LEAD_IN = 2.4     # the office, and the title over it, before the first word
TURN_GAP = 0.35        # between two people's lines
SAME_GAP = 0.25        # when the same person goes on
QUICK_GAP = 0.26       # an answer to a question comes quickly
TALK_OUTRO = 3.4       # the closing card after the last word
SCREEN_EARLY = 0.35    # the wall screen changes this long before the line that brings it
KEY_SPEED = 0.95       # a line that gives a figure, and the close, are said a little slower
# the listener's short replies in the middle of a long line, by the line's mood ("Mm-hm" is read as letters)
REACTIONS = {"neutral": ("Right.", "I see.", "Okay.", "Yes."), "curious": ("Oh, right.", "I see.", "Okay."),
             "happy": ("Nice.", "Oh, nice.", "Great."), "excited": ("Oh, nice.", "Great.", "Nice."),
             "concerned": ("Hmm.", "Right.", "I see.")}
REACT_GAIN = 0.7       # the reply a little quieter than the speaker
REACT_PAUSE = 0.14     # before and after the reply
REACT_EVERY = 3        # at most one reply in this many lines

# Preston Blair's mouth shapes (the A-H set Rhubarb Lip Sync uses), from Kokoro's phonemes: A lips pressed (m b p),
# B teeth together (most consonants, EE), C open (EH AE, the schwa), D wide open (AA), E a little round (AO ER R),
# F puckered (OO W), G upper teeth on the lower lip (f v), H tongue up (l th); X is the mouth at rest. Drawn in
# explainer/characters/<id>.svg as mouth_A ... mouth_H and mouth_rest.
BLAIR = {**{c: "A" for c in "mbp"}, **{c: "C" for c in "ɛeæəʌɐᵊ"}, **{c: "D" for c in "aɑ"},
         **{c: "E" for c in "ɔɒoɚɜɝɹ"}, **{c: "F" for c in "uʊw"}, **{c: "G" for c in "fv"},
         **{c: "H" for c in "lθð"}}          # everything else (t d n s z k g ng sh j h, i ɪ): B
LIP_LEAD = 0.05        # every shape starts this early (1.5 frames at 30 fps): the lips move before the sound is heard
MIN_HOLD = 0.06        # no shape shows for less; shorter ones are merged into a neighbour (a closure is stretched)
REST_GAP = 0.09        # a pause in the voice longer than this closes the mouth
HELD = (0.32, 0.2)     # a phoneme longer than 0.32 s has the pause after it folded in: its shape shows 0.2 s, then rest
SHOWN = "DCEFHGB"      # which shape wins when two short ones are merged: the open vowels first, consonants last


def _join(segs: list) -> None:
    """Neighbours with the same shape become one."""
    k = 1
    while k < len(segs):
        if segs[k - 1][2] == segs[k][2]:
            segs[k - 1][1] = segs[k][1]
            del segs[k]
        else:
            k += 1


def _hold_closures(segs: list) -> None:
    """Stretch short closures (A) to MIN_HOLD, taking the time from their neighbours: the lips must visibly meet on
    m, b and p even when the sound is short."""
    for i, seg in enumerate(segs):
        need = MIN_HOLD - (seg[1] - seg[0])
        if seg[2] != "A" or need <= 0:
            continue
        lo = segs[i - 1][0] if i else seg[0] - need / 2
        hi = segs[i + 1][1] if i + 1 < len(segs) else seg[1] + need / 2
        seg[0], seg[1] = max(lo, seg[0] - need / 2), min(hi, seg[1] + need / 2)
        if i:
            segs[i - 1][1] = seg[0]
        if i + 1 < len(segs):
            segs[i + 1][0] = seg[1]


def _merge_short(segs: list) -> None:
    """Merge every shape shorter than MIN_HOLD into a neighbour, the shortest first. Two short ones side by side
    become one, with the more visible shape (SHOWN: "r-e" in "interesting" shows the open e); otherwise it goes into
    a neighbour that is not a closure, else the longer one. Two neighbours left with the same shape become one."""
    short = lambda n: n[1] - n[0] < MIN_HOLD - 1e-9 and n[2] != "A"
    while len(segs) > 1:
        found = [k for k, n in enumerate(segs) if short(n)]
        if not found:
            return
        k = min(found, key=lambda k: segs[k][1] - segs[k][0])
        s, e, shape = segs[k]
        near = [n for n in (segs[k - 1] if k else None, segs[k + 1] if k + 1 < len(segs) else None) if n]
        pair = [n for n in near if short(n) and n[2] != "X" and shape != "X"]
        into = min(pair or near, key=lambda n: (n[2] == "A", n[0] - n[1]))
        if pair and SHOWN.find(shape) < SHOWN.find(into[2]):
            into[2] = shape
        if k and into is segs[k - 1]:
            into[1] = e
        else:
            into[0] = s
        del segs[k]
        _join(segs)


def mouth_track(phones: list, offset: float) -> list:
    """[[time, shape], ...] for one line: a Preston Blair shape per phoneme (BLAIR), repeats joined, the mouth at rest
    (X) in pauses; closures held and short shapes merged so each shows for at least MIN_HOLD; every shape LIP_LEAD
    early. The player blends each shape into the next (explainer/web/office.js)."""
    segs: list = []            # [start, end, shape]
    for c, s, e in phones:
        shape = BLAIR.get(c, "B")
        if segs and segs[-1][2] != "X" and segs[-1][1] - segs[-1][0] > HELD[0]:      # a pause inside the last one
            cut = segs[-1][0] + HELD[1]
            segs.append([cut, segs[-1][1], "X"])
            segs[-2][1] = cut
        if segs and s - segs[-1][1] > REST_GAP:
            segs.append([segs[-1][1], s, "X"])
        elif segs:
            segs[-1][1] = s    # a tiny gap: the shape before holds
        segs.append([s, max(s, e), shape])
        _join(segs)
    if not segs:
        return []
    if segs[-1][1] - segs[-1][0] > HELD[0]:
        segs[-1][1] = segs[-1][0] + HELD[1]
    _hold_closures(segs)
    _merge_short(segs)
    out = [[round(s - LIP_LEAD + offset, 3), shape] for s, _, shape in segs]
    out.append([round(segs[-1][1] - LIP_LEAD + offset, 3), "X"])
    return out


def _gap(lines: list[dict], n: int) -> float:
    """The pause before line n, as people really take turns: a quick answer to a question, a beat after a long
    explanation or a figure, a longer one before the close; a little different each time (fixed by n)."""
    prev, ln = lines[n - 1], lines[n]
    if prev["speaker"] == ln["speaker"]:
        gap = SAME_GAP
    else:
        gap = QUICK_GAP if prev["say"].rstrip().endswith("?") else TURN_GAP
    if len(prev["say"].split()) >= 25:
        gap += 0.2
    if (prev.get("screen") or {}).get("value"):
        gap += 0.15
    if n == len(lines) - 1:
        gap += 0.3
    return gap + ((n * 37) % 7 - 3) * 0.02


def _split(say: str) -> list[str]:
    """A line in two at the sentence end nearest its middle, both halves at least five words (else whole)."""
    parts = [s for s in re.split(r"(?<=[.!?])\s+", say.strip()) if s]
    total, best, run = len(say.split()), None, 0
    for k in range(1, len(parts)):
        run += len(parts[k - 1].split())
        if run >= 5 and total - run >= 5 and (best is None or abs(run - total / 2) < abs(best[1] - total / 2)):
            best = (k, run)
    return [" ".join(parts[:best[0]]), " ".join(parts[best[0]:])] if best else [say]


def _reply_lines(lines: list[dict]) -> set[int]:
    """The long lines the listener answers in the middle of ("Right.", "I see."): not the first two or the last, at
    most one in REACT_EVERY lines."""
    out, last = set(), -REACT_EVERY
    for n, ln in enumerate(lines):
        if "quiz" in ln:
            continue
        if 1 < n < len(lines) - 1 and n - last >= REACT_EVERY and len(ln["say"].split()) >= 16 and len(_split(ln["say"])) == 2:
            out.add(n)
            last = n
    return out


def _first(words: list[dict], phones: list) -> float:
    """When a clip's speech starts (Kokoro leaves a moment of silence before it)."""
    return phones[0][1] if phones else words[0]["start"] if words else 0.0


def _last(words: list[dict], phones: list) -> float:
    """When a clip's speech ends (a single word's timing runs into the silence after it)."""
    return phones[-1][2] if phones else words[-1]["end"] if words else 0.0


def _with_quiz(script: list[dict], quizzes: list[dict]) -> list[dict]:
    """The conversation's lines with each quiz's two lines (B asks; B answers after the countdown) after the line it
    follows."""
    after = {q["after"]: k for k, q in enumerate(quizzes)}
    out = []
    for n, ln in enumerate(script):
        out.append(ln)
        if n in after:
            k = after[n]
            out += [{"speaker": 1, "say": quiz.ask_line(quizzes[k], k, len(quizzes)), "gesture": "open",
                     "mood": "happy", "quiz": k, "part": "ask"},
                    {"speaker": 1, "say": quiz.answer_line(quizzes[k]), "gesture": "explain", "mood": "happy",
                     "quiz": k, "part": "answer"}]
    return out


def _quiz_times(q: dict, ask: tuple[float, float], answer: tuple[float, float]) -> dict:
    """A quiz on the timeline: when its card comes up, the question is said, the countdown runs, the answer is said,
    and the card goes."""
    return {**q, "start": round(ask[0] - quiz.SHOW_BEFORE, 3), "ask": [round(ask[0], 3), round(ask[1], 3)],
            "wait": [round(ask[1], 3), round(ask[1] + quiz.WAIT, 3)], "reply": [round(answer[0], 3), round(answer[1], 3)],
            "end": round(answer[1] + quiz.HOLD_AFTER, 3)}


def narrate_dialogue(plan: dict, work_dir: Path, speed: float = 1.0, log=print, cache: Path | None = None,
                     quizzes: list[dict] | None = None) -> dict:
    """Each line in its speaker's voice, one after another like a real conversation; the timeline has every line's
    words, mouth shapes and sentence ends (where the listener nods), and when the wall screen changes. quizzes
    (explainer.quiz): each asked by B after its line, the viewer given quiz.WAIT seconds, then answered."""
    cache = cache or work_dir.parent / "_cache"
    audio_dir = work_dir / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    t = TALK_LEAD_IN
    clips, lines = [], []
    script = _with_quiz(plan["lines"], quizzes or [])
    asked: dict[int, tuple[float, float]] = {}
    quiz_out: list[dict] = []
    replies = _reply_lines(script) if plan.get("style") != "presenters" else set()   # presenters face the camera
    for n, ln in enumerate(script):
        voice = plan["cast"][ln["speaker"]]["voice"]
        sp = round(speed * KEY_SPEED, 3) if (ln.get("screen") or {}).get("value") or n == len(script) - 1 else speed
        if ln.get("part") == "answer":        # after the countdown, from the end of the question
            _, aw, aph = _speak(ln["say"], voice, sp, cache, phones=True)
            t = asked[ln["quiz"]][1] + quiz.WAIT - _first(aw, aph)
        elif n:
            t += _gap(script, n) + (quiz.HOLD_AFTER if script[n - 1].get("part") == "answer" else 0)
        parts = _split(ln["say"]) if n in replies else [ln["say"]]
        words, mouth, react, start = [], [], None, t
        for k, part in enumerate(parts):
            wav, wds, phones = _speak(part, voice, sp, cache, phones=True)
            if k:          # the listener's reply between the two halves, then the speaker goes on
                other = 1 - ln["speaker"]
                said = REACTIONS.get(ln.get("mood"), REACTIONS["neutral"])[n % 3]
                rwav, rw, rph = _speak(said, plan["cast"][other]["voice"], speed, cache, phones=True)
                r0 = speech_end + REACT_PAUSE - _first(rw, rph)
                clips.append((r0, rwav, REACT_GAIN))
                r_end = r0 + _last(rw, rph)
                react = {"who": other, "say": said, "start": round(r0 + _first(rw, rph), 3), "end": round(r_end, 3),
                         "mouth": mouth_track(rph, r0) if rph else []}
                t = r_end + REACT_PAUSE - _first(wds, phones)
            clips.append((t, wav, 1.0))
            words += [{**w, "start": round(w["start"] + t, 3), "end": round(w["end"] + t, 3)} for w in wds]
            mouth += mouth_track(phones, t) if phones else []
            end, speech_end = t + media.duration(wav), t + _last(wds, phones)
        out = {**ln, "start": round(start, 3), "end": round(end, 3), "words": words, "mouth": mouth,
               "beats": [w["end"] for w in words if w["word"][-1:] in ".?!,;"]}
        if react:
            out["react"] = react
        if ln.get("screen"):
            sc = ln["screen"]
            local = [{**w, "start": w["start"] - start, "end": w["end"] - start} for w in words]
            at = _cue_times(sc["points"], local, -0.6, 0.0, end - start) if sc["points"] else []
            sc = {**sc, "at": round(max(0.0, start - SCREEN_EARLY), 3),
                  "points": [{**p, "at": round(max(start + 0.3, start + a), 3)} for p, a in zip(sc["points"], at)]}
            out["screen"] = sc
        lines.append(out)
        if ln.get("part") == "ask":
            asked[ln["quiz"]] = (words[0]["start"], speech_end)
        elif ln.get("part") == "answer":
            quiz_out.append(_quiz_times((quizzes or [])[ln["quiz"]], asked[ln["quiz"]], (words[0]["start"], speech_end)))
        log(f"  line {n + 1:02d}/{len(script)} {plan['cast'][ln['speaker']]['name']:<7} {end - start:5.1f}s  "
            f"{ln['say'][:60]}..." + (f" ({plan['cast'][react['who']]['name']}: {react['say']})" if react else ""))
        t = end
    duration = round(lines[-1]["end"] + TALK_OUTRO, 3)

    rate = media.SAMPLE_RATE
    buf = np.zeros(int(round(duration * rate)), dtype=np.float32)
    for start, wav, gain in clips:
        clip, clip_rate = sf.read(wav, dtype="float32")
        pos = int(round(start * rate))
        buf[pos:pos + len(clip)] += clip[:len(buf) - pos] * gain
    quiz.sounds(buf, rate, quiz_out)
    sf.write(audio_dir / "voice.wav", buf, rate, subtype="PCM_16")
    timeline = {"style": plan.get("style", "conversation"), "title": plan["title"], "app_name": plan.get("app_name", ""),
                "closing": plan.get("closing", ""), "cast": plan["cast"], "speed": speed, "duration": duration,
                "lines": lines, "quiz": quiz_out, "quiz_time": round(sum(q["end"] - q["start"] for q in quiz_out), 3),
                # captions and the poster read "scenes": one per line here
                "scenes": [{"start": ln["start"], "end": ln["end"], "voice_end": ln["end"], "say": ln["say"],
                            "type": "line", "words": ln["words"]} for ln in lines]}
    (work_dir / "timeline.json").write_text(json.dumps(timeline, indent=1, ensure_ascii=False), encoding="utf-8")
    log(f"Conversation: {len(lines)} lines, {duration:.1f}s in all")
    return timeline


# ── the topic explainer (explainer.hosted): the room, then the full-screen explainer, then the room again ─────────

GROW = 1.6             # the wall screen grows to fill the frame (and shrinks back) over this long
GROW_AFTER = 0.3       # after the last line of the opening
TITLE_HOLD = 2.6       # the topic's name is on the wall screen at least this long before it grows
SHRINK_AFTER = 0.6     # after the last scene's voice-over
SETTLE = 0.35          # from the end of a screen move to the next voice


PACE_TEXT = ("Here is how it works. First, your documents are split into small chunks. Each chunk is turned into a list "
             "of numbers that captures its meaning, and stored in a database. When someone asks a question, the closest "
             "chunks are found and added to the prompt, so the answer is grounded in them.")
PACE_FACTOR = 0.88     # a script's lines (pauses between sentences and scenes) against this dense paragraph, measured


def pace(voice: str, cache: Path) -> float:
    """How many words a second this voice says in a script, at speed 1.0 (measured once, the clip cached)."""
    wav, words = _speak(PACE_TEXT, voice, 1.0, cache)
    return round(len(words) / media.duration(wav) * PACE_FACTOR, 2)


def _room_lines(part: list[dict], cast: list[dict], t: float, speed: float, cache: Path, clips: list, log) -> tuple[list, float]:
    """The room's lines from t on, one after another as in a conversation: each with its words, mouth shapes and
    sentence ends (where the listener nods). Returns them and when the last one ends."""
    out = []
    for n, ln in enumerate(part):
        if n:
            t += _gap(part, n)
        wav, wds, phones = _speak(ln["say"], cast[ln["speaker"]]["voice"], speed, cache, phones=True)
        clips.append((t, wav, 1.0))
        words = [{**w, "start": round(w["start"] + t, 3), "end": round(w["end"] + t, 3)} for w in wds]
        end = t + media.duration(wav)
        out.append({**ln, "start": round(t, 3), "end": round(end, 3), "words": words,
                    "mouth": mouth_track(phones, t) if phones else [],
                    "beats": [w["end"] for w in words if w["word"][-1:] in ".?!,;"]})
        log(f"  line {cast[ln['speaker']]['name']:<7} {end - t:5.1f}s  {ln['say'][:60]}...")
        t = end
    return out, t


def narrate_hosted(plan: dict, work_dir: Path, speed: float = 1.0, log=print, cache: Path | None = None,
                   quizzes: list[dict] | None = None) -> dict:
    """The topic explainer's voice-over and timeline: the opening lines in the room, the screen growing to fill the
    frame, each scene's question (A) and voice-over (B) while it is full screen, the screen shrinking back, and the
    closing lines in the room. The timeline has the room's lines (as a conversation's, for the people), the
    explainer's scenes (as the explainer's, for the screen), when the screen grows and shrinks, and who speaks when."""
    cache = cache or work_dir.parent / "_cache"
    audio_dir = work_dir / "audio"
    audio_dir.mkdir(parents=True, exist_ok=True)
    cast = plan["cast"]
    clips: list = []
    speakers: list[dict] = []        # who speaks when, while the screen fills the frame
    caps: list[dict] = []            # every spoken part, for the captions and the studio's list
    intro, t = _room_lines(plan["intro"], cast, TALK_LEAD_IN, speed, cache, clips, log)
    # until the last opening line ("Let's get started") the wall screen shows the company's logo; then the topic's
    # name comes up on it, and it grows
    title_at = intro[-1]["start"] if len(intro) > 1 else intro[0]["end"]
    g0 = max(t + GROW_AFTER, title_at + TITLE_HOLD)
    grow = [round(g0, 3), round(g0 + GROW, 3)]
    t = grow[1] + SETTLE
    title, middle, last = plan["scenes"][0], plan["scenes"][1:-1], plan["scenes"][-1]
    scenes = []
    quizzes = quizzes or []
    after = {q["after"]: k for k, q in enumerate(quizzes)}
    quiz_out: list[dict] = []
    for n, sc in enumerate(middle, 1):
        first, words = t, []
        if sc.get("ask"):
            wav, aw, aph = _speak(sc["ask"], cast[0]["voice"], speed, cache, phones=True)
            clips.append((t, wav, 1.0))
            ask_words = [{**w, "start": round(w["start"] + t, 3), "end": round(w["end"] + t, 3)} for w in aw]
            speakers.append({"who": 0, "start": round(t + _first(aw, aph), 3), "end": round(t + _last(aw, aph), 3)})
            caps.append({"who": 0, "part": "ask", "say": sc["ask"], "start": round(t, 3),
                         "end": round(t + _last(aw, aph), 3), "words": ask_words})
            words += ask_words
            t += _last(aw, aph) + QUICK_GAP
        sp = round(speed * KEY_SPEED, 3) if sc["type"] in ("stats", "chart") else speed
        wav, bw, bph = _speak(sc["say"], cast[1]["voice"], sp, cache, phones=True)
        if words:
            t -= _first(bw, bph)                   # the answer comes quickly after the question
        clips.append((t, wav, 1.0))
        say_words = [{**w, "start": round(w["start"] + t, 3), "end": round(w["end"] + t, 3)} for w in bw]
        voice_end = t + media.duration(wav)
        speakers.append({"who": 1, "start": round(t + _first(bw, bph), 3), "end": round(t + _last(bw, bph), 3)})
        caps.append({"who": 1, "part": "scene", "say": sc["say"], "start": round(t, 3), "end": round(voice_end, 3),
                     "words": say_words, "title": sc.get("title") or sc.get("text") or ""})
        out = {**sc, "start": round(max(grow[1] - 0.2, first - LEAD), 3), "voice_start": round(first, 3),
               "voice_end": round(voice_end, 3)}
        key = ITEM_KEYS.get(sc["type"])
        if key:
            local = [{**w, "start": w["start"] - t} for w in say_words]
            for item, at in zip(out[key], _cue_times(out[key], local, out["start"], t, voice_end)):
                item["at"] = at
        scenes.append(out)
        log(f"  scene {n:02d} {sc['type']:<9} {voice_end - first:5.1f}s  {sc['say'][:60]}...")
        t = voice_end + GAP
        if n - 1 in after:         # a quiz after this scene: B asks, the countdown, B answers
            k = after[n - 1]
            q, said = quizzes[k], []
            for line in (quiz.ask_line(q, k, len(quizzes)), quiz.answer_line(q)):
                wav, qw, qph = _speak(line, cast[1]["voice"], speed, cache, phones=True)
                if said:
                    t = said[-1][1] + quiz.WAIT - _first(qw, qph)
                clips.append((t, wav, 1.0))
                q_words = [{**w, "start": round(w["start"] + t, 3), "end": round(w["end"] + t, 3)} for w in qw]
                s0, s1 = t + _first(qw, qph), t + _last(qw, qph)
                speakers.append({"who": 1, "start": round(s0, 3), "end": round(s1, 3)})
                caps.append({"who": 1, "part": "quiz", "say": line, "start": round(t, 3), "end": round(s1, 3),
                             "words": q_words, "title": "Quiz"})
                said.append((s0, s1))
            quiz_out.append(_quiz_times(q, said[0], said[1]))
            log(f"  quiz {k + 1}     {said[1][1] - said[0][0]:5.1f}s  {q['question']}")
            t = said[1][1] + quiz.HOLD_AFTER + 0.3
    shrink = [round(t - GAP + SHRINK_AFTER, 3), round(t - GAP + SHRINK_AFTER + GROW, 3)]
    outro, t = _room_lines(plan["outro"], cast, shrink[1] + SETTLE, speed, cache, clips, log)
    duration = round(t + TALK_OUTRO, 3)
    # the screen's opening title (in the room, before it grows) and its closing takeaway (as it shrinks back)
    scenes = ([{**title, "start": title_at, "voice_start": title_at, "voice_end": grow[0]}] + scenes +
              [{**last, "start": round(shrink[0] - 0.25, 3), "voice_start": shrink[1], "voice_end": round(t, 3)}])
    for i, sc in enumerate(scenes):
        sc["end"] = scenes[i + 1]["start"] if i + 1 < len(scenes) else duration
    for ln in intro + outro:
        caps.append({"who": ln["speaker"], "part": "room", "say": ln["say"], "start": ln["start"], "end": ln["end"],
                     "words": ln["words"]})
    caps.sort(key=lambda c: c["start"])

    rate = media.SAMPLE_RATE
    buf = np.zeros(int(round(duration * rate)), dtype=np.float32)
    for start, wav, gain in clips:
        clip, _ = sf.read(wav, dtype="float32")
        pos = int(round(start * rate))
        buf[pos:pos + len(clip)] += clip[:len(buf) - pos] * gain
    quiz.sounds(buf, rate, quiz_out)
    sf.write(audio_dir / "voice.wav", buf, rate, subtype="PCM_16")
    timeline = {"style": "hosted", "quiz": quiz_out, "quiz_time": round(sum(q["end"] - q["start"] for q in quiz_out), 3), "title": plan["title"], "app_name": plan.get("app_name", ""),
                "closing": plan.get("closing", ""), "cast": cast, "speed": speed, "duration": duration,
                "lines": intro + outro, "title_at": title_at, "grow": grow, "shrink": shrink, "speakers": speakers,
                "explain": scenes,
                # captions and the studio's list read "scenes": one per spoken part here
                "scenes": [{"start": c["start"], "end": c["end"], "voice_end": c["end"], "say": c["say"],
                            "type": c["part"], "speaker": c["who"], "title": c.get("title", ""), "words": c["words"]}
                           for c in caps]}
    (work_dir / "timeline.json").write_text(json.dumps(timeline, indent=1, ensure_ascii=False), encoding="utf-8")
    log(f"Topic explainer: {len(intro)} + {len(outro)} lines in the room, {len(middle)} scenes full screen, "
        f"{duration:.1f}s in all")
    return timeline
