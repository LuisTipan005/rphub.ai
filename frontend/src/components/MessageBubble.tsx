import { LorebookContextList } from './LorebookContextList';
import { useState, memo } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { ChatMarkdown, ChatMessage, ChatTyping } from './ChatMessage';
import { MessageActions } from './MessageActions';
import type { MessageAction } from './MessageActions';
import { ensureStreamOpened, streamErrorMessage, streamEventErrorMessage } from '../lib/api/streamErrors';
import { getFreshToken } from '../lib/api/client';
import { Trash2, Edit2, RotateCcw, Bookmark, Pin, ChevronLeft, ChevronRight } from 'lucide-react';
import type { MessageRead } from '../types/message';

const variantArrowClass = 'grid size-11 shrink-0 place-items-center rounded-lg text-white hover:bg-white/8 focus-visible:outline-2 focus-visible:outline-primary disabled:text-white/30 disabled:hover:bg-transparent sm:size-9 pointer-coarse:size-11';

// ── Shared helpers ──────────────────────────────────────────────────────────


// ── Props ────────────────────────────────────────────────────────────────────

interface MessageBubbleProps {
  msg: MessageRead;
  chatId: string;
  characterName?: string;
  characterAvatarUrl?: string;
  personaName?: string;
  personaAvatarUrl?: string;
  isAnyStreaming: boolean;
  onDelete: (msgId: string) => void;
  onPin: (msgId: string, isPinned: boolean) => void;
  onRemember: (content: string) => void;
  onEdit: (msgId: string, content: string) => void;
  onSaveEdit: (msgId: string, newContent: string) => void;
  onActivateVariant: (msgId: string, variantId: string) => void;
  onSwipeComplete: (msgId: string, updatedMsg: MessageRead) => void;
  onSwipeStart: () => void;
  onSwipeEnd: () => void;
  onRefetch: () => void;
  /** Mensaje para el usuario si el swipe falla (p. ej. 429 por rate limiting). */
  onError?: (message: string) => void;
  /** Partida de misión terminada: sin acciones (editar, regenerar, borrar, fijar...). */
  readOnly?: boolean;
}

// ── Component ────────────────────────────────────────────────────────────────

