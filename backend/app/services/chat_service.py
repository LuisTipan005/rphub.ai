import uuid
from sqlmodel import Session, select
from app.models.chat import Chat, MissionStatus
from app.models.lorebook import Lorebook
from app.models.message import Message, RoleEnum
from app.schemas.chat_schema import ChatCreate, ChatListRead, ChatRead, ChatUpdate
from app.repositories import chat_repository, message_repository, scenario_repository
from app.services import character_service, chat_cleanup, persona_service
from app.services.account_access import ensure_generation_allowed
from app.core.exceptions import AppException
from app.core.llm_models import default_temperature
from app.core.pagination import Page

def get_chats(
    session: Session,
    user_id: uuid.UUID,
    page: Page,
    archived: bool = False,
    character_id: uuid.UUID | None = None,
    persona_id: uuid.UUID | None = None,
) -> list[ChatListRead]:
    """Los chats del usuario, más recientes primero, filtrables por personaje y persona."""
    rows = chat_repository.get_chats_by_user(session, user_id, page, archived, character_id, persona_id)
    return [
        ChatListRead(
            **ChatRead.model_validate(chat).model_dump(), character_name=name, character_avatar_url=avatar_url,
        )
        for chat, name, avatar_url in rows
    ]

def get_chat(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> Chat:
    chat = chat_repository.get_chat_by_id(session, chat_id)
    if not chat or chat.user_id != user_id:
        raise AppException(404, "CHAT_NOT_FOUND", "Chat no encontrado")
    return chat

def ensure_writable(chat: Chat) -> None:
    """Una partida de misión completada es de solo lectura."""
    if chat.mission_status == MissionStatus.COMPLETED:
        raise AppException(409, "MISSION_COMPLETED", "Esta misión está terminada: solo se puede leer.")


def create_chat(session: Session, user_id: uuid.UUID, chat_in: ChatCreate) -> Chat:
    ensure_generation_allowed(session, user_id)
    # Con misión, el chat es una partida: se retoma la que esté en curso (ver mission_service)
    if chat_in.scenario_id:
        from app.services import mission_service
        chat, _resumed = mission_service.start_or_resume(
            session, user_id, chat_in.scenario_id, chat_in.character_id, chat_in.persona_id,
            chat_in.model, chat_in.temperature,
        )
        return chat

    char = character_service.get_character(session, user_id, chat_in.character_id)
    persona = persona_service.get_persona(session, user_id, chat_in.persona_id)
    return create_chat_with(session, user_id, char, persona, chat_in.model, chat_in.temperature)


def create_chat_with(session: Session, user_id: uuid.UUID, char, persona, model: str, temperature: float | None = None, scenario=None) -> Chat:
    """Crea el chat ya validado. Con `scenario`, es una partida de misión: empieza con el
    escenario de apertura, copia el objetivo y solo vincula los lorebooks de la misión
    (de la ficha del personaje, una partida solo usa nombre y personalidad)."""
    new_chat = Chat(
        user_id=user_id,
        persona_id=persona.id,
        character_id=char.id,
        scenario_id=scenario.id if scenario else None,
        model=model,
        temperature=default_temperature(model) if temperature is None else temperature,
    )
    if scenario:
        new_chat.current_objective = scenario.objective
        new_chat.mission_status = MissionStatus.IN_PROGRESS

    chat_repository.create_chat(session, new_chat)

    # Lorebooks: los del personaje en un chat normal; solo los de la misión en una partida
    from app.repositories.character_lorebook_repository import character_lorebook_repo
    from app.models.chat_lorebook import ChatLorebook

    if scenario:
        lb_ids = {lb.id for lb in scenario_repository.get_lorebooks(session, scenario.id)}
    else:
        lb_ids = {lb.id for lb in character_lorebook_repo.get_lorebooks(session, char.id)}
            
    for lb_id in lb_ids:
        cl = ChatLorebook(chat_id=new_chat.id, lorebook_id=lb_id, is_active=True)
        session.add(cl)
    if lb_ids:
        session.commit()
    
    
    # 3. Primer mensaje (Opening Scenario o First Message)
    first_message_content = None
    if scenario:
        first_message_content = scenario.opening_scenario
    elif char.first_message:
        first_message_content = char.first_message

    if first_message_content:
        from app.services.prompt_builder import resolve_macros
        user_name = persona.name if persona else "User"
        resolved_first_message = resolve_macros(first_message_content, char.name, user_name)
        
        initial_msg = Message(
            chat_id=new_chat.id,
            role=RoleEnum.assistant,
            is_initial=True,
            position=0
        )
        message_repository.create_message(session, initial_msg)
        
        from app.models.message_variant import MessageVariant, VariantStatusEnum
        from app.repositories import message_variant_repository
        
        initial_variant = MessageVariant(
            message_id=initial_msg.id,
            content=resolved_first_message,
            status=VariantStatusEnum.completed,
            is_active=True,
            swipe_index=0
        )
        message_variant_repository.create_variant(session, initial_variant)
        
    return new_chat

def update_chat(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, chat_in: ChatUpdate) -> Chat:
    from app.core.llm_models import AVAILABLE_MODELS
    chat = get_chat(session, user_id, chat_id)
    update_data = chat_in.model_dump(exclude_unset=True)
    if "current_objective" in update_data and chat.scenario_id is not None:
        raise AppException(400, "OBJECTIVE_LOCKED", "El objetivo de una misión no se puede cambiar.")
    if "model" in update_data and update_data["model"] not in AVAILABLE_MODELS:
        raise AppException(400, "INVALID_MODEL", f"Modelo no soportado: '{update_data['model']}'. Usa GET /api/models para ver los disponibles.")
    if "persona_id" in update_data and chat.scenario_id is not None:
        raise AppException(400, "PERSONA_LOCKED", "La persona de una partida de misión no se puede cambiar.")
    if "persona_id" in update_data:
        # Debe ser una persona del propio usuario: si no, el chat quedaría sin poder generarse
        persona_service.get_persona(session, user_id, update_data["persona_id"])
    for key, value in update_data.items():
        setattr(chat, key, value)
    chat_repository.update_chat(session, chat)
    return chat


def archive_chat(
    session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, *, archived: bool | None = None,
) -> Chat:
    chat = get_chat(session, user_id, chat_id)
    chat.is_archived = not chat.is_archived if archived is None else archived
    chat_repository.update_chat(session, chat)
    return chat

def delete_chat(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> None:
    chat = get_chat(session, user_id, chat_id)
    chat_ids = chat_cleanup.delete_chats(session, [chat])
    session.commit()
    chat_cleanup.purge_memory_vectors(chat_ids)

from app.models.chat_lorebook import ChatLorebook
from app.schemas.chat_lorebook_schema import ChatLorebookCreate, ChatLorebookDetails, ChatLorebookUpdate

def link_lorebook(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, link_in: ChatLorebookCreate) -> ChatLorebook:
    chat = get_chat(session, user_id, chat_id)
    from app.services.lorebook_service import get_usable_lorebook

    get_usable_lorebook(session, user_id, link_in.lorebook_id)
    # Serializa el alta en un mismo chat para evitar vínculos duplicados.
    chat = chat_repository.get_chat_by_id(session, chat.id, for_update=True)
    if not chat:
        raise AppException(404, "CHAT_NOT_FOUND", "Chat no encontrado")
    ensure_writable(chat)

    existing = chat_repository.get_chat_lorebook(session, chat_id, link_in.lorebook_id)
    if existing:
        raise AppException(400, "ALREADY_LINKED", "El Lorebook ya está vinculado a este chat")
        
    cl = ChatLorebook(chat_id=chat_id, lorebook_id=link_in.lorebook_id)
    return chat_repository.link_lorebook_to_chat(session, cl)

def get_chat_lorebooks(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> list[ChatLorebookDetails]:
    from app.services.lorebook_service import filter_usable_lorebook_ids

    get_chat(session, user_id, chat_id)
    links = chat_repository.get_lorebooks_by_chat(session, chat_id)
    allowed = filter_usable_lorebook_ids(session, user_id, [link.lorebook_id for link in links])
    names = dict(session.exec(select(Lorebook.id, Lorebook.name).where(Lorebook.id.in_(allowed))).all()) if allowed else {}
    return [
        ChatLorebookDetails.model_validate(link).model_copy(update={"lorebook_name": names.get(link.lorebook_id)})
        for link in links
    ]

def update_chat_lorebook(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, lorebook_id: uuid.UUID, update_in: ChatLorebookUpdate) -> ChatLorebook:
    chat = get_chat(session, user_id, chat_id)
    cl = chat_repository.get_chat_lorebook(session, chat_id, lorebook_id)
    if not cl:
        raise AppException(404, "NOT_LINKED", "El Lorebook no está vinculado a este chat")
        
    cl.is_active = update_in.is_active
    return chat_repository.update_chat_lorebook(session, cl)

def unlink_lorebook(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, lorebook_id: uuid.UUID) -> None:
    chat = get_chat(session, user_id, chat_id)
    cl = chat_repository.get_chat_lorebook(session, chat_id, lorebook_id)
    if not cl:
        raise AppException(404, "NOT_LINKED", "El Lorebook no está vinculado a este chat")
    chat_repository.delete_chat_lorebook(session, cl)
