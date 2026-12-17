"""
The topic explainer ("hosted"): the two people sit in their room and open the topic, the wall screen between them
then grows to fill the frame and the explainer's full-screen motion graphics (explainer/web/player.js) take over
while they talk it through in voice-over, and for the last seconds the screen shrinks back into the room, where they
conclude. Made for "what is X" videos of two to three minutes: what it is, why it matters, how it works, an example,
its kinds, when to use it.

  intro    in the room, the company's logo on the wall screen: A says they want to learn about the topic (5-6 s);
           B: "Let's get started" - the topic's name comes up on the screen, which then grows to fill the frame
  scenes   the full-screen explainer: B explains it scene by scene, one idea a scene (5-11 s each), the screen
           showing what is said as it is said; now and then A asks a short question first
  outro    the last 10-15 s back in the room: A sums it up, B concludes; then the end card

One Azure OpenAI call writes all three, then it is checked in code like the other styles: figures and names only from
the narration, the scenes' layouts and cues as the explainer's (explainer.planner.check, which also drops what the
screen would show but nobody says), the room's lines as the conversation's (explainer.dialogue.check_line). A scene
that came out long is split in two, so no slide stays up long.

    plan_hosted(narration, title, cast, target_seconds, log, pace) -> (plan, token usage)
    estimate_seconds(plan) -> the video's length from the words alone
"""

from explainer import objects, planner
from explainer.dialogue import _vary_gestures, check_line, presets_for
from explainer.planner import _cue, _headline, _heard, _said, _text, guess_icon, sentences
from explainer.voice import _split
from ppt.writer import StoryError, _numbers_in, _scrub, _vocab, chat_json

WORDS_PER_SECOND = 2.1     # Kokoro at speed 1.0, the British voices; a plan keeps its explaining voice's own ("pace")
INTRO_WORDS = 16           # the opening lines: about 5-6 s of the logo, then "let's get started"
OUTRO_WORDS = 24           # about 10-15 s with the end card
# the parts of the video with no words (explainer.voice.narrate_hosted): the opening shot, the title held, the screen
# growing and shrinking back, the end card, and the pauses
FIXED = 2.4 + 2.2 + (1.6 + 0.35) + (0.6 + 1.6 + 0.35) + 3.4
TURN = 0.35                # between two lines in the room
BETWEEN = 0.55             # between two scenes
ASK = 0.3                  # between a question and its answer
SCENE_WORDS = 24           # a scene's voice-over, on average (about 8 s): one idea, and a new slide soon
LONG_SCENE = 32            # a scene with more words than this is split in two (a list: LONG_LIST - its items appear
LONG_LIST = 46             # one by one as they are said, so the screen keeps changing)
RUN_WORDS = 80             # a list said over several scenes is joined into one up to this long (then split by items)
MOST = {"steps": 5, "points": 4, "icons": 6, "flow": 5, "hub": 6, "ladder": 5}     # how many items a layout shows (explainer.planner.check)

