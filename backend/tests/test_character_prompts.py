from uuid import uuid4

from app.models.character import Character
from app.services.post_service import _build_post_system_prompt
from app.services.prompt_builder import build_system_prompt


def test_catalog_description_is_excluded_from_character_prompts():
    character = Character(
        user_id=uuid4(),
        name="Farera",
        description="**Presentación exclusiva del catálogo.**",
        personality="Conoce muy bien el mar.",
        scenario="Una tormenta se acerca.",
        example_dialogue="{{char}}: La luz está encendida.",
    )

    chat_prompt = build_system_prompt(character)
    post_prompt = _build_post_system_prompt(character)

    assert character.description not in chat_prompt
    assert character.description not in post_prompt
    assert character.personality in chat_prompt
    assert character.personality in post_prompt
    assert character.scenario in chat_prompt
    assert "Farera: La luz está encendida." in chat_prompt
