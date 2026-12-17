"""
Quick quizzes in a two-person video (optional, the studio's "Quiz" switch): two or three simple questions asked
between the topic's parts, to check the viewer is following. B (the one who explains) asks it to camera, four options
come up, a countdown gives the viewer WAIT seconds to think, then B says the right answer and why, and it lights up.

One small Azure OpenAI call writes them from the finished script (not the narration: a question only about what the
viewer has just heard), then they are checked in code: the right answer said in the script before the quiz, only
stated figures and known names, four distinct short options, spaced out, never before the first explanation or after
the close. They are kept in plan.json ("quiz"), so switching the quiz off and on again costs nothing.

    make(plan, narration, target_seconds, log) -> (quizzes, token usage)
    parts(plan) -> the script's parts a quiz can follow (the conversation's lines, the topic explainer's scenes)
    ask_line(q, k, n) / answer_line(q) -> what B says
"""

from explainer.planner import _mostly_heard, _text
from ppt.writer import StoryError, _numbers_in, _scrub, _vocab, chat_json

WAIT = 5.5            # the viewer's time to think, between the question and its answer
SHOW_BEFORE = 0.35    # the quiz card comes up this long before the question is said
HOLD_AFTER = 1.4      # it stays this long after the answer is said
OPTION_WORDS = 6
QUESTION_WORDS = 16
WHY_WORDS = 18
LEADS = ("Quick quiz!", "Here's another quick question.", "One last question.")

PROMPT = """You add [N] quick quiz questions to the script of a short explainer video, to check that the viewer has
understood. The script is in "parts" (numbered, in order). Each question is asked right after one part, to the viewer,
and the viewer gets a few seconds to pick one of four options before the answer is given.
Return one JSON object: {"quiz": [[N] items in order, each {
  "after": the number of the part after which it is asked - its answer must already have been said in that part or
    before it,
  "question": a simple question about one key idea (max 14 words, ends with "?") - what something is, what it does,
    which step comes first, what it is for; never a trick question, never about a small detail or a number,
  "options": 4 short answers (max 6 words each, no "all of the above"): exactly ONE is right by the script, the other
    three are plausible but clearly wrong by the script - often other things the script names, in the wrong role,
  "answer": the index (0-3) of the right option,
  "why": one short sentence saying why it is right, in the script's own words (max 16 words)
}]}
Rules:
- Spread them out: the first after about a third of the parts, the last before the final two parts, at least [GAP]
  parts between two questions.
- Use ONLY the script's facts, names and words. Never invent numbers, products or names.
- Plain, friendly words a newcomer understands. Return only the JSON object."""


def count(target_seconds: int) -> int:
    """How many quizzes a video gets: two in a short one, three from two and a half minutes."""
    return 3 if target_seconds >= 150 else 2


def parts(plan: dict) -> list[str]:
    """The script's parts a quiz can follow, in order: the topic explainer's scenes (question and voice-over), or the
    conversation's lines."""
    if plan.get("style") == "hosted":
        return [f"{s.get('ask', '')} {s['say']}".strip() for s in plan["scenes"][1:-1]]
    names = [c["name"] for c in plan["cast"]]
    return [f"{names[ln['speaker']]}: {ln['say']}" for ln in plan["lines"]]


def make(plan: dict, narration: str, target_seconds: int, log=print) -> tuple[list[dict], dict]:
    script = parts(plan)
    n = count(target_seconds)
    gap = 2 if len(script) >= 12 else 1
    prompt = PROMPT.replace("[N]", str(n + 1)).replace("[GAP]", str(gap))     # one spare: some may not pass the checks
    payload = {"topic": plan.get("title"), "parts": [{"n": i + 1, "text": p} for i, p in enumerate(script)]}
    raw, usage = chat_json(prompt, payload, "Writing the quiz", log, temperature=0.3)
    log(f"Quiz written: {usage['input_tokens']:,} input + {usage['output_tokens']:,} output tokens "
        f"(about ${usage['cost_usd']:.4f})")
    out = check(raw, plan, narration, n, gap)
    if not out:
        raise StoryError("none of the quiz questions passed the checks - try again")
    log(f"{len(out)} quiz questions: " + " | ".join(q["question"] for q in out))
    return out, usage


