"""Deterministic selection shared by the editor and chat."""

import re
import unicodedata
from dataclasses import dataclass

from app.schemas.lorebook_entry_schema import ActivationMode, LorebookTrace

MAX_SCAN_DEPTH = 10
CONTEXT_LIMIT = 6000


@dataclass(frozen=True)
class Candidate:
    entry_id: str
    lorebook_name: str
    title: str
    content: str
    keywords: str | None
    priority: int
    enabled: bool
    activation_mode: ActivationMode
    scan_depth: int


def normalize(text: str) -> str:
    return "".join(char for char in unicodedata.normalize("NFD", text.casefold()) if not unicodedata.combining(char))


def select_entries(candidates: list[Candidate], messages: list[str]) -> tuple[list[dict], list[LorebookTrace]]:
    recent = [normalize(message) for message in reversed(messages[-MAX_SCAN_DEPTH:])]
    ordered = sorted(candidates, key=lambda entry: (entry.activation_mode != "always", -entry.priority))
    included = []
    trace = []
    remaining = CONTEXT_LIMIT

    for entry in ordered:
        if not entry.enabled or not entry.content.strip():
            continue

        keyword, message_offset = None, None
        if entry.activation_mode == "keywords":
            patterns = [
                (key.strip(), re.compile(r"(?<!\w)" + re.escape(normalize(key.strip())) + r"(?!\w)"))
                for key in (entry.keywords or "").split(",")
                if key.strip() and normalize(key.strip()).strip()
            ]
            for offset, message in enumerate(recent[:entry.scan_depth]):
                keyword = next((key for key, pattern in patterns if pattern.search(message)), None)
                if keyword is not None:
                    message_offset = offset
                    break
            if keyword is None:
                continue

        cost = len(entry.content) + 2  # prompt delimiter
        fits = cost <= remaining
        if fits:
            remaining -= cost
            included.append({"entry_id": entry.entry_id, "content": entry.content, "priority": entry.priority})
        trace.append(LorebookTrace(
            entry_id=entry.entry_id,
            lorebook_name=entry.lorebook_name,
            title=entry.title or "Entrada sin nombre",
            mode=entry.activation_mode,
            keyword=keyword,
            message_offset=message_offset,
            outcome="included" if fits else "context_limit",
        ))

    return included, trace
