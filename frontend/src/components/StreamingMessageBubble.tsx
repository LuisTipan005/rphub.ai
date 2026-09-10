import { useState, useEffect, useRef } from 'react';
import { fetchEventSource } from '@microsoft/fetch-event-source';
import ReactMarkdown from 'react-markdown';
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

const markdownComponents = {
  p: ({ node, ...props }: any) => <p className="mb-3 last:mb-0" {...props} />,
  em: ({ node, ...props }: any) => <em className="text-bronze/90 italic" {...props} />,
  strong: ({ node, ...props }: any) => <strong className="font-bold text-bronze-light" {...props} />,
  ul: ({ node, ...props }: any) => <ul className="list-disc pl-5 mb-3" {...props} />,
  ol: ({ node, ...props }: any) => <ol className="list-decimal pl-5 mb-3" {...props} />,
  li: ({ node, ...props }: any) => <li className="mb-1" {...props} />,
  a: ({ node, ...props }: any) => <a className="text-bronze underline hover:text-bronze-light" {...props} />,
  code: ({ node, inline, ...props }: any) =>
    inline
      ? <code className="bg-white/5 rounded px-1.5 py-0.5 font-mono text-sm" {...props} />
      : <pre className="bg-white/5 p-3 rounded my-3 overflow-x-auto"><code className="font-mono text-sm" {...props} /></pre>,
};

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
            signal: ctrl.signal,
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ content: userText }),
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
          onDone();
        }
      }
    })();

    return () => ctrl.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // intentionally empty — fires once per mount

  return (
    <div className="max-w-7xl mx-auto px-6 py-3 animate-in fade-in transition-all duration-150 ease-out">
      <div className="flex items-center gap-4 mb-3">
        <div className="w-10 h-10 rounded-full overflow-hidden bg-surface2 border border-white/10 shrink-0 shadow-glow-bronze-sm">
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
        <span className="flex items-center gap-2 font-mono text-base uppercase tracking-widest text-bronze-light">
          {characterName || 'Assistant'}
          {!content && (
            <span className="flex gap-0.5">
              <span className="w-1 h-1 rounded-full bg-bronze animate-pulse [animation-delay:0ms]" />
              <span className="w-1 h-1 rounded-full bg-bronze animate-pulse [animation-delay:150ms]" />
              <span className="w-1 h-1 rounded-full bg-bronze animate-pulse [animation-delay:300ms]" />
            </span>
          )}
        </span>
      </div>
      <div className="font-display text-[19px] leading-relaxed text-warm whitespace-pre-wrap">
        <ReactMarkdown components={markdownComponents}>{content}</ReactMarkdown>
        {!content.endsWith('\n') && (
          <span className="inline-block w-[2px] h-4 bg-bronze ml-0.5 animate-pulse align-middle" />
        )}
      </div>
    </div>
  );
}