PROMPT = """You write a short animated explainer video about one topic, hosted by two people (named in "cast") who sit
in a studio with a big wall screen between them. It has three parts:
 1. "intro" (in the studio, exactly 2 lines): A greets B by name and says they want to learn about the topic (e.g.
    "Hi Ethan! I want to learn about RAG today.", max 12 words); B answers warmly and ends with "Let's get started."
    (max 8 words). Nothing about the topic itself yet - the screen then shows its name.
 2. "scenes" (the main part: the screen fills the frame): B explains the topic in a voice-over, scene by scene, while
    motion graphics animate. One idea per scene. In some scenes (at most one in three, never the first) A first asks
    one short question a viewer would have ("And where does the data come from?"), and B's voice-over answers it.
 3. "outro" (the last 10-15 seconds, back in the studio, 2 lines): A sums it up in one line; B gives the conclusion -
    the one thing to remember, or the narration's call to action.
Turn the narration (in "sentences") into it. Return one JSON object:
{
 "title": the topic's name as the video's title (max 6 words, e.g. "What Is RAG?"), "app_name": the topic's or
   product's name (max 4 words),
 "subtitle": one line under the title on the screen (max 10 words),
 "roles": {"A": A's role fitting the topic (max 3 words), "B": B's role (max 3 words)},
 "closing": the end card's one-line conclusion (max 8 words) - not a thank-you,
 "intro": [2 lines {"speaker": "A" or "B", "say": ..., "gesture": GESTURE, "mood": MOOD}],
 "scenes": [exactly [SCENES] scenes in order, each {"ask": A's short question before it (max 10 words) or "", "say":
   B's voice-over for the scene (16-28 words, one idea, in your own words from the narration; a list scene up to 42
   words), and one of these layouts:
[LAYOUTS]
 }],
 "outro": [2 lines like the intro's], about [OUTRO] words in all,
 "conclusion": {"title": the takeaway shown on the screen as they conclude (max 7 words), "subtitle": max 12 words}
}
GESTURE: one of explain, open (open hands, a question or welcome), count (listing things), think, wave (only the
first greeting), none. MOOD: one of neutral, happy, curious, concerned, excited.

How to make it a strong explainer:
- Teach it like a good teacher, in the narration's order: what it is (a one-line definition), why it matters (the
  problem it solves), how it works (the steps), a concrete example from the narration, its kinds or options, when to
  use it. Skip a part the narration does not cover.
- The screen shows exactly what the voice-over says, while it says it: a scene's title and every item are short
  phrases taken from that scene's "say" (its own words), in the order they are said. Never show anything the scene
  does not say, and never say a list without showing it.
- A list said over several sentences - the steps of a process, the kinds of something, its ingredients or benefits -
  is ONE scene (steps, icons or points) whose "say" goes through all of them, each item cued where it is said, so the
  items appear one by one. Never one scene per item, and never a scene showing items its "say" does not mention.
- LENGTH: the scenes' "say" and "ask" together must come to about [WORDS] words (not fewer than [MINWORDS], not more
  than [MAXWORDS]) - the video has a fixed length. Count them. Use the narration's details (its steps, its example,
  its kinds, its reasons) to fill the length, in more scenes rather than longer ones; never pad with filler or
  invented facts.
- Pick the layout that shows what is being said: how it works (something passing from part to part) flow, its parts
  or ingredients hub, its kinds or levels ladder, the example of someone asking and getting an answer chat (its
  question and answer in the voice-over's own words), searching or matching match, a plain sequence steps, benefits
  or features points or icons, a contrast compare, stated numbers stats (or chart for 3+ comparable numbers).
  Never the same layout twice in a row; use at least 5 different layouts.
[VISUAL]
- On screen, few words: short phrases, not sentences; no periods at the end. Call each thing by the same name.
- CUE: 1-4 words copied exactly from this scene's "say", where that item is said - the item appears then. Items
  appear in the order they are said, so list them in that order.
- ICON: one of [ICONS] - the one that fits best; never empty.
- B's voice-over speaks to the viewer; it does not keep saying "as you can see". Short, natural sentences people
  really say; contractions are fine.
- Facts: use ONLY what the narration states. Never invent numbers, customers, prices, results, other people's names
  or company names; never calculate new figures. stats and chart only with numbers the narration says. They call each
  other only by their names in "cast".
- No stage directions, no emojis, no exclamation-mark spam (one or two in the whole video is fine).
- Return only the JSON object."""


