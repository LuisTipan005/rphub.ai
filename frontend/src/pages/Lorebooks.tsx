import { LoadMoreButton } from '../components/LoadMoreButton';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutedWords } from '../hooks/useMutedWords';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useAuthStore } from '../store/authStore';
import { 
  useLorebooks, 
  useDeleteLorebook,
  useLorebookEntries,
  type LorebookScope,
} from '../hooks/useLorebooks';
import { lorebookImageUrl } from '../lib/lorebookImageUrl';
import { LorebookFormModal } from '../components/LorebookFormModal';
import { ArrowLeft, ArrowUpRight, BookOpen, ChevronDown, Edit2, KeyRound, Loader2, PauseCircle, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import type { LorebookEntryRead, LorebookRead } from '../types/lorebook';
import { VISIBILITY_OPTIONS } from '../types/lorebook';

const TABS = [
  { value: 'mine', label: 'Todos', empty: 'Tu biblioteca está vacía.' },
  { value: 'linked', label: 'Vinculados', empty: 'Ninguno de tus lorebooks está vinculado a un personaje.' },
] as const satisfies { value: LorebookScope; label: string; empty: string }[];

const visibilityBadgeClass = 'rounded-md border border-white/15 bg-base/90 px-2.5 py-1 text-xs font-medium text-white';
const visibilityLabel = (book: LorebookRead) => VISIBILITY_OPTIONS.find(option => option.value === book.visibility)?.short ?? 'Privado';
const entryCount = (count: number) => `${count} ${count === 1 ? 'entrada' : 'entradas'}`;

export default function Lorebooks({ mine = false }: { mine?: boolean }) {
  const currentUserId = useAuthStore(state => state.user?.id);
  const { isMuted } = useMutedWords();
  const [searchParams, setSearchParams] = useSearchParams();
  const [ownTab, setOwnTab] = useState<'mine' | 'linked'>('mine');
  const tab = mine ? ownTab : 'public';

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const { items: matchingLorebooks, isLoading: isLoadingLorebooks, hasMore, isLoadingMore, loadMore } = useLorebooks({
    scope: tab, q: debouncedSearch,
  });
  const lorebooks = mine ? matchingLorebooks : matchingLorebooks.filter(book => !isMuted(book.name, book.description));
  const canManage = (lb: LorebookRead) => mine && lb.user_id === currentUserId;
  
  const deleteLorebook = useDeleteLorebook();

  const [selectedLorebook, setSelectedLorebook] = useState<LorebookRead | null>(null);
  const openId = searchParams.get('open');
  useEffect(() => {
    if (!openId) return;
    const target = lorebooks.find(lb => lb.id === openId);
    if (target) {
      setSelectedLorebook(target);
      setSearchParams(prev => { const next = new URLSearchParams(prev); next.delete('open'); return next; }, { replace: true });
    }
  }, [openId, lorebooks, setSearchParams]);
  
  const [isLbModalOpen, setIsLbModalOpen] = useState(false);
  const [editingLb, setEditingLb] = useState<LorebookRead | null>(null);

  const handleOpenLbModal = (lb?: LorebookRead) => {
    setEditingLb(lb || null);
    setIsLbModalOpen(true);
  };

  const handleCloseLbModal = () => {
    setIsLbModalOpen(false);
    setEditingLb(null);
  };

  const { data: entries, isLoading: isLoadingEntries, isError: entriesError } = useLorebookEntries(selectedLorebook?.id || '');
  const editor = (
    <LorebookFormModal
      isOpen={isLbModalOpen}
      onClose={handleCloseLbModal}
      onSaved={book => { setSelectedLorebook(book); handleCloseLbModal(); }}
      lorebook={editingLb}
    />
  );

  if (selectedLorebook) {
    return (
      <div className={`mx-auto w-full max-w-6xl space-y-6 ${mine ? '' : 'px-4 py-6 sm:px-8 sm:py-10'}`}>
        <button
          type="button"
          onClick={() => setSelectedLorebook(null)}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-medium text-muted transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-primary"
        >
          <ArrowLeft size={16} aria-hidden="true" /> Volver a lorebooks
        </button>
        <header className="relative isolate grid overflow-hidden rounded-2xl border border-white/10 bg-surface md:grid-cols-[18rem_minmax(0,1fr)]">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-primary)_9%,transparent),transparent_65%)]" />
          <LorebookCover
            image={lorebookImageUrl(selectedLorebook.image_url)}
            alt={`Foto de ${selectedLorebook.name}`}
            className="h-60 border-b border-white/10 md:h-auto md:min-h-80 md:border-r md:border-b-0"
          />
          <div className="flex min-w-0 flex-col items-start gap-5 p-5 sm:p-8">
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                <span className={visibilityBadgeClass}>{visibilityLabel(selectedLorebook)}</span>
                <span className="text-muted">{entryCount(entries?.length ?? selectedLorebook.entries_count)}</span>
              </div>
              <h2 className="font-display text-3xl leading-tight text-white [overflow-wrap:anywhere] sm:text-5xl">{selectedLorebook.name}</h2>
              {selectedLorebook.description && (
                <p className="mt-3 max-w-prose text-sm leading-relaxed whitespace-pre-wrap text-foreground [overflow-wrap:anywhere] sm:text-[1rem]">
                  {selectedLorebook.description}
                </p>
              )}
            </div>
            {canManage(selectedLorebook) ? (
              <button
                type="button"
                onClick={() => handleOpenLbModal(selectedLorebook)}
                className="mt-auto inline-flex min-h-10 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
              >
                <Edit2 size={15} aria-hidden="true" /> Editar lorebook
              </button>
            ) : selectedLorebook.user_id === currentUserId ? (
              <Link to="/settings?tab=lorebooks" className="mt-auto rounded-lg border border-white/10 px-4 py-2 text-sm text-foreground hover:border-primary/60">Mis lorebooks</Link>
            ) : <p className="mt-auto text-sm text-muted">Lorebook de otro autor · solo lectura</p>}
          </div>
        </header>
        <section aria-labelledby="lorebook-entries-title" className="space-y-4">
          <h3 id="lorebook-entries-title" className="font-display text-2xl text-white">Entradas</h3>
          {entriesError ? (
            <p role="alert" className="rounded-xl border border-white/10 bg-panel p-4 text-sm text-danger">No se pudieron cargar las entradas.</p>
          ) : isLoadingEntries ? (
            <p role="status" className="flex items-center gap-2 rounded-xl border border-white/10 bg-panel p-4 text-sm text-muted">
              <Loader2 size={16} aria-hidden="true" className="animate-spin text-primary" /> Cargando entradas…
            </p>
          ) : entries?.length ? (
            <LorebookEntryGroups entries={entries} />
          ) : (
            <p className="rounded-xl border border-dashed border-white/15 bg-panel p-6 text-center text-sm text-muted">Este lorebook aún no tiene entradas.</p>
          )}
        </section>
        {editor}
      </div>
    );
  }

  const isSearch = Boolean(search.trim());
  const singleResult = lorebooks.length === 1;

  return (
    <div className={`mx-auto w-full max-w-6xl space-y-7 ${mine ? '' : 'px-4 py-6 sm:px-8 sm:py-10'}`}>
      <header className="relative isolate overflow-hidden rounded-2xl border border-white/10 bg-surface px-5 py-6 sm:px-8 sm:py-8">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,color-mix(in_srgb,var(--color-primary)_9%,transparent),transparent_62%)]" />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-xl">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
              <BookOpen size={22} aria-hidden="true" />
            </div>
            <h2 className="font-display text-4xl leading-none tracking-tight text-white sm:text-5xl">{mine ? 'Mis lorebooks' : 'Lorebooks'}</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted sm:text-[1rem]">{mine ? 'Organiza las reglas, lugares y secretos de tus historias.' : 'Explora los lorebooks públicos de la comunidad.'}</p>
          </div>
          {mine ? (
            <button type="button" onClick={() => handleOpenLbModal()} className="inline-flex w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-semibold text-ink transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary sm:w-auto">
              <Plus size={17} aria-hidden="true" /> Crear Lorebook
            </button>
          ) : (
            <Link to="/settings?tab=lorebooks" className="rounded-lg border border-white/10 px-4 py-3 text-sm font-medium text-foreground hover:border-primary/60">Mis lorebooks</Link>
          )}
        </div>
      </header>

      <section aria-label="Catálogo de lorebooks" className="space-y-5">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          {mine && <div role="tablist" aria-label="Qué lorebooks mostrar" className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-panel p-1 sm:inline-grid">
            {TABS.map(item => (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={tab === item.value}
                onClick={() => setOwnTab(item.value)}
                className="min-h-9 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-primary aria-selected:bg-primary/10 aria-selected:text-primary sm:px-4"
              >
                {item.label}
              </button>
            ))}
          </div>}
          <div className="relative w-full sm:ml-auto sm:max-w-72">
            <Search size={17} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <label htmlFor="lorebook-search" className="sr-only">Buscar lorebooks por nombre</label>
            <input
              id="lorebook-search"
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Buscar por nombre"
              className="w-full rounded-xl border border-white/10 bg-panel py-2.5 pr-3 pl-10 text-sm text-foreground placeholder:text-muted focus:border-primary/65 focus:outline-none"
            />
          </div>
        </div>

        {isLoadingLorebooks ? (
          <div role="status" className="flex items-center gap-2 rounded-xl border border-white/10 bg-panel px-4 py-6 text-sm text-muted">
            <Loader2 size={16} aria-hidden="true" className="animate-spin text-primary" />
            Cargando lorebooks…
          </div>
        ) : lorebooks.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-dashed border-white/15 bg-panel px-5 py-12 text-center">
            <BookOpen size={28} aria-hidden="true" className="mb-3 text-muted" />
            <p className="font-display text-xl text-white">
              {isSearch ? 'Sin coincidencias' : mine ? TABS.find(item => item.value === tab)?.empty : 'Todavía no hay lorebooks públicos.'}
            </p>
            {isSearch && (
              <button type="button" onClick={() => setSearch('')} className="mt-3 text-sm text-primary underline underline-offset-4">
                Limpiar búsqueda
              </button>
            )}
          </div>
        ) : (
          <ul className={singleResult ? 'grid gap-4' : 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,18rem),1fr))] gap-4'}>
            {lorebooks.map(book => (
              <li key={book.id}>
                <LorebookCard
                  book={book}
                  featured={singleResult}
                  onOpen={() => setSelectedLorebook(book)}
                  onEdit={canManage(book) ? () => handleOpenLbModal(book) : undefined}
                  onDelete={canManage(book) ? () => {
                    if (confirm(`¿Eliminar ${book.name} permanentemente?`)) deleteLorebook.mutate(book.id);
                  } : undefined}
                />
              </li>
            ))}
          </ul>
        )}
        <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} />
      </section>
      {editor}
    </div>
  );
}

