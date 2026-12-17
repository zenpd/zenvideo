"""Turn script text into what Kokoro actually says, and split it into subtitle/alignment tokens."""

import re
import unicodedata

from num2words import num2words

# The languages a demo can be narrated in. "voices" = the first letter of the Kokoro voices that speak it ("a"/"b": US/UK
# English, "h": Hindi, "f": French); "text" = the rules spoken() uses for numbers and symbols; "kokoro" = the voice
# model's pronunciation language; "font" = a caption/title font that has the script's letters. English with an Indian
# accent is the Hindi voices reading English.
LANGS = {
    "en": {"name": "English (US)", "kokoro": "en-us", "iso": "eng", "voices": "ab", "text": "en", "font": "Segoe UI"},
    "en-us": {"name": "English (US)", "kokoro": "en-us", "iso": "eng", "voices": "ab", "text": "en", "font": "Segoe UI"},
    "en-gb": {"name": "English (UK)", "kokoro": "en-gb", "iso": "eng", "voices": "ab", "text": "en", "font": "Segoe UI"},
    "en-in": {"name": "English (Indian accent)", "kokoro": "en-us", "iso": "eng", "voices": "h", "text": "en",
              "font": "Segoe UI"},
    "hi": {"name": "Hindi", "kokoro": "hi", "iso": "hin", "voices": "h", "text": "hi", "font": "Nirmala UI"},
    "fr": {"name": "French", "kokoro": "fr-fr", "iso": "fra", "voices": "f", "text": "fr", "font": "Segoe UI"},
}
# Number and symbol words per text language. Hindi numbers are left as digits: the voice model reads them in Hindi
# itself (num2words has no Hindi).
_WORDS = {
    "en": {"percent": "percent", "point": "point", "and": "and", "n2w": "en"},
    "fr": {"percent": "pour cent", "point": "virgule", "and": "et", "n2w": "fr"},
    "hi": {"percent": "प्रतिशत", "point": None, "and": "और", "n2w": None},
}


def text_lang(lang: str) -> str:
    return LANGS.get(lang, LANGS["en"])["text"]


_CURRENCY = re.compile(r"\$\s?(\d+)(?:\.(\d{1,2}))?")
_PERCENT = re.compile(r"(\d+(?:\.\d+)?)\s?%")
_DECIMAL = re.compile(r"\b(\d+)\.(\d+)\b")
_INTEGER = re.compile(r"\b\d+\b")
_GROUPED = re.compile(r"\b\d{1,3}(?:,\d{2,3})+\b")                    # 12,533 and the Indian 10,00,000
_FR_GROUPED = re.compile(r"\b\d{1,3}(?:[   ]\d{3})+\b")     # French 12 533
_FR_DECIMAL = re.compile(r"\b(\d+),(\d+)\b")                          # French 8,75


def _dollars(m: re.Match) -> str:
    whole = int(m.group(1))
    words = f"{num2words(whole)} {'dollar' if whole == 1 else 'dollars'}"
    if m.group(2):
        cents = int(m.group(2).ljust(2, "0"))
        if cents:
            words += f" and {num2words(cents)} {'cent' if cents == 1 else 'cents'}"
    return words


def _decimal(m: re.Match, lang: str = "en") -> str:
    w = _WORDS[lang]
    if lang == "fr" and not m.group(2).startswith("0"):       # "huit virgule soixante-quinze"
        return f"{num2words(int(m.group(1)), lang='fr')} virgule {num2words(int(m.group(2)), lang='fr')}"
    n2w = lambda n: num2words(n, lang=w["n2w"])  # noqa: E731
    return f"{n2w(int(m.group(1)))} {w['point']} {' '.join(n2w(int(d)) for d in m.group(2))}"


# Words in capitals said as people say them: most letter by letter (ICICI, NRI, EMI, LLMs - the voice model reads some
# as words: "ICICI" as "icky", "AWS" as "awes"), the letters joined by hyphens so they flow as one word ("A.I." with
# dots made the voice stop after every letter, as at a full stop); the ones people say as a word (AS_WORDS: RAG is
# "rag") as that word. Ordinary words written in capitals for emphasis stay as they are. Captions show them as written
# (unspell). A trailing "s" is read as a plural ("LLMs"), so a possessive ("ICICI's") is captioned "ICICIs".
SPELL = re.compile(r"\b([A-Z]{2,6})(s?)\b")
AS_WORDS = {"RAG", "NASA", "NATO", "SCUBA", "LASER", "RADAR", "SONAR", "UNESCO", "UNICEF", "FIFA", "GIF", "JPEG", "PIN",
            "SIM", "ASAP", "JSON", "YAML", "TOML", "REST", "CRUD", "WASM", "COVID", "OPEC", "CAPTCHA", "DALL", "GAN",
            "LAN", "WAN", "RAM", "ROM", "CAD", "DAG"}