export const MessageBubble = memo(function MessageBubble({
  msg,
  chatId,
  characterName,
  characterAvatarUrl,
  personaName,
  personaAvatarUrl,
  isAnyStreaming,
  onDelete,
  onPin,
  onRemember,
  onEdit,
  onSaveEdit,
  onActivateVariant,
  onSwipeComplete,
  onSwipeStart,
  onSwipeEnd,
  onError,
  onRefetch,
  readOnly = false,
}: MessageBubbleProps) {
  // Swipe state lives HERE, isolated from ChatView
  const [isSwiping, setIsSwiping] = useState(false);         // slide-out CSS animation
  const [isInlineSwipe, setIsInlineSwipe] = useState(false); // streaming in-place
  const [swipeContent, setSwipeContent] = useState('');

  // Edit state also isolated per bubble
  const [isEditing, setIsEditing] = useState(false);
  const [editDraft, setEditDraft] = useState('');

  const activeVariant = msg.variants?.find(v => v.is_active) || msg.variants?.[0];
  const activeIndex = activeVariant
    ? (msg.variants?.findIndex(v => v.id === activeVariant.id) ?? 0)
    : 0;
  const totalVariants = msg.variants?.length || 0;
  const previousVariant = msg.variants?.[activeIndex - 1];
  const nextVariant = msg.variants?.[activeIndex + 1];
  const showVariants = msg.role === 'assistant' && totalVariants > 1 && !readOnly && !isEditing && !isSwiping && !isInlineSwipe;
  const content = activeVariant?.content || '';
  const isUser = msg.role === 'user';
  const name = isUser ? (personaName || 'Tú') : (characterName || 'Asistente');
  const avatar = isUser ? personaAvatarUrl : characterAvatarUrl;

  const handleSwipe = async () => {
    if (isAnyStreaming) return;
    onSwipeStart();

    // Phase 1: slide-out
    setIsSwiping(true);
    await new Promise(r => setTimeout(r, 450));

    // Phase 2: inline stream
    setIsSwiping(false);
    setIsInlineSwipe(true);
    setSwipeContent('');
    await new Promise(r => setTimeout(r, 800));

    try {
      const token = await getFreshToken();
      await fetchEventSource(
        `${import.meta.env.VITE_API_URL}/api/chats/${chatId}/messages/${msg.id}/swipe`,
        {
          method: 'POST',
          openWhenHidden: true,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          onopen: ensureStreamOpened,
          onmessage(ev) {
            const data = JSON.parse(ev.data);
            if (data.type === 'chunk') {
              setSwipeContent(prev => prev + data.content);
            } else if (data.type === 'assistant_msg') {
              onSwipeComplete(msg.id, data.message);
              setSwipeContent('');
              setIsInlineSwipe(false);
            } else if (data.type === 'error') {
              onError?.(streamEventErrorMessage(data));
            }
          },
          onclose() {
            setIsInlineSwipe(false);
            onSwipeEnd();
            onRefetch();
          },
          onerror(err) {
            console.error('Swipe SSE error:', err);
            setIsInlineSwipe(false);
            onSwipeEnd();
            throw err;
          },
        },
      );
    } catch (err) {
      setIsInlineSwipe(false);
      onError?.(streamErrorMessage(err));
      onSwipeEnd();
      onRefetch();
    }
  };

  const handleStartEdit = () => {
    setEditDraft(content);
    setIsEditing(true);
    onEdit(msg.id, content);
  };

  const handleSaveEdit = () => {
    if (!editDraft.trim()) return;
    onSaveEdit(msg.id, editDraft);
    setIsEditing(false);
  };

  const actions: MessageAction[] = [
    { label: msg.is_pinned ? 'Desfijar de la memoria' : 'Fijar en memoria', icon: Pin, onSelect: () => onPin(msg.id, !msg.is_pinned) },
    { label: 'Recordar esto', icon: Bookmark, onSelect: () => onRemember(content) },
    { label: 'Editar', icon: Edit2, onSelect: handleStartEdit },
  ];
  if (msg.role === 'assistant') {
    actions.push({
      label: activeVariant?.status === 'failed' ? 'Reintentar respuesta' : 'Generar otra respuesta',
      icon: RotateCcw,
      onSelect: handleSwipe,
      disabled: isAnyStreaming,
    });
  }
  actions.push({ label: 'Eliminar', icon: Trash2, destructive: true, onSelect: () => onDelete(msg.id) });

  return (
    <ChatMessage
      name={name}
      avatar={avatar}
      isUser={isUser}
      isPinned={msg.is_pinned}
      style={{
        transition: 'transform 400ms ease, opacity 400ms ease',
        transform: isSwiping ? 'translateX(1rem)' : undefined,
        opacity: isSwiping ? 0 : undefined,
      }}
      actions={!readOnly && <MessageActions author={name} align={isUser ? 'end' : 'start'} actions={actions} />}
      footer={showVariants && (
        <div role="group" aria-label="Variantes de respuesta"
          className="mt-1 inline-flex max-w-full items-center rounded-xl border border-white/8 bg-panel">
          <button type="button" aria-label="Respuesta anterior" className={variantArrowClass}
            disabled={!previousVariant} onClick={() => previousVariant && onActivateVariant(msg.id, previousVariant.id)}>
            <ChevronLeft size={17} aria-hidden="true" />
          </button>
          <span role="status" className="whitespace-nowrap px-1 text-xs text-white tabular-nums">
            <span className="sr-only">Respuesta </span>{activeIndex + 1} de {totalVariants}
          </span>
          <button type="button" aria-label="Respuesta siguiente" className={variantArrowClass}
            disabled={!nextVariant} onClick={() => nextVariant && onActivateVariant(msg.id, nextVariant.id)}>
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>
      )}
    >
      {isInlineSwipe ? (
        <>
          {swipeContent && <ChatMarkdown>{swipeContent}</ChatMarkdown>}
          <ChatTyping hasContent={!!swipeContent} />
        </>
      ) : isEditing ? (
        <div className="w-[32rem] max-w-full space-y-2">
          <textarea
            value={editDraft}
            onChange={e => setEditDraft(e.target.value)}
            aria-label="Editar mensaje"
            autoFocus
            className="min-h-24 w-full resize-y rounded-xl border border-white/12 bg-base px-3 py-2 font-body text-sm text-white outline-none focus:border-primary/55"
          />
          <div className="flex space-x-2 justify-end">
            <button onClick={() => setIsEditing(false)} className="px-3 py-1.5 text-xs text-muted hover:text-foreground">
              Cancelar
            </button>
            <button
              onClick={handleSaveEdit}
              className="px-3 py-1.5 text-xs bg-primary/20 text-primary-hover rounded hover:bg-primary hover:text-ink transition-colors"
            >
              Guardar
            </button>
          </div>
        </div>
      ) : (
        <>
          <ChatMarkdown>{content}</ChatMarkdown>
          {activeVariant?.status === 'pending' && <ChatTyping hasContent={!!content} />}
          {activeVariant?.status === 'failed' && !readOnly && (
            <p className="mt-2 text-sm text-muted">La respuesta se interrumpió.</p>
          )}

          {msg.role === 'assistant' && activeVariant?.lorebook_trace && activeVariant.status !== 'pending' && (
            <details className="mt-3 rounded-lg border border-white/10 px-2.5 py-1.5 font-body text-xs">
              <summary className="cursor-pointer text-foreground hover:text-white">Contexto del lorebook</summary>
              <div className="mt-2"><LorebookContextList entries={activeVariant.lorebook_trace} /></div>
            </details>
          )}

        </>
      )}
    </ChatMessage>
  );
});
