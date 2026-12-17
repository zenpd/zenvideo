"""
The drawn objects the explainer's diagrams show (explainer/web/objects.js draws them): a document, a database, an AI
chip, a magnifier... The planner's model picks one by name for each part of a diagram; a name it makes up, or none,
is guessed here from the part's own words, so every part gets a drawing when one fits (else the player shows its
icon).

    OBJECTS            name -> the words that call for it
    pick(name, text)   the object for a part: the model's when known, else a guess from its text ("" for none)
    drawn()            the names objects.js draws (to check the two lists agree)
"""

import re
from pathlib import Path

OBJECTS = {   # the order matters: the first object whose words fit best wins
    "question": "question ask query asks asked",
    "chat": "chat answer reply message conversation respond response assistant chatbot",
    "documents": "documents files pages sources library manuals knowledge base",
    "document": "document file page pdf report article policy contract text",
    "chunks": "chunk chunks split piece pieces passage passages section sections",
    "database": "database databases store stored storage index records table",
    "vectors": "embedding embeddings vector vectors numbers numeric",
    "search": "search find retrieve retrieval retriever look lookup",
    "ai": "ai model models llm language generate generation generative gpt neural",
    "robot": "agent agents agentic bot robot automat automation",
    "graph": "graph network relationship relationships entities connected",
    "filter": "filter rank ranking rerank re-rank select narrow sort",
    "user": "user customer person employee client",
    "team": "team people staff colleagues teams",
    "warning": "risk problem error errors hallucinate hallucination hallucinations wrong outdated limit limits guess",
    "check": "verify check correct accurate accuracy quality reliable trust",
    "clock": "time hour minute minutes current fresh latest real-time",
    "lock": "private secure security privacy permission permissions",
    "shield": "safe safety protect compliance",
    "money": "cost costs price money saving savings budget fee fees",
    "bank": "bank banking finance financial",
    "building": "company business enterprise organisation organization firm",
    "tower": "server servers datacenter data-center outage overloaded",
    "server": "infrastructure deploy hosting backend rack",
    "cloud": "cloud upload online saas",
    "gear": "process engine pipeline system configure setup",
    "chart": "chart metric metrics analytics growth results performance measure",
    "globe": "web internet global world website",
    "book": "learn learning training knowledge manual guide",
    "bulb": "idea ideas insight understand concept",
    "puzzle": "combine integrate integration together fit",
    "code": "code developer developers api software program",
    "rocket": "launch start scale boost",
    "phone": "mobile phone app apps",
    "layers": "layer layers stack advanced levels",
    "target": "goal target focus precise relevant relevance",
    "link": "link links connect citation citations source reference references",
    "calendar": "date schedule calendar day week",
    "mail": "email mail inbox",
    "lightning": "instant quick quickly",
    "speed": "speed fast faster latency",
    "key": "key access",
    "cart": "shop retail order purchase",
    "folder": "folder organise organize collection",
    "checklist": "checklist steps task tasks list",
    "heart": "health care patient",
    "scale": "compare balance trade-off law legal",
    "star": "best feature features benefit benefits",
}
FROM_ICON = {   # a classic layout's icon -> the object that draws the same thing
    "document": "document", "report": "document", "search": "search", "robot": "robot", "chart": "chart",
    "pie-chart": "chart", "pulse": "chart", "chat": "chat", "conversation": "chat", "clock": "clock", "lock": "lock",
    "shield": "shield", "cloud": "cloud", "globe": "globe", "bank": "bank", "calendar": "calendar", "mail": "mail",
    "lightning": "lightning", "speed": "speed", "key": "key", "cart": "cart", "folder": "folder",
    "puzzle": "puzzle", "filter": "filter", "code": "code", "phone": "phone", "layers": "layers", "heart": "heart",
    "health": "heart", "warning": "warning", "check": "check", "team": "team", "people": "team", "user": "user",
    "bulb": "bulb", "gears": "gear", "settings": "gear", "list": "checklist", "link": "link", "education": "book",
    "briefcase": "building", "calculator": "vectors", "home": "building",
}
WORDS = {name: set(words.split()) for name, words in OBJECTS.items()}
JS = Path(__file__).resolve().parent / "web" / "objects.js"


def guess(text: str) -> str:
    """The object whose words appear most in the text (the earlier one on a tie), or ""."""
    said = set(re.findall(r"[a-z][a-z-]*", (text or "").lower()))
    said |= {w[:-1] for w in said if w.endswith("s")}
    best, score = "", 0
    for name, words in WORDS.items():
        n = len(said & words)
        if n > score:
            best, score = name, n
    return best


def pick(name, text: str = "", icon: str = "") -> str:
    """The object for a part: the model's choice when it is one, else a guess from the text, else its icon's."""
    name = str(name or "").strip().lower()
    if name in OBJECTS:
        return name
    return guess(text) or FROM_ICON.get(icon, "")


def drawn() -> set[str]:
    """The names objects.js draws (its object table's keys)."""
    body = JS.read_text(encoding="utf-8").split("const O = {", 1)[1].split("\n  };", 1)[0]
    return set(re.findall(r"^    ([a-z][a-z0-9-]*):", body, re.M))
