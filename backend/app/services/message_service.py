import uuid
import json
import copy
import time
import logging
import threading
from dataclasses import dataclass
from sqlmodel import Session, select
from app.db.postgres import engine
from app.models.chat import Chat
from app.models.message import Message, RoleEnum
from app.models.message_variant import MessageVariant, VariantStatusEnum
from app.schemas.message_schema import MessageCreate, MessageUpdate
from app.repositories import message_repository, message_variant_repository, user_repository, chat_repository, lorebook_repository, chroma_repository
from app.services.chat_service import get_chat
from app.core.exceptions import AppException
from app.services import character_service, persona_service
from app.services.llm_client import generate_character_response, generate_character_response_stream
from app.services.prompt_builder import build_system_prompt
from app.db.chroma import _embedding_function

logger = logging.getLogger(__name__)

def _usable_active_lorebook_ids(session: Session, user_id: uuid.UUID, chat_lorebooks: list) -> list[uuid.UUID]:
    """Lorebooks activos del chat, sin los ajenos que su dueño volvió privados (opción A)."""
    from app.services.lorebook_service import filter_usable_lorebook_ids
    active_ids = [cl.lorebook_id for cl in chat_lorebooks if cl.is_active]
    return filter_usable_lorebook_ids(session, user_id, active_ids)

def get_activated_entries(session: Session, lorebook_ids: list[uuid.UUID], message_content: str, message_vector: list[float], n_results: int = 5) -> list[dict]:
    """
    Hybrid lorebook retrieval:
    1. Keyword match (deterministic) — always included if the message triggers a keyword.
    2. Semantic search (ChromaDB) — fills remaining slots up to n_results, using a pre-computed embedding.
    """
    # 1. Guaranteed keyword matches (still uses raw text for string matching)
    keyword_entries = lorebook_repository.get_entries_matching_keywords(session, lorebook_ids, message_content)
    keyword_entry_chroma_ids = {e.chroma_id for e in keyword_entries}
    keyword_results = [
        {"content": e.content, "priority": e.priority}
        for e in sorted(keyword_entries, key=lambda e: -e.priority)
    ]

    # 2. Fill remaining slots with semantic search (uses pre-computed vector — no extra ONNX inference)
    remaining_slots = max(0, n_results - len(keyword_results))
    semantic_results = []
    if remaining_slots > 0 and lorebook_ids:
        chroma_results = chroma_repository.query_lorebook_entries(
            [str(lid) for lid in lorebook_ids],
            message_vector,
            n_results=remaining_slots + len(keyword_entry_chroma_ids),  # over-fetch to account for deduplication
        )
        documents = chroma_results.get("documents", [[]])[0] if chroma_results else []
        ids = chroma_results.get("ids", [[]])[0] if chroma_results else []
        metadatas = chroma_results.get("metadatas", [[]])[0] if chroma_results else []

        for doc, chroma_id, meta in zip(documents, ids, metadatas):
            if chroma_id not in keyword_entry_chroma_ids:  # avoid duplicating keyword matches
                semantic_results.append({"content": doc, "priority": meta.get("priority", 0)})
                if len(semantic_results) >= remaining_slots:
                    break

    return keyword_results + semantic_results

def get_messages(
    session: Session, user_id: uuid.UUID, chat_id: uuid.UUID,
    limit: int = 50, before_position: int = None
) -> list[Message]:
    chat = get_chat(session, user_id, chat_id)
    return message_repository.get_messages_by_chat(session, chat_id, limit=limit, before_position=before_position)

MAX_HISTORY_MESSAGES = 30

