import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import { Pin } from 'lucide-react';
import { markdownComponents } from '../lib/markdownComponents';

function AvatarImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);

  return failed ? null : (
    <img src={src} alt="" decoding="async" onError={() => setFailed(true)}
      className="absolute inset-0 size-full object-cover" />
  );
}

export function ChatAvatar({ name, url, isUser = false }: {
  name: string;
  url?: string;
  isUser?: boolean;
}) {
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? '?';
  const src = url?.startsWith('/') && !url.startsWith('//') ? (import.meta.env.VITE_API_URL ?? '') + url : url;

  return (
    <span aria-hidden="true"
      className={'relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-full border font-body text-sm font-semibold text-white sm:size-10 ' +
        (isUser ? 'border-white/20 bg-raised' : 'border-primary/25 bg-petrol')}>
      {initial}
      {src && <AvatarImage key={src} src={src} />}
    </span>
  );
}

export function ChatMessage({ name, avatar, isUser = false, isPinned = false, actions, footer, style, children }: {
  name: string;
  avatar?: string;
  isUser?: boolean;
  isPinned?: boolean;
  actions?: ReactNode;
  footer?: ReactNode;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <article style={style}
      className={'flex items-start gap-2 sm:gap-3 ' + (isUser ? 'flex-row-reverse' : '')}>
      <span className="mt-0.5">
        <ChatAvatar name={name} url={avatar} isUser={isUser} />
      </span>
      <div className={'flex min-w-0 max-w-[42rem] flex-col ' + (isUser ? 'items-end' : 'items-start')}>
        <span className="mb-1.5 flex max-w-full items-center gap-1.5 break-words px-1 font-body text-sm font-semibold text-white">
          <span className="min-w-0">{name}</span>
          {isPinned && <span title="Fijado en memoria" className="shrink-0 text-muted">
            <Pin size={12} aria-hidden="true" />
            <span className="sr-only">Fijado en memoria</span>
          </span>}
        </span>
        <div className={'flex min-w-0 max-w-full items-start gap-0.5 ' + (isUser ? 'flex-row-reverse' : '')}>
          <div className={'min-w-0 border px-3.5 py-2.5 sm:px-4 sm:py-3 ' +
            (isUser ? 'rounded-2xl rounded-tr-sm border-white/12 bg-raised' : 'rounded-2xl rounded-tl-sm border-white/8 bg-panel')}>
            {children}
          </div>
          {actions}
        </div>
        {footer}
      </div>
    </article>
  );
}

export function ChatMarkdown({ children }: { children: string }) {
  return (
    <div className="markdown-content chat-markdown font-body text-[15px] leading-[1.65] sm:text-[16px]">
      <ReactMarkdown components={markdownComponents} skipHtml>{children}</ReactMarkdown>
    </div>
  );
}

export function ChatTyping({ hasContent = false }: { hasContent?: boolean }) {
  return (
    <div role="status" className={'flex items-center gap-1 ' + (hasContent ? 'mt-2 h-2' : 'h-5')}>
      <span className={hasContent ? 'sr-only' : 'mr-1 text-xs text-muted'}>Generando respuesta…</span>
      <span aria-hidden="true" className="size-1 rounded-full bg-white/65 motion-safe:animate-pulse" />
      <span aria-hidden="true" className="size-1 rounded-full bg-white/65 motion-safe:animate-pulse [animation-delay:150ms]" />
      <span aria-hidden="true" className="size-1 rounded-full bg-white/65 motion-safe:animate-pulse [animation-delay:300ms]" />
    </div>
  );
}
