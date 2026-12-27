import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BookOpen, Brain, History, SlidersHorizontal, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { client } from '../lib/api/client';
import type { components } from '../types/api';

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

export function ChatLorebooks({ chatId, readOnly }: { chatId: string; readOnly: boolean }) {
  const queryClient = useQueryClient();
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
                <input type="checkbox" checked={link.is_active} disabled={readOnly || toggle.isPending} className="size-4 shrink-0 accent-primary"
                  onChange={event => toggle.mutate({ id: link.lorebook_id, active: event.target.checked })} />
              </label>
            ) : <span className="text-sm text-muted">Lorebook no disponible</span>}
          </li>
        ))}
      </ul>}
    </section>
  );
}
