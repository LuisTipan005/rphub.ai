import { ArrowUp } from 'lucide-react';

interface ChatInputProps {
  onSend: (text: string) => void;
  value: string;
  onChange: (text: string) => void;
  isStreaming: boolean;
}

export function ChatInput({ onSend, isStreaming, value, onChange }: ChatInputProps) {
  const canSend = !!value.trim() && !isStreaming;

  return (
    <div className="shrink-0 border-t border-white/6 bg-base px-3 pt-2.5 pb-3 sm:px-6">
      <form
        aria-label="Enviar un mensaje"
        onSubmit={event => {
          event.preventDefault();
          if (canSend) onSend(value);
        }}
        className="mx-auto flex w-full max-w-3xl items-end gap-2 rounded-2xl border border-white/12 bg-surface p-1.5 shadow-lg shadow-black/20 transition-colors focus-within:border-primary/45 sm:p-2"
      >
        <textarea
          value={value}
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          disabled={isStreaming}
          aria-label="Mensaje"
          placeholder="Escribe tu mensaje..."
          className="min-h-10 max-h-[min(10rem,25dvh)] min-w-0 flex-1 field-sizing-content resize-none overflow-y-auto overscroll-y-contain bg-transparent px-2.5 py-2.5 font-body text-[16px] leading-5 text-white placeholder:text-muted outline-none custom-scrollbar"
          rows={1}
        />
        <button
          type="submit"
          aria-label="Enviar"
          disabled={!canSend}
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-ink transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:bg-raised disabled:text-muted"
        >
          <ArrowUp size={20} aria-hidden="true" />
        </button>
      </form>
      <div className="mx-auto mt-2 flex max-w-3xl flex-wrap justify-center gap-x-4 gap-y-1 px-1 text-center text-[11px] leading-4 text-muted sm:justify-between">
        <p>Las respuestas las genera una IA y pueden contener errores o información inventada.</p>
        <p className="hidden pointer-fine:block">
          <kbd className="font-body">Mayús + Intro</kbd> para un salto de línea
        </p>
      </div>
    </div>
  );
}