def build_message_history(session: Session, chat_id: uuid.UUID, up_to_position: int = None) -> list[dict]:
    # 1. Fetch last N recent messages (bounded)
    messages = message_repository.get_messages_by_chat(session, chat_id, limit=MAX_HISTORY_MESSAGES + 1)
    
    recent_ids = {msg.id for msg in messages}
    formatted = []
    for msg in messages:
        if up_to_position is not None and msg.position >= up_to_position:
            continue
        active_variant = next((v for v in msg.variants if v.is_active), None)
        if active_variant and active_variant.content:
            formatted.append({
                "role": msg.role.value, "content": active_variant.content,
                "_is_initial": msg.is_initial, "_position": msg.position
            })

    # 2. Fetch pinned messages not already in the window
    from sqlmodel import select as sqlmodel_select
    from app.models.message import Message as MsgModel
    pinned_stmt = sqlmodel_select(MsgModel).where(
        MsgModel.chat_id == chat_id,
        MsgModel.is_pinned == True  # noqa: E712
    ).order_by(MsgModel.position)
    from sqlalchemy.orm import selectinload
    pinned_stmt = pinned_stmt.options(selectinload(MsgModel.variants))
    pinned_msgs = list(session.exec(pinned_stmt).unique().all())
    for pmsg in pinned_msgs:
        if pmsg.id in recent_ids:
            continue
        if up_to_position is not None and pmsg.position >= up_to_position:
            continue
        pvar = next((v for v in pmsg.variants if v.is_active), None)
        if pvar and pvar.content:
            formatted.append({
                "role": pmsg.role.value, "content": pvar.content,
                "_is_initial": False, "_position": pmsg.position
            })

    # 3. Sort everything by position and deduplicate
    formatted.sort(key=lambda m: m["_position"])

    # 4. If the initial message was cut off by the window, fetch and prepend it
    if formatted and not formatted[0].get("_is_initial"):
        all_first = message_repository.get_messages_by_chat(session, chat_id, limit=1)
        if all_first and all_first[0].is_initial:
            first_var = next((v for v in all_first[0].variants if v.is_active), None)
            if first_var and first_var.content:
                first_entry = {"role": all_first[0].role.value, "content": first_var.content}
                if not any(f["content"] == first_entry["content"] for f in formatted):
                    formatted = [{"role": first_entry["role"], "content": first_entry["content"],
                                   "_is_initial": True, "_position": -1}] + formatted

    return [{"role": m["role"], "content": m["content"]} for m in formatted]


SUMMARIZE_EVERY_N_TURNS = 20  # Trigger after every 20 non-initial messages

def _summarize_chat_if_needed(chat_id: uuid.UUID) -> None:
    """
    Every SUMMARIZE_EVERY_N_TURNS turns, summarizes the portion of history outside
    the active window and persists it as chat.context_summary.

    Runs in a background thread with its own short-lived DB sessions: no connection
    is held while waiting for the LLM.
    """
    from app.core.llm_models import DEFAULT_SUMMARIZER_MODEL

    try:
        with Session(engine) as session:
            total_pos = message_repository.get_last_position(session, chat_id)
            if total_pos < 0:
                return
            total_turns = (total_pos + 1) // 2  # Each turn = user + assistant msg
            if total_turns == 0 or total_turns % SUMMARIZE_EVERY_N_TURNS != 0:
                return

            # Messages outside the active window (older ones)
            window_start_pos = max(0, total_pos - MAX_HISTORY_MESSAGES * 2)
            if window_start_pos == 0:
                return  # Not enough history to summarize yet

            old_messages = message_repository.get_messages_by_chat(
                session, chat_id, before_position=window_start_pos
            )
            conversation_text = ""
            for msg in old_messages:
                if msg.is_initial:
                    continue
                active_var = next((v for v in msg.variants if v.is_active), None)
                if active_var and active_var.content:
                    role_label = "User" if msg.role.value == "user" else "Character"
                    conversation_text += f"{role_label}: {active_var.content}\n"

        if not conversation_text.strip():
            return

        summarizer_prompt = (
            "You are a concise story summarizer. Summarize the following roleplay conversation in "
            "3-5 sentences. Focus on key events, emotional beats, and important facts established. "
            "Be factual and third-person. Do NOT add commentary or opinions."
        )
        logger.info("[SUMMARIZER] Triggering summarization for chat %s at turn %s", chat_id, total_turns)
        summary, _ = generate_character_response(
            model=DEFAULT_SUMMARIZER_MODEL,
            system_prompt=summarizer_prompt,
            messages=[{"role": "user", "content": conversation_text}],
            temperature=0.3,
        )
        if not summary:
            return

        with Session(engine) as session:
            chat = session.get(Chat, chat_id)
            if chat:  # the chat may have been deleted meanwhile
                chat.context_summary = summary
                session.add(chat)
                session.commit()
                logger.info("[SUMMARIZER] Summary saved for chat %s", chat_id)
    except Exception:
        # Never break the chat because of the summary, but leave a trace.
        logger.exception("[SUMMARIZER] Summarization failed for chat %s", chat_id)


# ------------------------------------------------------------------
# LLM generation (send + swipe)
#
# Three phases so that no DB connection is held while the LLM streams:
#   1. prepare_*  -> uses the request session: validates, runs RAG, creates rows.
#                    Errors here become normal HTTP responses (404, 403...).
#   2. stream_generation -> streams the LLM without touching the DB.
#   3. _save_generation  -> a new short-lived session saves the result.
# ------------------------------------------------------------------

@dataclass
class GenerationJob:
    user_id: uuid.UUID
    chat_id: uuid.UUID
    message_id: uuid.UUID
    variant_id: uuid.UUID
    model: str
    temperature: float
    system_prompt: str
    history: list[dict]
    assistant_message: dict  # SSE payload; content/status are filled in at the end
    user_message: dict | None = None
    is_swipe: bool = False


