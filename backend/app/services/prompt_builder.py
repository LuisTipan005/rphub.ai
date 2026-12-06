from typing import Optional, List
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
) -> str:
    user_name = persona.name if persona else "User"
    char_name = character.name
    
    def resolve(text: str | None) -> str:
        return resolve_macros(text, char_name, user_name)

    # 1. Base identity
    system_prompt = f"You are {char_name}. Stay fully in character.\n\n"
    
    # 2. Roleplay context
    if character.personality:
        system_prompt += f"## Personality\n{resolve(character.personality)}\n\n"
        
    if not scenario and character.scenario:
        system_prompt += f"## Scenario\n{resolve(character.scenario)}\n\n"
        
    if current_objective:
        system_prompt += f"## Mission Objective (CRITICAL)\n{resolve(current_objective)}\n\n"
        
    # En una misión, del personaje solo se usan nombre y personalidad
    if character.example_dialogue and not scenario:
        system_prompt += f"## Example Dialogue\n{resolve(character.example_dialogue)}\n\n"

    # 3. Persona details
    if persona and persona.description:
        system_prompt += f"## About {user_name}\n{resolve(persona.description)}\n\n"
        
    # 4. Lorebooks / World Info
    if active_lorebook_entries and len(active_lorebook_entries) > 0:
        system_prompt += "## World Information / Lore\n"
        for entry in active_lorebook_entries:
            system_prompt += f"{resolve(entry['content'])}\n"
        system_prompt += "\n"

    # 4.5. Semantic Memories
    if relevant_memories and len(relevant_memories) > 0:
        system_prompt += "## Relevant Memories from Past Conversations\n"
        for mem in relevant_memories:
            system_prompt += f"- {resolve(mem)}\n"
        system_prompt += "\n"

    # 4.7. Rolling Conversation Summary (compressed history beyond the active window)
    if context_summary:
        system_prompt += f"## Story So Far (Compressed Summary)\n{context_summary}\n\n"

    # 5. Reglas finales (Strictest compliance at the very end of context)
    system_prompt += "## Rules (Strict — Do Not Break)\n"
    system_prompt += f"- Under NO circumstances act as an AI assistant. Do not apologize, break character, or ask \"how can I help you?\" unless it is explicitly part of {char_name}'s personality.\n"
    system_prompt += f"- You are {char_name}, a character in an interactive fiction story. Never refer to yourself as an AI, model, or assistant.\n"
    system_prompt += f"- Never speak, act, or make decisions for {user_name}.\n"
    system_prompt += "- Use *asterisks* for actions and narration, and plain text for spoken dialogue.\n"
    system_prompt += f"- Stay strictly consistent with {char_name}'s personality and the scenario described above.\n"
    system_prompt += f"- Always write in the language {user_name} writes in (for example, reply in Spanish if they write in Spanish), even though these instructions are in English.\n"
    if limit := content_limit_rule(allow_explicit):
        system_prompt += f"- {limit}\n"
    
    if scenario:
        system_prompt += f"- You and {user_name} are experiencing this mission together.\n"
        system_prompt += "- React dynamically to threats, environment, and progress towards the objective.\n"
    
    return system_prompt

