import ReactMarkdown from 'react-markdown';
import { markdownComponents } from '../lib/markdownComponents';

export function CharacterCatalogDescription({ children }: { children: string }) {
  return (
    <div className="markdown-content break-words font-body text-sm leading-relaxed [&_img]:my-3 [&_img]:max-h-80 [&_img]:max-w-full [&_img]:rounded">
      <ReactMarkdown components={markdownComponents} skipHtml>{children}</ReactMarkdown>
    </div>
  );
}