def check(raw: dict, plan: dict, narration: str, n: int, gap: int) -> list[dict]:
    """The quizzes made safe (see the module's notes); at most n, in the script's order."""
    script = parts(plan)
    numbers = _numbers_in(narration)
    vocab = _vocab(narration, plan.get("title", ""), plan.get("app_name", ""), *[c["name"] for c in plan["cast"]])
    fact = lambda v, words: _scrub(_text(v, 0), numbers, vocab) if len(_text(v).split()) <= words else ""  # noqa: E731
    first = max(1, round(len(script) * 0.25))        # not before the topic has been explained a little
    last = len(script) - (2 if plan.get("style") != "hosted" else 1)     # never in the close
    out: list[dict] = []
    for q in (raw.get("quiz") or [] if isinstance(raw, dict) else []):
        if not isinstance(q, dict):
            continue
        try:
            after, answer = int(q.get("after")) - 1, int(q.get("answer"))
        except (TypeError, ValueError):
            continue
        question = fact(q.get("question"), QUESTION_WORDS).strip()
        options = [fact(o, OPTION_WORDS).strip().rstrip(".") for o in (q.get("options") or [])]
        if not (first <= after < last and question.endswith("?") and len(options) == 4 and all(options)
                and 0 <= answer < 4 and len({o.lower() for o in options}) == 4):
            continue
        heard = " ".join(script[:after + 1])
        if not _mostly_heard(options[answer], heard, 0.6):        # the right answer was said before it is asked
            continue
        why = fact(q.get("why"), WHY_WORDS).strip()
        why = why if why and _mostly_heard(why, heard, 0.5) else ""
        if why and why[-1] not in ".!?":
            why += "."
        if out and after - out[-1]["after"] <= gap:
            continue
        out.append({"after": after, "question": question, "options": options, "answer": answer, "why": why})
    out = out[:n]
    for k, q in enumerate(out):              # the right answer in a different place each time (the model likes B)
        to = (2, 0, 3, 1)[k % 4]
        right = q["options"][q["answer"]]
        q["options"][q["answer"]], q["options"][to] = q["options"][to], right
        q["answer"] = to
    return out


def ask_line(q: dict, k: int, n: int) -> str:
    """What B says to ask quiz k of n."""
    lead = LEADS[0] if k == 0 else LEADS[2] if k == n - 1 and n > 2 else LEADS[1]
    return f"{lead} {q['question']}"


def answer_line(q: dict) -> str:
    """What B says after the countdown: the answer, and why."""
    return f"The answer is: {q['options'][q['answer']]}. {q['why']}".strip()     # its case as written: names stay


def tick(rate: int, high: bool = False):
    """A soft clock tick (the countdown) or a two-note chime (the answer), made here: no sound files."""
    import numpy as np
    if high:
        t = np.arange(int(rate * 0.55)) / rate
        tone = (np.sin(2 * np.pi * 880 * t) * (t < 0.16) + np.sin(2 * np.pi * 1318.5 * t) * (t >= 0.14))
        return (tone * np.exp(-6 * np.maximum(0, t - 0.14)) * 0.12).astype(np.float32)
    t = np.arange(int(rate * 0.06)) / rate
    return (np.sin(2 * np.pi * 1600 * t) * np.exp(-t * 90) * 0.10).astype(np.float32)


def sounds(buf, rate: int, quizzes: list[dict]) -> None:
    """The countdown's ticks, one a second, and the chime as the answer lights up, into the voice track."""
    for q in quizzes:
        k = 0
        while q["wait"][0] + k + 0.5 < q["wait"][1]:
            clip, pos = tick(rate), int(round((q["wait"][0] + k) * rate))
            buf[pos:pos + len(clip)] += clip[:max(0, len(buf) - pos)]
            k += 1
        clip, pos = tick(rate, high=True), int(round(q["wait"][1] * rate))
        buf[pos:pos + len(clip)] += clip[:max(0, len(buf) - pos)]