function LorebookCard({ book, featured, onOpen, onEdit, onDelete }: {
  book: LorebookRead;
  featured: boolean;
  onOpen: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <article className={`group relative isolate grid h-full overflow-hidden rounded-xl border border-white/10 bg-surface transition-colors hover:border-primary/40 focus-within:border-primary/70 ${featured ? 'sm:grid-cols-[14rem_minmax(0,1fr)]' : ''}`}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Abrir ${book.name}`}
        className="absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      />
      <LorebookCover
        image={lorebookImageUrl(book.image_url)}
        className={`border-b border-white/10 ${featured ? 'h-48 sm:h-auto sm:min-h-60 sm:border-r sm:border-b-0' : 'h-44'}`}
      >
        <span className={`absolute bottom-3 left-3 z-[2] ${visibilityBadgeClass}`}>{visibilityLabel(book)}</span>
      </LorebookCover>
      <div className={`flex min-w-0 flex-col gap-4 p-4 ${featured ? 'sm:p-6' : ''}`}>
        <div className="flex items-start justify-between gap-3">
          <h3 className={`min-w-0 break-words font-display leading-tight text-white ${featured ? 'text-2xl sm:text-3xl' : 'text-xl'}`}>{book.name}</h3>
          {onEdit && onDelete && (
            <div className="relative z-20 flex shrink-0 gap-1">
              <button type="button" onClick={onEdit} aria-label={`Editar ${book.name}`} title="Editar" className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-primary">
                <Edit2 size={15} aria-hidden="true" />
              </button>
              <button type="button" onClick={onDelete} aria-label={`Eliminar ${book.name}`} title="Eliminar" className="grid h-9 w-9 place-items-center rounded-lg text-muted transition-colors hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-primary">
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
        {book.description && <p className="line-clamp-3 break-words text-sm leading-relaxed text-muted">{book.description}</p>}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-sm">
          <span className="text-muted">{entryCount(book.entries_count)}</span>
          <span aria-hidden="true" className="inline-flex items-center gap-1.5 font-medium text-primary">
            Abrir tomo <ArrowUpRight size={15} />
          </span>
        </div>
      </div>
    </article>
  );
}

function LorebookCover({ image, alt = '', className, children }: {
  image?: string;
  alt?: string;
  className: string;
  children?: ReactNode;
}) {
  return (
    <div className={`relative isolate grid place-items-center overflow-hidden bg-petrol ${className}`}>
      {image ? (
        <>
          <img src={image} alt="" aria-hidden="true" loading="lazy" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-35 blur-xl" />
          <div aria-hidden="true" className="absolute inset-0 bg-ink/40" />
          <img src={image} alt={alt} loading={alt ? 'eager' : 'lazy'} className="absolute inset-0 z-[1] h-full w-full object-contain p-3 transition-transform duration-300 motion-safe:group-hover:scale-105" />
        </>
      ) : (
        <div aria-hidden="true" className="absolute inset-0 grid place-items-center bg-[radial-gradient(ellipse_at_center,#354012,transparent_75%)]">
          <div className="grid h-16 w-16 place-items-center rounded-2xl border border-primary/25 bg-tile text-primary">
            <BookOpen size={30} />
          </div>
        </div>
      )}
      {children}
    </div>
  );
}

function LorebookEntryGroups({ entries }: { entries: LorebookEntryRead[] }) {
  const ordered = entries
    .map((entry, index) => ({ ...entry, displayTitle: entry.title || `Entrada ${index + 1}` }))
    .sort((a, b) => b.priority - a.priority);
  const groups = [
    {
      id: 'permanent',
      title: 'Permanentes',
      description: 'Disponibles en cada respuesta.',
      Icon: Sparkles,
      entries: ordered.filter(entry => entry.enabled && entry.activation_mode === 'always'),
    },
    {
      id: 'keywords',
      title: 'Por palabras clave',
      description: 'Se activan cuando una palabra clave aparece en los mensajes recientes.',
      Icon: KeyRound,
      entries: ordered.filter(entry => entry.enabled && entry.activation_mode === 'keywords'),
    },
    {
      id: 'disabled',
      title: 'Deshabilitadas',
      description: 'El personaje ignora estas entradas.',
      Icon: PauseCircle,
      entries: ordered.filter(entry => !entry.enabled),
    },
  ];

  return groups.filter(group => group.entries.length > 0).map(({ id, title, description, Icon, entries }) => (
    <section key={id} aria-labelledby={`entries-${id}`} className="overflow-hidden rounded-xl border border-white/10 bg-surface">
      <header className="flex items-start gap-3 border-b border-white/10 bg-white/[0.02] px-4 py-4 sm:px-5">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg border ${id === 'disabled' ? 'border-white/10 bg-white/5 text-muted' : 'border-primary/20 bg-primary/10 text-primary'}`}>
          <Icon size={18} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h4 id={`entries-${id}`} className="font-display text-lg text-white">{title}</h4>
            <span className="text-xs text-muted">{entryCount(entries.length)}</span>
          </div>
          <p className="mt-1 text-sm text-muted">{description}</p>
        </div>
      </header>
      <ul className="divide-y divide-white/10">
        {entries.map(entry => {
          const keywords = entry.keywords?.split(',').map(key => key.trim()).filter(Boolean) ?? [];
          return (
            <li key={entry.id}>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 transition-colors hover:bg-white/5 focus-visible:-outline-offset-2 focus-visible:outline-primary group-open:bg-white/[0.02] sm:px-5 [&::-webkit-details-marker]:hidden">
                  <span className="min-w-0 space-y-2">
                    <span className="block font-semibold text-white [overflow-wrap:anywhere]">{entry.displayTitle}</span>
                    {id === 'disabled' && (
                      <span className="block text-xs text-muted">{entry.activation_mode === 'always' ? 'Permanente' : 'Por palabras clave'}</span>
                    )}
                    {entry.activation_mode === 'keywords' && (
                      keywords.length ? (
                        <span className="flex flex-wrap gap-1.5">
                          {keywords.map((key, index) => (
                            <span key={index} className="max-w-full rounded-md border border-primary/15 bg-primary/5 px-2 py-1 text-xs text-foreground [overflow-wrap:anywhere]">{key}</span>
                          ))}
                        </span>
                      ) : <span className="block text-xs text-muted">Faltan palabras clave</span>
                    )}
                  </span>
                  <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open:rotate-180" />
                </summary>
                <p className="border-t border-white/5 px-4 py-4 text-sm leading-relaxed whitespace-pre-wrap text-foreground [overflow-wrap:anywhere] sm:px-5">{entry.content}</p>
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  ));
}
