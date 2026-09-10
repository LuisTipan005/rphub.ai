import uuid
import json
import traceback
import time
from sqlmodel import Session, select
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

def _summarize_chat_if_needed(session: Session, chat, chat_id: uuid.UUID) -> None:
    """
    Called after each bot response. Every SUMMARIZE_EVERY_N_TURNS messages,
    summarizes the portion of history outside the active window and persists
    it as chat.context_summary.
    """
    from app.core.llm_models import DEFAULT_SUMMARIZER_MODEL
    from app.repositories import chat_repository as cr
    
    # Count non-initial messages to determine whether to trigger
    total_pos = message_repository.get_last_position(session, chat_id)
    if total_pos < 0:
        return
    total_turns = (total_pos + 1) // 2  # Each turn = user + assistant msg
    if total_turns == 0 or total_turns % SUMMARIZE_EVERY_N_TURNS != 0:
        return

    # Fetch the messages outside the active window (older ones)
    window_start_pos = max(0, total_pos - MAX_HISTORY_MESSAGES * 2)
    if window_start_pos == 0:
        return  # Not enough history to summarize yet

    old_messages = message_repository.get_messages_by_chat(
        session, chat_id, before_position=window_start_pos
    )
    if not old_messages:
        return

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
    summarizer_messages = [{"role": "user", "content": conversation_text}]

    import logging
    logger = logging.getLogger(__name__)
    logger.info(f"[SUMMARIZER] Triggering summarization for chat {chat_id} at turn {total_turns}")

    summary, _ = generate_character_response(
        model=DEFAULT_SUMMARIZER_MODEL,
        system_prompt=summarizer_prompt,
        messages=summarizer_messages,
        temperature=0.3,
    )

    if summary:
        chat.context_summary = summary
        session.add(chat)
        session.commit()
        logger.info(f"[SUMMARIZER] Summary saved for chat {chat_id}")


def send_message_stream(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_in: MessageCreate):

    chat = get_chat(session, user_id, chat_id)
    last_pos = message_repository.get_last_position(session, chat_id)
    new_pos = last_pos + 1 if last_pos >= 0 else 0
    
    # User Message
    user_msg = Message(chat_id=chat_id, role=RoleEnum.user, position=new_pos)
    message_repository.create_message(session, user_msg)
    user_var = MessageVariant(message_id=user_msg.id, content=message_in.content, status=VariantStatusEnum.completed, is_active=True, swipe_index=0)
    message_variant_repository.create_variant(session, user_var)
    
    char = character_service.get_character(session, user_id, chat.character_id)
    persona = persona_service.get_persona(session, user_id, chat.persona_id)
    
    # Compute the message embedding ONCE — shared by lorebook and memory queries
    t0 = time.time()
    message_vector = _embedding_function([message_in.content])[0]
    t1 = time.time()
    print(f"\\n[TIMING] embedding inference: {t1-t0:.3f}s")

    # Hybrid lorebook retrieval: keyword match (guaranteed) + semantic search (flexible)
    active_lorebooks = chat_repository.get_lorebooks_by_chat(session, chat_id)
    active_lorebook_ids = [cl.lorebook_id for cl in active_lorebooks if cl.is_active]
    active_entries = get_activated_entries(session, active_lorebook_ids, message_in.content, message_vector)
    t2 = time.time()
    print(f"[TIMING] lorebook entries: {t2-t1:.3f}s")

    # Get semantic memories (reuses the same vector, zero extra ONNX cost)
    memory_results = chroma_repository.query_memories(str(chat_id), message_vector, n_results=3)
    relevant_memories = memory_results.get("documents", [[]])[0] if memory_results and "documents" in memory_results else []
    t3 = time.time()
    print(f"[TIMING] memories retrieval: {t3-t2:.3f}s")

    system_prompt = build_system_prompt(
        character=char, 
        persona=persona, 
        active_lorebook_entries=active_entries, 
        relevant_memories=relevant_memories,
        context_summary=chat.context_summary,
        scenario=chat.scenario,
        current_objective=chat.current_objective,
    )
    t4 = time.time()
    print(f"[TIMING] prompt build: {t4-t3:.3f}s")
    print(f"[TIMING] TOTAL RAG TIME antes de LLM: {t4-t0:.3f}s\\n")
    
    history = build_message_history(session, chat_id)
    
    # Assistant Message
    assistant_msg = Message(chat_id=chat_id, role=RoleEnum.assistant, position=new_pos + 1)
    message_repository.create_message(session, assistant_msg)
    ast_var = MessageVariant(message_id=assistant_msg.id, content="", status=VariantStatusEnum.pending, is_active=True, swipe_index=0)
    message_variant_repository.create_variant(session, ast_var)

    user_dict = {
        "id": str(user_msg.id), "chat_id": str(chat_id), "role": user_msg.role.value,
        "is_initial": False, "position": user_msg.position, "created_at": user_msg.created_at.isoformat(),
        "variants": [{"id": str(user_var.id), "content": user_var.content, "status": user_var.status.value, "is_active": True, "swipe_index": 0, "created_at": user_var.created_at.isoformat()}]
    }
    yield f"data: {json.dumps({'type': 'user_msg', 'message': user_dict})}\n\n"

    try:
        full_text = ""
        total_tokens = 0
        stream = generate_character_response_stream(chat.model, system_prompt, history, chat.temperature)
        for chunk, tokens in stream:
            if chunk:
                full_text += chunk
                yield f"data: {json.dumps({'type': 'chunk', 'content': chunk})}\n\n"
            if tokens > 0:
                total_tokens = tokens
            
        ast_var.content = full_text
        ast_var.status = VariantStatusEnum.completed
        if total_tokens > 0:
            user_repository.add_tokens_used(session, chat.user_id, total_tokens)
    except Exception as e:
        traceback.print_exc()
        error_msg = f"Error de IA: {str(e)}"
        ast_var.status = VariantStatusEnum.failed
        ast_var.content = full_text if 'full_text' in locals() and full_text else error_msg
        yield f"data: {json.dumps({'type': 'error', 'content': error_msg})}\n\n"
    
    session.add(ast_var)
    session.commit()
    
    ast_dict = {
        "id": str(assistant_msg.id), "chat_id": str(chat_id), "role": assistant_msg.role.value,
        "is_initial": False, "position": assistant_msg.position, "created_at": assistant_msg.created_at.isoformat(),
        "variants": [{"id": str(ast_var.id), "content": ast_var.content, "status": ast_var.status.value, "is_active": True, "swipe_index": 0, "created_at": ast_var.created_at.isoformat()}]
    }
    yield f"data: {json.dumps({'type': 'assistant_msg', 'message': ast_dict})}\n\n"

    # Trigger rolling summarization in background (does not block the stream response)
    try:
        _summarize_chat_if_needed(session, chat, chat_id)
    except Exception:
        pass  # Never fail the main flow due to summarization errors


