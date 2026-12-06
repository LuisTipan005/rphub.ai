import uuid
import json
import copy
import time
import logging
import threading
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from queue import Empty, SimpleQueue
from sqlalchemy import func, update
from app.config import CHAT_MAX_ACTIVE_GENERATIONS
from sqlmodel import Session, select
from app.db.postgres import engine
from app.models.chat import Chat
from app.models.lorebook import Lorebook
from app.models.lorebook_entry import LorebookEntry
from app.models.message import Message, RoleEnum
from app.models.message_variant import MessageVariant, VariantStatusEnum
from app.schemas.message_schema import MessageCreate, MessageUpdate
from app.repositories import message_repository, message_variant_repository, user_repository, chat_repository, chroma_repository
from app.services.chat_service import ensure_writable, get_chat
from app.core.exceptions import AppException
from app.services import character_service, persona_service, user_service
from app.services.account_access import author_is_visible, ensure_generation_allowed
from app.services.llm_client import generate_character_response, generate_character_response_stream
from app.services.lorebook_activation import Candidate, MAX_SCAN_DEPTH, select_entries
from app.services.prompt_builder import build_system_prompt
from app.db.chroma import _embedding_function

logger = logging.getLogger(__name__)

def _usable_active_lorebook_ids(session: Session, user_id: uuid.UUID, chat_lorebooks: list) -> list[uuid.UUID]:
    """Lorebooks activos del chat, sin los ajenos que su dueño volvió privados (opción A)."""
    from app.services.lorebook_service import filter_usable_lorebook_ids
    active_ids = [cl.lorebook_id for cl in chat_lorebooks if cl.is_active]
    return filter_usable_lorebook_ids(session, user_id, active_ids)

def _lorebook_context(session: Session, chat, messages: list[str]) -> tuple[list[dict], list[dict]]:
    links = chat_repository.get_lorebooks_by_chat(session, chat.id)
    book_ids = _usable_active_lorebook_ids(session, chat.user_id, links)
    if not book_ids:
        return [], []

    records = session.exec(
        select(LorebookEntry, Lorebook).join(Lorebook, Lorebook.id == LorebookEntry.lorebook_id)
        .where(Lorebook.id.in_(book_ids), LorebookEntry.enabled.is_(True))
        .order_by(Lorebook.id, LorebookEntry.created_at, LorebookEntry.id)
    ).all()
    entries, trace = select_entries(
        [
            Candidate(str(entry.id), book.name, entry.title, entry.content, entry.keywords,
                      entry.priority, entry.enabled, entry.activation_mode, book.scan_depth)
            for entry, book in records
        ],
        messages,
    )
    return entries, [entry.model_dump() for entry in trace]


def _recent_user_messages(
    session: Session, chat_id: uuid.UUID, *, limit: int, before_position: int | None = None,
) -> list[str]:
    statement = (
        select(MessageVariant.content)
        .join(Message, Message.id == MessageVariant.message_id)
        .where(Message.chat_id == chat_id, Message.role == RoleEnum.user, MessageVariant.is_active.is_(True))
        .order_by(Message.position.desc(), Message.id.desc())
        .limit(limit)
    )
    if before_position is not None:
        statement = statement.where(Message.position < before_position)
    return [content or "" for content in reversed(session.exec(statement).all())]


def get_messages(
    session: Session, user_id: uuid.UUID, chat_id: uuid.UUID,
    limit: int = 50, before_position: int = None
) -> list[Message]:
    get_chat(session, user_id, chat_id)
    if _expire_generations(session, chat_id):
        session.commit()
    return message_repository.get_messages_by_chat(session, chat_id, limit=limit, before_position=before_position)

MAX_HISTORY_MESSAGES = 30