SHORT = 0.85     # a script that would come out under this much of the length is filled out (LONGER)
LONGER = """You lengthen the script of a short animated explainer video hosted by two people (given in "script" as JSON,
the same shape you must return). It is too short: its scenes have [HAVE] words of voice-over ("say" and "ask"); they
need about [WORDS] words, in [SCENES] scenes, so the video fills its length. Using ONLY the narration (in
"sentences"): add scenes for the parts of the narration the script leaves out or rushes, in the narration's order -
its steps, its example, its kinds, its reasons - one idea per scene, each "say" 16-28 words. Each scene keeps or gets
a fitting layout (never the same layout twice in a row) that shows exactly what its "say" says, and every item's
"cue" is 1-4 words copied exactly from its scene's "say". Keep "intro", "outro", "title", "app_name", "subtitle",
"roles", "closing" and "conclusion" as they are. Never add facts, numbers or names the narration does not state.
Keep the scenes visual: diagrams (flow, hub, ladder, chat, match) or lists with drawings, a statement at most once in
four scenes. Return the whole JSON object."""


def budget(target_seconds: int, pace: float = WORDS_PER_SECOND) -> tuple[int, int]:
    """The words the scenes can have (their voice-over and questions) and how many scenes, after the room's lines,
    the screen's moves, the end card and the pauses; pace: the explaining voice's words a second."""
    room = (INTRO_WORDS + OUTRO_WORDS) / pace + TURN * 2
    words = (target_seconds - FIXED - room) * pace
    n = max(4, min(24, round(words / SCENE_WORDS)))
    speech = target_seconds - FIXED - room - BETWEEN * n - ASK * n / 3
    return max(60, int(speech * pace)), n


def estimate_seconds(plan: dict) -> float:
    """The video's length from the script's words alone, before anything is voiced."""
    room = plan["intro"] + plan["outro"]
    scenes = [s for s in plan["scenes"] if s.get("say")]
    words = sum(len(x["say"].split()) for x in room) + sum(len(s["say"].split()) + len(s.get("ask", "").split())
                                                          for s in scenes)
    return (FIXED + TURN * max(0, len(room) - 2) + BETWEEN * len(scenes) + ASK * sum(1 for s in scenes if s.get("ask"))
            + words / plan.get("pace", WORDS_PER_SECOND))


def plan_hosted(narration: str, title: str = "", cast: tuple[str, str] | None = None, target_seconds: int = 180,
                log=print, pace: float = WORDS_PER_SECOND) -> tuple[dict, dict]:
    said = sentences(narration)
    if len(" ".join(said).split()) < 20:
        raise StoryError("the narration is too short - give at least a few sentences to explain")
    presets, default = presets_for("hosted")
    cast = tuple(c if c in presets else default[i] for i, c in enumerate(cast or default))
    people = [presets[c] for c in cast]
    words, n = budget(target_seconds, pace)
    prompt = (planner.layouts(PROMPT).replace("[WORDS]", str(words))
              .replace("[SCENES]", f"{max(3, n - 1)}-{n + 1}").replace("[OUTRO]", str(OUTRO_WORDS))
              .replace("[MINWORDS]", str(round(words * 0.9))).replace("[MAXWORDS]", str(round(words * 1.08))))
    payload = {"topic": title or None, "cast": {"A": people[0]["name"], "B": people[1]["name"]},
               "sentences": [{"n": i + 1, "text": s} for i, s in enumerate(said)]}
    plan = usage = None
    for attempt in range(2):     # a reply missing a part (it happens now and then) is asked for once more
        raw, more = chat_json(prompt, payload, "Writing the explainer", log, temperature=0.5)
        usage = _add(usage, more)
        log(f"Explainer written: {more['input_tokens']:,} input + {more['output_tokens']:,} output tokens "
            f"(about ${more['cost_usd']:.4f})")
        try:
            plan = {**check(raw, said, title, cast), "pace": pace}
            break
        except StoryError as e:
            if attempt:
                raise
            log(f"  {e} - asking again")
    for _ in range(2):        # a script well under the length is given back once or twice to be filled out
        if estimate_seconds(plan) >= target_seconds * SHORT:
            break
        have = sum(len(sc["say"].split()) + len(sc.get("ask", "").split()) for sc in plan["scenes"])
        log(f"The script has {have} words in its scenes (about {estimate_seconds(plan):.0f}s) - asking for about "
            f"{words} to fill {target_seconds}s")
        prompt = (LONGER.replace("[HAVE]", str(have)).replace("[WORDS]", str(words))
                  .replace("[SCENES]", f"{max(3, n - 1)}-{n + 1}"))
        more_raw, more = chat_json(prompt, {"sentences": payload["sentences"], "script": raw}, "Lengthening the script",
                                   log, temperature=0.4)
        usage = _add(usage, more)
        try:
            longer = {**check(more_raw, said, title, cast), "pace": pace}
        except StoryError:
            break
        if estimate_seconds(longer) <= estimate_seconds(plan):
            break
        raw, plan = more_raw, longer
    fit(plan, target_seconds, log)
    return plan, usage


