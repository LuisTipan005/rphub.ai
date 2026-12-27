import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Camera, Check, ChevronDown, FlaskConical, Plus, Search, Trash2, User, X } from 'lucide-react';
import { useCharacters } from '../hooks/useCharacters';
import { useLorebookCharacters, useLorebookEntries, usePreviewLorebook, useSaveLorebookEditor } from '../hooks/useLorebooks';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { lorebookImageUrl } from '../lib/lorebookImageUrl';
import { VISIBILITY_OPTIONS } from '../types/lorebook';
import type { LorebookRead, LorebookEditorEntry, LorebookEditorSave, Visibility } from '../types/lorebook';
import { LoadMoreButton } from './LoadMoreButton';
import { LorebookContextList } from './LorebookContextList';

const input = 'w-full rounded-lg border border-white/10 bg-base px-3 py-2.5 text-sm text-foreground placeholder:text-muted focus:border-primary focus:outline-none';
const label = 'block space-y-1.5 text-sm text-foreground';
const primaryButton = 'rounded-lg bg-primary px-4 py-2 text-sm font-medium text-ink hover:bg-primary-hover disabled:opacity-50';
const secondaryButton = 'inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-foreground hover:border-primary/50 disabled:opacity-50';

const blankEntry: LorebookEditorEntry = {
  title: '', content: '', priority: 0, enabled: true, activation_mode: 'keywords', keywords: null,
};
type DraftEntry = { key: string; value: LorebookEditorEntry };

interface LorebookFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (lorebook: LorebookRead) => void;
  lorebook?: LorebookRead | null;
}

export function LorebookFormModal({ isOpen, onClose, onSaved, lorebook }: LorebookFormModalProps) {
  const { data: entries, isError, refetch } = useLorebookEntries(isOpen ? lorebook?.id ?? '' : '');
  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-base/80 p-3 backdrop-blur-sm sm:p-5">
      {lorebook && !entries ? (
        <section role="dialog" aria-label="Editor de lorebook" className="w-full max-w-md space-y-4 rounded-xl border border-white/10 bg-surface p-5">
          <p role={isError ? 'alert' : 'status'}>{isError ? 'No se pudieron cargar las entradas.' : 'Cargando entradas…'}</p>
          <div className="flex gap-3">
            {isError && <button className={secondaryButton} onClick={() => void refetch()}>Volver a intentar</button>}
            <button className={secondaryButton} onClick={onClose}>Cerrar</button>
          </div>
        </section>
      ) : (
        <LorebookEditor key={lorebook?.id ?? 'new'} lorebook={lorebook} entries={entries ?? []} onClose={onClose} onSaved={onSaved} />
      )}
    </div>,
    document.body,
  );
}

