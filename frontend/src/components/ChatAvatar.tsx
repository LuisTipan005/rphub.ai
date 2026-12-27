import { useState } from 'react';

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