def _add(a: dict | None, b: dict) -> dict:
    return b if a is None else {**a, **{k: round(a[k] + b[k], 6) for k in ("input_tokens", "output_tokens", "cost_usd")}}


ITEMS = {"points": ("items", 2), "stats": ("stats", 1), "steps": ("steps", 3), "compare": ("rows", 2),
         "icons": ("items", 3), "flow": ("nodes", 3), "hub": ("spokes", 3), "ladder": ("levels", 2),
         "chat": ("messages", 2), "match": ("items", 3), "overload": ("items", 2)}     # a layout's items and how few it can show
WHOLE = ("chat", "match", "hub", "overload")     # one picture: never split in two (a chat without its question makes no sense)
LONG_DIAGRAM = 60                    # a diagram builds up as it is said, so it may run longer than a list


RAW_ITEMS = {"points": ("items", "text"), "icons": ("items", "label"), "steps": ("steps", "name"),
             "compare": ("rows", "after"), "flow": ("nodes", "label"), "hub": ("spokes", "label"),
             "ladder": ("levels", "label")}      # where a layout's items are in the model's reply, and their words


def gather(raw_scenes: list) -> list:
    """A list said over several scenes (the model often gives the steps of a process one scene each) becomes one
    scene: while a list scene shows items its voice-over does not say yet and the next scene says them, that next
    scene's voice-over joins it (up to LONG_LIST words), so the items appear one by one as each is said."""
    out = [dict(s) for s in raw_scenes if isinstance(s, dict)]
    k = 0
    while k + 1 < len(out):      # a run of scenes with the same list layout, an item or two each: one scene
        sc, nxt = out[k], out[k + 1]
        key = RAW_ITEMS.get(sc.get("type"), (None,))[0]
        both = [i for x in (sc, nxt) for i in x.get(key) or [] if isinstance(i, dict)] if key else []
        joined = f"{sc.get('say', '')} {nxt.get('say', '')}".strip()
        if key and nxt.get("type") == sc.get("type") and sc["type"] in MOST and len(both) <= MOST[sc["type"]] \
                and len(joined.split()) <= RUN_WORDS:
            sc["say"] = joined
            sc[key] = both
            del out[k + 1]           # its question, if any, goes: the list is said in one go
        else:
            k += 1
    k = 0
    while k < len(out):
        sc = out[k]
        key, word = RAW_ITEMS.get(sc.get("type"), (None, None))
        items = [i for i in sc.get(key) or [] if isinstance(i, dict)] if key else []
        while items and k + 1 < len(out):
            say, nxt = str(sc.get("say") or ""), out[k + 1]
            text = lambda i: f"{i.get(word) or ''} {i.get('text') or ''}"   # noqa: E731
            missing = [i for i in items if not (i.get("cue") and _cue(i["cue"], say)) and not _heard(text(i), say)]
            nsay = str(nxt.get("say") or "")
            said_next = any((i.get("cue") and _cue(i["cue"], nsay)) or _heard(text(i), nsay) for i in missing)
            if not missing or not said_next or nxt.get("ask") or len(f"{say} {nsay}".split()) > LONG_LIST:
                break
            sc["say"] = f"{say} {nsay}".strip()
            del out[k + 1]
        k += 1
    return out