function LorebookEditor({ lorebook, entries, onClose, onSaved }: {
  lorebook?: LorebookRead | null;
  entries: LorebookEditorEntry[];
  onClose: () => void;
  onSaved: (book: LorebookRead) => void;
}) {
  const [name, setName] = useState(lorebook?.name ?? '');
  const [description, setDescription] = useState(lorebook?.description ?? '');
  const [visibility, setVisibility] = useState<Visibility>(lorebook?.visibility ?? 'private');
  const [depth, setDepth] = useState(lorebook?.scan_depth ?? 3);
  const [drafts, setDrafts] = useState<DraftEntry[]>(() => entries.map(entry => ({
    key: entry.id ?? crypto.randomUUID(),
    value: {
      id: entry.id, title: entry.title, content: entry.content, enabled: entry.enabled,
      priority: entry.priority, activation_mode: entry.activation_mode, keywords: entry.keywords,
    },
  })));
  const [selectedKey, setSelectedKey] = useState(drafts[0]?.key);
  const [photo, setPhoto] = useState<File>();
  const [objectUrl, setObjectUrl] = useState<string>();
  const photoInput = useRef<HTMLInputElement>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previous, setPrevious] = useState('');
  const [current, setCurrent] = useState('');
  const [characterLinks, setCharacterLinks] = useState<Record<string, boolean>>({});
  const save = useSaveLorebookEditor();
  const preview = usePreviewLorebook();

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const photoUrl = objectUrl ?? lorebookImageUrl(lorebook?.image_url);
  const selected = drafts.find(entry => entry.key === selectedKey);
  const enabledEntriesWithNoContent = drafts.some(({ value }) => value.enabled && !value.content.trim());
  const data: LorebookEditorSave = {
    name: name.trim(), description, visibility, scan_depth: depth, entries: drafts.map(entry => entry.value), character_links: characterLinks,
  };

  const changeEntry = (changes: Partial<LorebookEditorEntry>) => {
    setDrafts(items => items.map(entry => entry.key === selectedKey ? { ...entry, value: { ...entry.value, ...changes } } : entry));
    preview.reset();
  };

  const addEntry = () => {
    const key = crypto.randomUUID();
    setDrafts(items => [...items, { key, value: { ...blankEntry } }]);
    setSelectedKey(key);
    preview.reset();
  };

  const removeEntry = () => {
    const remaining = drafts.filter(entry => entry.key !== selectedKey);
    setDrafts(remaining);
    setSelectedKey(remaining[0]?.key);
    preview.reset();
  };

  const runPreview = () => {
    const history = previous.split('\n').map(message => message.trim()).filter(Boolean);
    preview.mutate({
      name: data.name,
      scan_depth: depth,
      entries: data.entries,
      messages: [...history, current.trim()].slice(-10),
    });
  };

  return (
    <section role="dialog" aria-label={lorebook ? 'Editar lorebook' : 'Nuevo lorebook'} aria-modal="true" className="flex max-h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-white/10 bg-surface shadow-2xl">
      <header className="flex items-center justify-between border-b border-white/10 px-4 py-4 sm:px-6">
        <h2 className="font-display text-xl text-white">{lorebook ? 'Editar lorebook' : 'Nuevo lorebook'}</h2>
        <button type="button" aria-label="Cerrar editor" disabled={save.isPending} onClick={onClose} className="text-muted hover:text-white"><X size={20} /></button>
      </header>

      <form id="lorebook-editor" onSubmit={event => {
        event.preventDefault();
        if (!save.isPending) save.mutate({ book: lorebook ?? undefined, data, photo }, { onSuccess: onSaved });
      }} className="min-h-0 flex-1 space-y-5 overflow-y-auto p-4 custom-scrollbar sm:p-6">
        <fieldset disabled={save.isPending} className="grid gap-5 sm:grid-cols-[9rem_minmax(0,1fr)]">
          <div>
            <button
              type="button"
              aria-label={photoUrl ? 'Cambiar foto del lorebook' : 'Subir foto del lorebook'}
              onClick={() => photoInput.current?.click()}
              className="group relative mx-auto flex aspect-[3/4] w-full max-w-36 items-center justify-center overflow-hidden rounded-lg border border-dashed border-white/20 bg-base hover:border-primary focus-visible:outline-2 focus-visible:outline-primary"
            >
              {photoUrl ? (
                <>
                  <img src={photoUrl} alt="Foto del lorebook" className="h-full w-full object-cover object-top" />
                  <span className="absolute inset-x-0 bottom-0 bg-base/80 px-2 py-2 text-xs text-white">Cambiar foto</span>
                </>
              ) : (
                <span className="flex flex-col items-center gap-2 text-sm text-muted group-hover:text-primary">
                  <Camera size={22} aria-hidden="true" /> Subir foto
                </span>
              )}
            </button>
            <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={event => {
              const file = event.target.files?.[0];
              if (file) setPhoto(file);
            }} />
          </div>
          <div className="space-y-3">
            <label className={label}>Nombre del lorebook<input required maxLength={160} className={input} value={name} onChange={event => {
              setName(event.target.value);
              preview.reset();
            }} /></label>
            <label className={label}>Descripción<textarea className={`${input} h-20 resize-none`} value={description} onChange={event => setDescription(event.target.value)} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>Visibilidad<select className={input} value={visibility} onChange={event => setVisibility(event.target.value as Visibility)}>
                {VISIBILITY_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select></label>
              <details className="self-end rounded-lg border border-white/10 p-2">
                <summary className="cursor-pointer px-1 text-sm text-muted">Opciones avanzadas</summary>
                <label className={`${label} mt-2`}>Profundidad de búsqueda
                  <input type="number" min={1} max={10} required className={input} value={depth} onChange={event => {
                    setDepth(event.target.valueAsNumber || 1);
                    preview.reset();
                  }} />
                  <span className="text-xs text-muted">Mensajes del usuario que se revisan, incluido el actual.</span>
                </label>
              </details>
            </div>
          </div>
        </fieldset>

        <fieldset disabled={save.isPending} className="min-w-0 space-y-3 border-t border-white/10 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-lg text-white">Entradas</h3>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondaryButton} onClick={() => setShowPreview(open => !open)} aria-expanded={showPreview}>
                <FlaskConical size={15} aria-hidden="true" /> Probar activación
              </button>
              <button type="button" className={secondaryButton} onClick={addEntry}><Plus size={16} aria-hidden="true" /> Añadir entrada</button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-[minmax(12rem,1fr)_minmax(0,2.25fr)]">
            <ul aria-label="Entradas del lorebook" className="max-h-72 space-y-1 overflow-y-auto rounded-lg border border-white/10 bg-base p-2 custom-scrollbar">
              {drafts.length === 0 && <li className="p-3 text-sm text-muted">Añade una entrada para empezar.</li>}
              {drafts.map(({ key, value }, index) => {
                const hasKeys = value.keywords?.split(',').some(word => word.trim());
                return (
                  <li key={key}>
                    <button type="button" aria-pressed={key === selectedKey} onClick={() => setSelectedKey(key)} className="block w-full rounded px-3 py-2 text-left hover:bg-white/5 aria-pressed:border-l-2 aria-pressed:border-primary aria-pressed:bg-primary/10">
                      <span className="block truncate text-sm font-medium">{value.title || `Entrada ${index + 1}`}</span>
                      <span className={`block truncate text-xs ${value.enabled && value.activation_mode === 'keywords' && !hasKeys ? 'text-primary' : 'text-muted'}`}>
                        {!value.enabled ? 'Deshabilitada' : value.activation_mode === 'always' ? 'Siempre activa' : hasKeys ? value.keywords : 'Faltan palabras clave'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {selected && (
              <div className="min-w-0 space-y-3 rounded-lg border border-white/10 bg-panel p-3 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="accent-primary" checked={selected.value.enabled} onChange={event => changeEntry({ enabled: event.target.checked })} /> Habilitada
                  </label>
                  <button type="button" className="inline-flex items-center gap-1 text-sm text-danger" onClick={removeEntry}>
                    <Trash2 size={14} aria-hidden="true" /> Quitar entrada
                  </button>
                </div>
                <label className={label}>Nombre de la entrada<input className={input} maxLength={160} value={selected.value.title} onChange={event => changeEntry({ title: event.target.value })} /></label>
                <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_6rem]">
                  <label className={label}>Activación<select className={input} value={selected.value.activation_mode} onChange={event => changeEntry({ activation_mode: event.target.value as LorebookEditorEntry['activation_mode'] })}>
                    <option value="always">Siempre activa</option>
                    <option value="keywords">Por palabras clave</option>
                  </select></label>
                  <label className={label}>Prioridad<input className={input} type="number" value={selected.value.priority} onChange={event => changeEntry({ priority: event.target.valueAsNumber || 0 })} /></label>
                </div>
                {selected.value.activation_mode === 'keywords' && (
                  <label className={label}>Palabras clave
                    <input className={input} placeholder="faro, torre costera" value={selected.value.keywords ?? ''} onChange={event => changeEntry({ keywords: event.target.value || null })} />
                    <span className="text-xs text-muted">Separa las palabras o frases con comas.</span>
                  </label>
                )}
                <label className={label}>Contenido
                  <textarea className={`${input} h-32 resize-y`} value={selected.value.content} onChange={event => changeEntry({ content: event.target.value })} />
                </label>
              </div>
            )}
          </div>
          {enabledEntriesWithNoContent && <p className="text-sm text-primary">Completa el contenido de las entradas habilitadas para poder guardar.</p>}
        </fieldset>

        {showPreview && (
          <section aria-label="Vista previa de activación" className="space-y-3 rounded-lg border border-primary/25 bg-base/60 p-4">
            <h3 className="font-display text-lg text-white">Vista previa de activación</h3>
            <p className="text-xs text-muted">La prueba usa este lorebook. En el chat, los lorebooks activos comparten el espacio disponible.</p>
            <label className={label}>Mensajes anteriores
              <textarea className={`${input} h-24 resize-y`} placeholder="Un mensaje por línea, del más antiguo al más reciente" value={previous} onChange={event => { setPrevious(event.target.value); preview.reset(); }} />
            </label>
            <label className={label}>Mensaje actual<input className={input} value={current} onChange={event => { setCurrent(event.target.value); preview.reset(); }} /></label>
            <button type="button" className={secondaryButton} disabled={preview.isPending || depth < 1 || depth > 10} onClick={runPreview}>
              {preview.isPending ? 'Calculando…' : 'Ver qué se activa'}
            </button>
            {preview.error && <p role="alert" className="text-sm text-danger">{preview.error.message}</p>}
            {preview.data && <LorebookContextList entries={preview.data} />}
          </section>
        )}

        <LinkedCharacters lorebookId={lorebook?.id} changes={characterLinks} onToggle={(id, next, initial) => {
          setCharacterLinks(previous => {
            const changes = { ...previous };
            if (next === initial) delete changes[id];
            else changes[id] = next;
            return changes;
          });
        }} disabled={save.isPending} />
        {save.error && <p role="alert" className="text-sm text-danger">{save.error.message}</p>}
      </form>

      <footer className="flex justify-end gap-3 border-t border-white/10 p-4 sm:px-6">
        <button type="button" onClick={onClose} disabled={save.isPending} className={secondaryButton}>Cancelar</button>
        <button type="submit" form="lorebook-editor" disabled={save.isPending || !name.trim() || enabledEntriesWithNoContent} className={primaryButton}>
          {save.isPending ? 'Guardando…' : 'Guardar lorebook'}
        </button>
      </footer>
    </section>
  );
}

function LinkedCharacters({ lorebookId, changes, onToggle, disabled }: {
  lorebookId?: string;
  changes: Record<string, boolean>;
  onToggle: (id: string, next: boolean, initial: boolean) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim());
  const { items, isLoading, isError: charactersError, hasMore, isLoadingMore, loadMore } = useCharacters({ mine: true, q: query, enabled: open, lorebookEditor: lorebookId ?? "new" });
  const { data: linked, isLoading: isLoadingLinks, isError: linksError } = useLorebookCharacters(lorebookId);
  const linkedIds = new Set(linked?.map(character => character.id));
  const canEdit = !lorebookId || Boolean(linked);
  const count = linkedIds.size + Object.entries(changes).reduce((total, [id, link]) =>
    total + Number(link) - Number(linkedIds.has(id)), 0);
  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-panel p-3 sm:p-4">
      <button type="button" className={`${secondaryButton} w-full justify-between`} aria-expanded={open} onClick={() => setOpen(value => !value)}>
        <span className="inline-flex items-center gap-2">
          <BookOpen size={16} aria-hidden="true" /> Personajes vinculados
          {canEdit && <span className="text-xs text-muted">{count}</span>}
        </span>
        <ChevronDown size={16} aria-hidden="true" className={open ? 'rotate-180' : ''} />
      </button>
      {open && (
        <div className="space-y-3">
          <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-base px-3 focus-within:border-primary/60">
            <Search size={15} aria-hidden="true" className="shrink-0 text-muted" />
            <span className="sr-only">Buscar personajes para vincular</span>
            <input type="search" placeholder="Buscar tus personajes" value={search} onChange={event => setSearch(event.target.value)}
              onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}
              className="w-full min-w-0 py-2 text-sm text-foreground outline-none placeholder:text-muted" />
          </label>
          <p className="text-xs text-muted">Los cambios se aplicarán al guardar el lorebook.</p>
          {charactersError || linksError ? (
            <p role="alert" className="text-sm text-danger">No se pudieron cargar los personajes o sus vínculos.</p>
          ) : isLoading || isLoadingLinks || query !== search.trim() ? (
            <p role="status" className="text-sm text-muted">Cargando personajes…</p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted">{query ? 'No hay personajes que coincidan.' : 'No tienes personajes para vincular.'}</p>
          ) : (
            <ul aria-label="Personajes disponibles" className="grid max-h-72 gap-2 overflow-y-auto p-1 custom-scrollbar sm:grid-cols-2">
              {items.map(character => {
                const initial = linkedIds.has(character.id);
                const isLinked = changes[character.id] ?? initial;
                const action = character.lorebook_actions?.[initial ? 'unlink' : 'link'];
                if (!action) return null;
                const photo = lorebookImageUrl(character.avatar_url);
                return (
                  <li key={character.id} className="min-w-0">
                    <button type="button" aria-pressed={isLinked} disabled={!canEdit || disabled}
                      className="flex w-full items-center gap-3 rounded-xl border border-white/10 bg-surface p-2 text-left transition-colors hover:border-primary/35 focus-visible:outline-2 focus-visible:outline-primary aria-pressed:border-primary/35 aria-pressed:bg-primary/10 disabled:opacity-60"
                      onClick={() => onToggle(character.id, !isLinked, initial)}>
                      <span className="grid h-14 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-tile text-muted">
                        {photo ? <img src={photo} alt="" loading="lazy" className="h-full w-full object-cover" /> : <User size={20} aria-hidden="true" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-foreground">{character.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-muted">{VISIBILITY_OPTIONS.find(option => option.value === character.visibility)?.short}</span>
                      </span>
                      <span className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-xs ${isLinked ? 'border-primary/20 text-primary' : 'border-white/10 text-muted'}`}>
                        {isLinked ? <><Check size={13} aria-hidden="true" /> Vinculado</> : 'Vincular'}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} />
        </div>
      )}
    </div>
  );
}
