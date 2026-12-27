import uuid
from typing import Optional
from fastapi import APIRouter, Depends, Request, Response
from sqlmodel import Session

from app.db.postgres import get_session
from app.core.pagination import LINK_PAGINATION_RESPONSE, Page, linked_page, page_params
from app.core.rate_limit import limit_llm
from app.core.security import get_current_user
from app.models.user import User
from app.schemas.chat_schema import ChatAction, ChatCreate, ChatDetailRead, ChatListRead, ChatRead, ChatUpdate
from app.services import chat_service

router = APIRouter(tags=["Chats"])


def chat_actions(request: Request, chat: ChatRead) -> dict[str, ChatAction]:
    chat_id = str(chat.id)
    archive_url = request.url_for("archive_chat", chat_id=chat_id).path
    next_state = "false" if chat.is_archived else "true"
    return {
        "unarchive" if chat.is_archived else "archive": ChatAction(
            href=f"{archive_url}?archived={next_state}", method="PATCH",
        ),
        "delete": ChatAction(href=request.url_for("delete_chat", chat_id=chat_id).path, method="DELETE"),
    }

@router.get(
    "/", response_model=list[ChatListRead],
    responses=LINK_PAGINATION_RESPONSE,
)
def get_chats(
    request: Request,
    response: Response,
    archived: bool = False,
    character_id: Optional[uuid.UUID] = None,
    persona_id: Optional[uuid.UUID] = None,
    page: Page = Depends(page_params),
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user),
):
    chats = chat_service.get_chats(
        session, current_user.id, page.with_lookahead(),
        archived, character_id, persona_id,
    )
    items = linked_page(request, response, page, chats)
    return [chat.model_copy(update={"actions": chat_actions(request, chat)}) for chat in items]

