interface ChatInputProps {
  onSend: (text: string) => void;
  value: string;
  onChange: (text: string) => void;
  isStreaming: boolean;
}

export function ChatInput({ onSend, isStreaming, value, onChange }: ChatInputProps) {

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim() || isStreaming) return;
    
    onSend(value);
  };

  return (
    <div className="sticky bottom-0 bg-base/95 backdrop-blur-sm border-t border-white/5 p-4">
      <form onSubmit={handleSubmit} className="max-w-7xl mx-auto flex items-end gap-3 px-4">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmit(e as unknown as React.FormEvent);
            }
          }}
          disabled={isStreaming}
          placeholder="Escribe tu mensaje..."
          className="flex-1 bg-surface border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted resize-none outline-none transition-all duration-200 focus:border-primary focus:ring-2 focus:ring-primary/25 disabled:opacity-50"
          rows={1}
        />
        <button
          type="submit"
          disabled={!value.trim() || isStreaming}
          className="shrink-0 px-5 py-3 rounded font-body text-sm font-medium bg-primary text-ink transition-all duration-200 hover:bg-primary-hover active:scale-95 disabled:opacity-40 disabled:pointer-events-none"
        >
          Enviar
        </button>
      </form>
    </div>
  );
}
