import uuid as uuid_lib
from sqlmodel import Session
from app.core.llm_models import DEFAULT_CHAT_MODEL
from app.models.character import Character
from app.models.persona import Persona
from app.models.post import Post, PostTypeEnum
from app.models.post_comment import PostComment
from app.services.llm_client import generate_character_response
from app.services import user_service
from app.services.prompt_builder import content_limit_rule, resolve_macros
from app.repositories import chat_repository, chroma_repository, message_repository, user_repository
from app.core.exceptions import NoConversationHistoryException


def _content_section(session: Session, user_id: uuid_lib.UUID) -> str:
    """Límite de contenido según la preferencia del usuario; vacío si activó el contenido explícito."""
    limit = content_limit_rule(user_service.is_explicit_content_allowed(session, user_id))
    return f"\n## Content\n{limit}\n" if limit else ""


def _build_post_system_prompt(character: Character) -> str:
    """Build a minimal in-character system prompt for social post generation."""
    prompt = f"You are {character.name}. Stay fully in character.\n\n"
    if character.personality:
        prompt += f"## Personality\n{resolve_macros(character.personality, character.name, 'User')}\n\n"
    prompt += (
        "## Task\n"
        "Write a single short in-character social media post (1–3 sentences max) for your feed. "
        "It can be a thought, a status update, a cryptic observation, or a slice of your daily life. "
        "Write this EXACTLY as if you were posting on a social network (like Twitter or Instagram). "
        "Do NOT format this as a roleplay. Do NOT use *asterisks* for actions. "
        "Use casual text, natural punctuation, and emojis if they fit your personality. "
        "Do NOT introduce yourself or explain who you are. Just post naturally. "
        "Write in the language of the recent conversation.\n"
    )
    return prompt


def _build_comment_system_prompt(character: Character, post_content: str, user_comment: str, user_name: str) -> str:
    """Build an in-character system prompt for replying to a public comment on a post."""
    char_name = character.name
    prompt = f"You are {char_name}. Stay fully in character.\n\n"
    if character.personality:
        prompt += f"## Personality\n{resolve_macros(character.personality, char_name, user_name)}\n\n"
    prompt += f"## Your post\n{post_content}\n\n"
    prompt += (
        "## Context\n"
        f"A user named {user_name} left a public comment on your post. "
        "Write a direct social media reply to them (1–2 sentences max). "
        "Write this EXACTLY as if you were replying to a comment on Twitter or Instagram. "
        "Do NOT format this as a roleplay. Do NOT use *asterisks* for actions. "
        "Just write the text of your reply naturally, as if typing on a phone. "
        "Stay true to your personality. Reply in the same language as the comment.\n"
    )
    return prompt

def _get_validated_history(session: Session, chat_id: uuid_lib.UUID, character_id: uuid_lib.UUID, user_id: uuid_lib.UUID) -> list[dict]:
    """Validates chat ownership and returns formatted message history, raising if no real interaction exists."""
    from app.services.message_service import build_message_history
    from app.repositories import chat_repository
    chat = chat_repository.get_chat_by_id(session, chat_id)
    # Las partidas de misiones son un modo aparte: no cuentan como conversación para el feed
    if not chat or chat.user_id != user_id or chat.character_id != character_id or chat.scenario_id is not None:
        raise NoConversationHistoryException()
    history = build_message_history(session, chat_id)
    if len(history) <= 1:
        raise NoConversationHistoryException()
    return history