def _sse(payload: dict) -> str:
    return f"data: {json.dumps(payload)}\n\n"


def _message_payload(msg: Message, variant: MessageVariant) -> dict:
    return {
        "id": str(msg.id), "chat_id": str(msg.chat_id), "role": msg.role.value,
        "is_initial": msg.is_initial, "position": msg.position, "created_at": msg.created_at.isoformat(),
        "variants": [{
            "id": str(variant.id), "content": variant.content, "status": variant.status.value,
            "is_active": True, "swipe_index": variant.swipe_index, "created_at": variant.created_at.isoformat(),
        }],
    }


def _build_rag_system_prompt(session: Session, user_id: uuid.UUID, chat, query_text: str | None) -> str:
    """Builds the system prompt with lorebooks + memories. The embedding is computed once and shared."""
    t0 = time.perf_counter()
    char = character_service.get_character(session, user_id, chat.character_id)
    persona = persona_service.get_persona(session, user_id, chat.persona_id)
    query_text = query_text or char.name

    query_vector = _embedding_function([query_text])[0]
    t1 = time.perf_counter()

    # Hybrid lorebook retrieval: keyword match (guaranteed) + semantic search (flexible)
    active_lorebooks = chat_repository.get_lorebooks_by_chat(session, chat.id)
    active_lorebook_ids = _usable_active_lorebook_ids(session, chat.user_id, active_lorebooks)
    active_entries = get_activated_entries(session, active_lorebook_ids, query_text, query_vector)
    t2 = time.perf_counter()

    # Semantic memories (reuses the same vector, zero extra ONNX cost)
    memory_results = chroma_repository.query_memories(str(chat.id), query_vector, n_results=3)
    relevant_memories = memory_results.get("documents", [[]])[0] if memory_results and "documents" in memory_results else []
    t3 = time.perf_counter()

    system_prompt = build_system_prompt(
        character=char,
        persona=persona,
        active_lorebook_entries=active_entries,
        relevant_memories=relevant_memories,
        context_summary=chat.context_summary,
        scenario=chat.scenario,
        current_objective=chat.current_objective,
    )
    logger.debug(
        "[TIMING] embedding=%.3fs lorebooks=%.3fs memories=%.3fs total_rag=%.3fs",
        t1 - t0, t2 - t1, t3 - t2, time.perf_counter() - t0,
    )
    return system_prompt


def prepare_send_message(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_in: MessageCreate) -> GenerationJob:
    chat = get_chat(session, user_id, chat_id)

    # Validate and build the prompt BEFORE writing anything: if it fails, no orphan user message is left.
    system_prompt = _build_rag_system_prompt(session, user_id, chat, message_in.content)

    last_pos = message_repository.get_last_position(session, chat_id)
    new_pos = last_pos + 1 if last_pos >= 0 else 0

    user_msg = message_repository.create_message(session, Message(chat_id=chat_id, role=RoleEnum.user, position=new_pos))
    user_var = message_variant_repository.create_variant(session, MessageVariant(
        message_id=user_msg.id, content=message_in.content,
        status=VariantStatusEnum.completed, is_active=True, swipe_index=0,
    ))

    history = build_message_history(session, chat_id)

    assistant_msg = message_repository.create_message(session, Message(chat_id=chat_id, role=RoleEnum.assistant, position=new_pos + 1))
    ast_var = message_variant_repository.create_variant(session, MessageVariant(
        message_id=assistant_msg.id, content="",
        status=VariantStatusEnum.pending, is_active=True, swipe_index=0,
    ))

    return GenerationJob(
        user_id=user_id, chat_id=chat_id, message_id=assistant_msg.id, variant_id=ast_var.id,
        model=chat.model, temperature=chat.temperature,
        system_prompt=system_prompt, history=history,
        assistant_message=_message_payload(assistant_msg, ast_var),
        user_message=_message_payload(user_msg, user_var),
    )


def prepare_swipe(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID) -> GenerationJob:
    chat = get_chat(session, user_id, chat_id)
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
    if msg.role != RoleEnum.assistant:
        raise AppException(400, "INVALID_ROLE", "Solo se puede hacer swipe a mensajes del asistente")

    history = build_message_history(session, chat_id, up_to_position=msg.position)
    system_prompt = _build_rag_system_prompt(session, user_id, chat, history[-1]["content"] if history else None)

    # Destructive changes only after everything above succeeded
    message_repository.delete_messages_after_position(session, chat_id, msg.position)
    new_index = len(message_variant_repository.get_variants_by_message(session, message_id))
    message_variant_repository.deactivate_all_variants(session, msg.id)
    new_variant = message_variant_repository.create_variant(session, MessageVariant(
        message_id=msg.id, content="",
        status=VariantStatusEnum.pending, is_active=True, swipe_index=new_index,
    ))

    return GenerationJob(
        user_id=user_id, chat_id=chat_id, message_id=msg.id, variant_id=new_variant.id,
        model=chat.model, temperature=chat.temperature,
        system_prompt=system_prompt, history=history,
        assistant_message=_message_payload(msg, new_variant),
        is_swipe=True,
    )


