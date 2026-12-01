import { LoadMoreButton } from './LoadMoreButton';
import React, { useState, useEffect } from 'react';
import { X, Users, Check, Loader2 } from 'lucide-react';
import { VISIBILITY_OPTIONS } from '../types/lorebook';
import type { LorebookRead, LorebookCreate, Visibility } from '../types/lorebook';
import { useCharacters, useLinkCharacterLorebook, useUnlinkCharacterLorebook } from '../hooks/useCharacters';
import { useLorebookCharacters } from '../hooks/useLorebooks';

interface LorebookFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: LorebookCreate) => void;
  lorebook?: LorebookRead | null;
  isPending: boolean;
}

export function LorebookFormModal({ isOpen, onClose, onSubmit, lorebook, isPending }: LorebookFormModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    visibility: 'private' as Visibility,
  });

  // Solo el autor de un personaje puede vincularle lorebooks: se listan solo los tuyos
  const { items: allCharacters, hasMore, isLoadingMore, loadMore } = useCharacters({ mine: true, enabled: isOpen });
  const { data: linkedCharacters } = useLorebookCharacters(lorebook?.id);
  const linkLorebook = useLinkCharacterLorebook();
  const unlinkLorebook = useUnlinkCharacterLorebook();

  useEffect(() => {
    if (isOpen) {
      if (lorebook) {
        setFormData({
          name: lorebook.name || '',
          description: lorebook.description || '',
          visibility: lorebook.visibility || 'private',
        });
      } else {
        setFormData({ name: '', description: '', visibility: 'private' });
      }
    }
  }, [isOpen, lorebook]);

  if (!isOpen) return null;

  const linkedCharacterIds = new Set((linkedCharacters ?? []).map(c => c.id));

  const handleCharacterToggle = (characterId: string) => {
    if (!lorebook?.id) return;
    if (linkedCharacterIds.has(characterId)) {
      unlinkLorebook.mutate({ characterId, lorebookId: lorebook.id });
    } else {
      linkLorebook.mutate({ characterId, lorebookId: lorebook.id });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
  };

  const isLinkPending = linkLorebook.isPending || unlinkLorebook.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-base/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface border border-white/10 rounded-xl shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-6 border-b border-white/5 shrink-0">
          <h2 className="text-xl font-display text-foreground">
            {lorebook ? 'Editar Lorebook' : 'Nuevo Lorebook'}
          </h2>
          <button onClick={onClose} className="text-muted hover:text-foreground transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto custom-scrollbar flex-1">
          <form id="lorebook-form" onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <label htmlFor="name" className="block text-xs font-mono tracking-widest uppercase text-muted">Nombre <span className="text-danger">*</span></label>
              <input
                type="text"
                id="name"
                name="name"
                required
                value={formData.name}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                placeholder="Ej. Mundo Cyberpunk 2077"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="description" className="block text-xs font-mono tracking-widest uppercase text-muted">Descripción</label>
              <textarea
                id="description"
                name="description"
                value={formData.description}
                onChange={handleChange}
                rows={3}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-y"
                placeholder="Reglas del mundo, corporaciones, implantes..."
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="visibility" className="block text-xs font-mono tracking-widest uppercase text-muted">Visibilidad</label>
              <select
                id="visibility"
                name="visibility"
                value={formData.visibility}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all appearance-none"
              >
                {VISIBILITY_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
              <p className="text-[10px] text-muted">
                {formData.visibility === 'private'
                  ? 'Solo tú puedes usarlo. Si lo cambias a privado, deja de inyectarse en los chats de otros usuarios.'
                  : 'Otros podrán vincularlo a sus personajes y chats, pero solo tú puedes editarlo.'}
              </p>
            </div>

            {/* Personajes Vinculados — solo al editar */}
            {lorebook?.id && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-mono tracking-widest uppercase text-muted">
                    <Users size={12} />
                    Personajes Vinculados
                    {isLinkPending && <Loader2 size={12} className="animate-spin text-primary" />}
                  </label>
                  <span className="text-[10px] text-muted">{linkedCharacterIds.size} vinculado{linkedCharacterIds.size !== 1 ? 's' : ''}</span>
                </div>

                {allCharacters && allCharacters.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                    {allCharacters.map(char => {
                      const isLinked = linkedCharacterIds.has(char.id);
                      return (
                        <button
                          key={char.id}
                          type="button"
                          onClick={() => handleCharacterToggle(char.id)}
                          disabled={isLinkPending}
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg border text-left transition-all disabled:opacity-60 ${
                            isLinked
                              ? 'bg-primary/10 border-primary/40 text-foreground'
                              : 'bg-base/50 border-white/8 text-muted hover:border-white/20 hover:text-foreground'
                          }`}
                        >
                          <div className="flex items-center gap-3 overflow-hidden">
                            {char.avatar_url ? (
                              <img src={char.avatar_url.startsWith('/') ? `${import.meta.env.VITE_API_URL}${char.avatar_url}` : char.avatar_url} alt={char.name} className="w-6 h-6 rounded-full object-cover" />
                            ) : (
                              <div className="w-6 h-6 rounded-full bg-surface border border-white/10 flex items-center justify-center shrink-0">
                                <span className="text-[10px] text-muted">{char.name.charAt(0).toUpperCase()}</span>
                              </div>
                            )}
                            <p className="text-sm font-body font-medium truncate">{char.name}</p>
                          </div>
                          <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-all ${
                            isLinked ? 'bg-primary border-primary' : 'border-white/20'
                          }`}>
                            {isLinked && <Check size={10} className="text-ink" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-4 border border-dashed border-white/8 rounded-lg">
                    <Users size={16} className="mx-auto mb-2 text-muted/40" />
                    <p className="text-xs text-muted">No tienes personajes creados.</p>
                  </div>
                )}
                <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} />
                <p className="text-[10px] text-muted">Este lorebook se inyectará automáticamente en los chats de los personajes seleccionados.</p>
              </div>
            )}

            {/* Aviso de nuevo lorebook */}
            {!lorebook?.id && (
              <div className="flex items-start gap-2 bg-white/3 rounded p-3 border border-white/5">
                <Users size={13} className="text-muted mt-0.5 shrink-0" />
                <p className="text-[11px] text-muted">
                  Podrás vincular este Lorebook a tus personajes después de crearlo.
                </p>
              </div>
            )}
          </form>
        </div>

        <div className="p-6 border-t border-white/5 bg-surface/50 flex justify-end space-x-4 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-4 py-2 rounded font-body text-sm font-medium text-muted hover:text-foreground transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="lorebook-form"
            disabled={isPending || !formData.name.trim()}
            className="px-4 py-2 rounded font-body text-sm font-medium bg-primary text-ink transition-all hover:bg-primary-hover active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isPending ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}
