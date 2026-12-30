import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, Brain, History, Plus, SlidersHorizontal, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '../lib/api/client';
import type { components } from '../types/api';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useLorebooks } from '../hooks/useLorebooks';
import { lorebookImageUrl } from '../lib/lorebookImageUrl';
import { useAuthStore } from '../store/authStore';
import { LoadMoreButton } from './LoadMoreButton';

const sections = [
  { id: 'session', label: 'Sesión', Icon: SlidersHorizontal },
  { id: 'context', label: 'Contexto', Icon: Brain },
  { id: 'lorebooks', label: 'Lorebooks', Icon: BookOpen },
  { id: 'history', label: 'Historial', Icon: History },
] as const;

type Section = typeof sections[number]['id'];

export function ChatSettingsPanel({ onClose, children, title = 'Ajustes del chat', visible = sections.map(item => item.id) }: {
  onClose: () => void;
  children: Partial<Record<Section, ReactNode>>;
  title?: string;
  /** Secciones que se muestran (una partida de misión no tiene historial de sesiones). */
  visible?: Section[];
}) {
  const [section, setSection] = useState<Section>(visible[0]);
  const scroll = useRef<HTMLDivElement>(null);
  const firstSection = useRef<HTMLButtonElement>(null);

  useEffect(() => { firstSection.current?.focus({ preventScroll: true }); }, []);

  return (
    <aside id="chat-settings" aria-labelledby="chat-settings-title"
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}
      className="z-20 flex h-[min(44dvh,23rem)] min-h-0 w-full shrink-0 flex-col border-t border-white/10 bg-surface md:h-full md:w-[21rem] md:border-t-0 md:border-l xl:w-96">
      <header className="flex shrink-0 items-center justify-between gap-3 px-4 pt-3 pb-2 sm:px-5 md:pt-5">
        <h2 id="chat-settings-title" className="font-display text-xl leading-tight text-white">{title}</h2>
        <button type="button" onClick={onClose} aria-label={`Cerrar ${title.toLowerCase()}`}
          className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 text-muted hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-primary">
          <X size={18} aria-hidden="true" />
        </button>
      </header>

      <div role="group" aria-label="Secciones de ajustes" style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}
        className="mx-4 mb-3 grid shrink-0 gap-1 rounded-xl border border-white/10 bg-panel p-1 sm:mx-5">
        {sections.filter(item => visible.includes(item.id)).map(({ id, label, Icon }) => (
          <button key={id} ref={id === visible[0] ? firstSection : undefined} type="button"
            aria-pressed={section === id} aria-controls="chat-settings-content"
            onClick={() => { setSection(id); scroll.current?.scrollTo({ top: 0 }); }}
            className="inline-flex min-h-9 items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium text-muted hover:text-white aria-pressed:bg-primary/10 aria-pressed:text-primary focus-visible:outline-2 focus-visible:outline-primary">
            <Icon size={14} aria-hidden="true" className="max-[360px]:hidden" /> {label}
          </button>
        ))}
      </div>

      <div id="chat-settings-content" ref={scroll} className="min-h-0 flex-1 space-y-5 overflow-y-auto border-t border-white/5 px-4 py-4 custom-scrollbar sm:px-5">
        {children[section]}
      </div>
    </aside>
  );
}

