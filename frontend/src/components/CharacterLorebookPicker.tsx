import { useEffect, useId, useRef, useState } from 'react';
import { BookOpen, Check, ChevronDown, Search, X } from 'lucide-react';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useLorebooks } from '../hooks/useLorebooks';
import { lorebookImageUrl } from '../lib/lorebookImageUrl';
import type { LorebookRead } from '../types/lorebook';
import { LoadMoreButton } from './LoadMoreButton';

interface CharacterLorebookPickerProps {
  selected: LorebookRead[];
  initiallyLinked?: LorebookRead[];
  characterId?: string;
  onToggle: (lorebook: LorebookRead) => void;
  userId?: string;
  disabled: boolean;
}

export function CharacterLorebookPicker({ selected, initiallyLinked, characterId, onToggle, userId, disabled }: CharacterLorebookPickerProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim());
  const { items, isLoading, loadMore, hasMore, isLoadingMore } = useLorebooks({
    includePublic: true,
    characterId,
    q: query,
    enabled: open,
  });
  const panelId = useId();
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    searchInput.current?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  const selectedIds = new Set(selected.map(lorebook => lorebook.id));
  const waiting = isLoading || query !== search.trim();

  return (
    <div
      ref={picker}
      className="space-y-2"
      onKeyDown={event => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <p className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-muted">
        <BookOpen size={13} aria-hidden="true" />
        Lorebooks
      </p>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(value => !value)}
        className="flex w-full items-center justify-between gap-3 rounded border border-white/10 bg-base px-3 py-2 text-left text-sm text-foreground hover:border-primary/60 focus-visible:outline-2 focus-visible:outline-primary"
      >
        Seleccionar lorebooks
        <ChevronDown size={16} aria-hidden="true" className={open ? 'rotate-180 text-muted' : 'text-muted'} />
      </button>

      <div id={panelId} hidden={!open} className="rounded-lg border border-white/10 bg-base p-2">
        <div className="flex items-center gap-2 rounded border border-white/10 px-2 focus-within:border-primary">
          <Search size={15} aria-hidden="true" className="shrink-0 text-muted" />
          <input
            ref={searchInput}
            type="search"
            aria-label="Buscar lorebooks"
            placeholder="Buscar por nombre"
            value={search}
            onChange={event => setSearch(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') event.preventDefault();
            }}
            className="w-full min-w-0 bg-transparent py-2 text-sm text-foreground outline-none"
          />
        </div>

        {waiting ? (
          <p role="status" className="p-3 text-sm text-muted">Buscando lorebooks…</p>
        ) : items.length === 0 ? (
          <p role="status" className="p-3 text-sm text-muted">
            {query ? 'No se encontraron lorebooks.' : 'No hay lorebooks disponibles.'}
          </p>
        ) : (
          <ul aria-label="Lorebooks disponibles" className="mt-2 max-h-52 space-y-1 overflow-y-auto custom-scrollbar">
            {items.map(lorebook => {
              const isSelected = selectedIds.has(lorebook.id);
              const initial = initiallyLinked?.find(book => book.id === lorebook.id);
              if (initiallyLinked && (initial ? !initial.actions?.unlink : !lorebook.actions?.link)) return null;
              const cover = lorebookImageUrl(lorebook.image_url);
              return (
                <li key={lorebook.id}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    disabled={disabled}
                    onClick={() => onToggle(lorebook)}
                    className="flex w-full items-center justify-between gap-2 rounded px-3 py-2 text-left text-sm text-foreground hover:bg-white/5 aria-pressed:bg-primary/10 disabled:opacity-60"
                  >
                    <span className="grid h-11 w-10 shrink-0 place-items-center overflow-hidden rounded-md bg-tile text-muted">
                      {cover ? <img src={cover} alt="" loading="lazy" className="h-full w-full object-cover" /> : <BookOpen size={17} aria-hidden="true" />}
                    </span>
                    <span className="min-w-0 flex-1 break-words">
                      {lorebook.name}
                      {lorebook.user_id !== userId && <span className="ml-2 text-xs text-muted">Público</span>}
                    </span>
                    {isSelected && <Check size={16} aria-hidden="true" className="shrink-0 text-primary" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {!waiting && <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} />}
      </div>

      {selected.length > 0 && (
        <ul aria-label="Lorebooks seleccionados" className="flex flex-wrap gap-2">
          {selected.map(lorebook => (
            <li key={lorebook.id} className="flex max-w-full items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 py-1 pl-2.5 pr-1 text-xs text-foreground">
              <span className="min-w-0 break-words">{lorebook.name}</span>
              {lorebook.user_id !== userId && lorebook.visibility === 'private' && (
                <span className="text-danger">No disponible</span>
              )}
              {(!initiallyLinked || lorebook.actions?.unlink || (!initiallyLinked.some(book => book.id === lorebook.id) && lorebook.actions?.link)) && <button
                type="button"
                aria-label={`Quitar ${lorebook.name}`}
                onClick={() => onToggle(lorebook)}
                disabled={disabled}
                className="shrink-0 rounded-full p-1 text-muted hover:bg-white/10 hover:text-foreground disabled:opacity-60"
              >
                <X size={13} aria-hidden="true" />
              </button>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
