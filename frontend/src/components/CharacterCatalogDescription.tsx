import ReactMarkdown from 'react-markdown';
import { markdownComponents } from '../lib/markdownComponents';

export function CharacterCatalogDescription({ children }: { children: string }) {
  return (
    <div className="break-words font-body text-sm leading-relaxed text-warm/85 [&_blockquote]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-bronze/60 [&_blockquote]:pl-3 [&_h1]:mb-2 [&_h1]:text-xl [&_h2]:mb-2 [&_h2]:text-lg [&_h3]:mb-2 [&_h3]:text-base [&_img]:my-3 [&_img]:max-h-80 [&_img]:max-w-full [&_img]:rounded">
      <ReactMarkdown components={markdownComponents} skipHtml>{children}</ReactMarkdown>
    </div>
  );
}
