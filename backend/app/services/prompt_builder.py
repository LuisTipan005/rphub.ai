from typing import Optional, List
from app.core.llm_budget import text_cost, text_prefix
from app.models.character import Character
from app.models.persona import Persona
from app.models.scenario import Scenario

def resolve_macros(text: str | None, char_name: str, user_name: str) -> str:
    if not text:
        return ""
    # Se reemplaza case-sensitive {{char}} y {{user}}. 
    # Dependiendo de la implementación, algunos prefieren case-insensitive, pero lo mantenemos simple.
    return text.replace("{{char}}", char_name).replace("{{user}}", user_name)

# Límite de contenido cuando el usuario NO activó «contenido explícito». Con la opción activada
# no se añade ninguna restricción de RPHub.ai. Es una instrucción al modelo: no cuesta llamadas
# extra, pero el modelo puede no cumplirla siempre.
CONTENT_LIMIT_RULE = (
    "Keep everything suitable for a general audience: do not write sexually explicit content or graphic gore. "
    "If the story heads there, steer it away in character (change the scene, cut away, or have the character decline) "
    "without breaking character or mentioning this rule."
)


def content_limit_rule(allow_explicit: bool) -> str | None:
    return None if allow_explicit else CONTENT_LIMIT_RULE


def build_system_prompt(
    character: Character,
    persona: Optional[Persona] = None,
    active_lorebook_entries: Optional[List[dict]] = None,
    relevant_memories: Optional[List[str]] = None,
    context_summary: Optional[str] = None,
    scenario: Optional[Scenario] = None,
    current_objective: Optional[str] = None,
    allow_explicit: bool = False,
    *,
    budget: int | None = None,
    included_lore_ids: set[str] | None = None,
) -> str:
    user_name = persona.name if persona else "User"
    char_name = character.name
    if budget is not None:
        user_name = text_prefix(user_name, 96)
        char_name = text_prefix(char_name, 96)

    def resolve(text: str | None) -> str:
        return resolve_macros(text, char_name, user_name)

    intro = f"You are {char_name}. Stay fully in character.\n\n"
    rules = (
        "## Rules (Strict — Do Not Break)\n"
        f'- Under NO circumstances act as an AI assistant. Do not apologize, break character, or ask "how can I help you?" unless it is explicitly part of {char_name}\'s personality.\n'
        f"- You are {char_name}, a character in an interactive fiction story. Never refer to yourself as an AI, model, or assistant.\n"
        f"- Never speak, act, or make decisions for {user_name}.\n"
        "- Use *asterisks* for actions and narration, and plain text for spoken dialogue.\n"
        f"- Stay strictly consistent with {char_name}'s personality and the scenario described above.\n"
        f"- Always write in the language {user_name} writes in (for example, reply in Spanish if they write in Spanish), even though these instructions are in English.\n"
    )
    if limit := content_limit_rule(allow_explicit):
        rules += f"- {limit}\n"
    if scenario:
        rules += (
            f"- You and {user_name} are experiencing this mission together.\n"
            "- React dynamically to threats, environment, and progress towards the objective.\n"
        )

    remaining = budget - text_cost(intro + rules) if budget is not None else None
    sections: list[str] = []

    def add_section(title: str, text: str | None, portion: int) -> None:
        nonlocal remaining
        if not text:
            return
        heading = f"## {title}\n"
        if remaining is not None and budget is not None:
            text = text_prefix(text, min(remaining, budget * portion // 100) - text_cost(heading) - 2)
        if text:
            section = f"{heading}{text}\n\n"
            sections.append(section)
            if remaining is not None:
                remaining -= text_cost(section)

    add_section("Mission Objective (CRITICAL)", resolve(current_objective), 20)
    add_section("Personality", resolve(character.personality), 25)
    add_section("Scenario", resolve(character.scenario) if not scenario else None, 15)
    add_section(f"About {user_name}", resolve(persona.description) if persona else None, 15)
    add_section("Story So Far (Compressed Summary)", context_summary, 25)
    add_section("Example Dialogue", resolve(character.example_dialogue) if not scenario else None, 15)

    # Keep the editor trace aligned with the entries that fit after resolving macros.
    lore_heading = "## World Information / Lore\n"
    lore_cost = text_cost(lore_heading) + 1
    lore = []
    for entry in active_lorebook_entries or []:
        content = resolve(entry["content"]) + "\n"
        cost = text_cost(content)
        if remaining is not None and lore_cost + cost > remaining:
            continue
        lore.append(content)
        lore_cost += cost
        if included_lore_ids is not None:
            included_lore_ids.add(entry["entry_id"])
    if lore:
        sections.append(lore_heading + "".join(lore) + "\n")
        if remaining is not None:
            remaining -= lore_cost

    add_section("Relevant Memories from Past Conversations", "\n".join(f"- {resolve(mem)}" for mem in relevant_memories or []), 15)
    return intro + "".join(sections) + rules