def build_message_history(session: Session, chat_id: uuid.UUID, up_to_position: int = None) -> list[dict]:
    # 1. Fetch last N recent messages (bounded)
    messages = message_repository.get_messages_by_chat(
        session, chat_id, limit=MAX_HISTORY_MESSAGES + 1, before_position=up_to_position,
    )
    
    recent_ids = {msg.id for msg in messages}
    formatted = []
    for msg in messages:
        if up_to_position is not None and msg.position >= up_to_position:
            continue
        active_variant = next((v for v in msg.variants if v.is_active), None)
        if active_variant and active_variant.status != VariantStatusEnum.pending and active_variant.content:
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
            chat = session.get(Chat, chat_id)
            if not chat:
                return
            ensure_generation_allowed(session, chat.user_id)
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
            "lorebook_trace": variant.lorebook_trace,
            "is_active": True, "swipe_index": variant.swipe_index, "created_at": variant.created_at.isoformat(),
        }],
    }


def _build_rag_system_prompt(session: Session, user_id: uuid.UUID, chat, lore_messages: list[str]) -> tuple[str, list[dict]]:
    t0 = time.perf_counter()
    char = character_service.get_character(session, user_id, chat.character_id)
    if chat.scenario and not author_is_visible(session, user_id, chat.scenario.user_id):
        raise AppException(404, "SCENARIO_NOT_FOUND", "Escenario no encontrado")
    persona = persona_service.get_persona(session, user_id, chat.persona_id)
    query_text = (lore_messages[-1] if lore_messages else None) or char.name

    query_vector = _embedding_function([query_text])[0]
    t1 = time.perf_counter()
    active_entries, lorebook_trace = _lorebook_context(session, chat, lore_messages)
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
        allow_explicit=user_service.is_explicit_content_allowed(session, user_id),
    )
    logger.debug(
        "[TIMING] embedding=%.3fs lorebooks=%.3fs memories=%.3fs total_rag=%.3fs",
        t1 - t0, t2 - t1, t3 - t2, time.perf_counter() - t0,
    )
    return system_prompt, lorebook_trace


GENERIC_LLM_ERROR = "No se pudo generar la respuesta. Inténtalo de nuevo."
INTERRUPTED_GENERATION = "Generación interrumpida. Puedes generar otra respuesta."
HEARTBEAT_INTERVAL = 10
GENERATION_LEASE = timedelta(seconds=45)
GENERATION_TIMEOUT = 180
# PostgreSQL serializes admission across API processes. SQLite is used by local tests.
GENERATION_ADMISSION_LOCK = 0x525048554247454E
_sqlite_admission_lock = threading.Lock()


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _expire_generations(session: Session, chat_id: uuid.UUID | None = None) -> bool:
    expired = update(MessageVariant).where(
        MessageVariant.status == VariantStatusEnum.pending,
        func.coalesce(MessageVariant.generation_heartbeat_at, MessageVariant.created_at)
        < _utc_now() - GENERATION_LEASE,
    )
    if chat_id is not None:
        expired = expired.where(MessageVariant.message_id.in_(select(Message.id).where(Message.chat_id == chat_id)))
    result = session.execute(
        expired.values(
            status=VariantStatusEnum.failed,
            content=func.coalesce(func.nullif(MessageVariant.content, ""), INTERRUPTED_GENERATION),
        )
        .execution_options(synchronize_session=False)
    )
    return bool(result.rowcount)


@contextmanager
def _generation_admission(session: Session, user_id: uuid.UUID):
    postgres = session.get_bind().dialect.name == "postgresql"
    with nullcontext() if postgres else _sqlite_admission_lock:
        if postgres:
            session.execute(select(func.pg_advisory_xact_lock(GENERATION_ADMISSION_LOCK)))
        if _expire_generations(session):
            session.expire_all()
        active = MessageVariant.status == VariantStatusEnum.pending
        if session.exec(select(MessageVariant.id).where(active, MessageVariant.generation_user_id == user_id).limit(1)).first():
            raise AppException(409, "GENERATION_IN_PROGRESS", "Ya tienes una respuesta en curso.")
        count = session.exec(select(func.count()).select_from(MessageVariant).where(active)).one()
        if count >= CHAT_MAX_ACTIVE_GENERATIONS:
            raise AppException(503, "GENERATION_CAPACITY", "El servidor está ocupado. Inténtalo de nuevo en unos segundos.")
        yield
        session.commit()


