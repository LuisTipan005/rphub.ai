import { useState, memo } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import ReactMarkdown from 'react-markdown';
import { markdownComponents } from '../lib/markdownComponents';
import { ensureStreamOpened, streamErrorMessage, streamEventErrorMessage } from '../lib/api/streamErrors';
import { useAuthStore } from '../store/authStore';
import axios from 'axios';
import { Trash2, Edit2, RotateCcw, Bookmark, Pin } from 'lucide-react';
import type { MessageRead } from '../types/message';

// ── Shared helpers ──────────────────────────────────────────────────────────

async function getFreshToken(): Promise<string> {
  const token = useAuthStore.getState().accessToken;
  if (!token) throw new Error('No token');
  try {
    const payload = JSON.parse(atob(token.split('.')[1]));
    if (payload.exp * 1000 - Date.now() < 30_000) {
      const res = await axios.post(
        `${import.meta.env.VITE_API_URL}/api/auth/refresh`,
        {},
        { withCredentials: true },
      );
      useAuthStore.getState().setAccessToken(res.data.access_token);
      return res.data.access_token;
    }
  } catch { /* keep current token */ }
  return token;
}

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
  const content = activeVariant?.content || '';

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

  return (
    <div
      className="group max-w-7xl mx-auto px-6 py-3 relative"
      style={{
        transition: 'transform 400ms cubic-bezier(0.4, 0, 0.2, 1), opacity 400ms ease, height 150ms ease-out',
        transform: isSwiping ? 'translateX(60px)' : 'translateX(0)',
        opacity: isSwiping ? 0 : 1,
        animation: !isSwiping && !isInlineSwipe ? 'slide-in-from-bottom 500ms ease both' : 'none',
      }}
    >
      {/* Header row */}
      <div className="flex justify-between items-center mb-2">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 rounded-full overflow-hidden bg-tile border border-white/10 shrink-0 shadow-glow-primary-sm">
            {msg.role === 'user' ? (
              personaAvatarUrl ? (
                <img
                  src={personaAvatarUrl.startsWith('http') ? personaAvatarUrl : `${import.meta.env.VITE_API_URL}${personaAvatarUrl}`}
                  alt={personaName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted/30 font-display text-lg">
                  {personaName?.charAt(0) || 'T'}
                </div>
              )
            ) : (
              characterAvatarUrl ? (
                <img
                  src={characterAvatarUrl.startsWith('http') ? characterAvatarUrl : `${import.meta.env.VITE_API_URL}${characterAvatarUrl}`}
                  alt={characterName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-muted/30 font-display text-lg">
                  {characterName?.charAt(0) || 'A'}
                </div>
              )
            )}
          </div>
          <span className="block font-mono text-base uppercase tracking-widest text-white">
            {msg.role === 'user' ? (personaName || 'Tú') : (characterName || 'Assistant')}
          </span>
        </div>

        {/* Hover Actions (no en una partida terminada) */}
        {!readOnly && <div className="flex space-x-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-200">
          <button
            onClick={() => onPin(msg.id, !msg.is_pinned)}
            className={`p-1 rounded ${msg.is_pinned ? 'text-primary bg-primary/10' : 'text-muted hover:text-primary-hover hover:bg-white/5'}`}
            title={msg.is_pinned ? 'Desfijar' : 'Fijar en memoria'}
          >
            <Pin size={14} className={msg.is_pinned ? 'fill-current' : ''} />
          </button>
          <button
            onClick={() => onRemember(content)}
            className="p-1 text-muted hover:text-primary-hover hover:bg-white/5 rounded"
            title="Recordar esto"
          >
            <Bookmark size={14} />
          </button>
          <button
            onClick={handleStartEdit}
            className="p-1 text-muted hover:text-primary-hover hover:bg-white/5 rounded"
            title="Editar"
          >
            <Edit2 size={14} />
          </button>
          {msg.role === 'assistant' && (
            <button
              onClick={handleSwipe}
              disabled={isAnyStreaming}
              className="p-1 text-muted hover:text-primary hover:bg-white/5 rounded disabled:opacity-30"
              title="Generar otra respuesta"
            >
              <RotateCcw size={14} className={isSwiping ? 'animate-spin' : ''} />
            </button>
          )}
          <button
            onClick={() => onDelete(msg.id)}
            className="p-1 text-muted hover:text-danger hover:bg-danger/10 rounded"
            title="Eliminar"
          >
            <Trash2 size={14} />
          </button>
        </div>}
      </div>

      {/* Content area */}
      {isInlineSwipe ? (
        <div className="font-display text-[19px] leading-relaxed markdown-content whitespace-pre-wrap transition-all duration-150 ease-out">
          {swipeContent ? (
            <>
              <ReactMarkdown components={markdownComponents}>{swipeContent}</ReactMarkdown>
              {!swipeContent.endsWith('\n') && (
                <span className="inline-block w-[2px] h-4 bg-primary ml-0.5 animate-pulse align-middle" />
              )}
            </>
          ) : (
            <span className="flex gap-1 items-center h-7">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse [animation-delay:0ms]" />
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse [animation-delay:150ms]" />
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse [animation-delay:300ms]" />
            </span>
          )}
        </div>
      ) : isEditing ? (
        <div className="mt-2 space-y-2">
          <textarea
            value={editDraft}
            onChange={e => setEditDraft(e.target.value)}
            className="w-full bg-surface border border-white/10 rounded px-3 py-2 font-body text-sm text-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none min-h-[100px] resize-y"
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
        <div className="font-display text-[19px] leading-relaxed markdown-content whitespace-pre-wrap">
          <ReactMarkdown components={markdownComponents}>{content}</ReactMarkdown>
          {activeVariant?.status === 'pending' && (
            <p role="status" className="text-sm text-muted">Generando respuesta…</p>
          )}
          {activeVariant?.status === 'failed' && !readOnly && (
            <button
              type="button"
              disabled={isAnyStreaming}
              onClick={handleSwipe}
              className="mt-2 text-sm text-primary underline disabled:opacity-50"
            >
              Reintentar respuesta
            </button>
          )}

          {msg.role === 'assistant' && totalVariants > 1 && !readOnly && (
            <div className="flex items-center gap-3 mt-4 text-xs font-mono text-muted/60 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                disabled={activeIndex === 0}
                onClick={() => onActivateVariant(msg.id, msg.variants![activeIndex - 1].id)}
                className="hover:text-primary transition-colors disabled:opacity-30 disabled:hover:text-muted/60"
              >
                {'<'}
              </button>
              <span className="tracking-widest">{activeIndex + 1}/{totalVariants}</span>
              <button
                disabled={activeIndex === totalVariants - 1}
                onClick={() => onActivateVariant(msg.id, msg.variants![activeIndex + 1].id)}
                className="hover:text-primary transition-colors disabled:opacity-30 disabled:hover:text-muted/60"
              >
                {'>'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});