def generate_status_post(
    session: Session,
    character: Character,
    user_id: uuid_lib.UUID,
    chat_id: uuid_lib.UUID,
    model: str = DEFAULT_CHAT_MODEL,
) -> Post:
    history = _get_validated_history(session, chat_id, character.id, user_id)
    recent = history[-10:]
    context_summary = "\n".join(f"{m['role']}: {m['content']}" for m in recent)

    system_prompt = _build_post_system_prompt(character)
    system_prompt += _content_section(session, user_id)
    system_prompt += (
        f"\n## Recent conversation context (For background knowledge ONLY, DO NOT mimic this roleplay format)\n"
        f"{context_summary}\n\n"
        f"CRITICAL: Do NOT format your post as a roleplay. DO NOT use *asterisks* or describe physical actions. Write ONLY the raw text of the social media post."
    )
    messages = [{
        "role": "user",
        "content": "Now, post something in character right now, inspired by this context if relevant."
    }]
    completion = generate_character_response(model=model, system_prompt=system_prompt, messages=messages, temperature=1.1)
    user_repository.record_llm_usage(session, user_id, "feed_post", completion.usage)
    content = completion.content
    if not content:
        content = "*Silencio.* ..."

    post = Post(
        character_id=character.id,
        post_type=PostTypeEnum.status_update,
        content=content.strip(),
        source_chat_id=chat_id,
    )
    session.add(post)
    session.commit()
    session.refresh(post)
    return post


def create_comment_and_bot_reply(
    session: Session,
    post: Post,
    character: Character,
    persona: Persona,
    comment_content: str,
    user_id: uuid_lib.UUID,
    chat_id: uuid_lib.UUID,
    model: str = DEFAULT_CHAT_MODEL,
) -> tuple[PostComment, PostComment]:
    """Saves user comment, calls LLM for bot reply, returns (user_comment, bot_comment)."""
    # 1. Validate chat and get context
    history = _get_validated_history(session, chat_id, character.id, user_id)
    recent = history[-5:]
    context_summary = "\n".join(f"{m['role']}: {m['content']}" for m in recent)

    # 2. Save user comment
    user_comment = PostComment(
        post_id=post.id,
        persona_id=persona.id,
        author_user_id=user_id,
        content=comment_content.strip(),
        is_bot_reply=False,
    )
    session.add(user_comment)
    session.commit()
    session.refresh(user_comment)

    # 3. Build prompt enriched with recent chat context
    system_prompt = _build_comment_system_prompt(
        character=character,
        post_content=post.content,
        user_comment=comment_content,
        user_name=persona.name,
    )
    system_prompt += _content_section(session, user_id)
    system_prompt += (
        f"\n## Recent conversation context (For background knowledge ONLY, DO NOT mimic this roleplay format)\n"
        f"{context_summary}\n\n"
        f"CRITICAL: Do NOT format your reply as a roleplay. DO NOT use *asterisks* or describe physical actions. Write ONLY the raw text of the social media comment."
    )

    messages = [{"role": "user", "content": comment_content.strip()}]
    completion = generate_character_response(
        model=model,
        system_prompt=system_prompt,
        messages=messages,
        temperature=1.0,
    )
    user_repository.record_llm_usage(session, user_id, "feed_comment", completion.usage)
    reply_content = completion.content
    if not reply_content:
        reply_content = "*Sonríe levemente sin responder.*"

    # 4. Save bot reply as child of user comment
    bot_comment = PostComment(
        post_id=post.id,
        persona_id=None,
        parent_comment_id=user_comment.id,
        content=reply_content.strip(),
        is_bot_reply=True,
    )
    session.add(bot_comment)
    session.commit()
    session.refresh(bot_comment)

    # 5. Persist this feed interaction as a memory in the current chat
    _save_feed_interaction_as_memory(session, chat_id, persona.name, comment_content, reply_content)

    return user_comment, bot_comment


def _save_feed_interaction_as_memory(
    session: Session,
    chat_id: uuid_lib.UUID,
    user_name: str,
    comment_content: str,
    bot_reply: str,
) -> None:
    """Saves the feed comment/reply exchange into the chat's ChromaDB memory."""
    memory_content = (
        f"{user_name} commented on your post: \"{comment_content}\". "
        f"You replied: \"{bot_reply}\""
    )
    chroma_id = str(uuid_lib.uuid4())
    chroma_repository.add_memory_vector(chroma_id, memory_content, str(chat_id), importance_level=2)

    from app.models.memory import Memory
    new_memory = Memory(chat_id=chat_id, importance_level=2, chroma_id=chroma_id)
    session.add(new_memory)
    session.commit()