def _save_generation(job: GenerationJob, content: str, status: VariantStatusEnum, total_tokens: int) -> None:
    with Session(engine) as session:
        variant = session.get(MessageVariant, job.variant_id)
        if variant:  # may have been deleted while generating
            variant.content = content
            variant.status = status
            session.add(variant)
            session.commit()
        if total_tokens > 0:
            user_repository.add_tokens_used(session, job.user_id, total_tokens)
        if job.is_swipe:
            message_variant_repository.enforce_variant_limit(session, job.message_id)


GENERIC_LLM_ERROR = "No se pudo generar la respuesta. Inténtalo de nuevo."


def stream_generation(job: GenerationJob):
    """SSE generator shared by send and swipe. Holds no DB connection while the LLM streams."""
    if job.user_message:
        yield _sse({"type": "user_msg", "message": job.user_message})

    full_text = ""
    total_tokens = 0
    content = ""
    status = VariantStatusEnum.failed  # stays failed if the client disconnects mid-stream
    try:
        for chunk, tokens in generate_character_response_stream(job.model, job.system_prompt, job.history, job.temperature):
            if chunk:
                full_text += chunk
                yield _sse({"type": "chunk", "content": chunk})
            if tokens > 0:
                total_tokens = tokens
        content, status = full_text, VariantStatusEnum.completed
    except Exception as e:
        # El detalle técnico (status, texto de OpenRouter...) va solo al log.
        logger.exception("LLM generation failed for chat %s", job.chat_id)
        error_msg = e.message if isinstance(e, AppException) else GENERIC_LLM_ERROR
        content = full_text or error_msg
        yield _sse({"type": "error", "content": error_msg})
    finally:
        # Runs even if the client disconnects (GeneratorExit), so the variant never stays "pending".
        if status != VariantStatusEnum.completed and not content:
            content = full_text or "Generación interrumpida."
        try:
            _save_generation(job, content, status, total_tokens)
        except Exception:
            logger.exception("Failed to save generation for chat %s", job.chat_id)

    final_message = copy.deepcopy(job.assistant_message)
    final_message["variants"][0].update(content=content, status=status.value)
    yield _sse({"type": "assistant_msg", "message": final_message})

    if not job.is_swipe and status == VariantStatusEnum.completed:
        threading.Thread(target=_summarize_chat_if_needed, args=(job.chat_id,), daemon=True).start()


def get_variants(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID) -> list[MessageVariant]:
    get_chat(session, user_id, chat_id)  # 404 si el chat no existe o no es del usuario
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
    return message_variant_repository.get_variants_by_message(session, message_id)

def activate_variant(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID, variant_id: uuid.UUID) -> Message:
    chat = get_chat(session, user_id, chat_id)
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
        
    variants = message_variant_repository.get_variants_by_message(session, message_id)
    target_var = next((v for v in variants if v.id == variant_id), None)
    if not target_var:
        raise AppException(404, "VARIANT_NOT_FOUND", "Variante no encontrada")
        
    message_variant_repository.set_active_variant(session, target_var)
    session.refresh(msg)
    return msg

def update_message(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID, update_in: MessageUpdate) -> Message:
    chat = get_chat(session, user_id, chat_id)
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
        
    active_variant = next((v for v in msg.variants if v.is_active), None)
    if not active_variant:
        raise AppException(500, "NO_ACTIVE_VARIANT", "El mensaje no tiene una variante activa")
        
    active_variant.content = update_in.content
    session.add(active_variant)
    msg.is_edited = True
    session.add(msg)
    session.commit()
    session.refresh(msg)
    return msg

def delete_message(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID) -> None:
    chat = get_chat(session, user_id, chat_id)
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
    if msg.is_initial:
        raise AppException(400, "CANNOT_DELETE_INITIAL", "No se puede borrar el mensaje inicial de un chat")
        
    for v in msg.variants:
        session.delete(v)
    message_repository.delete_message(session, msg)

def pin_message(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID, is_pinned: bool) -> Message:
    chat = get_chat(session, user_id, chat_id)
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
    msg.is_pinned = is_pinned
    session.add(msg)
    session.commit()
    session.refresh(msg)
    return msg