export function ChatLorebooks({ chatId, readOnly, allowAdd = false }: { chatId: string; readOnly: boolean; allowAdd?: boolean }) {
  const queryClient = useQueryClient();
  const userId = useAuthStore(state => state.user?.id);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim());
  const key = ['chats', chatId, 'lorebooks'];
  const links = useQuery({
    queryKey: key,
    queryFn: async () => (await client.get<components['schemas']['ChatLorebookDetails'][]>(`/chats/${chatId}/lorebooks`)).data,
  });
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      client.patch(`/chats/${chatId}/lorebooks/${id}`, { is_active: active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const catalog = useLorebooks({ includePublic: true, q: query, enabled: allowAdd && !readOnly && pickerOpen, pageSize: 15 });
  const add = useMutation({
    mutationFn: (id: string) => client.post(`/chats/${chatId}/lorebooks`, { lorebook_id: id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: key, exact: true }),
  });
  const linkedIds = new Set(links.data?.map(link => link.lorebook_id));
  const busy = add.isPending || toggle.isPending;
  const searching = catalog.isLoading || query !== search.trim();

  return (
    <section aria-labelledby="chat-lorebooks-title" className="space-y-3">
      <h3 id="chat-lorebooks-title" className="flex items-center gap-2 font-display text-lg text-white">
        <BookOpen size={16} className="text-primary" aria-hidden="true" /> Lorebooks del chat
      </h3>
      {links.isPending && <p role="status" className="text-sm text-muted">Cargando lorebooks…</p>}
      {links.isError && <p role="alert" className="text-sm text-danger">No se pudieron cargar los lorebooks.</p>}
      {links.data?.length === 0 && <p className="text-sm text-muted">Este chat no tiene lorebooks vinculados.</p>}
      {toggle.isError && <p role="alert" className="text-sm text-danger">No se pudo actualizar el lorebook.</p>}
      {!!links.data?.length && <ul className="divide-y divide-white/10">
        {links.data.map(link => (
          <li key={link.id} className="px-1 py-3">
            {link.lorebook_name ? (
              <label className="flex items-center justify-between gap-3 text-sm text-foreground">
                <span className="min-w-0 [overflow-wrap:anywhere]">{link.lorebook_name}</span>
                <input type="checkbox" checked={link.is_active} disabled={readOnly || busy} className="size-4 shrink-0 accent-primary"
                  onChange={event => toggle.mutate({ id: link.lorebook_id, active: event.target.checked })} />
              </label>
            ) : <span className="text-sm text-muted">Lorebook no disponible</span>}
          </li>
        ))}
      </ul>}
      {allowAdd && !readOnly && links.isSuccess && (
        <details className="rounded-xl border border-white/10 bg-panel p-3" onToggle={event => setPickerOpen(event.currentTarget.open)}>
          <summary className="cursor-pointer text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-primary">
            Añadir a este chat
          </summary>
          {pickerOpen && <div className="mt-3 space-y-2">
            <p className="text-xs text-muted">El lorebook se usará solo en esta conversación.</p>
            <input type="search" aria-label="Buscar lorebooks" placeholder="Buscar por nombre" maxLength={100}
              value={search} onChange={event => setSearch(event.target.value)}
              className="w-full rounded-lg border border-white/10 bg-base px-3 py-2 text-sm text-white focus-visible:outline-2 focus-visible:outline-primary" />
            {add.isError && <p role="alert" className="text-sm text-danger">No se pudo añadir el lorebook. Actualiza el panel si ya lo vinculaste.</p>}
            {searching ? (
              <p role="status" className="text-sm text-muted">Buscando lorebooks…</p>
            ) : catalog.isError ? (
              <p role="alert" className="text-sm text-danger">No se pudo cargar el catálogo de lorebooks.</p>
            ) : catalog.items.length === 0 ? (
              <p className="text-sm text-muted">No se encontraron lorebooks.</p>
            ) : (
              <ul aria-label="Lorebooks disponibles" className="max-h-60 space-y-1 overflow-y-auto overscroll-contain">
                {catalog.items.map(book => {
                  const linked = linkedIds.has(book.id);
                  const cover = lorebookImageUrl(book.image_url);
                  return (
                    <li key={book.id}>
                      <button type="button" disabled={linked || busy} onClick={() => add.mutate(book.id)}
                        aria-label={linked ? `${book.name}, ya añadido` : `Añadir ${book.name}`}
                        className="flex min-h-12 w-full items-center gap-2 rounded-lg p-1.5 text-left text-white hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-60">
                        <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-tile text-muted">
                          {cover ? <img src={cover} alt="" loading="lazy" className="size-full object-cover" /> : <BookOpen size={15} aria-hidden="true" />}
                        </span>
                        <span className="min-w-0 flex-1 break-words text-sm">
                          {book.name}
                          <span className="block text-xs text-muted">{book.user_id === userId ? 'Propio' : 'Público'}</span>
                        </span>
                        {linked ? <span className="text-xs text-muted">Añadido</span> : <Plus size={16} aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!searching && <LoadMoreButton hasMore={catalog.hasMore} isLoading={catalog.isLoadingMore} onClick={catalog.loadMore} />}
          </div>}
        </details>
      )}
    </section>
  );
}