def swipe_message_stream(session: Session, user_id: uuid.UUID, chat_id: uuid.UUID, message_id: uuid.UUID):
    chat = get_chat(session, user_id, chat_id)
    msg = message_repository.get_message_by_id(session, message_id)
    
    if not msg or msg.chat_id != chat_id:
        raise AppException(404, "MESSAGE_NOT_FOUND", "Mensaje no encontrado")
    if msg.role != RoleEnum.assistant:
        raise AppException(400, "INVALID_ROLE", "Solo se puede hacer swipe a mensajes del asistente")
        
    message_repository.delete_messages_after_position(session, chat_id, msg.position)

    existing_variants = message_variant_repository.get_variants_by_message(session, message_id)
    new_index = len(existing_variants)
    
    history = build_message_history(session, chat_id, up_to_position=msg.position)
                
    char = character_service.get_character(session, user_id, chat.character_id)
    persona = persona_service.get_persona(session, user_id, chat.persona_id)
    
    # Compute the query embedding ONCE — shared by lorebook and memory queries
    query_text = history[-1]["content"] if history else char.name
    query_vector = _embedding_function([query_text])[0]

    # Hybrid lorebook retrieval: keyword match (guaranteed) + semantic search (flexible)
    active_lorebooks = chat_repository.get_lorebooks_by_chat(session, chat_id)
    active_lorebook_ids = [cl.lorebook_id for cl in active_lorebooks if cl.is_active]
    active_entries = get_activated_entries(session, active_lorebook_ids, query_text, query_vector)

    # Get semantic memories (reuses the same vector, zero extra ONNX cost)
    memory_results = chroma_repository.query_memories(str(chat_id), query_vector, n_results=3)
    relevant_memories = memory_results.get("documents", [[]])[0] if memory_results and "documents" in memory_results else []

    system_prompt = build_system_prompt(
        character=char, 
        persona=persona, 
        active_lorebook_entries=active_entries, 
        relevant_memories=relevant_memories,
        context_summary=chat.context_summary,
        scenario=chat.scenario,
        current_objective=chat.current_objective,
    )

    message_variant_repository.deactivate_all_variants(session, msg.id)

    new_variant = MessageVariant(
        message_id=msg.id,
        content="",
        status=VariantStatusEnum.pending,
        is_active=True,
        swipe_index=new_index
    )
    new_variant = message_variant_repository.create_variant(session, new_variant)

    try:
        full_text = ""
        total_tokens = 0
        stream = generate_character_response_stream(chat.model, system_prompt, history, chat.temperature)
        for chunk, tokens in stream:
            if chunk:
                full_text += chunk
                yield f"data: {json.dumps({'type': 'chunk', 'content': chunk})}\n\n"
            if tokens > 0:
                total_tokens = tokens
            
        new_variant.content = full_text
        new_variant.status = VariantStatusEnum.completed
        if total_tokens > 0:
            user_repository.add_tokens_used(session, chat.user_id, total_tokens)
    except Exception as e:
        traceback.print_exc()
        error_msg = f"Error de IA: {str(e)}"
        new_variant.status = VariantStatusEnum.failed
        new_variant.content = full_text if 'full_text' in locals() and full_text else error_msg
        yield f"data: {json.dumps({'type': 'error', 'content': error_msg})}\n\n"
        
    session.add(new_variant)
    session.commit()
    
    message_variant_repository.enforce_variant_limit(session, msg.id)
    
    ast_dict = {
        "id": str(msg.id), "chat_id": str(chat_id), "role": msg.role.value,
        "is_initial": msg.is_initial, "position": msg.position, "created_at": msg.created_at.isoformat(),
        "variants": [{"id": str(new_variant.id), "content": new_variant.content, "status": new_variant.status.value, "is_active": True, "swipe_index": new_index, "created_at": new_variant.created_at.isoformat()}]
    }
    yield f"data: {json.dumps({'type': 'assistant_msg', 'message': ast_dict})}\n\n"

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

