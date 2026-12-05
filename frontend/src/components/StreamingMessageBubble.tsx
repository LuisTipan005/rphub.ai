import { useState, useEffect, useRef } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import { ChatMarkdown, ChatMessage, ChatTyping } from './ChatMessage';
import { ensureStreamOpened, streamErrorMessage, streamEventErrorMessage } from '../lib/api/streamErrors';
import { getFreshToken } from '../lib/api/client';
import type { MessageRead } from '../types/message';

// ── Shared helpers ──────────────────────────────────────────────────────────


// ── Props ────────────────────────────────────────────────────────────────────

interface StreamingMessageBubbleProps {
  chatId: string;
  userText: string;
  characterName?: string;
  characterAvatarUrl?: string;
  onUserMessageCreated: (msg: MessageRead) => void;
  onAssistantMessageCreated: (msg: MessageRead) => void;
  onDone: () => void;
  onRefetch: () => void;
  /** Mensaje para el usuario si el envío falla (p. ej. 429 por rate limiting). */
  onError?: (message: string) => void;
}

// ── Component ────────────────────────────────────────────────────────────────
// This component owns ALL streaming state so that ChatView never re-renders
// while chunks are arriving.

export function StreamingMessageBubble({
  chatId,
  userText,
  characterName,
  characterAvatarUrl,
  onUserMessageCreated,
  onAssistantMessageCreated,
  onDone,
  onRefetch,
  onError,
}: StreamingMessageBubbleProps) {
  // All state lives here — never touches ChatView
  const [content, setContent] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!userText) return;

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    (async () => {
      try {
        const token = await getFreshToken();
        if (ctrl.signal.aborted) return;
        
        await fetchEventSource(
          `${import.meta.env.VITE_API_URL}/api/chats/${chatId}/messages`,
          {
            method: 'POST',
            // A visibility change must not replay this message-creating request.
            openWhenHidden: true,
            signal: ctrl.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ content: userText }),
            onopen: ensureStreamOpened,
            onmessage(ev) {
              const data = JSON.parse(ev.data);
              if (data.type === 'user_msg') {
                onUserMessageCreated(data.message);
              } else if (data.type === 'chunk') {
                // Only THIS component re-renders — ChatView stays frozen
                setContent(prev => prev + data.content);
              } else if (data.type === 'assistant_msg') {
                onAssistantMessageCreated(data.message);
                setContent('');
              } else if (data.type === 'error') {
                // El modelo falló a mitad de respuesta: el backend ya guardó el estado
                // y cierra el stream; aquí solo avisamos al usuario.
                onError?.(streamEventErrorMessage(data));
              }
            },
            onclose() {
              onDone();
              onRefetch();
            },
            onerror(err) {
              if (ctrl.signal.aborted) return;
              console.error('Streaming SSE error:', err);
              onDone();
              throw err;
            },
          },
        );
      } catch (err) {
        if (!ctrl.signal.aborted) {
          console.error(err);
          onError?.(streamErrorMessage(err));
          onDone();
          onRefetch();
        }
      }
    })();

    return () => ctrl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // intentionally empty — fires once per mount

  return (
    <ChatMessage name={characterName || 'Asistente'} avatar={characterAvatarUrl}>
      {content && <ChatMarkdown>{content}</ChatMarkdown>}
      <ChatTyping hasContent={!!content} />
    </ChatMessage>
  );
}
