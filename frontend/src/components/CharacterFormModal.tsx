import { CharacterCatalogDescription } from './CharacterCatalogDescription';
import { CharacterLorebookPicker } from './CharacterLorebookPicker';
import React, { useState, useEffect, useRef } from 'react';
import { X, Camera, ChevronDown, Eye, Maximize2, Minimize2 } from 'lucide-react';
import type { CharacterRead, CharacterCreate, CharacterUpdate } from '../types/character';
import { useTags } from '../hooks/useTags';
import { useAuthStore } from '../store/authStore';
import type { LorebookRead } from '../types/lorebook';
import { useCharacterLorebooks } from '../hooks/useCharacters';
import { personalityHint } from '../lib/characterQuality';

interface CharacterFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CharacterCreate | CharacterUpdate, avatarFile?: File) => void;
  character?: CharacterRead | null;
  isPending: boolean;
  saveError?: string;
}

type ExpandableTextFieldProps = React.ComponentPropsWithoutRef<'textarea'> & {
  id: string;
  label: string;
  hint?: string;
  compactHeight?: string;
};

function ExpandableTextField({ id, label, hint, compactHeight = 'h-24', ...props }: ExpandableTextFieldProps) {
  const [expanded, setExpanded] = useState(false);
  const SizeIcon = expanded ? Minimize2 : Maximize2;
  const action = expanded ? 'Reducir' : 'Ampliar';

  return (
    <div className="min-w-0 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-mono uppercase tracking-widest text-muted">{label}</label>
        <button
          type="button"
          aria-label={`${action} ${label.toLowerCase()}`}
          aria-controls={id}
          aria-expanded={expanded}
          title={action}
          onClick={() => setExpanded(previous => !previous)}
          className="shrink-0 rounded p-1.5 text-muted hover:bg-white/5 hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
        >
          <SizeIcon size={15} aria-hidden="true" />
        </button>
      </div>
      {hint && <p id={`${id}-help`} className="text-xs leading-relaxed text-muted">{hint}</p>}
      <textarea
        {...props}
        id={id}
        aria-describedby={hint ? `${id}-help` : undefined}
        className={`${expanded ? 'h-80 max-h-[55dvh]' : compactHeight} block w-full resize-none overflow-y-auto rounded border border-white/10 bg-base px-3 py-2 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:outline-none custom-scrollbar`}
      />
    </div>
  );
}

