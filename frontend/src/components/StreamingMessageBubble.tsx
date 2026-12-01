import { useState, useEffect, useRef } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import ReactMarkdown from 'react-markdown';
import { markdownComponents } from '../lib/markdownComponents';
import { ensureStreamOpened, streamErrorMessage, streamEventErrorMessage } from '../lib/api/streamErrors';
import { useAuthStore } from '../store/authStore';
import axios from 'axios';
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
    <div className="max-w-7xl mx-auto px-6 py-3 animate-in fade-in transition-all duration-150 ease-out">
      <div className="flex items-center gap-4 mb-3">
        <div className="w-10 h-10 rounded-full overflow-hidden bg-tile border border-white/10 shrink-0 shadow-glow-primary-sm">
          {characterAvatarUrl ? (
            <img
              src={characterAvatarUrl.startsWith('http') ? characterAvatarUrl : `${import.meta.env.VITE_API_URL}${characterAvatarUrl}`}
              alt={characterName}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-muted/30 font-display text-lg">
              {characterName?.charAt(0) || 'A'}
            </div>
          )}
        </div>
        <span className="flex items-center gap-2 font-mono text-base uppercase tracking-widest text-white">
          {characterName || 'Assistant'}
          {!content && (
            <span className="flex gap-0.5">
              <span className="w-1 h-1 rounded-full bg-primary animate-pulse [animation-delay:0ms]" />
              <span className="w-1 h-1 rounded-full bg-primary animate-pulse [animation-delay:150ms]" />
              <span className="w-1 h-1 rounded-full bg-primary animate-pulse [animation-delay:300ms]" />
            </span>
          )}
        </span>
      </div>
      <div className="font-display text-[19px] leading-relaxed markdown-content whitespace-pre-wrap">
        <ReactMarkdown components={markdownComponents}>{content}</ReactMarkdown>
        {!content.endsWith('\n') && (
          <span className="inline-block w-[2px] h-4 bg-primary ml-0.5 animate-pulse align-middle" />
        )}
      </div>
    </div>
  );
}
