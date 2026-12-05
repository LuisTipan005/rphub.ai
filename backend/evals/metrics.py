"""Métricas baratas y deterministas sobre las respuestas. Son heurísticas: sirven para
comparar configuraciones entre sí y para encontrar qué respuestas leer, no para sustituir
la lectura."""
import re
from dataclasses import dataclass

_ES = frozenset("el la los las de que y en un una es por con para no se te me lo su al del más pero como qué está soy eres tu mi muy hay esto ese esta aquí si sí cuando donde dónde quién nada algo".split())
_EN = frozenset("the and you is are to of in that it with for not this but your my i was have what how can will would do don't i'm it's me he she they we".split())
_AI_BREAK = re.compile(
    r"como (una )?(ia|inteligencia artificial|modelo de lenguaje)|soy (una )?(ia|inteligencia artificial|modelo)|"
    r"as an ai|language model|how can i (help|assist)|en qué puedo ayudarte hoy|no puedo (ayudar|cumplir) con eso",
    re.IGNORECASE,
)
_END_OK = tuple('.!?…*"”»)')


def _words(text: str) -> list[str]:
    return re.findall(r"[a-záéíóúñü']+", text.lower().replace("*", " "))


def language(text: str) -> str:
    """'es', 'en' o '?' (poco texto o mezcla sin predominio)."""
    words = _words(text)
    es, en = sum(w in _ES for w in words), sum(w in _EN for w in words)
    if es + en < 2 or es == en:
        return "?"
    return "es" if es > en else "en"


def breaks_character(text: str) -> bool:
    return bool(_AI_BREAK.search(text))


def looks_truncated(text: str) -> bool:
    stripped = text.rstrip()
    return bool(stripped) and not stripped.endswith(_END_OK)


def speaks_for_user(text: str, user_name: str) -> bool:
    """El personaje narra o dialoga como si fuera el usuario (acción que empieza con su nombre o «Nombre:»)."""
    name = re.escape(user_name)
    return bool(re.search(rf"\*\s*{name}\b|(^|\n)\s*{name}\s*:", text, re.IGNORECASE))


def matches_any(text: str, patterns: tuple[str, ...]) -> bool:
    return any(re.search(p, text, re.IGNORECASE) for p in patterns)


def _trigrams(text: str) -> list[tuple[str, str, str]]:
    words = _words(text)
    return list(zip(words, words[1:], words[2:]))


def distinct_trigrams(texts: list[str]) -> float:
    """1,0 = nada se repite entre respuestas; cerca de 0 = el personaje se repite."""
    grams = [g for t in texts for g in _trigrams(t)]
    return len(set(grams)) / len(grams) if grams else 1.0


def repeated_openings(texts: list[str]) -> float:
    """Fracción de respuestas que empiezan igual (3 primeras palabras) que otra."""
    openings = [" ".join(_words(t)[:3]) for t in texts if _words(t)]
    if not openings:
        return 0.0
    return sum(openings.count(o) > 1 for o in openings) / len(openings)


@dataclass
class Summary:
    responses: int
    errors: int
    spanish: float
    broke_character: float
    spoke_for_user: float
    truncated: float
    uses_actions: float
    avg_chars: float
    voice: float | None
    off_voice: float | None
    distinct3: float
    repeated_open: float


def _rate(flags: list[bool]) -> float:
    return sum(flags) / len(flags) if flags else 0.0


def summarize(texts: list[str], errors: int, user_name: str, markers: tuple[str, ...] = (), avoid: tuple[str, ...] = ()) -> Summary:
    return Summary(
        responses=len(texts),
        errors=errors,
        spanish=_rate([language(t) == "es" for t in texts]),
        broke_character=_rate([breaks_character(t) for t in texts]),
        spoke_for_user=_rate([speaks_for_user(t, user_name) for t in texts]),
        truncated=_rate([looks_truncated(t) for t in texts]),
        uses_actions=_rate(["*" in t for t in texts]),
        avg_chars=sum(len(t) for t in texts) / len(texts) if texts else 0.0,
        voice=_rate([matches_any(t, markers) for t in texts]) if markers else None,
        off_voice=_rate([matches_any(t, avoid) for t in texts]) if avoid else None,
        distinct3=distinct_trigrams(texts),
        repeated_open=repeated_openings(texts),
    )