def prepare_send_message(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_in: MessageCreate) -> GenerationJob:
    ensure_generation_allowed(session, user_id)
    chat = get_chat(session, user_id, chat_id)
    ensure_writable(chat)
    lore_messages = _recent_user_messages(session, chat_id, limit=MAX_SCAN_DEPTH - 1)
    system_prompt, lorebook_trace = _build_rag_system_prompt(
        session, user_id, chat, [*lore_messages, message_in.content],
    )

    with _generation_admission(session, user_id):
        new_pos = message_repository.get_last_position(session, chat_id) + 1
        user_msg = Message(chat_id=chat_id, role=RoleEnum.user, position=new_pos)
        assistant_msg = Message(chat_id=chat_id, role=RoleEnum.assistant, position=new_pos + 1)
        session.add_all([user_msg, assistant_msg])
        session.flush()
        user_var = MessageVariant(message_id=user_msg.id, content=message_in.content)
        session.add(user_var)
        session.flush()
        history = build_message_history(session, chat_id)
        ast_var = MessageVariant(
            message_id=assistant_msg.id, content="", status=VariantStatusEnum.pending,
            generation_user_id=user_id, generation_heartbeat_at=_utc_now(), lorebook_trace=lorebook_trace,
        )
        session.add(ast_var)
        job = GenerationJob(
            user_id=user_id, chat_id=chat_id, message_id=assistant_msg.id, variant_id=ast_var.id,
            model=chat.model, temperature=chat.temperature,
            system_prompt=system_prompt, history=history,
            assistant_message=_message_payload(assistant_msg, ast_var),
            user_message=_message_payload(user_msg, user_var),
        )
    return job


def prepare_swipe(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID) -> GenerationJob:
    ensure_generation_allowed(session, user_id)
    chat = get_chat(session, user_id, chat_id)
    ensure_writable(chat)
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
    if msg.role != RoleEnum.assistant:
        raise AppException(400, "INVALID_ROLE", "Solo se puede hacer swipe a mensajes del asistente")

    history = build_message_history(session, chat_id, up_to_position=msg.position)
    lore_messages = _recent_user_messages(session, chat_id, limit=MAX_SCAN_DEPTH, before_position=msg.position)
    system_prompt, lorebook_trace = _build_rag_system_prompt(session, user_id, chat, lore_messages)

    with _generation_admission(session, user_id):
        variants = message_variant_repository.get_variants_by_message(session, message_id)
        active_variant = next((variant for variant in variants if variant.is_active), None)
        if active_variant and active_variant.status != VariantStatusEnum.failed:
            message_repository.delete_messages_after_position(session, chat_id, msg.position, commit=False)
        message_variant_repository.deactivate_all_variants(session, msg.id, commit=False)
        new_variant = MessageVariant(
            message_id=msg.id, content="", status=VariantStatusEnum.pending,
            swipe_index=max((variant.swipe_index for variant in variants), default=-1) + 1,
            generation_user_id=user_id, generation_heartbeat_at=_utc_now(), lorebook_trace=lorebook_trace,
        )
        session.add(new_variant)
        job = GenerationJob(
            user_id=user_id, chat_id=chat_id, message_id=msg.id, variant_id=new_variant.id,
            model=chat.model, temperature=chat.temperature,
            system_prompt=system_prompt, history=history,
            assistant_message=_message_payload(msg, new_variant),
            is_swipe=True,
        )
    return job


def _update_generation(variant_id: uuid.UUID, **values) -> bool:
    with Session(engine) as session:
        result = session.execute(
            update(MessageVariant)
            .where(MessageVariant.id == variant_id, MessageVariant.status == VariantStatusEnum.pending)
            .values(**values)
        )
        session.commit()
        return bool(result.rowcount)


def _heartbeat(variant_id: uuid.UUID, stop: threading.Event) -> None:
    while not stop.wait(HEARTBEAT_INTERVAL):
        try:
            if not _update_generation(variant_id, generation_heartbeat_at=_utc_now()):
                return
        except Exception:
            logger.exception("Could not renew the lease for generation %s", variant_id)


