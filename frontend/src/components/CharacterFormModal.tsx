import { LoadMoreButton } from './LoadMoreButton';
import React, { useState, useEffect, useRef } from 'react';
import { X, Upload, BookOpen, Check, Loader2 } from 'lucide-react';
import type { CharacterRead, CharacterCreate, CharacterUpdate } from '../types/character';
import { useTags } from '../hooks/useTags';
import { useLorebooks } from '../hooks/useLorebooks';
import { useAuthStore } from '../store/authStore';
import type { LorebookRead } from '../types/lorebook';
import {
  useCharacterLorebooks,
  useLinkCharacterLorebook,
  useUnlinkCharacterLorebook,
} from '../hooks/useCharacters';

interface CharacterFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CharacterCreate | CharacterUpdate, avatarFile?: File) => void;
  character?: CharacterRead | null;
  isPending: boolean;
}

export function CharacterFormModal({ isOpen, onClose, onSubmit, character, isPending }: CharacterFormModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    short_description: '',
    description: '',
    personality: '',
    scenario: '',
    first_message: '',
    example_dialogue: '',
    visibility: 'private',
    tag_ids: [] as string[],
  });

  const { data: allTags } = useTags();
  // Los tuyos + los públicos de otros usuarios
  const {
    items: availableLorebooks, hasMore: hasMoreLorebooks, isLoadingMore: isLoadingMoreLorebooks, loadMore: loadMoreLorebooks,
  } = useLorebooks({ includePublic: true });
  const currentUserId = useAuthStore((s) => s.user?.id);

  // Only fetch existing lorebooks when editing an existing character
  const { data: linkedLorebooks } = useCharacterLorebooks(character?.id);
  const linkLorebook = useLinkCharacterLorebook();
  const unlinkLorebook = useUnlinkCharacterLorebook();

  const [avatarFile, setAvatarFile] = useState<File | undefined>();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (character) {
        setFormData({
          name: character.name || '',
          short_description: character.short_description || '',
          description: character.description || '',
          personality: character.personality || '',
          scenario: character.scenario || '',
          first_message: character.first_message || '',
          example_dialogue: character.example_dialogue || '',
          visibility: character.visibility || 'private',
          tag_ids: character.tags?.map(t => t.id) || [],
        });
        
        let url = character.avatar_url;
        if (url && url.startsWith('/')) {
          url = `${import.meta.env.VITE_API_URL}${url}`;
        }
        setPreviewUrl(url || null);
      } else {
        setFormData({ name: '', short_description: '', description: '', personality: '', scenario: '', first_message: '', example_dialogue: '', visibility: 'private', tag_ids: [] });
        setPreviewUrl(null);
      }
      setAvatarFile(undefined);
    }
  }, [isOpen, character]);

  if (!isOpen) return null;

  const linkedLorebookIds = new Set((linkedLorebooks ?? []).map(lb => lb.id));
  // Un lorebook ajeno vinculado que su dueño volvió privado ya no sale en el listado:
  // lo añadimos igualmente para que se pueda desvincular.
  const availableIds = new Set(availableLorebooks.map(lb => lb.id));
  const allLorebooks: LorebookRead[] = [
    ...availableLorebooks,
    ...(linkedLorebooks ?? []).filter(lb => !availableIds.has(lb.id)),
  ];

  const handleLorebookToggle = (lorebookId: string) => {
    if (!character?.id) return; // can only link after character is created
    if (linkedLorebookIds.has(lorebookId)) {
      unlinkLorebook.mutate({ characterId: character.id, lorebookId });
    } else {
      linkLorebook.mutate({ characterId: character.id, lorebookId });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleTagToggle = (tagId: string) => {
    setFormData(prev => {
      const currentTags = prev.tag_ids;
      if (currentTags.includes(tagId)) {
        return { ...prev, tag_ids: currentTags.filter(id => id !== tagId) };
      } else {
        return { ...prev, tag_ids: [...currentTags, tagId] };
      }
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      setAvatarFile(file);
      const url = URL.createObjectURL(file);
      setPreviewUrl(url);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData, avatarFile);
  };

  const isLorebookPending = linkLorebook.isPending || unlinkLorebook.isPending;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-base/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface border border-white/10 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-6 border-b border-white/5">
          <h2 className="text-2xl font-display text-warm">
            {character ? 'Editar Personaje' : 'Nuevo Personaje'}
          </h2>
          <button onClick={onClose} className="text-muted hover:text-warm transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 custom-scrollbar">
          <form id="character-form" onSubmit={handleSubmit} className="space-y-6">
            
            {/* Avatar */}
            <div className="flex flex-col items-center mb-6">
              <div 
                onClick={() => fileInputRef.current?.click()}
                className="w-24 h-24 rounded-full border-2 border-dashed border-white/20 flex items-center justify-center cursor-pointer hover:border-bronze hover:bg-bronze/5 transition-all overflow-hidden relative group"
              >
                {previewUrl ? (
                  <>
                    <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-base/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <Upload size={20} className="text-warm" />
                    </div>
                  </>
                ) : (
                  <div className="text-muted flex flex-col items-center">
                    <Upload size={20} className="mb-1 group-hover:text-bronze" />
                    <span className="text-[10px] uppercase tracking-wider group-hover:text-bronze">Avatar</span>
                  </div>
                )}
              </div>
              <input 
                type="file" 
                ref={fileInputRef} 
                onChange={handleFileChange} 
                accept="image/*" 
                className="hidden" 
              />
            </div>

            {/* Name */}
            <div className="space-y-2">
              <label htmlFor="name" className="block text-xs font-mono tracking-widest uppercase text-muted">Nombre <span className="text-rust">*</span></label>
              <input
                type="text"
                id="name"
                name="name"
                required
                value={formData.name}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-warm placeholder:text-muted/50 focus:border-bronze focus:ring-1 focus:ring-bronze outline-none transition-all"
                placeholder="Ej. Elminster Aumar"
              />
            </div>

            {/* Short description */}
            <div className="space-y-2">
              <label htmlFor="short_description" className="block text-xs font-mono tracking-widest uppercase text-muted">Descripción Breve</label>
              <input
                type="text"
                id="short_description"
                name="short_description"
                value={formData.short_description}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-warm placeholder:text-muted/50 focus:border-bronze focus:ring-1 focus:ring-bronze outline-none transition-all"
                placeholder="Un poderoso archimago..."
              />
            </div>

            {/* Description */}
            <div className="space-y-2">
              <label htmlFor="description" className="block text-xs font-mono tracking-widest uppercase text-muted">Descripción Detallada (Contexto)</label>
              <textarea
                id="description"
                name="description"
                value={formData.description}
                onChange={handleChange}
                rows={4}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-warm placeholder:text-muted/50 focus:border-bronze focus:ring-1 focus:ring-bronze outline-none transition-all resize-y"
                placeholder="Historia detallada del personaje, sus motivaciones, secretos y cómo interactúa con el mundo."
              />
            </div>

            {/* Personality */}
            <div className="space-y-2">
              <label htmlFor="personality" className="block text-xs font-mono tracking-widest uppercase text-muted">Personalidad</label>
              <textarea
                id="personality"
                name="personality"
                value={formData.personality}
                onChange={handleChange}
                rows={3}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-warm placeholder:text-muted/50 focus:border-bronze focus:ring-1 focus:ring-bronze outline-none transition-all resize-y"
                placeholder="Sabio, paciente, pero no tolera a los necios."
              />
            </div>

            {/* Scenario */}
            <div className="space-y-2">
              <label htmlFor="scenario" className="block text-xs font-mono tracking-widest uppercase text-muted">Escenario (Contexto)</label>
              <textarea
                id="scenario"
                name="scenario"
                value={formData.scenario}
                onChange={handleChange}
                rows={3}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-warm placeholder:text-muted/50 focus:border-bronze focus:ring-1 focus:ring-bronze outline-none transition-all resize-y"
                placeholder="Te encuentras en la torre del archimago en el Valle de la Sombra."
              />
            </div>

            {/* First message */}
            <div className="space-y-2">
              <label htmlFor="first_message" className="block text-xs font-mono tracking-widest uppercase text-muted">Primer Mensaje (Saludo)</label>
              <textarea
                id="first_message"
                name="first_message"
                value={formData.first_message}
                onChange={handleChange}
                rows={4}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-warm placeholder:text-muted/50 focus:border-bronze focus:ring-1 focus:ring-bronze outline-none transition-all resize-y"
                placeholder="*El anciano levanta la vista de su pergamino* Adelante, viajero. ¿Qué te trae a mi santuario?"
              />
            </div>

            {/* Example dialogue */}
            <div className="space-y-2">
              <label htmlFor="example_dialogue" className="block text-xs font-mono tracking-widest uppercase text-muted">Diálogo de Ejemplo (Opcional)</label>
              <textarea
                id="example_dialogue"
                name="example_dialogue"
                value={formData.example_dialogue}
                onChange={handleChange}
                rows={4}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-warm placeholder:text-muted/50 focus:border-bronze focus:ring-1 focus:ring-bronze outline-none transition-all resize-y font-mono text-xs"
                placeholder={"{{user}}: Hola.\n{{char}}: *Sonríe levemente* Saludos.\n{{user}}: ¿Qué haces?\n{{char}}: Simplemente observo las estrellas."}
              />
            </div>

            {/* Visibility */}
            <div className="space-y-2">
              <label htmlFor="visibility" className="block text-xs font-mono tracking-widest uppercase text-muted">Visibilidad</label>
              <select
                id="visibility"
                name="visibility"
                value={formData.visibility}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-warm focus:border-bronze focus:ring-1 focus:ring-bronze outline-none transition-all appearance-none"
              >
                <option value="private">Privado (Solo tú)</option>
                <option value="unlisted">Oculto (Solo con enlace)</option>
                <option value="public">Público (Visible en el catálogo)</option>
              </select>
            </div>

            {/* Tags */}
            <div className="space-y-3">
              <label className="block text-xs font-mono tracking-widest uppercase text-muted">Etiquetas</label>
              <div className="flex flex-wrap gap-2">
                {allTags?.map(tag => {
                  const isSelected = formData.tag_ids.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => handleTagToggle(tag.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-body transition-colors border ${
                        isSelected 
                        ? 'bg-bronze text-base border-bronze' 
                        : 'bg-transparent text-muted border-white/10 hover:border-bronze/50 hover:text-warm'
                      }`}
                    >
                      {tag.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Lorebooks — only when editing an existing character */}
            {character?.id && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <label className="flex items-center gap-2 text-xs font-mono tracking-widest uppercase text-muted">
                    <BookOpen size={12} />
                    Lorebooks vinculados
                    {isLorebookPending && <Loader2 size={12} className="animate-spin text-bronze" />}
                  </label>
                  <span className="text-[10px] text-muted">{linkedLorebookIds.size} vinculado{linkedLorebookIds.size !== 1 ? 's' : ''}</span>
                </div>

                {allLorebooks.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2">
                    {allLorebooks.map(lb => {
                      const isLinked = linkedLorebookIds.has(lb.id);
                      const isOthers = lb.user_id !== currentUserId;
                      const isUnavailable = isOthers && lb.visibility === 'private';
                      return (
                        <button
                          key={lb.id}
                          type="button"
                          onClick={() => handleLorebookToggle(lb.id)}
                          disabled={isLorebookPending}
                          className={`w-full flex items-center justify-between px-4 py-3 rounded-lg border text-left transition-all disabled:opacity-60 ${
                            isLinked
                              ? 'bg-bronze/10 border-bronze/40 text-warm'
                              : 'bg-base/50 border-white/8 text-muted hover:border-white/20 hover:text-warm'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <BookOpen size={14} className={isLinked ? 'text-bronze' : 'text-muted/50'} />
                            <div>
                              <p className="text-sm font-body font-medium flex items-center gap-2">
                                {lb.name}
                                {isOthers && (
                                  <span className={`text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                    isUnavailable ? 'border-rust/40 text-rust' : 'border-bronze/30 text-bronze'
                                  }`}>
                                    {isUnavailable ? 'Ya no disponible' : 'Público · otro autor'}
                                  </span>
                                )}
                              </p>
                              {lb.description && (
                                <p className="text-[11px] text-muted mt-0.5 truncate max-w-xs">{lb.description}</p>
                              )}
                            </div>
                          </div>
                          <div className={`w-5 h-5 rounded border flex items-center justify-center flex-shrink-0 transition-all ${
                            isLinked ? 'bg-bronze border-bronze' : 'border-white/20'
                          }`}>
                            {isLinked && <Check size={12} className="text-base" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-center py-6 border border-dashed border-white/8 rounded-lg">
                    <BookOpen size={20} className="mx-auto mb-2 text-muted/40" />
                    <p className="text-xs text-muted">No hay lorebooks disponibles todavía.</p>
                  </div>
                )}
                <LoadMoreButton hasMore={hasMoreLorebooks} isLoading={isLoadingMoreLorebooks} onClick={loadMoreLorebooks} />
                <p className="text-[10px] text-muted">Los lorebooks vinculados se inyectarán semánticamente en todos los chats con este personaje.</p>
              </div>
            )}

            {/* New character hint */}
            {!character?.id && (
              <div className="flex items-start gap-2 bg-white/3 rounded p-3 border border-white/5">
                <BookOpen size={13} className="text-muted mt-0.5 shrink-0" />
                <p className="text-[11px] text-muted">
                  Podrás vincular Lorebooks al personaje después de crearlo, editándolo desde la tarjeta del personaje.
                </p>
              </div>
            )}
          </form>
        </div>

        <div className="p-6 border-t border-white/5 bg-surface/50 flex justify-end space-x-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-6 py-2.5 rounded font-body text-sm font-medium text-muted hover:text-warm transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="character-form"
            disabled={isPending || !formData.name.trim()}
            className="px-6 py-2.5 rounded font-body text-sm font-medium bg-bronze text-base transition-all hover:bg-bronze-light active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isPending ? 'Guardando...' : 'Guardar Personaje'}
          </button>
        </div>
      </div>
    </div>
  );
}