export function CharacterFormModal({ isOpen, onClose, onSubmit, character, isPending, saveError }: CharacterFormModalProps) {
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
  const currentUserId = useAuthStore((s) => s.user?.id);

  // Only fetch existing lorebooks when editing an existing character
  const { data: linkedLorebooks, isLoading: isLoadingLinkedLorebooks } = useCharacterLorebooks(character?.id);

  const [draftLorebooks, setDraftLorebooks] = useState<LorebookRead[] | null>(null);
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
      setDraftLorebooks(null);
    }
  }, [isOpen, character]);

  useEffect(() => {
    if (previewUrl?.startsWith('blob:')) {
      return () => URL.revokeObjectURL(previewUrl);
    }
  }, [previewUrl, isOpen]);

  if (!isOpen) return null;

  const selectedLorebooks = draftLorebooks ?? linkedLorebooks ?? [];

  const handleLorebookToggle = (lorebook: LorebookRead) => {
    setDraftLorebooks(draft => {
      const books = draft ?? linkedLorebooks ?? [];
      return books.some(book => book.id === lorebook.id)
        ? books.filter(book => book.id !== lorebook.id)
        : [...books, lorebook];
    });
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
    if (!character) {
      onSubmit({ ...formData, lorebook_ids: draftLorebooks?.map(book => book.id) ?? [] }, avatarFile);
      return;
    }
    const changes: Record<string, boolean> = {};
    if (draftLorebooks) {
      const before = new Set(linkedLorebooks?.map(book => book.id));
      const after = new Set(draftLorebooks.map(book => book.id));
      for (const id of before) if (!after.has(id)) changes[id] = false;
      for (const id of after) if (!before.has(id)) changes[id] = true;
    }
    onSubmit({ ...formData, lorebook_links: changes }, avatarFile);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-base/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface border border-white/10 rounded-xl shadow-2xl w-full max-w-5xl max-h-[90dvh] flex flex-col animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-6 border-b border-white/5">
          <h2 className="text-2xl font-display text-foreground">
            {character ? 'Editar Personaje' : 'Nuevo Personaje'}
          </h2>
          <button type="button" aria-label="Cerrar formulario" onClick={onClose} className="text-muted hover:text-foreground transition-colors">
            <X size={24} />
          </button>
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto flex-1 custom-scrollbar">
          <form id="character-form" onSubmit={handleSubmit} className="space-y-6">
            
            <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] md:items-start">
              <div className="min-w-0 space-y-4">
                <button
                  type="button"
                  aria-label={previewUrl ? 'Cambiar foto del personaje' : 'Subir foto del personaje'}
                  onClick={() => fileInputRef.current?.click()}
                  className="group relative flex aspect-[3/4] w-full max-w-[18rem] mx-auto items-center justify-center overflow-hidden rounded-lg border border-dashed border-white/20 bg-base hover:border-primary focus-visible:outline-2 focus-visible:outline-primary md:max-w-none"
                >
                  {previewUrl ? (
                    <>
                      <img src={previewUrl} alt="Foto del personaje" className="h-full w-full object-cover object-top" />
                      <span className="absolute inset-x-0 bottom-0 bg-base/80 px-3 py-2 text-sm text-foreground">Cambiar foto</span>
                    </>
                  ) : (
                    <span className="flex flex-col items-center gap-2 text-sm text-muted group-hover:text-primary">
                      <Camera size={24} aria-hidden="true" />
                      Subir foto
                    </span>
                  )}
                </button>
                <input type="file" ref={fileInputRef} onChange={handleFileChange} accept="image/*" className="hidden" />

                <div className="rounded-lg border border-white/10 p-3">
                  <ExpandableTextField
                    id="description"
                    name="description"
                    label="Descripción detallada"
                    hint="Solo para la ficha del catálogo. Puedes usar Markdown."
                    compactHeight="h-40"
                    value={formData.description}
                    onChange={handleChange}
                    placeholder="Presenta tu personaje a quienes visiten su ficha."
                  />
                </div>
              </div>

              <div className="min-w-0 space-y-4">
                {/* Name */}
                <div className="space-y-2">
                  <label htmlFor="name" className="block text-xs font-mono tracking-widest uppercase text-muted">Nombre <span className="text-danger">*</span></label>
                  <input
                    type="text"
                    id="name"
                    name="name"
                    required
                    value={formData.name}
                    onChange={handleChange}
                    className="w-full bg-base border border-white/10 rounded px-3 py-2 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                    placeholder="Ej. Elminster Aumar"
                  />
                </div>

                {/* Short description */}
                <div className="space-y-2">
                  <label htmlFor="short_description" className="block text-xs font-mono tracking-widest uppercase text-muted">Descripción breve</label>
                  <input
                    type="text"
                    id="short_description"
                    name="short_description"
                    value={formData.short_description}
                    onChange={handleChange}
                    className="w-full bg-base border border-white/10 rounded px-3 py-2 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                    placeholder="Un poderoso archimago..."
                  />
                </div>

                {/* Personality */}
                <ExpandableTextField
                  id="personality"
                  name="personality"
                  label="Personalidad"
                  value={formData.personality}
                  onChange={handleChange}
                  placeholder="Sabio, paciente, pero no tolera a los necios."
                />
                {personalityHint(formData.personality) && (
                  <p role="status" className="-mt-2 text-xs text-muted">{personalityHint(formData.personality)}</p>
                )}

                {/* Scenario */}
                <ExpandableTextField
                  id="scenario"
                  name="scenario"
                  label="Escenario"
                  value={formData.scenario}
                  onChange={handleChange}
                  placeholder="Te encuentras en la torre del archimago en el Valle de la Sombra."
                />

                {/* First message */}
                <ExpandableTextField
                  id="first_message"
                  name="first_message"
                  label="Primer mensaje"
                  value={formData.first_message}
                  onChange={handleChange}
                  placeholder="*El anciano levanta la vista de su pergamino* Adelante, viajero. ¿Qué te trae a mi santuario?"
                />

                {/* Example dialogue */}
                <ExpandableTextField
                  id="example_dialogue"
                  name="example_dialogue"
                  label="Ejemplos de diálogo"
                  value={formData.example_dialogue}
                  onChange={handleChange}
                  placeholder={"{{user}}: Hola.\n{{char}}: *Sonríe levemente* Saludos.\n{{user}}: ¿Qué haces?\n{{char}}: Simplemente observo las estrellas."}
                />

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
                              ? 'bg-primary text-ink border-primary'
                              : 'bg-transparent text-muted border-white/10 hover:border-primary/50 hover:text-foreground'
                          }`}
                        >
                          {tag.name}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Visibility */}
                <div className="space-y-2">
                  <label htmlFor="visibility" className="block text-xs font-mono tracking-widest uppercase text-muted">Visibilidad</label>
                  <select
                    id="visibility"
                    name="visibility"
                    value={formData.visibility}
                    onChange={handleChange}
                    className="w-full bg-base border border-white/10 rounded px-3 py-2 font-body text-sm text-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all appearance-none"
                  >
                    <option value="private">Privado (Solo tú)</option>
                    <option value="unlisted">Oculto (Solo con enlace)</option>
                    <option value="public">Público (Visible en el catálogo)</option>
                  </select>
                </div>

                <CharacterLorebookPicker
                  key={character?.id ?? 'new-character'}
                  characterId={character?.id}
                  initiallyLinked={linkedLorebooks ?? []}
                  selected={selectedLorebooks}
                  onToggle={handleLorebookToggle}
                  userId={currentUserId}
                  disabled={isLoadingLinkedLorebooks || isPending}
                />
              </div>
            </div>

            <details className="group rounded-lg border border-white/10 bg-base/40">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium text-foreground hover:text-primary [&::-webkit-details-marker]:hidden">
                <Eye size={17} aria-hidden="true" />
                Vista previa del catálogo
                <ChevronDown size={16} aria-hidden="true" className="ml-auto transition-transform group-open:rotate-180" />
              </summary>
              <div className="mx-4 mb-4 grid gap-4 rounded-lg border border-white/10 bg-surface p-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-start">
                <div className="flex aspect-[3/4] w-full max-w-[10rem] items-center justify-center overflow-hidden rounded-md bg-base text-muted">
                  {previewUrl ? (
                    <img src={previewUrl} alt="Foto en la ficha del catálogo" className="h-full w-full object-cover object-top" />
                  ) : (
                    <Camera size={24} aria-label="Sin foto" />
                  )}
                </div>
                <div className="min-w-0 space-y-3">
                  <h3 className="font-display text-xl text-foreground break-words">{formData.name.trim() || 'Nombre del personaje'}</h3>
                  {formData.description.trim() ? (
                    <CharacterCatalogDescription>{formData.description}</CharacterCatalogDescription>
                  ) : (
                    <p className="text-sm text-muted">La descripción detallada aparecerá aquí.</p>
                  )}
                </div>
              </div>
            </details>
            {saveError && <p role="alert" className="text-sm text-danger">{saveError}</p>}
          </form>
        </div>

        <div className="flex flex-wrap justify-end gap-3 border-t border-white/5 bg-surface/50 p-4 sm:p-6">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-6 py-2.5 rounded font-body text-sm font-medium text-muted hover:text-foreground transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="character-form"
            disabled={isPending || !formData.name.trim()}
            className="px-6 py-2.5 rounded font-body text-sm font-medium bg-primary text-ink transition-all hover:bg-primary-hover active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isPending ? 'Guardando...' : 'Guardar Personaje'}
          </button>
        </div>
      </div>
    </div>
  );
}
