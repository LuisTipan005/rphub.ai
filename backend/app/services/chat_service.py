import uuid
from sqlmodel import Session
from app.models.chat import Chat
from app.models.message import Message, RoleEnum
from app.schemas.chat_schema import ChatCreate, ChatUpdate
from app.repositories import chat_repository, message_repository, scenario_repository
from app.services import character_service, chat_cleanup, persona_service
from app.core.exceptions import AppException
from app.core.pagination import Page

def get_chats(
    session: Session,
    user_id: uuid.UUID,
    page: Page,
    archived: bool = False,
    character_id: uuid.UUID | None = None,
    persona_id: uuid.UUID | None = None,
) -> list[Chat]:
    """Los chats del usuario, más recientes primero, filtrables por personaje y persona."""
    return chat_repository.get_chats_by_user(session, user_id, page, archived, character_id, persona_id)

def get_chat(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> Chat:
    chat = chat_repository.get_chat_by_id(session, chat_id)
    if not chat or chat.user_id != user_id:
        raise AppException(404, "CHAT_NOT_FOUND", "Chat no encontrado")
    return chat

def create_chat(session: Session, user_id: uuid.UUID, chat_in: ChatCreate) -> Chat:
    # 1. Validar que el usuario tiene acceso al character y la persona
    char = character_service.get_character(session, user_id, chat_in.character_id)
    persona = persona_service.get_persona(session, user_id, chat_in.persona_id)
    
    new_chat = Chat(
        user_id=user_id,
        persona_id=chat_in.persona_id,
        character_id=chat_in.character_id,
        scenario_id=chat_in.scenario_id,
        model=chat_in.model,
        temperature=chat_in.temperature
    )
    
    scenario = None
    if chat_in.scenario_id:
        from app.services import scenario_service
        scenario = scenario_service.get_scenario(session, user_id, chat_in.scenario_id)
        new_chat.current_objective = scenario.objective

    chat_repository.create_chat(session, new_chat)
    
    # Auto-link lorebooks
    from app.repositories.character_lorebook_repository import character_lorebook_repo
    from app.models.chat_lorebook import ChatLorebook

    lb_ids = set()
    char_lbs = character_lorebook_repo.get_lorebooks(session, char.id)
    for lb in char_lbs:
        lb_ids.add(lb.id)
        
    if chat_in.scenario_id:
        scen_lbs = scenario_repository.get_lorebooks(session, chat_in.scenario_id)
        for lb in scen_lbs:
            lb_ids.add(lb.id)
            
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
    if "model" in update_data and update_data["model"] not in AVAILABLE_MODELS:
        raise AppException(400, "INVALID_MODEL", f"Modelo no soportado: '{update_data['model']}'. Usa GET /api/models para ver los disponibles.")
    for key, value in update_data.items():
        setattr(chat, key, value)
    chat_repository.update_chat(session, chat)
    return chat


def archive_chat(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> Chat:
    chat = get_chat(session, user_id, chat_id)
    chat.is_archived = not chat.is_archived
    chat_repository.update_chat(session, chat)
    return chat

def delete_chat(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> None:
    chat = get_chat(session, user_id, chat_id)
    chat_ids = chat_cleanup.delete_chats(session, [chat])
    session.commit()
    chat_cleanup.purge_memory_vectors(chat_ids)

from app.models.chat_lorebook import ChatLorebook
from app.schemas.chat_lorebook_schema import ChatLorebookCreate, ChatLorebookUpdate

def link_lorebook(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, link_in: ChatLorebookCreate) -> ChatLorebook:
    chat = get_chat(session, user_id, chat_id)
    
    from app.services.lorebook_service import get_usable_lorebook
    lb = get_usable_lorebook(session, user_id, link_in.lorebook_id)
    
    existing = chat_repository.get_chat_lorebook(session, chat_id, link_in.lorebook_id)
    if existing:
        raise AppException(400, "ALREADY_LINKED", "El Lorebook ya está vinculado a este chat")
        
    cl = ChatLorebook(chat_id=chat_id, lorebook_id=link_in.lorebook_id)
    return chat_repository.link_lorebook_to_chat(session, cl)

def get_chat_lorebooks(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID) -> list[ChatLorebook]:
    chat = get_chat(session, user_id, chat_id)
    return chat_repository.get_lorebooks_by_chat(session, chat_id)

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