def split_long(sc: dict) -> list[dict]:
    """A scene whose voice-over runs long, in two at the sentence end nearest its middle (each at least five words),
    so the screen changes while it is said: the half where its items are said keeps the layout, the other half shows
    its own first sentence as a statement. A scene whose items are said in both halves stays whole."""
    key = ITEMS.get(sc["type"], (None,))[0]
    long = LONG_DIAGRAM if sc["type"] in planner.DIAGRAMS else LONG_LIST if key else LONG_SCENE
    if len(sc["say"].split()) <= long or sc["type"] in WHOLE:
        return [sc]
    halves = _split(sc["say"])
    if len(halves) < 2 or min(len(h.split()) for h in halves) < 10:      # never a slide for a few words
        return [sc]
    first, second = halves
    statement = lambda say: {"type": "statement", "say": say, "text": _headline(say), "highlight": "",  # noqa: E731
                             "icon": guess_icon(say), "object": objects.guess(say) or "bulb"}
    if not key:          # a statement or a quote: its own text over the half that says it, the other half's own
        text = sc.get("text") or ""
        if _heard(text, second) and not _heard(text, first):
            return [{**statement(first), **({"ask": sc["ask"]} if sc.get("ask") else {})},
                    {**{k: v for k, v in sc.items() if k != "ask"}, "say": second}]
        return [{**sc, "say": first}, statement(second)]
    items = sc.get(key) or []
    in_first = [i for i in items if i.get("cue") and _cue(i["cue"], first)]
    in_second = [i for i in items if i.get("cue") and _cue(i["cue"], second)]
    if not in_second:
        return [{**sc, "say": first}, statement(second)]
    if not in_first:
        return [{**statement(first), **({"ask": sc["ask"]} if sc.get("ask") else {})},
                {**{k: v for k, v in sc.items() if k != "ask"}, "say": second}]
    least = ITEMS[sc["type"]][1]
    rest = [i for i in items if i not in in_second]          # (items without a cue stay with the first half)
    if len(rest) >= least and len(in_second) >= least:     # a long list: the same slide in two, each with its items
        return [{**sc, "say": first, key: rest}, {**{k: v for k, v in sc.items() if k != "ask"}, "say": second,
                                                   key: in_second}]
    return [sc]