CAPS_WORDS = {"A", "AN", "THE", "AND", "OR", "BUT", "NOT", "NO", "YES", "NEW", "FREE", "NOW", "ALL", "YOU", "YOUR", "FOR",
              "OUR", "GET", "TOP", "BIG", "ONE", "TWO", "WHY", "HOW", "WHAT", "BEST", "FAST", "MORE", "LESS", "DO", "GO",
              "AT", "IN", "ON", "IS", "IT", "TO", "OF", "BE", "WE", "MY", "ME", "SO", "UP", "BY", "AS", "IF", "NEVER",
              "ALWAYS", "ONLY", "MUST", "STOP", "WHEN", "THIS", "THAT", "WITH", "JUST", "VERY", "HERE", "NOTE", "TIP"}


def spell(m: re.Match) -> str:
    """SPELL's replacement: "ICICI" -> "I-C-I-C-I", "LLMs" -> "L-L-M's", "RAG" -> "Rag"."""
    word, plural = m[1], m[2]
    if word in CAPS_WORDS:
        return m[0]
    if word in AS_WORDS:          # in capitals the voice model would spell it: as a word, it says it as one
        return word.capitalize() + plural
    return "-".join(word) + ("'s" if plural else "")         # "L-L-M's": "LLMs", not "L L M S"


def unspell(word: str) -> str:
    """An acronym back as written, for the captions: "L-L-M's," -> "LLMs,", "Rag," -> "RAG,"."""
    word = re.sub(r"^((?:[A-Z]-){1,5}[A-Z])('s)?", lambda m: m[1].replace("-", "") + ("s" if m[2] else ""), word)
    core = re.match(r"^([A-Z][a-z]+?)(s?)(\W*)$", word)
    if core and core[1].upper() in AS_WORDS and core[1] == core[1].capitalize():
        return core[1].upper() + core[2] + core[3]
    return word


def spoken(text: str, lang: str = "en") -> str:
    """What the voice says for this text in this language (a LANGS code): acronyms spelled, numbers and symbols as
    words, emoji and dashes out."""
    lang = text_lang(lang)
    w = _WORDS[lang]
    t = text.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    t = SPELL.sub(spell, t)       # already-spelled text ("A-I", "Rag") is left as it is
    t = t.replace("…", "...")
    t = re.sub(r"\s*[—–]\s*", ", ", t)
    t = "".join(
        c for c in t
        if unicodedata.category(c) not in ("So", "Sk", "Cs", "Co", "Cn") and c not in "️‍"
    )
    if lang == "fr":
        t = _FR_GROUPED.sub(lambda m: re.sub(r"\s", "", m[0]), t)
        t = _PERCENT.sub(lambda m: f"{m.group(1)} {w['percent']}", t)
        t = _FR_DECIMAL.sub(lambda m: _decimal(m, "fr"), t)
    else:
        t = _GROUPED.sub(lambda m: m[0].replace(",", ""), t)
        t = _PERCENT.sub(lambda m: f"{m.group(1)} {w['percent']}", t)
    if lang == "en":
        t = _CURRENCY.sub(_dollars, t)
    if w["n2w"]:
        t = _DECIMAL.sub(lambda m: _decimal(m, lang), t)
        t = _INTEGER.sub(lambda m: num2words(int(m.group(0)), lang=w["n2w"]), t)
    t = t.replace("&", f" {w['and']} ")
    t = re.sub(r"\s+([,.;:!?।])", r"\1", t)
    t = re.sub(r",(\s*,)+", ",", t)
    return " ".join(t.split()).strip(" ,")


def norm(token: str) -> str:
    """A token reduced to its letters and digits, in any script (Hindi vowel signs are kept: they are marks)."""
    return "".join(c for c in unicodedata.normalize("NFC", token.lower()) if unicodedata.category(c)[0] in "LMN")


def tokens(spoken_text: str) -> list[str]:
    out: list[str] = []
    for tok in spoken_text.split():
        if not norm(tok) and out:
            out[-1] += tok
        else:
            out.append(tok)
    return out


def find_phrase(toks: list[str], phrase: str, lang: str = "en") -> int | None:
    """Index of the first token where the (normalized) phrase starts, or None."""
    want = [norm(w) for w in tokens(spoken(phrase, lang)) if norm(w)]
    have = [norm(t) for t in toks]
    if not want:
        return None
    for i in range(len(have) - len(want) + 1):
        if have[i:i + len(want)] == want:
            return i
    return None