@router.post("/", response_model=ChatRead, status_code=201)
def create_chat(chat_in: ChatCreate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return chat_service.create_chat(session, current_user.id, chat_in)

@router.get("/{chat_id}", response_model=ChatDetailRead)
def get_chat(chat_id: uuid.UUID, request: Request, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    chat = ChatRead.model_validate(chat_service.get_chat(session, current_user.id, chat_id))
    return ChatDetailRead(**chat.model_dump(), actions=chat_actions(request, chat))

@router.patch("/{chat_id}", response_model=ChatRead)
def update_chat(chat_id: uuid.UUID, chat_in: ChatUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return chat_service.update_chat(session, current_user.id, chat_id, chat_in)

@router.patch("/{chat_id}/archive", response_model=ChatRead)
def archive_chat(
    chat_id: uuid.UUID, archived: bool | None = None,
    session: Session = Depends(get_session), current_user: User = Depends(get_current_user),
):
    return chat_service.archive_chat(session, current_user.id, chat_id, archived=archived)

@router.delete("/{chat_id}")
def delete_chat(chat_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    chat_service.delete_chat(session, current_user.id, chat_id)
    return {"message": "Chat eliminado exitosamente"}

from app.schemas.chat_lorebook_schema import ChatLorebookCreate, ChatLorebookDetails, ChatLorebookRead, ChatLorebookUpdate

@router.get("/{chat_id}/lorebooks", response_model=list[ChatLorebookDetails])
def get_chat_lorebooks(chat_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return chat_service.get_chat_lorebooks(session, current_user.id, chat_id)

@router.post("/{chat_id}/lorebooks", response_model=ChatLorebookRead, status_code=201)
def link_lorebook(chat_id: uuid.UUID, link_in: ChatLorebookCreate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return chat_service.link_lorebook(session, current_user.id, chat_id, link_in)

@router.patch("/{chat_id}/lorebooks/{lb_id}", response_model=ChatLorebookRead)
def update_chat_lorebook(chat_id: uuid.UUID, lb_id: uuid.UUID, update_in: ChatLorebookUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    return chat_service.update_chat_lorebook(session, current_user.id, chat_id, lb_id, update_in)

@router.delete("/{chat_id}/lorebooks/{lb_id}")
def unlink_lorebook(chat_id: uuid.UUID, lb_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    chat_service.unlink_lorebook(session, current_user.id, chat_id, lb_id)
    return {"message": "Lorebook desvinculado del chat exitosamente"}

from app.schemas.message_schema import MessageCreate, MessageRead, MessageUpdate

@router.get("/{chat_id}/messages", response_model=list[MessageRead])
def get_messages(
    chat_id: uuid.UUID,
    limit: int = 50,
    before_position: int = None,
    session: Session = Depends(get_session),
    current_user: User = Depends(get_current_user)
):
    from app.services import message_service
    return message_service.get_messages(session, current_user.id, chat_id, limit=limit, before_position=before_position)

from fastapi.responses import StreamingResponse

@router.post("/{chat_id}/messages", dependencies=[Depends(limit_llm)])
def send_message(chat_id: uuid.UUID, message_in: MessageCreate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import message_service
    # Validación + RAG + filas en BD ahora (los errores salen como HTTP normales).
    job = message_service.prepare_send_message(session, current_user.id, chat_id, message_in)
    # Liberamos la conexión: el stream del LLM tarda segundos y guarda con su propia sesión.
    session.close()
    return StreamingResponse(message_service.stream_generation(job), media_type="text/event-stream")

@router.patch("/{chat_id}/messages/{message_id}", response_model=MessageRead)
def update_message(chat_id: uuid.UUID, message_id: uuid.UUID, update_in: MessageUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import message_service
    return message_service.update_message(session, current_user.id, chat_id, message_id, update_in)

@router.delete("/{chat_id}/messages/{message_id}")
def delete_message(chat_id: uuid.UUID, message_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import message_service
    message_service.delete_message(session, current_user.id, chat_id, message_id)
    return {"message": "Mensaje eliminado exitosamente"}

@router.post("/{chat_id}/messages/{message_id}/swipe", dependencies=[Depends(limit_llm)])
def swipe_message(chat_id: uuid.UUID, message_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import message_service
    job = message_service.prepare_swipe(session, current_user.id, chat_id, message_id)
    session.close()  # ver send_message
    return StreamingResponse(message_service.stream_generation(job), media_type="text/event-stream")

@router.patch("/{chat_id}/messages/{message_id}/variant/{variant_id}/activate", response_model=MessageRead)
def activate_variant(chat_id: uuid.UUID, message_id: uuid.UUID, variant_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import message_service
    return message_service.activate_variant(session, current_user.id, chat_id, message_id, variant_id)

from app.schemas.message_schema import MessagePinUpdate

@router.patch("/{chat_id}/messages/{message_id}/pin", response_model=MessageRead)
def pin_message(chat_id: uuid.UUID, message_id: uuid.UUID, pin_in: MessagePinUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import message_service
    return message_service.pin_message(session, current_user.id, chat_id, message_id, pin_in.is_pinned)


from app.schemas.message_schema import MessageVariantRead
@router.get("/{chat_id}/messages/{message_id}/variants", response_model=list[MessageVariantRead])
def get_variants(chat_id: uuid.UUID, message_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import message_service
    return message_service.get_variants(session, current_user.id, chat_id, message_id)

from app.schemas.memory_schema import MemoryCreate, MemoryRead, MemoryUpdate

@router.get("/{chat_id}/memories", response_model=list[MemoryRead])
def get_memories(chat_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import memory_service
    return memory_service.get_memories(session, current_user.id, chat_id)

@router.post("/{chat_id}/memories", response_model=MemoryRead, status_code=201)
def create_memory(chat_id: uuid.UUID, memory_in: MemoryCreate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import memory_service
    return memory_service.create_memory(session, current_user.id, chat_id, memory_in)

@router.patch("/{chat_id}/memories/{memory_id}", response_model=MemoryRead)
def update_memory(chat_id: uuid.UUID, memory_id: uuid.UUID, update_in: MemoryUpdate, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import memory_service
    return memory_service.update_memory(session, current_user.id, chat_id, memory_id, update_in)

@router.delete("/{chat_id}/memories/{memory_id}")
def delete_memory(chat_id: uuid.UUID, memory_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import memory_service
    memory_service.delete_memory(session, current_user.id, chat_id, memory_id)
    return {"message": "Memoria eliminada exitosamente"}

@router.delete("/{chat_id}/memories")
def delete_all_memories(chat_id: uuid.UUID, session: Session = Depends(get_session), current_user: User = Depends(get_current_user)):
    from app.services import memory_service
    memory_service.delete_all_memories(session, current_user.id, chat_id)
    return {"message": "Todas las memorias del chat han sido eliminadas"}