def check(raw: dict, said: list[str], title: str, cast: tuple[str, str]) -> dict:
    """The script made safe: the room's lines as the conversation's, the scenes as the explainer's (each with
    B's voice-over, and A's question if it has one; long ones split), and the screen's opening title and closing
    takeaway."""
    narration = " ".join(said)
    numbers = _numbers_in(narration)
    presets, _ = presets_for("hosted")
    people = [presets[c] for c in cast]
    app_name = title or _text(raw.get("app_name"), 4)
    vocab = _vocab(narration, title, app_name, people[0]["name"], people[1]["name"])
    fact = lambda v, n=0: _scrub(_text(v, n), numbers, vocab, title_case=True)   # noqa: E731
    names = {people[0]["name"].lower(): "A", people[1]["name"].lower(): "B", "a": "A", "b": "B"}

    def lines(part: str) -> list[dict]:
        given = [{**ln, "speaker": names.get(str(ln.get("speaker", "")).strip().lower(), ln.get("speaker"))}
                 for ln in raw.get(part) or [] if isinstance(ln, dict)]      # a speaker given by name is A or B
        out = [x for ln in given if (x := check_line(ln, numbers, vocab, fact))][:3]
        for x in out:
            x.pop("screen", None)
            x["say"] = " ".join(x["say"].split()[:28])
        return out

    intro, outro = lines("intro"), lines("outro")
    if not intro or not outro:
        raise StoryError("the explainer came back without its opening or closing lines - try again")
    if intro[-1]["speaker"] != 1:        # B starts it: "Let's get started"
        intro.append({"speaker": 1, "say": "Sure. Let's get started.", "gesture": "point", "mood": "happy"})
    elif "start" not in intro[-1]["say"].lower():
        intro[-1]["say"] = intro[-1]["say"].rstrip() + " Let's get started."
    if outro[-1]["speaker"] != 1:        # B concludes (their line may not have passed the fact check)
        concl = raw.get("conclusion") if isinstance(raw.get("conclusion"), dict) else {}
        closing = fact(concl.get("title"), 8) or fact(raw.get("closing"), 9) or app_name
        outro.append({"speaker": 1, "say": f"Exactly. {closing}." if closing else "Exactly.", "gesture": "explain",
                      "mood": "happy"})
    _vary_gestures(intro + outro)
    for k, ln in enumerate(intro):
        if ln["gesture"] == "wave" and k:
            ln["gesture"] = "open"
    intro[-1]["gesture"] = "point"       # at the screen, as the topic's name comes up on it
    middle = planner.check({"title": raw.get("title"), "app_name": raw.get("app_name"),
                            "scenes": gather(raw.get("scenes") or [])},
                           said, title, "tighten", bookends=False)["scenes"]
    middle = [part for s in middle if s["type"] not in ("title", "closing") for part in split_long(s)]
    if len(middle) < 2:
        raise StoryError("the explainer came back with too few scenes - try again")
    middle[0].pop("ask", None)           # B has just said "let's get started": the first scene is theirs
    concl = raw.get("conclusion") if isinstance(raw.get("conclusion"), dict) else {}
    head = _text(raw.get("title"), 7) or app_name or "Explainer"
    scenes = ([{"type": "title", "say": "", "kicker": "", "title": head, "subtitle": fact(raw.get("subtitle"), 12)}]
              + middle +
              [{"type": "closing", "say": "", "title": fact(concl.get("title"), 8) or app_name or head,
                "subtitle": fact(concl.get("subtitle"), 14), "cta": ""}])
    roles = raw.get("roles") if isinstance(raw.get("roles"), dict) else {}
    cast_out = [{**people[i], "id": cast[i], "role": fact(roles.get("AB"[i]), 3) or ("Host", "Expert")[i]}
                for i in range(2)]
    closing = fact(raw.get("closing"), 9)
    return {"style": "hosted", "title": head, "app_name": app_name, "cast": cast_out, "intro": intro,
            "scenes": scenes, "outro": outro, "closing": closing or _said(app_name, narration) or app_name}


def fit(plan: dict, target_seconds: int, log=print) -> None:
    """A script that would run more than 8% over the length is cut in code: the scenes' voice-over keeps its first
    whole sentences and the middle scenes go first (explainer.planner.fit_scenes); the room's lines and the screen's
    title and takeaway stay."""
    if estimate_seconds(plan) <= target_seconds * 1.08:
        log(f"Script: {len(plan['scenes']) - 2} scenes, about {estimate_seconds(plan):.0f}s")
        return
    pace = plan.get("pace", WORDS_PER_SECOND)
    middle = {"scenes": plan["scenes"][1:-1]}
    words = sum(len(s["say"].split()) for s in middle["scenes"])
    rest = estimate_seconds(plan) - words / pace                      # everything but the scenes' voice-over
    allowed = max(60.0, (target_seconds - rest) * pace)               # the words that fit
    n = len(middle["scenes"])
    planner.fit_scenes(middle, round(planner.PAUSES + planner.BETWEEN * (n - 1) + allowed / planner.WORDS_PER_SECOND), log)
    plan["scenes"] = plan["scenes"][:1] + middle["scenes"] + plan["scenes"][-1:]
    log(f"Script: {len(middle['scenes'])} scenes, about {estimate_seconds(plan):.0f}s")
