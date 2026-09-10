import { useState } from 'react';

interface ChatInputProps {
  onSend: (text: string) => void;
  isStreaming: boolean;
}

export function ChatInput({ onSend, isStreaming }: ChatInputProps) {
  const [inputValue, setInputValue] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim() || isStreaming) return;
    
    onSend(inputValue);
    setInputValue('');
  };

  return (
    <div className="sticky bottom-0 bg-base/95 backdrop-blur-sm border-t border-white/5 p-4">
      <form onSubmit={handleSubmit} className="max-w-7xl mx-auto flex items-end gap-3 px-4">
        <textarea
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit(e as unknown as React.FormEvent);
            }
          }}
          disabled={isStreaming}
          placeholder="Escribe tu mensaje..."
          className="flex-1 bg-surface border border-white/10 rounded px-4 py-3 font-body text-sm text-warm placeholder:text-muted resize-none outline-none transition-all duration-200 focus:border-bronze focus:ring-2 focus:ring-bronze/25 disabled:opacity-50"
          rows={1}
        />
        <button
          type="submit"
          disabled={!inputValue.trim() || isStreaming}
          className="shrink-0 px-5 py-3 rounded font-body text-sm font-medium bg-bronze text-base transition-all duration-200 hover:bg-bronze-light active:scale-95 disabled:opacity-40 disabled:pointer-events-none"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