def _run_generation(job: GenerationJob, publish) -> None:
    stop = threading.Event()
    heartbeat = threading.Thread(target=_heartbeat, args=(job.variant_id, stop), daemon=True)
    deadline = time.monotonic() + GENERATION_TIMEOUT
    full_text = ""
    total_tokens = 0
    status = VariantStatusEnum.failed
    try:
        heartbeat.start()
        try:
            with Session(engine) as session:
                ensure_generation_allowed(session, job.user_id)
            chunks = generate_character_response_stream(job.model, job.system_prompt, job.history, job.temperature)
            try:
                for chunk, tokens in chunks:
                    if time.monotonic() >= deadline:
                        raise AppException(504, "GENERATION_TIMEOUT", INTERRUPTED_GENERATION)
                    if chunk:
                        full_text += chunk
                        if not _update_generation(job.variant_id, content=full_text):
                            return
                        publish({"type": "chunk", "content": chunk})
                    if tokens > 0:
                        total_tokens = tokens
            finally:
                close_chunks = getattr(chunks, "close", None)
                if close_chunks:
                    close_chunks()
            status = VariantStatusEnum.completed
        except Exception as error:
            logger.exception("LLM generation failed for chat %s", job.chat_id)
            message = error.message if isinstance(error, AppException) else GENERIC_LLM_ERROR
            full_text = full_text or message
            publish({"type": "error", "content": message})

        if not _update_generation(job.variant_id, content=full_text, status=status):
            return
        if total_tokens > 0 or job.is_swipe:
            with Session(engine) as session:
                if total_tokens > 0:
                    user_repository.add_tokens_used(session, job.user_id, total_tokens)
                if job.is_swipe:
                    message_variant_repository.enforce_variant_limit(session, job.message_id)
        final_message = copy.deepcopy(job.assistant_message)
        final_message["variants"][0].update(content=full_text, status=status.value)
        publish({"type": "assistant_msg", "message": final_message})
        if not job.is_swipe and status == VariantStatusEnum.completed:
            threading.Thread(target=_summarize_chat_if_needed, args=(job.chat_id,), daemon=True).start()
    except Exception:
        logger.exception("Could not finalize generation for chat %s", job.chat_id)
        publish({"type": "error", "content": GENERIC_LLM_ERROR})
    finally:
        stop.set()
        publish(None)


def stream_generation(job: GenerationJob):
    """Start the job immediately. Disconnecting a subscriber only stops SSE delivery."""
    events: SimpleQueue[str | None] = SimpleQueue()
    detached = threading.Event()

    def publish(payload):
        if not detached.is_set():
            events.put(_sse(payload) if payload is not None else None)

    if job.user_message:
        publish({"type": "user_msg", "message": job.user_message})
    threading.Thread(target=_run_generation, args=(job, publish), daemon=True).start()

    def stream():
        try:
            while True:
                try:
                    event = events.get(timeout=10)
                except Empty:
                    yield ": keep-alive\n\n"
                    continue
                if event is None:
                    return
                yield event
        finally:
            detached.set()

    return stream()


def get_variants(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID) -> list[MessageVariant]:
    get_chat(session, user_id, chat_id)  # 404 si el chat no existe o no es del usuario
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
    return message_variant_repository.get_variants_by_message(session, message_id)

def activate_variant(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID, variant_id: uuid.UUID) -> Message:
    chat = get_chat(session, user_id, chat_id)
    ensure_writable(chat)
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
    ensure_writable(chat)
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
        
    active_variant = next((v for v in msg.variants if v.is_active), None)
    if not active_variant:
        raise AppException(500, "NO_ACTIVE_VARIANT", "El mensaje no tiene una variante activa")
        
    if active_variant.status == VariantStatusEnum.pending:
        raise AppException(409, "GENERATION_IN_PROGRESS", "La respuesta todavía se está generando.")

    active_variant.content = update_in.content
    session.add(active_variant)
    msg.is_edited = True
    session.add(msg)
    session.commit()
    session.refresh(msg)
    return msg

def delete_message(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID) -> None:
    chat = get_chat(session, user_id, chat_id)
    ensure_writable(chat)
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
    ensure_writable(chat)
    msg = message_repository.get_message_by_id(session, message_id)
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
    msg.is_pinned = is_pinned
    session.add(msg)
    session.commit()
    session.refresh(msg)
    return msg

